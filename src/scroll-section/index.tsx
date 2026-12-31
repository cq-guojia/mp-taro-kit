import './style/index.css'
import { View } from '@tarojs/components'
import type { CSSProperties, ReactNode } from 'react'

export interface ScrollSectionProps {
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

/**
 * 滚动自定义模式（`scroll-view type="custom"`）混合流里的普通区块包装。
 * 保证业务内容只占一个直接子节点，不额外叠加滚动层；WebView / H5 下就是普通 View。
 */
export function ScrollSection({ className, style, children }: ScrollSectionProps) {
  return (
    <View className={['mptk-scroll-section', className].filter(Boolean).join(' ')} style={style}>
      {children}
    </View>
  )
}
