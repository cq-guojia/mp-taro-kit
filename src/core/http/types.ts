import type { HttpMethod, RequestSignal, UploadProgress } from '../faces.js'
import type { QueryValue } from '../url.js'

export type { UploadProgress }

export type ErrorKind = 'network' | 'http' | 'business' | 'timeout' | 'cancelled' | 'hook' | 'auth'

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
  /** 这条通道的最终返回体形状：upload 默认已解析 JSON，`dataType:'text'` 时是字符串 */
  data: unknown
  header: Record<string, string>
  request: { url: string; method: HttpMethod; attempt: number }
  auth: {
    /** 这条请求走了鉴权通道 */
    attempted: boolean
    /** 本次判定发生在「重取 token 之后」——用来区分首次过期与重发后再次过期 */
    refreshed: boolean
    /** 本次判定已经用掉最后的刷新机会（不可重发的通道首轮即为 true）；再失效就没有下一次了 */
    exhausted: boolean
  }
}

/**
 * 由调用方实现取 token 逻辑并返回要注入的请求头，库不假设 token 来源。
 *
 * `isExpired` 必须只看响应（`statusCode` / `data` / `header`）：`request.attempt`
 * 在重发后会变成 2，按它分支会把「重发后仍失效」误判成正常。
 */
export type EnsureAuth = (hint: 'before-send' | 'expired') => Promise<Record<string, string>>

export interface HttpAuth {
  ensureAuth: EnsureAuth
  isExpired(ctx: AuthInspectContext): boolean | Promise<boolean>
}

/** 登录态确定救不回来时抛给 `onExhausted` 的信息；一轮失效只回调一次。 */
export interface AuthExhaustedInfo {
  /** refresh-failed：重新取 token 本身失败；still-expired：重取成功但重发后仍然失效。 */
  reason: 'refresh-failed' | 'still-expired'
  /** 调用方传入的 url（不拼 baseURL），与 `HttpError.request.url` 同口径。 */
  url: string
  method: HttpMethod
  statusCode: number
  /** 仅 refresh-failed 带：重新取 token 抛出的原始错误。 */
  error?: unknown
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
  /**
   * 透传平台的 HTTP 缓存开关（weapp / tt 的 `wx.request.enableCache`，默认关）。
   * 只是允许平台按 HTTP 语义缓存，缓存键与过期由平台和服务端响应头决定，JS 侧不可见、不可清。
   */
  enableCache?: boolean
  /**
   * 这条请求是否参与并发去重；不写则跟随实例 `dedupe` / 配置 `runtime.http.dedupe`。
   * 只有 GET / HEAD 参与；带 `signal` 的请求不参与——合并后 A 取消会把 B 一起 abort。
   */
  dedupe?: boolean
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

/** 上传没有请求体，字段换成文件与表单；其余覆盖项与 request 同义。上传固定不重发，故不暴露 `retryOnAuth`。 */
export interface UploadOverrides extends Omit<RequestOverrides, 'data' | 'responseType' | 'retryOnAuth' | 'enableCache' | 'dedupe'> {
  /** 临时文件路径（chooseImage / chooseMedia 的 tempFilePath） */
  filePath: string
  /** 服务端接收文件的字段名，必填：默认值填错只会在服务端变成难查的缺字段 */
  name: string
  /** 额外表单字段 */
  formData?: Record<string, unknown>
  /** 上传进度；回调抛错不影响上传 */
  onProgress?: (progress: UploadProgress) => void
}

export interface HttpInstanceOptions {
  baseURL: string
  auth?: HttpAuth
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
  /**
   * 登录态确定救不回来时回调：重新取 token 失败（`refresh-failed`），或重取后重发仍失效
   * （`still-expired`）。一轮失效只回调一次，并发请求不会把登录页弹多次；
   * 拿到「带鉴权头的 2xx」才算会话恢复，下一轮失效可以再次回调（空 token 的公共请求
   * 成功不是证据）；刷新出非空头只让重发请求带上鉴权头，重发没成功仍不算恢复
   * （ensureAuth 可能把同一个旧 token 原样返回）。
   * 作用域是实例级（一站点一实例）：多个实例各自通知一次。
   * 非幂等方法（含上传）失效不会走到这里——那只是这条请求不能重发，不代表会话已死。
   * 回调可以是 async；它抛错不会影响请求结果。
   */
  onExhausted?: (info: AuthExhaustedInfo) => void | Promise<void>
  /**
   * 自动挂全局 Loading：每个请求在发出前 +1、结束（成功 / 失败 / 取消 / hook 短路）时 −1，
   * 计数并发累加、全部结束才归零。不传时取配置真源 `runtime.http.loading`（默认关），
   * 单次请求还能用 `RequestOverrides.loading` 覆盖。界面由消费端自己订阅 `useLoadingState()` 渲染，库不提供默认 UI。
   */
  loading?: boolean | undefined
  /**
   * 并发去重默认开关：同一实例里「方法 + 最终 URL + 参数 + 请求头 + 传输口径」完全相同的
   * GET / HEAD 同时在飞时只发一次，后者共享前者的 Promise 与响应对象（settle 即拆，不是缓存）。
   * 不传时取配置真源 `runtime.http.dedupe`（默认开），单次请求可用 `RequestOverrides.dedupe` 覆盖。
   * 带 `signal` 的请求不参与；POST / PUT / PATCH / DELETE 与上传一律不合并。
   */
  dedupe?: boolean | undefined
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
  /**
   * multipart 上传：与请求共用鉴权、hooks、错误与等待计数。
   * 默认按 `dataType:'json'` 解析返回体（解不开就原样返回字符串），所以默认泛型是 `unknown`——
   * 要确定拿到字符串就显式写 `upload<string>(url, { dataType: 'text' })`。
   * 401 不自动重发，超时不吃请求默认值（走平台默认 60 秒，单次可传）。
   */
  upload<T = unknown>(url: string, overrides: UploadOverrides): Promise<T>
}

export interface HttpDefaults {
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
}

export type HttpFactory = (options: HttpInstanceOptions) => HttpInstance

/** token 失效自动重发的方法白名单，对齐 ky / axios-retry。 */
export const RETRYABLE_METHODS: readonly HttpMethod[] = ['GET', 'PUT', 'HEAD', 'DELETE']
