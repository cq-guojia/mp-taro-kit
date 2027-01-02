/**
 * 带中间件的 store 实现入口：immer / persist / subscribeWithSelector 都集中在这里。
 * store（index）与 store/with-middleware 为兼容别名，两个入口都导出本文件的 createKitStore；
 * theme / toast / overlay 等内置 store 同样经 store 主入口消费，会一并带上完整中间件能力。
 */
import { createStore } from 'zustand/vanilla'
import { createJSONStorage, persist, subscribeWithSelector } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import {
  assertStoreId, findExistingStore, finalizeStore, resolvePersistStorage,
  setDefaultPersistStorage, signatureOf, warnPersistVersion, withShallowGuard,
} from './core.js'
import type {
  KitImmerInitializer, KitImmerStore, KitImmerStoreWithSelector, KitInitializer,
  KitStateStorage, KitStore, KitStoreOptions, KitStoreWithSelector,
} from './core.js'

export type {
  KitImmerInitializer, KitImmerStore, KitImmerStoreSet, KitImmerStoreWithSelector,
  KitInitializer, KitPersistOptions, KitStateStorage, KitStore, KitStoreOptions,
  KitStorePersist, KitStoreSet, KitStoreWithSelector,
} from './core.js'

function createKitStore<T>(
  initializer: KitImmerInitializer<T>,
  options: KitStoreOptions<T> & { immer: true; subscribeWithSelector: true },
): KitImmerStoreWithSelector<T>
function createKitStore<T>(
  initializer: KitImmerInitializer<T>,
  options: KitStoreOptions<T> & { immer: true; subscribeWithSelector?: false },
): KitImmerStore<T>
function createKitStore<T>(
  initializer: KitInitializer<T>,
  options: KitStoreOptions<T> & { subscribeWithSelector: true },
): KitStoreWithSelector<T>
function createKitStore<T>(initializer: KitInitializer<T>, options: KitStoreOptions<T>): KitStore<T>
function createKitStore<T>(initializer: KitInitializer<T>, options: KitStoreOptions<T>): KitStoreWithSelector<T> {
  assertStoreId(options.id)
  warnPersistVersion(options)

  const signature = signatureOf(options as KitStoreOptions<unknown>)
  const hit = findExistingStore<T>(options.id, signature)
  if (hit !== undefined) return hit as KitStoreWithSelector<T>

  const persistStorage = resolvePersistStorage(options)
  let creator: KitInitializer<T> = withShallowGuard(initializer, options.immer === true)
  if (options.immer) creator = immer(creator as never) as KitInitializer<T>
  if (options.subscribeWithSelector) creator = subscribeWithSelector(creator as never) as KitInitializer<T>
  if (options.persist) {
    const {
      storage: _storage,
      allowVersionReset: _allowVersionReset,
      onRehydrateStorage,
      ...rest
    } = options.persist
    const resolved = persistStorage as KitStateStorage
    creator = persist(creator as never, {
      ...rest,
      storage: createJSONStorage(() => resolved),
      onRehydrateStorage: (state) => {
        const after = onRehydrateStorage?.(state as T)
        return (hydrated, error) => {
          if (error !== undefined) {
            // 读失败时 zustand 不会置 hasHydrated，也没有别的出口；不告警等于永久静默
            console.warn(
              `[mp-taro-kit/store] 持久化数据水合失败（${options.persist?.name}），本次以初始状态启动。`,
              error,
            )
          }
          after?.(hydrated as T, error)
        }
      },
    }) as KitInitializer<T>
  }

  const api = createStore(creator as never) as KitStore<T>
  return finalizeStore(api, options, signature, options.immer === true) as KitStoreWithSelector<T>
}

export { createKitStore, setDefaultPersistStorage }
export default { createKitStore, setDefaultPersistStorage }
