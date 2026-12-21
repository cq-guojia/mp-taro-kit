/**
 * 页面生命周期核心共享槽：内部模块，不单独作为公开子路径。
 *
 * `<KitPage>` 与 `usePageLifecycle` 必须共用同一个核心，避免同页跑两套相位、重复触发 onShow。
 * 身份优先按页面实例对象（WeakMap）认领，页面实例拿不到时退回页面 key（createKitApp 注入的
 * 栈顶读取器），再退回单页 fallback（H5 等无身份场景）。
 *
 * owner 决定由谁驱动 Taro 页面 hooks：页面调了 `usePageLifecycle` 就由 hook 驱动，否则由
 * `<KitPage>` 内部驱动组件驱动；两边都调用时 hook 优先，KitPage 驱动回调自行失效。
 * 所有已挂载驱动（hook / KitPage）都登记在 entry 上：最后一个驱动卸载时延迟一拍按页面结束收口，
 * 避免提前卸载后核心、作用域与 loading 残留。
 */
import { createSingleton } from '../utils/singleton.js'
import type { PageLifecycleCore } from './lifecycle-core.js'
import type { PageLifecycleHost } from './page-lifecycle-host.js'
import { publishPageScope, withdrawPageScope } from './page-scope.js'

export type { PageLifecycleHost } from './page-lifecycle-host.js'

export type PageLifecycleOwner = 'hook' | 'kit-page'

interface HookDriverInfo {
  readonly order: number
  readonly applyOptions: () => void
}

export interface PageLifecycleEntry {
  readonly core: PageLifecycleCore
  owner: PageLifecycleOwner
  /** 当前页面事件认领者：同一页多个驱动只有一个能认领成功，避免重复 show/hide。 */
  driver: object | null
  /** 所有已挂载驱动（hook 与 KitPage）的实例 token。 */
  readonly drivers: Set<object>
  /** 已挂载的 hook 驱动：按 render 顺序取最小者作为选项与事件认领者。 */
  readonly hooks: Map<object, HookDriverInfo>
  /** 已对重复 usePageLifecycle 告警一次。 */
  warnedDuplicateHook: boolean
  /** 最后一个驱动卸载后的延迟收口定时器。 */
  cleanupTimer: ReturnType<typeof setTimeout> | null
  /** hook 卸载切回 kit-page 后的延迟交接：清旧 options 并通知 KitPage 挂驱动。 */
  handoverTimer: ReturnType<typeof setTimeout> | null
  /** owner 切换监听：KitPage 在 hook 卸载后据此重新挂载驱动。 */
  readonly ownerListeners: Set<() => void>
  /** 原始页面实例与登记 key：供按别名 key 释放时一并清掉索引。 */
  pageInstance: object | null
  slotKeys: Set<string>
  /** 并入本核心的临时身份 key：其作用域别名指向本核心，释放时一并撤销。 */
  scopeAliases: Set<string>
}

export function createPageLifecycleEntry(core: PageLifecycleCore, owner: PageLifecycleOwner): PageLifecycleEntry {
  return {
    core,
    owner,
    driver: null,
    drivers: new Set<object>(),
    hooks: new Map<object, HookDriverInfo>(),
    warnedDuplicateHook: false,
    cleanupTimer: null,
    handoverTimer: null,
    ownerListeners: new Set<() => void>(),
    pageInstance: null,
    slotKeys: new Set<string>(),
    scopeAliases: new Set<string>(),
  }
}

interface PageLifecycleSlot {
  byInstance: WeakMap<object, PageLifecycleEntry>
  byKey: Map<string, PageLifecycleEntry>
  fallback: PageLifecycleEntry | null
}

function slot(): PageLifecycleSlot {
  return createSingleton<PageLifecycleSlot>('page-lifecycle-cores', () => ({
    byInstance: new WeakMap<object, PageLifecycleEntry>(),
    byKey: new Map<string, PageLifecycleEntry>(),
    fallback: null,
  }))
}

export function getPageLifecycleEntry(host: PageLifecycleHost): PageLifecycleEntry | undefined {
  const state = slot()
  if (host.instance !== null) {
    return state.byInstance.get(host.instance) ?? (host.key !== '' ? state.byKey.get(host.key) : undefined)
  }
  if (host.key !== '') return state.byKey.get(host.key)
  return state.fallback ?? undefined
}

