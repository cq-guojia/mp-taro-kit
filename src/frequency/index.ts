// 通用频控底座：规则评估、频控记录与存储适配（零 React / 零 Taro / 零样式）。
import { createFrequency } from './frequency.js'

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

const defaultClient = createFrequency()
const { check, tryAcquire, markShown, markCompleted, markDismissed, getRecord, reset } = defaultClient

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
