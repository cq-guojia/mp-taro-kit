import { View } from '@tarojs/components'
import type { ReactNode } from 'react'
import { PRESS_STAY_TIME } from '../utils/press.js'
import { useGate } from '../hooks/use-layer-lock.js'
import { Icon } from '../icon/Icon.js'
import { resolveCellState, type CellArrowDirection, type CellSize, type CellValueSize } from './state.js'

export interface CellProps {
  /** 左侧标题，可给任意内容。 */
  title?: ReactNode
  /** 标题下方的描述信息。 */
  label?: ReactNode
  /** 右侧内容；不给时由 children 充当。 */
  value?: ReactNode
  /** 标题左侧图标位。 */
  icon?: ReactNode
  /** 右侧图标位；给了它就不渲染 isLink 箭头。 */
  rightIcon?: ReactNode
  /** 值右侧的额外内容位。 */
  extra?: ReactNode
  /** 自定义 value 显示内容，value 优先。 */
  children?: ReactNode
  /** 垂直对齐：默认居中；传 false 改为顶部对齐（多行 label 时右侧贴标题顶边）。 */
  center?: boolean
  size?: CellSize
  /** 右侧内容字号：默认 `xs`，与 label 同档；`sm` 与标题同档。值 / extra 同档；rightIcon 与默认箭头独立固定档位。 */
  valueSize?: CellValueSize
  /** 纯视觉：只控制箭头，不开启点击反馈。 */
  isLink?: boolean
  arrowDirection?: CellArrowDirection
  /** 短路 onClick 与点击反馈，并置灰。 */
  disabled?: boolean
  /** 浮层锁里的身份；配在 Popup 的 lockExceptions 里即可在整框屏蔽时仍可点。 */
  lockKey?: string
  onClick?: () => void
  className?: string
}

/** 单元格：一套 DOM 承载图标 / 标题 / 描述 / 值 / 图标 / 箭头全部内容位。线由 CellGroup 画。 */
export function Cell({
  title,
  label,
  value,
  icon,
  rightIcon,
  extra,
  children,
  center,
  size,
  valueSize,
  isLink = false,
  arrowDirection,
  disabled = false,
  lockKey,
  onClick,
  className,
}: CellProps) {
  const gate = useGate(lockKey)
  const state = resolveCellState({
    center,
    size,
    valueSize,
    isLink,
    arrowDirection,
    disabled: disabled || gate.locked,
    onClick,
    className: [className, gate.exempt ? 'mptk-cell--lock-exempt' : ''].filter(Boolean).join(' '),
  })
  const content = value ?? children
  const showArrow = isLink && rightIcon === undefined

  return (
    <View
      className={state.className}
      hoverClass={state.hoverClassName}
      hoverStayTime={PRESS_STAY_TIME}
      onClick={state.clickable ? onClick : undefined}
    >
      {icon !== undefined && <View className="mptk-cell__icon">{icon}</View>}
      <View className="mptk-cell__main">
        {title !== undefined && <View className="mptk-cell__title">{title}</View>}
        {label !== undefined && <View className="mptk-cell__label">{label}</View>}
      </View>
      {content !== undefined && <View className={state.valueClassName}>{content}</View>}
      {extra !== undefined && <View className="mptk-cell__extra">{extra}</View>}
      {rightIcon !== undefined ? (
        <View className="mptk-cell__right-icon">{rightIcon}</View>
      ) : showArrow ? (
        <View className={state.arrowClassName}>
          <Icon name={`common.base:move-${arrowDirection ?? 'right'}`} />
        </View>
      ) : null}
    </View>
  )
}
