/**
 * 存储实例：把 namespace + codec + TTL + driver 组合成完整 KV API。
 * 所有读写都返回判别式结果；平台失败不抛，开发者契约违例（非法 key）才抛。
 */
import { jsonCodec, type Codec } from './codec.js'
import { platformError, unsupported, type StorageDriver, type StorageInfo } from './driver.js'
import { assertNamespace, inNamespace, prefixedKey, unprefixedKey, type KeyScope } from './namespace.js'
import { DEFAULT_STORAGE_PREFIX } from './prefix.js'
import { createSingleton } from '../utils/singleton.js'
import {
  errorOf, fail, missing, expired, success,
  type BatchResult, type StorageError, type StorageResult,
} from './result.js'
import { expiresAtOf, isEnvelope, isExpired, wrapEnvelope } from './ttl.js'

export interface CreateStorageOptions {
  /** 业务域，决定 key 的命名空间段；必填。 */
  namespace: string
  /**
   * 平台键前缀；不传用库内置默认值（DEFAULT_STORAGE_PREFIX）。
   * 想跟宿主 kit.config 的 storagePrefix 一致就显式传，装配点 createKitApp 已经这么做。
   */
  prefix?: string
  /** 默认 TTL（毫秒）；set 不传 ttlMs 时用。 */
  ttlMs?: number
  /** 可插拔序列化，默认 JSON + Date。 */
  codec?: Codec
  /** 存储驱动；不传则用 createKitApp 注册的默认 driver。 */
  driver?: StorageDriver
}

export type ReadGuard<T> = (value: unknown) => value is T

export interface KitStorage {
  readonly namespace: string
  /** 实例实际使用的平台键前缀，便于宿主核对与自己建的实例是否同域。 */
  readonly prefix: string
  get<T>(key: string, guard?: ReadGuard<T>, options?: { raw?: boolean }): Promise<StorageResult<T>>
  set<T>(key: string, value: T, options?: { ttlMs?: number; raw?: boolean }): Promise<StorageResult<void>>
  remove(key: string): Promise<StorageResult<void>>
  clear(): Promise<StorageResult<void>>
  keys(): Promise<StorageResult<string[]>>
  has(key: string): Promise<StorageResult<boolean>>
  getMany<T>(keys: string[], guard?: ReadGuard<T>): Promise<BatchResult<T>>
  setMany<T>(entries: { key: string; value: T; ttlMs?: number }[]): Promise<BatchResult<void>>
  info(): Promise<StorageResult<StorageInfo>>
  cleanup(): Promise<StorageResult<number>>
  getSync<T>(key: string, guard?: ReadGuard<T>, options?: { raw?: boolean }): StorageResult<T>
  setSync<T>(key: string, value: T, options?: { ttlMs?: number; raw?: boolean }): StorageResult<void>
  removeSync(key: string): StorageResult<void>
  clearSync(): StorageResult<void>
  keysSync(): StorageResult<string[]>
  hasSync(key: string): StorageResult<boolean>
  infoSync(): StorageResult<StorageInfo>
  cleanupSync(): StorageResult<number>
  /** 供 toStateStorage 使用：读写不经 codec / TTL 的原始字符串通道。 */
  rawGet(key: string): Promise<string | null>
  rawSet(key: string, text: string): Promise<void>
  rawRemove(key: string): Promise<void>
}

/**
 * 实例表 / 默认驱动必须跨副本共享：
 * 主包注册的 driver 与已建实例必须对分包可见，否则分包里同 namespace 会建出第二个实例、
 * 各自持有不同驱动，读写落在不同的地方。
 */
const storageRegistry = createSingleton('storage-registry', () => ({
  driver: null as StorageDriver | null,
  instances: new Map<string, KitStorage>(),
}))

/**
 * 只换默认槽，不遍历已有实例：实例每次调用都从槽里取默认 driver，
 * 所以「模块加载期先建实例、app 入口后注册 driver」也能生效。
 * 建实例时显式传了 driver 的，永远用自己的那份，不被默认槽覆盖。
 */
export function setDefaultStorageDriver(driver: StorageDriver): void {
  storageRegistry.driver = driver
}

/**
 * 仅供 `mp-taro-kit/testing` 的整包复位调用。
 * @internal 标了它就不会进 d.ts：业务模块里不该出现一个事实上的测试钩子。
 */
