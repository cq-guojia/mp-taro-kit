import { createSingleton } from './singleton.js'

/** Taro 默认设计稿宽度：库内 CSS token 与 JS 对外数字尺寸统一按 750 稿口径书写。 */
export const DEFAULT_DESIGN_WIDTH = 750
/** 默认逻辑屏宽（375pt），仅在宿主尚未注入 windowWidth 时作为 design ↔ px 折算基准。 */
export const DEFAULT_BASE_DEVICE_WIDTH = 375
/** 默认 px / rpx 比例（375 / 750 = 0.5）。 */
export const DEFAULT_PX_PER_RPX = DEFAULT_BASE_DEVICE_WIDTH / DEFAULT_DESIGN_WIDTH

export type PxTransformFn = (size: number) => string

export interface CssLengthConfig {
  /** 多端长度转换器（createKitApp 自动注入 Taro.pxTransform）；未注入时按 750 稿输出 `${n}rpx`。 */
  readonly pxTransform?: PxTransformFn | null
  /** 运行时逻辑屏宽（px，来自 Taro.getWindowInfo().windowWidth），用于 design ↔ px 精确折算。 */
  readonly windowWidth?: number | null
}

interface CssLengthState {
  pxTransform: PxTransformFn | null
  windowWidth: number | null
  disposeWindowResize: (() => void) | null
}

function state(): CssLengthState {
  return createSingleton<CssLengthState>('css-length', () => ({
    pxTransform: null,
    windowWidth: null,
    disposeWindowResize: null,
  }))
}

/**
 * 注入多端长度转换器与当前逻辑屏宽（零平台依赖，不 import Taro）。
 * 只覆盖显式传入的字段；传 null 可清除对应注入。
 */
export function configureCssLength(config: CssLengthConfig): void {
  const current = state()
  if ('pxTransform' in config) {
    current.pxTransform = typeof config.pxTransform === 'function' ? config.pxTransform : null
  }
  if ('windowWidth' in config) {
    current.windowWidth =
      typeof config.windowWidth === 'number' && Number.isFinite(config.windowWidth) && config.windowWidth > 0
        ? config.windowWidth
        : null
  }
}

/** 注册窗口尺寸变化监听的退订句柄；重复注册时先执行旧退订，避免 HMR / 重放泄漏。 */
export function setCssLengthResizeDispose(dispose: (() => void) | null): void {
  const current = state()
  current.disposeWindowResize?.()
  current.disposeWindowResize = dispose
}

/** 仅供测试复位使用（由 mp-taro-kit/testing 的 resetKitForTests 统一调用）。 */
export function resetCssLengthForTests(): void {
  const current = state()
  current.disposeWindowResize?.()
  current.disposeWindowResize = null
  current.pxTransform = null
  current.windowWidth = null
}

/** 格式化长度数值：消除浮点噪音（最多保留 2 位小数），-0 归一为 '0'。 */
export function formatLengthNumber(value: number): string {
  const rounded = Number(value.toFixed(2))
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

/** 当前 1rpx 对应的设备逻辑 px 数；未注入屏宽时退回 375 / 750 = 0.5。 */
export function getPxPerRpx(): number {
  const width = state().windowWidth
  return width !== null ? width / DEFAULT_DESIGN_WIDTH : DEFAULT_PX_PER_RPX
}

/** 750 设计稿数值 → 运行时设备逻辑 px。 */
export function designToPx(value: number): number {
  return value * getPxPerRpx()
}

/** 运行时设备逻辑 px → 750 设计稿数值。 */
export function pxToDesign(value: number): number {
  return value / getPxPerRpx()
}

/** 运行时设备逻辑 px（如安全区、boundingClientRect 测量值）→ `'Npx'` 字符串。 */
export function pxString(value: number): string {
  return `${formatLengthNumber(value)}px`
}

/**
 * 把对外尺寸数字（750 设计稿口径）转为 CSS 长度字符串；字符串原样透传。
 * - 小程序 / 默认（未注入 pxTransform）：`132` → `'132rpx'`
 * - 已注入 `Taro.pxTransform`：交多端转换器处理（小程序仍为 `132rpx`，H5 按 Taro 口径输出 `rem`）
 * - 字符串（`'132rpx'`、`'50%'`、`'2vh'`、`'var(--x)'`、`'12px'`、`'1em'`）：原样保留
 * - `undefined` 或非法数值（`NaN` / `±Infinity`）：返回 `undefined`（类型上非 undefined 时重载收窄为 string）
 */
export function cssLength(value: number | string): string
export function cssLength(value: number | string | undefined): string | undefined
export function cssLength(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') return value
  if (!Number.isFinite(value)) return undefined
  const transform = state().pxTransform
  if (transform !== null) {
    const result = transform(value)
    if (typeof result === 'string' && result !== '') return result
  }
  return `${formatLengthNumber(value)}rpx`
}

const RPX_RE = /^([+-]?\d+(?:\.\d+)?)rpx$/
const PX_RE = /^([+-]?\d+(?:\.\d+)?)px$/

/** 解析 `'Nrpx'` 字符串为数值（支持符号与小数），否则返回 null。 */
export function parseCssRpx(value: string): number | null {
  const hit = RPX_RE.exec(value.trim())
  return hit === null ? null : Number(hit[1])
}

/** 解析 `'Npx'` 字符串为数值（支持符号与小数），否则返回 null。 */
export function parseCssPx(value: string): number | null {
  const hit = PX_RE.exec(value.trim())
  return hit === null ? null : Number(hit[1])
}

/**
 * 把可静态折算的尺寸（750 稿 number、`'Nrpx'`、`'Npx'`）统一折算为 750 设计稿数值。
 * `%` / `vh` / `var()` 等无法在 JS 静态折算的返回 null。
 */
export function designLengthValue(value: number | string | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const rpx = parseCssRpx(value)
  if (rpx !== null) return rpx
  const px = parseCssPx(value)
  return px === null ? null : pxToDesign(px)
}

/**
 * 把可静态折算的尺寸（750 稿 number、`'Nrpx'`、`'Npx'`）统一折算为运行时设备逻辑 px。
 * `%` / `vh` / `var()` 等返回 null。
 */
export function resolveLengthPx(value: number | string | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? designToPx(value) : null
  if (typeof value !== 'string') return null
  const px = parseCssPx(value)
  if (px !== null) return px
  const rpx = parseCssRpx(value)
  return rpx === null ? null : designToPx(rpx)
}
