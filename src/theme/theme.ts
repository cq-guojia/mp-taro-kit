import kitStore from '../store/index.js'
import { createSingleton } from '../utils/singleton.js'

/** 明 / 暗 / 跟随系统；跟随系统时最终 dark 由 systemDark 决定。 */
export type ThemeMode = 'light' | 'dark' | 'auto'

/** 对外只读快照；dark 是派生值，组件只读它，不自己重算判定。 */
export interface ThemeSnapshot {
  readonly mode: ThemeMode
  readonly systemDark: boolean
  readonly dark: boolean
}

/**
 * 主题所需的平台能力，宿主在 app 入口配置一次注入。
 * runtime 层零平台依赖，不 import Taro / React / DOM。
 */
export interface ThemeFaces {
  /** 读当前系统是否暗色；不提供时 auto 表现为明色。 */
  readonly systemDark?: () => boolean
  /** 注册系统主题变化监听，返回取消订阅函数；小程序 App 无卸载钩子时可返回 void。 */
  readonly onSystemDarkChange?: (notify: (dark: boolean) => void) => (() => void) | undefined
  /** dark 变化时的原生层副作用：窗口背景、状态栏、导航栏等。 */
  readonly onThemeChange?: (dark: boolean) => void
}

export interface ThemeStore {
  readonly getSnapshot: () => ThemeSnapshot
  readonly subscribe: (listener: () => void) => () => void
  readonly setMode: (mode: ThemeMode, faces?: ThemeFaces) => void
  readonly setSystemDark: (dark: boolean) => void
}

/** 内部类型：测试复位口与构建期主题锁定不对外暴露，只由 createKitApp / resetKitForTests 使用。 */
interface ThemeStoreInternal extends ThemeStore {
  readonly setLocked: (mode: ThemeMode | null) => void
  readonly resetForTests: () => void
}

function assertMode(mode: ThemeMode): void {
  if (mode === 'light' || mode === 'dark' || mode === 'auto') return
  throw new Error(`[mp-taro-kit/theme] 非法主题模式 ${String(mode)}；只能是 'light' | 'dark' | 'auto'`)
}

function createThemeStore(): ThemeStoreInternal {
  let faces: ThemeFaces = {}
  let unsubscribe: (() => void) | undefined
  let lastNotifiedDark: boolean | undefined
  let mode: ThemeMode = 'auto'
  let lockedMode: ThemeMode | null = null
  let systemDark = false
  const store = kitStore.createKitStore<ThemeSnapshot>(
    () => ({ mode, systemDark, dark: mode === 'auto' ? systemDark : mode === 'dark' }),
    { id: 'mptk:theme' },
  )

  function recompute(): void {
    const dark = mode === 'auto' ? systemDark : mode === 'dark'
    store.setState({ mode, systemDark, dark })
    if (dark !== lastNotifiedDark) {
      lastNotifiedDark = dark
      faces.onThemeChange?.(dark)
    }
  }

  function bind(next: ThemeFaces): void {
    if (typeof unsubscribe === 'function') unsubscribe()
    unsubscribe = undefined
    faces = next
    // 换 faces 就是换副作用实现（HMR / 重配主题色）：明暗未变也要让新 onThemeChange 跑一次，
    // 否则窗口底色会一直停在旧回调画出的颜色。
    lastNotifiedDark = undefined
    if (faces.systemDark) systemDark = faces.systemDark() === true
    if (faces.onSystemDarkChange) {
      unsubscribe = faces.onSystemDarkChange((dark) => setSystemDark(dark))
    }
  }

  function setSystemDark(dark: boolean): void {
    const next = dark === true
    if (next === systemDark) return
    systemDark = next
    recompute()
  }

  function setMode(nextMode: ThemeMode, nextFaces?: ThemeFaces): void {
    assertMode(nextMode)
    const target = lockedMode ?? nextMode
    const changed = target !== mode
    mode = target
    if (nextFaces !== undefined) bind(nextFaces)
    if (changed || nextFaces !== undefined) recompute()
  }

  function setLocked(nextLocked: ThemeMode | null): void {
    if (nextLocked !== null) assertMode(nextLocked)
    lockedMode = nextLocked
    if (nextLocked !== null && mode !== nextLocked) {
      mode = nextLocked
      recompute()
    }
  }

  function resetForTests(): void {
    if (typeof unsubscribe === 'function') unsubscribe()
    unsubscribe = undefined
    faces = {}
    mode = 'auto'
    lockedMode = null
    systemDark = false
    lastNotifiedDark = undefined
    store.setState({ mode, systemDark, dark: false })
  }

  return {
    getSnapshot: () => store.getState(),
    subscribe(listener: () => void): () => void {
      return store.subscribe(listener)
    },
    setMode,
    setSystemDark,
    setLocked,
    resetForTests,
  }
}

/** 跨副本唯一的主题状态：store 底座存快照，单例包住 faces/订阅等闭包副作用。 */
export function themeState(): ThemeStore {
  return createSingleton<ThemeStoreInternal>('theme', createThemeStore)
}

/**
 * 设置主题模式。首次调用在 app 入口带上 faces 配置平台能力；
 * 开关里再次调用只传 mode，沿用已注入的能力。
 */
export function setThemeMode(mode: ThemeMode, faces?: ThemeFaces): void {
  themeState().setMode(mode, faces)
}

/**
 * 构建期固定单色（kit.config.mjs 的 theme 为 light/dark）时锁定运行时模式：
 * setThemeMode 仍接受调用，但解析结果固定为锁定值，避免与只打包了一套的 CSS 冲突。
 * 传 null 解除锁定（theme 为 auto）。
 */
export function setThemeLock(mode: ThemeMode | null): void {
  ;(themeState() as ThemeStoreInternal).setLocked(mode)
}

/** 宿主自行接管系统主题事件时可手动喂值；通常用 faces.onSystemDarkChange 自动接入。 */
export function setSystemDark(dark: boolean): void {
  themeState().setSystemDark(dark)
}

export function getThemeSnapshot(): ThemeSnapshot {
  return themeState().getSnapshot()
}

/** @deprecated 使用 `mp-taro-kit/testing` 的 `resetKitForTests()` 统一复位。 */
export function resetThemeForTests(): void {
  ;(themeState() as ThemeStoreInternal).resetForTests()
}
