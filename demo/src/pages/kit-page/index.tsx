import { useState } from 'react'
import Taro from '@tarojs/taro'
import { Text, View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/button'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import { Segmented } from 'mp-taro-kit/segmented'
import {
  type KitAction,
  type KitPageSecondFloorMode,
} from 'mp-taro-kit/kit-page'

import { DemoPage } from '../../components/DemoBlock'
import { pagePathOf } from '../../catalog'

type BounceMode = 'locked' | 'bounce'
type FeatureMode = 'off' | 'refresh' | 'two-level' | 'combo'

const BOUNCE_MODES: { value: BounceMode; label: string }[] = [
  { value: 'locked', label: '禁露底' },
  { value: 'bounce', label: '可露底' },
]

const FEATURE_MODES: { value: FeatureMode; label: string }[] = [
  { value: 'off', label: '关闭' },
  { value: 'refresh', label: '刷新' },
  { value: 'two-level', label: '二楼' },
  { value: 'combo', label: '刷新+二楼' },
]

const FLOOR_MODES: { value: KitPageSecondFloorMode; label: string }[] = [
  { value: 'full', label: '全屏' },
  { value: 'panel', label: '局部' },
]

type NavCollapseMode = 'fixed' | 'collapse'

const NAV_PULL_MODES: { value: NavCollapseMode; label: string }[] = [
  { value: 'fixed', label: '固定' },
  { value: 'collapse', label: '隐藏' },
]

type GuideMode = 'off' | 'on'

const GUIDE_MODES: { value: GuideMode; label: string }[] = [
  { value: 'off', label: '关闭' },
  { value: 'on', label: '开启' },
]

/** 与基础能力页同构：标题与说明由 catalog 提供，下拉设置独立成卡。 */
export default function KitPageDemo() {
  const [bounceMode, setBounceMode] = useState<BounceMode>('locked')
  const [featureMode, setFeatureMode] = useState<FeatureMode>('combo')
  const [floorMode, setFloorMode] = useState<KitPageSecondFloorMode>('full')
  const [navPullMode, setNavPullMode] = useState<NavCollapseMode>('fixed')
  const [guideMode, setGuideMode] = useState<GuideMode>('on')

  const enableRefresh = featureMode === 'refresh' || featureMode === 'combo'
  const enableSecondFloor = featureMode === 'two-level' || featureMode === 'combo'
  const allowBounce = bounceMode === 'bounce'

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
        <CellGroup>
          <Cell title="应用入口" label="app.createKitApp()" value="安全区与宿主注入" />
          <Cell title="页面根" label="<KitPage>" value="滚动区与浮动列" />
          <Cell title="导航栏" label="navBar" value="标题 / 图标 / 返回键" />
          <Cell title="业务入口" label="actions" value="回顶与自定义按钮" />
          <Cell title="分享桥接" label="usePageShare()" value="不用页面壳的函数页自接回调" />
        </CellGroup>
      )
    }
    if (id === 'pull-settings') {
      return (
        <CellGroup>
          <Cell title="设置">
            <Segmented items={BOUNCE_MODES} value={bounceMode} onChange={setBounceMode} />
          </Cell>
          <Cell title="动作">
            <Segmented items={FEATURE_MODES} value={featureMode} onChange={setFeatureMode} />
          </Cell>
          <Cell title="顶栏联动">
            <Segmented items={NAV_PULL_MODES} value={navPullMode} onChange={setNavPullMode} />
          </Cell>
          {enableSecondFloor ? (
            <Cell title="二楼设置">
              <Segmented items={FLOOR_MODES} value={floorMode} onChange={setFloorMode} />
            </Cell>
          ) : null}
          {enableSecondFloor ? (
            <Cell title="引导提示">
              <Segmented items={GUIDE_MODES} value={guideMode} onChange={setGuideMode} />
            </Cell>
          ) : null}
        </CellGroup>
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
        }),
      } : undefined}
      secondFloor={enableSecondFloor ? {
        mode: floorMode,
        height: 520,
        hideNavBar: navPullMode === 'collapse',
        closeText: '点击或上滑返回',
        guide: guideMode === 'on' ? {
          id: 'demo-kit-page-guide',
          rule: { scope: 'always' },
        } : undefined,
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
