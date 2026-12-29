import { createElement, type ReactNode } from 'react'
import { motionEventDetail } from '../utils/motion.js'

export interface MotionPressDetail {
  force: number
  longPress?: boolean
  duration?: number
}

export interface MotionPressProps {
  pressScale?: number
  longPressMs?: number
  enableDoubleTap?: boolean
  enableForce?: boolean
  disabled?: boolean
  className?: string
  style?: string | Record<string, string | number>
  id?: string
  children?: ReactNode
  onPress?: (detail: MotionPressDetail) => void
  onDoublepress?: (detail: MotionPressDetail) => void
  onLongpress?: (detail: MotionPressDetail) => void
  onForcepress?: (detail: MotionPressDetail) => void
}

/**
 * 按压反馈原语：Tap / DoubleTap / LongPress / ForcePress 四态，
 * Skyline Worklet 缩放与 WebView touch + 定时器双端同一套事件。
 */
export function MotionPress({
  onPress,
  onDoublepress,
  onLongpress,
  onForcepress,
  children,
  ...props
}: MotionPressProps) {
  return createElement(
    'mptk-motion-press',
    {
      ...props,
      onPress: onPress ? (event: unknown) => onPress(motionEventDetail<MotionPressDetail>(event)) : undefined,
      onDoublepress: onDoublepress ? (event: unknown) => onDoublepress(motionEventDetail<MotionPressDetail>(event)) : undefined,
      onLongpress: onLongpress ? (event: unknown) => onLongpress(motionEventDetail<MotionPressDetail>(event)) : undefined,
      onForcepress: onForcepress ? (event: unknown) => onForcepress(motionEventDetail<MotionPressDetail>(event)) : undefined,
    },
    children,
  )
}
