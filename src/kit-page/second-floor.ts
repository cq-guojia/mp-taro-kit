import { cssLength, resolveLengthPx } from '../utils/css-length.js'

/** full = 铺满滚动视口（覆盖全屏感）；panel = 局部面板（配合 height）。 */
export type SecondFloorMode = 'full' | 'panel'

/** 底座语义状态：映射自微信 ScrollView RefreshStatus 与 dy。 */
export type SecondFloorStatus = 'idle' | 'pulling' | 'ready' | 'opening' | 'open' | 'closing'

/** 归一后的原生下拉状态（兼容 Taro 数值枚举与微信文档字符串名）。 */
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
 * 刷新 + 二楼组合下拉的切换状态：默认在临界点直切；
 * `switchRange > 0` 时在 `[twoLevelThreshold - switchRange, twoLevelThreshold]` 内线性交叉过渡圆环与箭头。
 * - 原生 `canTwoLevel` 或 `dy >= twoLevelThreshold`：直接切为 100% 二楼图标并着色就绪态（松手进二楼）；
 * - 其余：按 `switchRange` 过渡（默认 0 即 100% 刷新圆环，松手触发刷新）。
 */
export function resolveTwoLevelStage(input: {
  dy: number
  refreshThreshold: number
  twoLevelThreshold: number
  nativeStatus?: RefresherNativeStatus | null
  /** 刷新圆环 → 二楼图标过渡段宽度（px）；默认 0 保持临界点直切。 */
  switchRange?: number
}): TwoLevelStageMetrics {
  const { dy, twoLevelThreshold, nativeStatus } = input
  const safeDy = Number.isFinite(dy) && dy > 0 ? dy : 0
  const ready = nativeStatus === 'canTwoLevel' || safeDy >= twoLevelThreshold
  if (ready) {
    return {
      bufferEnd: twoLevelThreshold,
      switchEnd: twoLevelThreshold,
      ringOpacity: 0,
      ringScale: 1,
      triangleOpacity: 1,
      triangleScale: 1,
      twoLevelReady: true,
    }
  }
  const switchRange = typeof input.switchRange === 'number' && Number.isFinite(input.switchRange) && input.switchRange > 0
    ? input.switchRange
    : 0
  if (switchRange > 0) {
    const start = twoLevelThreshold - switchRange
    if (safeDy > start) {
      const t = Math.max(0, Math.min((safeDy - start) / switchRange, 1))
      return {
        bufferEnd: twoLevelThreshold,
        switchEnd: twoLevelThreshold,
        ringOpacity: Number((1 - t).toFixed(4)),
        ringScale: Number((1 - 0.2 * t).toFixed(4)),
        triangleOpacity: Number(t.toFixed(4)),
        triangleScale: Number((0.8 + 0.2 * t).toFixed(4)),
        twoLevelReady: false,
      }
    }
  }
  return {
    bufferEnd: twoLevelThreshold,
    switchEnd: twoLevelThreshold,
    ringOpacity: 1,
    ringScale: 1,
    triangleOpacity: 0,
    triangleScale: 1,
    twoLevelReady: false,
  }
}

/** 按实测滚动视口高度推导二楼默认触发距离：统一走整屏 27%；局部面板比 27% 更矮时，拉完面板即立刻变箭头。 */
export function resolveDefaultSecondFloorThreshold(
  _refreshThreshold: number,
  viewportHeight = 750,
  options?: { mode?: SecondFloorMode; panelHeightPx?: number | null },
): number {
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 750
  const fullDefault = Math.round(safeViewport * 0.27)
  const panelHeightPx = options?.panelHeightPx
  if (
    options?.mode === 'panel'
    && typeof panelHeightPx === 'number'
    && Number.isFinite(panelHeightPx)
    && panelHeightPx > 0
  ) {
    return Math.min(fullDefault, panelHeightPx)
  }
  return fullDefault
}

