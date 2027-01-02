/** 存储适配：默认 storage('local')、单例内存('session')、空实现('always')、自定义 store 包装。 */
import { createStorage } from '../storage/create-storage.js'
import { createSingleton } from '../utils/singleton.js'
import type { FrequencyRecord, FrequencyStore } from './types.js'

export interface FrequencyStoreAdapter {
  get: (storageKey: string) => Promise<FrequencyRecord | null>
  /** 返回 true 表示写入成功；平台失败或自定义 store 抛错时返回 false，不向上抛。 */
  set: (storageKey: string, record: FrequencyRecord) => Promise<boolean>
  remove?: (storageKey: string) => Promise<boolean>
}

export function warnFrequency(message: string, detail?: unknown): void {
  if (detail === undefined) console.warn(`[mp-taro-kit/frequency] ${message}`)
  else console.warn(`[mp-taro-kit/frequency] ${message}`, detail)
}

export function createLocalStore(options: {
  namespace: string
  resolvePrefix: () => string
}): FrequencyStoreAdapter {
  const storageOf = () => createStorage({ namespace: options.namespace, prefix: options.resolvePrefix() })
  return {
    async get(storageKey) {
      const result = await storageOf().get<FrequencyRecord>(storageKey)
      if (result.status === 'success') return result.value
      if (result.status === 'error') warnFrequency('读取本地存储失败', result.error)
      return null
    },
    async set(storageKey, record) {
      const result = await storageOf().set(storageKey, record)
      if (result.status === 'success') return true
      if (result.status === 'error') warnFrequency('写入本地存储失败', result.error)
      return false
    },
    async remove(storageKey) {
      const result = await storageOf().remove(storageKey)
      if (result.status === 'success') return true
      if (result.status === 'error') warnFrequency('删除本地存储失败', result.error)
      return false
    },
  }
}

function sessionMap(): Map<string, FrequencyRecord> {
  return createSingleton('frequency-session', () => new Map<string, FrequencyRecord>())
}

export function createSessionStore(namespace = ''): FrequencyStoreAdapter {
  const keyOf = (storageKey: string): string =>
    namespace === '' ? storageKey : `${encodeURIComponent(namespace)}:${storageKey}`
  return {
    async get(storageKey) {
      const record = sessionMap().get(keyOf(storageKey))
      return record === undefined ? null : { ...record }
    },
    async set(storageKey, record) {
      sessionMap().set(keyOf(storageKey), { ...record })
      return true
    },
    async remove(storageKey) {
      sessionMap().delete(keyOf(storageKey))
      return true
    },
  }
}

export function createAlwaysStore(): FrequencyStoreAdapter {
  return {
    async get() {
      return null
    },
    async set() {
      return true
    },
    async remove() {
      return true
    },
  }
}

/** 自定义 store 包装：同步抛错与 Promise reject 都折成读失败 / 写失败，不向上抛。 */
export function wrapStore(store: FrequencyStore): FrequencyStoreAdapter {
  const adapter: FrequencyStoreAdapter = {
    async get(storageKey) {
      try {
        const value = await store.get(storageKey)
        return value ?? null
      } catch (error) {
        warnFrequency('读取自定义 store 失败', error)
        return null
      }
    },
    async set(storageKey, record) {
      try {
        await store.set(storageKey, { ...record })
        return true
      } catch (error) {
        warnFrequency('写入自定义 store 失败', error)
        return false
      }
    },
  }
  if (typeof store.remove === 'function') {
    const remove = store.remove.bind(store)
    adapter.remove = async (storageKey) => {
      try {
        await remove(storageKey)
        return true
      } catch (error) {
        warnFrequency('删除自定义 store 记录失败', error)
        return false
      }
    }
  }
  return adapter
}
