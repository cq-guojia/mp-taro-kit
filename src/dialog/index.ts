import '../overlay/style/index.css'
import '../button/style/index.css'
import '../close-glyph/style/index.css'
import '../popup/style/index.css'
import '../icon/fonts/common-base/style/index.css'
import '../content-popup/style/index.css'
import './style/index.css'

export { Dialog, type DialogProps } from './Dialog.js'
export { DialogHost, type DialogHostProps } from './DialogHost.js'
import { alert, confirm } from './commands.js'
export default { alert, confirm }
export type { DialogOptions, DialogType } from './commands.js'
export type { DialogAction, DialogContent, DialogLayout, DialogPayload } from './state.js'
