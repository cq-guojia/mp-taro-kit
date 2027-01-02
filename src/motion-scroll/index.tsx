import { createElement, type ReactNode } from 'react'
import { Slot } from '@tarojs/components'
import { motionEventDetail } from '../utils/motion.js'
import { resolveMotionWorklet } from '../utils/renderer.js'

export interface MotionScrollMoveDetail {
  value: number
  progress: number
  delta: number
}

export interface MotionScrollThresholdDetail {
  threshold: number
  direction: 'up' | 'down'
  value: number
}

export interface MotionScrollSettleDetail {
  value: number
  progress: number
  cancelled: boolean
}

export interface MotionScrollDetail {
  scrollTop: number
  scrollLeft: number
  scrollHeight: number
  scrollWidth: number
}

export interface MotionScrollViewportDetail {
  width: number
  height: number
  /** 整舞台（MotionScroll 根节点）高度；custom 模式滚区被顶部留白缩减时与 height 不同。 */
  stageHeight: number
}

export interface MotionScrollHeaderStateDetail {
  scrolled: boolean
}

export interface MotionScrollHeaderTapDetail {
  layer: 'base' | 'scrolled'
}

export interface MotionScrollProps {
  /** 滚动模式：flow（默认，普通流视口）/ custom（scroll-view type="custom" 直接子节点）。挂载期不可变。 */
  scrollMode?: 'flow' | 'custom'
  scrollY?: boolean
  bounces?: boolean
  showScrollbar?: boolean
  lowerThreshold?: number
  overscrollTopMax?: number
  overscrollBottomMax?: number
  /** 软上限（px）：阈值内 1:1 跟手，越界后橡胶阻尼渐近逼近 overscrollTopMax。 */
  softMax?: number | null
  damping?: number
  snapPoints?: number[] | string
  activeSnap?: number | null
  snapDuration?: number
  thresholds?: number[] | string
  progressMax?: number
  scrollToTopToken?: string | number | null
  scrollDuration?: number
  disabled?: boolean
  /** 原生 scroll-view 的 enable-back-to-top：iOS 点状态栏 / 安卓双击标题栏回顶；仅 WebView 平台生效，Skyline 未支持。 */
  enableBackToTop?: boolean
  /** 一楼展开让位后放行事件到底层 backdrop 槽（如二楼交互与滚动）。 */
  backdropInteractive?: boolean
  /** 直接铺在原生 backdrop 容器上的 CSS background，避免 Taro slot 包装层塌高。 */
  backdropBackground?: string
  /** 渐变图层的 background-size（如 `100% 59px`），纯色忽略。 */
  backdropBackgroundSize?: string
  /** 渐变未覆盖区域的兜底 background-color（纵向渐变末色）。 */
  backdropFallbackColor?: string
  /** 顶部固定区联动方式：none 不动 / collapse 进二楼时整条收起。 */
  headerOffsetMode?: 'none' | 'collapse'
  /** 顶部固定区实测高度（px），决定 leading 锚点与内容顶距。 */
  headerHeight?: number
  /** collapse 模式下是否收起顶部固定区。 */
  headerCollapsed?: boolean
  /** 轨道停驻与顶栏收起的统一缓动（CSS cubic-bezier）。 */
  snapEasing?: string
  /** 顶部固定区浮于内容之上：内容从 y=0 起排布、不写 padding-top。 */
  headerOverlay?: boolean
  /** 顶部固定区滚动渐显通道（背景 + base / scrolled 双层）。 */
  headerFadeEnabled?: boolean
  /** 开始渐显的滚动距离（px）。 */
  headerFadeStart?: number
  /** 完全不透明遮盖内容的滚动距离（px）。 */
  headerFadeEnd?: number
  /** overlay：base 保持 1；crossfade：base 淡出，scrolled 淡入。 */
  headerFadeMode?: 'overlay' | 'crossfade'
  /** 渐显背景色（由上层按明暗解析为具体色串）。 */
  headerBgColor?: string
  /** 渐显完全覆盖时的底部 hairline 色。 */
  headerBorderColor?: string
  className?: string
  style?: string | Record<string, string | number>
  id?: string
  children?: ReactNode
  /** 位于位移视口之前的物理底层，透过顶部拉出的缝隙自然露出。 */
  backdrop?: ReactNode
  leading?: ReactNode
  /** 脱离滚动流的顶部固定区，由 UI 线程统一驱动位移。 */
  header?: ReactNode
  /** 顶部固定区的透明初始态层。 */
  headerBase?: ReactNode
  /** 顶部固定区的实底滚动态层。 */
  headerScrolled?: ReactNode
  overlay?: ReactNode
  onMove?: (detail: MotionScrollMoveDetail) => void
  onThreshold?: (detail: MotionScrollThresholdDetail) => void
  onSettle?: (detail: MotionScrollSettleDetail) => void
  onScroll?: (detail: MotionScrollDetail) => void
  onReachbottom?: (detail: { direction: string }) => void
  onViewport?: (detail: MotionScrollViewportDetail) => void
  onHeaderstatechange?: (detail: MotionScrollHeaderStateDetail) => void
  onHeadertap?: (detail: MotionScrollHeaderTapDetail) => void
}

