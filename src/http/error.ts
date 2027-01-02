import type { HttpMethod } from '../platform/faces.js'
import type { AuthErrorReason, ErrorKind } from './types.js'

export interface HttpErrorOptions {
  statusCode?: number
  data?: unknown
  header?: Record<string, string>
  request?: { url: string; method: HttpMethod }
  cause?: unknown
  reason?: AuthErrorReason
}

/** 网络内核唯一失败出口：对齐 ofetch / ky，失败抛错而不是返回结果对象。 */
export class HttpError extends Error {
  readonly kind: ErrorKind
  readonly statusCode: number
  readonly data?: unknown
  readonly header?: Record<string, string>
  readonly request?: { url: string; method: HttpMethod }
  readonly reason?: AuthErrorReason

  constructor(kind: ErrorKind, message: string, options: HttpErrorOptions = {}) {
    super(message)
    this.name = 'HttpError'
    this.kind = kind
    this.statusCode = options.statusCode ?? 0
    this.data = options.data
    this.header = options.header
    this.request = options.request
    this.reason = options.reason
    if (options.cause !== undefined) (this as Error & { cause?: unknown }).cause = options.cause
  }
}

/** 平台异常 → HttpError：取消/超时优先，其余按网络错。已带 request 的原样返回。 */
export function normalizeError(err: unknown, request?: { url: string; method: HttpMethod }): HttpError {
  if (err instanceof HttpError) {
    // bearerAuth 这类在请求上下文之外抛的 HttpError 没有 request：在这里补齐，
    // 调用方拿到的错误形状始终一致。
    if (request === undefined || err.request !== undefined) return err
    return new HttpError(err.kind, err.message, {
      statusCode: err.statusCode,
      data: err.data,
      header: err.header,
      request,
      cause: (err as Error & { cause?: unknown }).cause,
      reason: err.reason,
    })
  }
  let message: string
  if (err instanceof Error) {
    message = err.message
  } else if (err !== null && typeof err === 'object') {
    const obj = err as { errMsg?: unknown; message?: unknown }
    if (typeof obj.errMsg === 'string') message = obj.errMsg
    else if (typeof obj.message === 'string') message = obj.message
    else message = String(err)
  } else {
    message = String(err)
  }
  const options: HttpErrorOptions = { request, cause: err }
  if (/abort|cancel/i.test(message)) return new HttpError('cancelled', '请求已取消', options)
  if (/timeout|timed out/i.test(message)) return new HttpError('timeout', '请求超时', options)
  return new HttpError('network', message || '网络异常', options)
}

export function isCancelled(err: unknown): boolean {
  return normalizeError(err).kind === 'cancelled'
}
