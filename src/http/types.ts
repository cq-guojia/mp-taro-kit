import type { Result } from 'js-utils-depot/result'
import type { HttpMethod, RequestSignal, UploadProgress } from '../platform/faces.js'
import type { QueryValue } from './url.js'

export type { UploadProgress }

export type ErrorKind = 'network' | 'http' | 'business' | 'timeout' | 'cancelled' | 'hook' | 'auth'

/** 鉴权失败在 `HttpError.reason` 上的标准原因；宿主按 `error.cause.reason` 判定，不解析响应体。 */
export type AuthErrorReason = 'token-expired' | 'token-refreshed' | 'refresh-failed' | 'still-expired'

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
    /** 本次判定后已无刷新机会：`refreshOnExpired:false` 首轮为 true；可刷新时首轮为 false，重发后二次判定为 true */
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

/**
 * hook 返回 true / undefined 继续，返回 false 短路；`ctx.data` 可改并传给下一个 hook。
 * 允许异步与抛错：
 * - `onResponse` 中抛出 `HttpError`（如 `kind:'business'`）会原样成为本次请求的失败原因，
 *   message / data / cause 不被改写（对齐 ky / ofetch / axios 的拦截器语义）；
 * - 抛出普通 `Error` 会归一成 `HttpError('hook', 原 message, { cause })`，保留原始 message 与 cause；
 * - `onError` / `onComplete` 是旁路观察钩子，其抛错不影响请求结果。
 */
export type Hook<T = unknown> = (ctx: HookContext<T>) => boolean | undefined | Promise<boolean | undefined>

export interface Hooks {
  beforeRequest?: readonly Hook[]
  beforeSend?: readonly Hook[]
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
   * 只有 GET / HEAD 参与；带 `signal` 或 `force` 的请求不参与——合并后 A 取消会把 B 一起 abort，
   * force 搭上写之前的旧请求则拿不到新值。
   */
  dedupe?: boolean
  /**
   * 这次 GET / HEAD 的 JS 级缓存时长（毫秒）。
   * - 不传：不使用缓存（实例配了默认时长也不会隐式开启）；
   * - `true`：使用实例 `createHttp({ defaultCacheFor })` 配的默认时长；实例没配就抛 TypeError；
   * - 正数：用这个时长；`Infinity` 表示实例存活期内不过期；
   * - `0` / 负数 / `false`：非法值，直接抛 TypeError（不用缓存就不要传）；
   * - 只允许 GET / HEAD：写请求传 `true` / 正数会抛 TypeError。
   *
   * `cacheFor` 是**写入时**的寿命，不是读取方的最大接受年龄：同一个键先按 10 分钟写入，
   * 5 分钟后调用方即使传 5 分钟也会命中；传更大也不会给旧条目续命。一个接口只应有一个
   * TTL；需要不同新鲜度，用不同 URL / 参数或 `force`。
   *
   * 缓存键由稳定字段构成（方法、最终 URL 含 params 且按键排序归一、请求体、显式请求头、身份 scope、
   * `responseType` / `dataType` 按归一口径入键），不含 `beforeRequest` / `beforeSend` 注入的易变头（时间戳 / 签名 / trace id）；
   * 身份默认取鉴权头指纹，换 token 即换键。完整口径见 docs/api/http.md。
   */
  cacheFor?: number | true
  /**
   * 跳过读缓存，成功后按「本次 `cacheFor` 数字」或「实例 `defaultCacheFor`」回写
   * （给下拉刷新 / 写后刷新用）。两者都没有可回写的时长就抛 TypeError；
   * 只支持 GET / HEAD；不参与在飞去重——否则可能搭上写操作之前发出的旧请求，拿回的仍是旧值。
   */
  force?: boolean
  /**
   * 写请求成功后要清掉的 GET 缓存，按「最终 URL 前缀」匹配（含 params，`/user` 会连
   * `/user/login` 一起清，宁可多清不可少清）；只允许非 GET / HEAD。
   */
  invalidates?: readonly string[]
  /** 本次跳过 token 注入；不传 = 继承实例鉴权。取 token 的端点必须传 false 防递归。 */
  auth?: false
  /**
   * 过期判定成立时是否刷新一次凭证（`ensureAuth('expired')`，实例 expired 单飞）。
   * 不传则跟随实例 `refreshOnExpired`，默认 `true`；`false` 时不刷新，且重发以刷新为前提，所以也不重发。
   */
  refreshOnExpired?: boolean
  /** 刷新成功后是否重发原请求一次（默认按方法白名单：GET/PUT/HEAD/DELETE 为 true，其余 false）。 */
  retryOnExpired?: boolean
  /**
   * 这一条请求是否自动计入全局等待计数；不写则跟随实例配置。
   * `false` 给轮询 / 埋点 / 静默刷新，`true` 让全局关闭下的单条请求计数。
   */
  loading?: boolean | undefined
  hooks?: {
    beforeRequest?: HookPatch
    beforeSend?: HookPatch
    onResponse?: HookPatch
    onError?: HookPatch
    onComplete?: HookPatch
  }
}

