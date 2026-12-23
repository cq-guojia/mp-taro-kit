import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function RuntimePage() {
  const render = (id: string) => {
    if (id === 'storage') {
      return (
        <>
          <CellGroup>
            <Cell title="底层存储" value="Taro Storage" />
            <Cell title="对外出口" value="storage.createStorage / storage.toStateStorage" />
          </CellGroup>
          <View className="mptk-card__title">定义与使用</View>
          <CellGroup>
            <Cell title="" value="const s = storage.createStorage({ namespace: 'order' })" />
            <Cell title="写入" value="s.set(key, value)" />
            <Cell title="读取" value="s.get(key)" />
            <Cell title="同步读取" value="s.getSync(key)" />
            <Cell title="结果" value="success / missing / expired / error" />
            <Cell title="命名空间" value="key = 前缀 + namespace + key" />
            <Cell title="前缀配置" value="runtime.storage.prefix（默认 mptk:）" />
          </CellGroup>
        </>
      )
    }
    if (id === 'state-base') {
      return (
        <>
          <CellGroup>
            <Cell title="底层实现" value="Zustand" />
            <Cell title="对外出口" value="defineKitStore / useKitStore" />
          </CellGroup>
          <View className="mptk-card__title">定义与使用</View>
          <CellGroup>
            <Cell title="" value="const useX = defineKitStore(initializer, { id })" />
            <Cell title="读取快照" value="useX.getState()" />
            <Cell title="订阅" value="useX() / useX(s => s.field)" />
            <Cell title="写入" value="useX.setState(partial)" />
            <Cell title="持久化" value="选项里传 persist" />
            </CellGroup>
            <View className="mptk-card__title">库内状态订阅</View>
            <CellGroup>
            <Cell title="浮层栈" value="useOverlayEntries()" />
            <Cell title="Loading" value="useLoadingState(pageKey?)" />
            <Cell title="订阅机制" value="useSyncExternalStore，读跨副本单例" />
            </CellGroup>
            </>
      )
    }
    if (id === 'cap-theme') {
      return (
        <CellGroup>
          <Cell title="切换" value="theme.setThemeMode('light' | 'dark' | 'auto')" />
          <Cell title="订阅" value="useThemeSnapshot() / useThemeDark()" />
          <Cell title="默认值" value="auto 构建跟随系统；固定单色构建已锁定" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="runtime" render={render} />
}
