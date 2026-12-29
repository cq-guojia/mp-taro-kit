import { createElement, type ReactNode } from 'react'
import { motionEventDetail } from '../utils/motion.js'

export interface MotionTrackMoveDetail {
  value: number
  progress: number
  delta: number
}

export interface MotionTrackThresholdDetail {
  threshold: number
  direction: 'up' | 'down'
  value: number
}

export interface MotionTrackSettleDetail {
  value: number
  progress: number
  cancelled: boolean
}

export interface MotionTrackProps {
  axis?: 'x' | 'y' | 'xy'
  min?: number
  max?: number
  damping?: number
  snapPoints?: number[] | string
  activeSnap?: number | null
  thresholds?: number[] | string
  disabled?: boolean
  className?: string
  style?: string | Record<string, string | number>
  id?: string
  children?: ReactNode
  onMove?: (detail: MotionTrackMoveDetail) => void
  onThreshold?: (detail: MotionTrackThresholdDetail) => void
  onSettle?: (detail: MotionTrackSettleDetail) => void
}

/**
 * 轴向运动轨道：Skyline Worklet 120fps 直驱、WebView / 未开 compileWorklet 自动走 touch 降级。
 * 原生四件套按需由 mp-taro-kit/plugin emit，宿主业务页零手工配置。
 */
export function MotionTrack({
  onMove,
  onThreshold,
  onSettle,
  children,
  ...props
}: MotionTrackProps) {
  return createElement(
    'mptk-motion-track',
    {
      ...props,
      onMove: onMove ? (event: unknown) => onMove(motionEventDetail<MotionTrackMoveDetail>(event)) : undefined,
      onThreshold: onThreshold ? (event: unknown) => onThreshold(motionEventDetail<MotionTrackThresholdDetail>(event)) : undefined,
      onSettle: onSettle ? (event: unknown) => onSettle(motionEventDetail<MotionTrackSettleDetail>(event)) : undefined,
    },
    children,
  )
}
