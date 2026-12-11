// 出口文件：平台能力的注入与读取。
export {
  configure,
  getFaces,
  getConfig,
  getConfigureTimeoutOverride,
  getConfigureHeadersOverride,
  type CoreConfig,
} from './configure.js'
export type {
  HttpMethod,
  NavigateOptions,
  PageStackEntry,
  PlatformFaces,
  PlatformRequestOptions,
  PlatformResponse,
  PlatformUploadHandle,
  PlatformUploadOptions,
  PlatformUploadTask,
  RequestSignal,
  UploadProgress,
} from './faces.js'
// 安全区真值注入：与 configure 同属「app 入口注入一次」的平台事实，不使用 createKitApp 的宿主也要能注入。
export {
  configureSafeArea,
  getSafeAreaSnapshot,
  type SafeAreaFaces,
  type SafeAreaSnapshot,
  type SafeAreaStore,
} from '../utils/safe-area.js'
