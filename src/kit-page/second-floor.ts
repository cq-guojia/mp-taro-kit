import { cssLength, resolveLengthPx } from '../utils/css-length.js'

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
 * 刷新 + 二楼组合下拉的切换状态（临界点直切，无半透明过渡重叠）。
 * - 原生 `canTwoLevel` 或 `dy >= twoLevelThreshold`：直接切为 100% 二楼图标并着色就绪态（松手进二楼）；
 * - 其余：100% 刷新圆环（松手触发刷新）。
 */
export function resolveTwoLevelStage(input: {
  dy: number
  refreshThreshold: number
  twoLevelThreshold: number
  nativeStatus?: RefresherNativeStatus | null
}): TwoLevelStageMetrics {
  const { dy, twoLevelThreshold, nativeStatus } = input
  const safeDy = Number.isFinite(dy) && dy > 0 ? dy : 0
  const ready = nativeStatus === 'canTwoLevel' || safeDy >= twoLevelThreshold
  return {
    bufferEnd: twoLevelThreshold,
    switchEnd: twoLevelThreshold,
    ringOpacity: ready ? 0 : 1,
    ringScale: 1,
    triangleOpacity: ready ? 1 : 0,
    triangleScale: 1,
    twoLevelReady: ready,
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
 * 解析二楼展开容器高度（CSS 字符串）：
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

/** 二楼上推让位高度（运行时逻辑 px）：<MotionScroll activeSnap> 需要的数值停驻目标。 */
export function resolveSecondFloorHeightPx(
  mode: SecondFloorMode,
  configuredHeight: number | string | undefined,
  scrollHeight: number | null,
): number {
  const px = resolveLengthPx(resolveSecondFloorHeight(mode, configuredHeight, scrollHeight))
  if (px !== null && Number.isFinite(px) && px > 0) return px
  if (mode === 'full' && typeof scrollHeight === 'number' && Number.isFinite(scrollHeight) && scrollHeight > 0) {
    return scrollHeight
  }
  return 0
}

/** 淘宝式二楼预览态插值结果：dy 在 refreshThreshold..threshold 之间线性渐显/微缩。 */
export interface SecondFloorPreviewMetrics {
  progress: number
  opacity: number
  scale: number
}

export const SECOND_FLOOR_PREVIEW_MAX_OPACITY = 0.85
export const SECOND_FLOOR_PREVIEW_MIN_SCALE = 0.92
export const SECOND_FLOOR_PREVIEW_MAX_SCALE = 0.98

export function resolveSecondFloorPreview(
  dy: number,
  previewStart: number,
  threshold: number,
): SecondFloorPreviewMetrics {
  const safeDy = Number.isFinite(dy) ? dy : 0
  const range = threshold - previewStart
  const progress = range > 0
    ? Math.max(0, Math.min((safeDy - previewStart) / range, 1))
    : (safeDy >= threshold ? 1 : 0)
  return {
    progress,
    opacity: Number((SECOND_FLOOR_PREVIEW_MAX_OPACITY * progress).toFixed(4)),
    scale: Number((SECOND_FLOOR_PREVIEW_MIN_SCALE
      + (SECOND_FLOOR_PREVIEW_MAX_SCALE - SECOND_FLOOR_PREVIEW_MIN_SCALE) * progress).toFixed(4)),
  }
}
