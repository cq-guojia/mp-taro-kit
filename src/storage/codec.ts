/**
 * 序列化：默认 JSON + Date 还原；可插拔 codec 由消费端提供。
 * codec 对整个信封做一次序列化，TTL 只负责信封结构，不重复 JSON。
 */
import { errorOf, type StorageError } from './result.js'

export interface Codec {
  encode(value: unknown): { success: true; text: string } | { success: false; error: StorageError }
  decode(text: string): { success: true; value: unknown } | { success: false; error: StorageError }
}

const DATE_MARK = '__mptk_date__'

function markDates(value: unknown): unknown {
  if (value instanceof Date) {
    // Invalid Date 调 toISOString 会抛 RangeError：对齐原生 JSON.stringify 返回 null。
    return Number.isNaN(value.getTime()) ? null : { [DATE_MARK]: value.toISOString() }
  }
  if (Array.isArray(value)) return value.map(markDates)
  if (value !== null && typeof value === 'object') {
    const withToJSON = value as { toJSON?: unknown }
    if (typeof withToJSON.toJSON === 'function') {
      // 必须绑定宿主对象：toJSON 内部常读 this，脱绑定调用会直接抛错。
      const converted = (withToJSON.toJSON as (this: unknown) => unknown).call(value)
      return converted === value ? converted : markDates(converted)
    }
    // 无原型对象：JSON 数据里合法的自有键 "__proto__" 不能赋值到普通对象的原型上，
    // 否则会被 JSON.stringify 整只丢掉（静默丢字段）。
    const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const [key, child] of Object.entries(value)) out[key] = markDates(child)
    return out
  }
  return value
}

function reviveDates(_key: string, value: unknown): unknown {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    // 只认「整只对象就一个标记键」：业务数据里恰好带同名键时不能把整只对象吞成 Date，
    // 那会连它的其他字段一起丢掉（静默的数据损坏比读不出来更难查）。
    const keys = Object.keys(value)
    if (keys.length === 1 && keys[0] === DATE_MARK) {
      const marked = (value as Record<string, unknown>)[DATE_MARK]
      if (typeof marked === 'string') {
        const date = new Date(marked)
        if (!Number.isNaN(date.getTime())) return date
      }
    }
  }
  return value
}

export const jsonCodec: Codec = {
  encode(value) {
    try {
      // JSON.stringify(undefined / 函数 / Symbol) 返回 undefined 而不是字符串：直接当成功返回，
      // 会把信封写成 {"__mptk_storage__":true,...}（v 被丢掉）并谎报成功，之后每次读都是 decode 错误。
      const text = JSON.stringify(markDates(value))
      if (typeof text !== 'string') {
        return { success: false, error: errorOf('encode', '数据不是可存储的值（undefined / 函数 / Symbol 无法序列化）') }
      }
      return { success: true, text }
    } catch (cause) {
      return { success: false, error: errorOf('encode', '数据无法 JSON 序列化（可能有循环引用或函数）', cause) }
    }
  },
  decode(text) {
    try {
      return { success: true, value: JSON.parse(text, reviveDates) }
    } catch (cause) {
      return { success: false, error: errorOf('decode', '存储数据不是合法 JSON', cause) }
    }
  },
}
