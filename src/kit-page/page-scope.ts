/**
 * 页面作用域：页面 hook 发布、子组件与同页工具读取。内部接缝，不对外导出。
 *
 * 一个页面实例对应一个 PageScope：
 * - `load` / `ready` 是一次性相位，供子组件等待；
 * - `show` 是每次页面显示都会派发的事件，`firstShow` 额外保留首次兑现的 Promise；
 * - `readRoute` 返回本页认领身份时同步固定的路由快照，不在异步之后反查全局栈顶。
 *
 * 身份来自 utils/page-route 的注入口（createKitApp 已注入 Taro 页面栈读取器），
 * 本模块不 import Taro，Node 单测可直接引。
 *
 * 不设 token：函数页面的实例寿命就是 hook 的寿命，重复登记只可能来自
 * 「同一次渲染被 React 丢弃」（严格模式双调用）——每次渲染都覆盖登记，后写者即当前活实例。
 * 撤销时按对象身份判定，删不掉别人的作用域。
 */
import { createSingleton } from '../utils/singleton.js'
import { currentPageKey } from '../utils/page-route.js'

export type PagePhaseName = 'load' | 'ready'

export type PageParams = Readonly<Record<string, unknown>>

export const EMPTY_PAGE_PARAMS: PageParams = Object.freeze({})

export interface PageScope {
  readonly load: Promise<void>
  readonly ready: Promise<void>
  /** 首次 show 相位兑现；停止 / 卸载 / 启动失败也会兑现，避免等待者悬挂。 */
  readonly firstShow: Promise<void>
  /** 认领后固定的本页路由快照；未认领时为空串。 */
  readRoute(): string
  /** `onLoad` 时固定的完整路由参数快照；未认领时为空对象。 */
  readParams(): PageParams
  /** 是否已完成过至少一次 show。 */
  hasShown(): boolean
  /** 页面当前是否可见（hide 到达即置隐藏，show 派发时置可见）。 */
  isVisible(): boolean
  /** 是否有已触发、尚未完成派发的 show 事件。 */
  isShowPending(): boolean
  /** 订阅每次 show 相位完成事件；返回取消订阅函数。 */
  subscribeShow(listener: () => void): () => void
  /** 订阅页面可见性变化（hide / show 裁决后派发当前是否可见）；返回取消订阅函数。 */
  subscribeVisibility(listener: (visible: boolean) => void): () => void
  /** 订阅页面停止（启动失败 / 主动停止 / 卸载中 / 已卸载）；已停止时立即回调一次。 */
  subscribeStop(listener: () => void): () => void
  /** 订阅页面参数快照变化；返回取消订阅函数。 */
  subscribeParams(listener: () => void): () => void
  /** 页面已停止（启动失败 / 主动停止 / 卸载中 / 已卸载）：后续相位不再跑，子组件同样跳过。 */
  stopped(): boolean
}

const resolved = Promise.resolve()
const noop = (): void => {}

/** 没拿到页面身份（未走 createKitApp / H5 非页面子树）时的默认作用域：load / ready 已兑现，按已显示处理。 */
export const OPEN_PAGE_SCOPE: PageScope = {
  load: resolved,
  ready: resolved,
  firstShow: resolved,
  readRoute: () => '',
  readParams: () => EMPTY_PAGE_PARAMS,
  hasShown: () => true,
  isVisible: () => true,
  isShowPending: () => false,
  subscribeShow: () => noop,
  subscribeVisibility: () => noop,
  subscribeStop: () => noop,
  subscribeParams: () => noop,
  stopped: () => false,
}

interface PageScopeSlot {
  byPage: Map<string, PageScope>
  /** 空身份共用的作用域，resetPageScopesForTests 复位。 */
  fallback: PageScope | null
}

function slot(): PageScopeSlot {
  return createSingleton<PageScopeSlot>('page-scopes', () => ({
    byPage: new Map<string, PageScope>(),
    fallback: null,
  }))
}

/** 页面每次渲染都调一次：覆盖登记，返回登记用的 key（卸载时按它撤销）。 */
export function publishPageScope(scope: PageScope, key: string = currentPageKey()): string {
  const state = slot()
  if (key === '') state.fallback = scope
  else state.byPage.set(key, scope)
  return key
}

/** 只撤销自己登记的那张作用域：同 key 被后渲染的实例覆盖时不误删。 */
export function withdrawPageScope(key: string, scope: PageScope): void {
  const state = slot()
  if (key === '') {
    if (state.fallback === scope) state.fallback = null
    return
  }
  if (state.byPage.get(key) === scope) state.byPage.delete(key)
}

/** 取页面作用域；不传 key 时按当前页身份取。 */
export function getPageScope(key?: string): PageScope {
  const target = key === undefined ? currentPageKey() : key
  const state = slot()
  return (target === '' ? state.fallback : state.byPage.get(target)) ?? OPEN_PAGE_SCOPE
}

/** 只有具体非空字符串才算身份；null（KitPage 内无身份）/ undefined（无 KitPage）/ 空串都按栈顶兜底。 */
export function scopeKeyOf(contextKey: string | null | undefined): string | undefined {
  return typeof contextKey === 'string' && contextKey !== '' ? contextKey : undefined
}

/** 该页是否已停止（启动失败 / 主动停止 / 卸载）。没有登记作用域的页按未停止处理。 */
export function isPageStopped(key: string): boolean {
  return getPageScope(key).stopped()
}

/** 仅供 resetKitForTests 使用。 */
export function resetPageScopesForTests(): void {
  const state = slot()
  state.byPage = new Map<string, PageScope>()
  state.fallback = null
}

const LOG_LABEL: Record<PagePhaseName, string> = {
  load: 'onLoad',
  ready: 'onReady',
}

/**
 * 等本页一次性相位兑现后跑回调；页面已停止 / 回调期间已失效（组件卸载）则跳过。
 * 用于一次性相位（load / ready）；可重复 show 走 `PageScope.subscribeShow`。
 * 传 key 时绑该页作用域（子组件在隐藏页内动态挂载时用）；不传按当前栈顶。
 * 宿主回调抛错只记日志，不影响同页其他组件。
 */
export async function waitPagePhase(
  phase: PagePhaseName,
  isAlive: () => boolean,
  callback: () => void | Promise<void>,
  key?: string,
): Promise<void> {
  const scope = getPageScope(key)
  if (scope.stopped()) return
  await (phase === 'load' ? scope.load : scope.ready)
  if (!isAlive() || scope.stopped()) return
  try {
    await callback()
  } catch (error) {
    console.error(`[mp-taro-kit/kit-page] ${LOG_LABEL[phase]}`, error)
  }
}
