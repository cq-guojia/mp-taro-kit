import type { HttpMethod, RequestSignal } from '../faces.js'
import type { QueryValue } from '../url.js'

export type ErrorKind = 'network' | 'http' | 'business' | 'timeout' | 'cancelled' | 'hook'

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

/** 由调用方实现取 token 逻辑并返回要注入的请求头，库不假设 token 来源。 */
export type EnsureAuth = (hint: 'before-send' | 'expired') => Promise<Record<string, string>>

export interface HttpAuth {
  ensureAuth: EnsureAuth
  isExpired(ctx: AuthInspectContext): boolean | Promise<boolean>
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
  /**
   * 这一条请求是否自动计入全局等待计数；不写则跟随实例配置。
   * `false` 给轮询 / 埋点 / 静默刷新，`true` 让全局关闭下的单条请求计数。
   */
  loading?: boolean | undefined
  hooks?: { beforeRequest?: HookPatch; onResponse?: HookPatch; onError?: HookPatch; onComplete?: HookPatch }
}

export interface HttpInstanceOptions {
  baseURL: string
  auth?: HttpAuth
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
  /**
   * 自动挂全局 Loading：每个请求在发出前 +1、结束（成功 / 失败 / 取消 / hook 短路）时 −1，
   * 计数并发累加、全部结束才归零。不传时取配置真源 `runtime.http.loading`（默认关），
   * 单次请求还能用 `RequestOverrides.loading` 覆盖。界面由消费端自己订阅 `useLoadingState()` 渲染，库不提供默认 UI。
   */
  loading?: boolean | undefined
}

export interface HttpInstance {
  readonly baseURL: string
  /** 成功直接返回响应数据，失败抛 HttpError。 */
  request<T>(config: RequestOverrides & { url: string; method?: HttpMethod }): Promise<T>
  get<T>(url: string, overrides?: RequestOverrides): Promise<T>
  post<T>(url: string, overrides?: RequestOverrides): Promise<T>
  put<T>(url: string, overrides?: RequestOverrides): Promise<T>
  patch<T>(url: string, overrides?: RequestOverrides): Promise<T>
  remove<T>(url: string, overrides?: RequestOverrides): Promise<T>
  head<T>(url: string, overrides?: RequestOverrides): Promise<T>
}

export interface HttpDefaults {
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
}

export type HttpFactory = (options: HttpInstanceOptions) => HttpInstance

/** token 失效自动重发的方法白名单，对齐 ky / axios-retry。 */
export const RETRYABLE_METHODS: readonly HttpMethod[] = ['GET', 'PUT', 'HEAD', 'DELETE']
