import type { ComponentType, ReactNode } from 'react'
import Taro from '@tarojs/taro'
import * as generatedConfig from 'mp-taro-kit/config/generated'
import { configure } from '../platform/configure.js'
import { getKitConfig, setKitConfig, type KitConfig } from '../config/kit-config.js'
import { setThemeLock, setThemeMode, type ThemeMode } from '../theme/theme.js'
import { configureSafeArea, getSafeAreaSnapshot } from '../utils/safe-area.js'
import { configureCssLength, setCssLengthResizeDispose } from '../utils/css-length.js'
import { setPageKeyProvider, setPageRouteProvider } from '../utils/page-route.js'
import { setPageUrlProvider } from '../utils/page-url.js'
import { setAppConfigProvider } from '../utils/app-config.js'
import { createSingleton } from '../utils/singleton.js'
import { currentPageKeyFromTaro, currentPageRouteFromTaro } from './current-page.js'
import { currentPageUrlFromTaro } from './current-page-url.js'
import { readTaroAppConfig } from './taro-app-config.js'
import { setKitHosts, type CommandHost } from './kit-hosts.js'
import { setWindowBackgroundSync } from './kit-window-background.js'
import { createTaroFaces } from './taro-faces.js'
import { createTaroStorageDriver } from './taro-storage-driver.js'
import { createStorage, hasDefaultStorageDriver, setDefaultStorageDriver } from '../storage/create-storage.js'
import { toStateStorage } from '../storage/to-state-storage.js'
import store from '../store/index.js'
import { startStartup, type StartupHooks } from './startup.js'
import { setLifecycleStopHandler, type LifecycleStopHandler } from './lifecycle-stop.js'
import {
  collectIntegrations,
  fingerprintOf,
  fingerprintValue,
  isKitIntegration,
  runIntegrationPhase,
  type KitIntegration,
} from './integrations/contract.js'
import type { CreateKitAppOptions } from './options.js'

export type { CommandHost, StartupHooks, LifecycleStopHandler }
export type { CreateKitAppOptions } from './options.js'

interface KitAppSlot {
  /** 上次初始化的配置指纹；相同则不重放，不同则整体重配（兼顾 HMR / 多 App 实例）。 */
  fingerprint: string | null
  /** 各 independent 集成的独立指纹槽：解耦总配置，避免无关变更重建能力实例。 */
  integrationFingerprints: Map<string, string>
  /** 上一次成功收集的集成清单：本次缺席的能力据此触发 cleanup，避免旧全局配置残留。 */
  integrations: readonly KitIntegration[]
}

function slot(): KitAppSlot {
  return createSingleton<KitAppSlot>('kit-app', () => ({
    fingerprint: null,
    integrationFingerprints: new Map<string, string>(),
    integrations: [],
  }))
}

function syncSafeAreaFromWindow(
  windowInfo: ReturnType<typeof Taro.getWindowInfo>,
  menuButton?: { top: number; height: number; left?: number; width?: number } | null,
): void {
  // 底部横条真值 = 屏幕高 - 安全区底边。safeArea 在 H5 / 部分机型缺失，取不到按 0，
  // 交 CSS env() 兜底。Skyline 下不能靠 env(safe-area-inset-bottom) 自己取，必须注入。
  const safeArea = windowInfo.safeArea
  const bottomInset =
    safeArea && typeof windowInfo.screenHeight === 'number'
      ? Math.max(windowInfo.screenHeight - safeArea.bottom, 0)
      : 0
  configureSafeArea({
    statusBarHeight: windowInfo.statusBarHeight ?? 0,
    menuButton: menuButton
      ? {
          top: menuButton.top,
          height: menuButton.height,
          ...(typeof menuButton.left === 'number' && Number.isFinite(menuButton.left) ? { left: menuButton.left } : {}),
          ...(typeof menuButton.width === 'number' && Number.isFinite(menuButton.width) ? { width: menuButton.width } : {}),
        }
      : undefined,
    bottomInset,
  })
}

function bindWindowResize(): void {
  setCssLengthResizeDispose(null)
  if (typeof Taro.onWindowResize !== 'function') return
  const onResize = (): void => {
    try {
      const windowInfo = Taro.getWindowInfo()
      const nextWidth = windowInfo.windowWidth
      if (typeof nextWidth === 'number' && Number.isFinite(nextWidth) && nextWidth > 0) {
        configureCssLength({ windowWidth: nextWidth })
      }
      const previous = getSafeAreaSnapshot()
      let menuButton: ReturnType<typeof Taro.getMenuButtonBoundingClientRect> | null = null
      try {
        menuButton = typeof Taro.getMenuButtonBoundingClientRect === 'function'
          ? Taro.getMenuButtonBoundingClientRect()
          : null
      } catch {
        menuButton = null
      }
      // resize 取不到有效胶囊几何（低版本接口缺失 / 抛错 / 返回 0 高）时保留上一次有效值，不传 null 覆写。
      const valid = menuButton !== null
        && Number.isFinite(menuButton.top)
        && Number.isFinite(menuButton.height)
        && menuButton.height > 0
      const fallback = previous.configured && previous.menuButton.height > 0
        ? {
            top: previous.menuButton.top,
            height: previous.menuButton.height,
            ...(previous.menuButton.left === undefined ? {} : { left: previous.menuButton.left }),
            ...(previous.menuButton.width === undefined ? {} : { width: previous.menuButton.width }),
          }
        : null
      syncSafeAreaFromWindow(windowInfo, valid ? menuButton : fallback)
    } catch {
      // 低版本或非窗口环境忽略 resize 刷新失败
    }
  }
  Taro.onWindowResize(onResize)
  setCssLengthResizeDispose(
    typeof Taro.offWindowResize === 'function' ? () => { Taro.offWindowResize(onResize) } : null,
  )
}

