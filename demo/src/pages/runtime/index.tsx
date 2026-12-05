import { Text, View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/ui/actions'
import { beginLoading, withLoading } from 'mp-taro-kit/ui/commands/loading'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/actions/style'
import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export default function RuntimePage() {
  const render = (id: string) => {
    if (id === 'platform-base') {
      return (
        <CellGroup>
          <Cell title="开发框架" value="Taro + React" />
        </CellGroup>
      )
    }
    if (id === 'storage') {
      return (
        <>
          <CellGroup>
            <Cell title="底层存储" value="Taro Storage" />
            <Cell title="对外出口" value="createStorage / toStateStorage" />
          </CellGroup>
          <View className="mptk-card__title">定义与使用</View>
          <CellGroup>
            <Cell title="" value="const s = createStorage({ namespace: 'order' })" />
            <Cell title="写入" value="s.set(key, value)" />
            <Cell title="读取" value="s.get(key)" />
            <Cell title="同步读取" value="s.getSync(key)" />
            <Cell title="结果" value="success / missing / expired / error" />
            <Cell title="命名空间" value="key = 前缀 + namespace + key" />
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
    if (id === 'cap-loading') {
      return (
        <>
          <CellGroup>
            <Cell title="计数" value="每次显示加一，每次关闭只减自己那次，归零才真正隐藏" />
            <Cell title="推荐" value="withLoading(task)：任务结束自动关，抛错也关" />
            <Cell title="手动" value="beginLoading({ key })：同页同 key 连点不叠加，handle.close() 收口" />
          </CellGroup>
          <View className="demo-stack">
            <View className="demo-row">
              <Button className="demo-item" onClick={() => void withLoading(() => wait(1200))}>
                withLoading（1.2s）
              </Button>
              <Button
                className="demo-item"
                onClick={() => {
                  const handle = beginLoading({ key: 'demo' })
                  setTimeout(handle.close, 1200)
                }}
              >
                同 key 连点（1.2s）
              </Button>
            </View>
            <Text className="demo-note">左：每次点击各算一个等待；右：连点只算一个。界面由演示站自绘，库只提供计数。</Text>
          </View>
        </>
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