export function setPageLifecycleEntry(host: PageLifecycleHost, entry: PageLifecycleEntry): void {
  const state = slot()
  entry.pageInstance = host.instance
  if (host.key !== '') entry.slotKeys.add(host.key)
  if (host.instance !== null) {
    state.byInstance.set(host.instance, entry)
    // 同步镜像一份到 byKey：隐藏页晚挂的子驱动只有 PageKeyContext 的页面 key，没有实例。
    if (host.key !== '') state.byKey.set(host.key, entry)
    return
  }
  if (host.key !== '') {
    state.byKey.set(host.key, entry)
    return
  }
  state.fallback = entry
}

function clearCleanupTimer(entry: PageLifecycleEntry): void {
  if (entry.cleanupTimer === null) return
  clearTimeout(entry.cleanupTimer)
  entry.cleanupTimer = null
}

function clearHandoverTimer(entry: PageLifecycleEntry): void {
  if (entry.handoverTimer === null) return
  clearTimeout(entry.handoverTimer)
  entry.handoverTimer = null
}

function clearTimers(entry: PageLifecycleEntry): void {
  clearCleanupTimer(entry)
  clearHandoverTimer(entry)
}

function scheduleHandover(entry: PageLifecycleEntry): void {
  if (entry.handoverTimer !== null) return
  entry.handoverTimer = setTimeout(() => {
    entry.handoverTimer = null
    if (entry.hooks.size > 0 || entry.drivers.size === 0) return
    entry.core.update({})
    notifyOwnerChange(entry)
  }, 0)
}

function notifyOwnerChange(entry: PageLifecycleEntry): void {
  for (const listener of [...entry.ownerListeners]) {
    try {
      listener()
    } catch (error) {
      console.error('[mp-taro-kit/kit-page] owner listener', error)
    }
  }
}

function electHookDriver(entry: PageLifecycleEntry): void {
  let bestToken: object | null = null
  let best: HookDriverInfo | null = null
  for (const [token, info] of entry.hooks) {
    if (best === null || info.order < best.order) {
      bestToken = token
      best = info
    }
  }
  const ownerChanged = entry.owner !== 'hook'
  entry.owner = 'hook'
  entry.driver = bestToken
  if (best !== null) best.applyOptions()
  if (ownerChanged) notifyOwnerChange(entry)
}

/** 登记 hook 驱动：按 render 顺序选出唯一认领者，并同步其选项；重复调用告警一次。 */
export function registerPageLifecycleHookDriver(
  host: PageLifecycleHost,
  core: PageLifecycleCore,
  token: object,
  order: number,
  applyOptions: () => void,
): void {
  const entry = getPageLifecycleEntry(host)
  if (entry === undefined || entry.core !== core) return
  clearTimers(entry)
  entry.drivers.add(token)
  entry.hooks.set(token, { order, applyOptions })
  if (entry.hooks.size > 1 && !entry.warnedDuplicateHook) {
    entry.warnedDuplicateHook = true
    console.warn(
      '[mp-taro-kit/kit-page] 同一页检测到多个 usePageLifecycle：仅首个认领的 hook 生效，其余调用请改用 useComponentLifecycle',
    )
  }
  electHookDriver(entry)
}

/** 登记 KitPage 驱动：只加入驱动集合，认领仍放在页面事件回调里懒执行。 */
export function registerPageLifecycleKitPageDriver(
  host: PageLifecycleHost,
  core: PageLifecycleCore,
  token: object,
): void {
  const entry = getPageLifecycleEntry(host)
  if (entry === undefined || entry.core !== core) return
  clearCleanupTimer(entry)
  entry.drivers.add(token)
  // hook 卸载后同拍挂载 KitPage：没有 hook 存活时立刻把 owner 切回 kit-page，
  // 不能留着 owner='hook' 又无人驱动，否则 KitPage 永远不会挂驱动。
  if (entry.owner === 'hook' && entry.hooks.size === 0) {
    clearHandoverTimer(entry)
    entry.owner = 'kit-page'
    entry.driver = null
    entry.core.update({})
    notifyOwnerChange(entry)
  }
}

/**
 * 注销驱动；若是最后一个驱动，延迟一拍执行 unload 并释放 entry。
 * 延迟一拍用于躲 React StrictMode 的模拟卸载，同拍复挂会取消清理。
 */
