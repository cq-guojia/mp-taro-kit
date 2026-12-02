/**
 * 存储驱动：只负责裸 key/value 字符串读写，不认识命名空间、TTL、JSON。
 * 平台差异（微信 / H5 / RN、同步 / 异步、批量 / 容量）全部收在这里。
 *
 * baseline 的同步/异步读写是必需能力；batch / info 可选，由 capabilities 标记。
 * 上层只用 capabilities 判断，不靠 try-catch 猜平台支持什么。
 */
import { errorOf, type StorageError } from './result.js'

export interface DriverCapabilities {
  readonly sync: boolean
  readonly async: boolean
  readonly batch: boolean
  readonly info: boolean
}

export interface StorageInfo {
  readonly keys: string[]
  readonly currentSize: number
  readonly limitSize: number
}

export interface StorageDriver {
  readonly capabilities: DriverCapabilities
  getSync(key: string): string | null
  setSync(key: string, value: string): void
  removeSync(key: string): void
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
  /** capabilities.batch 为 true 时存在；否则上层直接返回 unsupported，不调用。 */
  batchGet?(keys: string[]): Promise<(string | null)[]>
  batchSet?(entries: { key: string; value: string }[]): Promise<void>
  batchRemove?(keys: string[]): Promise<void>
  /** capabilities.info 为 true 时存在；否则上层直接返回 unsupported，不调用。 */
  infoSync?(): StorageInfo
  info?(): Promise<StorageInfo>
}

/** 能力缺失时统一报错，调用方不需要到处写 if。 */
export function unsupported(capability: keyof DriverCapabilities): StorageError {
  return errorOf('unsupported', `当前 storage driver 不支持 ${capability} 能力`)
}

/** 把平台抛出的异常归类成稳定的错误码，不泄漏平台错误文案。 */
export function platformError(operation: string, cause: unknown): StorageError {
  const message = cause instanceof Error ? cause.message : String(cause)
  const code = /quota|exceed|limit|space/i.test(message) ? 'quota' : 'platform'
  return errorOf(code, `存储 ${operation} 失败：${message}`, cause)
}
