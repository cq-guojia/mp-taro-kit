import { createSingleton } from '../../runtime/singleton.js'
import { sharedLoadingSlot } from '../../runtime/loading-slot.js'
import { currentPageKey } from '../../runtime/page-route.js'
import { getConfigureHeadersOverride, getConfigureTimeoutOverride, getFaces } from '../configure.js'
import { getKitConfig } from '../../runtime/kit-config.js'
import type { HttpMethod, PlatformRequestOptions, PlatformResponse } from '../faces.js'
import { joinUrl, mergeHeaders, withQuery } from '../url.js'
import { dedupeKey, isDedupeMethod } from './dedupe.js'
import { HttpError, normalizeError } from './error.js'
import {
  RETRYABLE_METHODS,
  type AuthExhaustedInfo,
  type AuthInspectContext,
  type ErrorKind,
  type HttpAuth,
  type HttpDefaults,
  type HttpInstance,
  type HttpInstanceOptions,
  type Hook,
  type HookContext,
  type HookPatch,
  type Hooks,
  type RequestOverrides,
  type UploadOverrides,
} from './types.js'

let requestSeq = 0
function nextRequestId(): number {
  requestSeq += 1
  return requestSeq
}

interface Slot {
  defaults: HttpDefaults
}

function slot(): Slot {
  return createSingleton<Slot>('core/http', () => ({
    defaults: { timeout: 10_000, header: {}, hooks: {} },
  }))
}

type AuthFlight = { 'before-send': Promise<Record<string, string>> | null; expired: Promise<Record<string, string>> | null }

export interface BearerAuthOptions {
  /** 承载 token 的请求头名；默认 `Authorization`。 */
  header?: string
  /** 前缀；默认 `Bearer`。传空串表示只放 token（服务端自定义头时用）。 */
  scheme?: string
}

/**
 * 内置鉴权助手：只负责组装请求头，不假设 token 来源。
 *
 * 对齐 axios / ky 的默认口径：token 为空（含只有空白）不发头，不再产出 `Bearer ` 这种
 * 尾部带空格的脏值；token 含 CR/LF/NUL 直接拒绝——那是头注入，不是可以静默修掉的格式问题
 * （先判注入再判空，`'\r\n'` 这类值不能因为看起来是空白就放过）。
 * `isExpired` 不传时按 HTTP 401 判定（axios-auth-refresh 的默认行为）。
 */
export function bearerAuth(
  getToken: () => string | undefined | null | Promise<string | undefined | null>,
  isExpired: (ctx: AuthInspectContext) => boolean | Promise<boolean> = (ctx) => ctx.statusCode === 401,
  options: BearerAuthOptions = {},
): HttpAuth {
  const headerName = options.header ?? 'Authorization'
  const scheme = options.scheme ?? 'Bearer'
  return {
    ensureAuth: async (): Promise<Record<string, string>> => {
      const token = await getToken()
      if (typeof token !== 'string') return {}
      // 头注入先于空值判断：'\r\n' 这类值不能因为看起来是空白就放过
      if (token.includes('\r') || token.includes('\n') || token.includes('\u0000')) {
        throw new HttpError('auth', 'token 含换行或空字符，拒绝注入请求头')
      }
      if (token.trim() === '') return {}
      return { [headerName]: scheme === '' ? token : `${scheme} ${token}` }
    },
    isExpired: (ctx) => isExpired(ctx),
  }
}

function applyPatch(inherited: readonly Hook[], patch: HookPatch | undefined): readonly Hook[] {
  if (patch === undefined) return inherited
  if (patch === null) return []
  if (typeof patch === 'function') return patch(inherited)
  return [...inherited, ...patch]
}

