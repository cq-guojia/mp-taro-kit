export {
  createStorage, setDefaultStorageDriver, hasDefaultStorageDriver,
  type CreateStorageOptions, type KitStorage, type ReadGuard,
} from './create-storage.js'
export { get, set, remove, has, getSync, setSync, type StorageScope } from './global.js'
export { toStateStorage } from './to-state-storage.js'
export { jsonCodec, type Codec } from './codec.js'
export type { StorageDriver, DriverCapabilities, StorageInfo } from './driver.js'
export { prefixedKey, inNamespace, unprefixedKey, storagePrefix, assertNamespace, type KeyScope } from './namespace.js'
export { DEFAULT_STORAGE_PREFIX } from './prefix.js'
export { expiresAtOf, isExpired, wrapEnvelope, isEnvelope, type TtlOptions, type StorageEnvelope } from './ttl.js'
export {
  success, missing, expired, fail, errorOf, valueOrNull,
  type StorageResult, type StorageError, type StorageErrorCode, type BatchResult,
} from './result.js'
