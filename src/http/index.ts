// Http 门面出口：实例工厂、命令式注册表、错误归一与相关类型集中从这里消费。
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
