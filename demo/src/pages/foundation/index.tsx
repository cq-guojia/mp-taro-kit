import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function FoundationPage() {
  const render = (id: string) => {
    if (id === 'setup') {
      return (
        <CellGroup>
          <Cell title="挂插件  config/index.js 加 mp-taro-kit/plugin" />
          <Cell title="写差异  项目根 kit.config.mjs 写 runtime / window，不写吃默认" />
          <Cell title="入口装配  createKitApp(App, { hostConfig: HOST_KIT_CONFIG })" />
        </CellGroup>
      )
    }
    if (id === 'init-options') {
      return (
        <CellGroup>
          <Cell title="faces  只覆盖要改的 Taro 实现" />
          <Cell title="core  timeout / debug / headers" />
          <Cell title="主题启动默认  theme.mode / themeConfig" />
          <Cell title="存储装配  driver / 键前缀" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="foundation" render={render} />
}
