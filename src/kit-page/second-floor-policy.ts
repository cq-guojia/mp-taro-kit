import type { ReactNode } from 'react'
import { createSingleton } from '../utils/singleton.js'
import { isRecord, pick, pickBoolean, pickNumber } from './policy-merge.js'
import { cssLength, parseCssPx, parseCssRpx } from '../utils/css-length.js'
import type { FrequencyHooks, FrequencyRule } from '../frequency/types.js'
import {
  SECOND_FLOOR_TRANSITION_MS,
  resolveSecondFloorLengthPx,
  resolveSecondFloorPreviewHintEnd,
  resolveSecondFloorPreviewStart,
  type SecondFloorMode,
  type SecondFloorStatus,
} from './second-floor.js'
import type {
  KitPageSecondFloorGuideInterruptReason,
  KitPageSecondFloorGuideOptions,
} from './second-floor-guide-types.js'
import {
  resolveBackgroundCss,
  resolveConcreteColor,
  resolvePullDownRingColor,
  resolveSurfaceColor,
  resolveThemedColor,
  type PullBackground,
  type ThemedColor,
} from './pull-down-policy.js'

/** 二楼预览时机、宽度与透明度曲线。 */
export interface SecondFloorPreviewOptions {
  /** 预览起始下拉距离：number 按 px，string 支持 rpx / px / 视口百分比（%）；默认 '4%'，且钳位 <= threshold - 20。 */
  start?: number | string
  /** 缓慢暗示段结束点：number 按 px，string 支持 rpx / px / 视口百分比（%）；默认 '22%'。 */
  hintEnd?: number | string
  /** 预览最小透明度 0..1，默认 0。 */
  minOpacity?: number
  /** 缓慢暗示段透明度 0..1，默认 0.09。 */
  hintOpacity?: number
  /** 预览最大透明度 0..1，默认 1。 */
  maxOpacity?: number
  /** 预览起始缩放（宽度比例），默认 1（拉开即满宽不缩放）；消费端可传 0~1（如 0.74）实现放大进入。 */
  minScale?: number
  /** 预览最大缩放，默认 1。 */
  maxScale?: number
  /** 引导态透明度 0..1，默认 0.6。 */
  guideOpacity?: number
}

/** 二楼开合与波浪压平时序。 */
export interface SecondFloorTransitionOptions {
  /** 二楼开合与引导收回过渡时长（ms），默认 320。 */
  durationMs?: number
  /** 开合缓动曲线，默认 'cubic-bezier(0.22, 0.61, 0.36, 1)'。 */
  easing?: string
  /** 展开时波浪压平收没动画时长（ms），默认 340。 */
  waveFlattenMs?: number
}

/** 关闭按钮外观槽位。 */
export interface SecondFloorCloseButtonOptions {
  /** 完全自定义关闭按钮内容；入参 close 为关闭二楼回调。 */
  render?: (close: () => void) => ReactNode
  /** 默认关闭小叉尺寸（px），默认 28。 */
  iconSize?: number
  /** 把手底部位置：number 按 750 稿 rpx，string 原样透传。 */
  bottom?: number | string
  /** 关闭提示文案，覆盖顶层 closeText。 */
  text?: string
}

/** 手动拉二楼指示器的渲染状态。 */
export interface SecondFloorIndicatorState {
  status: SecondFloorStatus
  ready: boolean
  dy: number
  threshold: number
  progress: number
}

/** 二楼状态相位切换通知载荷。 */
export interface SecondFloorStateSnapshot {
  status: SecondFloorStatus
  dy: number
  threshold: number
  progress: number
}

/** 应用级 / 运行时可预置的引导通用外观与时序（页面级再传 id 或 handle）。 */
export interface SecondFloorGuideCommonOptions extends FrequencyHooks {
  delayMs?: number
  offset?: number | string
  duration?: number
  indicator?: ReactNode | false
  stopOnOpen?: boolean
  rule?: FrequencyRule
  onInterrupt?: (reason: KitPageSecondFloorGuideInterruptReason) => void
}

