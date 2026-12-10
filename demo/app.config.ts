// 页面清单与 window 配置的真源；Taro 按 sourceRoot: 'src' 读取，由 src/app.config.ts 转发本文件。
// renderer 改成 'webview' 即可退回 WebView；其余页面与样式不变。
import { appPages } from './src/catalog'

const appConfig = {
  pages: appPages,
  // darkmode / themeLocation / window 的 @bgColor 等窗口字段由 mp-taro-kit/plugin 在
  // generateBundle 阶段补进 app.json（值来自 kit.config.mjs）。这里不写，否则 Taro 内置通道
  // 会在 buildStart 从 src 读 theme.json 再 emit，与插件 emit 的同名资产冲突并被覆盖。
  window: {
    navigationBarTitleText: 'mp-taro-kit',
  },
  renderer: 'skyline',
  componentFramework: 'glass-easel',
  lazyCodeLoading: 'requiredComponents',
  rendererOptions: {
    skyline: {
      defaultDisplayBlock: true,
      defaultContentBox: true,
    },
  },
}

export default appConfig
