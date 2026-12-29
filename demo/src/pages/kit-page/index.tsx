import { useState } from 'react'
import Taro from '@tarojs/taro'
import { Text, View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/button'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import { Segmented } from 'mp-taro-kit/segmented'
import {
  useRendererInfo,
  type KitAction,
  type KitPageSecondFloorMode,
} from 'mp-taro-kit/kit-page'

import { DemoPage } from '../../components/DemoBlock'
import { pagePathOf } from '../../catalog'

type PullMode = 'locked' | 'bounce' | 'refresh' | 'two-level' | 'combo'

const PULL_MODES: { value: PullMode; label: string }[] = [
  { value: 'locked', label: '禁露底' },
  { value: 'bounce', label: '可露底' },
  { value: 'refresh', label: '刷新' },
  { value: 'two-level', label: '二楼' },
  { value: 'combo', label: '刷新+二楼' },
]

const FLOOR_MODES: { value: KitPageSecondFloorMode; label: string }[] = [
  { value: 'full', label: '全屏二楼' },
  { value: 'panel', label: '局部二楼' },
]

/** 与基础能力页同构：标题与说明由 catalog 提供，块内放能力对照、跳转按钮与刷新/二楼五态演示。 */
export default function KitPageDemo() {
  const rendererInfo = useRendererInfo()
  const [pullMode, setPullMode] = useState<PullMode>('combo')
  const [floorMode, setFloorMode] = useState<KitPageSecondFloorMode>('full')
  const [refreshCount, setRefreshCount] = useState(0)
  const [floorCount, setFloorCount] = useState(0)

  const enableRefresh = pullMode === 'refresh' || pullMode === 'combo'
  const enableSecondFloor = pullMode === 'two-level' || pullMode === 'combo'
  const allowBounce = pullMode === 'bounce'

  const open = (pageId: string) => {
    void Taro.navigateTo({ url: `/${pagePathOf(pageId)}` })
  }

  const actions: readonly KitAction[] = [
    { id: 'kit-nav-settings', icon: 'common.base:shezhi', onClick: () => open('navigation') },
    { id: 'kit-floating-settings', icon: 'common.base:shezhi1', onClick: () => open('layout') },
  ]

  const render = (id: string) => {
    if (id === 'overview') {
      return (
        <>
          <CellGroup>
            <Cell title="应用入口" label="app.createKitApp()" value="安全区与宿主注入" />
            <Cell title="页面根" label="<KitPage>" value="滚动区与浮动列" />
            <Cell title="导航栏" label="navBar" value="标题 / 图标 / 返回键" />
            <Cell title="业务入口" label="actions" value="回顶与自定义按钮" />
            <Cell title="分享桥接" label="usePageShare()" value="不用页面壳的函数页自接回调" />
          </CellGroup>
          <View className="demo-scroll-demo">
            <View className="demo-scroll-demo__status">
              <Text>{`刷新 ${refreshCount} 次 · 二楼 ${floorCount} 次 · ${rendererInfo.renderer}(${rendererInfo.source})`}</Text>
            </View>
            <View className="demo-scroll-demo__row">
              <Segmented items={PULL_MODES} value={pullMode} onChange={setPullMode} />
            </View>
            {enableSecondFloor ? (
              <View className="demo-scroll-demo__row">
                <Segmented items={FLOOR_MODES} value={floorMode} onChange={setFloorMode} />
              </View>
            ) : null}
            <View className="demo-filler">
              <View className="demo-filler__note">
                默认内置弹性波浪（threshold: 84）；开启二楼时阈值 140（预留 56px 刷新缓冲）。Skyline 全屏二楼走官方原生推拉，局部二楼与 WebView 共用连动舞台（保留一楼在下方），拉过临界点直切向下箭头，松手进二楼，上滑或点底部小叉收回。
              </View>
            </View>
          </View>
        </>
      )
    }
    if (id === 'nav-settings') {
      return <Button className="demo-item" onClick={() => open('navigation')}>导航栏设置查看</Button>
    }
    if (id === 'floating-settings') {
      return <Button className="demo-item" onClick={() => open('layout')}>悬浮栏设置查看</Button>
    }
    return null
  }

  return (
    <DemoPage
      pageId="kit-page"
      render={render}
      actions={actions}
      scrollOptions={{ bounces: allowBounce }}
      pullDownRefresh={enableRefresh ? {
        onRefresh: () => new Promise<void>((resolve) => {
          setTimeout(resolve, 1200)
        }).then(() => setRefreshCount((value) => value + 1)),
      } : undefined}
      secondFloor={enableSecondFloor ? {
        mode: floorMode,
        height: 520,
        threshold: 140,
        closeText: '点击或上滑返回',
        onOpen: () => setFloorCount((value) => value + 1),
        content: (state) => (
          <View className="demo-second-floor">
            <Text className="demo-second-floor__tag">{state.status === 'open' ? '已进入二楼' : '继续下拉进入二楼'}</Text>
            <Text className="demo-second-floor__title">模拟二楼空间</Text>
            <Text className="demo-second-floor__desc">{`模式：${floorMode === 'full' ? '全屏' : '局部面板'} · 进度 ${Math.round(state.progress * 100)}%`}</Text>
            <View className="demo-second-floor__card">
              <Text className="demo-second-floor__card-title">二楼内容卡片</Text>
              <Text className="demo-second-floor__card-desc">波浪下扫消失后展示二楼，点击底部小叉返回一楼。</Text>
            </View>
          </View>
        ),
      } : undefined}
    />
  )
}
