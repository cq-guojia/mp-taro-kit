import { View } from '@tarojs/components'
import type { ReactNode } from 'react'

export interface CardContentProps {
  /** 普通正文；作为 Card 的一个顶层块，四向留白由自身提供。 */
  children?: ReactNode
  className?: string
}

/** Card 的普通内容块：线与留白职责分离，相邻块之间的线由 Card 插入。 */
export function CardContent({ children, className }: CardContentProps) {
  return <View className={className ? `mptk-card__content ${className}` : 'mptk-card__content'}>{children}</View>
}
