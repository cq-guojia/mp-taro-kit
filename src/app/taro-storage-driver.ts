/**
 * Taro storage 驱动：本文件是存储域唯一 import @tarojs/taro 的装配点。
 * 平台能力差异（同步/异步/batch/info）在这里一次性探测并封口，不把 if 散到调用点。
 */
import Taro from '@tarojs/taro'
import type { StorageDriver, StorageInfo } from '../storage/driver.js'

type TaroWithBatch = Record<string, (...args: never[]) => unknown>

function taro(): TaroWithBatch {
  return Taro as unknown as TaroWithBatch
}

function infoOf(raw: { keys?: string[]; currentSize: number; limitSize: number }): StorageInfo {
  return { keys: [...(raw.keys ?? [])], currentSize: raw.currentSize, limitSize: raw.limitSize }
}

function hasApi(name: string): boolean {
  return typeof taro()[name] === 'function'
}

/**
 * Taro 在 key 不存在时走 reject（`getStorage:fail data not found`），这不算 IO 失败。
 * 其余 reject（超限、权限、序列化）必须往上抛：把它吞成 null 会让上层误判「没数据」，
 * 然后用默认值覆盖磁盘上仍然存在的真实数据。
 */
function isMissingKey(cause: unknown): boolean {
  const message = typeof cause === 'string'
    ? cause
    : (cause as { errMsg?: string } | null)?.errMsg ?? ''
  return /data not found|not found/i.test(message)
}

export function createTaroStorageDriver(): StorageDriver {
  // Taro 4 有 batch get/set 同步 API（weapp），没有批量删除；运行时有才声明支持，没有就不暴露。
  const batch = hasApi('batchGetStorageSync') && hasApi('batchSetStorageSync')
  const info = hasApi('getStorageInfoSync')
  return {
    capabilities: { sync: true, async: true, batch, info },
    getSync: (key) => {
      const value = Taro.getStorageSync(key)
      // 微信 getStorageSync 缺失 key 返回空串 ''，这里统一折算为 null；非字符串与异步 get 同口径 JSON.stringify。
      return value === '' || value === undefined || value === null
        ? null
        : typeof value === 'string' ? value : JSON.stringify(value)
    },
    setSync: (key, value) => { Taro.setStorageSync(key, value) },
    removeSync: (key) => { Taro.removeStorageSync(key) },
    get: async (key) => {
      try {
        const result = await Taro.getStorage({ key })
        return typeof result.data === 'string' ? result.data : JSON.stringify(result.data)
      } catch (cause) {
        if (isMissingKey(cause)) return null
        throw cause
      }
    },
    set: async (key, value) => { await Taro.setStorage({ key, data: value }) },
    remove: async (key) => { await Taro.removeStorage({ key }) },
    batchGet: batch
      ? async (keys) => {
        const values = Taro.batchGetStorageSync<unknown>(keys)
        return values.map((value) => value === undefined || value === null || value === ''
          ? null
          : typeof value === 'string' ? value : JSON.stringify(value))
      }
      : undefined,
    batchSet: batch
      ? async (entries) => {
        Taro.batchSetStorageSync(entries.map((entry) => ({ key: entry.key, value: entry.value })))
      }
      : undefined,
    // Taro 无批量删除 API；clear 走 keys() + 逐项 remove 的路径。
    batchRemove: undefined,
    infoSync: info ? () => infoOf(Taro.getStorageInfoSync()) : undefined,
    info: info ? async () => infoOf(Taro.getStorageInfoSync()) : undefined,
  }
}
