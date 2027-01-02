import '../icon/fonts/common-base/style/index.css'
import '../button/style/index.css'
import '../close-glyph/style/index.css'
import './style/index.css'

export { ToastHost, type ToastHostProps } from './ToastHost.js'
import {
  showToast,
  hideToast,
  closeToast,
  clearToasts,
  setToastExpansion,
  releaseToastExpansion,
  getToastExpansion,
  subscribeToastExpansion,
  setToastConfig,
  getToastConfig,
} from './commands.js'
export default {
  showToast,
  hideToast,
  closeToast,
  clearToasts,
  setToastExpansion,
  releaseToastExpansion,
  getToastExpansion,
  subscribeToastExpansion,
  setToastConfig,
  getToastConfig,
}
export type { ToastOptions } from './commands.js'
export type {
  ToastActionDescriptor,
  ToastExpansionSnapshot,
  ToastPayload,
  ToastPosition,
  ToastTone,
} from './state.js'