/** 二楼全局策略（`withSecondFloor`）与页面级覆盖共享的字段（不含页面内容与生命周期回调）。 */
export interface SecondFloorPolicy {
  mode?: SecondFloorMode
  height?: number | string
  threshold?: number
  closeThreshold?: number
  scrollEnabled?: boolean
  /** 保留兼容键（`<MotionScroll>` 统一停驻展开，不再映射原生 refresher 属性）。 */
  pinned?: boolean
  /** 保留兼容键（二楼阈值由 `threshold` 决定）。 */
  readyText?: string
  closeText?: string
  hideNavBar?: boolean
  showCloseButton?: boolean
  haptic?: boolean
  preview?: SecondFloorPreviewOptions
  panelRadius?: number | string
  panelCornerBackground?: ThemedColor | null
  background?: PullBackground
  backdropBackground?: PullBackground
  waveColor?: ThemedColor
  indicator?: ReactNode | ((state: SecondFloorIndicatorState) => ReactNode)
  indicatorOffsetY?: number
  indicatorColor?: ThemedColor
  indicatorActiveColor?: ThemedColor
  indicatorStartOffset?: number
  indicatorFadeRange?: number
  switchRange?: number
  damping?: number
  closeButton?: boolean | SecondFloorCloseButtonOptions
  transition?: SecondFloorTransitionOptions
  guide?: SecondFloorGuideCommonOptions
  onStateChange?: (state: SecondFloorStateSnapshot) => void
}

/** runtime.kitPage.secondFloor 的配置形状（可序列化字段）。 */
export interface SecondFloorRuntimeDefaults {
  threshold?: number | null
  closeThreshold?: number
  scrollEnabled?: boolean
  pinned?: boolean
  hideNavBar?: boolean
  haptic?: boolean
  damping?: number
  panelRadius?: number | string
  panelCornerBackground?: ThemedColor | null
  background?: PullBackground | null
  backdropBackground?: PullBackground | null
  waveColor?: ThemedColor | null
  indicatorOffsetY?: number
  indicatorColor?: ThemedColor | null
  indicatorActiveColor?: ThemedColor | null
  indicatorStartOffset?: number | null
  indicatorFadeRange?: number
  switchRange?: number
  closeButton?: boolean | { iconSize?: number; bottom?: number | string | null; text?: string | null } | null
  preview?: SecondFloorPreviewOptions
  transition?: SecondFloorTransitionOptions
  guide?: SecondFloorGuideCommonOptions | null
  closeText?: string
  showCloseButton?: boolean
}

export const SECOND_FLOOR_DEFAULT_INDICATOR_OFFSET_Y = 26
export const SECOND_FLOOR_DEFAULT_INDICATOR_FADE_RANGE = 40
export const SECOND_FLOOR_DEFAULT_PANEL_RADIUS = 'var(--mptk-radius-lg)'
export const SECOND_FLOOR_DEFAULT_PANEL_CORNER_BG = 'var(--mptk-surface-base)'
export const SECOND_FLOOR_DEFAULT_BACKGROUND = 'var(--mptk-surface-3)'
export const SECOND_FLOOR_DEFAULT_INDICATOR_COLOR_LIGHT = '#8c96a6'
export const SECOND_FLOOR_DEFAULT_INDICATOR_COLOR_DARK = '#9ba3af'
export const SECOND_FLOOR_DEFAULT_TRANSITION_DURATION_MS = SECOND_FLOOR_TRANSITION_MS
export const SECOND_FLOOR_DEFAULT_EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)'
export const SECOND_FLOOR_DEFAULT_WAVE_FLATTEN_MS = 340

export const SECOND_FLOOR_PREVIEW_DEFAULTS = {
  start: '4%',
  hintEnd: '22%',
  minOpacity: 0,
  hintOpacity: 0.09,
  maxOpacity: 1,
  minScale: 1,
  maxScale: 1,
  guideOpacity: 0.6,
} as const

