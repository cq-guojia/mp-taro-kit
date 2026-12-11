import { useSyncExternalStore } from 'react'
import { usePageKey } from '../hooks/use-page-context.js'
import { sharedLoadingSlot } from './state.js'
import type { LoadingState, LoadingSlot } from './state.js'

function subscribe(listener: () => void): () => void {
  return sharedLoadingSlot().subscribe(listener)
}

function snapshotOf(scope: string | null | undefined, slot: LoadingSlot): LoadingState {
  return scope === null || scope === undefined ? slot.getSnapshot() : slot.getScopeSnapshot(scope)
}

/**
 * `KitPage` 子树内不传 pageKey 就自动按本页读（页面身份来自上下文）；
 * 显式传 pageKey 只读那一页；在 KitPage 外（拿不到页身份）退回全局快照。
 */
export function useLoadingState(pageKey?: string | null): LoadingState {
  const contextKey = usePageKey()
  const scope = pageKey === undefined ? contextKey : pageKey
  return useSyncExternalStore(
    subscribe,
    () => snapshotOf(scope, sharedLoadingSlot()),
    () => snapshotOf(scope, sharedLoadingSlot()),
  )
}
