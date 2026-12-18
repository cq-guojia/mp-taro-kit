import { useState } from 'react'
import { Text, View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/button'
import { Icon } from 'mp-taro-kit/icon'
import type { KitPageNavBarProps } from 'mp-taro-kit/kit-page'
import { router } from 'mp-taro-kit/router'
import { showToast } from 'mp-taro-kit/toast'

import { DemoPage } from '../../components/DemoBlock'
import { DEMO_LOGO_CLASS } from '../../icons/mp-taro-kit/demo/color/class'

const HOME_URL = '/pages/index/index'

/** 三个图标同时作用于返回键与首页键，栈深变化也能看出切换结果。 */
const ICON_MODES: readonly Pick<KitPageNavBarProps, 'backIcon' | 'homeIcon'>[] = [
  {
    backIcon: <Icon name="common.base:move-left" className="demo-nav__back" />,
    homeIcon: <Text className="mptk-navbar__back-icon">‹</Text>,
  },
  {
    backIcon: <Icon name="common.base:home" className="demo-nav__back" />,
    homeIcon: undefined,
  },
  {
    backIcon: <Icon name="common.base:shoucang" className="demo-nav__back" />,
    homeIcon: <Icon name="common.base:shoucang" className="demo-nav__back" />,
  },
]

/** 导航栏参数只在这里切，几何与安全区由 KitPage + createKitApp 注入。 */
export default function NavigationPage() {
  const [navTitle, setNavTitle] = useState('自定义导航栏')
  const [showBack, setShowBack] = useState(true)
  const [showLogo, setShowLogo] = useState(false)
  const [iconMode, setIconMode] = useState(0)

  const leave = () => {
    void showToast('已点击返回')
    // showBack 强制出键时栈深可能只有 1：back() 会取消，此时落到首页，不做无效点击。
    void router.back().then((result) => {
      if (!result.success) void router.reLaunch(HOME_URL)
    })
  }

  const navBar: KitPageNavBarProps = {
    title: navTitle,
    titleIcon: showLogo ? <Text className={`${DEMO_LOGO_CLASS} demo-nav__logo`} /> : undefined,
    showBack,
    ...ICON_MODES[iconMode],
    onBack: leave,
  }

  const render = (id: string) => {
    if (id === 'navbar') {
      return (
        <View className="demo-stack">
          <View className="demo-row">
            <Button
              className="demo-item"
              onClick={() => setNavTitle(navTitle === '自定义导航栏' ? '标题已切换' : '自定义导航栏')}
            >
              切换标题
            </Button>
            <Button className="demo-item" onClick={() => setShowLogo(!showLogo)}>
              切换 logo
            </Button>
          </View>
          <View className="demo-row">
            <Button className="demo-item" onClick={() => setShowBack(!showBack)}>
              返回键 开/关
            </Button>
            <Button className="demo-item" onClick={() => setIconMode((iconMode + 1) % ICON_MODES.length)}>
              切换返回图标
            </Button>
          </View>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="navigation" render={render} navBar={navBar} />
}
