import { useSyncExternalStore } from 'react'
import { uiState } from '../state.js'
import type { DialogPayload } from '../state.js'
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
 * 不传 pageKey 拿到全局快照（旧行为）；传了就只认这一页的句柄。
 * 宿主一律传自己页的 id，否则 A 页发起的等待会画到 B 页上。
 */
export function useLoadingState(pageKey?: string | null): LoadingState {
  return useSyncExternalStore(
    subscribeLoading,
    () => snapshotOf(pageKey),
    () => snapshotOf(pageKey),
  )
}

function snapshotOf(pageKey: string | null | undefined): LoadingState {
  const slot = uiState().loading
  return pageKey === undefined ? slot.getSnapshot() : slot.getScopeSnapshot(pageKey ?? '')
}
