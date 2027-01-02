/**
 * 轻量 store 底座（一级能力域）：只依赖 zustand/vanilla，不引入 immer / persist / selector 中间件。
 * 需要中间件时用 `mp-taro-kit/store/with-middleware` 或把它作为工厂传给 `defineKitStore`。
 *
 * 依赖方向：store → （无内部上层依赖）。runtime 消费 store；store 不 import runtime / core / ui。
 */
import { createStore } from 'zustand/vanilla'
import {
  assertStoreId, findExistingStore, finalizeStore, setDefaultPersistStorage,
  signatureOf, withShallowGuard,
} from './core.js'
import type { KitInitializer, KitStore, KitStoreOptions } from './core.js'

export type {
  KitImmerInitializer, KitImmerStore, KitImmerStoreSet, KitImmerStoreWithSelector,
  KitInitializer, KitPersistOptions, KitStateStorage, KitStore, KitStoreOptions,
  KitStorePersist, KitStoreSet, KitStoreWithSelector,
} from './core.js'

/** 轻量建店：同 id 返回跨副本唯一实例，同值 setState 不通知且 getState 引用稳定。 */
function createKitStore<T>(initializer: KitInitializer<T>, options: { id: string }): KitStore<T> {
  assertStoreId(options.id)
  const raw = options as unknown as Record<string, unknown>
  const middlewareFlags: string[] = []
  if (raw.immer === true) middlewareFlags.push('immer')
  if (raw.subscribeWithSelector === true) middlewareFlags.push('subscribeWithSelector')
  if (raw.persist !== undefined) middlewareFlags.push('persist')
  if (middlewareFlags.length > 0) {
    throw new Error(
      `[mp-taro-kit/store] 轻量入口不支持 ${middlewareFlags.join(' / ')}：请改用 mp-taro-kit/store/with-middleware`,
    )
  }
  const normalized = options as KitStoreOptions<T>
  const signature = signatureOf(normalized as KitStoreOptions<unknown>)
  const hit = findExistingStore<T>(options.id, signature)
  if (hit !== undefined) return hit
  const api = createStore(withShallowGuard(initializer, false) as never) as KitStore<T>
  return finalizeStore(api, normalized, signature, false)
}

export { createKitStore, setDefaultPersistStorage }
export default { createKitStore, setDefaultPersistStorage }
