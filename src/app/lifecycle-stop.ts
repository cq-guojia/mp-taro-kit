/**
 * kit-page 的停止回调：app 装配期写入，页面基类在停止时读取。
 * 跨副本单例；每次 createKitApp 重设，不进配置指纹（与 behaviors 注册表同一口径）。
 */
import { createSingleton, deleteSingleton } from '../utils/singleton.js'

/**
 * 页面调用 `stopLifecycle` 后、页面自己的 `onLifecycleStop` 没返回 `false` 时执行。
 * payload 原样透传；page 提供构造期快照的本页路由，拿不到身份时是空串。
 */
export type LifecycleStopHandler = (
  payload: unknown,
  page: { readonly route: string },
) => unknown

interface LifecycleStopSlot {
  handler: LifecycleStopHandler | null
}

function slot(): LifecycleStopSlot {
  return createSingleton<LifecycleStopSlot>('lifecycle-stop', () => ({ handler: null }))
}

/** createKitApp 每次调用重设；不传即清空。 */
export function setLifecycleStopHandler(handler: LifecycleStopHandler | null | undefined): void {
  slot().handler = handler ?? null
}

export function getLifecycleStopHandler(): LifecycleStopHandler | null {
  return slot().handler
}

/** 仅供 resetKitForTests 使用，产品代码不要调用。 */
export function resetLifecycleStopForTests(): void {
  deleteSingleton('lifecycle-stop')
}
