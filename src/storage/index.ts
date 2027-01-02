// 出口文件：存储能力统一门面；27 个运行时值平铺在默认对象，键名保持不变。
import {
  createStorage, setDefaultStorageDriver, hasDefaultStorageDriver,
} from './create-storage.js'
import { get, set, remove, has, getSync, setSync } from './global.js'
import { toStateStorage } from './to-state-storage.js'
import { jsonCodec } from './codec.js'
import { prefixedKey, inNamespace, unprefixedKey, storagePrefix, assertNamespace } from './namespace.js'
import { DEFAULT_STORAGE_PREFIX } from './prefix.js'
import { expiresAtOf, isExpired, wrapEnvelope, isEnvelope } from './ttl.js'
import { success, missing, expired, fail, errorOf, valueOrNull } from './result.js'

export type { CreateStorageOptions, KitStorage, ReadGuard } from './create-storage.js'
export type { StorageScope } from './global.js'
export type { Codec } from './codec.js'
export type { StorageDriver, DriverCapabilities, StorageInfo } from './driver.js'
export type { KeyScope } from './namespace.js'
export type { TtlOptions, StorageEnvelope } from './ttl.js'
export type { StorageResult, StorageError, StorageErrorCode, BatchResult } from './result.js'

export {
  createStorage, setDefaultStorageDriver, hasDefaultStorageDriver,
  get, set, remove, has, getSync, setSync,
  toStateStorage, jsonCodec,
  prefixedKey, inNamespace, unprefixedKey, storagePrefix, assertNamespace,
  DEFAULT_STORAGE_PREFIX,
  expiresAtOf, isExpired, wrapEnvelope, isEnvelope,
  success, missing, expired, fail, errorOf, valueOrNull,
}
export default {
  createStorage, setDefaultStorageDriver, hasDefaultStorageDriver,
  get, set, remove, has, getSync, setSync,
  toStateStorage,
  jsonCodec,
  prefixedKey, inNamespace, unprefixedKey, storagePrefix, assertNamespace,
  DEFAULT_STORAGE_PREFIX,
  expiresAtOf, isExpired, wrapEnvelope, isEnvelope,
  success, missing, expired, fail, errorOf, valueOrNull,
}
