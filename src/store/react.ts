/**
 * store 的 React 绑定层：对齐 zustand 官方的 useStore / create 两件套，
 * 但只暴露本库自有类型，不 re-export 上游 StoreApi / StateCreator。
 * 依赖方向：store/react → React（peer）+ store/index；store/index 仍零 React 依赖。
 */
import { useCallback, useDebugValue, useSyncExternalStore } from 'react'
import { createKitStore } from './index.js'
import type { KitInitializer, KitStore, KitStoreOptions, KitStoreWithSelector } from './index.js'

type ReadonlyKitStore<T> = Pick<KitStore<T>, 'getState' | 'getInitialState' | 'subscribe'>
type KitStateOf<S extends ReadonlyKitStore<unknown>> = S extends ReadonlyKitStore<infer T> ? T : never

export type UseBoundKitStore<S extends ReadonlyKitStore<unknown>> = {
  (): KitStateOf<S>
  <U>(selector: (state: KitStateOf<S>) => U): U
} & S

const identity = <T>(value: T): T => value

/** 对齐官方 useStore：selector 必须返回原始值或稳定引用（zustand 5 不内置浅比较）。 */
export function useKitStore<S extends ReadonlyKitStore<unknown>>(store: S): KitStateOf<S>
export function useKitStore<S extends ReadonlyKitStore<unknown>, U>(store: S, selector: (state: KitStateOf<S>) => U): U
export function useKitStore<S extends ReadonlyKitStore<unknown>, U>(
  store: S,
  selector: (state: KitStateOf<S>) => U = identity as (state: KitStateOf<S>) => U,
): KitStateOf<S> | U {
  const read = useCallback(() => selector(store.getState() as KitStateOf<S>), [store, selector])
  const readInitial = useCallback(() => selector(store.getInitialState() as KitStateOf<S>), [store, selector])
  const slice = useSyncExternalStore(store.subscribe, read, readInitial)
  useDebugValue(slice)
  return slice
}

/**
 * 对齐官方 create：建店即返回 bound hook，hook 上挂着 store 的方法。
 * 同 id 复用 createKitStore 的注册表；persist 是非枚举属性，必须显式搬描述符。
 */
export function defineKitStore<T>(
  initializer: KitInitializer<T>,
  options: KitStoreOptions<T> & { subscribeWithSelector: true },
): UseBoundKitStore<KitStoreWithSelector<T>>
export function defineKitStore<T>(
  initializer: KitInitializer<T>,
  options: KitStoreOptions<T>,
): UseBoundKitStore<KitStore<T>>
export function defineKitStore<T>(
  initializer: KitInitializer<T>,
  options: KitStoreOptions<T>,
): UseBoundKitStore<KitStore<T>> {
  const store = createKitStore(initializer, options)
  const bound = ((selector?: (state: T) => unknown) =>
    selector === undefined
      ? useKitStore(store)
      : useKitStore(store, selector)) as UseBoundKitStore<KitStore<T>>
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(store))) {
    Object.defineProperty(bound, key, descriptor)
  }
  return bound
}
