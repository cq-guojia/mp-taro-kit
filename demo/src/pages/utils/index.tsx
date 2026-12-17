import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function UtilsPage() {
  const render = (id: string) => {
    if (id === 'delay') {
      return (
        <CellGroup>
          <Cell title="" value="import { delay } from 'mp-taro-kit/js-utils/delay'" />
          <Cell title="定时等待" value="await delay(1000)" />
          <Cell title="返回值" value="Promise<void>，到点 resolve" />
        </CellGroup>
      )
    }
    if (id === 'dayjs') {
      return (
        <>
          <CellGroup>
            <Cell title="" value="import dayjs from 'mp-taro-kit/js-utils/dayjs'" />
            <Cell title="格式化" value="dayjs(ts).format('YYYY-MM-DD HH:mm')" />
          </CellGroup>
          <View className="mptk-card__title">按需引入</View>
          <CellGroup>
            <Cell title="插件" value="plugin/overlaps" />
            <Cell title="语言包" value="locale/zh-cn" />
            <Cell title="注册" value="dayjs.extend(overlaps) / dayjs.locale('zh-cn')" />
          </CellGroup>
        </>
      )
    }
    return null
  }
  return <DemoPage pageId="utils" render={render} />
}
