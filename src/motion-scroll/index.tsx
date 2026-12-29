import { createElement, type ReactNode } from 'react'
import { Slot } from '@tarojs/components'
import { motionEventDetail } from '../utils/motion.js'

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
}

export interface MotionScrollProps {
  scrollY?: boolean
  bounces?: boolean
  showScrollbar?: boolean
  lowerThreshold?: number
  overscrollTopMax?: number
  overscrollBottomMax?: number
  damping?: number
  snapPoints?: number[] | string
  activeSnap?: number | null
  thresholds?: number[] | string
  progressMax?: number
  scrollToTopToken?: string | number | null
  scrollDuration?: number
  disabled?: boolean
  className?: string
  style?: string | Record<string, string | number>
  id?: string
  children?: ReactNode
  leading?: ReactNode
  overlay?: ReactNode
  onMove?: (detail: MotionScrollMoveDetail) => void
  onThreshold?: (detail: MotionScrollThresholdDetail) => void
  onSettle?: (detail: MotionScrollSettleDetail) => void
  onScroll?: (detail: MotionScrollDetail) => void
  onReachbottom?: (detail: { direction: string }) => void
  onViewport?: (detail: MotionScrollViewportDetail) => void
}

/**
 * 滚动联动容器：内部闭环 ScrollView + VerticalDrag 手势协商与 worklet:onscrollupdate，
 * leading / overlay 具名槽与默认内容槽；WebView 自动降级同一套事件载荷。
 */
export function MotionScroll({
  onMove,
  onThreshold,
  onSettle,
  onScroll,
  onReachbottom,
  onViewport,
  leading,
  overlay,
  children,
  ...props
}: MotionScrollProps) {
  return createElement(
    'mptk-motion-scroll',
    {
      ...props,
      onMove: onMove ? (event: unknown) => onMove(motionEventDetail<MotionScrollMoveDetail>(event)) : undefined,
      onThreshold: onThreshold ? (event: unknown) => onThreshold(motionEventDetail<MotionScrollThresholdDetail>(event)) : undefined,
      onSettle: onSettle ? (event: unknown) => onSettle(motionEventDetail<MotionScrollSettleDetail>(event)) : undefined,
      onScroll: onScroll ? (event: unknown) => onScroll(motionEventDetail<MotionScrollDetail>(event)) : undefined,
      onReachbottom: onReachbottom ? (event: unknown) => onReachbottom(motionEventDetail<{ direction: string }>(event)) : undefined,
      onViewport: onViewport ? (event: unknown) => onViewport(motionEventDetail<MotionScrollViewportDetail>(event)) : undefined,
    },
    leading === undefined ? null : createElement(Slot, { name: 'leading' }, leading),
    children,
    overlay === undefined ? null : createElement(Slot, { name: 'overlay' }, overlay),
  )
}
