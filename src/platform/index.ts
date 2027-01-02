// 出口文件：平台能力的注入与读取。
import { configure, getFaces } from './configure.js'
import { configureSafeArea, getSafeAreaSnapshot } from '../utils/safe-area.js'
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
export type { SafeAreaFaces, SafeAreaSnapshot, SafeAreaStore } from '../utils/safe-area.js'
export { configure, getFaces, configureSafeArea, getSafeAreaSnapshot }
export default { configure, getFaces, configureSafeArea, getSafeAreaSnapshot }
