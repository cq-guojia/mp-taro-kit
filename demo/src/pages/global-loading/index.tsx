import { useState } from 'react'
import { View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/ui/actions'
import { beginLoading, withLoading } from 'mp-taro-kit/ui/commands/loading'
import { getKitConfig, setKitConfig } from 'mp-taro-kit/config'
import type { LoaderVariant } from 'mp-taro-kit/ui/feedback'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'
import { Segmented } from 'mp-taro-kit/ui/form/segmented'
import { Switch } from 'mp-taro-kit/ui/form/switch'
import { useLoadingState } from 'mp-taro-kit/ui/infra'

import 'mp-taro-kit/ui/actions/style'
import 'mp-taro-kit/ui/display/cell/style'
import 'mp-taro-kit/ui/form/segmented/style'
import 'mp-taro-kit/ui/form/switch/style'
import { DemoPage } from '../../components/DemoBlock'
import { KIT_CONFIG_ROWS } from '../../kit-config.generated'

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const VARIANTS: { value: LoaderVariant; label: string }[] = [
  { value: 'ring', label: '圆环' },
  { value: 'blocks', label: '三块' },
]

/** 同名 token 明暗各一条，按 key 建索引只留暗色那条，所以显式取明色组。 */
function lightValue(key: string): string {
  return KIT_CONFIG_ROWS.find((item) => item.group === 'light' && item.key === key)?.value ?? ''
}

/**
 * 颜色就按颜色名列几档；默认灰，色值取自生成表，要别的颜色由宿主自己写 `runtime.loading.color`。
 * 缺 token 的档直接不出现，不让一份生成表把整页拖成白屏。
 */
const COLORS: { value: string; label: string }[] = [
  { value: lightValue('--mptk-gray-7'), label: '灰' },
  { value: lightValue('--mptk-business'), label: '蓝' },
  { value: lightValue('--mptk-success'), label: '绿' },
].filter((item) => item.value !== '')

export default function GlobalLoadingPage() {
  const { count } = useLoadingState(null)
  /* 首帧读运行时配置槽（演示站 app.tsx 已注入 HOST_KIT_CONFIG），不复制任何默认值。 */
  const [defaultUi, setDefaultUi] = useState(() => getKitConfig().runtime.loading.defaultUi)
  const [variant, setVariant] = useState<LoaderVariant>(() => getKitConfig().runtime.loading.variant)
  const [color, setColor] = useState(() => getKitConfig().runtime.loading.color)

  /* 三项直接写运行时配置槽；配置槽没有订阅，生效靠这里的 setState 触发重渲染。 */
  const changeDefaultUi = (next: boolean) => {
    setDefaultUi(next)
    setKitConfig({ runtime: { loading: { defaultUi: next } } })
  }
  const changeVariant = (next: LoaderVariant) => {
    setVariant(next)
    setKitConfig({ runtime: { loading: { variant: next } } })
  }
  const changeColor = (next: string) => {
    setColor(next)
    setKitConfig({ runtime: { loading: { color: next } } })
  }

  const render = (id: string) => {
    if (id === 'global-loading-config') {
      return (
        <CellGroup>
          <Cell
            title="内置等待 UI"
            value={<Switch checked={defaultUi} onChange={changeDefaultUi} />}
          />
          {defaultUi ? (
            <Cell
              title="样式"
              value={<Segmented<LoaderVariant> items={VARIANTS} value={variant} onChange={changeVariant} />}
            />
          ) : null}
          {defaultUi ? (
            <Cell
              title="颜色"
              value={<Segmented items={COLORS} value={color} onChange={changeColor} />}
            />
          ) : null}
        </CellGroup>
      )
    }
    if (id !== 'global-loading') return null
    return (
      <>
        <CellGroup>
          <Cell title="全局计数" value={String(count)} />
        </CellGroup>
        <View className="demo-stack">
          <View className="demo-row">
            <Button className="demo-item" onClick={() => void withLoading(() => wait(1200))}>
              withLoading
            </Button>
            <Button
              className="demo-item"
              onClick={() => {
                const handle = beginLoading({ key: 'demo' })
                setTimeout(handle.close, 1200)
              }}
            >
              同 key 连点
            </Button>
          </View>
        </View>
      </>
    )
  }
  return <DemoPage pageId="global-loading" render={render} />
}
