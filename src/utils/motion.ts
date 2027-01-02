/**
 * 进出场时长默认值（毫秒），与 kit.config.mjs 的 --mptk-c-motion-duration 同数值。
 * 配置是带单位的 CSS 时长（300ms），这里是 setTimeout 用的数字；两处要同步改，tests/layout.test.mjs 断言数值一致。
 */
export const MOTION_DURATION = 300

// 以下通用运动数学与 Worklet 探测是 scripts/plugin/native/shared/motion-core.js 的唯一真源，
// scripts/build.mjs 会在构建期自动派生原生 CommonJS 核心（请勿手改 motion-core.js）；零平台依赖。
// <motion-core:start>

export const DEFAULT_DAMPING = 1
export const MIN_DAMPING = 0.1
export const MAX_DAMPING = 10
export const PROGRESS_STEP = 0.01
export const UNREPORTED_VALUE = -Number.MAX_SAFE_INTEGER
export const GESTURE_STATE = { POSSIBLE: 0, BEGIN: 1, ACTIVE: 2, END: 3, CANCELLED: 4 }

export interface TrackOptions {
  min?: number
  max?: number
  softMax?: number | null
  damping?: number
  snapPoints?: readonly number[] | string
  thresholds?: readonly number[] | string
}

export interface TrackStep {
  raw: number
  value: number
  progress: number
}

export interface ThresholdHit {
  threshold: number
  direction: 'up' | 'down'
}

export interface Point2D {
  x: number
  y: number
}

interface WorkletApiLike {
  worklet?: {
    shared?: unknown
    runOnJS?: unknown
  }
}

export function finiteNumber(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : fallback
}

export function clamp(value: number, min: number, max: number): number {
  const num = finiteNumber(value, 0)
  const low = finiteNumber(min, 0)
  const high = finiteNumber(max, 0)
  if (low > high) return num < high ? high : num > low ? low : num
  return num < low ? low : num > high ? high : num
}

export function normalizeDamping(damping: unknown): number {
  return clamp(finiteNumber(damping, DEFAULT_DAMPING), MIN_DAMPING, MAX_DAMPING)
}

export function parseNumberList(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.map((item) => finiteNumber(item, NaN)).filter((item) => !Number.isNaN(item))
  }
  if (typeof value !== 'string' || value.trim() === '') return []
  const text = value.trim()
  let parsed: unknown = null
  if (text.startsWith('[')) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
    if (Array.isArray(parsed)) {
      return parsed.map((item) => finiteNumber(item, NaN)).filter((item) => !Number.isNaN(item))
    }
  }
  return text.split(/[\s,，]+/).filter(Boolean)
    .map((item) => finiteNumber(item, NaN))
    .filter((item) => !Number.isNaN(item))
}

export function progressOf(value: number, min: number, max: number): number {
  const low = finiteNumber(min, 0)
  const high = finiteNumber(max, 0)
  return high === low ? 0 : (finiteNumber(value, low) - low) / (high - low)
}

/** 可选软上限：阈值内 1:1 跟手，越界后双曲线橡胶衰减（与 motion-core.js 同公式）。 */
export function softClamp(raw: number, min: number, max: number, softMax?: number | null): number {
  const hard = clamp(raw, min, max)
  if (softMax === null || softMax === undefined) return hard
  const knee = finiteNumber(softMax, max)
  if (!(knee > min && knee < max)) return hard
  if (raw <= knee) return Math.max(raw, min)
  const ceiling = max - knee
  const excess = raw - knee
  return clamp(knee + (ceiling * excess) / (ceiling + excess), min, max)
}

/** softClamp 的逆函数：把已压缩位移还原成未压缩行程，供拖拽期按原始位移累积。 */
export function softUnclamp(value: number, min: number, max: number, softMax?: number | null): number {
  const current = clamp(value, min, max)
  if (softMax === null || softMax === undefined) return current
  const knee = finiteNumber(softMax, max)
  if (!(knee > min && knee < max)) return current
  if (current <= knee) return current
  const ceiling = max - knee
  const above = Math.min(current - knee, ceiling - 1e-6)
  return knee + (ceiling * above) / (ceiling - above)
}

/** 单步位移：先把已压缩位移反解回原始行程，加增量后只做一次压缩，保证步长无关与回拉单调。 */
export function stepTrack(current: number, delta: number, options: TrackOptions = {}): TrackStep {
  const min = finiteNumber(options.min, 0)
  const max = finiteNumber(options.max, 0)
  const damping = normalizeDamping(options.damping)
  const base = softUnclamp(finiteNumber(current, 0), min, max, options.softMax)
  const raw = base + finiteNumber(delta, 0) / damping
  const value = softClamp(raw, min, max, options.softMax)
  return { raw, value, progress: progressOf(value, min, max) }
}

