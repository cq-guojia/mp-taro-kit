/**
 * 页面相位表：内部接缝，不对外导出。
 *
 * KitPageBase 构造期以「当前页身份」为 key 登记自己的三个相位 promise；
 * 继承 KitComponentBase 的子组件在挂载时按同一个 key 取表。
 * 身份来自 utils/page-route 的注入口（createKitApp 已注入 Taro 页面栈读取器），
 * 本模块不 import Taro，Node 单测可直接引。按页分表，多页共存 / 返回上一页都不串相位。
 */
import { createSingleton } from '../utils/singleton.js'
import { currentPageKey } from '../utils/page-route.js'

export interface PageGates {
  willMount: Promise<void>
  didMount: Promise<void>
  didShow: Promise<void>
  /** 启动门失败时页面钩子不跑；子组件同样跳过。 */
  stopped: () => boolean
}

const resolved = Promise.resolve()

/** 没拿到页面身份（未走 createKitApp / H5 非页面子树）时的默认门：全部已兑现。 */
export const OPEN_PAGE_GATES: PageGates = {
  willMount: resolved,
  didMount: resolved,
  didShow: resolved,
  stopped: () => false,
}

interface PageGatesSlot {
  byPage: Map<string, PageGates>
  /** 空身份共用的门，resetKitForTests 复位。 */
  fallback: PageGates
}

function slot(): PageGatesSlot {
  return createSingleton<PageGatesSlot>('page-gates', () => ({
    byPage: new Map<string, PageGates>(),
    fallback: OPEN_PAGE_GATES,
  }))
}

/**
 * KitPageBase 构造期调用；key 是注入口给出的当前页身份。
 * 返回登记用的 key：页面卸载时栈退到上一页，当下身份已不是本页，
 * 必须用构造期记下的 key 回收，不能用卸载时再读的 currentPageKey()。
 */
export function setPageGates(gates: PageGates): string {
  const key = currentPageKey()
  if (key === '') slot().fallback = gates
  else slot().byPage.set(key, gates)
  return key
}

/**
 * KitComponentBase 挂载期调用；与登记侧用同一个当前页身份。
 */
export function getPageGates(): PageGates {
  const key = currentPageKey()
  return key === '' ? slot().fallback : slot().byPage.get(key) ?? OPEN_PAGE_GATES
}

/**
 * KitPageBase 卸载期调用：回收构造期登记的那张表。
 * 必须同时校验门对象身份——同 key 可能被后构造的实例覆盖（严格模式双构造 / 同 route 重建），
 * 旧实例卸载时只能删自己那张，不能把新实例的表连带删掉。
 */
export function deletePageGates(key: string, gates: PageGates): void {
  const state = slot()
  if (key === '') {
    if (state.fallback === gates) state.fallback = OPEN_PAGE_GATES
    return
  }
  if (state.byPage.get(key) === gates) state.byPage.delete(key)
}

/**
 * 停止路径用：确认登记的仍是自己这张表。
 * 同 key 可能被后构造的实例覆盖（严格模式双构造 / 同 route 重建），
 * 旧实例停止时不能清新实例的 loading，也不能替它触发全局回调。
 */
export function ownsPageGates(key: string, gates: PageGates): boolean {
  const state = slot()
  if (key === '') return state.fallback === gates
  return state.byPage.get(key) === gates
}

/** 仅供 resetKitForTests 使用。 */
export function resetPageGatesForTests(): void {
  const state = slot()
  state.byPage = new Map<string, PageGates>()
  state.fallback = OPEN_PAGE_GATES
}
