import { stableStringify } from './dedupe.js'

/**
 * JS 级请求缓存：只缓存成功响应，按 TTL 过期，实例级作用域。
 *
 * 与并发去重的分工是刻意的：
 * - 去重键含最终请求头（身份、签名都算），只保证「同一时刻只发一次」；
 * - 缓存键不含 hook 注入的易变头（TS / 签名 / trace id），只保证「同一份数据不再发」。
 * 把两者合成一个键，遇到每请求签名的服务端就永远命不中。
 *
 * 命中返回的 `data` 是 `onResponse` 之后的最终值：命中不再重跑 `onResponse`，
 * 但 `beforeRequest` / 鉴权 / `onComplete` 照常执行（等待计数也照常 ±1）。
 */
export interface HttpCacheRecord {
  readonly data: unknown
  readonly statusCode: number
  readonly header: Record<string, string>
  /** 最终 URL（含 params），按 URL 前缀失效时用 */
  readonly url: string
  /** 绝对过期时间戳；Infinity 表示实例存活期内不过期 */
  readonly expiresAt: number
}

/** 缓存键的组成：只放稳定字段，不放最终请求头。 */
export interface HttpCacheKeyParts {
  readonly method: string
  readonly url: string
  readonly data: unknown
  readonly header: Record<string, string>
  readonly dataType?: 'json' | 'text'
  readonly responseType?: 'text' | 'arraybuffer'
  /** 身份作用域：默认取鉴权头指纹，可由实例 `cacheScope` 覆盖 */
  readonly scope: string
}

export interface HttpCache {
  get(key: string): HttpCacheRecord | undefined
  set(key: string, record: HttpCacheRecord): void
  /** prefixes 为 null 时清空全部；否则按最终 URL 前缀匹配 */
  invalidate(prefixes: readonly string[] | null): void
  /** 每次失效 +1；写入前比对，挡住失效期间还在飞的旧响应回填 */
  generation(): number
}

/**
 * 稳定键：无法序列化的请求体（二进制 / 类实例 / 循环引用）返回 null，
 * 调用方据此放弃本次缓存——宁可多请求一次，也不能把两个不同请求撞成同一份缓存。
 */
export function cacheKeyOf(parts: HttpCacheKeyParts): string | null {
  try {
    return stableStringify(parts)
  } catch {
    return null
  }
}

/**
 * 身份作用域：显式 `cacheScope` 优先；不传时用鉴权头指纹。
 * 用 token 而不是 `beforeRequest` 里的最终头：后者可能带每请求时间戳 / 签名，会让缓存永远命不中。
 */
export function cacheScopeOf(
  option: string | (() => string | undefined) | undefined,
  authHeader: Record<string, string>,
): string {
  if (typeof option === 'function') return option() ?? ''
  if (typeof option === 'string') return option
  return stableStringify(authHeader)
}

export function createHttpCache(maxEntries: number): HttpCache {
  const entries = new Map<string, HttpCacheRecord>()
  let generation = 0

  const makeRoom = (): void => {
    const now = Date.now()
    for (const [key, record] of entries) {
      if (record.expiresAt <= now) entries.delete(key)
    }
    while (entries.size >= maxEntries) {
      const oldest = entries.keys().next().value
      if (oldest === undefined) return
      entries.delete(oldest)
    }
  }

  return {
    get(key) {
      const record = entries.get(key)
      if (record === undefined) return undefined
      if (record.expiresAt <= Date.now()) {
        entries.delete(key)
        return undefined
      }
      // LRU：命中即移到队尾，满了先淘汰最久未用的
      entries.delete(key)
      entries.set(key, record)
      return record
    },
    set(key, record) {
      // 已经过期的值不落地（例如 cacheFor 极短、网络耗时已超过窗口）
      if (record.expiresAt <= Date.now()) return
      if (entries.has(key)) entries.delete(key)
      else if (entries.size >= maxEntries) makeRoom()
      entries.set(key, record)
    },
    invalidate(prefixes) {
      // 空数组是「没有要清的」：不 bump 世代号，避免平白压掉在飞请求的回写
      if (prefixes !== null && prefixes.length === 0) return
      generation += 1
      if (prefixes === null) {
        entries.clear()
        return
      }
      for (const [key, record] of entries) {
        if (prefixes.some((prefix) => record.url.startsWith(prefix))) entries.delete(key)
      }
    },
    generation() {
      return generation
    },
  }
}
