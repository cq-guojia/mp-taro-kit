// 通用频控底座：规则评估、频控记录与存储适配（零 React / 零 Taro / 零样式）。
import { createFrequency } from './frequency.js'
import type { FrequencyClient } from './types.js'

export type {
  FrequencyScope,
  FrequencyCooldown,
  FrequencyWindowLimit,
  FrequencyRule,
  FrequencyRecord,
  FrequencySkipReason,
  FrequencyContext,
  FrequencyDecision,
  FrequencyStore,
  FrequencyHooks,
  FrequencyCallOptions,
  FrequencyConfig,
  FrequencyHandle,
  FrequencyClient,
} from './types.js'

/** 懒初始化：import 期不建默认客户端，也不静态拖入 config / storage 实现。 */
let defaultClient: FrequencyClient | undefined
function getDefaultClient(): FrequencyClient {
  if (defaultClient === undefined) defaultClient = createFrequency()
  return defaultClient
}

export { createFrequency }
export function check(...args: Parameters<FrequencyClient['check']>) { return getDefaultClient().check(...args) }
export function tryAcquire(...args: Parameters<FrequencyClient['tryAcquire']>) { return getDefaultClient().tryAcquire(...args) }
export function markShown(...args: Parameters<FrequencyClient['markShown']>) { return getDefaultClient().markShown(...args) }
export function markCompleted(...args: Parameters<FrequencyClient['markCompleted']>) { return getDefaultClient().markCompleted(...args) }
export function markDismissed(...args: Parameters<FrequencyClient['markDismissed']>) { return getDefaultClient().markDismissed(...args) }
export function getRecord(...args: Parameters<FrequencyClient['getRecord']>) { return getDefaultClient().getRecord(...args) }
export function reset(...args: Parameters<FrequencyClient['reset']>) { return getDefaultClient().reset(...args) }

export default {
  check,
  tryAcquire,
  markShown,
  markCompleted,
  markDismissed,
  getRecord,
  reset,
  createFrequency,
}
