import { View, Text } from '@tarojs/components'
import type { CSSProperties, ReactNode } from 'react'
import { cssLength } from '../utils/css-length.js'

export type DividerContentPosition = 'left' | 'center' | 'right'

export interface DividerProps {
  children?: ReactNode
  contentPosition?: DividerContentPosition
  /** 线色；不给由主题给（`--mptk-c-divider-line` 默认 `--mptk-border`）。 */
  lineColor?: string
  /** 文字色；不给由主题给（`--mptk-c-divider-text` 默认 `--mptk-fg-3`）。 */
  textColor?: string
  /** 文字字号；数字按 750 设计稿口径转换，字符串（`'12px'` / `'1em'`）原样透传。 */
  fontSize?: number | string
  /** 两侧收进；数字按 750 设计稿口径转换，百分比等字符串原样透传。 */
  inset?: number | string
  /** 两端线体向边缘淡出（渐变到透明）。 */
  fade?: boolean
  className?: string
}

/** 分隔线：无内容时一条细线；有内容时文字嵌在线中，位置走 contentPosition。 */
export function Divider({
  children,
  contentPosition = 'center',
  lineColor,
  textColor,
  fontSize,
  inset,
  fade = false,
  className,
}: DividerProps) {
  // prop 只在传了才写内联变量，未传的轴完全落回样式表里的主题 token 默认值。
  const style: Record<string, string> = {}
  if (lineColor !== undefined) style['--mptk-c-divider-line'] = lineColor
  if (textColor !== undefined) style['--mptk-c-divider-text'] = textColor
  if (fontSize !== undefined) style['--mptk-c-divider-font'] = cssLength(fontSize)
  if (inset !== undefined) style['--mptk-c-divider-inset'] = cssLength(inset)
  const hasVars = Object.keys(style).length > 0
  const names = ['mptk-divider', fade ? 'mptk-divider--fade' : '', className]
  if (children === undefined || children === null || children === '') {
    return (
      <View
        className={names.filter(Boolean).join(' ')}
        style={hasVars ? (style as CSSProperties) : undefined}
      />
    )
  }
  if (contentPosition !== 'center') {
    names.push(`mptk-divider--content-${contentPosition}`)
  }
  names.push('mptk-divider--text')
  return (
    <View
      className={names.filter(Boolean).join(' ')}
      style={hasVars ? (style as CSSProperties) : undefined}
    >
      <View className="mptk-divider__line" />
      <Text className="mptk-divider__text">{children}</Text>
      <View className="mptk-divider__line" />
    </View>
  )
}