export function nearestSnap(value: number, snapPoints: unknown): number {
  const points = parseNumberList(snapPoints)
  if (points.length === 0) return finiteNumber(value, 0)
  const num = finiteNumber(value, 0)
  let best = points[0]
  let bestDistance = Math.abs(num - best)
  for (let i = 1; i < points.length; i += 1) {
    const distance = Math.abs(num - points[i])
    if (distance < bestDistance) {
      best = points[i]
      bestDistance = distance
    }
  }
  return best
}

/** 松手结算：有吸附点取最近点，否则收进 [min, max]。 */
export function settleValue(value: number, options: TrackOptions = {}): Omit<TrackStep, 'raw'> {
  const min = finiteNumber(options.min, 0)
  const max = finiteNumber(options.max, 0)
  const resolved = parseNumberList(options.snapPoints).length > 0
    ? nearestSnap(value, options.snapPoints)
    : finiteNumber(value, 0)
  const settled = clamp(resolved, min, max)
  return { value: settled, progress: progressOf(settled, min, max) }
}

/** 连续进度量化上报，避免 UI 线程每帧跨线程回调。 */
export function quantize(value: number, step = PROGRESS_STEP): number {
  const size = finiteNumber(step, PROGRESS_STEP)
  if (size <= 0) return finiteNumber(value, 0)
  return Math.round(finiteNumber(value, 0) / size) * size
}

/** 阈值边沿触发：仅从下方穿越到 >= 或上方穿越到 <= 时输出，同值不重复触发。 */
export function crossedThresholds(
  previous: number,
  current: number,
  thresholds: unknown,
): ThresholdHit[] {
  const points = parseNumberList(thresholds)
  const prev = finiteNumber(previous, 0)
  const next = finiteNumber(current, 0)
  const hit: ThresholdHit[] = []
  for (const threshold of points) {
    if (prev < threshold && next >= threshold) hit.push({ threshold, direction: 'up' })
    else if (prev > threshold && next <= threshold) hit.push({ threshold, direction: 'down' })
  }
  return hit
}

export function scaleDistance(x1: number, y1: number, x2: number, y2: number): number {
  const dx = finiteNumber(x2, 0) - finiteNumber(x1, 0)
  const dy = finiteNumber(y2, 0) - finiteNumber(y1, 0)
  return Math.sqrt(dx * dx + dy * dy)
}

export function scaleCenter(x1: number, y1: number, x2: number, y2: number): Point2D {
  return {
    x: (finiteNumber(x1, 0) + finiteNumber(x2, 0)) / 2,
    y: (finiteNumber(y1, 0) + finiteNumber(y2, 0)) / 2,
  }
}

export function applyScale(current: number, factor: number, minScale = 1, maxScale = 3): number {
  const scale = finiteNumber(current, 1) * finiteNumber(factor, 1)
  return clamp(scale, finiteNumber(minScale, 1), finiteNumber(maxScale, 3))
}

export function pressScale(base = 1, factor = 0.96): number {
  return finiteNumber(base, 1) * clamp(finiteNumber(factor, 0.96), 0.01, 1)
}

/** 与原生 motion-core.js 同口径；renderer 非 skyline 或 wx.worklet 缺失时返回 false。 */
export function detectWorklet(wx?: unknown, renderer?: unknown): boolean {
  const api = (wx === undefined ? (typeof globalThis !== 'undefined' ? (globalThis as { wx?: WorkletApiLike }).wx : undefined) : wx) as WorkletApiLike | undefined
  if (!api?.worklet
    || typeof api.worklet.shared !== 'function'
    || typeof api.worklet.runOnJS !== 'function') return false
  if (renderer === 'skyline') return true
  if (renderer === 'webview') return false
  const skylineInfo = (api as { getSkylineInfoSync?: () => { isSupported?: unknown } }).getSkylineInfoSync
  if (typeof skylineInfo === 'function') {
    try {
      return skylineInfo.call(api)?.isSupported === true
    } catch {
      return false
    }
  }
  return false
}
// <motion-core:end>

/** 把 Taro 原生事件拆成统一 detail 载荷，Skyline / WebView 消费端拿到同一形状。 */
export function motionEventDetail<T>(event: unknown): T {
  const detail = (event as { detail?: unknown } | null | undefined)?.detail
  return (detail === undefined ? event : detail) as T
}
