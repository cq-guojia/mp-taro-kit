import type { ErrorKind, HttpResult } from './types.js'

export class HttpError extends Error {
  readonly kind: ErrorKind
  readonly statusCode: number
  constructor(kind: ErrorKind, message: string, statusCode = 0) {
    super(message)
    this.name = 'HttpError'
    this.kind = kind
    this.statusCode = statusCode
  }
}

export function fail<T>(
  statusCode: number,
  error: string,
  errorKind: ErrorKind,
  extra: { header?: Record<string, string> } = {},
): HttpResult<T> {
  return { ok: false, statusCode, error, errorKind, ...extra }
}

/** 平台异常 → 归一错误：取消/超时优先，其余按网络错。 */
export function normalizeError(err: unknown): HttpError {
  if (err instanceof HttpError) return err
  const message = err instanceof Error ? err.message : String(err)
  if (/abort|cancel/i.test(message)) return new HttpError('cancelled', '请求已取消', 0)
  if (/timeout|timed out/i.test(message)) return new HttpError('timeout', '请求超时', 0)
  return new HttpError('network', message || '网络异常', 0)
}

export function isCancelled(err: unknown): boolean {
  return normalizeError(err).kind === 'cancelled'
}
