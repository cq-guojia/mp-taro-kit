import { View } from '@tarojs/components'
import type { ReactNode } from 'react'

export interface CardHeadProps {
  /** 标题区内容：宿主自己写 View 挂 mptk-card__title / __subtitle，图标等节点随便塞。 */
  children?: ReactNode
  className?: string
}

/** 卡片内可重复的段头：块间线由 Card 按顶层顺序插入，自身不画。 */
export function CardHead({ children, className }: CardHeadProps) {
  return <View className={className ? `mptk-card-head ${className}` : 'mptk-card-head'}>{children}</View>
}
