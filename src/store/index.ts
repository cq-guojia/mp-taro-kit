/**
 * store 底座（一级能力域）：对外只暴露 createKitStore 工厂与自有选项类型，
 * 不 re-export zustand 的 StoreApi / StateCreator 等上游类型——避免上游 breaking change 传导到公共 .d.ts。
 *
 * 依赖方向：store → （无内部上层依赖）。runtime 消费 store；store 不 import runtime / core / ui。
 */
import { createStore } from 'zustand/vanilla'
import { createJSONStorage, persist, subscribeWithSelector } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { registry } from './registry.js'

/** 存储适配：与 zustand StateStorage 同形但自有定义，不泄漏上游类型。 */
export interface KitStateStorage {
  getItem(name: string): string | null | Promise<string | null>
  setItem(name: string, value: string): unknown
  removeItem(name: string): unknown
}

/** 对外 store 接口：与 zustand vanilla 的 StoreApi 等价，但名字与类型都是本库自有。 */
export interface KitStore<T> {
  getState(): T
  setState(partial: Partial<T> | ((state: T) => Partial<T>), replace?: false): void
  setState(state: T, replace: true): void
  getInitialState(): T
  subscribe(listener: (state: T, prevState: T) => void): () => void
  /** 持久化控制：仅开了 persist 时可用；skipHydration 后用它手动 rehydrate。 */
  readonly persist?: KitStorePersist
}

/**
 * 开了 `subscribeWithSelector: true` 的 store 类型。
 * selector 必须返回原始值或稳定引用（zustand 5 不内置浅比较）。
 */
export interface KitStoreWithSelector<T> extends KitStore<T> {
  subscribe(listener: (state: T, prevState: T) => void): () => void
  subscribe<S>(selector: (state: T) => S, listener: (selected: S, previous: S) => void): () => void
}

export interface KitStorePersist {
  hasHydrated(): boolean
  rehydrate(): Promise<void>
  clearStorage(): Promise<void>
}

export interface KitPersistOptions<T> {
  name: string
  /** 必填：禁止回落到 localStorage（小程序无 window）。 */
  storage: KitStateStorage
  /** 只持久化关心的数据切片；默认全量。 */
  partialize?: (state: T) => unknown
  /** 持久化结构版本号。升级时必须配 migrate，否则旧数据会被重置。 */
  version?: number
  /**
   * 版本不一致时把旧数据迁移成新结构（可异步）；返回后自动写回新版本。
   * 不传且 version 已设时，旧数据会被丢弃——必须显式传 allowVersionReset 才认可。
   */
  migrate?: (persistedState: unknown, fromVersion: number) => unknown | Promise<unknown>
  /** 显式接受「版本升级且无 migrate 时丢弃旧数据」；默认告警提醒。 */
  allowVersionReset?: boolean
  skipHydration?: boolean
}

export interface KitStoreOptions<T> {
  /** 稳定身份：同一 id 在主包 / 分包各打一份代码时拿到同一个 store。必填。 */
  id: string
  persist?: KitPersistOptions<T>
  subscribeWithSelector?: boolean
  /** 让 set 接受 draft recipe（`set(s => { s.x = 1 })`）；默认关闭。 */
  immer?: boolean
}

/** 初始化器：与 zustand StateCreator 同形但自有命名。 */
export type KitInitializer<T> = (
  set: KitStore<T>['setState'],
  get: () => T,
  api: KitStore<T>,
) => T

function signatureOf(options: KitStoreOptions<unknown>): string {
  const p = options.persist
  return JSON.stringify({
    persist: p
      ? {
          name: p.name,
          // zustand 的 version 默认就是 0：显式写 0 和省略必须视为同一声明，
          // 否则主包/分包一处写 0 一处省略会被误判为撞名。
          version: p.version ?? 0,
          skipHydration: p.skipHydration ?? false,
          hasPartialize: typeof p.partialize === 'function',
          hasMigrate: typeof p.migrate === 'function',
        }
      : null,
    subscribeWithSelector: options.subscribeWithSelector === true,
    immer: options.immer === true,
  })
}

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false
  const ka = Object.keys(a) as (keyof typeof a)[]
  const kb = Object.keys(b) as (keyof typeof b)[]
  if (ka.length !== kb.length) return false
  return ka.every((k) => Object.is((a as Record<string, unknown>)[k as string], (b as Record<string, unknown>)[k as string]))
}

/**
 * 同值短路：比较合并后的完整快照，同值不通知、引用不变。
 * 非 immer 的函数型 updater 返回 Partial（zustand 语义是合并），先求值再比较；
 * immer 的函数型是 recipe（改 draft、无返回值），无法预先比较，交给 produce 自己判 no-op。
 */
function guardSet<T>(
  baseSet: (partial: unknown, replace?: boolean) => void,
  get: () => T,
  immerMode: boolean,
): KitStore<T>['setState'] {
  return ((partial: unknown, replace?: boolean) => {
    const prev = get()
    if (immerMode && typeof partial === 'function') {
      baseSet(partial, replace)
      return
    }
    const isUpdater = typeof partial === 'function'
    const next = isUpdater ? (partial as (state: T) => Partial<T>)(prev) : partial
    // 与 zustand vanilla 一致：replace=true 或返回值非对象/null 时整体替换，否则合并。
    const full = replace === true || next === null || typeof next !== 'object'
    if (full && isUpdater && replace === true) {
      // replace:true 的重载只接受完整 state；函数返回值在这里整体替换会静默丢字段。
      throw new Error('[mp-taro-kit/store] setState(fn, true) 不允许：replace 必须直接传完整 state')
    }
    const merged = full ? next : Object.assign({}, prev, next)
    if (shallowEqual(prev, merged)) return
    // merged 已是完整快照，直接替换，避免 baseSet 再合并一次。
    baseSet(merged, true)
  }) as KitStore<T>['setState']
}

