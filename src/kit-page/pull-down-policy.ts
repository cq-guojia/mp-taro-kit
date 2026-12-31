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
  /** 自定义指示器位移上限（px）。 */
  maxDistance?: number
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

/** 页面底座默认底色（刷新泄露底色 / 二楼反转波浪默认填充）。 */
export const PAGE_BASE_BG_LIGHT = '#f2f3f5'
export const PAGE_BASE_BG_DARK = '#15181c'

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
