import { createResult } from 'js-utils-depot/result'
import type { Result, ResultError } from 'js-utils-depot/result'
import type { RouteAction, RouteMeta, RouteOutcome } from './types.js'

export type RouteErrorKind = 'busy' | 'depth' | 'cancelled' | 'guard' | 'platform'

/** 把原始错误折成可读 message：优先 Error.message / 对象 errMsg，否则 String(error)。 */
export function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error !== null && typeof error === 'object') {
    const errMsg = (error as { errMsg?: unknown }).errMsg
    if (typeof errMsg === 'string') return errMsg
  }
  return String(error)
}

export function routeError(kind: RouteErrorKind, message: string, cause?: unknown): ResultError {
  return cause === undefined ? { kind, message } : { kind, message, cause }
}

export function routeSuccess(
  action: RouteAction,
  to: string,
  from: string,
  meta: RouteMeta,
): Result<RouteOutcome> {
  const result = createResult<RouteOutcome>()
  result.data = { action, to, from, meta }
  return result
}

export function routeFailure(error: ResultError): Result<RouteOutcome> {
  const result = createResult<RouteOutcome>()
  result.success = false
  result.error = error
  return result
}
