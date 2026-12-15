import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function FoundationPage() {
  const render = (id: string) => {
    if (id === 'setup') {
      return (
        <CellGroup>
          <Cell title="config/index.js" value="挂 mp-taro-kit/plugin" />
          <Cell title="kit.config.mjs" value="写 runtime / window 差异" />
          <Cell title="app.config.ts" value="开 darkmode" />
          <Cell title="app.tsx" value="引主题样式 + createKitApp" />
        </CellGroup>
      )
    }
    if (id === 'init-options') {
      return (
        <>
          <View className="mptk-card__title">基础配置</View>
          <CellGroup>
            <Cell title="hostConfig" value="传 HOST_KIT_CONFIG" />
            <Cell title="faces" value="只覆盖要改的 Taro 实现" />
            <Cell title="core" value="timeout / debug / headers" />
            <Cell title="storage" value="driver 不传用默认" />
            <Cell title="theme" value="启动 mode / themeConfig" />
            <Cell title="hosts" value="用到才挂，默认空" />
          </CellGroup>
          <View className="mptk-card__title">分享</View>
          <CellGroup>
            <Cell title="share" value="全局默认值，不开分享" />
          </CellGroup>
          <View className="mptk-card__title">Startup</View>
          <CellGroup>
            <Cell title="startup" value="init 阻塞 / background 并行" />
          </CellGroup>
          <View className="mptk-card__title">NavBar</View>
          <CellGroup>
            <Cell title="navBar" value="回首页策略，不配读 app 配置" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="foundation" render={render} />
}
