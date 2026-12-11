import { View, Text } from '@tarojs/components'
import { getConfig } from 'mp-taro-kit/platform'

import { DemoPage } from '../../components/DemoBlock'

export default function FoundationPage() {
  const config = getConfig()

  const render = (id: string) => {
    if (id === 'tokens') {
      return (
        <View>
          <View className="demo-row">
            <View className="demo-swatch demo-swatch--business" />
            <View className="demo-swatch demo-swatch--success" />
            <View className="demo-swatch demo-swatch--danger" />
          </View>
          <Text className="demo-note">色块只读 var(--mptk-*)；覆盖 page 上的同名变量即可整体换肤。</Text>
        </View>
      )
    }
    if (id === 'core-configure') {
      return (
        <View>
          <Text className="demo-note">{`timeout: ${config.timeout}`}</Text>
          <Text className="demo-note">{`debug: ${config.debug ? 'true' : 'false'}`}</Text>
          <Text className="demo-note">由 app.tsx 注入 7 个必填 faces（另含可选 invoke）后读取，未注入时这里会抛错。</Text>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="foundation" render={render} />
}
