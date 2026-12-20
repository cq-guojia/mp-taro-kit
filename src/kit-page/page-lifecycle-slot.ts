/**
 * 页面生命周期核心共享槽：内部模块，不单独作为公开子路径。
 *
 * `<KitPage>` 与 `usePageLifecycle` 必须共用同一个核心，避免同页跑两套相位、重复触发 onShow。
 * 身份优先按页面实例对象（WeakMap）认领，页面实例拿不到时退回页面 key（createKitApp 注入的
 * 栈顶读取器），再退回单页 fallback（H5 等无身份场景）。
 *
 * owner 决定由谁驱动 Taro 页面 hooks：页面调了 `usePageLifecycle` 就由 hook 驱动，否则由
 * `<KitPage>` 内部驱动组件驱动；两边都调用时 hook 优先，KitPage 驱动回调自行失效。
 */
import { createSingleton } from '../utils/singleton.js'
import type { PageLifecycleCore } from './lifecycle-core.js'

export interface PageLifecycleHost {
  readonly instance: object | null
  readonly key: string
}

export type PageLifecycleOwner = 'hook' | 'kit-page'

export interface PageLifecycleEntry {
  readonly core: PageLifecycleCore
  owner: PageLifecycleOwner
  /** KitPage 驱动组件的实例 token：同一页多个 KitPage 只有一个能认领成功，避免重复 show/hide。 */
  driver: object | null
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
  if (host.instance !== null) return state.byInstance.get(host.instance)
  if (host.key !== '') return state.byKey.get(host.key)
  return state.fallback ?? undefined
}

export function setPageLifecycleEntry(host: PageLifecycleHost, entry: PageLifecycleEntry): void {
  const state = slot()
  if (host.instance !== null) {
    state.byInstance.set(host.instance, entry)
    return
  }
  if (host.key !== '') {
    state.byKey.set(host.key, entry)
    return
  }
  state.fallback = entry
}

/**
 * KitPage 驱动组件判断并顺手认领驱动权：无人认领时由当前触发页面事件的实例接管，
 * 已由别的驱动实例认领时返回 false。认领放在事件回调里，不依赖 effect 的执行时机
 * （Taro 小程序运行时没有全局 window，layout effect 的 SSR 判定不能用来区分客户端）。
 */
export function ownsPageLifecycleDriver(host: PageLifecycleHost, core: PageLifecycleCore, token: object): boolean {
  const entry = getPageLifecycleEntry(host)
  if (entry === undefined || entry.core !== core || entry.owner !== 'kit-page') return false
  if (entry.driver === null) entry.driver = token
  return entry.driver === token
}

/** 释放驱动权：只有当前认领者能释放，避免误清另一实例的认领。 */
export function releasePageLifecycleDriver(host: PageLifecycleHost, core: PageLifecycleCore, token: object): void {
  const entry = getPageLifecycleEntry(host)
  if (entry !== undefined && entry.core === core && entry.driver === token) entry.driver = null
}

export function releasePageLifecycleEntry(host: PageLifecycleHost, core: PageLifecycleCore): void {
  const state = slot()
  if (host.instance !== null) {
    if (state.byInstance.get(host.instance)?.core === core) state.byInstance.delete(host.instance)
    return
  }
  if (host.key !== '') {
    if (state.byKey.get(host.key)?.core === core) state.byKey.delete(host.key)
    return
  }
  if (state.fallback?.core === core) state.fallback = null
}

/** 仅供 resetKitForTests 使用。 */
export function resetPageLifecycleSlotForTests(): void {
  const state = slot()
  state.byInstance = new WeakMap<object, PageLifecycleEntry>()
  state.byKey = new Map<string, PageLifecycleEntry>()
  state.fallback = null
}