function withShallowGuard<T>(creator: KitInitializer<T>, immerMode: boolean): KitInitializer<T> {
  return (rawSet, get, api) =>
    creator(guardSet(rawSet as (partial: unknown, replace?: boolean) => void, get, immerMode) as KitStore<T>['setState'], get, api)
}

/**
 * 建一个 store 底座。同 id 重复调用返回同一实例（跨副本唯一）；不同 id 各自独立。
 * 同值 setState 不通知且 getState 引用稳定，可直接喂给 useSyncExternalStore。
 * persist 必须显式给 storage adapter，否则当场抛错——不允许悄悄用 localStorage。
 */
export function createKitStore<T>(
  initializer: KitInitializer<T>,
  options: KitStoreOptions<T> & { subscribeWithSelector: true },
): KitStoreWithSelector<T>
export function createKitStore<T>(initializer: KitInitializer<T>, options: KitStoreOptions<T>): KitStore<T>
export function createKitStore<T>(initializer: KitInitializer<T>, options: KitStoreOptions<T>): KitStoreWithSelector<T> {
  const id = options.id
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('[mp-taro-kit/store] createKitStore 必须传非空 id；它是跨副本认出同一个 store 的唯一依据')
  }
  // 不变式无条件校验：不能因为同 id 已注册就跳过，否则第二次声明的配置笔误被静默吞掉。
  if (options.persist && !options.persist.storage) {
    throw new Error('[mp-taro-kit/store] persist 必须提供 storage adapter；小程序运行时没有浏览器存储')
  }
  // version 0 就是 zustand 的默认值，与省略等价；只有真正升版本才提示迁移。
  if (options.persist?.version !== undefined && options.persist.version !== 0
    && !options.persist.migrate && !options.persist.allowVersionReset) {
    console.warn('[mp-taro-kit/store] persist.version 已设置但未提供 migrate：版本升级会丢弃旧数据。请提供 migrate，或显式设置 allowVersionReset: true 表示接受重置。')
  }

  const signature = signatureOf(options as KitStoreOptions<unknown>)
  const hit = registry.get(id)
  if (hit !== undefined) {
    if (hit.signature !== signature) {
      throw new Error(
        `[mp-taro-kit/store] 同一个 store id "${id}" 被声明了两次且配置不一致。\n` +
        `  首次: ${hit.signature}\n  本次: ${signature}\n` +
        '同一 id 只能用于同一份业务 store 的跨副本共享；不同业务请用不同 id。',
      )
    }
    return hit.store as KitStore<T>
  }

  let creator: KitInitializer<T> = withShallowGuard(initializer, options.immer === true)
  if (options.immer) creator = immer(creator as never) as KitInitializer<T>
  if (options.subscribeWithSelector) creator = subscribeWithSelector(creator as never) as KitInitializer<T>
  if (options.persist) {
    const { storage, allowVersionReset: _allowVersionReset, ...rest } = options.persist
    creator = persist(creator as never, {
      ...rest,
      storage: createJSONStorage(() => storage),
    }) as KitInitializer<T>
  }

  const api = createStore(creator as never) as KitStore<T>
  // persist / immer 会覆写 api.setState，必须在建店后把最终入口重新包一层 guard，
  // 否则外部 store.setState 绕过同值短路（initializer 内的 set 已由 withShallowGuard 包住）。
  const rawApiSet = api.setState as (partial: unknown, replace?: boolean) => void
  api.setState = guardSet(rawApiSet, () => api.getState(), options.immer === true) as KitStore<T>['setState']

  if (!options.subscribeWithSelector) {
    const rawSubscribe = api.subscribe.bind(api) as (listener: (state: T, prev: T) => void) => () => void
    api.subscribe = ((selectorOrListener: unknown, maybeListener?: unknown) => {
      if (typeof maybeListener === 'function') {
        throw new Error('[mp-taro-kit/store] 选择器订阅需要先开 createKitStore(..., { subscribeWithSelector: true })')
      }
      return rawSubscribe(selectorOrListener as (state: T, prev: T) => void)
    }) as KitStore<T>['subscribe']
  }

  if (options.persist) {
    const upstream = (api as unknown as {
      persist?: { hasHydrated(): boolean; rehydrate(): Promise<void>; clearStorage(): Promise<void> }
    }).persist
    if (upstream) {
      const control: KitStorePersist = {
        hasHydrated: () => upstream.hasHydrated(),
        rehydrate: () => upstream.rehydrate(),
        clearStorage: () => upstream.clearStorage(),
      }
      Object.defineProperty(api, 'persist', { value: control, enumerable: false })
    }
  }

  registry.set(id, { store: api as KitStore<unknown>, signature })
  return api as KitStoreWithSelector<T>
}
