import { View, Text } from '@tarojs/components'
import { Divider } from 'mp-taro-kit/ui/display'

import 'mp-taro-kit/ui/display/style'
import { DemoPage } from '../../components/DemoBlock'

export default function DividerPage() {
  const render = (id: string) => {
    if (id === 'divider') {
      return (
        <View className="demo-stack demo-stack--fill">
          <Text>商品 · 牛奶 ×2、面包 ×1</Text>
          <Divider />
          <Text>配送 · 天府大道中段 1268 号 3 栋 12 层</Text>
          <Divider />
          <Text>发票 · 个人电子发票</Text>
        </View>
      )
    }
    if (id === 'divider-content') {
      return (
        <View className="demo-stack">
          <Divider className="demo-item" contentPosition="left">靠左</Divider>
          <Divider className="demo-item">居中</Divider>
          <Divider className="demo-item" contentPosition="right">靠右</Divider>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="divider" render={render} />
}