/** core 四项选项直接装配；六个集成字段允许显式 undefined；其余键必须带集成品牌。 */
const CORE_OPTION_KEYS: ReadonlySet<string> = new Set(['theme', 'commandHosts', 'startup', 'onLifecycleStop'])
const INTEGRATION_OPTION_KEYS: ReadonlySet<string> = new Set(['http', 'share', 'navBar', 'behaviors', 'pullDownRefresh', 'secondFloor'])

/** 第二个参数运行时校验：null / 数组 / 原始值要给明确契约错误，不落到底层 TypeError。 */
function assertOptions(options: unknown): CreateKitAppOptions {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('[mp-taro-kit/app] createKitApp 的第二个参数必须是对象')
  }
  return options as CreateKitAppOptions
}

/** 顶层未知字段必须是带品牌的集成对象：旧裸对象 / kitPage 容器不再静默失效。 */
function assertOptionValues(options: CreateKitAppOptions): void {
  for (const [key, value] of Object.entries(options)) {
    if (CORE_OPTION_KEYS.has(key) || isKitIntegration(value)) continue
    if (value === undefined && INTEGRATION_OPTION_KEYS.has(key)) continue
    throw new Error(
      `[mp-taro-kit/app] 选项 ${key} 不是集成对象：可选能力请用对应 withXxx() 包装后传入（旧 kitPage 容器已移除）`,
    )
  }
}

type BuildTheme = 'auto' | 'light' | 'dark'

/** 读取插件生成的配置与构建期主题模式；无插件环境（Node 测试）保留已有配置或默认表。 */
function injectGeneratedConfig(): { buildTheme: BuildTheme } {
  const generated = (generatedConfig as { HOST_KIT_CONFIG?: unknown }).HOST_KIT_CONFIG
  if (generated === undefined) return { buildTheme: 'auto' }
  setKitConfig(generated as KitConfig)
  const rawTheme = (generated as { theme?: unknown }).theme
  const buildTheme: BuildTheme = rawTheme === 'light' || rawTheme === 'dark' ? rawTheme : 'auto'
  return { buildTheme }
}

/** 按当前配置的窗口底色同步微信原生窗口；主题切换与每次页面显示都会调用。 */
function applyWindowBackground(dark: boolean): void {
  const window = getKitConfig().window
  const bgColor = dark ? window.dark.bgColor : window.light.bgColor
  void Taro.setBackgroundColor({
    backgroundColor: bgColor,
    backgroundColorTop: bgColor,
    backgroundColorBottom: bgColor,
  })
}

/**
 * 消费方 app 入口一行接入：自动注入统一配置，再装配平台能力 / 存储 / 安全区 / 主题 / 命令宿主。
 * 可选能力由 withXxx 集成对象携带，core 不静态 import 其实现；初始化按配置指纹去重，
 * 配置变了（HMR 重载或主题回调变化）则整体重放。
 */
