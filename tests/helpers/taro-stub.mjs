/**
 * Taro 运行时桩的公共 API 块：各测试桩把它内嵌进自己的 default 对象。
 * 依赖桩源码内已定义 `noop`；页面 hook 捕获、getApp 与 createSelectorQuery 按场景各自实现。
 */
export const TARO_COMMON_API = `
  onWindowResize: noop,
  offWindowResize: noop,
  getWindowInfo: () => ({ statusBarHeight: 20, screenHeight: 800, windowWidth: 375, safeArea: { bottom: 780 } }),
  getMenuButtonBoundingClientRect: () => ({ top: 30, height: 32 }),
  getAppBaseInfo: () => ({ theme: 'light' }),
  getRenderer: () => 'webview',
  onThemeChange: noop,
  offThemeChange: noop,
  setBackgroundColor: noop,
`
