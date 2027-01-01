import type { CSSProperties, ReactNode } from 'react'
import { createSingleton } from '../utils/singleton.js'
import type { PullDownRefreshIndicatorState, PullDownRefreshStyle } from './pull-down-refresh.js'
import { isRecord, pick, pickNumber } from './policy-merge.js'

/** 线性渐变色标（offset 范围 0..1）。 */
export interface PullDownRefreshGradientStop {
  offset: number
  color: string
}

/** 背景线性渐变：horizontal 左右逐列像素对齐；vertical 输出 `linear-gradient(180deg, ...)`，底边色值无缝承接头部底沿。 */
export interface PullDownRefreshWaveGradient {
  type: 'linear'
  direction: 'horizontal' | 'vertical'
  stops: readonly PullDownRefreshGradientStop[]
}

/** 下拉刷新旧背景名（保留兼容）：纯色字符串或线性渐变配置；不含明暗双色，新代码优先用 `PullBackground`。 */
export type PullDownRefreshBackground = string | PullDownRefreshWaveGradient

/** 明暗双色：纯色字符串，或分别给定明 / 暗两套纯色色值（渐变请用 `LinearGradient` / `PullBackground`）。 */
export type ThemedColor = string | { light: string; dark: string }

/** 线性渐变配置（水平或垂直）；等价于 `PullDownRefreshWaveGradient`，新代码优先用此名。 */
export type LinearGradient = PullDownRefreshWaveGradient

/** 下拉刷新与二楼共用的背景：纯色 / 明暗双色（`ThemedColor`）/ 线性渐变（`LinearGradient`）/ 明暗双渐变。 */
export type PullBackground =
  | ThemedColor
  | LinearGradient
  | { light: string | LinearGradient; dark: string | LinearGradient }

/** 默认圆环的可调视觉参数（不自定义动效时可直接改大小、粗细和颜色）。 */
export interface PullDownRefreshRingOptions {
  /** 外径（px），默认 28。 */
  size?: number
  /** 描边粗细（px），默认 2.6。 */
  thickness?: number
  /**
   * 颜色：支持内置语义名（`brand` / `business` / `primary` / `success` / `warning` / `danger` / `blue` / `green` / `orange` / `red`）、
   * `var(--...)` 或具体色值（`#rrggbb` / `rgb()` / `rgba()`）。
   * 默认跟随品牌色 `var(--mptk-business)`。
   */
  color?: string
  /** 圆环开始绘制的下拉距离（px）；默认 `Math.max(restHeight / 2 - size / 2, 0)`。 */
  startOffset?: number
  /** 刷新中旋转周期（ms），默认 750。 */
  spinDuration?: number
}

/** 波浪外观（750 稿 rpx 数值）。 */
export interface PullDownRefreshWaveOptions {
  /** 是否显示波浪形状与出血底色，默认 true。 */
  visible?: boolean
  /** 波浪高度（750 稿 rpx），默认 118；出血区自动跟随滚动 `height - 4`。 */
  height?: number
}

/** 下拉刷新时序（ms）。 */
export interface PullDownRefreshTransitionOptions {
  /** 未达阈值松手 / 预刷新收回动画时长，默认 240。 */
  settleMs?: number
  /** 刷新结束回缩窗口时长，默认 380。 */
  retractMs?: number
}

/**
 * 无导航栏（含首屏顶部实际未展示导航栏）自定义页的顶部避让模式
 * （仅「`navigationStyle: custom` 且首屏顶部无可见导航栏/顶部区」分支生效）：
 * - `'auto'`（默认）：避让状态栏，且默认圆环的刷新停驻区收紧到圆环大小（不随大 `threshold` 膨胀）；
 * - `'status-bar'`：避让状态栏、停驻点 = 状态栏 + threshold（与 7.1.10 起的旧行为完全一致）；
 * - `'none'`：不避让，停驻点 = threshold（紧凑贴顶，圆环会压进状态栏/灵动岛）；
 * - `number`：显式避让高度（px，≥ 0）。
 */
export type PullDownRefreshSafeTop = 'auto' | 'status-bar' | 'none' | number