/** 二楼预览起点：越过下拉安全区（整屏 4%）即开始极慢渐显暗示；若显式/短面板阈值更小则安全钳位。 */
/** 解析二楼长度：number 按 px；string 支持 rpx / px / 视口百分比（%）；非法值回落 fallback。 */
export function resolveSecondFloorLengthPx(
  value: number | string | undefined,
  viewportHeight: number,
  fallback: number,
): number {
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 750
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : fallback
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (trimmed === '') return fallback
  const percent = /^([0-9]+(?:\.[0-9]+)?)%$/.exec(trimmed)
  if (percent !== null) {
    const pct = Number(percent[1])
    if (!Number.isFinite(pct) || pct < 0) return fallback
    return Math.round((safeViewport * pct) / 100)
  }
  const parsed = resolveLengthPx(trimmed)
  return parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

export function resolveSecondFloorPreviewStart(
  _refreshThreshold: number,
  secondFloorThreshold: number,
  viewportHeight = 750,
  configuredStart?: number | string,
): number {
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 750
  const target = resolveSecondFloorLengthPx(configuredStart, safeViewport, Math.round(safeViewport * 0.04))
  if (secondFloorThreshold <= 0) return 0
  const clamped = Math.min(target, secondFloorThreshold - 20)
  return Math.max(0, clamped)
}

/** 二楼缓慢暗示段结束点（整屏 22%）：4% → 22% 透明度仅从 0% 缓慢升至 9%，过点后恢复快显曲线。 */
export function resolveSecondFloorPreviewHintEnd(
  viewportHeight = 750,
  configuredHintEnd?: number | string,
): number {
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 750
  return resolveSecondFloorLengthPx(configuredHintEnd, safeViewport, Math.round(safeViewport * 0.22))
}

/**
 * 开启二楼时放大指示器位移上限，留足蓄力与回拉行程，不顶墙卡死。
 */
export function resolveEffectiveMaxDistance(
  refreshMaxDistance: number,
  twoLevelActive: boolean,
  secondFloorThreshold: number,
  viewportHeight = 750,
): number {
  if (!twoLevelActive) return refreshMaxDistance
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 750
  const headroom = Math.round(Math.max(80, safeViewport * 0.14))
  return Math.max(refreshMaxDistance, secondFloorThreshold + headroom)
}

/**
 * 解析二楼展开容器高度（CSS 字符串）：
 * - full 模式用 KitPage 测得的滚动区实高 px（Skyline 不支持 scroll-view 子节点百分比高度）；
 * - panel 模式走 cssLength（number 按 750 稿 rpx，string 原样透传；百分比字符串在已知实高时转为确定 px），默认 520rpx。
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
  if (normalized !== undefined && normalized.trim() !== '') {
    const trimmed = normalized.trim()
    const percentMatch = /^([0-9]+(?:\.[0-9]+)?)%$/.exec(trimmed)
    if (
      percentMatch !== null
      && typeof scrollHeight === 'number'
      && Number.isFinite(scrollHeight)
      && scrollHeight > 0
    ) {
      const pct = Number(percentMatch[1])
      if (Number.isFinite(pct) && pct > 0) {
        return `${String(Math.round((scrollHeight * pct) / 100))}px`
      }
    }
    return trimmed
  }
  return '520rpx'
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

/** 二楼开合与引导收回共用的唯一过渡时长（ms）。 */
export const SECOND_FLOOR_TRANSITION_MS = 320

/** 二楼入口引导默认时序：延迟 300ms 起播、持续 2000ms、默认露出 1/3 屏高（'33%'）；收回复用 SECOND_FLOOR_TRANSITION_MS。 */
export const SECOND_FLOOR_GUIDE_DEFAULT_DELAY_MS = 300
export const SECOND_FLOOR_GUIDE_DEFAULT_PEEK_OFFSET = '33%'
export const SECOND_FLOOR_GUIDE_DEFAULT_STEP_DURATION_MS = 2000

/** 进页首帧稳定后的延迟：非法数值（NaN / 负数 / Infinity）回退默认 300ms。 */
export function resolveSecondFloorGuideDelayMs(value: number | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  return SECOND_FLOOR_GUIDE_DEFAULT_DELAY_MS
}

/** 引导持续时长：非法数值（NaN / 负数 / Infinity）回退默认 2000ms。 */
export function resolveSecondFloorGuideStepDuration(value: number | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  return SECOND_FLOOR_GUIDE_DEFAULT_STEP_DURATION_MS
}

/**
 * 解析引导露出高度（px）：number 直接按 px；string 支持 rpx / px / 百分比（按滚动视口高度）；
 * 非法值回退默认 1/3 屏高（'33%'）。
 */
export function resolveSecondFloorGuidePeekOffsetPx(
  offset: number | string | undefined,
  viewportHeight: number,
): number {
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 750
  return resolveSecondFloorLengthPx(offset, safeViewport, Math.round((safeViewport * 33) / 100))
}

/** 淘宝式二楼预览态插值结果：按 previewStart..threshold 与可选 hintEnd 分段曲线插值透明度与缩放。 */
export interface SecondFloorPreviewMetrics {
  progress: number
  opacity: number
  scale: number
}

export const SECOND_FLOOR_PREVIEW_MIN_OPACITY = 0
export const SECOND_FLOOR_PREVIEW_HINT_OPACITY = 0.09
export const SECOND_FLOOR_PREVIEW_MAX_OPACITY = 1
// 默认满宽（1）起步，避免下拉预览先缩后放；消费端需要缩放进入效果时自行传 preview.minScale（如 0.74）。
export const SECOND_FLOOR_PREVIEW_MIN_SCALE = 1
export const SECOND_FLOOR_PREVIEW_MAX_SCALE = 1

/** 二楼预览可调曲线参数（未传回落默认常量）。 */
export interface SecondFloorPreviewCurveOptions {
  minOpacity?: number
  hintOpacity?: number
  maxOpacity?: number
  minScale?: number
  maxScale?: number
}

/**
 * 预览插值（严格跟手、正放反放对称）：
 * - 传入 `hintEnd`（且 `previewStart < hintEnd < threshold`）时分两段：
 *   1) 暗示段（4% → 22%）：透明度仅从 0% 极慢升至 9%，缩放保持 74%，提示二楼存在而不抢戏；
 *   2) 主显段（22% → 100%）：透明度走有理缓出 `(10 * v) / (9 * v + 1)` 从 9% 顺滑升至 100%，
 *      缩放从 74% 缓入放大至 100% 铺满左右。
 * - 未传 `hintEnd` 时走单段有理缓出 `0% → 100%`。
 */
export function resolveSecondFloorPreview(
  dy: number,
  previewStart: number,
  threshold: number,
  hintEnd?: number,
  curve?: SecondFloorPreviewCurveOptions,
): SecondFloorPreviewMetrics {
  const safeDy = Number.isFinite(dy) ? dy : 0
  const minOpacity = typeof curve?.minOpacity === 'number' && Number.isFinite(curve.minOpacity)
    ? curve.minOpacity
    : SECOND_FLOOR_PREVIEW_MIN_OPACITY
  const hintOpacity = typeof curve?.hintOpacity === 'number' && Number.isFinite(curve.hintOpacity)
    ? curve.hintOpacity
    : SECOND_FLOOR_PREVIEW_HINT_OPACITY
  const maxOpacity = typeof curve?.maxOpacity === 'number' && Number.isFinite(curve.maxOpacity)
    ? curve.maxOpacity
    : SECOND_FLOOR_PREVIEW_MAX_OPACITY
  const minScale = typeof curve?.minScale === 'number' && Number.isFinite(curve.minScale)
    ? curve.minScale
    : SECOND_FLOOR_PREVIEW_MIN_SCALE
  const maxScale = typeof curve?.maxScale === 'number' && Number.isFinite(curve.maxScale)
    ? curve.maxScale
    : SECOND_FLOOR_PREVIEW_MAX_SCALE
  const range = threshold - previewStart
  if (safeDy <= previewStart || range <= 0) {
    const done = range <= 0 && safeDy >= threshold
    return {
      progress: done ? 1 : 0,
      opacity: done ? maxOpacity : minOpacity,
      scale: done ? maxScale : minScale,
    }
  }
  const progress = Math.min((safeDy - previewStart) / range, 1)
  if (typeof hintEnd === 'number' && Number.isFinite(hintEnd) && hintEnd > previewStart && hintEnd < threshold) {
    if (safeDy <= hintEnd) {
      const hintProgress = (safeDy - previewStart) / (hintEnd - previewStart)
      // 从预览态已生效的下限 minOpacity 起爬升，与 safeDy <= previewStart 的返回值连续，不产生跳变。
      return {
        progress: Number(progress.toFixed(4)),
        opacity: Number((minOpacity + (hintOpacity - minOpacity) * hintProgress).toFixed(4)),
        scale: minScale,
      }
    }
    const v = Math.min((safeDy - hintEnd) / (threshold - hintEnd), 1)
    const opacityEased = (10 * v) / (9 * v + 1)
    const scaleEased = v * v
    return {
      progress: Number(progress.toFixed(4)),
      opacity: Number((hintOpacity + (maxOpacity - hintOpacity) * opacityEased).toFixed(4)),
      scale: Number((minScale + (maxScale - minScale) * scaleEased).toFixed(4)),
    }
  }
  const opacityEased = (10 * progress) / (9 * progress + 1)
  const scaleEased = progress * progress
  return {
    progress: Number(progress.toFixed(4)),
    opacity: Number((minOpacity + (maxOpacity - minOpacity) * opacityEased).toFixed(4)),
    scale: Number((minScale + (maxScale - minScale) * scaleEased).toFixed(4)),
  }
}
