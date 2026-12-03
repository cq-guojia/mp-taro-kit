import type { HttpMethod } from '../faces.js'
import type { ErrorKind } from './types.js'

export interface HttpErrorOptions {
  statusCode?: number
  data?: unknown
  header?: Record<string, string>
  request?: { url: string; method: HttpMethod }
  cause?: unknown
}

/** 网络内核唯一失败出口：对齐 ofetch / ky，失败抛错而不是返回结果对象。 */
export class HttpError extends Error {
  readonly kind: ErrorKind
  readonly statusCode: number
  readonly data?: unknown
  readonly header?: Record<string, string>
  readonly request?: { url: string; method: HttpMethod }

  constructor(kind: ErrorKind, message: string, options: HttpErrorOptions = {}) {
    super(message)
    this.name = 'HttpError'
    this.kind = kind
    this.statusCode = options.statusCode ?? 0
    this.data = options.data
    this.header = options.header
    this.request = options.request
    if (options.cause !== undefined) (this as Error & { cause?: unknown }).cause = options.cause
  }
}

/** 平台异常 → HttpError：取消/超时优先，其余按网络错。 */
export function normalizeError(err: unknown, request?: { url: string; method: HttpMethod }): HttpError {
  if (err instanceof HttpError) return err
  const message = err instanceof Error ? err.message : String(err)
  const options: HttpErrorOptions = { request, cause: err }
  if (/abort|cancel/i.test(message)) return new HttpError('cancelled', '请求已取消', options)
  if (/timeout|timed out/i.test(message)) return new HttpError('timeout', '请求超时', options)
  return new HttpError('network', message || '网络异常', options)
}

export function isCancelled(err: unknown): boolean {
  return normalizeError(err).kind === 'cancelled'
}