/** 停驻槽高的兜底下限（px）：带导航栏 / default / 自定义指示器分支沿用（微信原生内容区 44 + 呼吸）。 */
export const PULL_REFRESH_MIN_REST_HEIGHT = 56
/** 默认圆环外径（px）：ElasticWaveIndicator 与停驻区收紧共用同一来源。 */
export const DEFAULT_RING_SIZE = 28
/** 默认圆环上下呼吸距（px）：停驻区 = ringSize + 呼吸距 × 2。 */
export const DEFAULT_RING_VERTICAL_PADDING = 8

/** 传给波浪内部 `content(state)` 槽位的状态。 */
export interface PullDownRefreshWaveState {
  status: 'idle' | 'pulling' | 'ready' | 'refreshing'
  /** 当前下拉位移（px）。 */
  dy: number
  /** 触发刷新的阈值（px）。 */
  threshold: number
  /** 0..1 归一化进度（圆环/内容露出底边安全距起算 0，到 threshold 正好 1）。 */
  progress: number
}

/** 下拉刷新全局策略（`withPullDownRefresh`）与页面级覆盖共享的字段。 */
export interface PullDownRefreshPolicy {
  /** 默认 `runtime.kitPage.pullDownRefresh.style`（`base` = 内置弹性波浪）。 */
  style?: PullDownRefreshStyle
  /** 触发刷新的下拉距离（px）。 */
  threshold?: number
  /** 自定义指示器位移上限（px），只约束指示器绘制 / 局部坐标系位移。 */
  maxDistance?: number
  /** 整页越界物理上限（px）；不传时纯刷新按刷新停驻点 + max(45% 视口高, 320) 自动推导。 */
  maxOverscroll?: number
  /** 纵向渐变 / 露出画布的显式高度（px）；不传时对齐刷新停驻点（leadingSafeTop + threshold）。 */
  backgroundHeight?: number
  /** 跟手阻尼系数，默认 1（透传 `<MotionScroll damping>`）。 */
  damping?: number
  /**
   * 无导航栏（含首屏顶部未展示导航栏）自定义页的顶部避让模式：`'auto'`（默认，避让状态栏且停驻区收紧到圆环大小）/
   * `'status-bar'`（避让状态栏，停驻 = 状态栏 + threshold）/ `'none'`（不避让，停驻 = threshold）/
   * 显式 px 数值；仅在「`navigationStyle: custom` 且首屏顶部无可见导航栏/顶部区」分支生效
   * （含传了 navBar/scrollFade 但首屏透明层无可见内容的情况）。
   */
  safeTop?: PullDownRefreshSafeTop
  /** 露出区底板背景（纯色 / 明暗双色 / 线性渐变）；不传时有导航栏回落 `--mptk-surface-1`、无导航栏回落 `--mptk-surface-base`。 */
  background?: PullBackground
  /** 兼容字段：仅作二楼底层容器的显式覆盖，不再顶替露出区底板 `background` 或波浪唇边 `waveColor`。 */
  backdropBackground?: PullBackground
  /** 下层波浪唇边（及 `panel` 二楼左下/右下补底小圆角）填充色；不传回落 `--mptk-surface-base`。 */
  waveColor?: ThemedColor
  /** 中间指示器相对固定居中位置的垂直微调（px，正数下移、负数上移），默认 0。 */
  offsetY?: number
  /** 波浪外观（显隐与高度）。 */
  wave?: PullDownRefreshWaveOptions
  /** 默认圆环的大小、粗细与颜色（未传 custom `pulling`/`loading`/`content` 时生效）。 */
  ring?: PullDownRefreshRingOptions
  /** 下拉刷新时序（settleMs / retractMs）。 */
  transition?: PullDownRefreshTransitionOptions
  /** 下拉阶段槽位（底座自动管固定底边距与渐显）。 */
  pulling?: ReactNode
  /** 刷新中槽位（松手进入 refreshing 后显示）。 */
  loading?: ReactNode
  /** 完全接管波浪内部内容与动效的函数槽位（优先级高于 pulling / loading / ring）。 */
  content?: (state: PullDownRefreshWaveState) => ReactNode
  /** 外层指示器全量覆盖（连波浪外轮廓都不要时使用）。 */
  indicator?: ReactNode | ((state: PullDownRefreshIndicatorState) => ReactNode)
  /** 跨过刷新阈值画满正圆时是否轻震一次（`Taro.vibrateShort({ type: 'light' })`），默认 `true`。 */
  haptic?: boolean
  /** 仅状态相位（idle / pulling / ready / refreshing）切换时回调，不随 dy 每帧触发。 */
  onStateChange?: (state: PullDownRefreshWaveState) => void
}

