import { createSingleton } from '../utils/singleton.js'
import { createOverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import { createOverlayStack } from '../overlay/overlay-stack.js'
import type { OverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import type { ImagePopupOptions } from './commands.js'

/** 命令式载荷：选项原样带进 ImagePopup，resolve 由宿主在逻辑关闭时结算。 */
export interface ImagePopupPayload {
  readonly options: ImagePopupOptions
  readonly resolve: () => void
}

export interface ImagePopupState {
  readonly lifecycle: OverlayLifecycle<ImagePopupPayload>
}

/**
 * 图片弹窗有自己的栈：不与 dialog 共用 `OverlayStack<DialogPayload>`，
 * 两类命令各自结算、互不污染载荷类型；宿主认领仍走同一套 overlay 生命周期。
 */
export function imagePopupState(): ImagePopupState {
  return createSingleton<ImagePopupState>('image-popup', () => ({
    lifecycle: createOverlayLifecycle(createOverlayStack<ImagePopupPayload>()),
  }))
}

/**
 * 仅供单测清空全局状态；产品代码不要调用。
 * @internal d.ts 里不出现，避免被当成业务 API。
 */
export function resetImagePopupForTests(): void {
  imagePopupState().lifecycle.clear((payload) => payload.resolve())
}
