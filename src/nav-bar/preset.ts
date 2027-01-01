import type { ReactNode } from 'react'
import { createSingleton } from '../utils/singleton.js'
import type { NavBarHomeOptions } from './home.js'
import type { NavBarMenuButton, NavBarProps } from './NavBar.js'

/**
 * 开放声明合并：消费方可 `declare module 'mp-taro-kit/nav-bar'` 扩充 `NavBarPresetMap`，
 * 未声明时 `NavBarPresetName` 退化为任意 `string`（零运行时成本）。
 */
// biome-ignore lint/suspicious/noEmptyInterface: 消费方用 declare module 往里补档案名，库内必须保持空
export interface NavBarPresetMap {}

export type NavBarPresetName = keyof NavBarPresetMap extends never
  ? string
  : keyof NavBarPresetMap & string

export type NavBarScrollFadeMode = 'overlay' | 'crossfade'

export interface NavBarScrollFadeOptions {
  /** 开始渐显的滚动距离；750 稿数字，或 'Npx' / 'Nrpx' / 'N%'（默认 80） */
  start?: number | string
  /** 完全不透明遮盖内容的滚动距离；口径同 start（默认 280） */
  end?: number | string
  /** overlay：背景与标题/scrolled 层渐显，base 保持 1；crossfade：base 淡出，背景与 scrolled 淡入 */
  mode?: NavBarScrollFadeMode
  /** 完全显现时的背景色，支持 { light, dark }；未传时跟随主题 var(--mptk-surface-1) */
  background?: string | { light: string; dark: string }
  /** 完全显现时是否显示底部 hairline 分隔线 */
  borderBottom?: boolean
  /** 滚动状态跨越阈值边沿回调（仅翻转时触发一次，不逐帧调用） */
  onStateChange?: (scrolled: boolean) => void
}

export interface NavBarSlotContext {
  statusBarHeight: number
  navbarHeight: number
  totalHeight: number
  menuButton: NavBarMenuButton
  /** 避让右侧微信胶囊后的可用水平宽度（px）；缺 menuButton.left 时按安全兜底计算 */
  availableWidth: number
  route: string
  stack: readonly string[]
  leftAction: 'back' | 'home' | 'none'
  scrolled: boolean
  /** 槽位内交互元素（按钮等）点击时调用：停止冒泡并清空导航栏双击计时，不误触回顶也不与外层点击拼成双击。 */
  suppressBackToTopTap: (event?: { stopPropagation?: () => void }) => void
}

export type NavBarSlot = ReactNode | ((ctx: NavBarSlotContext) => ReactNode)

export interface NavBarPreset extends NavBarHomeOptions {
  extends?: NavBarPresetName
  title?: ReactNode
  titleIcon?: ReactNode
  align?: 'center' | 'left' | 'right'
  left?: NavBarSlot
  center?: NavBarSlot
  right?: NavBarSlot
  scrolledTitle?: ReactNode
  scrolledLeft?: NavBarSlot
  scrolledCenter?: NavBarSlot
  scrolledRight?: NavBarSlot
  immersed?: boolean
  scrollFade?: boolean | NavBarScrollFadeOptions
  /**
   * 内容区在胶囊行基准高度之下额外向下加高的高度（px，默认 0）。
   * 顶部始终贴齐 statusBarHeight，只向下扩展；内置返回键 / 首页键 / 默认标题仍按胶囊行居中，
   * 自定义槽位（left / center / right 及 scrolled*）占满加高后的内容区，
   * 真实高度从 `NavBarSlotContext.navbarHeight` / `totalHeight` 读取。
   */
  extraHeight?: number
  showBack?: boolean
  backIcon?: ReactNode
  onBack?: () => void
  /** 双击导航栏非按钮区域触发回顶，默认 `true`；`false` 关闭。需配合 `onBackToTop` 才产生动作。 */
  enableBackToTop?: boolean
  /** 双击导航栏触发回顶的回调；`KitPage` 自动接管滚动回顶。 */
  onBackToTop?: () => void
  onScrollStateChange?: (scrolled: boolean) => void
  className?: string
}

export const NAV_BAR_SCROLL_FADE_DEFAULTS = {
  start: 80,
  end: 280,
  mode: 'overlay' as const,
}