export function clearDefaultStorageDriver(): void {
  storageRegistry.driver = null
  storageRegistry.instances.clear()
}

export function hasDefaultStorageDriver(): boolean {
  return storageRegistry.driver !== null
}

type DriverSlot = { success: true; driver: StorageDriver } | { success: false; error: StorageError }

function requireDriver(driver: StorageDriver | null): DriverSlot {
  if (driver === null) {
    return { success: false, error: errorOf('platform', '未注册 storage driver；请在 app 入口用 createKitApp 注入，或 createStorage({ driver })') }
  }
  return { success: true, driver }
}

function decodeValue<T>(
  text: string,
  codec: Codec,
  guard: ReadGuard<T> | undefined,
  raw: boolean,
): StorageResult<T> {
  if (raw) {
    const value = text as unknown as T
    if (guard !== undefined && !guard(value)) return fail('decode', '原始字符串未通过类型校验')
    return success(value)
  }
  const decoded = codec.decode(text)
  if (!decoded.success) return fail(decoded.error.code, decoded.error.message, decoded.error.cause)
  if (!isEnvelope(decoded.value)) return fail('decode', '存储数据不是本库的存储信封')
  const envelope = decoded.value
  if (isExpired(envelope.expiresAt)) return expired()
  const value = envelope.v as unknown
  if (guard !== undefined && !guard(value)) return fail('decode', '存储数据未通过类型校验')
  return success(value as T)
}

type EncodedSlot = { success: true; text: string } | { success: false; error: StorageError }

/**
 * 编码失败一律折成 Result：自定义 codec 抛错、`String(value)` 抛错（toString 被改写）都算「这条写不进去」，
 * 不能让 set / setSync / setMany 变成 rejected Promise 或同步抛异常——那会绕开整个 Result 契约。
 */
function encodeValue<T>(value: T, codec: Codec, expiresAt: number | null, raw: boolean): EncodedSlot {
  try {
    if (raw) return { success: true, text: String(value) }
    // 信封的 v 是必填字段：undefined / 函数 / Symbol 会被 JSON.stringify 直接丢掉，
    // 结果是一条「有信封、没有值」的坏记录——写入报成功，之后每次读都变成 decode 错误。
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
      return { success: false, error: errorOf('encode', '存储值不能是 undefined / 函数 / Symbol：JSON 无法表示，写进去等于把这条记录写坏') }
    }
    const encoded = codec.encode(wrapEnvelope(value, expiresAt))
    if (!encoded.success) return { success: false, error: encoded.error }
    return { success: true, text: encoded.text }
  } catch (cause) {
    return { success: false, error: platformError('编码', cause) }
  }
}

const STORAGE_ERROR_CODES = new Set<string>(['platform', 'encode', 'decode', 'quota', 'unsupported', 'invalid-key'])

/** 开发者契约违例（非法 key）本身就是 StorageError，catch 时透传；DOMException 等平台异常即使带数字 code 也归一为 platform。 */
function toStorageError(operation: string, cause: unknown): StorageError {
  if (
    cause !== null
    && typeof cause === 'object'
    && 'code' in cause
    && 'message' in cause
    && typeof (cause as { code?: unknown }).code === 'string'
    && typeof (cause as { message?: unknown }).message === 'string'
    && STORAGE_ERROR_CODES.has((cause as { code: string }).code)
  ) {
    return cause as StorageError
  }
  return platformError(operation, cause)
}

function asStorageError<T>(operation: string, cause: unknown): StorageResult<T> {
  const e = toStorageError(operation, cause)
  return fail(e.code, e.message, e.cause)
}

function propagate<T>(result: { status: 'missing' | 'expired' | 'error'; error?: StorageError }): StorageResult<T> {
  if (result.status === 'error' && result.error !== undefined) {
    return fail(result.error.code, result.error.message, result.error.cause)
  }
  // expired 与 missing 对调用方的处置不同（前者可能该重拉），不能一并折成 missing
  if (result.status === 'expired') return expired<T>()
  return missing<T>()
}

function batchFail<T>(error: StorageError): BatchResult<T> {
  return { ok: [], failed: [{ key: '', error }] }
}

function businessKeys(namespace: string, platformKeys: string[], scope: KeyScope): string[] {
  const out: string[] = []
  for (const key of platformKeys) {
    const business = unprefixedKey(namespace, key, scope)
    if (business !== null) out.push(business)
  }
  return out
}

