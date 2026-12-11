import { useSyncExternalStore } from 'react'
import { overlayState } from './state.js'
import type { OverlayEntry } from './overlay-stack.js'
import type { DialogPayload } from '../dialog/state.js'

function subscribe(listener: () => void): () => void {
  return overlayState().overlays.subscribe(listener)
}

function getOverlays(): readonly OverlayEntry<DialogPayload>[] {
  return overlayState().overlays.getSnapshot()
}

/** runtime 的 observable 直接喂给 useSyncExternalStore；订阅桥只做转发，不复制状态。 */
export function useOverlayEntries(): readonly OverlayEntry<DialogPayload>[] {
  return useSyncExternalStore(subscribe, getOverlays, getOverlays)
}
