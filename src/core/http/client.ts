import { createSingleton } from '../../runtime/singleton.js'
import { sharedLoadingSlot } from '../../runtime/loading-slot.js'
import { currentPageKey } from '../../runtime/page-route.js'
import { getConfigureHeadersOverride, getConfigureTimeoutOverride, getFaces } from '../configure.js'
import { getKitConfig } from '../../runtime/kit-config.js'
import type { HttpMethod, PlatformResponse } from '../faces.js'
import { joinUrl, mergeHeaders, withQuery } from '../url.js'
import { HttpError, normalizeError } from './error.js'
import {
  RETRYABLE_METHODS,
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

/** 内置 Bearer 默认：取 token 消费端写，本助手只组装 header。 */
export function bearerAuth(
  getToken: () => string | undefined | Promise<string | undefined>,
  isExpired: (ctx: { statusCode: number; data: unknown }) => boolean,
): HttpAuth {
  return {
    ensureAuth: async (): Promise<Record<string, string>> => {
      const token = await getToken()
      const headers: Record<string, string> = {}
      if (token !== undefined) headers.Authorization = `Bearer ${token}`
      return headers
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

  async function sendOnce(
    url: string,
    method: HttpMethod,
    overrides: RequestOverrides,
    timeout: number,
  ): Promise<PlatformResponse<unknown>> {
    const faces = getFaces()
    const outgoing = {
      url: withQuery(joinUrl(options.baseURL, url), overrides.params),
      method,
      data: overrides.data,
      // effective.header 是最终链：base/app/实例/单次/hook/鉴权，调用方不再二次合并。
    header: mergeHeaders(overrides.header),
      timeout: overrides.timeout === null ? undefined : overrides.timeout ?? timeout,
      signal: overrides.signal,
      responseType: overrides.responseType,
      dataType: overrides.dataType,
    }
    return faces.request<unknown>(outgoing)
  }

  async function request<T>(config: RequestOverrides & { url: string; method?: HttpMethod }): Promise<T> {
    const method = config.method ?? 'GET'
    const requestId = nextRequestId()
    const hooks = mergeHooks(baseHooks, options.hooks, config.hooks)
    // 配置在 app 入口注入，而实例常在模块顶层先建好：默认值必须到请求时才读。
    // 一次请求只判定一次，句柄开关与收口共用同一个结论，配置在飞行中被改也不会漏减。
    const kit = getKitConfig().runtime
    const timeout = options.timeout ?? getConfigureTimeoutOverride() ?? kit.core.timeout ?? defaults.timeout ?? 10_000
    const autoLoading = config.loading ?? options.loading ?? kit.http.loading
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
        return failWith(normalizeError(err, { url: config.url, method }))
      }
      // 鉴权头由库注入，优先级最高：避免手配的 Authorization 盖掉刷新后的 token。
      effective.header = mergeHeaders(sharedCtx.header, authHeader)

      let response: PlatformResponse<unknown>
      try {
        response = await sendOnce(config.url, method, effective, timeout)
      } catch (err) {
        return failWith(normalizeError(err, { url: config.url, method }))
      }

      if (auth !== undefined && config.auth !== 'none') {
        const inspect = {
          statusCode: response.statusCode,
          data: response.data,
          header: response.header ?? {},
          request: { url: config.url, method, attempt: attemptNo },
          auth: { attempted: true, refreshed: false, exhausted: false },
        }
        let expired = false
        try {
          expired = await auth.isExpired(inspect)
        } catch (err) {
          return failWith(makeError('hook', 'isExpired 异常', response.statusCode, {
            header: response.header, data: response.data, cause: err,
          }))
        }
        if (expired) {
          if (!overridesRetryable(method, config)) {
            return failWith(makeError('business', '登录态失效', response.statusCode, {
              header: response.header, data: response.data,
            }))
          }
          let refreshed: Record<string, string>
          try {
            refreshed = await singleFlight(authFlight, 'expired', () => auth.ensureAuth('expired'))
          } catch (err) {
            const normalized = normalizeError(err, { url: config.url, method })
            return failWith(makeError(normalized.kind, normalized.message, response.statusCode, {
              header: response.header, data: response.data, cause: err,
            }))
          }
          attemptNo = 2
          effective.header = mergeHeaders(effective.header, refreshed)
          try {
            response = await sendOnce(config.url, method, effective, timeout)
          } catch (err) {
            return failWith(normalizeError(err, { url: config.url, method }))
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
      return ctxData as T
    } finally {
      if (loadingId !== null) sharedLoadingSlot().hide(loadingId)
      await runHooks(hooks.onComplete, () => makeCtx(lastStatus, lastHeader), () => {}, true)
    }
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
  }
  return instance
}

export function resetHttpForTests(): void {
  slot().defaults = { timeout: 10_000, header: {}, hooks: {} }
}