/** 解析预览时机与透明度曲线为具体 px / 数值。 */
export function resolveSecondFloorPreviewConfig(
  preview: SecondFloorPreviewOptions | undefined,
  viewportHeight: number,
  threshold: number,
): {
  previewStart: number
  hintEnd: number
  minOpacity: number
  hintOpacity: number
  maxOpacity: number
  minScale: number
  maxScale: number
  guideOpacity: number
} {
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 750
  const defaultStart = resolveSecondFloorPreviewStart(0, threshold, safeViewport)
  const rawStart = resolveSecondFloorLengthPx(
    preview?.start ?? SECOND_FLOOR_PREVIEW_DEFAULTS.start,
    safeViewport,
    defaultStart,
  )
  const previewStart = threshold > 0 ? Math.max(0, Math.min(rawStart, threshold - 20)) : Math.max(0, rawStart)
  const hintEnd = resolveSecondFloorLengthPx(
    preview?.hintEnd ?? SECOND_FLOOR_PREVIEW_DEFAULTS.hintEnd,
    safeViewport,
    resolveSecondFloorPreviewHintEnd(safeViewport),
  )
  const clampUnit = (value: number | undefined, fallback: number): number => (
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(value, 1)) : fallback
  )
  const scale = (value: number | undefined, fallback: number): number => (
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
  )
  return {
    previewStart,
    hintEnd,
    minOpacity: clampUnit(preview?.minOpacity, SECOND_FLOOR_PREVIEW_DEFAULTS.minOpacity),
    hintOpacity: clampUnit(preview?.hintOpacity, SECOND_FLOOR_PREVIEW_DEFAULTS.hintOpacity),
    maxOpacity: clampUnit(preview?.maxOpacity, SECOND_FLOOR_PREVIEW_DEFAULTS.maxOpacity),
    minScale: scale(preview?.minScale, SECOND_FLOOR_PREVIEW_DEFAULTS.minScale),
    maxScale: scale(preview?.maxScale, SECOND_FLOOR_PREVIEW_DEFAULTS.maxScale),
    guideOpacity: clampUnit(preview?.guideOpacity, SECOND_FLOOR_PREVIEW_DEFAULTS.guideOpacity),
  }
}

/** 解析二楼开合时序，非法值回落默认。 */
export function resolveSecondFloorTransition(transition: SecondFloorTransitionOptions | undefined): {
  durationMs: number
  easing: string
  waveFlattenMs: number
} {
  const duration = transition?.durationMs
  const flatten = transition?.waveFlattenMs
  const easing = transition?.easing
  return {
    durationMs: typeof duration === 'number' && Number.isFinite(duration) && duration > 0
      ? duration
      : SECOND_FLOOR_DEFAULT_TRANSITION_DURATION_MS,
    easing: typeof easing === 'string' && easing.trim() !== '' ? easing.trim() : SECOND_FLOOR_DEFAULT_EASING,
    waveFlattenMs: typeof flatten === 'number' && Number.isFinite(flatten) && flatten >= 0
      ? flatten
      : SECOND_FLOOR_DEFAULT_WAVE_FLATTEN_MS,
  }
}

/** 解析 panel 模式底部局部圆角 CSS 长度（number 按 750 稿 rpx；string 原样透传）。 */
export function resolveSecondFloorPanelRadius(panelRadius: number | string | undefined): string {
  if (panelRadius === undefined) return SECOND_FLOOR_DEFAULT_PANEL_RADIUS
  return cssLength(panelRadius).trim() || SECOND_FLOOR_DEFAULT_PANEL_RADIUS
}

/** 判断解析后的圆角是否为 0（0 / 0px / 0rpx / 0%），为 0 时跳过补底遮挡条。 */
export function isZeroSecondFloorRadius(radius: string): boolean {
  const trimmed = radius.trim()
  if (/^0(?:\.0+)?(?:px|rpx|%|rem|em)?$/.test(trimmed)) return true
  const px = parseCssPx(trimmed)
  if (px !== null) return px === 0
  const rpx = parseCssRpx(trimmed)
  return rpx !== null && rpx === 0
}

