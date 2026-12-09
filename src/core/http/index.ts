// 测试复位只走 `mp-taro-kit/testing`：resetHttpForTests 属于内部钩子，不从这里再开一个入口。
export {
  createHttp,
  bearerAuth,
} from './client.js'
export type { BearerAuthOptions } from './client.js'
export { HttpError, normalizeError, isCancelled } from './error.js'
export type { HttpErrorOptions } from './error.js'
export { RETRYABLE_METHODS } from './types.js'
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
