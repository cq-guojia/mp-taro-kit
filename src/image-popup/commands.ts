import type { ImagePopupProps } from './ImagePopup.js'
import { imagePopupState } from './state.js'
import { commandScopeOf, ensureMounted } from '../utils/host-mounts.js'
import { currentPageKey } from '../utils/page-route.js'

/** 命令式图片弹窗选项：与声明式组件同一形状，只去掉由宿主接管的 open。 */
export type ImagePopupOptions = Omit<ImagePopupProps, 'open'>

/**
 * 打开图片弹窗。Promise 在逻辑关闭时 resolve（与 alert 同口径）；
 * 退场动画完成由 options.onExited 单独回调，不推迟 Promise。
 */
export function showImagePopup(options: ImagePopupOptions): Promise<void> {
  const scope = commandScopeOf('image-popup', currentPageKey())
  ensureMounted('image-popup', 'ImagePopupHost', scope)
  return new Promise<void>((resolve) => {
    imagePopupState().lifecycle.open({ options, resolve }, scope)
  })
}

/** 关闭最新一条仍打开的图片弹窗；幂等，返回是否真的关掉。没有打开的弹窗时返回 false。 */
export function hideImagePopup(): boolean {
  const lifecycle = imagePopupState().lifecycle
  const opened = lifecycle.getSnapshot().filter((entry) => entry.phase === 'open')
  const top = opened[opened.length - 1]
  if (top === undefined) return false
  return lifecycle.close(top.id, (payload) => payload.resolve())
}
