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
  /** 整页越界物理上限（px）；不传时纯刷新按安全区 + maxDistance / 视口 32% 自动推导。 */
  maxOverscroll?: number
  /** 纵向渐变 / 露出画布的显式高度（px）；不传时对齐刷新停驻点（leadingSafeTop + threshold）。 */
  backgroundHeight?: number
  /** 跟手阻尼系数，默认 1（透传 `<MotionScroll damping>`）。 */
  damping?: number
  /** 波浪与顶部出血区背景；不传时有导航栏自动跟随导航栏底色，无导航栏用对比灰。 */
  background?: PullBackground
  /** 纯刷新模式下拉开露出的页面底色；不传时回落主题默认底色。 */
  backdropBackground?: PullBackground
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
  damping?: number
  offsetY?: number
  haptic?: boolean
  background?: PullBackground | null
  backdropBackground?: PullBackground | null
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

/** 取背景（纯色 / 渐变 / 明暗）对应的单个具体色值（渐变取末色）。 */
function resolveBackgroundConcreteColor(background: PullBackground, dark: boolean): string | undefined {
  const picked = pickBackground(background, dark)
  if (picked === undefined) return undefined
  if (typeof picked === 'string') {
    if (isGradientCss(picked)) return parseCssGradient(picked, dark)?.endColor
    return resolveConcreteColor(picked, dark)
  }
  const last = picked.stops[picked.stops.length - 1]
  return last === undefined ? undefined : resolveConcreteColor(last.color, dark)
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
    damping: pickNumber(page?.damping, global?.damping, runtime?.damping),
    background: pick(page?.background, global?.background, runtime?.background),
    backdropBackground: pick(page?.backdropBackground, global?.backdropBackground, runtime?.backdropBackground),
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
  /** 下拉露出区背景（pullDownRefresh.background）。 */
  background?: PullBackground | null
  /** 露出区 / 波浪唇边显式背景（pullDownRefresh.backdropBackground 或二楼同名项）。 */
  backdropBackground?: PullBackground | null
  /** 显式波浪填充色（secondFloor.waveColor，优先级最高）。 */
  waveColor?: ThemedColor | null
  hasNavBar: boolean
  dark: boolean
  /** 纵向渐变的可见高度（px）。 */
  gradientHeight: number
}

/** 解析二楼下拉 / 纯刷新共用的底色与波浪唇边色：单一入口，不做模式分叉。 */
export function resolvePullBackdrop(input: ResolvePullBackdropInput): PullBackdropResolution {
  const { background, backdropBackground, dark } = input
  const surfaceBase = resolveSurfaceColor('--mptk-surface-base', dark)
  const exposed = background ?? backdropBackground
  let backdropCss: string
  let backgroundSize = ''
  let fallbackColor = ''
  if (exposed === undefined || exposed === null) {
    backdropCss = input.hasNavBar ? SURFACE_TOKEN_CSS.surface1 : SURFACE_TOKEN_CSS.base
  } else {
    backdropCss = resolveBackgroundCss(exposed, dark)
    const isCssGradient = typeof exposed === 'string' && isCssLinearGradient(exposed)
    const objectGradient = typeof exposed !== 'string' && isLinearGradient(pickBackground(exposed, dark) ?? undefined)
    const picked = pickBackground(exposed, dark)
    const isGradient = isCssGradient || objectGradient || (typeof picked === 'string' && isCssLinearGradient(picked))
    if (isGradient) {
      const vertical = isCssGradient
        ? (parseCssGradient(exposed as string, dark)?.vertical ?? true)
        : (typeof picked === 'string'
            ? (parseCssGradient(picked, dark)?.vertical ?? true)
            : (isLinearGradient(picked) ? picked.direction === 'vertical' : true))
      if (vertical) {
        backgroundSize = `100% ${String(Math.max(0, Math.round(input.gradientHeight)))}px`
        fallbackColor = resolveGradientEndColor(exposed, dark) ?? surfaceBase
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
  let waveColor: string
  if (explicit !== undefined) {
    waveColor = explicit
  } else if (backdropBackground !== undefined && backdropBackground !== null) {
    waveColor = resolveBackgroundConcreteColor(backdropBackground, dark) ?? surfaceBase
  } else if (background !== undefined && background !== null) {
    waveColor = resolveGradientEndColor(background, dark) ?? surfaceBase
  } else {
    waveColor = surfaceBase
  }
  return { background: backdropCss, backgroundSize, fallbackColor, waveColor }
}
