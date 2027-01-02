/**
 * 弹窗按钮组的共享动作类型：供 ImagePopup 与 ContentPopup 共用，
 * 避免通用 ContentPopup 依赖专用 ImagePopup。
 */
import type { ButtonProps } from '../button/Button.js'
import type { ImageSizeInput } from '../utils/image-size.js'

/**
 * 一组按钮中的「文字按钮」：文字 + 现成 Button 的样式轴（size / type / variant / color 等全透传）+ 点击回调。
 * 判别式：有 text 即文字按钮。
 */
export interface ImagePopupTextAction extends Omit<ButtonProps, 'children'> {
  text: string
}

/**
 * 一组按钮中的「图片按钮」：传图片链接代替文字按钮。有 src 即图片按钮。
 * 尺寸复用同一套模型（宽 / 高 / 比例 / 原宽高 / 上界），另一边按原图比例自适应，不引入第二套刻度；
 * `fit` 不适用（按钮图没有长图滚动视口）。
 */
export interface ImagePopupImageAction extends Omit<ImageSizeInput, 'fit'> {
  src: string
  alt?: string
  onClick?: () => void
}

export type ImagePopupAction = ImagePopupTextAction | ImagePopupImageAction
