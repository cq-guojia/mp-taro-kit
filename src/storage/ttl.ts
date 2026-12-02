/** TTL：写入时换算成绝对过期时间；读取只判定不删，清理交给显式 cleanup()。 */

export const ENVELOPE_MARK = '__mptk_storage__'

export interface StorageEnvelope<T> {
  [ENVELOPE_MARK]: true
  v: T
  expiresAt: number | null
}

export interface TtlOptions {
  /** 相对毫秒数；写入时换算为 expiresAt = Date.now() + ttlMs。 */
  ttlMs?: number
}

export function wrapEnvelope<T>(value: T, expiresAt: number | null): StorageEnvelope<T> {
  return { [ENVELOPE_MARK]: true, v: value, expiresAt }
}

export function isEnvelope(value: unknown): value is StorageEnvelope<unknown> {
  if (value === null || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  const expiresAt = record.expiresAt
  return record[ENVELOPE_MARK] === true
    && 'v' in record
    && (expiresAt === null || typeof expiresAt === 'number')
}

/**
 * TTL 一律换算成绝对时间。
 * - 不传 → 不过期；
 * - `0` → 立即过期（相对毫秒数为 0）；要「永久」就别传，或显式给 `Infinity`；
 * - `NaN` / 负数 → 立即过期：错误配置最坏的后果是数据永久驻留，宁可当场失效；
 * - `Infinity` → 不过期（显式表达「永久」）。
 */
export function expiresAtOf(ttlMs: number | undefined, defaultTtlMs: number | undefined, now = Date.now()): number | null {
  const ms = ttlMs ?? defaultTtlMs
  if (ms === undefined) return null
  if (Number.isNaN(ms) || ms < 0) return now
  if (!Number.isFinite(ms)) return null
  return now + ms
}

export function isExpired(expiresAt: number | null, now = Date.now()): boolean {
  if (expiresAt === null) return false
  // 被外部改写成 NaN / 字符串时按过期处理：脏数据不该永久占据读取结果。
  if (!Number.isFinite(expiresAt)) return true
  return expiresAt <= now
}
