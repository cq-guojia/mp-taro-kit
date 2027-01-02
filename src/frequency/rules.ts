/** 纯函数：记录归一化、自然日计算与规则评估（零 I/O、零副作用）。 */
import type {
  FrequencyCooldown,
  FrequencyRecord,
  FrequencySkipReason,
  FrequencyScope,
  FrequencyWindowLimit,
} from './types.js'

export const DAY_MS = 86_400_000

export interface ResolvedRule {
  scope: FrequencyScope
  version: string
  userKey?: string
  maxCount: number
  cooldown?: FrequencyCooldown
  windowLimit?: FrequencyWindowLimit
  stopOnComplete: boolean
  stopOnDismiss: boolean
}

export function emptyRecord(version: string): FrequencyRecord {
  return {
    version,
    shownCount: 0,
    lastShownAt: null,
    windowKey: null,
    windowCount: 0,
    completed: false,
    completedAt: null,
    dismissed: false,
    dismissedAt: null,
  }
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0
}

function isTimestamp(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value))
}

/**
 * 脏数据与旧版本记录统一按空记录处理：不抛错、不卡死页面。
 * 自定义 store 里读出的对象可能字段缺失或类型错乱，逐项校验后再返回新对象。
 */
export function normalizeRecord(raw: unknown, version: string): FrequencyRecord {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return emptyRecord(version)
  const candidate = raw as Partial<FrequencyRecord>
  if (typeof candidate.version !== 'string' || candidate.version.length === 0 || candidate.version !== version) {
    return emptyRecord(version)
  }
  if (
    !isCount(candidate.shownCount)
    || !isTimestamp(candidate.lastShownAt)
    || !(candidate.windowKey === null || typeof candidate.windowKey === 'string')
    || !isCount(candidate.windowCount)
    || typeof candidate.completed !== 'boolean'
    || !isTimestamp(candidate.completedAt)
    || typeof candidate.dismissed !== 'boolean'
    || !isTimestamp(candidate.dismissedAt)
  ) {
    return emptyRecord(version)
  }
  return {
    version: candidate.version,
    shownCount: candidate.shownCount,
    lastShownAt: candidate.lastShownAt,
    windowKey: candidate.windowKey,
    windowCount: candidate.windowCount,
    completed: candidate.completed,
    completedAt: candidate.completedAt,
    dismissed: candidate.dismissed,
    dismissedAt: candidate.dismissedAt,
  }
}

export function resolveTzOffsetMinutes(now: number, tzOffsetMinutes?: number): number {
  return typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)
    ? tzOffsetMinutes
    : -new Date(now).getTimezoneOffset()
}

export function dayIndexAt(now: number, tzOffsetMinutes?: number): number {
  const offset = resolveTzOffsetMinutes(now, tzOffsetMinutes)
  return Math.floor((now + offset * 60_000) / DAY_MS)
}

export function windowKeyAt(now: number, tzOffsetMinutes?: number): string {
  const offset = resolveTzOffsetMinutes(now, tzOffsetMinutes)
  const date = new Date(now + offset * 60_000)
  const year = String(date.getUTCFullYear()).padStart(4, '0')
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** NaN 或负数按 0 处理，有限正数向下取整：宁可保守拒绝展示，也不允许无限弹。 */
export function normalizeMaxCount(value: number): number {
  if (value === Infinity) return Infinity
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.floor(value)
}

/** cooldown.ms 负数或 NaN 按 0 处理（等价无冷却）。 */
export function normalizeCooldownMs(value: number): number {
  return typeof value === 'number' && !Number.isNaN(value) && value > 0 ? value : 0
}

/** cooldown.days：undefined 默认 1；NaN / 非正数按 0（无冷却）；有限正数向下取整；Infinity 视为永久冷却。 */
export function normalizeCooldownDays(value: number | undefined): number {
  if (value === undefined) return 1
  if (value === Infinity) return Infinity
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.floor(value)
}

/** 判定顺序固定：completed → dismissed → max-count → window-limit → cooldown。 */
export function evaluateRule(rule: ResolvedRule, record: FrequencyRecord, now: number): FrequencySkipReason | null {
  if (rule.stopOnComplete && record.completed) return 'completed'
  if (rule.stopOnDismiss && record.dismissed) return 'dismissed'
  const maxCount = normalizeMaxCount(rule.maxCount)
  if (maxCount !== Infinity && record.shownCount >= maxCount) return 'max-count'
  if (rule.windowLimit !== undefined && rule.windowLimit.type === 'calendar-day') {
    const windowMax = normalizeMaxCount(rule.windowLimit.maxCount)
    if (windowMax === 0) return 'window-limit'
    const currentWindowKey = windowKeyAt(now, rule.windowLimit.tzOffsetMinutes)
    if (record.windowKey === currentWindowKey && record.windowCount >= windowMax) {
      return 'window-limit'
    }
  }
  if (rule.cooldown !== undefined && record.lastShownAt !== null) {
    if (rule.cooldown.type === 'rolling') {
      const ms = normalizeCooldownMs(rule.cooldown.ms)
      if (ms > 0 && now - record.lastShownAt < ms) return 'cooldown'
    } else if (rule.cooldown.type === 'calendar-day') {
      const days = normalizeCooldownDays(rule.cooldown.days)
      if (days > 0) {
        const currentDay = dayIndexAt(now, rule.cooldown.tzOffsetMinutes)
        const lastDay = dayIndexAt(record.lastShownAt, rule.cooldown.tzOffsetMinutes)
        if (currentDay - lastDay < days) return 'cooldown'
      }
    }
  }
  return null
}

/** 记一次展示：累计次数加一，窗口计数按自然日重置。 */
export function recordShown(rule: ResolvedRule, record: FrequencyRecord, now: number): FrequencyRecord {
  const currentWindowKey = windowKeyAt(now, rule.windowLimit?.tzOffsetMinutes)
  const sameWindow = record.windowKey === currentWindowKey
  return {
    ...record,
    shownCount: record.shownCount + 1,
    lastShownAt: now,
    windowKey: currentWindowKey,
    windowCount: (sameWindow ? record.windowCount : 0) + 1,
  }
}

export function recordCompleted(record: FrequencyRecord, now: number): FrequencyRecord {
  return { ...record, completed: true, completedAt: now }
}

export function recordDismissed(record: FrequencyRecord, now: number): FrequencyRecord {
  return { ...record, dismissed: true, dismissedAt: now }
}
