/**
 * 页面相位表：页面 hook 发布、子组件读取。内部接缝，不对外导出。
 *
 * `usePageLifecycle` 在页面渲染期把三相位 promise 按「当前页身份」登记；
 * 子组件调 `useAfterPagePhase` 按同一身份取表，等对应相位兑现再跑自己的回调。
 * 身份来自 utils/page-route 的注入口（createKitApp 已注入 Taro 页面栈读取器），
 * 本模块不 import Taro，Node 单测可直接引。
 *
 * 不设 token：函数页面的实例寿命就是 hook 的寿命，重复登记只可能来自
 * 「同一次渲染被 React 丢弃」（严格模式双调用）——每次渲染都覆盖登记，后写者即当前活实例。
 * 撤销时按对象身份判定，删不掉别人的表。
 */
import { createSingleton } from '../utils/singleton.js'
import { currentPageKey } from '../utils/page-route.js'

export type PagePhaseName = 'load' | 'ready' | 'show'

export interface PagePhases {
  readonly load: Promise<void>
  readonly ready: Promise<void>
  readonly show: Promise<void>
  /** 页面已停止（启动失败 / 主动停止 / 卸载）：后续相位不再跑，子组件同样跳过。 */
  stopped(): boolean
}

const resolved = Promise.resolve()

/** 没拿到页面身份（未走 createKitApp / H5 非页面子树）时的默认表：三相都已兑现。 */
export const OPEN_PAGE_PHASES: PagePhases = {
  load: resolved,
  ready: resolved,
  show: resolved,
  stopped: () => false,
}

interface PagePhaseSlot {
  byPage: Map<string, PagePhases>
  /** 空身份共用的表，resetKitForTests 复位。 */
  fallback: PagePhases | null
}

function slot(): PagePhaseSlot {
  return createSingleton<PagePhaseSlot>('page-phases', () => ({
    byPage: new Map<string, PagePhases>(),
    fallback: null,
  }))
}

/** 页面每次渲染都调一次：覆盖登记，返回登记用的 key（卸载时按它撤销）。 */
export function publishPagePhases(phases: PagePhases, key: string = currentPageKey()): string {
  const state = slot()
  if (key === '') state.fallback = phases
  else state.byPage.set(key, phases)
  return key
}

/** 只撤销自己登记的那张表：同 key 被后渲染的实例覆盖时不误删。 */
export function withdrawPagePhases(key: string, phases: PagePhases): void {
  const state = slot()
  if (key === '') {
    if (state.fallback === phases) state.fallback = null
    return
  }
  if (state.byPage.get(key) === phases) state.byPage.delete(key)
}

/** 子组件挂载期调用；与登记侧用同一个当前页身份。 */
export function getPagePhases(): PagePhases {
  const key = currentPageKey()
  const state = slot()
  return (key === '' ? state.fallback : state.byPage.get(key)) ?? OPEN_PAGE_PHASES
}

/** 该页是否已停止（启动失败 / 主动停止 / 卸载）。没有登记表的页按未停止处理。 */
export function isPageStopped(key: string): boolean {
  const state = slot()
  const phases = key === '' ? state.fallback : state.byPage.get(key)
  return phases?.stopped() ?? false
}

/** 仅供 resetKitForTests 使用。 */
export function resetPagePhasesForTests(): void {
  const state = slot()
  state.byPage = new Map<string, PagePhases>()
  state.fallback = null
}

const LOG_LABEL: Record<PagePhaseName, string> = {
  load: 'onLoad',
  ready: 'onReady',
  show: 'onShow',
}

/**
 * 等本页对应相位兑现后跑回调；页面已停止 / 回调期间已失效（组件卸载）则跳过。
 * 宿主回调抛错只记日志，不影响同页其他组件。
 */
export async function whenPagePhase(
  phase: PagePhaseName,
  isAlive: () => boolean,
  callback: () => void | Promise<void>,
): Promise<void> {
  const phases = getPagePhases()
  if (phases.stopped()) return
  await phases[phase]
  if (!isAlive() || phases.stopped()) return
  try {
    await callback()
  } catch (error) {
    console.error(`[mp-taro-kit/kit-page] ${LOG_LABEL[phase]}`, error)
  }
}
