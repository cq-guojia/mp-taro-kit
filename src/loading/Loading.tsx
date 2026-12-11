import { View, Text } from '@tarojs/components'
import { Loader } from './Loader.js'

export interface LoadingProps {
  visible?: boolean
  /** 右侧文案，传空串只留转圈图标 */
  text?: string
  /** 转圈主色；不给就由主题给，与 Loader 共用同一个默认色。 */
  color?: string
  className?: string
}

/** 声明式 Loading（行内）。命令式全屏等待不在这里：`beginLoading()` 只写计数，由消费端 `useLoadingState()` 自绘。转圈由 <Loader /> 提供。 */
export function Loading({ visible = true, text = '加载中', color, className }: LoadingProps) {
  if (!visible) return null
  const names = ['mptk-fb-loading', className]
  return (
    <View className={names.filter(Boolean).join(' ')}>
      <Loader variant="ring" size="md" color={color} className="mptk-fb-loading__spin" />
      {text === '' ? null : <Text className="mptk-fb-loading__text">{text}</Text>}
    </View>
  )
}