/** runtime.kitPage.pullDownRefresh 的配置形状（可序列化字段）。 */
export interface PullDownRefreshRuntimeDefaults {
  style?: PullDownRefreshStyle
  threshold?: number
  maxDistance?: number
  maxOverscroll?: number | null
  backgroundHeight?: number | null
  safeTop?: PullDownRefreshSafeTop
  damping?: number
  offsetY?: number
  haptic?: boolean
  background?: PullBackground | null
  backdropBackground?: PullBackground | null
  waveColor?: ThemedColor | null
  wave?: PullDownRefreshWaveOptions
  ring?: (Omit<PullDownRefreshRingOptions, 'startOffset'> & { startOffset?: number | null }) | null
  transition?: PullDownRefreshTransitionOptions
}

const NAMED_RING_COLORS: Readonly<Record<string, string>> = {
  brand: 'var(--mptk-business)',
  business: 'var(--mptk-business)',
  primary: 'var(--mptk-business)',
  success: 'var(--mptk-success)',
  warning: 'var(--mptk-warning)',
  danger: 'var(--mptk-danger)',
  blue: 'var(--mptk-control-blue)',
  green: 'var(--mptk-control-green)',
  orange: 'var(--mptk-control-orange)',
  red: 'var(--mptk-control-red)',
}

/** 解析默认圆环颜色：未传跟随品牌色 `--mptk-business`，内置色名映射到语义 token，其余原样透传。 */
export function resolvePullDownRingColor(color?: string): string {
  if (color === undefined) return 'var(--mptk-business)'
  const trimmed = color.trim()
  if (trimmed === '') return 'var(--mptk-business)'
  return NAMED_RING_COLORS[trimmed.toLowerCase()] ?? trimmed
}

/** 语义面 token 的明暗具体色值：与 kit.config.mjs semantic.role 严格同源（SVG fill 不识别 CSS var）。 */
export const SURFACE_TOKEN_COLORS = {
  light: {
    '--mptk-surface-base': '#f2f3f5',
    '--mptk-surface-1': '#fff',
    '--mptk-surface-3': '#e9ecf1',
  },
  dark: {
    '--mptk-surface-base': '#15181c',
    '--mptk-surface-1': '#1f2329',
    '--mptk-surface-3': '#2d333b',
  },
} as const

export type SurfaceTokenColor = keyof typeof SURFACE_TOKEN_COLORS.light

/** 语义面 token 的默认 CSS 表达式（供 backdrop 等 CSS 原生消费）。 */
export const SURFACE_TOKEN_CSS = {
  base: 'var(--mptk-surface-base)',
  surface1: 'var(--mptk-surface-1)',
  surface3: 'var(--mptk-surface-3)',
} as const

/** 把语义 token 解析成具体色值（SVG fill/background-color 等不识别 var() 的场景）。 */
export function resolveSurfaceColor(token: SurfaceTokenColor, dark: boolean): string {
  const table = dark ? SURFACE_TOKEN_COLORS.dark : SURFACE_TOKEN_COLORS.light
  return table[token] ?? table['--mptk-surface-base']
}

function resolveCssColorToken(color: string, dark: boolean): string | undefined {
  const trimmed = color.trim()
  const match = /^var\(\s*(--mptk-surface-(?:base|1|3))\s*\)$/.exec(trimmed)
  if (match === null) return undefined
  return resolveSurfaceColor(match[1] as SurfaceTokenColor, dark)
}

/** 取 CSS 颜色串的具体色值：支持语义 token var(--mptk-surface-*) 与直传色号。 */
export function resolveConcreteColor(color: string, dark: boolean): string | undefined {
  const trimmed = color.trim()
  if (trimmed === '') return undefined
  const token = resolveCssColorToken(trimmed, dark)
  if (token !== undefined) return token
  if (/var\(/.test(trimmed)) return undefined
  return trimmed
}

function pickBackground(background: PullBackground, dark: boolean): string | LinearGradient | undefined {
  if (isThemedMap(background)) {
    return dark ? background.dark : background.light
  }
  return background
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      parts.push(text.slice(start, i))
      start = i + 1
    }
  }
  parts.push(text.slice(start))
  return parts
}