function mergeHooks(base: Hooks, perInstance: Hooks | undefined, perRequest: RequestOverrides['hooks']): Hooks {
  const mergeStage = (key: keyof Hooks): readonly Hook[] => {
    let chain: readonly Hook[] = base[key] ?? []
    chain = applyPatch(chain, perInstance?.[key] as HookPatch | undefined)
    chain = applyPatch(chain, perRequest?.[key])
    return chain
  }
  return {
    beforeRequest: mergeStage('beforeRequest'),
    onResponse: mergeStage('onResponse'),
    onError: mergeStage('onError'),
    onComplete: mergeStage('onComplete'),
  }
}

function decide(value: boolean | undefined): { proceed: boolean; invalid: boolean } {
  if (value === undefined || value === true) return { proceed: true, invalid: false }
  if (value === false) return { proceed: false, invalid: false }
  return { proceed: false, invalid: true }
}

async function runHooks(
  hooks: readonly Hook[] | undefined,
  makeCtx: () => HookContext,
  onInvalid: () => void,
  swallowErrors = false,
): Promise<boolean> {
  if (hooks === undefined) return true
  for (const hook of hooks) {
    let value: boolean | undefined
    try {
      value = await hook(makeCtx())
    } catch {
      if (!swallowErrors) onInvalid()
      else continue
      return false
    }
    const result = decide(value)
    if (result.invalid) onInvalid()
    if (!result.proceed) return false
  }
  return true
}

async function singleFlight(
  cell: AuthFlight,
  hint: 'before-send' | 'expired',
  task: () => Promise<Record<string, string>>,
): Promise<Record<string, string>> {
  const existing = cell[hint]
  if (existing !== null) return existing
  const promise = Promise.resolve().then(task).finally(() => {
    cell[hint] = null
  })
  cell[hint] = promise
  return promise
}

function overridesRetryable(method: HttpMethod, config: RequestOverrides): boolean {
  if (config.retryOnAuth !== undefined) return config.retryOnAuth
  return RETRYABLE_METHODS.includes(method)
}

async function resolveAuth(
  cell: AuthFlight,
  auth: HttpAuth | undefined,
  config: RequestOverrides,
): Promise<Record<string, string>> {
  if (auth === undefined || config.auth === 'none') return {}
  return singleFlight(cell, 'before-send', () => auth.ensureAuth('before-send'))
}

/** 上传返回的是字符串体；默认按 request 的 `dataType:'json'` 口径试解析，解不开原样返回（与平台一致）。 */
function parseUploadBody(data: unknown): unknown {
  if (typeof data !== 'string' || data.trim() === '') return data
  try {
    return JSON.parse(data) as unknown
  } catch {
    return data
  }
}

/**
 * 一次传输的差异点。请求与上传共用同一条链路（hooks → 鉴权 → 发送 → 失效处理 → hooks），
 * 只有「怎么发」「失效怎么判」「能不能重发」三处不同；分开写两份会让鉴权与计数迟早走岔。
 */
interface Dispatch {
  method: HttpMethod
  /** 登录态失效后是否允许重发：请求按方法白名单，上传固定 false（文件句柄可能已被消费）。 */
  retryOnAuth: boolean
  target: { url: string; method: HttpMethod }
  /** 判定响应是否表示登录态失效；undefined 表示这条通道不判失效（未配置 auth 时）。 */
  expiredOf?: (ctx: AuthInspectContext) => boolean | Promise<boolean>
  /** 上传不继承请求超时：10 秒的默认值套在文件传输上只会制造必然的超时。 */
  ownTimeoutOnly?: boolean
  send: (
    effective: RequestOverrides,
    timeout: number | undefined,
    dedupe: boolean,
  ) => Promise<PlatformResponse<unknown>>
}