/** 解析关闭按钮配置：closeButton 优先并合并顶层 showCloseButton / closeText。 */
export function resolveSecondFloorCloseButton(input: {
  showCloseButton?: boolean
  closeText?: string
  closeButton?: boolean | SecondFloorCloseButtonOptions
  runtime?: boolean | { iconSize?: number; bottom?: number | string | null; text?: string | null } | null
}): {
  enabled: boolean
  render?: (close: () => void) => ReactNode
  iconSize: number
  bottom?: string
  text: string
} {
  const { closeButton } = input
  const runtime = isRecord(input.runtime) ? input.runtime : undefined
  const enabled = closeButton === false
    ? false
    : closeButton === true
      ? true
      : (input.showCloseButton ?? true)
  const object = isRecord(closeButton) ? closeButton as SecondFloorCloseButtonOptions : undefined
  const iconSizeRaw = pickNumber(object?.iconSize, runtime?.iconSize)
  const bottomRaw = pick(object?.bottom, runtime?.bottom)
  return {
    enabled,
    render: object?.render,
    iconSize: iconSizeRaw !== undefined && iconSizeRaw > 0 ? iconSizeRaw : 28,
    bottom: bottomRaw === undefined ? undefined : cssLength(bottomRaw),
    text: pick(object?.text, input.closeText, runtime?.text) ?? '点击或上滑返回',
  }
}

/** 解析二楼指示器未就绪 / 就绪态颜色。 */
export function resolveSecondFloorIndicatorColors(input: {
  indicatorColor?: ThemedColor | null
  indicatorActiveColor?: ThemedColor | null
  ringColor?: string
  dark: boolean
}): { muted: string; active: string } {
  const { indicatorColor, indicatorActiveColor, ringColor, dark } = input
  const mutedFallback = dark ? SECOND_FLOOR_DEFAULT_INDICATOR_COLOR_DARK : SECOND_FLOOR_DEFAULT_INDICATOR_COLOR_LIGHT
  return {
    muted: resolveThemedColor(indicatorColor, dark, mutedFallback) ?? mutedFallback,
    active: resolveThemedColor(indicatorActiveColor, dark, resolvePullDownRingColor(ringColor))
      ?? resolvePullDownRingColor(ringColor),
  }
}

/** 解析二楼展开 / 收起底色。 */
export function resolveSecondFloorBackgroundCss(
  background: PullBackground | undefined | null,
  dark: boolean,
): string {
  return resolveBackgroundCss(background, dark, SECOND_FLOOR_DEFAULT_BACKGROUND)
}

/** 解析 panel 补底遮挡条底色：显式 panelCornerBackground > fallbackColor（通常为波浪唇边色）> 语义页面底色。 */
export function resolveSecondFloorPanelCornerColor(
  panelCornerBackground: ThemedColor | null | undefined,
  dark: boolean,
  fallbackColor?: ThemedColor | null,
): string {
  const fallback = resolveThemedColor(fallbackColor, dark, SECOND_FLOOR_DEFAULT_PANEL_CORNER_BG)
    ?? SECOND_FLOOR_DEFAULT_PANEL_CORNER_BG
  return resolveThemedColor(panelCornerBackground, dark, fallback) ?? fallback
}

/** 解析二楼反转波浪 SVG 填充色（默认跟随页面底色）。 */
export function resolveSecondFloorWaveColor(waveColor: ThemedColor | null | undefined, dark: boolean): string {
  const fallback = resolveSurfaceColor('--mptk-surface-base', dark)
  const resolved = resolveThemedColor(waveColor, dark, fallback) ?? fallback
  return resolveConcreteColor(resolved, dark) ?? fallback
}

