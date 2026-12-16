import { useState } from 'react'
import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import { useComponentLifecycle, usePageLifecycle } from 'mp-taro-kit/kit-page'

import { DemoPage } from '../../components/DemoBlock'

/** 子组件：等页面 ready 相位兑现后再做自己的初始化。 */
function PhaseChild() {
  const [ready, setReady] = useState(false)
  useComponentLifecycle({
    onReady() {
      setReady(true)
    },
  })
  return (
    <Cell
      title="useComponentLifecycle({ onReady })"
      value={ready ? '页面 ready 后已执行' : '等待页面 ready'}
    />
  )
}

export default function LifecycleBasePage() {
  const [phases, setPhases] = useState<string[]>([])
  const mark = (name: string) => {
    setPhases((list) => (list.includes(name) ? list : [...list, name]))
  }
  const { route } = usePageLifecycle({
    onLoad: () => mark('load'),
    onReady: () => mark('ready'),
    onShow: () => mark('show'),
  })

  const render = (id: string) => {
    if (id === 'page-lifecycle') {
      return (
        <>
          <View className="mptk-card__title">相位顺序</View>
          <CellGroup>
            <Cell title="onLoad" value="启动门完成后调用，参数是路由 query" />
            <Cell title="onReady" value="首帧渲染完成" />
            <Cell title="onShow" value="每次显示；首次会等 onReady 结束" />
            <Cell title="当前路由" value={route || '拿不到页面身份'} />
            <Cell
              title="本次已执行"
              value={phases.length > 0 ? phases.join(' → ') : '等待相位'}
            />
          </CellGroup>
        </>
      )
    }
    if (id === 'component-lifecycle') {
      return (
        <>
          <View className="mptk-card__title">子组件</View>
          <CellGroup>
            <PhaseChild />
            <Cell title="useComponentLifecycle" value="子组件跑自己的一整套：相位 + 行为 + 停止" />
            <Cell title="页面没发布相位时" value="三相按已兑现，子组件照常初始化" />
          </CellGroup>
        </>
      )
    }
    if (id === 'lifecycle-stop') {
      return (
        <>
          <View className="mptk-card__title">停止</View>
          <CellGroup>
            <Cell title="stop(payload)" value="停后续相位；页面不自动消失，跳转由业务负责" />
            <Cell title="onLifecycleStop" value="善后回调，返回 false 时跳过全局兜底" />
            <Cell title="kitPage.onLifecycleStop" value="没被 onLifecycleStop 接管时执行，带本页 route" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="lifecycle-base" render={render} />
}
