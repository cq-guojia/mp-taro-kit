// 测试复位只走 `mp-taro-kit/testing`：resetHttpForTests / resetHttpRegistryForTests 都是内部钩子，不从这里再开入口。
export {
  createHttp,
  bearerAuth,
} from './client.js'
export type { BearerAuthOptions } from './client.js'
export { configureHttp, getHttp } from './registry.js'
export { HttpError, normalizeError, isCancelled } from './error.js'
export type { HttpErrorOptions } from './error.js'
export { RETRYABLE_METHODS } from './types.js'
export { platformRequest, platformGet, platformPost, platformPut, platformPatch, platformDelete } from './request.js'
export type { PlatformCallOptions, PlatformResult } from './request.js'
export { joinUrl } from './url.js'
export type {
  AuthExhaustedInfo,
  AuthInspectContext,
  EnsureAuth,
  ErrorKind,
  Hook,
  HookContext,
  HookPatch,
  Hooks,
  HttpAuth,
  HttpDefaults,
  HttpFactory,
  HttpInstance,
  HttpInstanceOptions,
  RequestContext,
  RequestOverrides,
  UploadOverrides,
  UploadProgress,
} from './types.js'
