import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

export default function RuntimePage() {
  const render = (id: string) => {
    if (id === 'platform-base') {
      return (
        <CellGroup>
          <Cell title="开发框架" value="Taro + React" />
        </CellGroup>
      )
    }
    if (id === 'state-base') {
      return (
        <>
          <CellGroup>
            <Cell title="底层实现" value="Zustand" />
            <Cell title="对外出口" value="createKitStore" />
          </CellGroup>
          <View className="mptk-card__title">初始化与使用</View>
          <CellGroup>
            <Cell title="初始化" value="createKitStore({ 初始状态, { id: '业务id' } })" />
            <Cell title="读状态" value="store.getState()" />
            <Cell title="改状态" value="store.setState()" />
            <Cell title="订阅" value="store.subscribe()" />
            <Cell title="持久化" value="选项里传 persist" />
          </CellGroup>
        </>
      )
    }
    if (id === 'cap-loading') {
      return (
        <CellGroup>
          <Cell title="计数" value="每显示一次加一，关闭一次减一，归零才真正隐藏" />
          <Cell title="显示" value="showLoading() 计数 +1" />
          <Cell title="关闭" value="hideLoading(句柄) 只减自己那次" />
        </CellGroup>
      )
    }
    if (id === 'cap-theme') {
      return (
        <CellGroup>
          <Cell title="设置" value="setThemeMode('light' | 'dark' | 'auto')" />
          <Cell title="默认值" value="auto，跟随环境明暗" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="runtime" render={render} />
}
