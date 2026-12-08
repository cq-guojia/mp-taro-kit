import { useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text } from '@tarojs/components'
import { Button } from 'mp-taro-kit/ui/actions'
import { Icon } from 'mp-taro-kit/ui/display/icon'
import { NavBar } from 'mp-taro-kit/ui/navigation'
import { showToast } from 'mp-taro-kit/ui/commands/toast'

import 'mp-taro-kit/ui/actions/style'
import 'mp-taro-kit/ui/navigation/style'
import { DemoPage } from '../../components/DemoBlock'
import { DEMO_LOGO_CLASS } from '../../icons/mp-taro-kit/demo/color/class'

const HOME_URL = '/pages/index/index'
// 与 DemoNav 同口径：系统几何进程内只取一次，页面切换不重复查询。
const windowInfo = Taro.getWindowInfo()
const menuButton = Taro.getMenuButtonBoundingClientRect()

export default function NavigationPage() {
  const [navTitle, setNavTitle] = useState('自定义导航栏')
  const [showBack, setShowBack] = useState(true)
  const [showLogo, setShowLogo] = useState(false)
  const canGoBack = Taro.getCurrentPages().length > 1

  /* 本站每页顶部本来就有 NavBar；这一页把它从壳的默认实现换成可调参数的那条，
     位置仍在滚动区外，让使用者看到它真正该待的地方。返回键不吞点击：真返回 + toast。 */
  const leave = () => {
    void showToast('已点击返回')
    if (canGoBack) void Taro.navigateBack({ delta: 1 })
    else void Taro.reLaunch({ url: HOME_URL })
  }

  const nav = (
    <NavBar
      title={navTitle}
      titleIcon={showLogo ? <Text className={`${DEMO_LOGO_CLASS} demo-nav__logo`} /> : undefined}
      statusBarHeight={windowInfo.statusBarHeight ?? 0}
      menuButton={{ top: menuButton.top, height: menuButton.height }}
      showBack={showBack}
      backIcon={
        <Icon
          name={canGoBack ? 'common.base:move-left' : 'common.base:home'}
          className="demo-nav__back"
        />
      }
      onBack={leave}
    />
  )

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
              {`切换 logo（当前 ${showLogo ? '开' : '关'}）`}
            </Button>
          </View>
          <View className="demo-row">
            <Button className="demo-item" onClick={() => setShowBack(!showBack)}>
              {`切换返回键（当前 ${showBack ? '开' : '关'}）`}
            </Button>
          </View>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="navigation" render={render} nav={nav} />
}
