/** URL 与 header 的纯函数工具：无平台依赖，core/http 与旧 request 共用。 */

/** 绝对 URL：http(s)://、其它 scheme、协议相对 //host 都不拼 baseURL。 */
export function joinUrl(baseURL: string, url: string): string {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)) return url
  if (baseURL === '') return url
  return `${baseURL.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`
}

export type QueryValue = string | number | boolean | null | undefined

/** query 序列化：数组=重复 key，null/undefined 跳过，不依赖 new URL。 */
export function buildQuery(params: Record<string, QueryValue | readonly QueryValue[]>): string {
  const parts: string[] = []
  for (const key of Object.keys(params)) {
    const value = params[key]
    if (value === null || value === undefined) continue
    const values = Array.isArray(value) ? value : [value]
    for (const item of values) {
      if (item === null || item === undefined) continue
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(item))}`)
    }
  }
  return parts.join('&')
}

export function withQuery(url: string, params?: Record<string, QueryValue | readonly QueryValue[]>): string {
  if (params === undefined) return url
  const query = buildQuery(params)
  if (query === '') return url
  return `${url}${url.includes('?') ? '&' : '?'}${query}`
}

/** header 大小写归一：后者覆盖前者；值为 null 表示删键。 */
export function mergeHeaders(...sources: (Record<string, string | null> | undefined)[]): Record<string, string> {
  const out = new Map<string, string>()
  for (const source of sources) {
    if (source === undefined) continue
    for (const key of Object.keys(source)) {
      const value = source[key]
      const lower = key.toLowerCase()
      if (value === null) out.delete(lower)
      else out.set(lower, value)
    }
  }
  const result: Record<string, string> = {}
  for (const [key, value] of out) result[key] = value
  return result
}
