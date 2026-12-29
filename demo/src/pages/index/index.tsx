import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { type ThemeMode } from 'mp-taro-kit/theme'
import { useThemeSnapshot } from 'mp-taro-kit/theme'
import { setDemoThemeMode, useMenuScope } from '../../settings'
import { Card, CardContent, CardHead } from 'mp-taro-kit/card'
import { Tag } from 'mp-taro-kit/tag'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import { Segmented } from 'mp-taro-kit/segmented'

import { menu, pagePathOf } from '../../catalog'
import { usePageLifecycle, useRendererInfo } from 'mp-taro-kit/kit-page'
import { DemoPage } from '../../components/DemoBlock'
import { DEMO_LOGO_CLASS } from '../../icons/mp-taro-kit/demo/color/class'

// 由 demo/config/index.js 的 defineConstants 在编译期替换。
declare const __MTPK_VERSION__: string
declare const __MTPK_BUILD_ID__: string

const THEME_ITEMS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: '明' },
  { value: 'dark', label: '暗' },
  { value: 'auto', label: '跟随系统' },
]

/** 目录页：品牌信息、主题热切换开关，下面按 menu 的固定分组铺单元格。 */
export default function IndexPage() {
  const { mode, dark } = useThemeSnapshot()
  const rendererInfo = useRendererInfo()
  const rendererLabel = rendererInfo.renderer === 'skyline' ? 'Skyline' : 'WebView'
  const themeLabel = THEME_ITEMS.find((item) => item.value === mode)?.label ?? mode
  const menuScope = useMenuScope()
  const go = (pageId: string | undefined) => {
    if (pageId === undefined) return
    void Taro.navigateTo({ url: `/${pagePathOf(pageId)}` })
  }

  // 统一生命周期刷新钩子：页面只实现 onRefresh，不再每页手写 pullDownRefresh.onRefresh。
  usePageLifecycle({
    onRefresh: () => new Promise<void>((resolve) => {
      setTimeout(resolve, 1200)
    }),
  })

  return (
    <DemoPage title="MP-TARO-KIT" logo pullDownRefresh>
      <View className="demo-hero">
        <Text className={`${DEMO_LOGO_CLASS} demo-hero__logo`} />
        <Text className="demo-hero__desc">基于 Taro + React 的小程序基础库</Text>
        <View className="demo-hero__meta">
          <Tag className="demo-item" size="3xs" radius="pill" type="primary">{rendererLabel}</Tag>
          <Tag className="demo-item" size="3xs" radius="pill">{`v${__MTPK_VERSION__}`}</Tag>
          <Tag className="demo-item" size="3xs" radius="pill">{__MTPK_BUILD_ID__}</Tag>
        </View>
      </View>
      <Card className="demo-card">
        <CardHead>
          <View className="mptk-card__title">主题模式</View>
          <View className="mptk-card__subtitle">{`当前 ${themeLabel}，${dark ? '暗色' : '明色'}渲染；切换后全站样式、弹层与窗口背景立即生效`}</View>
        </CardHead>
        <CardContent>
          <Segmented
            items={THEME_ITEMS}
            value={mode}
            onChange={(next) => { setDemoThemeMode(next) }}
          />
        </CardContent>
      </Card>
      {menu.map((group) => {
        const entries = menuScope === 'all'
          ? group.entries
          : group.entries.filter((entry) => entry.status === 'ready')
        if (entries.length === 0) return null
        return (
          <Card key={group.id} className="demo-card">
            <CardHead><View className="mptk-card__title">{group.title}</View></CardHead>
            <CellGroup>
              {entries.map((entry) =>
                entry.status === 'ready' ? (
                  <Cell key={entry.id} title={entry.label} isLink onClick={() => go(entry.pageId)} />
                ) : (
                  <Cell key={entry.id} title={entry.label} disabled />
                ),
              )}
            </CellGroup>
          </Card>
        )
      })}
    </DemoPage>
  )
}