function mergeDefined<T extends object>(...sources: readonly (T | null | undefined)[]): T {
  const out: Record<string, unknown> = {}
  for (const source of sources) {
    if (!isRecord(source)) continue
    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined) out[key] = value
    }
  }
  return out as T
}

/** 合并三层二楼配置（页面级 > 应用级策略 > 运行时配置），嵌套对象按字段合并。 */
export function mergeSecondFloorPolicy(
  page?: SecondFloorPolicy | null,
  global?: SecondFloorPolicy | null,
  runtime?: SecondFloorRuntimeDefaults | null,
): SecondFloorPolicy {
  const previewSources = [page?.preview, global?.preview, runtime?.preview]
  const previewKeys: (keyof SecondFloorPreviewOptions)[] = [
    'start', 'hintEnd', 'minOpacity', 'hintOpacity', 'maxOpacity', 'minScale', 'maxScale', 'guideOpacity',
  ]
  const preview: SecondFloorPreviewOptions = {}
  for (const key of previewKeys) {
    const value = pick(...previewSources.map((source) => source?.[key]))
    if (value !== undefined) (preview as Record<string, unknown>)[key] = value
  }
  const transitionSources = [page?.transition, global?.transition, runtime?.transition]
  const transition: SecondFloorTransitionOptions = {}
  for (const key of ['durationMs', 'easing', 'waveFlattenMs'] as const) {
    const value = pick(...transitionSources.map((source) => source?.[key]))
    if (value !== undefined) (transition as Record<string, unknown>)[key] = value
  }
  const closeButton = mergeCloseButtonObject([page?.closeButton, global?.closeButton, runtime?.closeButton])
  const closeButtonEnabled = pick(
    resolveLayerCloseButtonEnabled(page?.closeButton, page?.showCloseButton),
    resolveLayerCloseButtonEnabled(global?.closeButton, global?.showCloseButton),
    resolveLayerCloseButtonEnabled(runtime?.closeButton, runtime?.showCloseButton),
  )
  const guideLayers = [runtime?.guide, global?.guide, page?.guide]
    .filter((source): source is SecondFloorGuideCommonOptions => isRecord(source) && Object.keys(source).length > 0)
  const guide = guideLayers.length > 0 ? mergeDefined<SecondFloorGuideCommonOptions>(...guideLayers) : undefined
  return {
    mode: pick(page?.mode, global?.mode),
    height: pick(page?.height, global?.height),
    threshold: pickNumber(page?.threshold, global?.threshold, runtime?.threshold),
    closeThreshold: pickNumber(page?.closeThreshold, global?.closeThreshold, runtime?.closeThreshold),
    scrollEnabled: pickBoolean(page?.scrollEnabled, global?.scrollEnabled, runtime?.scrollEnabled),
    pinned: pickBoolean(page?.pinned, global?.pinned, runtime?.pinned),
    readyText: pick(page?.readyText, global?.readyText),
    closeText: pick(page?.closeText, global?.closeText, runtime?.closeText),
    hideNavBar: pickBoolean(page?.hideNavBar, global?.hideNavBar, runtime?.hideNavBar),
    showCloseButton: closeButtonEnabled,
    haptic: pickBoolean(page?.haptic, global?.haptic, runtime?.haptic),
    preview: Object.keys(preview).length > 0 ? preview : undefined,
    panelRadius: pick(page?.panelRadius, global?.panelRadius, runtime?.panelRadius),
    panelCornerBackground: pick(page?.panelCornerBackground, global?.panelCornerBackground, runtime?.panelCornerBackground),
    background: pick(page?.background, global?.background, runtime?.background),
    backdropBackground: pick(page?.backdropBackground, global?.backdropBackground, runtime?.backdropBackground),
    waveColor: pick(page?.waveColor, global?.waveColor, runtime?.waveColor),
    indicator: pick(page?.indicator, global?.indicator),
    indicatorOffsetY: pickNumber(page?.indicatorOffsetY, global?.indicatorOffsetY, runtime?.indicatorOffsetY),
    indicatorColor: pick(page?.indicatorColor, global?.indicatorColor, runtime?.indicatorColor),
    indicatorActiveColor: pick(page?.indicatorActiveColor, global?.indicatorActiveColor, runtime?.indicatorActiveColor),
    indicatorStartOffset: pickNumber(page?.indicatorStartOffset, global?.indicatorStartOffset, runtime?.indicatorStartOffset),
    indicatorFadeRange: pickNumber(page?.indicatorFadeRange, global?.indicatorFadeRange, runtime?.indicatorFadeRange),
    switchRange: pickNumber(page?.switchRange, global?.switchRange, runtime?.switchRange),
    damping: pickNumber(page?.damping, global?.damping, runtime?.damping),
    closeButton,
    transition: Object.keys(transition).length > 0 ? transition : undefined,
    guide,
    onStateChange: pick(page?.onStateChange, global?.onStateChange),
  }
}