export function createHttp(options: HttpInstanceOptions): HttpInstance {
  const s = slot()
  const authFlight: AuthFlight = { 'before-send': null, expired: null }
  const defaults = s.defaults
  const auth = options.auth
  const baseHooks: Hooks = {
    beforeRequest: [...(defaults.hooks?.beforeRequest ?? [])],
    onResponse: [...(defaults.hooks?.onResponse ?? [])],
    onError: [...(defaults.hooks?.onError ?? [])],
    onComplete: [...(defaults.hooks?.onComplete ?? [])],
  }

  /**
   * 一轮失效只通知一次：刷新失败或重发后仍失效时，N 个并发请求会同时走到这里，
   * 通知的用途是「去登录页」，重复触发就会把登录页弹很多次。
   * 复位只认「走鉴权通道的 2xx」：`auth:'none'` 的公共请求、未配 auth 的请求
   * 成功并不说明会话恢复，不能拿它清标记。作用域是实例级的（一站点一实例）。
   */
  let exhaustedNotified = false
  const notifyExhausted = (info: AuthExhaustedInfo): void => {
    if (exhaustedNotified) return
    exhaustedNotified = true
    const notify = options.onExhausted
    if (notify === undefined) return
    // 通知回调可能写成 async：同步 throw 与 reject 都要吞掉，不能变成未处理拒绝
    try {
      void Promise.resolve(notify(info)).catch(() => {})
    } catch {
      // 同步抛错同样不影响请求本身
    }
  }

  /** 实例级在飞去重表：只装尚未 settle 的发送，settle 即删；跨实例不共享。 */
  const inFlight = new Map<string, Promise<PlatformResponse<unknown>>>()

  async function sendOnce(
    url: string,
    method: HttpMethod,
    overrides: RequestOverrides,
    timeout: number | undefined,
    dedupe: boolean,
  ): Promise<PlatformResponse<unknown>> {
    const faces = getFaces()
    const outgoing: PlatformRequestOptions = {
      url: withQuery(joinUrl(options.baseURL, url), overrides.params),
      method,
      data: overrides.data,
      // effective.header 是最终链：base/app/实例/单次/hook/鉴权，调用方不再二次合并。
      header: mergeHeaders(overrides.header),
      timeout: overrides.timeout === null ? undefined : overrides.timeout ?? timeout,
      signal: overrides.signal,
      responseType: overrides.responseType,
      dataType: overrides.dataType,
      enableCache: overrides.enableCache,
    }
    if (!dedupe) return faces.request<unknown>(outgoing)
    let key: string
    try {
      key = dedupeKey(outgoing)
    } catch {
      // 循环引用等无法稳定序列化的请求体：宁可不合并，也不能让去重把请求拦下来
      return faces.request<unknown>(outgoing)
    }
    const existing = inFlight.get(key)
    if (existing !== undefined) return existing
    const promise = Promise.resolve()
      .then(() => faces.request<unknown>(outgoing))
      .finally(() => {
        if (inFlight.get(key) === promise) inFlight.delete(key)
      })
    inFlight.set(key, promise)
    return promise
  }

  async function dispatch<T>(config: RequestOverrides & { url: string }, run: Dispatch): Promise<T> {
    const method = run.method
    const requestId = nextRequestId()
    const hooks = mergeHooks(baseHooks, options.hooks, config.hooks)
    // 配置在 app 入口注入，而实例常在模块顶层先建好：默认值必须到请求时才读。
    // 一次请求只判定一次，句柄开关与收口共用同一个结论，配置在飞行中被改也不会漏减。
    const kit = getKitConfig().runtime
    const timeout = run.ownTimeoutOnly
      ? (config.timeout === null ? undefined : config.timeout)
      : (options.timeout ?? getConfigureTimeoutOverride() ?? kit.core.timeout ?? defaults.timeout ?? 10_000)
    const autoLoading = config.loading ?? options.loading ?? kit.http.loading
    // 与 loading 同一条覆盖链：单次 > 实例 > 配置。一次请求只判定一次。
    // 带 signal 的请求要能单独取消，不参与合流（合并后 A 取消会把 B 一起 abort）。
    const autoDedupe = config.dedupe ?? options.dedupe ?? kit.http.dedupe
    const dedupe = autoDedupe === true && config.signal === undefined && isDedupeMethod(method)
    // 这条请求是否走鉴权通道：只有它成功才能证明会话恢复，其它 2xx 不能复位失效通知。
    const authActive = auth !== undefined && config.auth !== 'none' && run.expiredOf !== undefined
    const baseHeader = mergeHeaders(defaults.header, getConfigureHeadersOverride() ?? kit.core.headers, options.header)
    let ctxData: unknown = config.data
    const state: Record<string, unknown> = {}
    let invalidHook = false
    let attemptNo = 1
    let lastStatus = 0
    let lastHeader: Record<string, string> = {}
    const faces = getFaces()

    const sharedCtx: HookContext = {
      url: joinUrl(options.baseURL, config.url),
      method,
      attempt: 1,
      requestId,
      data: ctxData,
      header: mergeHeaders(baseHeader, config.header),
      statusCode: 0,
      responseHeader: {},
      state,
      faces: {
        navigateTo: (o) => faces.navigateTo(o),
        redirectTo: (o) => faces.redirectTo(o),
        switchTab: (o) => faces.switchTab(o),
        reLaunch: (o) => faces.reLaunch(o),
      },
    }
    const makeCtx = (statusCode: number, responseHeader: Record<string, string>): HookContext => {
      sharedCtx.attempt = attemptNo
      sharedCtx.statusCode = statusCode
      sharedCtx.responseHeader = responseHeader
      return sharedCtx
    }
    const inspectOf = (
      response: PlatformResponse<unknown>,
      attempt: number,
      refreshed: boolean,
      exhausted: boolean,
    ): AuthInspectContext => ({
      statusCode: response.statusCode,
      data: response.data,
      header: response.header ?? {},
      request: { url: config.url, method, attempt },
      // attempted=走了鉴权通道；refreshed=这次判定发生在重取 token 之后；
      // exhausted=这次判定用掉了最后的刷新机会（不可能再刷新了）。
      auth: { attempted: true, refreshed, exhausted },
    })
    const makeError = (
      kind: ErrorKind,
      message: string,
      statusCode: number,
      extra: { header?: Record<string, string>; data?: unknown; cause?: unknown } = {},
    ): HttpError => new HttpError(kind, message, {
      statusCode,
      data: extra.data,
      header: extra.header,
      request: { url: config.url, method },
      cause: extra.cause,
    })
    const failWith = async (err: HttpError): Promise<never> => {
      lastStatus = err.statusCode
      if (err.header !== undefined) lastHeader = err.header
      if (err.data !== undefined) sharedCtx.data = err.data
      await runHooks(hooks.onError, () => makeCtx(err.statusCode, err.header ?? lastHeader), () => {}, true)
      throw err
    }

    // 句柄在 try 之前开、在 finally 里关：任何退出路径（含 hook 短路、超时、取消）都不会漏减。
    const loadingId = autoLoading ? sharedLoadingSlot().show(currentPageKey()) : null
    try {
      const beforeOk = await runHooks(hooks.beforeRequest, () => makeCtx(0, {}), () => { invalidHook = true })
      if (!beforeOk) {
        return failWith(makeError('hook', invalidHook ? 'invalid-hook-return' : 'hook-stopped', 0))
      }
      ctxData = sharedCtx.data
      // beforeRequest 可改 ctx.header：写回 effective，否则签名/时间戳头永远发不出去。
      const effective: RequestOverrides = { ...config, data: ctxData, header: sharedCtx.header }

      let authHeader: Record<string, string>
      try {
        authHeader = await resolveAuth(authFlight, auth, config)
      } catch (err) {
        return failWith(normalizeError(err, run.target))
      }
      // 真的带上了鉴权头才算「会话可用」的证据：ensureAuth 返回 {} 时（空 token / 已登出），
      // 2xx 只说明这个端点不需要登录，不能拿它复位失效通知。
      let authInjected = Object.keys(authHeader).length > 0
      // 鉴权头由库注入，优先级最高：避免手配的 Authorization 盖掉刷新后的 token。
      effective.header = mergeHeaders(sharedCtx.header, authHeader)

      let response: PlatformResponse<unknown>
      try {
        response = await run.send(effective, timeout, dedupe)
      } catch (err) {
        return failWith(normalizeError(err, run.target))
      }

      if (authActive && run.expiredOf !== undefined) {
        const expiredOf = run.expiredOf
        let expired = false
        try {
          // 不能重发的通道（POST / 上传）第一次判定就已经没有刷新机会了
          expired = await expiredOf(inspectOf(response, attemptNo, false, !run.retryOnAuth))
        } catch (err) {
          return failWith(makeError('hook', 'isExpired 异常', response.statusCode, {
            header: response.header, data: response.data, cause: err,
          }))
        }
        if (expired) {
          if (!run.retryOnAuth) {
            return failWith(makeError('auth', '登录态失效', response.statusCode, {
              header: response.header, data: response.data,
            }))
          }
          let refreshed: Record<string, string>
          try {
            refreshed = await singleFlight(authFlight, 'expired', () => auth!.ensureAuth('expired'))
          } catch (err) {
            // 重取 token 失败 = 登录态确定救不回来：统一按 auth 归类，原始错误挂在 cause 上。
            // 宿主若要区分「令牌被拒」与「取令牌时网络抖动」，看 info.error 即可。
            notifyExhausted({
              reason: 'refresh-failed',
              url: run.target.url,
              method,
              statusCode: response.statusCode,
              error: err,
            })
            return failWith(makeError('auth', '登录态失效（重新获取失败）', response.statusCode, {
              header: response.header, data: response.data, cause: err,
            }))
          }
          // 重发用「刷新结果」重建鉴权头，而不是在首发 header 上叠加：
          // ensureAuth 这次返回空头（token 被清掉 / 已登出）就说明没有可用凭证，
          // 继续沿用已被拒的旧 token 只是再拿废凭证试一次，也会让 2xx 被误判成会话恢复。
          // 这里也不能顺手复位通知标记：刷新可能把同一个旧 token 原样返回，
          // 提前复位会让「重发后仍失效」再通知一次，同一死会话反复弹登录页。
          attemptNo = 2
          effective.header = mergeHeaders(sharedCtx.header, refreshed)
          authInjected = Object.keys(refreshed).length > 0
          try {
            response = await run.send(effective, timeout, dedupe)
          } catch (err) {
            return failWith(normalizeError(err, run.target))
          }
          // 重发后必须再判一次：新 token 也可能已经是过期的，直接当成功会把坏结果显示给用户。
          let stillExpired = false
          try {
            stillExpired = await expiredOf(inspectOf(response, attemptNo, true, true))
          } catch (err) {
            return failWith(makeError('hook', 'isExpired 异常', response.statusCode, {
              header: response.header, data: response.data, cause: err,
            }))
          }
          if (stillExpired) {
            notifyExhausted({
              reason: 'still-expired',
              url: run.target.url,
              method,
              statusCode: response.statusCode,
            })
            return failWith(makeError('auth', '登录态失效（重新登录后仍失效）', response.statusCode, {
              header: response.header, data: response.data,
            }))
          }
        }
      }

      ctxData = response.data
      sharedCtx.data = response.data
      const responseOk = await runHooks(hooks.onResponse, () => makeCtx(response.statusCode, response.header ?? {}), () => { invalidHook = true })
      if (!responseOk) {
        return failWith(makeError('hook', invalidHook ? 'invalid-hook-return' : 'hook-stopped', response.statusCode, {
          header: response.header, data: response.data,
        }))
      }
      ctxData = sharedCtx.data
      lastStatus = response.statusCode
      lastHeader = mergeHeaders(response.header ?? {})
      if (response.statusCode < 200 || response.statusCode >= 300) {
        return failWith(makeError('http', `HTTP ${response.statusCode}`, response.statusCode, {
          header: lastHeader, data: ctxData,
        }))
      }
      // 带了鉴权头的 2xx 是会话可用的证据：这一轮失效告一段落，下一次失效可以再通知。
      // 公共请求（auth:'none'）与没发出鉴权头（空 token）的成功不算证据，不能拿它清标记。
      if (authActive && authInjected) exhaustedNotified = false
      return ctxData as T
    } finally {
      if (loadingId !== null) sharedLoadingSlot().hide(loadingId)
      await runHooks(hooks.onComplete, () => makeCtx(lastStatus, lastHeader), () => {}, true)
    }
  }

  async function request<T>(config: RequestOverrides & { url: string; method?: HttpMethod }): Promise<T> {
    const method = config.method ?? 'GET'
    return dispatch<T>(config, {
      method,
      retryOnAuth: overridesRetryable(method, config),
      target: { url: config.url, method },
      expiredOf: auth === undefined ? undefined : (ctx) => auth.isExpired(ctx),
      send: (effective, timeout, dedupe) => sendOnce(config.url, method, effective, timeout, dedupe),
    })
  }

  /**
   * multipart 上传：与请求共用鉴权、hooks、错误与等待计数，额外给进度、取消和文件字段。
   * 与 request 的差异都是刻意的：不吃请求超时（走平台默认 60 秒，单次可传）、
   * 401 不自动重发（重发上传会消费掉已经用过的文件句柄）、`name` 必填（库不猜默认值）。
   */
  async function upload<T = unknown>(url: string, overrides: UploadOverrides): Promise<T> {
    const { filePath, name, formData, onProgress, ...rest } = overrides
    if (typeof filePath !== 'string' || filePath === '') {
      throw new Error('[mp-taro-kit/core/http] upload 必须给 filePath（chooseImage 等返回的临时路径）')
    }
    if (typeof name !== 'string' || name === '') {
      throw new Error('[mp-taro-kit/core/http] upload 必须给 name（服务端接收文件的字段名），库不猜默认值')
    }
    const faces = getFaces()
    const uploadFace = faces.upload
    if (typeof uploadFace !== 'function') {
      throw new Error('[mp-taro-kit/core/http] faces 缺少 upload()；请使用 createKitApp() 或注入 upload 平台方法')
    }
    return dispatch<T>({ ...rest, url }, {
      method: 'POST',
      retryOnAuth: false,
      target: { url, method: 'POST' },
      ownTimeoutOnly: true,
      // 未配 auth 时上传不判失效（与 request 同口径：401 就是普通 HTTP 错）；
      // 配了 auth 时 401 是平台层面的明确信号，再叠加宿主的 isExpired 覆盖「200 + 业务码」的后端。
      expiredOf: auth === undefined
        ? undefined
        : (ctx) => ctx.statusCode === 401 || auth.isExpired(ctx),
      send: async (effective, timeout) => {
        const handle = uploadFace({
          url: withQuery(joinUrl(options.baseURL, url), effective.params),
          filePath,
          name,
          formData,
          header: mergeHeaders(effective.header),
          timeout,
          signal: effective.signal,
        })
        if (onProgress !== undefined) {
          handle.task.onProgressUpdate((event) => {
            try {
              void Promise.resolve(onProgress(event)).catch(() => {})
            } catch {
              // 进度回调自己的异常不能中断上传
            }
          })
        }
        const response = await handle.response
        return {
          statusCode: response.statusCode,
          header: response.header,
          data: effective.dataType === 'text' ? response.data : parseUploadBody(response.data),
        }
      },
    })
  }

  const instance: HttpInstance = {
    baseURL: options.baseURL,
    request,
    get: (url, overrides) => request({ ...overrides, url, method: 'GET' }),
    post: (url, overrides) => request({ ...overrides, url, method: 'POST' }),
    put: (url, overrides) => request({ ...overrides, url, method: 'PUT' }),
    patch: (url, overrides) => request({ ...overrides, url, method: 'PATCH' }),
    remove: (url, overrides) => request({ ...overrides, url, method: 'DELETE' }),
    head: (url, overrides) => request({ ...overrides, url, method: 'HEAD' }),
    upload,
  }
  return instance
}

export function resetHttpForTests(): void {
  slot().defaults = { timeout: 10_000, header: {}, hooks: {} }
}
