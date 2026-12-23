import './style/index.css'

export {
  ImagePopup,
  type ImagePopupProps,
  type ImagePopupSlide,
  type ImagePopupAction,
  type ImagePopupActionsAlign,
} from './ImagePopup.js'
export { ImagePopupHost, type ImagePopupHostProps } from './ImagePopupHost.js'
import { showImagePopup, hideImagePopup } from './commands.js'
export default { showImagePopup, hideImagePopup }
export type { ImagePopupOptions } from './commands.js'
export type {
  ImageSizeInput,
  ImageWidthSpec,
  ImageHeightSpec,
  ImageFitMode,
  ImageNaturalSize,
} from '../utils/image-size.js'
