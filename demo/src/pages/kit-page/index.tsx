import { useState } from 'react'
import Taro from '@tarojs/taro'
import { Text, View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/button'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import { Segmented } from 'mp-taro-kit/segmented'
import type {
  KitAction,
  KitPagePullDownRefreshStyle,
} from 'mp-taro-kit/kit-page'

import { DemoPage } from '../../components/DemoBlock'
import { pagePathOf } from '../../catalog'

type PullMode = 'locked' | 'bounce' | 'refresh'
type DemoRefreshStyle = 'wave' | KitPagePullDownRefreshStyle

const REFRESH_STYLES: { value: DemoRefreshStyle; label: string }[] = [
  { value: 'wave', label: '弹性波浪' },
  { value: 'native-white', label: '原生白色' },
  { value: 'native-black', label: '原生黑色' },
]

// 暂先隐藏二楼入口，集中把下拉刷新与波浪动效调顺后再重新放开。
const PULL_MODES: { value: PullMode; label: string }[] = [
  { value: 'locked', label: '禁露底' },
  { value: 'bounce', label: '可露底' },
  { value: 'refresh', label: '下拉刷新' },
]

/** 与基础能力页同构：标题与说明由 catalog 提供，块内只放能力对照、跳转按钮与滚动壳下拉刷新演示。 */
export default function KitPageDemo() {
  const [longContent, setLongContent] = useState(false)
  const [withNavBar, setWithNavBar] = useState(true)
  const [pullMode, setPullMode] = useState<PullMode>('refresh')
  const [refreshStyle, setRefreshStyle] = useState<DemoRefreshStyle>('wave')
  const [refreshCount, setRefreshCount] = useState(0)
  const [bottomCount, setBottomCount] = useState(0)
  const [overlayOpen, setOverlayOpen] = useState(false)

  const enableRefresh = pullMode === 'refresh'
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
              <Text>{`刷新 ${refreshCount} 次 · 触底 ${bottomCount} 次 · ${longContent ? '长' : '短'}内容 · ${withNavBar ? '有' : '无'}导航栏`}</Text>
            </View>
            <View className="demo-scroll-demo__row">
              <Button className="demo-item" size="xs" onClick={() => setLongContent((value) => !value)}>
                {longContent ? '切短内容' : '切长内容'}
              </Button>
              <Button className="demo-item" size="xs" onClick={() => setWithNavBar((value) => !value)}>
                {withNavBar ? '隐藏导航栏' : '显示导航栏'}
              </Button>
              <Button className="demo-item" size="xs" onClick={() => setOverlayOpen(true)}>打开浮层</Button>
            </View>
            <View className="demo-scroll-demo__row">
              <Segmented items={PULL_MODES} value={pullMode} onChange={setPullMode} />
            </View>
            {enableRefresh ? (
              <View className="demo-scroll-demo__row">
                <Segmented items={REFRESH_STYLES} value={refreshStyle} onChange={setRefreshStyle} />
              </View>
            ) : null}
            <View className="demo-filler">
              <View className="demo-filler__note">
                当前默认「弹性波浪」（DGElasticPullToRefresh 风格，正中小波浪 + 内置正圆 Spinner）：有导航栏时波浪与导航栏同色无缝衔接，无导航栏时用固定对比色；二楼已暂时隐藏。
              </View>
              {longContent ? <View className="demo-filler__spacer" /> : null}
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
      navBar={withNavBar ? undefined : false}
      scrollOptions={{ bounces: allowBounce }}
      onReachBottom={() => { if (longContent) setBottomCount((value) => value + 1) }}
      pullDownRefresh={enableRefresh ? {
        style: refreshStyle === 'wave' ? 'base' : refreshStyle,
        threshold: refreshStyle === 'wave' ? 64 : 45,
        maxDistance: refreshStyle === 'wave' ? 420 : 90,
        onRefresh: () => new Promise<void>((resolve) => {
          setTimeout(resolve, 1200)
        }).then(() => setRefreshCount((value) => value + 1)),
      } : undefined}
      overlayExtra={overlayOpen ? (
        <View className="demo-scroll-overlay demo-stack demo-stack--fill">
          <Text>浮层在 KitPage 恒定 overlay 槽内，开合不重建滚动区</Text>
          <Button size="xs" onClick={() => setOverlayOpen(false)}>关闭浮层</Button>
        </View>
      ) : undefined}
    />
  )
}
