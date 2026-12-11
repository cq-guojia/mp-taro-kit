import { createContext, useContext, type Context } from 'react'
import { createSingleton } from '../utils/singleton.js'
import { decideGate, UNLOCKED_GATE, type PopupLockState, type GateDecision } from '../utils/gate-decide.js'

/**
 * 闸门广播：Popup 把合并后的状态放进 Context，子树控件只读判定。
 * Context 必须跨副本共享：主包 Popup 与分包控件若各持一个 Context，
 * useContext 只能读到默认未锁状态，忙碌期的锁点击会失效。
 */
export const LayerLockContext: Context<PopupLockState> = createSingleton(
  'popup-lock-context',
  () => createContext<PopupLockState>(UNLOCKED_GATE),
)

export function useLayerLock(): PopupLockState {
  return useContext(LayerLockContext)
}

/** 控件接入闸门的统一入口：读一次 Context，给出完整裁决。key 缺省 = 本层，不申请例外。 */
export function useGate(key?: string): GateDecision {
  return decideGate(useLayerLock(), key)
}