/**
 * 滚动联动容器：内部闭环 ScrollView + VerticalDrag 手势协商与 worklet:onscrollupdate，
 * backdrop / leading / overlay 具名槽与默认内容槽；WebView 自动降级同一套事件载荷。
 */
export function MotionScroll({
  onMove,
  onThreshold,
  onSettle,
  onScroll,
  onReachbottom,
  onViewport,
  onHeaderstatechange,
  onHeadertap,
  backdrop,
  leading,
  header,
  headerBase,
  headerScrolled,
  overlay,
  children,
  ...props
}: MotionScrollProps) {
  // custom 模式按首帧引擎判定直接选无分支切换的外壳，避免挂载后 setData 切分支重建含 slot 的 scroll-view。
  const tag = props.scrollMode === 'custom'
    ? (resolveMotionWorklet() ? 'mptk-motion-scroll-custom' : 'mptk-motion-scroll-custom-fallback')
    : 'mptk-motion-scroll'
  return createElement(
    tag,
    {
      ...props,
      onMove: onMove ? (event: unknown) => onMove(motionEventDetail<MotionScrollMoveDetail>(event)) : undefined,
      onThreshold: onThreshold ? (event: unknown) => onThreshold(motionEventDetail<MotionScrollThresholdDetail>(event)) : undefined,
      onSettle: onSettle ? (event: unknown) => onSettle(motionEventDetail<MotionScrollSettleDetail>(event)) : undefined,
      onScroll: onScroll ? (event: unknown) => onScroll(motionEventDetail<MotionScrollDetail>(event)) : undefined,
      onReachbottom: onReachbottom ? (event: unknown) => onReachbottom(motionEventDetail<{ direction: string }>(event)) : undefined,
      onViewport: onViewport ? (event: unknown) => onViewport(motionEventDetail<MotionScrollViewportDetail>(event)) : undefined,
      onHeaderstatechange: onHeaderstatechange
        ? (event: unknown) => onHeaderstatechange(motionEventDetail<MotionScrollHeaderStateDetail>(event))
        : undefined,
      onHeadertap: onHeadertap
        ? (event: unknown) => onHeadertap(motionEventDetail<MotionScrollHeaderTapDetail>(event))
        : undefined,
    },
    backdrop === undefined ? null : createElement(Slot, { name: 'backdrop' }, backdrop),
    leading === undefined ? null : createElement(Slot, { name: 'leading' }, leading),
    headerBase === undefined ? null : createElement(Slot, { name: 'header-base' }, headerBase),
    headerScrolled === undefined ? null : createElement(Slot, { name: 'header-scrolled' }, headerScrolled),
    header === undefined ? null : createElement(Slot, { name: 'header' }, header),
    children,
    overlay === undefined ? null : createElement(Slot, { name: 'overlay' }, overlay),
  )
}
