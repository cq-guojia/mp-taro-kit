import type { HttpMethod, RequestSignal } from '../faces.js'
import type { QueryValue } from '../url.js'

export type ErrorKind = 'network' | 'http' | 'business' | 'timeout' | 'cancelled' | 'hook'

/** 判别联合：ok=true 时 data 收窄为 T；ok=false 带错误分类。 */
export type HttpResult<T = unknown> =
  | { ok: true; statusCode: number; data: T; header?: Record<string, string> }
  | { ok: false; statusCode: number; data?: T; error: string; errorKind: ErrorKind; header?: Record<string, string> }

export interface RequestContext {
  url: string
  method: HttpMethod
  attempt: number
  requestId: number
  data: unknown
  header: Record<string, string>
}

export interface AuthInspectContext {
  statusCode: number
  data: unknown
  header: Record<string, string>
  request: { url: string; method: HttpMethod; attempt: number }
  auth: { attempted: boolean; refreshed: boolean; exhausted: boolean }
}

export interface AuthFailedContext extends AuthInspectContext {
  errorKind: ErrorKind
  error: string
}

/** 消费端写：先读本地、没有就调 API；把结果组装成 header map 返回。 */
export type EnsureAuth = (hint: 'before-send' | 'expired') => Promise<Record<string, string>>

export interface HttpAuth {
  ensureAuth: EnsureAuth
  isExpired(ctx: AuthInspectContext): boolean | Promise<boolean>
  onAuthFailed?(ctx: AuthFailedContext): Promise<{ action: 'retry' | 'fail' } | undefined> | { action: 'retry' | 'fail' } | undefined
}

/** hook 只写 true（继续）/ false（短路）；ctx.data 可改并传给下一个 hook。 */
export interface HookContext<T = unknown> extends RequestContext {
  data: T
  statusCode: number
  responseHeader: Record<string, string>
  state: Record<string, unknown>
  faces: {
    navigateTo(options: { url: string }): Promise<unknown>
    redirectTo(options: { url: string }): Promise<unknown>
    switchTab(options: { url: string }): Promise<unknown>
    reLaunch(options: { url: string }): Promise<unknown>
  }
}

export type Hook<T = unknown> = (ctx: HookContext<T>) => boolean | undefined

export interface Hooks {
  beforeRequest?: readonly Hook[]
  onResponse?: readonly Hook[]
  onError?: readonly Hook[]
  onComplete?: readonly Hook[]
}

/** 数组=追加，null=清空，函数=自算最终链。 */
export type HookPatch = readonly Hook[] | null | ((inherited: readonly Hook[]) => readonly Hook[])

export interface RequestOverrides {
  header?: Record<string, string | null>
  params?: Record<string, QueryValue | readonly QueryValue[]>
  data?: unknown
  timeout?: number | null
  signal?: RequestSignal
  responseType?: 'text' | 'arraybuffer'
  dataType?: 'json' | 'text'
  /** 跳过 token 注入；取 token 的端点必须用它，防递归。 */
  auth?: 'none'
  /** token 失效后是否允许重发（默认按方法白名单）。 */
  retryOnAuth?: boolean
  hooks?: { beforeRequest?: HookPatch; onResponse?: HookPatch; onError?: HookPatch; onComplete?: HookPatch }
}

export interface HttpInstanceOptions {
  baseURL: string
  auth?: HttpAuth
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
}

export interface HttpInstance {
  readonly baseURL: string
  request<T>(config: RequestOverrides & { url: string; method?: HttpMethod }): Promise<HttpResult<T>>
  get<T>(url: string, overrides?: RequestOverrides): Promise<HttpResult<T>>
  post<T>(url: string, overrides?: RequestOverrides): Promise<HttpResult<T>>
  put<T>(url: string, overrides?: RequestOverrides): Promise<HttpResult<T>>
  patch<T>(url: string, overrides?: RequestOverrides): Promise<HttpResult<T>>
  remove<T>(url: string, overrides?: RequestOverrides): Promise<HttpResult<T>>
  head<T>(url: string, overrides?: RequestOverrides): Promise<HttpResult<T>>
}

export interface HttpDefaults {
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
}

export type HttpFactory = (options: HttpInstanceOptions) => HttpInstance

/** token 失效自动重发的方法白名单，对齐 ky / axios-retry。 */
export const RETRYABLE_METHODS: readonly HttpMethod[] = ['GET', 'PUT', 'HEAD', 'DELETE']
