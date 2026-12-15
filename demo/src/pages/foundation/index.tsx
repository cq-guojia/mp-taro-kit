import { View, Text } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import { getConfig } from 'mp-taro-kit/platform'

import { DemoPage } from '../../components/DemoBlock'

export default function FoundationPage() {
  const config = getConfig()

  const render = (id: string) => {
    if (id === 'tokens') {
      return (
        <View>
          <View className="demo-row">
            <View className="demo-swatch demo-swatch--business" />
            <View className="demo-swatch demo-swatch--success" />
            <View className="demo-swatch demo-swatch--danger" />
          </View>
          <Text className="demo-note">色块只读 var(--mptk-*)；覆盖 page 上的同名变量即可整体换肤。</Text>
        </View>
      )
    }
    if (id === 'core-configure') {
      return (
        <View>
          <Text className="demo-note">{`timeout: ${config.timeout}`}</Text>
          <Text className="demo-note">{`debug: ${config.debug ? 'true' : 'false'}`}</Text>
          <Text className="demo-note">由 app.tsx 注入 7 个必填 faces（另含可选 invoke）后读取，未注入时这里会抛错。</Text>
        </View>
      )
    }
    if (id === 'init-options') {
      return (
        <CellGroup>
          <Cell title="插件" value="config/index.js 挂 mp-taro-kit/plugin，编译期生成配置与主题" />
          <Cell title="统一配置" value="setKitConfig(HOST_KIT_CONFIG) 注入 kit.config.mjs 的 runtime / window 差异" />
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
