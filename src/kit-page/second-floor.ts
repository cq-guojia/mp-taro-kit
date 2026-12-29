import { cssLength } from '../utils/css-length.js'

/** full = 铺满滚动视口（覆盖全屏感）；panel = 局部面板（配合 height）。 */
export type SecondFloorMode = 'full' | 'panel'

/** 底座语义状态：映射自微信 ScrollView RefreshStatus 与 dy。 */
export type SecondFloorStatus = 'idle' | 'pulling' | 'ready' | 'opening' | 'open' | 'closing'

/** 归一后的原生下拉状态（同时兼容 Taro 数值枚举 0..8 与微信文档字符串名）。 */
export type RefresherNativeStatus =
  | 'idle'
  | 'canRefresh'
  | 'refreshing'
  | 'completed'
  | 'failed'
  | 'canTwoLevel'
  | 'twoLevelOpening'
  | 'twoLeveling'
  | 'twoLevelClosing'

const NUMERIC_STATUS_MAP: readonly RefresherNativeStatus[] = [
  'idle',
  'canRefresh',
  'refreshing',
  'completed',
  'failed',
  'canTwoLevel',
  'twoLevelOpening',
  'twoLeveling',
  'twoLevelClosing',
]

const STRING_STATUS_MAP: Record<string, RefresherNativeStatus> = {
  idle: 'idle',
  canrefresh: 'canRefresh',
  refreshing: 'refreshing',
  completed: 'completed',
  failed: 'failed',
  cantwolevel: 'canTwoLevel',
  twolevelopening: 'twoLevelOpening',
  twoleveling: 'twoLeveling',
  twolevelclosing: 'twoLevelClosing',
}

/**
 * 归一微信 scroll-view refresherstatuschange 的 detail.status。
 * Taro 类型声明为数值枚举 0..8，部分基础库/文档使用字符串名，此处统一收口。
 */
export function normalizeRefresherStatus(raw: unknown): RefresherNativeStatus | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < NUMERIC_STATUS_MAP.length) {
    return NUMERIC_STATUS_MAP[raw] ?? null
  }
  if (typeof raw === 'string') {
    return STRING_STATUS_MAP[raw.trim().toLowerCase()] ?? null
  }
  return null
}

/**
 * 计算二楼语义状态；优先服从原生状态机，其次按 dy 阈值推断下拉 / 就绪态。
 */
export function resolveSecondFloorStatus(input: {
  dy: number
  threshold: number
  nativeStatus: RefresherNativeStatus | null
  triggered: boolean
}): SecondFloorStatus {
  const { dy, threshold, nativeStatus, triggered } = input
  if (nativeStatus === 'twoLevelClosing') return 'closing'
  if (nativeStatus === 'twoLeveling' || triggered) return 'open'
  if (nativeStatus === 'twoLevelOpening') return 'opening'
  if (nativeStatus === 'canTwoLevel' || (Number.isFinite(dy) && dy >= threshold)) return 'ready'
  if (Number.isFinite(dy) && dy > 0) return 'pulling'
  return 'idle'
}

/** 归一化下拉进度 0..1，供二楼预览缩放 / 渐显使用。 */
export function resolvePullProgress(dy: number, threshold: number): number {
  if (!Number.isFinite(dy) || dy <= 0 || !Number.isFinite(threshold) || threshold <= 0) return 0
  return Math.min(dy / threshold, 1)
}

/** 刷新 + 二楼组合下拉的五段几何/动效状态。 */
export interface TwoLevelStageMetrics {
  /** 刷新满圆后停顿缓冲结束点（默认 refreshThreshold + 24）。 */
  bufferEnd: number
  /** 刷新圆环褪完、二楼三角完全显现的切换结束点（默认 bufferEnd + 44）。 */
  switchEnd: number
  /** 刷新圆环当前透明度 0..1。 */
  ringOpacity: number
  /** 刷新圆环当前缩放 0.8..1。 */
  ringScale: number
  /** 二楼三角当前透明度 0..1。 */
  triangleOpacity: number
  /** 二楼三角当前缩放 0.8..1.18。 */
  triangleScale: number
  /** 是否已达到二楼阈值（松手进二楼）。 */
  twoLevelReady: boolean
}

