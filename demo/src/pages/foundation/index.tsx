import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function FoundationPage() {
  const render = (id: string) => {
    if (id === 'setup') {
      return (
        <CellGroup>
          <Cell title="1 · 插件" value="config/index.js 挂 mp-taro-kit/plugin，编译期生成配置与主题" />
          <Cell title="2 · 差异配置" value="项目根 kit.config.mjs 写 runtime / window 差异" />
          <Cell title="3 · 入口装配" value="createKitApp(App, { hostConfig, faces, theme })" />
          <Cell title="hostConfig" value="传 HOST_KIT_CONFIG，取代旧版单独 setKitConfig 调用" />
          <Cell title="主题样式" value="import 'mp-taro-kit/theme/runtime'；darkmode 由 app.config.ts 决定" />
        </CellGroup>
      )
    }
    if (id === 'init-options') {
      return (
        <CellGroup>
          <Cell title="插件" value="config/index.js 挂 mp-taro-kit/plugin，编译期生成配置与主题" />
          <Cell title="统一配置" value="hostConfig: HOST_KIT_CONFIG 由 createKitApp 注入 kit.config.mjs 的 runtime / window 差异" />
          <Cell title="平台方法" value="faces 可覆盖 Taro 默认实现，差异项按需给" />
          <Cell title="请求默认" value="core 可配 timeout / debug / headers" />
          <Cell title="存储" value="driver 与键前缀可配，前缀来自 kit.config.mjs" />
          <Cell title="主题" value="theme.mode 与窗口背景可在入口指定" />
          <Cell title="命令宿主" value="hosts 默认空；用到的命令按需挂宿主" />
          <Cell title="导航栏" value="navBar 可配回首页策略，不配自动读 app 配置" />
          <Cell title="启动钩子" value="startup 可配 init / background 两段" />
          <Cell title="分享默认" value="share 只给全局默认值，不自动打开分享" />
          <Cell title="运行时策略" value="runtime.* 可配默认档、Toast、按钮色、Dialog、HTTP、Loading" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="foundation" render={render} />
}
