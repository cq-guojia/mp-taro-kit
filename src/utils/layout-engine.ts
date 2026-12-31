/** 跨引擎布局原语的渲染通道判定（内部工具，不对外导出）。 */
import { baseLibAtLeast, isWeappEnv } from './env.js'
import { resolveRenderer } from './renderer.js'

/** WebView 下 `<grid-view>` 兼容实现的 padding 完善支持起始版本；低于它统一走 CSS 兜底。 */
export const GRID_WEBVIEW_MIN_BASE_LIB = '3.0.0'

export type LayoutEngine = 'native' | 'css'

/** 非 weapp 端（H5 等）绝不渲染 Taro 原生 GridView，避免 `notSupport('GridView')`。 */
export function resolveGridEngine(fallback: 'native' | 'css' = 'native'): LayoutEngine {
  if (fallback === 'css') return 'css'
  if (!isWeappEnv()) return 'css'
  if (resolveRenderer() === 'skyline') return 'native'
  // WebView：官方兼容实现自 2.30.4+，但 padding 属性 3.0.0+ 才完善；低于 3.0.0 整体降级 CSS。
  return baseLibAtLeast(GRID_WEBVIEW_MIN_BASE_LIB) ? 'native' : 'css'
}

/** `<list-view>` 仅 Skyline 原生支持；WebView / H5 回退普通 View 列表。 */
export function resolveListEngine(): LayoutEngine {
  if (!isWeappEnv()) return 'css'
  return resolveRenderer() === 'skyline' ? 'native' : 'css'
}