export function createStorage(options: CreateStorageOptions): KitStorage {
  const { namespace, ttlMs: defaultTtlMs } = options
  const codec = options.codec ?? jsonCodec
  assertNamespace(namespace)
  const prefix = options.prefix ?? DEFAULT_STORAGE_PREFIX
  const scope: KeyScope = { prefix }
  // 缓存按「前缀 + 命名空间」认：同 namespace 不同前缀是两个互不相干的域，不能复用同一个实例。
  const cacheKey = `${prefix}\u0000${namespace}`
  // 只有纯 namespace / prefix 配置才进缓存：带 codec / ttlMs / driver 的实例若复用缓存会静默吞掉自定义配置。
  const isDefaultConfig = options.codec === undefined && options.ttlMs === undefined && options.driver === undefined
  const cached = isDefaultConfig ? storageRegistry.instances.get(cacheKey) : undefined
  if (cached !== undefined) return cached

  // 显式 driver 独占；不传就每次调用现取默认槽，晚注册也能生效（见 setDefaultStorageDriver）。
  const ownDriver = options.driver
  const keyOf = (key: string): string => prefixedKey(namespace, key, scope)
  const dOf = (): DriverSlot => requireDriver(ownDriver ?? storageRegistry.driver)

  function getSync<T>(key: string, guard?: ReadGuard<T>, opts?: { raw?: boolean }): StorageResult<T> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.sync) return fail('unsupported', unsupported('sync').message)
    try {
      const text = d.driver.getSync(keyOf(key))
      return text === null ? missing() : decodeValue<T>(text, codec, guard, opts?.raw === true)
    } catch (cause) {
      return asStorageError('读取', cause)
    }
  }

  function setSync<T>(key: string, value: T, opts?: { ttlMs?: number; raw?: boolean }): StorageResult<void> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.sync) return fail('unsupported', unsupported('sync').message)
    const text = encodeValue(value, codec, expiresAtOf(opts?.ttlMs, defaultTtlMs), opts?.raw === true)
    if (!text.success) return fail(text.error.code, text.error.message, text.error.cause)
    try {
      d.driver.setSync(keyOf(key), text.text)
      return success(undefined)
    } catch (cause) {
      return asStorageError('写入', cause)
    }
  }

  function removeSync(key: string): StorageResult<void> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.sync) return fail('unsupported', unsupported('sync').message)
    try {
      d.driver.removeSync(keyOf(key))
      return success(undefined)
    } catch (cause) {
      return asStorageError('删除', cause)
    }
  }

  type InfoSlot = { success: true; info: StorageInfo } | { success: false; error: StorageError }

  function readInfoSync(): InfoSlot {
    const d = dOf()
    if (!d.success) return { success: false, error: d.error }
    if (!d.driver.capabilities.sync || d.driver.infoSync === undefined) return { success: false, error: unsupported('info') }
    try {
      return { success: true, info: d.driver.infoSync() }
    } catch (cause) {
      return { success: false, error: platformError('读取容量', cause) }
    }
  }

  function infoSync(): StorageResult<StorageInfo> {
    const result = readInfoSync()
    return result.success ? success(result.info) : fail(result.error.code, result.error.message, result.error.cause)
  }

  function keysSync(): StorageResult<string[]> {
    const info = readInfoSync()
    if (!info.success) return fail(info.error.code, info.error.message, info.error.cause)
    return success(businessKeys(namespace, info.info.keys, scope))
  }

  function clearSync(): StorageResult<void> {
    const info = readInfoSync()
    if (!info.success) return fail(info.error.code, info.error.message, info.error.cause)
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    try {
      for (const key of info.info.keys.filter((k) => inNamespace(namespace, k, scope))) d.driver.removeSync(key)
      return success(undefined)
    } catch (cause) {
      const e = platformError('清空', cause)
      return fail(e.code, e.message, cause)
    }
  }

  function hasSync(key: string): StorageResult<boolean> {
    const read = getSync<unknown>(key)
    if (read.status === 'error') return fail(read.error.code, read.error.message, read.error.cause)
    return success(read.status === 'success')
  }

  function cleanupSync(): StorageResult<number> {
    const info = readInfoSync()
    if (!info.success) return fail(info.error.code, info.error.message, info.error.cause)
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    try {
      let removed = 0
      for (const key of info.info.keys.filter((k) => inNamespace(namespace, k, scope))) {
        const text = d.driver.getSync(key)
        if (text === null) continue
        const decoded = codec.decode(text)
        if (!decoded.success) continue
        if (isEnvelope(decoded.value) && isExpired(decoded.value.expiresAt)) {
          d.driver.removeSync(key)
          removed += 1
        }
      }
      return success(removed)
    } catch (cause) {
      const e = platformError('清理过期数据', cause)
      return fail(e.code, e.message, cause)
    }
  }

  async function get<T>(key: string, guard?: ReadGuard<T>, opts?: { raw?: boolean }): Promise<StorageResult<T>> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.async) return fail('unsupported', unsupported('async').message)
    try {
      const text = await d.driver.get(keyOf(key))
      return text === null ? missing() : decodeValue<T>(text, codec, guard, opts?.raw === true)
    } catch (cause) {
      return asStorageError('读取', cause)
    }
  }

  async function set<T>(key: string, value: T, opts?: { ttlMs?: number; raw?: boolean }): Promise<StorageResult<void>> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.async) return fail('unsupported', unsupported('async').message)
    const text = encodeValue(value, codec, expiresAtOf(opts?.ttlMs, defaultTtlMs), opts?.raw === true)
    if (!text.success) return fail(text.error.code, text.error.message, text.error.cause)
    try {
      await d.driver.set(keyOf(key), text.text)
      return success(undefined)
    } catch (cause) {
      return asStorageError('写入', cause)
    }
  }

  async function remove(key: string): Promise<StorageResult<void>> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.async) return fail('unsupported', unsupported('async').message)
    try {
      await d.driver.remove(keyOf(key))
      return success(undefined)
    } catch (cause) {
      return asStorageError('删除', cause)
    }
  }

  async function info(): Promise<StorageResult<StorageInfo>> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.async || d.driver.info === undefined) return fail('unsupported', unsupported('info').message)
    try {
      return success(await d.driver.info())
    } catch (cause) {
      const e = platformError('读取容量', cause)
      return fail(e.code, e.message, cause)
    }
  }

  async function keys(): Promise<StorageResult<string[]>> {
    const result = await info()
    if (result.status !== 'success') return propagate(result)
    return success(businessKeys(namespace, result.value.keys, scope))
  }

  /**
   * 直接按平台键过滤后删，不走「平台键 → 业务键 → 再编码」的往返：
   * 脏键（非法转义）重编码后会变成另一个键，删不掉却仍报成功；空业务键还会让整轮抛错中断。
   * 同步版 clearSync 本来就是这么做的，两侧口径必须一致。
   */
  async function clear(): Promise<StorageResult<void>> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.async || d.driver.info === undefined) return fail('unsupported', unsupported('info').message)
    try {
      const listed = await d.driver.info()
      for (const key of listed.keys.filter((k) => inNamespace(namespace, k, scope))) await d.driver.remove(key)
      return success(undefined)
    } catch (cause) {
      return asStorageError('清空', cause)
    }
  }

  async function has(key: string): Promise<StorageResult<boolean>> {
    const read = await get<unknown>(key)
    if (read.status === 'error') return fail(read.error.code, read.error.message, read.error.cause)
    return success(read.status === 'success')
  }

  /** 与 cleanupSync 同口径：按平台键过滤后直接解码判过期，不经过业务键往返。 */
  async function cleanup(): Promise<StorageResult<number>> {
    const d = dOf()
    if (!d.success) return fail(d.error.code, d.error.message, d.error.cause)
    if (!d.driver.capabilities.async || d.driver.info === undefined) return fail('unsupported', unsupported('info').message)
    try {
      const listed = await d.driver.info()
      let removed = 0
      for (const key of listed.keys.filter((k) => inNamespace(namespace, k, scope))) {
        const text = await d.driver.get(key)
        if (text === null) continue
        const decoded = codec.decode(text)
        if (!decoded.success) continue
        if (isEnvelope(decoded.value) && isExpired(decoded.value.expiresAt)) {
          await d.driver.remove(key)
          removed += 1
        }
      }
      return success(removed)
    } catch (cause) {
      return asStorageError('清理过期数据', cause)
    }
  }

  async function getMany<T>(keys: string[], guard?: ReadGuard<T>): Promise<BatchResult<T>> {
    const d = dOf()
    if (!d.success) return batchFail<T>(d.error)
    if (!d.driver.capabilities.batch || d.driver.batchGet === undefined) return batchFail<T>(unsupported('batch'))
    // 与 setMany 同口径：单条非法 key 只让该条失败，不能把整批合法 key 一起带走。
    const submitted: string[] = []
    const submittedKeys: string[] = []
    const failed: { key: string; error: StorageError }[] = []
    for (const key of keys) {
      try {
        submitted.push(keyOf(key))
        submittedKeys.push(key)
      } catch (cause) {
        failed.push({ key, error: toStorageError('批量读取', cause) })
      }
    }
    const result: BatchResult<T> = { ok: [], failed }
    if (submitted.length === 0) return result
    try {
      const raws = await d.driver.batchGet(submitted)
      raws.forEach((text, index) => {
        const key = submittedKeys[index]
        if (text === null) return
        const value = decodeValue<T>(text, codec, guard, false)
        if (value.status === 'success') result.ok.push({ key, value: value.value })
        else if (value.status === 'error') result.failed.push({ key, error: value.error })
      })
      return result
    } catch (cause) {
      // 平台失败只记真正提交过的条目；已因非法 key 失败的精确错误码保留。
      const e = platformError('批量读取', cause)
      for (const key of submittedKeys) failed.push({ key, error: e })
      return { ok: [], failed }
    }
  }

  async function setMany<T>(entries: { key: string; value: T; ttlMs?: number }[]): Promise<BatchResult<void>> {
    const d = dOf()
    if (!d.success) return batchFail<void>(d.error)
    if (!d.driver.capabilities.batch || d.driver.batchSet === undefined) return batchFail<void>(unsupported('batch'))
    const pairs: { key: string; value: string }[] = []
    const failed: { key: string; error: StorageError }[] = []
    for (const entry of entries) {
      // keyOf 会因非法 key 抛契约错误：按单条失败记，不能让它把整批一起 reject。
      try {
        const text = encodeValue(entry.value, codec, expiresAtOf(entry.ttlMs, defaultTtlMs), false)
        if (!text.success) failed.push({ key: entry.key, error: text.error })
        else pairs.push({ key: keyOf(entry.key), value: text.text })
      } catch (cause) {
        failed.push({ key: entry.key, error: toStorageError('批量写入', cause) })
      }
    }
    if (pairs.length === 0) return { ok: [], failed }
    try {
      await d.driver.batchSet(pairs)
    } catch (cause) {
      // 只把平台错误记到真正提交过的条目上：已经因非法 key / 编码失败落下的精确错误码不能被覆盖成 platform，
      // 否则调用方看到的是「全都平台写失败」，查不出到底哪条是数据本身写不进去。
      const e = platformError('批量写入', cause)
      for (const pair of pairs) {
        failed.push({ key: businessKeys(namespace, [pair.key], scope)[0] ?? '', error: e })
      }
      return { ok: [], failed }
    }
    return { ok: pairs.map((pair) => ({ key: businessKeys(namespace, [pair.key], scope)[0] ?? '', value: undefined })), failed }
  }

  /*
   * raw* 是 persist 专用通道，走 zustand 的错误契约（抛错让上层感知写入失败），
   * 与其余返回 Result 的方法不同体系，注释见 KitStorage 接口。
   */
  async function rawGet(key: string): Promise<string | null> {
    const d = dOf()
    if (!d.success) throw new Error(d.error.message)
    if (!d.driver.capabilities.async) throw new Error(unsupported('async').message)
    return d.driver.get(keyOf(key))
  }

  async function rawSet(key: string, text: string): Promise<void> {
    const d = dOf()
    if (!d.success) throw new Error(d.error.message)
    if (!d.driver.capabilities.async) throw new Error(unsupported('async').message)
    await d.driver.set(keyOf(key), text)
  }

  async function rawRemove(key: string): Promise<void> {
    const d = dOf()
    if (!d.success) throw new Error(d.error.message)
    if (!d.driver.capabilities.async) throw new Error(unsupported('async').message)
    await d.driver.remove(keyOf(key))
  }

  const instance: KitStorage = {
    namespace,
    prefix,
    get, set, remove, clear, keys, has, getMany, setMany, info, cleanup,
    getSync, setSync, removeSync, clearSync, keysSync, hasSync, infoSync, cleanupSync,
    rawGet, rawSet, rawRemove,
  }
  if (isDefaultConfig) storageRegistry.instances.set(cacheKey, instance)
  return instance
}
