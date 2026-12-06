import { View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/ui/actions'
import { beginLoading, withLoading } from 'mp-taro-kit/ui/commands/loading'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'
import { useLoadingState } from 'mp-taro-kit/ui/infra'

import 'mp-taro-kit/ui/actions/style'
import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export default function GlobalLoadingPage() {
  const { count } = useLoadingState(null)
  const render = (id: string) => {
    if (id !== 'global-loading') return null
    return (
      <>
        <CellGroup>
          <Cell title="全局计数" value={String(count)} />
          <Cell title="说明" value="请求点击后 +1，1.2 秒后 -1；库只计数，不画界面" />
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
        </View>
      </>
    )
  }
  return <DemoPage pageId="global-loading" render={render} />
}
