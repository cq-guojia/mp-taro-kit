import { resolveLengthPx } from '../utils/css-length.js'

/** 浮点与子像素容差（px）：避免 0.2px 误差引发无意义滚动或抖动。 */
const SCROLL_EPS = 0.5
/** 默认自适应舒适区边距：视口宽的 15%，上限 48px（避免大屏留白过大）。 */
const DEFAULT_MARGIN_RATIO = 0.15
const DEFAULT_MARGIN_MAX_PX = 48

/**
 * 横向滚动自动定位策略（仅 `width !== 'fit'` 的 ScrollView 生效）：
 * - `'center'`（默认）：目标段超出舒适区时平滑居中，露出两侧邻项提示可滑；
 * - `'nearest'`：目标段超出舒适区时仅做最小位移，刚好落入安全区；
 * - `'start'`：目标段超出舒适区时滚至左侧安全区边缘（兼容贴左习惯，但不无条件抖动）；
 * - `'none'`：禁用自动滚动，完全交由用户 / 宿主控制。
 */
export type SegmentedAutoScroll = 'center' | 'nearest' | 'start' | 'none'

/**
 * 舒适区安全边距值：
 * - `number`：750 稿数字（按 runtime windowWidth 折算 px，非负）；
 * - `string`：支持 `'Npx'` / `'Nrpx'` / `'N%'`（百分比相对 ScrollView 可视宽 `viewWidth`）。
 */
export type SegmentedScrollMarginValue = number | string

/** 左右独立安全区留白；缺省侧使用自适应默认值 `Math.min(viewWidth * 0.15, 48)`（px）。 */
export interface SegmentedScrollMargin {
  left?: SegmentedScrollMarginValue
  right?: SegmentedScrollMarginValue
}

/** 自动滚动详细配置。 */
export interface SegmentedAutoScrollConfig {
  /** 越界滚动策略，默认 `'center'`。 */
  strategy?: SegmentedAutoScroll
  /**
   * 舒适区边缘安全留白：
   * - 不传：自适应默认 `Math.min(viewWidth * 0.15, 48)`（px）；
   * - `number | string`：左右对称留白；
   * - `{ left?, right? }`：左右独立留白（适合一侧有悬浮按钮 / 遮罩等不对称场景）。
   */
  safeMargin?: SegmentedScrollMarginValue | SegmentedScrollMargin
  /** 首次测量就绪定位是否带动画，默认 `false`（直接落位，不晃眼）。 */
  animateInitial?: boolean
}

/** 自动滚动入参：兼容简写策略字符串，也支持对象精细配置。 */
export type SegmentedAutoScrollProp = SegmentedAutoScroll | SegmentedAutoScrollConfig

/** 归一后的内部配置。 */
export interface ResolvedAutoScrollConfig {
  strategy: SegmentedAutoScroll
  safeMargin?: SegmentedScrollMarginValue | SegmentedScrollMargin
  animateInitial: boolean
}

export interface ScrollCellGeometry {
  left: number
  width: number
}

export interface AutoScrollInput {
  cell: ScrollCellGeometry
  scrollLeft: number
  viewWidth: number
  trackWidth: number
  strategy: SegmentedAutoScroll
  safeMargin?: SegmentedScrollMarginValue | SegmentedScrollMargin
}

const PERCENT_RE = /^([+-]?\d+(?:\.\d+)?)%$/

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** 归一 `autoScroll` 简写与对象形态。 */
export function resolveAutoScrollProp(prop: SegmentedAutoScrollProp | undefined): ResolvedAutoScrollConfig {
  if (prop === undefined) {
    return { strategy: 'center', animateInitial: false }
  }
  if (typeof prop === 'string') {
    return { strategy: prop, animateInitial: false }
  }
  return {
    strategy: prop.strategy ?? 'center',
    safeMargin: prop.safeMargin,
    animateInitial: prop.animateInitial === true,
  }
}

function resolveSingleMarginPx(
  value: SegmentedScrollMarginValue | undefined,
  viewWidth: number,
  fallback: number,
): number {
  if (value === undefined) return fallback
  if (typeof value === 'string') {
    const percentHit = PERCENT_RE.exec(value.trim())
    if (percentHit !== null) {
      const pct = Number(percentHit[1])
      return Number.isFinite(pct) ? Math.max(0, (pct / 100) * viewWidth) : fallback
    }
  }
  const px = resolveLengthPx(value)
  return px === null ? fallback : Math.max(0, px)
}

