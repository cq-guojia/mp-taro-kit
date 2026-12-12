// 页面清单与 window 配置的真源；Taro 按 sourceRoot: 'src' 读取，由 src/app.config.ts 转发本文件。
// renderer 改成 'webview' 即可退回 WebView；其余页面与样式不变。
import { appPages } from './src/catalog'

const appConfig = {
  pages: appPages,
  // 窗口主题的唯一开关：写了 darkmode，插件才补 themeLocation、生成 theme.json 并补窗口背景字段；
  // 不写就完全不接管 app.json。themeLocation 不能写在这里——Taro 会去 src 读 theme.json，
  // 与插件 emit 到 dist 的同名资产冲突。
  darkmode: true,
  // 导航栏字段由宿主自己声明，插件不再代写：页面都是自定义导航栏，
  // 这里只留胶囊图标颜色，让它跟着明暗主题走；glassEaselWebview 让 WebView 回退也走 Glass-Easel。
  window: {
    navigationBarTitleText: 'mp-taro-kit',
    navigationBarTextStyle: '@navTxtStyle',
    glassEaselWebview: true,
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
