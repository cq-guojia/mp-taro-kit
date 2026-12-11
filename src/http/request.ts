import { getConfigureHeadersOverride, getConfigureTimeoutOverride, getFaces } from '../platform/configure.js'
import { mergeHeaders } from './url.js'
import { getKitConfig } from '../config/kit-config.js'
import type { HttpMethod, PlatformRequestOptions } from '../platform/faces.js'

export interface RequestOptions {
  url: string
  method?: HttpMethod
  data?: unknown
  header?: Record<string, string>
  timeout?: number
  /** 透传平台 HTTP 缓存开关（weapp / tt 的 `wx.request.enableCache`，默认关）。 */
  enableCache?: boolean
}

export interface HttpResult<T> {
  /** 与 weapp / storage 统一：布尔结果一律叫 success。 */
  success: boolean
  statusCode: number
  data: T | undefined
  error: string | undefined
}

/**
 * 网络失败属于「用户在场」⇒ 返回结果对象而非抛异常；
 * 未 configure() 属于「开发者在场」⇒ getConfig / getFaces 直接抛。
 */
export async function request<T = unknown>(options: RequestOptions): Promise<HttpResult<T>> {
  const faces = getFaces()
  const kit = getKitConfig().runtime.core
  const outgoing: PlatformRequestOptions = {
    url: options.url,
    method: options.method ?? 'GET',
    data: options.data,
    header: mergeHeaders(getConfigureHeadersOverride() ?? kit.headers, options.header),
    timeout: options.timeout ?? getConfigureTimeoutOverride() ?? kit.timeout,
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

type WithoutUrlMethod = Omit<RequestOptions, 'url' | 'method'>

export function get<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<HttpResult<T>> {
  return request<T>({ ...options, url, method: 'GET' })
}

export function post<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<HttpResult<T>> {
  return request<T>({ ...options, url, method: 'POST' })
}

export function put<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<HttpResult<T>> {
  return request<T>({ ...options, url, method: 'PUT' })
}

export function patch<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<HttpResult<T>> {
  return request<T>({ ...options, url, method: 'PATCH' })
}

export function remove<T = unknown>(url: string, options: WithoutUrlMethod = {}): Promise<HttpResult<T>> {
  return request<T>({ ...options, url, method: 'DELETE' })
}
