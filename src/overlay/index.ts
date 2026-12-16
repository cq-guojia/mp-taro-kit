import './style/index.css'

export { Overlay, type OverlayProps, type OverlayTone, type OverlayOpacity } from './Overlay.js'
export { useOverlayEntries } from './use-overlay-entries.js'
export { createOverlayLifecycle, type OverlayLifecycle, type OverlayScope } from './overlay-lifecycle.js'
// createOverlayStack 必须连同公开：createOverlayLifecycle 要一个栈实例，没有工厂时宿主只能手写一份
export { createOverlayStack } from './overlay-stack.js'
export type { OverlayEntry, OverlayPhase, OverlayStack } from './overlay-stack.js'
