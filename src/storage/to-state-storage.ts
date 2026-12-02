/**
 * store persist 适配器：只做 string 通道，不重复 JSON。
 * zustand 的 createJSONStorage 负责 state 对象 <-> JSON 字符串；这里只负责平台读写与错误语义。
 * setItem / removeItem 返回 Promise，让 zustand 可以感知写入失败，不吞异常。
 */
import type { KitStateStorage } from '../store/index.js'
import type { KitStorage } from './create-storage.js'

export function toStateStorage(storage: KitStorage): KitStateStorage {
  return {
    getItem: (name) => storage.rawGet(name),
    setItem: (name, value) => storage.rawSet(name, value),
    removeItem: (name) => storage.rawRemove(name),
  }
}
