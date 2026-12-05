import { Text, View } from '@tarojs/components'
import { Loader } from 'mp-taro-kit/ui/feedback'
import { useLoadingState } from 'mp-taro-kit/ui/infra'

import 'mp-taro-kit/ui/feedback/style'

/**
 * 演示站自己的全局等待界面：库只提供计数与句柄，长什么样由消费端定。
 * 容器不挡页面交互（与库「不带遮罩」的口径一致），只有卡片本体吃点击。
 */
export function DemoLoading() {
  const { active, count } = useLoadingState()
  if (!active) return null
  return (
    <View className="demo-loading">
      <View className="demo-loading__panel">
        <Loader size="md" />
        <Text className="demo-loading__text">{count > 1 ? `加载中 ×${count}` : '加载中'}</Text>
      </View>
    </View>
  )
}
