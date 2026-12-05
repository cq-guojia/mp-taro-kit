import { useContext, useSyncExternalStore } from 'react'
import { uiState } from '../state.js'
import type { DialogPayload } from '../state.js'
import { KitPageKeyContext } from './page-key-context.js'
import type { OverlayEntry } from '../../runtime/overlay-stack.js'
import type { LoadingState } from '../../runtime/loading-slot.js'

/**
 * 订阅函数在模块级定义：useSyncExternalStore 用它做 effect 依赖，
 * 每次渲染新建箭头函数会让组件每帧退订再订阅一次。
 */
function subscribeOverlays(listener: () => void): () => void {
  return uiState().overlays.subscribe(listener)
}

function getOverlays(): readonly OverlayEntry<DialogPayload>[] {
  return uiState().overlays.getSnapshot()
}

function subscribeLoading(listener: () => void): () => void {
  return uiState().loading.subscribe(listener)
}

/** runtime 的 observable 直接喂给 useSyncExternalStore；订阅桥只做转发，不复制状态。 */
export function useOverlayEntries(): readonly OverlayEntry<DialogPayload>[] {
  return useSyncExternalStore(subscribeOverlays, getOverlays, getOverlays)
}

/**
 * `KitPage` 子树内不传 pageKey 就自动按本页读（页面身份来自上下文）；
 * 显式传 pageKey 只读那一页；在 KitPage 外（拿不到页身份）退回全局快照。
 */
export function useLoadingState(pageKey?: string | null): LoadingState {
  const contextKey = useContext(KitPageKeyContext)
  const scope = pageKey === undefined ? contextKey : pageKey
  return useSyncExternalStore(
    subscribeLoading,
    () => snapshotOf(scope),
    () => snapshotOf(scope),
  )
}

function snapshotOf(scope: string | null | undefined): LoadingState {
  const slot = uiState().loading
  return scope === null || scope === undefined ? slot.getSnapshot() : slot.getScopeSnapshot(scope)
}
