import { createSingleton } from '../../runtime/singleton.js'
import { getFaces } from '../configure.js'
import type { HttpMethod, PlatformResponse } from '../faces.js'
import { joinUrl, mergeHeaders, withQuery } from '../url.js'
import { fail, normalizeError } from './error.js'
import {
  RETRYABLE_METHODS,
  type HttpAuth,
  type HttpDefaults,
  type HttpInstance,
  type HttpInstanceOptions,
  type HttpResult,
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

type AuthResult = { kind: 'ok'; headers: Record<string, string> } | { kind: 'fail'; result: HttpResult }

async function resolveAuth(
  cell: AuthFlight,
  auth: HttpAuth | undefined,
  config: RequestOverrides,
): Promise<AuthResult> {
  if (auth === undefined || config.auth === 'none') return { kind: 'ok', headers: {} }
  try {
    const headers = await singleFlight(cell, 'before-send', () => auth.ensureAuth('before-send'))
    return { kind: 'ok', headers }
  } catch (err) {
    const normalized = normalizeError(err)
    return { kind: 'fail', result: fail(0, normalized.message, normalized.kind) }
  }
}

export function createHttp(options: HttpInstanceOptions): HttpInstance {
  const s = slot()
  const authFlight: AuthFlight = { 'before-send': null, expired: null }
  const defaults = s.defaults
  const auth = options.auth
  const baseHeader = mergeHeaders(defaults.header, options.header)
  const baseHooks: Hooks = {
    beforeRequest: [...(defaults.hooks?.beforeRequest ?? [])],
    onResponse: [...(defaults.hooks?.onResponse ?? [])],
    onError: [...(defaults.hooks?.onError ?? [])],
    onComplete: [...(defaults.hooks?.onComplete ?? [])],
  }
  const timeout = options.timeout ?? defaults.timeout ?? 10_000

  async function sendOnce(
    url: string,
    method: HttpMethod,
    overrides: RequestOverrides,
    authHeader: Record<string, string>,
  ): Promise<{ response?: PlatformResponse<unknown>; result?: HttpResult }> {
    const faces = getFaces()
    const outgoing = {
      url: withQuery(joinUrl(options.baseURL, url), overrides.params),
      method,
      data: overrides.data,
      header: mergeHeaders(baseHeader, authHeader, overrides.header),
      timeout: overrides.timeout === null ? undefined : overrides.timeout ?? timeout,
      signal: overrides.signal,
      responseType: overrides.responseType,
      dataType: overrides.dataType,
    }
    try {
      const response = await faces.request<unknown>(outgoing)
      return { response }
    } catch (err) {
      const normalized = normalizeError(err)
      return { result: fail(0, normalized.message, normalized.kind) }
    }
  }

  async function request<T>(config: RequestOverrides & { url: string; method?: HttpMethod }): Promise<HttpResult<T>> {
    const method = config.method ?? 'GET'
    const requestId = nextRequestId()
    const hooks = mergeHooks(baseHooks, options.hooks, config.hooks)
    let ctxData: unknown = config.data
    const state: Record<string, unknown> = {}
    let invalidHook = false
    let attemptNo = 1
    let lastStatus = 0
    let lastHeader: Record<string, string> = {}
    const faces = getFaces()
    const finishFail = (statusCode: number, error: string, errorKind: 'network'|'http'|'business'|'timeout'|'cancelled'|'hook', extra: { header?: Record<string, string> } = {}): HttpResult<T> => {
      lastStatus = statusCode
      if (extra.header !== undefined) lastHeader = extra.header
      const result = fail<T>(statusCode, error, errorKind, extra)
      void runHooks(hooks.onError, () => makeCtx(statusCode, extra.header ?? lastHeader), () => {}, true)
      return result
    }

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

    try {
      const beforeOk = await runHooks(hooks.beforeRequest, () => makeCtx(0, {}), () => { invalidHook = true })
      if (!beforeOk) {
        return invalidHook ? finishFail(0, 'invalid-hook-return', 'hook') : finishFail(0, 'hook-stopped', 'hook')
      }
      ctxData = sharedCtx.data
      const effective: RequestOverrides = { ...config, data: ctxData }

      const authHeader = await resolveAuth(authFlight, auth, config)
      if (authHeader.kind === 'fail') {
        const r = authHeader.result as HttpResult<T>
        void runHooks(hooks.onError, () => makeCtx(0, {}), () => {}, true)
        return r
      }

      let attempt = await sendOnce(config.url, method, effective, authHeader.headers)
      if (attempt.result !== undefined) {
        void runHooks(hooks.onError, () => makeCtx(0, {}), () => {}, true)
        return attempt.result as HttpResult<T>
      }

      if (auth !== undefined && config.auth !== 'none' && attempt.response !== undefined) {
        const response = attempt.response
        const inspect = {
          statusCode: response.statusCode,
          data: response.data,
          header: response.header ?? {},
          request: { url: config.url, method, attempt: 1 },
          auth: { attempted: true, refreshed: false, exhausted: false },
        }
        let expired = false
        try { expired = await auth.isExpired(inspect) } catch { return finishFail(response.statusCode, 'isExpired 异常', 'hook', { header: response.header }) }
        if (expired) {
          if (!overridesRetryable(method, config)) {
            return finishFail(response.statusCode, '登录态失效', 'business', { header: response.header })
          }
          const refreshed = await singleFlight(authFlight, 'expired', () => auth.ensureAuth('expired')).then(
            (headers) => ({ headers }),
            (err) => ({ error: normalizeError(err) }),
          )
          if ('error' in refreshed) {
            return finishFail(response.statusCode, refreshed.error.message, refreshed.error.kind, { header: response.header })
          }
          attemptNo = 2
          attempt = await sendOnce(config.url, method, effective, refreshed.headers)
          if (attempt.result !== undefined) {
            void runHooks(hooks.onError, () => makeCtx(0, {}), () => {}, true)
            return attempt.result as HttpResult<T>
          }
        }
      }

      const final = attempt.response!
      ctxData = final.data
      sharedCtx.data = final.data
      const responseOk = await runHooks(hooks.onResponse, () => makeCtx(final.statusCode, final.header ?? {}), () => { invalidHook = true })
      if (!responseOk) {
        return invalidHook
          ? finishFail(final.statusCode, 'invalid-hook-return', 'hook', { header: final.header })
          : finishFail(final.statusCode, 'hook-stopped', 'hook', { header: final.header })
      }
      ctxData = sharedCtx.data
      lastStatus = final.statusCode
      lastHeader = mergeHeaders(final.header ?? {})
      if (final.statusCode < 200 || final.statusCode >= 300) {
        return finishFail(final.statusCode, `HTTP ${final.statusCode}`, 'http', { header: lastHeader })
      }
      return { ok: true, statusCode: final.statusCode, data: ctxData as T, header: lastHeader }
    } finally {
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