function stripStopPosition(stop: string): string {
  let value = stop.trim()
  for (let i = 0; i < 2; i += 1) {
    value = value.replace(/\s+-?(?:\d*\.\d+|\d+)(?:%|px|rpx|em|rem|deg)?$/i, '').trim()
  }
  return value
}

/** 把 CSS 渐变方向解析为角度（deg）：支持 `to top/right/bottom/left` 与 deg/rad/turn/grad；非法方向返回 null。 */
function parseGradientAngle(angle: string): number | null {
  const value = angle.trim().toLowerCase()
  const dir = /^to\s+(top|right|bottom|left)$/.exec(value)
  if (dir !== null) {
    const map: Record<string, number> = { top: 0, right: 90, bottom: 180, left: 270 }
    return map[dir[1]]
  }
  const numeric = /^([+-]?(?:\d*\.\d+|\d+))(deg|rad|turn|grad)$/.exec(value)
  if (numeric === null) return null
  const amount = Number(numeric[1])
  if (!Number.isFinite(amount)) return null
  const unit = numeric[2]
  if (unit === 'deg') return amount
  if (unit === 'rad') return (amount * 180) / Math.PI
  if (unit === 'turn') return amount * 360
  return amount * 0.9
}

/** 仅正交纵向（0° / 180°）视为纵向渐变；其余角度（含 45° 对角与 190° 这类近似角）按全幅铺满处理。 */
function isVerticalAngle(deg: number): boolean {
  const normalized = ((deg % 360) + 360) % 360
  return Math.abs(normalized) < 1e-6 || Math.abs(normalized - 180) < 1e-6 || Math.abs(normalized - 360) < 1e-6
}

