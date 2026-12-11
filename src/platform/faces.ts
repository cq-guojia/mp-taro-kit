/**
 * 平台能力的最小本地接口面：只声明本库真正会调的那几个，不 import @tarojs/taro。
 * 宿主在 app 入口用 configure() 注入一次；库不与宿主的 Taro 类型版本焊死，也不引入平台类型依赖。
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD'

/** 最小取消信号：不引用 DOM AbortSignal，core 保持零平台类型依赖。 */
export interface RequestSignal {
  readonly aborted: boolean
  addEventListener(event: 'abort', listener: () => void): void
  removeEventListener(event: 'abort', listener: () => void): void
}

export interface PlatformRequestOptions {
  url: string
  method: HttpMethod
  data?: unknown
  header?: Record<string, string>
  timeout?: number
  signal?: RequestSignal
  responseType?: 'text' | 'arraybuffer'
  dataType?: 'json' | 'text'
  /**
   * 透传平台的 HTTP 缓存开关（Taro `wx.request` 的 `enableCache`，仅 weapp / tt，基础库 2.10.4+，默认 false）。
   * 开不开只是「允许平台按 HTTP 语义缓存」，缓存键与过期时间由平台和服务端响应头决定，
   * JS 侧既读不到也清不掉；带身份的 GET 需要服务端给 `Cache-Control: private` / `no-store`。
   */
  enableCache?: boolean
}

export interface PlatformResponse<T> {
  statusCode: number
  data: T
  header?: Record<string, string>
}

/** 上传进度事件；字段名对齐 Taro `UploadTask.onProgressUpdate`。 */
export interface UploadProgress {
  /** 0~100 的整数百分比 */
  progress: number
  totalBytesSent: number
  totalBytesExpectedToSend: number
}

export interface PlatformUploadOptions {
  url: string
  filePath: string
  /** 服务端接收文件的字段名 */
  name: string
  header?: Record<string, string>
  formData?: Record<string, unknown>
  timeout?: number
  signal?: RequestSignal
}

/** 上传任务的最小形状：进度与取消都只能从它拿。 */
export interface PlatformUploadTask {
  abort(): void
  onProgressUpdate(listener: (event: UploadProgress) => void): void
}

/** 上传一次要同时给出「结果」和「任务」：只给 Promise 就再也拿不到进度与取消入口。 */
export interface PlatformUploadHandle {
  task: PlatformUploadTask
  response: Promise<PlatformResponse<string>>
}

export interface NavigateOptions {
  url: string
  params?: Record<string, string | number | boolean | undefined>
}

/** 页面栈条目的最小形状；实现必须返回平台页面对象本体，不映射成新对象。 */
export interface PageStackEntry {
  route?: string
  path?: string
}

export interface PlatformFaces {
  request<T>(options: PlatformRequestOptions): Promise<PlatformResponse<T>>
  navigateTo(options: NavigateOptions): Promise<unknown>
  redirectTo(options: NavigateOptions): Promise<unknown>
  switchTab(options: NavigateOptions): Promise<unknown>
  navigateBack(delta?: number): Promise<unknown>
  getPageStack(): readonly PageStackEntry[]
  reLaunch(options: NavigateOptions): Promise<unknown>
  /**
   * 泛型平台方法入口：库调用任意 Taro 方法的唯一通道，参数按位置透传
   * （`Taro.setStorageSync(key, data)` 这类多参 API 也走这里）。
   * 可选：只有使用 `weapp.call` / `weapp.callSync` 的宿主才需要注入；
   * `createKitApp` 默认提供，直接 configure() 的宿主可以不传。
   */
  invoke?(name: string, ...args: unknown[]): unknown
  /**
   * multipart 上传的宿主实现。可选：只有使用 `HttpInstance.upload` 的宿主才需要注入；
   * `createKitApp` 默认提供，直接 configure() 的宿主可以不传（调用时会明确报错）。
   */
  upload?(options: PlatformUploadOptions): PlatformUploadHandle
}
