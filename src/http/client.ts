import { createResult } from 'js-utils-depot/result'
import type { Result, ResultError } from 'js-utils-depot/result'
import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'
import { sharedLoadingSlot } from '../loading/state.js'
import { currentPageKey } from '../utils/page-route.js'
import { getFaces } from '../platform/configure.js'
import { getKitConfig } from '../config/kit-config.js'
import type { HttpMethod, PlatformRequestOptions, PlatformResponse } from '../platform/faces.js'
import { canonicalUrl, joinUrl, mergeHeaders, withQuery, withQueryCanonical } from './url.js'
import { dedupeKey, isDedupeMethod } from './dedupe.js'
import { cacheKeyOf, cacheScopeOf, createHttpCache } from './cache.js'
import { HttpError, normalizeError } from './error.js'
import {
  RETRYABLE_METHODS,
  type AuthErrorReason,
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

/** 请求序号：跨副本共享，主包 / 分包各打一份库也不会各自从 1 重号。 */
function nextRequestId(): number {
  return nextGlobalSeq('http-request')
}

function toResultError(error: HttpError): ResultError {
  return {
    kind: error.kind,
    code: error.statusCode > 0 ? error.statusCode : undefined,
    message: error.message,
    cause: error,
    detail: error.data,
  }
}

/** 公开方法统一出口：HttpError 折成 Result 失败；参数非法等非 HttpError 缺陷照抛。 */
function wrapResult<T>(pending: Promise<T>): Promise<Result<T>> {
  return pending.then(
    (data) => {
      const result = createResult<T>()
      result.data = data
      return result
    },
    (error: unknown) => {
      if (!(error instanceof HttpError)) throw error
      const result = createResult<T>()
      result.success = false
      result.error = toResultError(error)
      return result
    },
  )
}

/** upload 不支持的请求字段：与 UploadOverrides 的 Omit 清单同源，运行时同样拒绝显式传入。 */
const UPLOAD_FORBIDDEN_KEYS: readonly string[] = [
  'data', 'responseType', 'retryOnExpired', 'enableCache', 'dedupe', 'cacheFor', 'force', 'invalidates',
]

interface Slot {
  defaults: HttpDefaults
}

/** 取最终生效的 authorization（头名大小写不敏感）：去重键用它区分会话，签名头仍不进键。 */
function pickAuthorization(header: Record<string, string> | undefined): string | undefined {
  if (header === undefined) return undefined
  for (const [name, value] of Object.entries(header)) {
    if (name.toLowerCase() === 'authorization') return value
  }
  return undefined
}

/** 刷新返回的鉴权头是否与本次发送所用凭证等价（统一大小写与键值）。 */
function sameHeaderSet(a: Record<string, string>, b: Record<string, string>): boolean {
  const left = mergeHeaders(a)
  const right = mergeHeaders(b)
  const leftKeys = Object.keys(left)
  if (leftKeys.length !== Object.keys(right).length) return false
  for (const key of leftKeys) {
    if (left[key] !== right[key]) return false
  }
  return true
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
    beforeSend: mergeStage('beforeSend'),
    onResponse: mergeStage('onResponse'),
    onError: mergeStage('onError'),
    onComplete: mergeStage('onComplete'),
  }
}

/**
 * 钩子链的执行结果。三种失败原因分开表达，调用方不再靠外部可变标记反推：
 * - `stopped`：钩子返回 false，主动短路；
 * - `invalid`：钩子返回 true / false / undefined 之外的值；
 * - `threw`：钩子抛错，错误对象原样交给调用方。对齐 ky / ofetch / axios：
 *   响应钩子抛出的错误直接成为本次请求的失败原因，不被替换成通用错误。
 */
type HookRun =
  | { ok: true }
  | { ok: false; reason: 'stopped' }
  | { ok: false; reason: 'invalid'; value: unknown }
  | { ok: false; reason: 'threw'; error: unknown }

type FailedHookRun = Extract<HookRun, { ok: false }>

