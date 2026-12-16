/**
 * 页面相位表：内部接缝，不对外导出。
 *
 * KitPageBase 构造期以「当前页身份」为 key 登记自己的三个相位 promise；
 * 继承 KitComponentBase 的子组件在挂载时按同一个 key 取表。
 * 身份来自 utils/page-route 的注入口（createKitApp 已注入 Taro 页面栈读取器），
 * 本模块不 import Taro，Node 单测可直接引。按页分表，多页共存 / 返回上一页都不串相位。
 *
 * 每个槽位带登记者的 token：同 key 可能被后构造的实例覆盖（严格模式双构造 / 同 route 重建），
 * 覆盖本身是允许的（后登记的那张表就是当前活实例的表），但回收、所有权判定与清理都只认自己的 token。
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

interface PageGatesEntry {
  readonly token: object
  readonly gates: PageGates
}

interface PageGatesSlot {
  byPage: Map<string, PageGatesEntry>
  /** 空身份共用的门，resetKitForTests 复位。 */
  fallback: PageGatesEntry | null
}

function slot(): PageGatesSlot {
  return createSingleton<PageGatesSlot>('page-gates', () => ({
    byPage: new Map<string, PageGatesEntry>(),
    fallback: null,
  }))
}

/**
 * KitPageBase 构造期与 componentWillMount 各调一次；后写者即当前活实例。
 * 前提是「页面构造时栈顶已是本页」——小程序侧 Taro 先入栈再构造，成立；
 * 若某个平台先构造后入栈，cWM 会按当时的真实身份再登记一次并把旧槽位按 token 回收。
 * token 是调用方自己的身份对象：覆盖可以，但回收与所有权判定只认自己的 token，
 * 旧实例卸载 / 停止时删不掉新实例的表。
 * 返回登记用的 key：页面卸载时栈退到上一页，当下身份已不是本页，
 * 必须用构造期记下的 key 回收，不能用卸载时再读的 currentPageKey()。
 */
export function setPageGates(gates: PageGates, token: object): string {
  const key = currentPageKey()
  const state = slot()
  const entry: PageGatesEntry = { token, gates }
  if (key === '') state.fallback = entry
  else state.byPage.set(key, entry)
  return key
}

/**
 * KitComponentBase 挂载期调用；与登记侧用同一个当前页身份。
 */
export function getPageGates(): PageGates {
  const key = currentPageKey()
  const state = slot()
  const entry = key === '' ? state.fallback : state.byPage.get(key)
  return entry?.gates ?? OPEN_PAGE_GATES
}

/**
 * KitPageBase 卸载期调用：只回收自己登记的那张表。
 * 同 key 可能被后构造的实例覆盖，旧实例卸载时不能把新实例的表连带删掉。
 */
export function deletePageGates(key: string, token: object): void {
  const state = slot()
  if (key === '') {
    if (state.fallback !== null && state.fallback.token === token) state.fallback = null
    return
  }
  if (state.byPage.get(key)?.token === token) state.byPage.delete(key)
}

/**
 * 停止 / 卸载路径用：确认登记的仍是自己这张表。
 * 同 key 可能被后构造的实例覆盖，旧实例不能清新实例的 loading，也不能替它触发全局回调。
 */
export function ownsPageGates(key: string, token: object): boolean {
  const state = slot()
  if (key === '') return state.fallback !== null && state.fallback.token === token
  return state.byPage.get(key)?.token === token
}

/** 仅供 resetKitForTests 使用。 */
export function resetPageGatesForTests(): void {
  const state = slot()
  state.byPage = new Map<string, PageGatesEntry>()
  state.fallback = null
}