/**
 * `extraHeight` 归一化的单一真源（NavBar 与 KitPage 共用，禁止各写一套）：
 * 有限正数按原值生效；未传返回 0；负数或非有限数告警后按 0 处理。
 */
export function resolveNavBarExtraHeight(value: number | undefined): number {
  if (value === undefined) return 0
  if (!Number.isFinite(value) || value < 0) {
    console.warn(`[mp-taro-kit/nav-bar] extraHeight 必须为非负有限数（px），已按 0 处理：${String(value)}`)
    return 0
  }
  return value
}

interface PresetSlot {
  presets: Readonly<Record<string, NavBarPreset>>
}

function slot(): PresetSlot {
  return createSingleton<PresetSlot>('nav-bar-presets', () => ({ presets: {} }))
}

/** app 入口一次注入若干命名档案；不传或传 undefined 清空。 */
export function setNavBarPresets(presets?: Record<string, NavBarPreset>): void {
  slot().presets = presets ?? {}
}

export function getNavBarPresets(): Readonly<Record<string, NavBarPreset>> {
  return slot().presets
}

function warn(message: string): void {
  console.warn(`[mp-taro-kit/nav-bar] ${message}`)
}

function assignDefined<T extends Record<string, unknown>>(target: T, source: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) target[key as keyof T] = value as T[keyof T]
  }
}

function collectPresetChain(
  name: NavBarPresetName,
  presets: Readonly<Record<string, NavBarPreset>>,
  visiting: Set<string>,
  chain: NavBarPreset[],
): void {
  if (visiting.has(name)) {
    warn(`档案 extends 循环引用：${[...visiting].join(' -> ')} -> ${name}，已停止展开`)
    return
  }
  const preset = presets[name]
  if (preset === undefined) {
    warn(`未注册的导航栏档案「${String(name)}」，已忽略`)
    return
  }
  visiting.add(name)
  if (preset.extends !== undefined) collectPresetChain(preset.extends, presets, visiting, chain)
  visiting.delete(name)
  chain.push(preset)
}

/**
 * 解析导航栏档案并合并页面覆盖：
 * - `extends` 沿链展开，循环引用 / 未注册名只告警不抛错；
 * - 配置对象字段级合并（`scrollFade`）；`false` 关闭、`true` 重置默认、对象按字段合并；
 * - 回调函数（含 `onScrollStateChange` 与 `scrollFade.onStateChange`）后层直接替换前层，不双执行。
 */
export function resolveNavBarProps<T extends NavBarProps>(props: T, presets: Readonly<Record<string, NavBarPreset>>): T {
  const chain: NavBarPreset[] = []
  if (props.preset !== undefined) collectPresetChain(props.preset, presets, new Set(), chain)
  const layers: Array<Record<string, unknown>> = [
    ...chain.map((item) => item as unknown as Record<string, unknown>),
    props as unknown as Record<string, unknown>,
  ]

  const merged: Record<string, unknown> = {}
  let fadeState: Record<string, unknown> | false | undefined
  let fadeCallback: ((scrolled: boolean) => void) | undefined

  for (const layer of layers) {
    for (const [key, value] of Object.entries(layer)) {
      if (key === 'preset' || key === 'extends' || key === 'scrollFade' || key === 'onScrollStateChange') continue
      if (value !== undefined) merged[key] = value
    }
    if (typeof layer.onScrollStateChange === 'function') {
      fadeCallback = layer.onScrollStateChange as (scrolled: boolean) => void
    }
    const fade = layer.scrollFade
    if (fade === false) {
      fadeState = false
    } else if (fade === true) {
      fadeState = {}
    } else if (typeof fade === 'object' && fade !== null) {
      const { onStateChange, ...rest } = fade as NavBarScrollFadeOptions
      if (typeof onStateChange === 'function') fadeCallback = onStateChange
      const base = typeof fadeState === 'object' && fadeState !== null ? fadeState : {}
      const next: Record<string, unknown> = { ...base }
      assignDefined(next, rest as Record<string, unknown>)
      fadeState = next
    }
  }

  if (fadeState === false) {
    merged.scrollFade = false
  } else if (typeof fadeState === 'object') {
    merged.scrollFade = { ...NAV_BAR_SCROLL_FADE_DEFAULTS, ...fadeState }
  }
  if (fadeCallback !== undefined) merged.onScrollStateChange = fadeCallback

  return merged as T
}
