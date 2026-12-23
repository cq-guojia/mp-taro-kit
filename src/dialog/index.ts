import './style/index.css'

export { Dialog, type DialogProps } from './Dialog.js'
export { DialogHost, type DialogHostProps } from './DialogHost.js'
import { alert, confirm } from './commands.js'
export default { alert, confirm }
export type { DialogOptions, DialogType } from './commands.js'
export type { DialogAction, DialogContent, DialogLayout, DialogPayload } from './state.js'
