// 测试复位只走 `mp-taro-kit/testing`：resetHttpForTests / resetHttpRegistryForTests 都是内部钩子，不从这里再开入口。
import { createHttp, bearerAuth } from './client.js'
import { configureHttp, getHttp } from './registry.js'
import { HttpError, normalizeError, isCancelled } from './error.js'
import { RETRYABLE_METHODS } from './types.js'
export type { BearerAuthOptions } from './client.js'
export type { HttpErrorOptions } from './error.js'
export { createHttp, configureHttp, getHttp, bearerAuth, HttpError, normalizeError, isCancelled, RETRYABLE_METHODS }
export default {
  createHttp,
  configureHttp,
  getHttp,
  bearerAuth,
  HttpError,
  normalizeError,
  isCancelled,
  RETRYABLE_METHODS,
}
export type {
  AuthErrorReason,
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
