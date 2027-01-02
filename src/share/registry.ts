/**
 * 按页分享注册表 + 点击求值入口。内部实现，不单独作为公开子路径；
 * 公开求值入口（`dispatchShare` / `hasPageShare` / `createShareHandler`）经 `./share` 出口导出。
 *
 * 页面/组件注册的是“点击时读”的闭包，因此注册之后才更新的 state 也能被读到，
 * 用户操作后改 state 再分享也能拿到最新内容。
 * 回收按登记时的 key + token 双重身份校验：同 key 重建 / 严格模式双构造时只删自己那份。
 */
import { createSingleton } from '../utils/singleton.js'
import { currentPageKey } from '../utils/page-route.js'
import { shareContextFromPayload } from './context.js'
import { currentSharePagePath } from './platform.js'
import { resolveShareContent } from './resolve.js'
import type { KitShareOptions, KitShareResult, KitShareSource } from './types.js'

export type ShareScope = 'page' | 'component'

export interface ShareRegistration {
  readonly key: string
  readonly token: object
  readonly scope: ShareScope
}

interface PageShareEntry {
  token: object
  read: () => KitShareSource | undefined
}

interface ComponentShareEntry {
  token: object
  read: () => KitShareSource | undefined
}

interface ShareSlot {
  pages: Map<string, PageShareEntry>
  components: Map<string, ComponentShareEntry[]>
  globalShare: KitShareOptions | undefined
  memo: WeakMap<object, { pageKey: string; path: string; result: KitShareResult | undefined }>
  pageListeners: Set<() => void>
}

function slot(): ShareSlot {
  return createSingleton<ShareSlot>('share', () => ({
    pages: new Map<string, PageShareEntry>(),
    components: new Map<string, ComponentShareEntry[]>(),
    globalShare: undefined,
    memo: new WeakMap<object, { pageKey: string; path: string; result: KitShareResult | undefined }>(),
    pageListeners: new Set<() => void>(),
  }))
}

/** 页面级登记变了：通知订阅者（`<KitPage>` 靠它决定挂不挂页面分享桥接）。 */
function notifyPageShare(): void {
  for (const listener of slot().pageListeners) {
    try {
      listener()
    } catch (error) {
      console.error('[mp-taro-kit/share] 页面分享订阅回调失败', error)
    }
  }
}

function readSafely(read: (() => KitShareSource | undefined) | undefined): KitShareSource | undefined {
  if (read === undefined) return undefined
  try {
    return read()
  } catch (error) {
    console.error('[mp-taro-kit/share] 读取分享配置失败', error)
    return undefined
  }
}

export function registerPageShare(
  key: string,
  read: () => KitShareSource | undefined,
): ShareRegistration {
  const token: object = {}
  const state = slot()
  state.pages.set(key, { token, read })
  notifyPageShare()
  return { key, token, scope: 'page' }
}

export function registerComponentShare(
  key: string,
  read: () => KitShareSource | undefined,
): ShareRegistration {
  const token: object = {}
  const state = slot()
  const list = state.components.get(key)
  if (list === undefined) state.components.set(key, [{ token, read }])
  else list.push({ token, read })
  return { key, token, scope: 'component' }
}

export function releaseShare(registration: ShareRegistration): void {
  const state = slot()
  if (registration.scope === 'page') {
    const entry = state.pages.get(registration.key)
    if (entry?.token === registration.token) {
      state.pages.delete(registration.key)
      notifyPageShare()
    }
    return
  }
  const list = state.components.get(registration.key)
  if (list === undefined) return
  const next = list.filter((entry) => entry.token !== registration.token)
  if (next.length === 0) state.components.delete(registration.key)
  else state.components.set(registration.key, next)
}

/** 生命周期停止/卸载时按页面身份一次性注销该页及其子组件的分享登记。 */
export function releasePageShares(key: string): void {
  const state = slot()
  const hadPage = state.pages.delete(key)
  const hadComponents = state.components.delete(key)
  if (hadPage || hadComponents) notifyPageShare()
}

/** app 级分享配置：`defaults` 只是默认值，`transform` 是结果后置钩子；都不打开任何分享。 */
export function setGlobalShare(config: KitShareOptions | undefined): void {
  const state = slot()
  state.globalShare = config
  // 配置更换后旧事件的缓存结果可能还带旧 transform，直接丢弃。
  state.memo = new WeakMap<object, { pageKey: string; path: string; result: KitShareResult | undefined }>()
}

/** 该页是否登记了页面级分享。 */
export function hasPageShare(pageKey: string): boolean {
  return slot().pages.has(pageKey)
}

/** 订阅页面级分享登记变化；返回取消订阅函数。 */
export function subscribePageShare(listener: () => void): () => void {
  const state = slot()
  state.pageListeners.add(listener)
  return () => {
    state.pageListeners.delete(listener)
  }
}

/**
 * 点击分享时求值。同一个分享事件对象可能被多处回调读到（平台侧会执行全部注册回调、
 * 只取第一条结果），用对象身份缓存一次求值。
 * 缓存必须比较当前页路径：宿主若复用同一个事件对象（常量 MENU_EVENT / 转发同一 event），
 * 跨页复用会把上一页的标题与 path 串过去。
 */
export function dispatchShare(pageKey: string, payload: unknown): KitShareResult | undefined {
  const state = slot()
  const memoKey = typeof payload === 'object' && payload !== null ? payload : null
  const path = currentSharePagePath()
  if (memoKey !== null) {
    const cached = state.memo.get(memoKey)
    if (cached !== undefined && cached.path === path && cached.pageKey === pageKey) return cached.result
  }

  const pageEntry = state.pages.get(pageKey)
  const componentSources: KitShareSource[] = []
  for (const entry of state.components.get(pageKey) ?? []) {
    const source = readSafely(entry.read)
    if (source !== undefined) componentSources.push(source)
  }
  const result = resolveShareContent({
    context: shareContextFromPayload(payload),
    globalDefaults: state.globalShare?.defaults,
    globalTransform: state.globalShare?.transform,
    pageSource: readSafely(pageEntry?.read),
    componentSources,
    currentPagePath: path,
  })

  if (memoKey !== null) state.memo.set(memoKey, { pageKey, path, result })
  return result
}

/**
 * 自定义分享接入：把注册表求值包成平台分享回调的形状。
 * 传 `pageKey` 固定到指定页；不传按当前页身份取（每次调用时读取）。
 * 支持页面级分享与仅组件级按钮 trigger 分享；均未登记时返回 undefined。
 */
export function createShareHandler(
  pageKey?: string,
): (payload: unknown) => KitShareResult | undefined {
  return (payload) => {
    const key = pageKey !== undefined && pageKey !== '' ? pageKey : currentPageKey()
    if (key === '') return undefined
    const state = slot()
    const hasComponentShare = (state.components.get(key)?.length ?? 0) > 0
    if (!hasPageShare(key) && !hasComponentShare) return undefined
    return dispatchShare(key, payload)
  }
}

export function resetShareForTests(): void {
  const state = slot()
  state.pages.clear()
  state.components.clear()
  state.globalShare = undefined
  state.memo = new WeakMap<object, { pageKey: string; path: string; result: KitShareResult | undefined }>()
  state.pageListeners.clear()
}
