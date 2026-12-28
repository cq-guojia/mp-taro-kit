import { View, Text } from '@tarojs/components'
import type { CSSProperties, ReactNode } from 'react'
import { cssLength } from '../utils/css-length.js'

/** 红点直径档：750 稿 12 / 14 / 16 / 18px（视觉 6 / 7 / 8 / 9pt）。 */
export const BADGE_DOT_SIZES = {
  xs: 'var(--mptk-c-badge-dot-xs)',
  sm: 'var(--mptk-c-badge-dot-sm)',
  md: 'var(--mptk-c-badge-dot-md)',
  lg: 'var(--mptk-c-badge-dot-lg)',
} as const

export type BadgeDotSize = keyof typeof BADGE_DOT_SIZES

export interface BadgeProps {
  count?: number | string
  dot?: boolean
  /** 红点直径：尺寸档或 750 稿数字（经 cssLength 转 rpx）；仅对 dot 生效，不传保持 16px。 */
  dotSize?: BadgeDotSize | number
  /** 数字封顶；只对 number 生效，超出显示 `${max}+`。 */
  max?: number
  /** 角标底色；不传取 `--mptk-danger`，可传色值或 CSS 变量字符串。 */
  color?: string
  children?: ReactNode
  className?: string
}

const shownCount = (count: number | string | undefined, max: number | undefined) =>
  typeof count === 'number' && max !== undefined && count > max ? `${max}+` : count

/** 徽标：数字 / 小红点，宿主只给数值，不进业务逻辑。 */
export function Badge({ count, dot = false, dotSize, max, color, children, className }: BadgeProps) {
  const hasChildren = children !== undefined && children !== null
  const value = dot ? undefined : shownCount(count, max)
  const mark = dot || value !== undefined
  if (!hasChildren && !mark) return null

  const markClass = dot ? 'mptk-badge__dot' : 'mptk-badge__count'
  const dotLength = dot && dotSize !== undefined
    ? typeof dotSize === 'number' ? cssLength(dotSize) : BADGE_DOT_SIZES[dotSize]
    : undefined
  const markStyle: CSSProperties | undefined = color === undefined && dotLength === undefined
    ? undefined
    : {
        ...(color === undefined ? null : { backgroundColor: color }),
        ...(dotLength === undefined ? null : { width: dotLength, height: dotLength }),
      }
  const markNode = dot ? null : <Text>{value}</Text>

  /* 无 children 时根就是角标本身，不再留一个空壳把角标甩到行尾。 */
  if (!hasChildren) {
    const names = ['mptk-badge', 'mptk-badge--standalone', markClass, className]
    return (
      <View className={names.filter(Boolean).join(' ')} style={markStyle}>
        {markNode}
      </View>
    )
  }

  const names = ['mptk-badge', className]
  return (
    <View className={names.filter(Boolean).join(' ')}>
      {children}
      {mark ? (
        <View className={markClass} style={markStyle}>
          {markNode}
        </View>
      ) : null}
    </View>
  )
}
