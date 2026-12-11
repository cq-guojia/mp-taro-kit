import { createSingleton } from '../utils/singleton.js'
import type { KitStore } from './index.js'

/**
 * store 注册表。挂 globalThis，主包 / 分包代码各打一份时仍指向同一张表。
 * 注意：只能原地 clear，不能换 Map 对象——已加载的模块副本持有旧引用。
 */
export interface StoreRegistration {
  store: KitStore<unknown>
  /** 声明签名：同 id 的二次声明必须完全一致，否则视为两个业务撞名。 */
  signature: string
}

export const registry = createSingleton<Map<string, StoreRegistration>>('store.registry', () => new Map())

/** 仅供 mp-taro-kit/testing 内部调用；不进任何公开出口。 */
export function clearRegistryForTesting(): void {
  registry.clear()
}
