/**
 * store 底座（一级能力域）：默认提供完整 createKitStore（含 immer / persist / subscribeWithSelector），
 * 与 v7.1.24 保持完全一致、零迁移成本；内部共用 core.ts，store/with-middleware 保留为兼容子入口。
 *
 * 依赖方向：store → （无内部上层依赖）。runtime 消费 store；store 不 import runtime / core / ui。
 */
import { createKitStore, setDefaultPersistStorage } from './with-middleware.js'

export type {
  KitImmerInitializer, KitImmerStore, KitImmerStoreSet, KitImmerStoreWithSelector,
  KitInitializer, KitPersistOptions, KitStateStorage, KitStore, KitStoreOptions,
  KitStorePersist, KitStoreSet, KitStoreWithSelector,
} from './core.js'

export { createKitStore, setDefaultPersistStorage }
export default { createKitStore, setDefaultPersistStorage }
