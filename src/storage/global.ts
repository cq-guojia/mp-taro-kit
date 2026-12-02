/**
 * 顶层便捷函数：按 namespace 复用 createStorage 实例，省去每次建实例的样板。
 * 只覆盖最常用的几个方法（读写 / 删除 / 存在性），语义与同名实例方法一致；
 * 需要 batch / TTL / 自定义 codec / 显式 driver 时用 createStorage。
 */
import { createStorage, type KitStorage } from './create-storage.js'

export interface StorageScope {
  namespace: string
  /** 与命名空间一起决定平台键；不传用库内置默认前缀。 */
  prefix?: string
}

function storageOf(scope: StorageScope): KitStorage {
  return createStorage({ namespace: scope.namespace, prefix: scope.prefix })
}

export async function get<T>(key: string, scope: StorageScope): Promise<import('./result.js').StorageResult<T>> {
  return storageOf(scope).get<T>(key)
}

export async function set<T>(key: string, value: T, scope: StorageScope): Promise<import('./result.js').StorageResult<void>> {
  return storageOf(scope).set(key, value)
}

export async function remove(key: string, scope: StorageScope): Promise<import('./result.js').StorageResult<void>> {
  return storageOf(scope).remove(key)
}

export async function has(key: string, scope: StorageScope): Promise<import('./result.js').StorageResult<boolean>> {
  return storageOf(scope).has(key)
}

export function getSync<T>(key: string, scope: StorageScope): import('./result.js').StorageResult<T> {
  return storageOf(scope).getSync<T>(key)
}

export function setSync<T>(key: string, value: T, scope: StorageScope): import('./result.js').StorageResult<void> {
  return storageOf(scope).setSync(key, value)
}
