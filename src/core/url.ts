/** URL 与 header 的纯函数工具：无平台依赖，core/http 与旧 request 共用。 */

/** 绝对 URL：http(s)://、其它 scheme、协议相对 //host 都不拼 baseURL。 */
export function joinUrl(baseURL: string, url: string): string {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)) return url
  if (baseURL === '') return url
  return `${baseURL.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`
}

export type QueryValue = string | number | boolean | null | undefined

type QueryParams = Record<string, QueryValue | readonly QueryValue[]>

function buildQueryWithKeys(params: QueryParams, keys: readonly string[]): string {
  const parts: string[] = []
  for (const key of keys) {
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

/** query 序列化：数组=重复 key，null/undefined 跳过，不依赖 new URL。 */
export function buildQuery(params: QueryParams): string {
  return buildQueryWithKeys(params, Object.keys(params))
}

export function withQuery(url: string, params?: QueryParams): string {
  if (params === undefined) return url
  const query = buildQuery(params)
  if (query === '') return url
  return `${url}${url.includes('?') ? '&' : '?'}${query}`
}

/** 键专用：query 按键排序后拼接；数组值顺序保持，实际发送 URL 不受影响。 */
export function withQueryCanonical(url: string, params?: QueryParams): string {
  if (params === undefined) return url
  const query = buildQueryWithKeys(params, Object.keys(params).sort())
  if (query === '') return url
  return `${url}${url.includes('?') ? '&' : '?'}${query}`
}

/** 键专用：把已有 URL 的 query 段按键排序，不改动线上发送顺序。 */
export function canonicalUrl(url: string): string {
  const mark = url.indexOf('?')
  if (mark < 0) return url
  const query = url.slice(mark + 1)
  if (query === '') return url
  const pairs = query.split('&').sort((a, b) => {
    const cut = (item: string): string => {
      const at = item.indexOf('=')
      return at === -1 ? item : item.slice(0, at)
    }
    const left = cut(a)
    const right = cut(b)
    return left < right ? -1 : left > right ? 1 : 0
  })
  return `${url.slice(0, mark)}?${pairs.join('&')}`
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