/** 上传没有请求体，字段换成文件与表单；其余覆盖项与 request 同义。上传固定不重发，只可刷新，不暴露请求缓存与去重。 */
export interface UploadOverrides extends Omit<RequestOverrides, 'data' | 'responseType' | 'retryOnExpired' | 'enableCache' | 'dedupe' | 'cacheFor' | 'force' | 'invalidates'> {
  /** 显式写成 never：变量形式传参也在编译期拒绝，运行时由 client.ts 的同名清单兜底 */
  data?: never
  responseType?: never
  retryOnExpired?: never
  enableCache?: never
  dedupe?: never
  cacheFor?: never
  force?: never
  invalidates?: never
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
  /** 过期判定成立时是否刷新一次凭证（`ensureAuth('expired')`）；实例默认 `true`，请求级可覆盖。 */
  refreshOnExpired?: boolean
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
  /**
   * 登录态确定救不回来时回调：重新取 token 失败（`refresh-failed`，含抛错、返回空头或返回与本次发送
   * 等价的旧凭证），或重取后重发仍失效（`still-expired`）。一轮失效只回调一次，并发请求不会把登录页弹多次；
   * 拿到「带鉴权头的 2xx」才算会话恢复，下一轮失效可以再次触发（空 token 的公共请求成功不是证据）。
   * 作用域是实例级（一站点一实例）：多个实例各自通知一次。
   * 非幂等方法（含上传）默认「只刷新不重发」，刷新失败同样会回调；只有 `refreshOnExpired:false` 时
   * 不刷新也不回调。回调可以是 async；它抛错不会影响请求结果。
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
  /**
   * 请求缓存与并发去重的实例级身份作用域：不传时用鉴权头指纹（token 变 → 键变，换号不会串数据）；
   * 传字符串固定值，或传函数每次请求取（例如当前用户 id）。两处键共用这个 scope：
   * 去重键另外还会取最终 `authorization`，所以固定 scope 也不会让不同会话合并。
   * 公共接口（无鉴权头）默认空 scope；若同一实例会切换账号，请传 `cacheScope` 或登出时 `invalidateCache()`。
   */
  cacheScope?: string | (() => string | undefined)
  /**
   * 缓存默认时长（毫秒），只给单次 `cacheFor: true` / `force` 取值用。
   * **不是「默认开启缓存」**：不写 `cacheFor` 的请求照样不缓存。
   * 必须是 > 0 的数；不传表示没有默认时长（此时 `cacheFor: true` 与裸 `force` 会抛错）。
   */
  defaultCacheFor?: number
  /**
   * 实例内存缓存最多保留多少条，默认 100；满了淘汰最久未使用的。
   * 读写时顺带清理已过期条目，避免长驻 Map 无上限增长。
   */
  maxCacheEntries?: number
}

export interface HttpInstance {
  readonly baseURL: string
  /** 请求成败翻成 Result：2xx 且 hooks 未抛错为成功；失败不抛 HttpError，参数非法 TypeError 照抛。 */
  request<T>(config: RequestOverrides & { url: string; method?: HttpMethod }): Promise<Result<T>>
  get<T>(url: string, overrides?: RequestOverrides): Promise<Result<T>>
  post<T>(url: string, overrides?: RequestOverrides): Promise<Result<T>>
  put<T>(url: string, overrides?: RequestOverrides): Promise<Result<T>>
  patch<T>(url: string, overrides?: RequestOverrides): Promise<Result<T>>
  remove<T>(url: string, overrides?: RequestOverrides): Promise<Result<T>>
  head<T>(url: string, overrides?: RequestOverrides): Promise<Result<T>>
  /**
   * 主动失效：传 URL（逻辑路径或绝对 URL）按前缀清缓存；不传清空实例全部缓存。
   * 写请求上的 `invalidates` 是声明式版本：写成功（2xx）后自动执行。
   */
  invalidateCache(urls?: string | readonly string[]): void
  /**
   * multipart 上传：与请求共用鉴权、hooks、错误与等待计数。
   * 默认按 `dataType:'json'` 解析返回体（解不开就原样返回字符串），所以默认泛型是 `unknown`——
   * 要确定拿到字符串就显式写 `upload<string>(url, { dataType: 'text' })`。
   * 过期默认只刷新不重发（`refreshOnExpired:false` 时不刷新），超时不吃请求默认值（走平台默认 60 秒，单次可传）。
   */
  upload<T = unknown>(url: string, overrides: UploadOverrides): Promise<Result<T>>
}

/**
 * @deprecated 仅保留历史类型出口，库内已不再使用；新代码请直接用 HttpInstanceOptions。
 */
export interface HttpDefaults {
  timeout?: number
  header?: Record<string, string>
  hooks?: Hooks
}

export type HttpFactory = (options: HttpInstanceOptions) => HttpInstance

/** 登录态过期后默认重发的方法白名单，对齐 ky / axios-retry。 */
export const RETRYABLE_METHODS: readonly HttpMethod[] = ['GET', 'PUT', 'HEAD', 'DELETE']
