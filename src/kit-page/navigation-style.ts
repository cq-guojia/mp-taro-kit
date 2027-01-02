/**
 * 构建期由 mp-taro-kit/plugin 注入的页面导航栏样式元数据（页面路由 → 'custom' | 'default'）。
 * 仅由 KitPage 使用，归回 src/kit-page/；未走插件 / 纯测试 / H5 环境返回 undefined。
 */
export type PageNavigationStyle = 'custom' | 'default'

interface NavigationStyleGlobal {
  __MPTK_PAGE_NAVIGATION_STYLES__?: Record<string, string>
}

/** 按页面路由读取实际 navigationStyle（页面覆盖 app.json#window）；无元数据返回 undefined。 */
export function getPageNavigationStyle(route: string): PageNavigationStyle | undefined {
  if (route === '') return undefined
  try {
    const map = (globalThis as NavigationStyleGlobal).__MPTK_PAGE_NAVIGATION_STYLES__
    if (map === null || typeof map !== 'object') return undefined
    const value = map[route]
    return value === 'custom' || value === 'default' ? value : undefined
  } catch {
    return undefined
  }
}
