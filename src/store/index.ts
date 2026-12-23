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
import { createSingleton } from '../utils/singleton.js'

/** 存储适配：与 zustand StateStorage 同形但自有定义，不泄漏上游类型。 */
export interface KitStateStorage {
  getItem(name: string): string | null | Promise<string | null>
  setItem(name: string, value: string): unknown
  removeItem(name: string): unknown
}

/**
 * 默认持久化落点：由 `createKitApp` 在启动时注册（Taro 存储）。
 * store 自己不 import 平台，只持有一个接口实现；非 Taro 环境可显式传 persist.storage。
 *
 * 槽位挂 globalThis：主包注册的落点必须能被分包副本看到，
 * 否则分包里 `defineKitStore(persist)` 会误报「找不到存储」。
 */
const persistSlot = createSingleton('persist-storage', () => ({ current: undefined as KitStateStorage | undefined }))

function setDefaultPersistStorage(storage: KitStateStorage | undefined): void {
  persistSlot.current = storage
}

/** 普通模式的 set：函数形态返回 Partial，由库合并。 */
export interface KitStoreSet<T> {
  (partial: Partial<T> | ((state: T) => Partial<T>), replace?: false): void
  (state: T, replace: true): void
}

/** immer 模式的 set：函数形态是 draft recipe，没有返回值。 */
export interface KitImmerStoreSet<T> extends KitStoreSet<T> {
  (recipe: (draft: T) => void, replace?: false): void
}

/** 对外 store 接口：与 zustand vanilla 的 StoreApi 等价，但名字与类型都是本库自有。 */
export interface KitStore<T> {
  getState(): T
  setState: KitStoreSet<T>
  getInitialState(): T
  subscribe(listener: (state: T, prevState: T) => void): () => void
  /** 持久化控制：仅开了 persist 时可用；skipHydration 后用它手动 rehydrate。 */
  readonly persist?: KitStorePersist
}

/** 开了 immer 的 store：`set(s => { s.x = 1 })` 这类 draft recipe 才合法。 */
export interface KitImmerStore<T> extends Omit<KitStore<T>, 'setState'> {
  setState: KitImmerStoreSet<T>
}

/**
 * 开了 `subscribeWithSelector: true` 的 store 类型。
 * selector 必须返回原始值或稳定引用（zustand 5 不内置浅比较）。
 */
export interface KitStoreWithSelector<T> extends KitStore<T> {
  subscribe(listener: (state: T, prevState: T) => void): () => void
  subscribe<S>(selector: (state: T) => S, listener: (selected: S, previous: S) => void): () => void
}

export interface KitImmerStoreWithSelector<T> extends KitStoreWithSelector<T> {
  setState: KitImmerStoreSet<T>
}

export interface KitStorePersist {
  hasHydrated(): boolean
  rehydrate(): Promise<void>
  clearStorage(): Promise<void>
}

export interface KitPersistOptions<T> {
  name: string
  /**
   * 落点。不传时用 `createKitApp` 注册的 Taro 存储（小程序常规路径），
   * 所以业务只写 `persist: { name }` 就能持久化。非 Taro 环境或要自定义落点时才显式传。
   */
  storage?: KitStateStorage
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
  /**
   * 水合结束回调（与 zustand 同签名）。读失败时库会先 `console.warn`，再把错误交给这里；
   * 不传也不影响启动，但失败会静默停在初始状态，所以默认仍然告警。
   */
  onRehydrateStorage?: (state: T) => ((state?: T, error?: unknown) => void) | undefined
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

/** immer 模式的初始化器：`set` 收 draft recipe。 */
export type KitImmerInitializer<T> = (
  set: KitImmerStoreSet<T>,
  get: () => T,
  api: KitImmerStore<T>,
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
          // 显式落点与默认落点是两种声明，不能因 signature 相同而静默复用默认实例。
          hasStorage: p.storage !== undefined,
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
 * persist 的落点默认用 createKitApp 注册的 Taro 存储；只有非 Taro 环境才需要显式传 storage。
 */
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
  const id = options.id
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('[mp-taro-kit/store] createKitStore 必须传非空 id；它是跨副本认出同一个 store 的唯一依据')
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

  /*
   * 只有真要新建 store 时才要求存储存在：
   * 分包里同 id store 已由主包建好时，本副本没注册过落点也应当直接复用，不该误报。
   * 配置一致性（signature）仍在命中时无条件校验，不会被这条绕过。
   */
  const persistStorage = options.persist?.storage ?? persistSlot.current
  if (options.persist && persistStorage === undefined) {
    throw new Error(
      '[mp-taro-kit/store] persist 找不到存储：Taro 里用 createKitApp 启动会自动注册默认存储；'
      + '非 Taro 环境请显式传 persist.storage',
    )
  }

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

export default { createKitStore, setDefaultPersistStorage }