/**
 * 纯函数计算刷新 + 二楼组合下拉的五段衔接（以 84 / 220 为基准 → 84 / 108 / 152 / 220）：
 * - 0..refreshThreshold：交由圆环渐显画弧逻辑处理；
 * - refreshThreshold..bufferEnd：满圆静止缓冲（松手刷新）；
 * - bufferEnd..switchEnd：圆环渐隐微缩 + 二楼三角渐显微放（松手仍刷新）；
 * - switchEnd..twoLevelThreshold：二楼蓄力，三角保持显现并微涨（松手仍刷新）；
 * - >= twoLevelThreshold：就绪态（松手进二楼）。
 */
export function resolveTwoLevelStage(input: {
  dy: number
  refreshThreshold: number
  twoLevelThreshold: number
}): TwoLevelStageMetrics {
  const { dy, refreshThreshold, twoLevelThreshold } = input
  const safeDy = Number.isFinite(dy) && dy > 0 ? dy : 0
  const gap = Math.max(twoLevelThreshold - refreshThreshold, 1)
  const bufferEnd = refreshThreshold + Math.min(24, gap * 0.2)
  const switchEnd = bufferEnd + Math.min(44, Math.max(twoLevelThreshold - bufferEnd, 1) * 0.4)

  if (safeDy <= bufferEnd) {
    return {
      bufferEnd,
      switchEnd,
      ringOpacity: 1,
      ringScale: 1,
      triangleOpacity: 0,
      triangleScale: 0.8,
      twoLevelReady: false,
    }
  }
  if (safeDy < switchEnd) {
    const morph = Math.max(0, Math.min((safeDy - bufferEnd) / Math.max(switchEnd - bufferEnd, 1), 1))
    return {
      bufferEnd,
      switchEnd,
      ringOpacity: 1 - morph,
      ringScale: 1 - 0.2 * morph,
      triangleOpacity: morph,
      triangleScale: 0.8 + 0.2 * morph,
      twoLevelReady: false,
    }
  }
  if (safeDy < twoLevelThreshold) {
    const charge = Math.max(0, Math.min((safeDy - switchEnd) / Math.max(twoLevelThreshold - switchEnd, 1), 1))
    return {
      bufferEnd,
      switchEnd,
      ringOpacity: 0,
      ringScale: 0.8,
      triangleOpacity: 1,
      triangleScale: 1 + 0.15 * charge,
      twoLevelReady: false,
    }
  }
  return {
    bufferEnd,
    switchEnd,
    ringOpacity: 0,
    ringScale: 0.8,
    triangleOpacity: 1,
    triangleScale: 1.18,
    twoLevelReady: true,
  }
}

/**
 * 开启二楼时放大指示器位移上限，避免自定义区域停在 refresh maxDistance 而跟不上二楼阈值。
 */
export function resolveEffectiveMaxDistance(
  refreshMaxDistance: number,
  twoLevelActive: boolean,
  secondFloorThreshold: number,
): number {
  if (!twoLevelActive) return refreshMaxDistance
  return Math.max(refreshMaxDistance, secondFloorThreshold + 40)
}

/**
 * 解析二楼展开容器高度：
 * - full 模式用 KitPage 测得的滚动区实高 px（Skyline 不支持 scroll-view 子节点百分比高度）；
 * - panel 模式走 cssLength（number 按 750 稿 rpx，string 原样透传），默认 520rpx。
 */
export function resolveSecondFloorHeight(
  mode: SecondFloorMode,
  configuredHeight: number | string | undefined,
  scrollHeight: number | null,
): string | undefined {
  if (mode === 'full') {
    return typeof scrollHeight === 'number' && Number.isFinite(scrollHeight) && scrollHeight > 0
      ? `${String(scrollHeight)}px`
      : undefined
  }
  const normalized = cssLength(configuredHeight)
  return normalized !== undefined && normalized.trim() !== '' ? normalized : '520rpx'
}
