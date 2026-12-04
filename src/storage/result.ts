/** 存储结果：把「没有 / 过期 / 坏数据 / 平台失败」分开，不用 undefined 混四义。 */

export type StorageErrorCode =
  | 'invalid-key'
  | 'unsupported'
  | 'decode'
  | 'encode'
  | 'quota'
  | 'platform'

export interface StorageError {
  code: StorageErrorCode
  message: string
  cause?: unknown
}

export type StorageResult<T> =
  | { status: 'success'; value: T }
  | { status: 'missing' }
  | { status: 'expired' }
  | { status: 'error'; error: StorageError }

export interface BatchResult<T> {
  ok: { key: string; value: T }[]
  failed: { key: string; error: StorageError }[]
}

export function success<T>(value: T): StorageResult<T> {
  return { status: 'success', value }
}

export function missing<T>(): StorageResult<T> {
  return { status: 'missing' }
}

export function expired<T>(): StorageResult<T> {
  return { status: 'expired' }
}

export function fail<T>(code: StorageErrorCode, message: string, cause?: unknown): StorageResult<T> {
  return { status: 'error', error: cause === undefined ? { code, message } : { code, message, cause } }
}

export function errorOf(code: StorageErrorCode, message: string, cause?: unknown): StorageError {
  return cause === undefined ? { code, message } : { code, message, cause }
}

/**
 * 读值时解包：缺失 / 过期 / 失败都折成 null，给「取不到就用默认值」的调用方用。
 * 注意它把错误也吞成 null——需要区分「没有」和「读失败」时直接判 result.status，不要用这个。
 */
export function valueOrNull<T>(result: StorageResult<T>): T | null {
  return result.status === 'success' ? result.value : null
}
