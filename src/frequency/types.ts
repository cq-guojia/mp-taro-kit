/** 频控底座的全部公开类型（业界标准术语）。 */

export type FrequencyScope = 'local' | 'session' | 'always'

export type FrequencyCooldown =
  | { type: 'rolling'; ms: number }
  | { type: 'calendar-day'; days?: number; tzOffsetMinutes?: number }

export interface FrequencyWindowLimit {
  type: 'calendar-day'
  maxCount: number
  tzOffsetMinutes?: number
}

export interface FrequencyRule {
  /** 存储作用域：默认 'local'（本地持久）；'session'（本次进程内存）；'always'（不限不存）。 */
  scope?: FrequencyScope
  /** 策略/活动版本，默认 'v1'；存入 FrequencyRecord.version，不一致时自动重置，不堆积废键。 */
  version?: string
  /** 同设备多账号隔离键（拼入存储 key）。 */
  userKey?: string
  /** 当前版本累计最大展示次数，默认 1；传 Infinity 表示不限总次数。 */
  maxCount?: number
  /** 两次展示最小间隔：rolling（毫秒）或 calendar-day（跨自然零点，days 默认 1）。 */
  cooldown?: FrequencyCooldown
  /** 单自然日周期上限（如「每天最多 2 次，累计最多 6 次」）。 */
  windowLimit?: FrequencyWindowLimit
  /** 调用 markCompleted 后当前版本是否不再允许展示，默认 true。 */
  stopOnComplete?: boolean
  /** 调用 markDismissed 后当前版本是否不再允许展示，默认 true。 */
  stopOnDismiss?: boolean
}

export interface FrequencyRecord {
  version: string
  shownCount: number
  lastShownAt: number | null
  windowKey: string | null
  windowCount: number
  completed: boolean
  completedAt: number | null
  dismissed: boolean
  dismissedAt: number | null
}

export type FrequencySkipReason =
  | 'max-count'
  | 'window-limit'
  | 'cooldown'
  | 'completed'
  | 'dismissed'
  | 'blocked-by-hook'
  | 'busy'

export interface FrequencyContext {
  key: string
  storageKey: string
  version: string
  userKey?: string
  scope: FrequencyScope
  now: number
}

export interface FrequencyDecision {
  allowed: boolean
  reason: FrequencySkipReason | null
  record: FrequencyRecord
}

export interface FrequencyStore {
  get: (storageKey: string) => FrequencyRecord | null | Promise<FrequencyRecord | null>
  set: (storageKey: string, record: FrequencyRecord) => void | Promise<void>
  remove?: (storageKey: string) => void | Promise<void>
}

export interface FrequencyHooks {
  shouldShow?: (ctx: FrequencyContext, record: FrequencyRecord) => boolean | Promise<boolean>
  onShown?: (record: FrequencyRecord, ctx: FrequencyContext) => void
  onComplete?: (record: FrequencyRecord, ctx: FrequencyContext) => void
  onSkip?: (reason: FrequencySkipReason, record: FrequencyRecord, ctx: FrequencyContext) => void
}

export interface FrequencyCallOptions extends FrequencyRule, FrequencyHooks {
  /** 单次调用覆盖存储适配器（优先级高于实例配置）。 */
  store?: FrequencyStore
}

export interface FrequencyConfig {
  /** 默认存储命名空间（不可含 ':'），默认 'frequency'。 */
  namespace?: string
  /** 存储键前缀；不传时按 getKitConfig().runtime.storage.prefix → DEFAULT_STORAGE_PREFIX 解析。 */
  prefix?: string
  /** 动态获取当前用户标识（如 () => userStore.id）；调用方显式传 userKey 时以显式值为准。 */
  getUserKey?: () => string | undefined
  /** 实例级自定义存储适配器（不传按 scope 走内置 local storage 或 session 内存）。 */
  store?: FrequencyStore
  /** 实例级默认规则（被 policies[key] 和单次调用逐字段覆盖）。 */
  defaults?: FrequencyRule
  /** 命名策略字典：配完后业务处只传 key 即可命中对应规则。 */
  policies?: Record<string, FrequencyRule>
  /** 实例级默认钩子（被单次调用覆盖）。 */
  hooks?: FrequencyHooks
  /** 时钟注入（默认 Date.now），供单测验证自然零点与滚动冷却。 */
  now?: () => number
}

export interface FrequencyHandle {
  readonly key: string
  check: (overrides?: FrequencyCallOptions) => Promise<FrequencyDecision>
  tryAcquire: (overrides?: FrequencyCallOptions) => Promise<FrequencyDecision>
  markShown: (overrides?: FrequencyCallOptions) => Promise<FrequencyRecord>
  markCompleted: (overrides?: FrequencyCallOptions) => Promise<FrequencyRecord>
  markDismissed: (overrides?: FrequencyCallOptions) => Promise<FrequencyRecord>
  getRecord: (overrides?: FrequencyCallOptions) => Promise<FrequencyRecord | null>
  reset: (overrides?: FrequencyCallOptions) => Promise<void>
}

export interface FrequencyClient {
  check: (key: string, options?: FrequencyCallOptions) => Promise<FrequencyDecision>
  tryAcquire: (key: string, options?: FrequencyCallOptions) => Promise<FrequencyDecision>
  markShown: (key: string, options?: FrequencyCallOptions) => Promise<FrequencyRecord>
  markCompleted: (key: string, options?: FrequencyCallOptions) => Promise<FrequencyRecord>
  markDismissed: (key: string, options?: FrequencyCallOptions) => Promise<FrequencyRecord>
  getRecord: (key: string, options?: FrequencyCallOptions) => Promise<FrequencyRecord | null>
  reset: (key: string, options?: FrequencyCallOptions) => Promise<void>
  of: (key: string, overrides?: FrequencyCallOptions) => FrequencyHandle
}