export function createKitApp<P extends { children?: ReactNode }>(
  App: ComponentType<P>,
  options: CreateKitAppOptions = {},
): ComponentType<P> {
  const appOptions = assertOptions(options)
  const { buildTheme } = injectGeneratedConfig()
  const config = getKitConfig()
  const integrations = collectIntegrations(appOptions as Record<string, unknown>)
  assertOptionValues(appOptions)

  const state = slot()

  // 构建期固定单色时，运行时强制锁定该模式：CSS 只打包了一套，不能按系统或手动切到另一套。
  const effectiveMode: ThemeMode = buildTheme === 'auto' ? (appOptions.theme?.mode ?? 'auto') : buildTheme
  const fingerprint = JSON.stringify(fingerprintValue({
    buildTheme,
    mode: effectiveMode,
    onThemeChange: appOptions.theme?.onThemeChange ?? null,
    integrations: integrations
      .filter((item) => item.replay === 'fingerprint')
      .map((item) => ({ name: item.name, fingerprint: fingerprintOf(item) })),
    // 前缀决定 persist 落在哪个域：它变了必须重建存储实例，否则业务按新配置读不到旧数据。
    storagePrefix: config.runtime.storage.prefix,
    request: config.runtime.request,
    router: config.runtime.router,
    window: config.window,
  }))

  const fingerprintChanged = state.fingerprint !== fingerprint
  try {
    // 缺席清理与独立指纹槽清理先于总指纹提交：没有 cleanup 的集成缺席后也要删槽强制重放。
    // 逐个提交进度：某个 cleanup 抛错时，已清理成功的集成不再留在待清理列表里，重试不会重复清理。
    const pending = [...state.integrations]
    state.integrations = pending
    const currentNames = new Set(integrations.map((item) => item.name))
    for (const previous of [...pending]) {
      if (currentNames.has(previous.name)) continue
      state.integrationFingerprints.delete(previous.name)
      previous.cleanup?.()
      const index = pending.indexOf(previous)
      if (index >= 0) pending.splice(index, 1)
    }
    state.integrations = integrations
    // 同一集成名若从 independent 切到其他 replay，旧独立指纹槽也必须移除，否则切回时会跳过 apply。
    const independentNames = new Set(
      integrations.filter((item) => item.replay === 'independent').map((item) => item.name),
    )
    for (const name of [...state.integrationFingerprints.keys()]) {
      if (!independentNames.has(name)) state.integrationFingerprints.delete(name)
    }

    if (fingerprintChanged) {
      configure(createTaroFaces())
      if (!hasDefaultStorageDriver()) setDefaultStorageDriver(createTaroStorageDriver())
      // store.persist 不传 storage 时落到这里：Taro 存储、persist 命名空间，业务只写 persist.name。
      // 前缀在这里注入：storage 层不认识 kit.config，装配点是唯一知道宿主配置的地方。
      const storagePrefix = config.runtime.storage.prefix
      store.setDefaultPersistStorage(toStateStorage(createStorage({ namespace: 'persist', prefix: storagePrefix })))

      const windowInfo = Taro.getWindowInfo()
      const menuButton = Taro.getMenuButtonBoundingClientRect()
      configureCssLength({
        pxTransform: typeof Taro.pxTransform === 'function' ? (size) => Taro.pxTransform(size) : null,
        windowWidth: windowInfo.windowWidth,
      })
      syncSafeAreaFromWindow(windowInfo, menuButton)
      bindWindowResize()

      // 窗口色始终按主题同步：颜色来自 kit.config.mjs 的 platform.weapp.window，消费方无开关。
      // 页面切换会把窗口色重置回官方 DarkMode 配置；注册给 KitPage 在每次 onShow 重刷。
      setWindowBackgroundSync((dark) => applyWindowBackground(dark))
      const userOnThemeChange = appOptions.theme?.onThemeChange
      setThemeLock(buildTheme === 'auto' ? null : buildTheme)
      setThemeMode(effectiveMode, {
        systemDark: () => Taro.getAppBaseInfo().theme === 'dark',
        onSystemDarkChange: (notify) => {
          const onChange = (res: { theme: 'light' | 'dark' }) => notify(res.theme === 'dark')
          Taro.onThemeChange(onChange)
          return () => Taro.offThemeChange(onChange)
        },
        onThemeChange: (dark) => {
          applyWindowBackground(dark)
          userOnThemeChange?.(dark)
        },
      })
    }

    // Taro 的 App 根节点不投影成页面可见子树，宿主只在 KitPage 里渲染才能进入当前页面。
    setKitHosts(appOptions.commandHosts ?? [])
    setPageKeyProvider(currentPageKeyFromTaro)
    setPageRouteProvider(currentPageRouteFromTaro)
    // 当前页 URL 与 app 配置走共享平台槽：没有 withShare / withNavBar 时默认行为照样可用。
    setPageUrlProvider(currentPageUrlFromTaro)
    setAppConfigProvider(readTaroAppConfig)

    const ctx = { fingerprintChanged }
    runIntegrationPhase(integrations, 'fingerprint', ctx, state)
    runIntegrationPhase(integrations, 'independent', ctx, state)
    runIntegrationPhase(integrations, 'install', ctx, state)
    runIntegrationPhase(integrations, 'always', ctx, state)
    // 指纹最后提交：任一集成相位抛错时下次相同配置仍会重试，不中断启动。
    if (fingerprintChanged) state.fingerprint = fingerprint
  } catch (error) {
    // 清理或相位中途抛错会让全局状态处于半应用状态；清空缓存保证下次（无论同配置还是回退旧配置）完整重放。
    state.fingerprint = null
    state.integrationFingerprints.clear()
    throw error
  }

  // 停止回调：页面调用 stop() 且未自行接管（onLifecycleStop 返回 false）时执行。
  // 与行为注册表同一口径：每次调用整体重设、不传即清空，不进配置指纹。
  setLifecycleStopHandler(appOptions.onLifecycleStop)

  // 应用启动在 configure 与全部宿主/身份/集成装配之后起跑：
  // init 里同步调 showLoading / showToast / dialog 时页面归属与依赖都已就绪。
  // startStartup 自带单例幂等，HMR / 多 App 实例都只跑一轮；不受配置指纹重放影响。
  startStartup(appOptions.startup)

  function KitApp(props: P) {
    return <App {...props} />
  }
  return KitApp
}
