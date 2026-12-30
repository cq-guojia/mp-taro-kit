import type { ReactNode } from 'react'
import { createSingleton } from '../utils/singleton.js'
import type { PullDownRefreshIndicatorState, PullDownRefreshStyle } from './pull-down-refresh.js'

/** 线性渐变色标（offset 范围 0..1）。 */
export interface PullDownRefreshGradientStop {
  offset: number
  color: string
}

/** 波浪线性渐变背景：horizontal 左右逐列像素对齐；vertical 取底边色值无缝承接头部底沿。 */
export interface PullDownRefreshWaveGradient {
  type: 'linear'
  direction: 'horizontal' | 'vertical'
  stops: readonly PullDownRefreshGradientStop[]
}

/** 波浪背景：纯色字符串，或线性渐变配置。 */
export type PullDownRefreshBackground = string | PullDownRefreshWaveGradient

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
  /** 波浪与顶部出血区背景；不传时有导航栏自动跟随导航栏底色，无导航栏用对比灰。 */
  background?: PullDownRefreshBackground
  /** 中间指示器相对固定居中位置的垂直微调（px，正数下移、负数上移），默认 0。 */
  offsetY?: number
  /** 默认圆环的大小、粗细与颜色（未传 custom `pulling`/`loading`/`content` 时生效）。 */
  ring?: PullDownRefreshRingOptions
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
