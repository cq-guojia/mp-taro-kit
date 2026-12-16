import { getFaces } from '../platform/configure.js'
import { mergeHeaders } from './url.js'
import { getKitConfig } from '../config/kit-config.js'
import type { HttpMethod, PlatformRequestOptions } from '../platform/faces.js'

export interface PlatformCallOptions {
  url: string
  method?: HttpMethod
  data?: unknown
  header?: Record<string, string>
  timeout?: number
  /** 透传平台 HTTP 缓存开关（weapp / tt 的 `wx.request.enableCache`，默认关）。 */
  enableCache?: boolean
}

export interface PlatformResult<T> {
  /** 与 weapp / storage 统一：布尔结果一律叫 success。 */
  success: boolean
  statusCode: number
  data: T | undefined
  error: string | undefined
}

/**
 * 平台直通请求：只做 `runtime.request.headers` / `timeout` 默认值合并后调平台 API。
 * 不走 `createHttp` 内核——没有 baseURL、鉴权、hook、缓存、并发去重，非 2xx 不抛错，返回 `PlatformResult`。
 * 需要内核能力（重试、鉴权、去重、缓存、上传）用 `createHttp()`；两组 API 名字不同，不能互相替代。
 * 网络失败属于「用户在场」⇒ 返回结果对象而非抛异常；未 configure() 属于「开发者在场」⇒ getFaces 直接抛。
 */
export async function platformRequest<T = unknown>(options: PlatformCallOptions): Promise<PlatformResult<T>> {
  const faces = getFaces()
  const kit = getKitConfig().runtime.request
  const outgoing: PlatformRequestOptions = {
    url: options.url,
    method: options.method ?? 'GET',
    data: options.data,
    header: mergeHeaders(kit.headers, options.header),
    timeout: options.timeout ?? kit.timeout,
    enableCache: options.enableCache,
  }
  try {
    const response = await faces.request<T>(outgoing)
    const statusCode = Number.isFinite(response.statusCode) ? response.statusCode : 0
    const success = statusCode >= 200 && statusCode < 300
    return {
      success,
      statusCode,
      data: response.data,
      error: success ? undefined : `HTTP ${statusCode}`,
    }
  } catch (error) {
    return { success: false, statusCode: 0, data: undefined, error: String(error) }
  }
}

type WithoutUrlMethod = Omit<PlatformCallOptions, 'url' | 'method'>

export function platformGet<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<PlatformResult<T>> {
  return platformRequest<T>({ ...options, url, method: 'GET' })
}

export function platformPost<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<PlatformResult<T>> {
  return platformRequest<T>({ ...options, url, method: 'POST' })
}

export function platformPut<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<PlatformResult<T>> {
  return platformRequest<T>({ ...options, url, method: 'PUT' })
}

export function platformPatch<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<PlatformResult<T>> {
  return platformRequest<T>({ ...options, url, method: 'PATCH' })
}

export function platformDelete<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<PlatformResult<T>> {
  return platformRequest<T>({ ...options, url, method: 'DELETE' })
}
