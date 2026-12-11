import { View, Text } from '@tarojs/components'
import { Children, Fragment, isValidElement } from 'react'
import type { ReactNode } from 'react'
import { resolveCellGroupState, type CellDividerTone, type CellGroupBorder } from './state.js'

export interface CellGroupProps {
  title?: ReactNode
  /** 组内分隔线颜色档位：soft 比外框浅一档（默认），match 与外框同色。 */
  dividerTone?: CellDividerTone
  /**
   * 行与行之间的分隔线左右是否留白；默认 `true`，端点与行文字对齐。
   * `false` 通到底：通栏到屏幕边，装在 Card 里到卡片边。
   */
  dividerInset?: boolean
  /** 组级上下外框线；默认 `both` 两条都画，`none` 显式关掉（如不带 Card 的弹窗内列表）。 */
  border?: CellGroupBorder
  children?: ReactNode
  className?: string
}

/** 单元格分组：按顶层顺序在相邻行之间插线；卡片形态只由 Card 提供。 */
export function CellGroup({
  title,
  dividerTone,
  dividerInset,
  border,
  children,
  className,
}: CellGroupProps) {
  /* 空标题（null / 空串）渲染不出文字，不能当成「有标题」多画一条标题线。 */
  const hasTitle = title !== undefined && title !== null && title !== ''
  const state = resolveCellGroupState({ dividerTone, dividerInset, border, className })

  /* 数组与 Fragment 摊平成行序列；不下钻组件内部，一个顶层节点就是一行。 */
  const flatten = (nodes: ReactNode[]): ReactNode[] => {
    const out: ReactNode[] = []
    Children.toArray(nodes).forEach((node) => {
      if (isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment) {
        out.push(...flatten([node.props.children]))
      } else {
        out.push(node)
      }
    })
    return out
  }
  const rows: ReactNode[] = []
  flatten([children]).forEach((node, index) => {
    if (index > 0) rows.push(<View key={`divider-${index}`} className="mptk-cell__divider" />)
    rows.push(node)
  })

  return (
    <View className={state.className}>
      {state.borderTop && <View className="mptk-cell-group__border mptk-cell-group__border--top" />}
      {hasTitle && (
        <View className="mptk-cell-group__title">
          <Text>{title}</Text>
        </View>
      )}
      <View className={state.bodyClassName}>{rows}</View>
      {state.borderBottom && <View className="mptk-cell-group__border mptk-cell-group__border--bottom" />}
    </View>
  )
}