/** 解析 CSS linear-gradient 字符串：返回是否纵向与最后一个色标的具体色值。 */
export function parseCssGradient(value: string, dark: boolean): { vertical: boolean; endColor?: string } | undefined {
  const start = value.indexOf('linear-gradient(')
  if (start < 0) return undefined
  const open = value.indexOf('(', start)
  let depth = 0
  let end = -1
  for (let i = open; i < value.length; i += 1) {
    if (value[i] === '(') depth += 1
    else if (value[i] === ')') {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  if (end < 0) return undefined
  const segments = splitTopLevel(value.slice(open + 1, end)).map((item) => item.trim()).filter(Boolean)
  if (segments.length === 0) return undefined
  const first = segments[0]
  const hasDirection = /^(?:to\s+|[+-]?(?:\d*\.\d+|\d+)(?:deg|rad|turn|grad))/.test(first)
  const stops = hasDirection ? segments.slice(1) : segments
  if (stops.length === 0) return undefined
  const angleDeg = hasDirection ? parseGradientAngle(first) : 180
  const vertical = angleDeg !== null && isVerticalAngle(angleDeg)
  const rawEnd = stripStopPosition(stops[stops.length - 1])
  const resolved = resolveConcreteColor(rawEnd, dark)
  return { vertical, ...(resolved === undefined ? {} : { endColor: resolved }) }
}

/** 取明暗 / 渐变 / 纯色背景的「末色」：纵向渐变用于兜底色与波浪唇边，其它方向返回 undefined。 */
export function resolveGradientEndColor(background: PullBackground | undefined | null, dark: boolean): string | undefined {
  if (background === undefined || background === null) return undefined
  const picked = pickBackground(background, dark)
  if (picked === undefined) return undefined
  if (typeof picked === 'string') {
    if (!isGradientCss(picked)) return undefined
    const parsed = parseCssGradient(picked, dark)
    return parsed?.vertical ? parsed.endColor : undefined
  }
  if (picked.direction !== 'vertical') return undefined
  const last = picked.stops[picked.stops.length - 1]
  if (last === undefined) return undefined
  return resolveConcreteColor(last.color, dark)
}

export function isCssLinearGradient(value: string): boolean {
  return value.includes('linear-gradient(')
}

export function isLinearGradient(value: unknown): value is LinearGradient {
  return isRecord(value) && value.type === 'linear' && Array.isArray(value.stops) && value.stops.length > 0
}

function isThemedMap(value: unknown): value is { light: string | LinearGradient; dark: string | LinearGradient } {
  return isRecord(value) && !isLinearGradient(value) && 'light' in value && 'dark' in value
}

function gradientCss(gradient: LinearGradient): string {
  const angle = gradient.direction === 'vertical' ? '180deg' : '90deg'
  const stops = gradient.stops
    .map((stop) => `${stop.color} ${String(Math.round(Math.max(0, Math.min(1, stop.offset)) * 100))}%`)
    .join(', ')
  return `linear-gradient(${angle}, ${stops})`
}

/** 解析明暗双色：缺省回落 fallback；明暗键取当前主题。 */
export function resolveThemedColor(
  color: ThemedColor | undefined | null,
  dark: boolean,
  fallback?: string,
): string | undefined {
  if (color === undefined || color === null) return fallback
  if (typeof color === 'string') return color
  const picked = dark ? color.dark : color.light
  return picked ?? fallback
}

/** 把统一背景配置解析成可直写 CSS 的 background 值（纯色 / 渐变串 / 明暗双色）。 */
export function resolveBackgroundCss(
  background: PullBackground | undefined | null,
  dark: boolean,
  fallback?: string,
): string {
  if (background === undefined || background === null) return fallback ?? ''
  if (typeof background === 'string') return background
  if (isLinearGradient(background)) return gradientCss(background)
  if (isThemedMap(background)) {
    const picked = dark ? background.dark : background.light
    return resolveBackgroundCss(picked, dark, fallback)
  }
  return fallback ?? ''
}

/** 背景值是否为 CSS 渐变串（含用户直传的 `linear-gradient(...)`）。 */
export function isGradientCss(value: string): boolean {
  return value.includes('gradient(')
}

/** 由背景 CSS 值生成内联样式：渐变走 backgroundImage，纯色走 backgroundColor。 */
export function resolveBackgroundStyle(css: string): CSSProperties {
  if (css === '') return {}
  return isGradientCss(css) ? { backgroundImage: css } : { backgroundColor: css }
}

/** 合并三层下拉刷新配置（页面级 > 应用级策略 > 运行时配置），嵌套对象按字段合并。 */
export function mergePullDownRefreshPolicy(
  page?: PullDownRefreshPolicy | null,
  global?: PullDownRefreshPolicy | null,
  runtime?: PullDownRefreshRuntimeDefaults | null,
): PullDownRefreshPolicy {
  const ringSources = [page?.ring, global?.ring, runtime?.ring]
  const ringSize = pickNumber(...ringSources.map((ring) => ring?.size))
  const ringThickness = pickNumber(...ringSources.map((ring) => ring?.thickness))
  const ringColor = pick(...ringSources.map((ring) => ring?.color))
  const ringStartOffset = pickNumber(...ringSources.map((ring) => ring?.startOffset))
  const ringSpinDuration = pickNumber(...ringSources.map((ring) => ring?.spinDuration))
  const ring = ringSize !== undefined || ringThickness !== undefined || ringColor !== undefined
    || ringStartOffset !== undefined || ringSpinDuration !== undefined
    ? {
        size: ringSize,
        thickness: ringThickness,
        color: ringColor,
        startOffset: ringStartOffset,
        spinDuration: ringSpinDuration,
      }
    : undefined
  const waveSources = [page?.wave, global?.wave, runtime?.wave]
  const waveVisible = pick(...waveSources.map((wave) => wave?.visible))
  const waveHeight = pickNumber(...waveSources.map((wave) => wave?.height))
  const wave = waveVisible !== undefined || waveHeight !== undefined
    ? { visible: waveVisible, height: waveHeight }
    : undefined
  const transitionSources = [page?.transition, global?.transition, runtime?.transition]
  const settleMs = pickNumber(...transitionSources.map((transition) => transition?.settleMs))
  const retractMs = pickNumber(...transitionSources.map((transition) => transition?.retractMs))
  const transition = settleMs !== undefined || retractMs !== undefined
    ? { settleMs, retractMs }
    : undefined
  return {
    style: pick(page?.style, global?.style, runtime?.style),
    threshold: pickNumber(page?.threshold, global?.threshold, runtime?.threshold),
    maxDistance: pickNumber(page?.maxDistance, global?.maxDistance, runtime?.maxDistance),
    maxOverscroll: pickNumber(page?.maxOverscroll, global?.maxOverscroll, runtime?.maxOverscroll),
    backgroundHeight: pickNumber(page?.backgroundHeight, global?.backgroundHeight, runtime?.backgroundHeight),
    safeTop: pick(page?.safeTop, global?.safeTop, runtime?.safeTop),
    damping: pickNumber(page?.damping, global?.damping, runtime?.damping),
    background: pick(page?.background, global?.background, runtime?.background),
    backdropBackground: pick(page?.backdropBackground, global?.backdropBackground, runtime?.backdropBackground),
    waveColor: pick(page?.waveColor, global?.waveColor, runtime?.waveColor),
    offsetY: pickNumber(page?.offsetY, global?.offsetY, runtime?.offsetY),
    wave,
    ring,
    transition,
    pulling: pick(page?.pulling, global?.pulling),
    loading: pick(page?.loading, global?.loading),
    content: pick(page?.content, global?.content),
    indicator: pick(page?.indicator, global?.indicator),
    haptic: pick(page?.haptic, global?.haptic, runtime?.haptic),
    onStateChange: pick(page?.onStateChange, global?.onStateChange),
  }
}

interface PullDownRefreshPolicySlot {
  value: PullDownRefreshPolicy | undefined
}

function policySlot(): PullDownRefreshPolicySlot {
  return createSingleton<PullDownRefreshPolicySlot>('pull-down-refresh-policy', () => ({ value: undefined }))
}

/** 设置或清空应用级下拉刷新默认策略（`withPullDownRefresh` 调用，缺席清理传 undefined）。 */
export function setPullDownRefreshPolicy(policy?: PullDownRefreshPolicy): void {
  policySlot().value = policy
}

/** 读取当前应用级下拉刷新默认策略。 */
export function getPullDownRefreshPolicy(): PullDownRefreshPolicy | undefined {
  return policySlot().value
}

/** 统一背景解析结果：纯刷新与二楼共用同一条「露出区底板 + 波浪唇边」规则。 */
export interface PullBackdropResolution {
  /** 写入 #mptk-backdrop 的 CSS background（纯色 / 渐变 / 语义 token）。 */
  background: string
  /** 纵向渐变的 background-size（横向 / 纯色为空串）。 */
  backgroundSize: string
  /** 纵向渐变超出画布后的兜底 background-color（末色）。 */
  fallbackColor: string
  /** 反转波浪唇边 SVG 的具体填充色（SVG 不识别 CSS var）。 */
  waveColor: string
}

export interface ResolvePullBackdropInput {
  /** 露出区底板背景（pullDownRefresh.background，二楼模式可带 二楼底层容器 兼容覆盖）。 */
  background?: PullBackground | null
  /** 显式波浪唇边色（secondFloor.waveColor > pullDownRefresh.waveColor，优先级最高）。 */
  waveColor?: ThemedColor | null
  hasNavBar: boolean
  dark: boolean
  /** 纵向渐变的可见高度（px）。 */
  gradientHeight: number
}

/** 解析二楼下拉 / 纯刷新共用的底色与波浪唇边色：两层正交，露出区底板与唇边互不劫持。 */
export function resolvePullBackdrop(input: ResolvePullBackdropInput): PullBackdropResolution {
  const { background, dark } = input
  const surfaceBase = resolveSurfaceColor('--mptk-surface-base', dark)
  let backdropCss: string
  let backgroundSize = ''
  let fallbackColor = ''
  if (background === undefined || background === null) {
    backdropCss = input.hasNavBar ? SURFACE_TOKEN_CSS.surface1 : SURFACE_TOKEN_CSS.base
  } else {
    backdropCss = resolveBackgroundCss(background, dark)
    const isCssGradient = typeof background === 'string' && isCssLinearGradient(background)
    const objectGradient = typeof background !== 'string' && isLinearGradient(pickBackground(background, dark) ?? undefined)
    const picked = pickBackground(background, dark)
    const isGradient = isCssGradient || objectGradient || (typeof picked === 'string' && isCssLinearGradient(picked))
    if (isGradient) {
      const vertical = isCssGradient
        ? (parseCssGradient(background as string, dark)?.vertical ?? true)
        : (typeof picked === 'string'
            ? (parseCssGradient(picked, dark)?.vertical ?? true)
            : (isLinearGradient(picked) ? picked.direction === 'vertical' : true))
      if (vertical) {
        backgroundSize = `100% ${String(Math.max(0, Math.round(input.gradientHeight)))}px`
        fallbackColor = resolveGradientEndColor(background, dark) ?? surfaceBase
      } else {
        backgroundSize = '100% 100%'
      }
    }
  }
  const explicit = input.waveColor === undefined || input.waveColor === null
    ? undefined
    : resolveConcreteColor(
        typeof input.waveColor === 'string' ? input.waveColor : (dark ? input.waveColor.dark : input.waveColor.light),
        dark,
      )
  return { background: backdropCss, backgroundSize, fallbackColor, waveColor: explicit ?? surfaceBase }
}

/** 顶部避让与停驻几何的输入（刷新与二楼共用的唯一真源）。 */
export interface PullLeadingGeometryInput {
  /**
   * 首屏顶部实际有可见遮挡（沉浸式导航栏遮罩 / 自绘 header）：内容顶边被顶部固定区遮住，让出整个顶部区。
   * 传了 navBar/scrollFade 但首屏顶部透明层无可见内容时为 false，按无栏 custom 页走 safeTop 分支。
   */
  headerOverlay: boolean
  /** 页面 navigationStyle 是否 custom（插件元数据缺席时回落 navBarProps !== null）。 */
  isCustomNavigation: boolean
  /** 顶部固定区（navBar + header）实测高度（px）；均未传为 0。 */
  topAreaHeight: number
  /** 状态栏高度（px），取自 getSafeAreaSnapshot().statusBar。 */
  statusBarHeight: number
  /** 触发刷新的下拉距离（px，已通过 resolvePositiveNumber 归一）。 */
  refreshThreshold: number
  /** 顶部避让模式，默认 `'auto'`；非法值告警回落 `'auto'`。 */
  safeTop?: PullDownRefreshSafeTop
  /** 默认圆环外径（px），默认 28；`'auto'` 收紧停驻区时使用。 */
  ringSize?: number
  /** 是否自定义指示器（indicator / content / pulling / loading 任一存在）：`'auto'` 不猜自定义节点高度。 */
  hasCustomIndicator?: boolean
  /** 是否开启二楼。 */
  hasSecondFloor?: boolean
  /** 二楼原始阈值（px，保底前）。 */
  secondFloorThreshold?: number
  /** 二楼阈值与刷新触发/停驻点的最小间距（px），默认 48。 */
  secondFloorMinGap?: number
}

/** 顶部避让与停驻几何的输出：`leadingInset` 替代旧 `leadingSafeTop`，触发与停驻解耦。 */
export interface PullLeadingGeometry {
  /** 沉浸式遮挡层高度（px）：headerOverlay 时等于 topAreaHeight，其余分支为 0。 */
  occludedTop: number
  /** 状态栏避让高度（px）：'none' / native / 非沉浸 NavBar 分支为 0。 */
  safeTopInset: number
  /** 顶部安全起点（px）＝下拉位移计数起点（局部坐标 = rawDy - leadingInset）。 */
  leadingInset: number
  /** 触发刷新的下拉阈值（局部坐标 px）。 */
  triggerThreshold: number
  /** 停驻槽高（px）：PullRefreshSlot 容器与圆环居中共用。 */
  refreshRestHeight: number
  /** 刷新停驻点（原始坐标 px）：松手触发后停驻的位置。 */
  refreshSnap: number
  /** 手势触发点（原始坐标 px）＝ leadingInset + triggerThreshold；阻尼/震动/渐变高度对齐它。 */
  triggerSnap: number
  /** 二楼生效阈值（px，已保底 max(triggerSnap, refreshSnap) + minGap）；未开启二楼为 undefined。 */
  effectiveSecondFloorThreshold?: number
  /** 二楼指示器局部阈值（px）；未开启二楼为 undefined。 */
  secondFloorIndicatorThreshold?: number
}

/**
 * 顶部避让与停驻几何的唯一真源：四类页面（native / 非沉浸 NavBar / 首屏可见遮挡层 / 无可见顶栏 custom）正交隔离，
 * 无可见顶栏 custom 页（无 NavBar，或 navBar/scrollFade 首屏透明层无可见内容）按 `safeTop` 解耦「手势触发点」与「刷新停驻点」——
 * 触发距离不随避让漂移，停驻区在默认圆环下收紧到圆环大小（不随大 `threshold` 膨胀），自定义指示器与旧行为完全兼容。
 */
export function resolvePullLeadingGeometry(input: PullLeadingGeometryInput): PullLeadingGeometry {
  const {
    headerOverlay,
    isCustomNavigation,
    topAreaHeight,
    statusBarHeight,
    refreshThreshold,
    ringSize: rawRingSize,
    hasCustomIndicator = false,
    hasSecondFloor = false,
    secondFloorThreshold,
    secondFloorMinGap = 48,
  } = input
  const ringSize = typeof rawRingSize === 'number' && Number.isFinite(rawRingSize) && rawRingSize > 0
    ? rawRingSize
    : DEFAULT_RING_SIZE
  let safeTopMode: PullDownRefreshSafeTop = 'auto'
  if (input.safeTop === 'auto' || input.safeTop === 'status-bar' || input.safeTop === 'none') {
    safeTopMode = input.safeTop
  } else if (typeof input.safeTop === 'number' && Number.isFinite(input.safeTop) && input.safeTop >= 0) {
    safeTopMode = input.safeTop
  } else if (input.safeTop !== undefined && input.safeTop !== null) {
    console.warn(
      `[mp-taro-kit/kit-page] pullDownRefresh.safeTop 必须是 'auto' / 'status-bar' / 'none' 或 >= 0 的数值，`
      + `收到 ${String(input.safeTop)}，已回落 'auto'`,
    )
  }

  const finalize = (
    leadingInset: number,
    refreshRestHeight: number,
    triggerThreshold: number,
    refreshExtra: number,
    occludedTop: number,
    safeTopInset: number,
  ): PullLeadingGeometry => {
    const triggerSnap = leadingInset + triggerThreshold
    const refreshSnap = leadingInset + refreshExtra
    const maxSnap = Math.max(triggerSnap, refreshSnap)
    const effectiveSecondFloorThreshold = hasSecondFloor && secondFloorThreshold !== undefined
      ? Math.max(secondFloorThreshold, maxSnap + secondFloorMinGap)
      : undefined
    return {
      occludedTop,
      safeTopInset,
      leadingInset,
      triggerThreshold,
      refreshRestHeight,
      refreshSnap,
      triggerSnap,
      ...(effectiveSecondFloorThreshold === undefined ? {} : {
        effectiveSecondFloorThreshold,
        secondFloorIndicatorThreshold: Math.max(effectiveSecondFloorThreshold - leadingInset, 0),
      }),
    }
  }

  // 沉浸式遮罩 / native / 非沉浸 NavBar：让出量只按遮挡高度计，停驻点 = 让出 + threshold（旧行为）。
  if (headerOverlay) {
    return finalize(topAreaHeight, Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT), refreshThreshold, refreshThreshold, topAreaHeight, 0)
  }
  const statusBarGap = Math.max(0, statusBarHeight - topAreaHeight)
  if (!isCustomNavigation || statusBarGap <= 0) {
    return finalize(0, Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT), refreshThreshold, refreshThreshold, 0, 0)
  }

  // 无遮挡 custom 页：safeTop 显式 none / status-bar / number / auto（默认圆环解耦，自定义指示器保旧行为）。
  if (safeTopMode === 'none') {
    return finalize(0, Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT), refreshThreshold, refreshThreshold, 0, 0)
  }
  const inset = typeof safeTopMode === 'number' ? safeTopMode : statusBarGap
  if (safeTopMode === 'status-bar' || hasCustomIndicator) {
    return finalize(inset, Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT), refreshThreshold, refreshThreshold, 0, inset)
  }
  // 'auto' / number + 默认圆环：停驻区收紧到圆环大小（ringSize + 上下呼吸距），不随大 threshold 膨胀。
  let refreshRestHeight = Math.min(refreshThreshold, ringSize + DEFAULT_RING_VERTICAL_PADDING * 2)
  // 圆环放不下时抬升停驻区防压扁；触发阈值同步抬到不高于停驻点（refreshSnap <= triggerSnap 不变量）。
  if (refreshThreshold < ringSize) refreshRestHeight = Math.max(refreshRestHeight, ringSize + DEFAULT_RING_VERTICAL_PADDING + 4)
  const triggerThreshold = Math.max(refreshThreshold, refreshRestHeight)
  return finalize(inset, refreshRestHeight, triggerThreshold, refreshRestHeight, 0, inset)
}