async function runHooks(
  hooks: readonly Hook[] | undefined,
  makeCtx: () => HookContext,
  mode: 'pipeline' | 'observer' = 'pipeline',
): Promise<HookRun> {
  if (hooks === undefined) return { ok: true }
  for (const hook of hooks) {
    let value: boolean | undefined
    try {
      value = await hook(makeCtx())
    } catch (error) {
      // observer 只做旁路观察（onError / onComplete）：抛错不改变请求结果，继续跑后续钩子。
      if (mode === 'observer') continue
      return { ok: false, reason: 'threw', error }
    }
    if (value === false) return { ok: false, reason: 'stopped' }
    if (value !== undefined && value !== true) return { ok: false, reason: 'invalid', value }
  }
  return { ok: true }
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

function overridesRetryExpired(method: HttpMethod, config: RequestOverrides): boolean {
  if (config.retryOnExpired !== undefined) return config.retryOnExpired
  return RETRYABLE_METHODS.includes(method)
}

/**
 * 单次 `cacheFor`：不传不用缓存；`true` 用实例 `defaultCacheFor`；正数用该时长。
 * `0` 不再表示关闭（不传就是关闭），传它按非法值拒绝。写请求传 true / 正值直接拒绝。
 */
function resolveCacheFor(
  value: unknown,
  method: HttpMethod,
  instanceDefault: number | undefined,
): number | null {
  if (value === undefined) return null
  if (typeof value !== 'number' && value !== true) {
    throw new TypeError('[mp-taro-kit/http] cacheFor 只接受 true 或正数毫秒；不用缓存就不要传')
  }
  if (typeof value === 'number' && (Number.isNaN(value) || value <= 0)) {
    throw new TypeError('[mp-taro-kit/http] cacheFor 必须是 > 0 的毫秒数（不用缓存就不要传）')
  }
  if (method !== 'GET' && method !== 'HEAD') {
    throw new TypeError('[mp-taro-kit/http] cacheFor 只支持 GET / HEAD')
  }
  if (value === true) {
    if (instanceDefault === undefined) {
      throw new TypeError('[mp-taro-kit/http] cacheFor: true 需要实例 createHttp({ defaultCacheFor }) 配置默认时长')
    }
    return instanceDefault
  }
  return value
}

/** `invalidates` 只对写请求有意义；GET / HEAD 上写它是想当然，直接拒绝。 */
function normalizeInvalidates(value: readonly string[] | undefined, method: HttpMethod): readonly string[] {
  if (value === undefined) return []
  if (method === 'GET' || method === 'HEAD') {
    throw new TypeError('[mp-taro-kit/http] invalidates 只用于写请求（GET / HEAD 用 cacheFor 表达）')
  }
  if (!Array.isArray(value)) {
    throw new TypeError('[mp-taro-kit/http] invalidates 必须是字符串数组')
  }
  for (const item of value) {
    if (typeof item !== 'string' || item === '') {
      throw new TypeError('[mp-taro-kit/http] invalidates 的每一项必须是非空 URL')
    }
  }
  return value
}

async function resolveAuth(
  cell: AuthFlight,
  auth: HttpAuth | undefined,
  config: RequestOverrides,
): Promise<Record<string, string>> {
  if (auth === undefined || config.auth === false) return {}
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

/** 每次真正发送前的最后加工：执行 beforeSend，返回仅作用于本次发送的最终头（鉴权头仍最高优先）。 */
type PrepareSend = (actualUrl: string, header: Record<string, string>) => Promise<Record<string, string>>

/**
 * 一次传输的差异点。请求与上传共用同一条链路（beforeRequest → 鉴权 → 缓存 / 去重 → beforeSend → 发送 → 失效处理 → hooks），
 * 只有「怎么发」「失效怎么判」「能不能重发」三处不同；分开写两份会让鉴权与计数迟早走岔。
 */
interface SendArgs {
  effective: RequestOverrides
  timeout: number | undefined
  dedupe: boolean
  identity: SendIdentity
  prepare: PrepareSend
}

interface Dispatch {
  method: HttpMethod
  /** 刷新成功后是否允许重发：请求按方法白名单，上传固定 false（文件句柄可能已被消费）。 */
  retryOnExpired: boolean
  target: { url: string; method: HttpMethod }
  /** 判定响应是否表示登录态失效；undefined 表示这条通道不判失效（未配置 auth 时）。 */
  expiredOf?: (ctx: AuthInspectContext) => boolean | Promise<boolean>
  /** 上传不继承请求超时：10 秒的默认值套在文件传输上只会制造必然的超时。 */
  ownTimeoutOnly?: boolean
  send: (args: SendArgs) => Promise<PlatformResponse<unknown>>
}

/** 发送身份：稳定头 + 稳定作用域，两者都不随请求时间变化。 */
interface SendIdentity {
  readonly header: Record<string, string>
  readonly scope: string
}

export function createHttp(options: HttpInstanceOptions): HttpInstance {
  if (options === null || typeof options !== 'object' || typeof options.baseURL !== 'string') {
    throw new TypeError('[mp-taro-kit/http] baseURL 必须是字符串（空串允许）')
  }
  const s = slot()
  const authFlight: AuthFlight = { 'before-send': null, expired: null }
  const defaults = s.defaults
  const auth = options.auth
  const maxCacheEntries = options.maxCacheEntries ?? 100
  if (!Number.isInteger(maxCacheEntries) || maxCacheEntries < 1) {
    throw new TypeError('[mp-taro-kit/http] maxCacheEntries 必须是 >= 1 的整数')
  }
  if (
    options.cacheScope !== undefined
    && typeof options.cacheScope !== 'string'
    && typeof options.cacheScope !== 'function'
  ) {
    throw new TypeError('[mp-taro-kit/http] cacheScope 必须是字符串或返回字符串的函数')
  }
  if (
    options.defaultCacheFor !== undefined
    && (typeof options.defaultCacheFor !== 'number' || Number.isNaN(options.defaultCacheFor) || options.defaultCacheFor <= 0)
  ) {
    throw new TypeError('[mp-taro-kit/http] defaultCacheFor 必须是 > 0 的毫秒数')
  }
  /** 实例级缓存：跨实例不共享，一站点一实例的隔离口径与 authFlight / inFlight 一致。 */
  const cache = createHttpCache(maxCacheEntries)
  /** 在飞请求持有的发送序；失效时作水印，回收不可能再被在飞回写用到的旧失效记录。 */
  const activeSeqs = new Set<number>()
  const minActiveSeq = (): number | undefined => activeSeqs.size === 0 ? undefined : Math.min(...activeSeqs)
  const baseHooks: Hooks = {
    beforeRequest: [...(defaults.hooks?.beforeRequest ?? [])],
    beforeSend: [...(defaults.hooks?.beforeSend ?? [])],
    onResponse: [...(defaults.hooks?.onResponse ?? [])],
    onError: [...(defaults.hooks?.onError ?? [])],
    onComplete: [...(defaults.hooks?.onComplete ?? [])],
  }

  /**
   * 一轮失效只通知一次：刷新失败或重发后仍失效时，N 个并发请求会同时走到这里，
   * 通知的用途是「去登录页」，重复触发就会把登录页弹很多次。
   * 复位只认「走鉴权通道的 2xx」：`auth:false` 的公共请求、未配 auth 的请求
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

  /**
   * 实例级在飞去重表：只装尚未 settle 的发送，settle 即删；跨实例不共享。
   * 值里带发送 URL：失效按 URL 前缀清缓存时，同一条在飞请求也要一起摘掉，
   * 否则失效后新发的同键 GET 会搭上失效前那个旧 Promise。
   */
  const inFlight = new Map<string, { readonly url: string; readonly promise: Promise<PlatformResponse<unknown>> }>()

  function dropInFlight(prefixes: readonly string[] | null): void {
    if (prefixes === null) {
      inFlight.clear()
      return
    }
    if (prefixes.length === 0) return
    const normalized = prefixes.map(canonicalUrl)
    for (const [key, item] of inFlight) {
      const url = canonicalUrl(item.url)
      if (normalized.some((prefix) => url.startsWith(prefix))) inFlight.delete(key)
    }
  }

  async function sendOnce(
    url: string,
    method: HttpMethod,
    overrides: RequestOverrides,
    timeout: number | undefined,
    dedupe: boolean,
    identity: SendIdentity,
    prepare: PrepareSend,
  ): Promise<PlatformResponse<unknown>> {
    const faces = getFaces()
    const draftHeader = mergeHeaders(overrides.header)
    const outgoing: PlatformRequestOptions = {
      url: withQuery(joinUrl(options.baseURL, url), overrides.params),
      method,
      data: overrides.data,
      // effective.header 是最终链：base/app/实例/单次/hook/鉴权，调用方不再二次合并。
      header: draftHeader,
      timeout: overrides.timeout === null ? undefined : overrides.timeout ?? timeout,
      signal: overrides.signal,
      responseType: overrides.responseType,
      dataType: overrides.dataType,
      enableCache: overrides.enableCache,
    }
    const send = async (): Promise<PlatformResponse<unknown>> => {
      const header = await prepare(outgoing.url, draftHeader)
      return faces.request<unknown>({ ...outgoing, header })
    }
    if (!dedupe) return send()
    let key: string
    try {
      key = dedupeKey({
        method,
        url: outgoing.url,
        data: outgoing.data,
        header: identity.header,
        authorization: pickAuthorization(outgoing.header),
        timeout: outgoing.timeout,
        responseType: outgoing.responseType,
        dataType: outgoing.dataType,
        enableCache: outgoing.enableCache,
        scope: identity.scope,
      })
    } catch {
      // 循环引用等无法稳定序列化的请求体：宁可不合并，也不能让去重把请求拦下来
      return send()
    }
    const existing = inFlight.get(key)
    if (existing !== undefined) return existing.promise
    // finally 里要按对象身份判断「是不是自己这条」，否则失效摘表后重发的新条目会被旧请求误删。
    // prepare 放在 register 之后：被合并方直接复用 promise，不会重复执行 beforeSend。
    let entry: { url: string; promise: Promise<PlatformResponse<unknown>> } | null = null
    const promise = Promise.resolve().then(send).finally(() => {
      if (entry !== null && inFlight.get(key) === entry) inFlight.delete(key)
    })
    entry = { url: outgoing.url, promise }
    inFlight.set(key, entry)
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
      : (options.timeout ?? kit.request.timeout ?? defaults.timeout ?? 10_000)
    const autoLoading = config.loading ?? options.loading ?? kit.http.loading
    // 与 loading 同一条覆盖链：单次 > 实例 > 配置。一次请求只判定一次。
    // 带 signal 的请求要能单独取消，不参与合流（合并后 A 取消会把 B 一起 abort）。
    const autoDedupe = config.dedupe ?? options.dedupe ?? kit.http.dedupe
    // 过期是否刷新：单次 > 实例 > 默认 true。重发以刷新为前提，不刷新时也不重发。
    const refreshOnExpired = config.refreshOnExpired ?? options.refreshOnExpired ?? true
    // 缓存参数先收口：写方法传 cacheFor、读方法传 invalidates 都是调用错误，不能静默吞掉。
    // cacheFor：不传不用缓存，true 用实例 defaultCacheFor，正数用该时长。
    const force = config.force === true
    if (force && method !== 'GET' && method !== 'HEAD') {
      throw new TypeError('[mp-taro-kit/http] force 只支持 GET / HEAD')
    }
    let cacheFor = resolveCacheFor(config.cacheFor, method, options.defaultCacheFor)
    if (force && cacheFor === null) {
      // force 单独用：按实例 defaultCacheFor 回写；没配就没有可回写的时长。
      if (options.defaultCacheFor === undefined) {
        throw new TypeError('[mp-taro-kit/http] force 需要本次 cacheFor 或实例配置的 defaultCacheFor')
      }
      cacheFor = options.defaultCacheFor
    }
    const invalidates = normalizeInvalidates(config.invalidates, method)
    // force 不参与合流：否则可能搭上写操作之前发出的旧请求，拿回的仍是旧值。
    const dedupe = autoDedupe === true && !force && config.signal === undefined && isDedupeMethod(method)
    // 这条请求是否走鉴权通道：只有它成功才能证明会话恢复，其它 2xx 不能复位失效通知。
    const authActive = auth !== undefined && config.auth !== false && run.expiredOf !== undefined
    const baseHeader = mergeHeaders(defaults.header, kit.request.headers, options.header)
    let ctxData: unknown = config.data
    const state: Record<string, unknown> = {}
    let attemptNo = 1
    let lastStatus = 0
    let lastHeader: Record<string, string> = {}
    /** 本次发送的鉴权头：beforeSend 之后再合并一次，保证库注入鉴权始终最高优先。 */
    let currentAuthHeader: Record<string, string> = {}
    /** beforeSend 失败时的状态码：首次 0；过期重发前失败沿用触发失效那次响应的状态码。 */
    let sendFailureStatus = 0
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
      extra: { header?: Record<string, string>; data?: unknown; cause?: unknown; reason?: AuthErrorReason } = {},
    ): HttpError => new HttpError(kind, message, {
      statusCode,
      data: extra.data,
      header: extra.header,
      request: { url: config.url, method },
      cause: extra.cause,
      reason: extra.reason,
    })
    /**
     * 钩子失败的唯一构造入口。对齐 ky / ofetch / axios：钩子抛出的 HttpError
     * 原样作为本次请求的失败原因（kind / message / data / cause 一律不改写）；
     * 普通 Error 归一成 `kind:'hook'`，保留原始 message 并挂在 cause 上。
     */
    const hookFailure = (
      run: FailedHookRun,
      statusCode: number,
      extra: { header?: Record<string, string>; data?: unknown } = {},
    ): HttpError => {
      if (run.reason === 'threw') {
        if (run.error instanceof HttpError) return run.error
        const message = run.error instanceof Error ? run.error.message : String(run.error)
        return makeError('hook', message || 'hook 抛错', statusCode, { ...extra, cause: run.error })
      }
      const message = run.reason === 'invalid' ? 'invalid-hook-return' : 'hook-stopped'
      return makeError('hook', message, statusCode, {
        ...extra,
        cause: run.reason === 'invalid' ? run.value : undefined,
      })
    }
    /**
     * 每次真正发送前的最后加工：执行 beforeSend（data 只读、header 只作用于本次发送），
     * 钩子失败走统一 hookFailure；鉴权头在钩子之后按最高优先级再合并一次。
     */
    const prepareSend: PrepareSend = async (actualUrl, finalHeader) => {
      const sendCtx: HookContext = {
        url: actualUrl,
        method,
        attempt: attemptNo,
        requestId,
        data: ctxData,
        header: mergeHeaders(finalHeader),
        statusCode: 0,
        responseHeader: {},
        state,
        faces: sharedCtx.faces,
      }
      const prepared = await runHooks(hooks.beforeSend, () => sendCtx)
      if (!prepared.ok) throw hookFailure(prepared, sendFailureStatus)
      return mergeHeaders(sendCtx.header, currentAuthHeader)
    }
    const failWith = async (err: HttpError): Promise<never> => {
      lastStatus = err.statusCode
      if (err.header !== undefined) lastHeader = err.header
      if (err.data !== undefined) sharedCtx.data = err.data
      await runHooks(hooks.onError, () => makeCtx(err.statusCode, err.header ?? lastHeader), 'observer')
      throw err
    }

    // 句柄在 try 之前开、在 finally 里关：任何退出路径（含 hook 短路、超时、取消）都不会漏减。
    const loadingId = autoLoading ? sharedLoadingSlot().show(currentPageKey()) : null
    const ownedSeqs: number[] = []
    try {
      const before = await runHooks(hooks.beforeRequest, () => makeCtx(0, {}))
      if (!before.ok) {
        return failWith(hookFailure(before, 0))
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
      currentAuthHeader = authHeader
      // 鉴权头由库注入，优先级最高：避免手配的 Authorization 盖掉刷新后的 token。
      effective.header = mergeHeaders(sharedCtx.header, authHeader)

      // 缓存键只认稳定字段：hook 注入的 TS / 签名 / trace 不进键，否则每请求都会 miss。
      // 身份默认取鉴权头指纹（换 token 即换键）；显式 cacheScope 优先。去重键用同一份身份。
      let cacheUrl = ''
      let cacheKey: string | null = null
      let sendSeq = 0
      const stableHeader = mergeHeaders(baseHeader, config.header)
      // identity 只由 refreshCacheKey 赋值一次（函数式 cacheScope 每请求只应被调用一次）
      let identity!: SendIdentity
      const refreshCacheKey = (headers: Record<string, string>): void => {
        identity = { header: stableHeader, scope: cacheScopeOf(options.cacheScope, headers) }
        if (cacheFor === null) return
        cacheUrl = withQuery(joinUrl(options.baseURL, config.url), effective.params)
        // 实际发送 URL 保持调用方的参数顺序；键用排序后的等价 URL，避免语义相同却重复缓存
        const keyUrl = withQueryCanonical(joinUrl(options.baseURL, config.url), effective.params)
        cacheKey = cacheKeyOf({
          method,
          url: keyUrl,
          data: effective.data,
          header: stableHeader,
          dataType: effective.dataType,
          responseType: effective.responseType,
          scope: identity.scope,
        })
      }
      refreshCacheKey(authHeader)
      if (cacheKey !== null && !force) {
        const hit = cache.get(cacheKey)
        // 已取消的请求不能拿缓存当成功返回：继续走平台发送，由平台按取消语义拒绝。
        if (hit !== undefined && config.signal?.aborted !== true) {
          // 命中：缓存里存的是 onResponse 之后的最终值，不再重跑 onResponse；
          // beforeRequest / 鉴权 / 等待计数已在上面跑过，onComplete 由 finally 收尾。
          ctxData = hit.data
          sharedCtx.data = hit.data
          lastStatus = hit.statusCode
          lastHeader = { ...hit.header }
          return ctxData as T
        }
      }
      // 发送序在真正发出前分配：后发者才有权覆盖先发者的回写，与响应到达顺序无关
      sendSeq = cache.nextSeq()
      activeSeqs.add(sendSeq)
      ownedSeqs.push(sendSeq)

      let response: PlatformResponse<unknown>
      try {
        response = await run.send({ effective, timeout, dedupe, identity, prepare: prepareSend })
      } catch (err) {
        return failWith(normalizeError(err, run.target))
      }

      if (authActive && run.expiredOf !== undefined) {
        const expiredOf = run.expiredOf
        let expired = false
        try {
          // exhausted：本次判定后是否已无刷新机会；关闭刷新时首轮就没有机会
          expired = await expiredOf(inspectOf(response, attemptNo, false, !refreshOnExpired))
        } catch (error) {
          return failWith(hookFailure({ ok: false, reason: 'threw', error }, response.statusCode, {
            header: response.header, data: response.data,
          }))
        }
        if (expired) {
          if (!refreshOnExpired) {
            return failWith(makeError('auth', '登录态失效', response.statusCode, {
              header: response.header, data: response.data, reason: 'token-expired',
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
              header: response.header, data: response.data, cause: err, reason: 'refresh-failed',
            }))
          }
          // 空头或与本次发送等价的旧凭证都说明刷新没拿到可用新凭证：
          // 按刷新失败收口，避免「请重试 → 再次过期 → 再请重试」的死循环。
          if (
            Object.keys(mergeHeaders(refreshed)).length === 0
            || sameHeaderSet(refreshed, currentAuthHeader)
          ) {
            notifyExhausted({
              reason: 'refresh-failed',
              url: run.target.url,
              method,
              statusCode: response.statusCode,
            })
            return failWith(makeError('auth', '登录态失效（刷新未返回新凭证）', response.statusCode, {
              header: response.header, data: response.data, reason: 'refresh-failed',
            }))
          }
          if (!run.retryOnExpired) {
            // 只刷新不重发：凭证已刷新，调用方重试本次业务操作即可；不通知失效、不写缓存、不清前缀
            return failWith(makeError('auth', '登录态已刷新，请重试', response.statusCode, {
              header: response.header, data: response.data, reason: 'token-refreshed',
            }))
          }
          // 重发用「刷新结果」重建鉴权头，而不是在首发 header 上叠加：
          // 刷新结果已保证非空且不是旧凭证；这里也不顺手复位通知标记，
          // 否则「重发后仍失效」会再通知一次，同一死会话反复弹登录页。
          attemptNo = 2
          sendFailureStatus = response.statusCode
          currentAuthHeader = refreshed
          effective.header = mergeHeaders(sharedCtx.header, refreshed)
          authInjected = Object.keys(mergeHeaders(refreshed)).length > 0
          // 重发用的是新身份：键跟着换，旧 token 下的命中与回写都不能算到新会话头上。
          refreshCacheKey(refreshed)
          sendSeq = cache.nextSeq()
          activeSeqs.add(sendSeq)
          ownedSeqs.push(sendSeq)
          try {
            response = await run.send({ effective, timeout, dedupe, identity, prepare: prepareSend })
          } catch (err) {
            return failWith(normalizeError(err, run.target))
          }
          // 重发后必须再判一次：新 token 也可能已经是过期的，直接当成功会把坏结果显示给用户。
          let stillExpired = false
          try {
            stillExpired = await expiredOf(inspectOf(response, attemptNo, true, true))
          } catch (error) {
            return failWith(hookFailure({ ok: false, reason: 'threw', error }, response.statusCode, {
              header: response.header, data: response.data,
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
              header: response.header, data: response.data, reason: 'still-expired',
            }))
          }
        }
      }

      ctxData = response.data
      sharedCtx.data = response.data
      const outcome = await runHooks(hooks.onResponse, () => makeCtx(response.statusCode, response.header ?? {}))
      if (!outcome.ok) {
        return failWith(hookFailure(outcome, response.statusCode, {
          header: response.header, data: sharedCtx.data,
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
      // 公共请求（auth:false）与没发出鉴权头（空 token）的成功不算证据，不能拿它清标记。
      if (authActive && authInjected) exhaustedNotified = false
      // 只缓存成功响应；写入判定交给缓存：按发送序裁决先后、按 URL 前缀裁决失效范围。
      // 缓存的是 onResponse 之后的最终值，命中时不再重跑 onResponse。
      if (cacheFor !== null && cacheKey !== null) {
        cache.set(cacheKey, {
          data: ctxData,
          statusCode: response.statusCode,
          header: lastHeader,
          url: cacheUrl,
          expiresAt: cacheFor === Infinity ? Infinity : Date.now() + cacheFor,
          seq: sendSeq,
        })
      }
      if (invalidates.length > 0) {
        // 前缀与缓存键同口径：query 按键排序后比对，实际发送 URL 不变。
        const prefixes = invalidates.map((item) => canonicalUrl(joinUrl(options.baseURL, item)))
        cache.invalidate(prefixes, minActiveSeq())
        // 失效同时摘掉在飞的同前缀请求：新发的同键 GET 不能搭上失效前那个旧 Promise
        dropInFlight(prefixes)
      }
      return ctxData as T
    } finally {
      for (const seq of ownedSeqs) activeSeqs.delete(seq)
      if (loadingId !== null) sharedLoadingSlot().hide(loadingId)
      await runHooks(hooks.onComplete, () => makeCtx(lastStatus, lastHeader), 'observer')
    }
  }

  async function request<T>(config: RequestOverrides & { url: string; method?: HttpMethod }): Promise<T> {
    const method = config.method ?? 'GET'
    return dispatch<T>(config, {
      method,
      retryOnExpired: overridesRetryExpired(method, config),
      target: { url: config.url, method },
      expiredOf: auth === undefined ? undefined : (ctx) => auth.isExpired(ctx),
      send: ({ effective, timeout, dedupe, identity, prepare }) =>
        sendOnce(config.url, method, effective, timeout, dedupe, identity, prepare),
    })
  }

  /**
   * multipart 上传：与请求共用鉴权、hooks、错误与等待计数，额外给进度、取消和文件字段。
   * 与 request 的差异都是刻意的：不吃请求超时（走平台默认 60 秒，单次可传）、
   * 过期只刷新不重发（重发上传会消费掉已经用过的文件句柄）、`name` 必填（库不猜默认值）。
   */
  async function upload<T = unknown>(url: string, overrides: UploadOverrides): Promise<T> {
    const { filePath, name, formData, onProgress, ...rest } = overrides
    // 类型层的 Omit 只挡对象字面量；变量形式与 JS 调用仍可能带进来，必须在入口按同一清单拒绝。
    for (const key of Object.keys(rest)) {
      if (UPLOAD_FORBIDDEN_KEYS.includes(key)) {
        throw new TypeError(`[mp-taro-kit/http] upload 不支持 ${key}：上传不重发，也不暴露请求缓存与去重字段`)
      }
    }
    if (typeof filePath !== 'string' || filePath === '') {
      throw new Error('[mp-taro-kit/http] upload 必须给 filePath（chooseImage 等返回的临时路径）')
    }
    if (typeof name !== 'string' || name === '') {
      throw new Error('[mp-taro-kit/http] upload 必须给 name（服务端接收文件的字段名），库不猜默认值')
    }
    const faces = getFaces()
    const uploadFace = faces.upload
    if (typeof uploadFace !== 'function') {
      throw new Error('[mp-taro-kit/http] faces 缺少 upload()；请使用 createKitApp() 或注入 upload 平台方法')
    }
    return dispatch<T>({ ...rest, url }, {
      method: 'POST',
      retryOnExpired: false,
      target: { url, method: 'POST' },
      ownTimeoutOnly: true,
      // 未配 auth 时上传不判失效（与 request 同口径：401 就是普通 HTTP 错）；
      // 配了 auth 时 401 是平台层面的明确信号，再叠加宿主的 isExpired 覆盖「200 + 业务码」的后端。
      expiredOf: auth === undefined
        ? undefined
        : (ctx) => ctx.statusCode === 401 || auth.isExpired(ctx),
      send: async ({ effective, timeout, prepare }) => {
        // 上传不参与去重（POST 一次调用就是一次意图），identity 用不到
        const actualUrl = withQuery(joinUrl(options.baseURL, url), effective.params)
        const header = await prepare(actualUrl, mergeHeaders(effective.header))
        const handle = uploadFace({
          url: actualUrl,
          filePath,
          name,
          formData,
          header,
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
    request: <T>(config: RequestOverrides & { url: string; method?: HttpMethod }) => wrapResult(request<T>(config)),
    get: <T>(url: string, overrides?: RequestOverrides) => wrapResult(request<T>({ ...overrides, url, method: 'GET' })),
    post: <T>(url: string, overrides?: RequestOverrides) => wrapResult(request<T>({ ...overrides, url, method: 'POST' })),
    put: <T>(url: string, overrides?: RequestOverrides) => wrapResult(request<T>({ ...overrides, url, method: 'PUT' })),
    patch: <T>(url: string, overrides?: RequestOverrides) => wrapResult(request<T>({ ...overrides, url, method: 'PATCH' })),
    remove: <T>(url: string, overrides?: RequestOverrides) => wrapResult(request<T>({ ...overrides, url, method: 'DELETE' })),
    head: <T>(url: string, overrides?: RequestOverrides) => wrapResult(request<T>({ ...overrides, url, method: 'HEAD' })),
    invalidateCache: (urls) => {
      if (urls === undefined) {
        cache.invalidate(null, minActiveSeq())
        dropInFlight(null)
        return
      }
      const list = typeof urls === 'string' ? [urls] : urls
      const prefixes: string[] = []
      for (const item of list) {
        if (typeof item !== 'string' || item === '') {
          throw new TypeError('[mp-taro-kit/http] invalidateCache 需要非空 URL')
        }
        prefixes.push(canonicalUrl(joinUrl(options.baseURL, item)))
      }
      cache.invalidate(prefixes, minActiveSeq())
      // 主动失效也要摘掉在飞条目，否则失效后新发的同键 GET 会拿回失效前的旧响应
      dropInFlight(prefixes)
    },
    upload: <T = unknown>(url: string, overrides: UploadOverrides) => wrapResult(upload<T>(url, overrides)),
  }
  return instance
}

export function resetHttpForTests(): void {
  slot().defaults = { timeout: 10_000, header: {}, hooks: {} }
}
