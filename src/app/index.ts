// Taro-aware 装配出口：唯一生成 Taro 默认 faces / 存储驱动的库入口。
// 页面外壳与命令宿主不在本出口：分别从 kit-page / toast / dialog 引。
import { createKitApp } from './create-kit-app.js'
export default { createKitApp }
export { createTaroFaces } from './taro-faces.js'
export { createTaroStorageDriver } from './taro-storage-driver.js'
export { withHttp } from './integrations/http.js'
export { withNavBar } from './integrations/nav-bar.js'
export { withShare } from './integrations/share.js'
export { withBehaviors } from './integrations/behaviors.js'
export { withPullDownRefresh } from './integrations/pull-down-refresh.js'
export { withSecondFloor } from './integrations/second-floor.js'
export type { CreateKitAppOptions } from './options.js'
export type { CommandHost, StartupHooks, LifecycleStopHandler } from './create-kit-app.js'
