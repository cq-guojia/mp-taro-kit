import { createSingleton } from './singleton.js'

/**
 * 顶部安全区真值，宿主在 app 入口配置一次注入。
 * runtime 层零平台依赖，不 import Taro / React / DOM。
 *
 * 为什么必须注入、不能用 CSS env()：
 * - 页面 navigationStyle: 'custom' 时，微信不预留状态栏空间，fixed 从 y=0 起；
 * - Skyline 渲染器下 env(safe-area-inset-top) 取不到值（常为 0），真机尤其明显；
 * - 真值只能来自 getWindowInfo().statusBarHeight + getMenuButtonBoundingClientRect()。
 */
export interface SafeAreaFaces {
  /** 状态栏高度（px）；取自 Taro.getWindowInfo().statusBarHeight。 */
  readonly statusBarHeight?: number
  /** 右上胶囊几何（px）；取自 Taro.getMenuButtonBoundingClientRect()。 */
  readonly menuButton?: {
    readonly top: number
    readonly height: number
    readonly left?: number
    readonly width?: number
  }
  /**
   * 底部横条安全区高度（px）= screenHeight - safeArea.bottom。
   * 取自 Taro.getWindowInfo()，Skyline 下 env(safe-area-inset-bottom) 不可靠，必须注入真值。
   */
  readonly bottomInset?: number
}

/** 对外只读快照：全部 px；未注入时全 0，由 CSS env() 兜底。 */
export interface SafeAreaSnapshot {
  /** 状态栏高度 */
  readonly statusBar: number
  /** 导航栏内容区高度（不含状态栏）= 胶囊高 + 上下对称留白，与 NavBar 同口径 */
  readonly navbar: number
  /** 状态栏 + 导航栏：避开状态栏与胶囊的总高度 */
  readonly top: number
  /** 底部横条安全区高度；未注入为 0，由 CSS env() 兜底 */
  readonly bottom: number
  /** 右上胶囊原始几何；自定义导航栏按同一份真值排版，未注入为 0；left/width 在平台提供时原样透传 */
  readonly menuButton: {
    readonly top: number
    readonly height: number
    readonly left?: number
    readonly width?: number
  }
  readonly configured: boolean
}

export interface SafeAreaStore {
  readonly getSnapshot: () => SafeAreaSnapshot
  readonly configure: (faces: SafeAreaFaces) => void
  readonly subscribe: (listener: () => void) => () => void
}

/** 内部类型：测试复位口不对外暴露，只由 resetKitForTests 使用。 */
interface SafeAreaStoreInternal extends SafeAreaStore {
  readonly resetForTests: () => void
}

/** 无胶囊几何时的导航栏内容区兜底高度（微信原生内容区 44px）。 */
const NAVBAR_FALLBACK_H = 44

function createSafeAreaStore(): SafeAreaStoreInternal {
  let snapshot: SafeAreaSnapshot = {
    statusBar: 0,
    navbar: 0,
    top: 0,
    bottom: 0,
    menuButton: { top: 0, height: 0 },
    configured: false,
  }

  const listeners = new Set<() => void>()
  const notify = (): void => {
    for (const listener of [...listeners]) {
      // 单个订阅方异常不得中断其余订阅方，也不得反噬 configure 调度方。
      try {
        listener()
      } catch (error) {
        console.warn('[mp-taro-kit/safe-area] 安全区监听器执行失败：', error)
      }
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    configure: (faces) => {
      const statusBar = faces.statusBarHeight ?? 0
      const menu = faces.menuButton
      const menuButton = {
        top: menu?.top ?? 0,
        height: menu?.height ?? 0,
        ...(typeof menu?.left === 'number' && Number.isFinite(menu.left) ? { left: menu.left } : {}),
        ...(typeof menu?.width === 'number' && Number.isFinite(menu.width) ? { width: menu.width } : {}),
      }
      // 与 NavBar.tsx 完全同口径：内容高 = 胶囊高 + 上下对称留白（胶囊 top 距状态栏底 = gap）。
      // 不要写成 (top - statusBar + height) * 2——那会把胶囊高也乘进去，算出的高度偏大。
      const navbar =
        menu && menu.height > 0
          ? menu.height + Math.max(menu.top - statusBar, 0) * 2
          : NAVBAR_FALLBACK_H
      // 底部横条取注入真值，负数（异常机型）夹到 0。不在这里加呼吸间距——那是样式职责。
      const bottom = Math.max(faces.bottomInset ?? 0, 0)
      const next: SafeAreaSnapshot = { statusBar, navbar, top: statusBar + navbar, bottom, menuButton, configured: true }
      // 同值重配不通知：避免 resize 等重复注入引发无意义重渲染。
      const prev = snapshot
      if (
        prev.configured === next.configured
        && prev.statusBar === next.statusBar
        && prev.navbar === next.navbar
        && prev.top === next.top
        && prev.bottom === next.bottom
        && prev.menuButton.top === next.menuButton.top
        && prev.menuButton.height === next.menuButton.height
        && prev.menuButton.left === next.menuButton.left
        && prev.menuButton.width === next.menuButton.width
      ) {
        return
      }
      snapshot = next
      notify()
    },
    resetForTests: () => {
      snapshot = {
        statusBar: 0,
        navbar: 0,
        top: 0,
        bottom: 0,
        menuButton: { top: 0, height: 0 },
        configured: false,
      }
      notify()
    },
  }
}

/** 跨副本唯一的安全区状态：主包 / 分包各打一份库时也看到同一份注入值。 */
export function safeAreaState(): SafeAreaStore {
  return createSingleton<SafeAreaStoreInternal>('safe-area', createSafeAreaStore)
}

/** 宿主在 app 入口注入一次平台真值。 */
export function configureSafeArea(faces: SafeAreaFaces): void {
  safeAreaState().configure(faces)
}

/** 读当前顶部安全区快照。 */
export function getSafeAreaSnapshot(): SafeAreaSnapshot {
  return safeAreaState().getSnapshot()
}

/**
 * 仅测试用：重置注入状态。
 * @deprecated 使用 `mp-taro-kit/testing` 的 `resetKitForTests()` 统一复位。
 */
export function resetSafeAreaForTests(): void {
  ;(safeAreaState() as SafeAreaStoreInternal).resetForTests()
}
