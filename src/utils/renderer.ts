import Taro from '@tarojs/taro'
import { readAppConfig } from './app-config.js'

export type RendererMode = 'skyline' | 'webview'
export type RendererSource = 'page' | 'stack' | 'taro' | 'skyline-info' | 'config' | 'fallback'

export interface RendererInfo {
  renderer: RendererMode
  /** 判定命中的证据来源：运行时实例 > 栈顶页面 > Taro 显式 skyline > wx.getSkylineInfoSync > app 配置 > webview 兜底。 */
  source: RendererSource
  /** 编译期声明为 skyline 但运行时不支持/被覆盖时，微信返回的原始原因（如 SwitchRender option set to webview）。 */
  reason?: string
}

interface SkylineInfoLike {
  isSupported?: unknown
  reason?: unknown
}

function asRenderer(value: unknown): RendererMode | null {
  return value === 'skyline' || value === 'webview' ? value : null
}

function readSkylineInfo(): { isSupported: boolean; reason?: string } | null {
  const wxObj = (globalThis as { wx?: { getSkylineInfoSync?: () => SkylineInfoLike } }).wx
  const fn = wxObj?.getSkylineInfoSync
  if (typeof fn !== 'function') return null
  try {
    const info = fn.call(wxObj)
    if (!info || typeof info !== 'object') return null
    if (typeof info.isSupported !== 'boolean') return null
    const reason = typeof info.reason === 'string' && info.reason.trim() !== '' ? info.reason : undefined
    return { isSupported: info.isSupported, reason }
  } catch {
    return null
  }
}

/**
 * 统一渲染引擎运行时判定真源：
 * - 微信官方真源为页面实例的 `this.renderer`（`getCurrentInstance().page.renderer` / 栈顶页面）；
 * - `Taro.getRenderer()` 在 `page.renderer` 缺失时会静默回落 `'webview'`，因此仅采信它显式返回 `'skyline'`；
 * - 再用 `wx.getSkylineInfoSync()` 校验环境是否真实支持/被 `Switch Render` 强切；
 * - 最后才回落到 `app.config.ts` 的 `renderer` 与安全默认 `'webview'`。
 */
export function resolveRendererInfo(): RendererInfo {
  const configured = asRenderer(readAppConfig()?.renderer)
  const skylineInfo = readSkylineInfo()
  const fallbackReason = configured === 'skyline' && skylineInfo?.isSupported === false
    ? skylineInfo.reason
    : undefined

  const withReason = (renderer: RendererMode, source: RendererSource): RendererInfo => (
    renderer === 'webview' && fallbackReason !== undefined
      ? { renderer, source, reason: fallbackReason }
      : { renderer, source }
  )

  const pageRenderer = asRenderer(
    (typeof Taro.getCurrentInstance === 'function'
      ? (Taro.getCurrentInstance()?.page as { renderer?: unknown } | undefined)?.renderer
      : undefined),
  )
  if (pageRenderer !== null) return withReason(pageRenderer, 'page')

  try {
    const stack = typeof Taro.getCurrentPages === 'function' ? Taro.getCurrentPages() : undefined
    const top = stack && stack.length > 0 ? stack[stack.length - 1] : undefined
    const stackRenderer = asRenderer((top as { renderer?: unknown } | undefined)?.renderer)
    if (stackRenderer !== null) return withReason(stackRenderer, 'stack')
  } catch {
    // 非页面环境忽略栈读取错误，继续走后续兜底。
  }

  if (typeof Taro.getRenderer === 'function') {
    const taroRenderer = Taro.getRenderer()
    if (taroRenderer === 'skyline') return { renderer: 'skyline', source: 'taro' }
  }

  if (configured === 'skyline' && skylineInfo !== null) {
    return skylineInfo.isSupported
      ? { renderer: 'skyline', source: 'skyline-info' }
      : withReason('webview', 'skyline-info')
  }

  if (configured !== null) return withReason(configured, 'config')
  return { renderer: 'webview', source: 'fallback' }
}

/** 读取当前实际渲染引擎（`'skyline' | 'webview'`），口径与 `resolveRendererInfo()` 完全一致。 */
export function resolveRenderer(): RendererMode {
  return resolveRendererInfo().renderer
}

/** 首帧同步判定 Skyline Worklet 能力，供 MotionScroll 选定无分支切换的原生外壳。 */
export function resolveMotionWorklet(): boolean {
  if (resolveRenderer() !== 'skyline') return false
  const api = (globalThis as {
    wx?: { worklet?: { shared?: unknown; runOnJS?: unknown } }
  }).wx
  return typeof api?.worklet?.shared === 'function' && typeof api.worklet.runOnJS === 'function'
}
