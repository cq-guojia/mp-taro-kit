// Taro-aware 装配出口：唯一生成 Taro 默认 faces / 存储驱动的库入口。
// 页面外壳与命令宿主不在本出口：分别从 kit-page / toast / dialog 引。
export {
  createKitApp,
  type CreateKitAppOptions,
  type CommandHost,
  type KitPageDefaults,
  type ThemeConfig,
  type StartupHooks,
} from './create-kit-app.js'
export type { LifecycleStopHandler } from './lifecycle-stop.js'
export { createTaroFaces } from './taro-faces.js'
export { createTaroStorageDriver } from './taro-storage-driver.js'
export { setDefaultStorageDriver } from '../storage/create-storage.js'
