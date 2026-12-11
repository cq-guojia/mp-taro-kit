import { createSingleton } from '../utils/singleton.js'
import { createOverlayStack } from './overlay-stack.js'
import type { OverlayStack } from './overlay-stack.js'
import type { DialogPayload } from '../dialog/state.js'

/** 浮层条目栈实例：只装命令弹窗；跨副本单例，主包与分包看到同一份。 */
export interface OverlayState {
  readonly overlays: OverlayStack<DialogPayload>
}

export function overlayState(): OverlayState {
  return createSingleton<OverlayState>('overlay', () => ({
    overlays: createOverlayStack<DialogPayload>(),
  }))
}