export function unregisterPageLifecycleDriver(
  host: PageLifecycleHost,
  core: PageLifecycleCore,
  token: object,
  owner: PageLifecycleOwner,
): void {
  const entry = getPageLifecycleEntry(host)
  if (entry === undefined || entry.core !== core) return
  entry.drivers.delete(token)
  if (owner === 'hook') {
    entry.hooks.delete(token)
    if (entry.driver === token) {
      if (entry.hooks.size > 0) {
        electHookDriver(entry)
      } else {
        entry.driver = null
      }
    }
    if (entry.hooks.size > 0) {
      clearHandoverTimer(entry)
    } else if (entry.owner === 'hook' && entry.drivers.size > 0) {
      // 先延迟一拍交接：同一次卸载里 KitPage 可能紧跟着卸载，不能先把 onUnload 等选项清掉。
      entry.owner = 'kit-page'
      entry.driver = null
      scheduleHandover(entry)
    }
  } else if (entry.driver === token) {
    entry.driver = null
  }
  if (entry.drivers.size === 0) clearHandoverTimer(entry)
  if (entry.drivers.size > 0 || entry.cleanupTimer !== null) return
  entry.cleanupTimer = setTimeout(() => {
    entry.cleanupTimer = null
    if (getPageLifecycleEntry(host) !== entry || entry.drivers.size > 0) return
    entry.core.unload()
    releasePageLifecycleEntry(host, core)
  }, 0)
}

export interface PageLifecycleIdentityBinding {
  readonly entry: PageLifecycleEntry
  readonly core: PageLifecycleCore
  /** true 表示原临时核心已并入该身份已有的核心，调用方应切到返回的 entry/core。 */
  readonly merged: boolean
}

/**
 * 隐藏页临时身份认领真实页面身份。
 *
 * 渲染中的隐藏页无法从公开 API 识别，同一张隐藏页上的多个顶层驱动在挂载期各自持有独立临时核心；
 * 等页面回到前台触发 show 时，Taro 按页面实例派发事件，此时 Current.page 就是本页，
 * 在这里按真实实例 / key 统一：
 * - 该身份尚无核心：把当前临时核心绑定到真实 key，临时 key 继续作为作用域别名；
 * - 该身份已有核心（先前挂载的真实驱动，或同一拍先认领的临时驱动）：把当前临时核心并入它，
 *   临时 key 的索引与作用域都指向已有核心，停掉临时核心并通知其上的组件重渲染切换。
 *
 * 返回 null 表示身份信息不可用（实例与 key 都拿不到），调用方保持临时身份。
 */
export function bindPageLifecycleIdentity(
  host: PageLifecycleHost,
  core: PageLifecycleCore,
  identity: { instance: object | null; key: string },
): PageLifecycleIdentityBinding | null {
  const realKey = identity.key
  if (realKey === '' && identity.instance === null) return null
  const state = slot()
  const lookedUp = getPageLifecycleEntry(host)
  if (lookedUp === undefined) return null
  if (lookedUp.core !== core) {
    // 已被同一次事件派发中先认领的驱动合并过：先把临时核心的属性赋值钩子并入现核心，再切到现核心。
    lookedUp.core.mergeAttributeHooks(core)
    host.key = lookedUp.core.pageKey !== '' ? lookedUp.core.pageKey : realKey
    if (identity.instance !== null) host.instance = identity.instance
    host.deferredIdentity = false
    return { entry: lookedUp, core: lookedUp.core, merged: true }
  }
  const canonical =
    (identity.instance !== null ? state.byInstance.get(identity.instance) : undefined) ??
    (realKey !== '' ? state.byKey.get(realKey) : undefined)
  if (canonical !== undefined && canonical !== lookedUp) {
    const provisionalKey = host.key
    if (provisionalKey !== '') {
      state.byKey.set(provisionalKey, canonical)
      canonical.slotKeys.add(provisionalKey)
      publishPageScope(canonical.core.scope, provisionalKey)
      canonical.scopeAliases.add(provisionalKey)
    }
    if (realKey !== '') {
      state.byKey.set(realKey, canonical)
      canonical.slotKeys.add(realKey)
    }
    if (identity.instance !== null && canonical.pageInstance === null) {
      canonical.pageInstance = identity.instance
      state.byInstance.set(identity.instance, canonical)
    }
    // 合并属性赋值钩子：已有核心已设置的键优先，临时核心只补未设置的键；
    // 合并后的 show 在微任务里执行，早于重渲染，不迁移会漏掉纯属性赋值写法的 onShow。
    canonical.core.mergeAttributeHooks(core)
    // 临时核心仍以临时 key 为 pageKey，dispose 只回收临时身份名下的资源，不会碰已有核心的页面资源。
    lookedUp.core.dispose()
    host.key = canonical.core.pageKey !== '' ? canonical.core.pageKey : realKey
    if (identity.instance !== null) host.instance = identity.instance
    host.deferredIdentity = false
    notifyOwnerChange(lookedUp)
    return { entry: canonical, core: canonical.core, merged: true }
  }
  const boundKey = core.adoptCurrentPageKey(realKey)
  if (boundKey !== '') {
    lookedUp.slotKeys.add(boundKey)
    state.byKey.set(boundKey, lookedUp)
  }
  if (identity.instance !== null) {
    lookedUp.pageInstance = identity.instance
    state.byInstance.set(identity.instance, lookedUp)
  }
  if (realKey !== '') host.key = realKey
  if (identity.instance !== null) host.instance = identity.instance
  host.deferredIdentity = false
  notifyOwnerChange(lookedUp)
  return { entry: lookedUp, core, merged: false }
}

