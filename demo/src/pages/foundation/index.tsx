import Taro from '@tarojs/taro'
import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'
import { pagePathOf } from '../../catalog'

export default function FoundationPage() {
  const open = (pageId: string) => {
    void Taro.navigateTo({ url: `/${pagePathOf(pageId)}` })
  }

  const render = (id: string) => {
    if (id === 'setup') {
      return (
        <CellGroup>
          <Cell title="config/index.js" value="挂 mp-taro-kit/plugin" />
          <Cell title="kit.config.mjs" value="写 theme / runtime / platform 差异" />
          <Cell title="app.config.ts" value="开 darkmode" />
          <Cell title="app.tsx" value="app.createKitApp（自动注入配置）" />
        </CellGroup>
      )
    }
    if (id === 'init-options') {
      return (
        <>
          <View className="mptk-card__title">基础配置</View>
          <CellGroup>
            <Cell title="theme" value="mode 初始值 / onThemeChange 回调" />
            <Cell title="commandHosts" value="命令宿主按需挂载" />
            <Cell title="onLifecycleStop" value="页面停止后的全局善后回调" isLink onClick={() => open('lifecycle-base')} />
          </CellGroup>
          <View className="mptk-card__title">应用启动</View>
          <CellGroup>
            <Cell title="startup" value="init 阻塞 / background 并行" isLink onClick={() => open('startup')} />
          </CellGroup>
          <View className="mptk-card__title">withXxx</View>
          <CellGroup>
            <Cell title="share" value="全站分享默认内容" isLink onClick={() => open('lifecycle-base')} />
            <Cell title="navBar" value="回首页策略，未配读 app 配置" isLink onClick={() => open('navigation')} />
            <Cell title="behaviors" value="页面 / 组件生命周期 hook 的钩子与方法" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="foundation" render={render} />
}
