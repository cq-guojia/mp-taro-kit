import { canonicalUrl } from './url.js'
import { normalizeTransportShape, stableStringify } from './dedupe.js'

/**
 * JS 级请求缓存：只缓存成功响应，按 TTL 过期，实例级作用域。
 *
 * 与并发去重的分工是刻意的：
 * - 去重键取「调用方显式头 + 身份 scope + 最终 authorization」，只保证「同一时刻只发一次」；
 * - 缓存键不含 hook 注入的易变头（TS / 签名 / trace id），只保证「同一份数据不再发」。
 * 两者都不能把每请求签名算进键，否则遇到每请求签名的服务端就永远命不中 / 永远不合并。
 *
 * 回写判定用两个正交维度，不用实例级世代号：
 * - `seq` 是单调发送序，裁决「谁先发」，后发者才有权覆盖先发者的回写；
 * - 失效序按 URL 前缀记录，裁决「这次失效是否命中本条记录」，不相干前缀不压制别的 key。
 * 两者都发生在写回点，按记录自身的 URL 判定，避免一个标量把时间和范围压在一起。
 *
 * 命中返回的 `data` 是 `onResponse` 之后的最终值：命中不再重跑 `onResponse`，
 * 但 `beforeRequest` / 鉴权 / `onComplete` 照常执行（等待计数也照常 ±1）。
 * 命中值与缓存条目共享同一个引用，**按只读对待**：要改先复制，直接改会污染后续命中。
 */
export interface HttpCacheRecord {
  readonly data: unknown
  readonly statusCode: number
  readonly header: Record<string, string>
  /** 实际发送 URL（含 params 的原始顺序）；失效比对时与前缀同做 query 归一，不改这里的发送值 */
  readonly url: string
  /** 绝对过期时间戳；Infinity 表示实例存活期内不过期 */
  readonly expiresAt: number
  /** 写入者的发送序号：同 key 只允许更晚发送的请求覆盖 */
  readonly seq: number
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
  /** 写入时按 record.seq 与失效序裁决；不满足条件的响应直接丢弃 */
  set(key: string, record: HttpCacheRecord): void
  /** prefixes 为 null 时清空全部；否则按规范化（query 按键排序）后的最终 URL 前缀匹配。minActiveSeq 省略表示没有在飞请求 */
  invalidate(prefixes: readonly string[] | null, minActiveSeq?: number): void
  /** 分配一次发送序号；与失效序同域，可直接比较先后 */
  nextSeq(): number
}

/**
 * 稳定键：无法序列化的请求体（二进制 / 类实例 / 循环引用）返回 null，
 * 调用方据此放弃本次缓存——宁可多请求一次，也不能把两个不同请求撞成同一份缓存。
 *
 * 键内 query 按键排序、传输 / 解析口径按默认值归一，但只影响键：实际发送 URL 不变。
 * 归一后 `'json'` 与 `'text'`、`'text'` 与 `'arraybuffer'` 仍是不同的键。
 */
export function cacheKeyOf(parts: HttpCacheKeyParts): string | null {
  try {
    const shape = normalizeTransportShape(parts.dataType, parts.responseType)
    return stableStringify({
      ...parts,
      url: canonicalUrl(parts.url),
      dataType: shape.dataType,
      responseType: shape.responseType,
    })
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
  /** 发送序与失效序共用的单调时钟，保证两者可直接比较。 */
  let clock = 0
  /** 每个前缀只留最近一次失效序：同前缀重复失效折叠，不随次数增长。 */
  const prefixSeq = new Map<string, number>()
  let clearAllSeq = 0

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
      // 1. 已经过期的值不落地（例如 cacheFor 极短、网络耗时已超过窗口）
      if (record.expiresAt <= Date.now()) return
      // 2. 按发送序裁决，不按响应到达顺序：更早发出的旧响应不能覆盖后发的新值
      const current = entries.get(key)
      if (current !== undefined && record.seq <= current.seq) return
      // 3. 只认命中本 URL 的更晚失效；不相干前缀的失效不能压掉这条回写
      if (clearAllSeq > record.seq) return
      const url = canonicalUrl(record.url)
      for (const [prefix, seq] of prefixSeq) {
        if (seq > record.seq && url.startsWith(prefix)) return
      }
      if (current !== undefined) entries.delete(key)
      else if (entries.size >= maxEntries) makeRoom()
      entries.set(key, record)
    },
    invalidate(prefixes, minActiveSeq) {
      // 空数组是「没有要清的」：不推进时钟，避免平白压掉在飞请求的回写
      if (prefixes !== null && prefixes.length === 0) return
      // 前缀先归一并作为 prefixSeq 的键存下；回写判定直接拿记录 URL 比对，不在循环里重复排序。
      const normalized = prefixes === null ? [] : prefixes.map(canonicalUrl)
      const seq = ++clock
      if (prefixes === null) {
        clearAllSeq = seq
        entries.clear()
        // 清空事件已被 clearAllSeq 全覆盖，前缀表可整体回收
        prefixSeq.clear()
        return
      }
      for (const prefix of normalized) {
        prefixSeq.set(prefix, Math.max(prefixSeq.get(prefix) ?? 0, seq))
      }
      for (const [key, record] of entries) {
        const url = canonicalUrl(record.url)
        if (normalized.some((prefix) => url.startsWith(prefix))) entries.delete(key)
      }
      // 回收已不可能被在飞请求命中的旧失效记录：
      // 有在飞请求时用其最小发送序作水印；没有在飞请求时，本次 ++clock 之后的所有发送都更晚，
      // 用当前 clock 作水印即可。两种口径都保证「失效序 <= 水印」的事件不会再被旧响应读到。
      const watermark = minActiveSeq ?? seq
      for (const [prefix, value] of prefixSeq) {
        if (value < watermark) prefixSeq.delete(prefix)
      }
    },
    nextSeq() {
      clock += 1
      return clock
    },
  }
}
