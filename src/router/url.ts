import type { NavigateOptions } from '../platform/faces.js'
import type { RouteParams } from './types.js'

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
