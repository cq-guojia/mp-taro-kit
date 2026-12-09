import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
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
          <View className="mptk-card__title">对象上的方法</View>
          <CellGroup>
            <Cell title="为什么单独一层" value="微信有的能力要先拿对象再调对象上的方法，不在 wx 顶层，扫方法名扫不到" />
            <Cell title="callOn" value="库补 success / fail，返回 WeappResult；success 表示平台回调已触发" />
            <Cell title="callOnSync" value="确实同步返回结果的方法用它；回调式方法（含 getRandomValues）用 callOn" />
            <Cell title="method 不存在" value="success:false；接收对象为空也一样，不抛" />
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
