import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function WeappPage() {
  const render = (id: string) => {
    if (id === 'weapp-call') {
      return (
        <>
          <View className="mptk-card__title">调用</View>
          <CellGroup>
            <Cell title="" value="const r = await weapp.call('login')" />
            <Cell title="" value="const r = weapp.callSync('getStorageSync', 'token')" />
            <Cell title="" value="const m = weapp.callSync('getUserCryptoManager')" />
            <Cell title="" value="await weapp.callOn(m.data, 'getLatestUserKey')" />
          </CellGroup>
          <View className="mptk-card__title">返回值</View>
          <CellGroup>
            <Cell title="success" value="true 没抛错 / false 抛错，错误在 error" />
            <Cell title="data" value="微信原样返回，业务成没成看这里" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="weapp" render={render} />
}
