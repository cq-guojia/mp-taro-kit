import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function FoundationPage() {
  const render = (id: string) => {
    if (id === 'setup') {
      return (
        <CellGroup>
          <Cell title="config/index.js  加 plugins:['mp-taro-kit/plugin']" />
          <Cell title="项目根 kit.config.mjs  写 runtime / window 差异，不写吃默认" />
          <Cell title="app.config.ts  自开 darkmode:true，插件才 emit theme.json" />
          <Cell title="app.tsx  引 theme/* 样式 + createKitApp(App, {…})，全局一次" />
        </CellGroup>
      )
    }
    if (id === 'init-options') {
      return (
        <>
          <View className="mptk-card__title">基础配置</View>
          <CellGroup>
            <Cell title="hostConfig  传 HOST_KIT_CONFIG，差异配置才生效" />
            <Cell title="faces  只覆盖要改的 Taro 实现" />
            <Cell title="core  timeout / debug / headers" />
            <Cell title="storage  driver 不传用 Taro 默认" />
            <Cell title="theme  启动 mode / themeConfig，细节查主题配置页" />
            <Cell title="hosts  用到 Toast / Dialog 才挂，默认空" />
          </CellGroup>
          <View className="mptk-card__title">分享</View>
          <CellGroup>
            <Cell title="share  全局默认值，不自动打开分享" />
          </CellGroup>
          <View className="mptk-card__title">Startup</View>
          <CellGroup>
            <Cell title="startup  init 阻塞 / background 并行" />
          </CellGroup>
          <View className="mptk-card__title">NavBar</View>
          <CellGroup>
            <Cell title="navBar  回首页策略，不配自动读 app 配置" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="foundation" render={render} />
}
