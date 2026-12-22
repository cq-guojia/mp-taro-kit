import type { NavigateOptions } from '../platform/faces.js'
import type { RouteParams } from './types.js'

/** 页面路径归一化：去查询串与 hash、去首尾斜杠；参数信道与页面栈共用同一口径。 */
export function normalizePath(value: string): string {
  const head = value.split(/[?#]/, 1)[0] ?? ''
  return head.replace(/^\/+/, '').replace(/\/+$/, '')
}

export function buildUrl(url: string, params?: NavigateOptions['params']): string {
  if (params === undefined) return url
  const query = Object.keys(params)
    .filter((key) => params[key] !== undefined)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(params[key]))}`)
    .join('&')
  if (query === '') return url
  return url.includes('?') ? `${url}&${query}` : `${url}?${query}`
}

export function absolutePath(path: string, params?: RouteParams): string {
  const base = path.startsWith('/') ? path : `/${path}`
  return buildUrl(base, params)
}