/** 解析左右安全区边距（px），并确保总和不超过可视宽（等比收缩避免负舒适区）。 */
export function resolveSafeMargins(
  safeMargin: SegmentedScrollMarginValue | SegmentedScrollMargin | undefined,
  viewWidth: number,
): { left: number; right: number } {
  const defaultMargin = Math.min(viewWidth * DEFAULT_MARGIN_RATIO, DEFAULT_MARGIN_MAX_PX)
  let left: number
  let right: number
  if (safeMargin === undefined) {
    left = defaultMargin
    right = defaultMargin
  } else if (typeof safeMargin === 'object') {
    left = resolveSingleMarginPx(safeMargin.left, viewWidth, defaultMargin)
    right = resolveSingleMarginPx(safeMargin.right, viewWidth, defaultMargin)
  } else {
    const symmetric = resolveSingleMarginPx(safeMargin, viewWidth, defaultMargin)
    left = symmetric
    right = symmetric
  }
  const total = left + right
  if (total > viewWidth && total > 0) {
    const ratio = viewWidth / total
    left *= ratio
    right *= ratio
  }
  return { left, right }
}

/**
 * 计算满足舒适区阈值时的目标 `scrollLeft`；返回 `null` 表示无需滚动。
 * - 所有几何值均为设备逻辑 px，且 `cell.left` 为相对于 track 左沿的局部坐标。
 * - 未溢出时直接跳过（仅在残留正偏移时归零）。
 */
export function computeAutoScrollLeft({
  cell,
  scrollLeft,
  viewWidth,
  trackWidth,
  strategy,
  safeMargin,
}: AutoScrollInput): number | null {
  if (strategy === 'none') return null
  if (
    !Number.isFinite(viewWidth) ||
    viewWidth <= 0 ||
    !Number.isFinite(trackWidth) ||
    trackWidth <= 0 ||
    !Number.isFinite(cell.left) ||
    !Number.isFinite(cell.width)
  ) {
    return null
  }

  const maxScroll = Math.max(0, trackWidth - viewWidth)
  const rawCurrent = Number.isFinite(scrollLeft) ? scrollLeft : 0
  if (maxScroll <= SCROLL_EPS) {
    return rawCurrent > SCROLL_EPS ? 0 : null
  }

  const current = clamp(rawCurrent, 0, maxScroll)
  const margins = resolveSafeMargins(safeMargin, viewWidth)
  const itemLeft = cell.left
  const itemRight = cell.left + cell.width
  const itemCenter = cell.left + cell.width / 2
  const safeLeft = current + margins.left
  const safeRight = current + viewWidth - margins.right

  if (itemLeft >= safeLeft - SCROLL_EPS && itemRight <= safeRight + SCROLL_EPS) {
    return null
  }

  let rawTarget: number
  if (strategy === 'start') {
    rawTarget = itemLeft - margins.left
  } else if (strategy === 'nearest') {
    const safeWidth = viewWidth - margins.left - margins.right
    if (cell.width > safeWidth) {
      rawTarget = cell.width <= viewWidth ? itemCenter - viewWidth / 2 : itemLeft
    } else if (itemLeft < safeLeft - SCROLL_EPS) {
      rawTarget = itemLeft - margins.left
    } else {
      rawTarget = itemRight - (viewWidth - margins.right)
    }
  } else {
    rawTarget = itemCenter - viewWidth / 2
  }

  const target = Math.round(clamp(rawTarget, 0, maxScroll))
  if (Math.abs(target - current) <= SCROLL_EPS) return null
  return target
}

/**
 * 规避小程序 `scrollLeft` 属性值未变化时不触发 `setData` 的问题：
 * 用户手动拖走后若下次计算目标恰好等于上一次写入值，做 ±0.01px 不可见微扰以确保重新落位。
 */
export function nudgeScrollLeftTarget(target: number, prev: number | undefined, maxScroll: number): number {
  if (prev === undefined || Math.abs(target - prev) > 0.001) return target
  if (target >= maxScroll - SCROLL_EPS) return Math.max(0, target - 0.01)
  return target + 0.01
}