type CloseButtonLayer = SecondFloorCloseButtonOptions | {
  render?: (close: () => void) => ReactNode
  iconSize?: number
  bottom?: number | string | null
  text?: string | null
}

function resolveLayerCloseButtonEnabled(
  closeButton: boolean | CloseButtonLayer | null | undefined,
  showCloseButton: boolean | undefined,
): boolean | undefined {
  if (typeof closeButton === 'boolean') return closeButton
  if (typeof showCloseButton === 'boolean') return showCloseButton
  return closeButton !== undefined && closeButton !== null ? true : undefined
}

function mergeCloseButtonObject(
  sources: readonly (boolean | CloseButtonLayer | null | undefined)[],
): SecondFloorCloseButtonOptions | undefined {
  const objects = sources.filter((source): source is SecondFloorCloseButtonOptions => isRecord(source))
  if (objects.length === 0) return undefined
  const out: SecondFloorCloseButtonOptions = {}
  for (const key of ['render', 'iconSize', 'bottom', 'text'] as const) {
    const value = pick(...objects.map((object) => object[key]))
    if (value !== undefined) (out as Record<string, unknown>)[key] = value
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** 合并页面级引导与策略 / 运行时预置的通用引导字段（页面级优先，rule 逐键合并）。 */
export function mergeSecondFloorGuideOptions(
  pageGuide: KitPageSecondFloorGuideOptions,
  policyGuide?: SecondFloorGuideCommonOptions | null,
  runtimeGuide?: SecondFloorGuideCommonOptions | null,
): KitPageSecondFloorGuideOptions {
  const merged = mergeDefined<SecondFloorGuideCommonOptions>(
    runtimeGuide ?? undefined,
    policyGuide ?? undefined,
    pageGuide as unknown as SecondFloorGuideCommonOptions,
  )
  if (pageGuide.handle !== undefined) {
    const result = merged as unknown as Record<string, unknown>
    delete result.rule
    delete result.id
    delete result.store
    return result as unknown as KitPageSecondFloorGuideOptions
  }
  const rule = mergeDefined<FrequencyRule>(
    runtimeGuide?.rule,
    policyGuide?.rule,
    pageGuide.rule,
  )
  if (Object.keys(rule).length > 0) merged.rule = rule
  return merged as unknown as KitPageSecondFloorGuideOptions
}

interface SecondFloorPolicySlot {
  value: SecondFloorPolicy | undefined
}

function policySlot(): SecondFloorPolicySlot {
  return createSingleton<SecondFloorPolicySlot>('second-floor-policy', () => ({ value: undefined }))
}

/** 设置或清空应用级二楼默认策略（`withSecondFloor` 调用，缺席清理传 undefined）。 */
export function setSecondFloorPolicy(policy?: SecondFloorPolicy): void {
  policySlot().value = policy
}

/** 读取当前应用级二楼默认策略。 */
export function getSecondFloorPolicy(): SecondFloorPolicy | undefined {
  return policySlot().value
}
