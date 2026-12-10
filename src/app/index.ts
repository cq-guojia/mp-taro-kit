// Taro-aware 装配出口：唯一 import @tarojs/taro 的库入口，主出口 src/index.ts 不引用。
// 样式按能力自带：KitPage 的浮动列样式在 KitPage.tsx 里引入，命令宿主的样式随本出口带入。
import '../ui/infra/style/index.css'
export { createKitApp, type CreateKitAppOptions, type CommandHost, type ThemeConfig } from './create-kit-app.js'
export { createTaroFaces } from './taro-faces.js'
export { createTaroStorageDriver } from './taro-storage-driver.js'
export { setDefaultStorageDriver } from '../storage/create-storage.js'
export { KitPage, useKitPageScroll, type KitPageProps, type KitAction } from './KitPage.js'
// 命令宿主也从这里导出，createKitApp 的 hosts 参数直接用这里的组件。
export { ToastHost, type ToastHostProps } from '../ui/infra/ToastHost.js'
export { DialogHost, type DialogHostProps } from '../ui/infra/DialogHost.js'
export { LoginDialogHost } from './LoginDialogHost.js'
export {
  setLoginDialog,
  getLoginDialogComponent,
  requireLogin,
  resolveLogin,
  subscribeLoginDialog,
  type LoginDialogProps,
  type LoginDialogComponent,
} from './login-dialog.js'