/** 当前 hook 是否已认领选项与事件驱动权。 */
export function isPageLifecycleHookOwner(host: PageLifecycleHost, core: PageLifecycleCore, token: object): boolean {
  const entry = getPageLifecycleEntry(host)
  return entry !== undefined && entry.core === core && entry.owner === 'hook' && entry.driver === token
}

/** 订阅 owner 切换：KitPage 在 hook 卸载切回 kit-page 时重新挂载驱动。 */
export function subscribePageLifecycleOwner(
  host: PageLifecycleHost,
  core: PageLifecycleCore,
  listener: () => void,
): () => void {
  const entry = getPageLifecycleEntry(host)
  if (entry === undefined || entry.core !== core) return () => {}
  entry.ownerListeners.add(listener)
  return () => {
    entry.ownerListeners.delete(listener)
  }
}

/**
 * 判断并顺手认领驱动权：无人认领时由当前触发页面事件的实例接管，
 * 已由别的驱动实例认领时返回 false。认领放在事件回调里，不依赖 effect 的执行时机
 * （Taro 小程序运行时没有全局 window，layout effect 的 SSR 判定不能用来区分客户端）。
 */
export function ownsPageLifecycleDriver(
  host: PageLifecycleHost,
  core: PageLifecycleCore,
  token: object,
  owner: PageLifecycleOwner = 'kit-page',
): boolean {
  const entry = getPageLifecycleEntry(host)
  if (entry === undefined || entry.core !== core || entry.owner !== owner) return false
  if (entry.driver === null) {
    // 认领事件前先结算待交接的旧 hook 选项：页面事件可能抢在 handover timer 前到达。
    if (entry.handoverTimer !== null) {
      clearHandoverTimer(entry)
      if (entry.hooks.size === 0 && entry.drivers.size > 0) entry.core.update({})
    }
    entry.driver = token
  }
  return entry.driver === token
}

/** 释放页面核心登记：清掉所有实例 / key 索引，避免残留旧核心。 */
export function releasePageLifecycleEntry(host: PageLifecycleHost, core: PageLifecycleCore): void {
  const state = slot()
  const entry = getPageLifecycleEntry(host)
  if (entry === undefined || entry.core !== core) return
  clearTimers(entry)
  if (entry.pageInstance !== null) state.byInstance.delete(entry.pageInstance)
  for (const key of entry.slotKeys) state.byKey.delete(key)
  for (const key of entry.scopeAliases) withdrawPageScope(key, entry.core.scope)
  entry.scopeAliases.clear()
  if (state.fallback === entry) state.fallback = null
}

/** 仅供 resetKitForTests 使用。 */
export function resetPageLifecycleSlotForTests(): void {
  const state = slot()
  for (const entry of state.byKey.values()) clearTimers(entry)
  if (state.fallback !== null) clearTimers(state.fallback)
  state.byInstance = new WeakMap<object, PageLifecycleEntry>()
  state.byKey = new Map<string, PageLifecycleEntry>()
  state.fallback = null
}
