import { createElement, type ReactNode } from 'react'
import { motionEventDetail } from '../utils/motion.js'

export interface MotionScaleDetail {
  scale: number
  translateX: number
  translateY: number
  centerX: number
  centerY: number
}

export interface MotionScaleSettleDetail {
  scale: number
  translateX: number
  translateY: number
  cancelled: boolean
}

export interface MotionScaleProps {
  minScale?: number
  maxScale?: number
  doubleTapScale?: number
  disabled?: boolean
  className?: string
  style?: string | Record<string, string | number>
  id?: string
  children?: ReactNode
  onScale?: (detail: MotionScaleDetail) => void
  onSettle?: (detail: MotionScaleSettleDetail) => void
}

/**
 * 双指缩放与单指平移：Skyline ScaleGestureHandler + PanGestureHandler，
 * WebView 用双指距离 / 中心点与双击倍数降级，事件同名同载荷。
 */
export function MotionScale({ onScale, onSettle, children, ...props }: MotionScaleProps) {
  return createElement(
    'mptk-motion-scale',
    {
      ...props,
      onScale: onScale ? (event: unknown) => onScale(motionEventDetail<MotionScaleDetail>(event)) : undefined,
      onSettle: onSettle ? (event: unknown) => onSettle(motionEventDetail<MotionScaleSettleDetail>(event)) : undefined,
    },
    children,
  )
}
