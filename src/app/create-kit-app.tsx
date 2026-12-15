import type { ComponentType, ReactNode } from 'react'
import Taro from '@tarojs/taro'
import { configure, type CoreConfig, type PlatformFaces } from '../platform/index.js'
import { getKitConfig, setKitConfig, type KitConfig } from '../config/kit-config.js'
import { setThemeMode, type ThemeMode } from '../theme/theme.js'
import { configureSafeArea } from '../utils/safe-area.js'
import { setPageKeyProvider, setPageRouteProvider } from '../utils/page-route.js'
import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'
import { currentPageKeyFromTaro, currentPageRouteFromTaro } from './current-page.js'
import { currentPageUrlFromTaro } from './current-page-url.js'
import { setKitHosts, type CommandHost } from './kit-hosts.js'
import { setWindowBackgroundSync } from './kit-window-background.js'
import { createTaroFaces } from './taro-faces.js'
import { createTaroStorageDriver } from './taro-storage-driver.js'
import { createStorage, hasDefaultStorageDriver, setDefaultStorageDriver } from '../storage/create-storage.js'
import { toStateStorage } from '../storage/to-state-storage.js'
import { setDefaultPersistStorage } from '../store/index.js'
import { setNavBarHomePolicy, type NavBarHomePolicy } from '../nav-bar/home.js'
import { readTaroAppConfig } from './taro-app-config.js'
import { startStartup, type StartupHooks } from './startup.js'
import { setGlobalShareDefaults } from '../share/registry.js'
import { setShareCurrentPagePathProvider } from '../share/platform.js'
import type { KitShareDefaults } from '../share/types.js'
import { setBehaviorRegistry } from '../behaviors/registry.js'
import type { KitBehaviorsOption } from '../behaviors/index.js'
import { setLifecycleStopHandler, type LifecycleStopHandler } from './lifecycle-stop.js'

export type { CommandHost } from './kit-hosts.js'
export type { StartupHooks } from './startup.js'

export interface ThemeConfig {
  readonly light: { readonly bgColor: string }
  readonly dark: { readonly bgColor: string }
}

/**
 * kit-page 域的 app 级配置：分享默认值、导航栏策略、页面 / 组件基类行为。
 * 这三项的消费方都在 mp-taro-kit/kit-page（KitPage 与两个基类），页面级可覆盖，
 * 收在一个容器里，避免和 App 装配（faces / 存储 / 主题）混在顶层。
 */
export interface KitPageDefaults {
  /**
   * 分享全局默认值（title / imageUrl / path / params）。只作为各页面的默认来源，
   * 本身不打开任何页面分享；页面 / 组件仍需写自己的 share / useShare。
   */
  share?: KitShareDefaults
  /**
   * 导航栏回首页策略：全局默认首页 + 整体接管。
   * 不传也能用——注册首页（entryPagePath / pages[0]）与 tabBar 清单自动从 app 配置读；
   * 页面级同名配置走 KitPage 的 navBar，优先于这里。
   */
  navBar?: NavBarHomePolicy
  /**
   * 页面 / 组件基类的钩子与方法扩展：一个键、两种形状。
   * - 一套配置（含 `scope` / `methods` / 任一 `on*` / `after*` 键）：全局注入所有页面与组件，
   *   宿主不写选择字段，方法平铺成 `this.<方法>()`。
   * - 分组字典（键为分组名）：宿主写 `behaviors = { <分组>: <参数> }` 选择并按页传参，
   *   方法挂成 `this.<分组>.<方法>()`。
   * 形状判别只认键名，所以多套的分组名不能与 `scope` / `methods` / 六个钩子名重名。
   */
  behaviors?: KitBehaviorsOption
  /**
   * 生命周期停止的全局兜底：页面调用 `stopLifecycle` 后、页面自己的 `onLifecycleStop`
   * 没返回 `false` 时执行。只对页面生效（组件停止只影响组件自己）。
   */
  onLifecycleStop?: LifecycleStopHandler
}

export interface CreateKitAppOptions {
  /**
   * 宿主统一配置：由插件生成的 HOST_KIT_CONFIG。
   * 在其余装配读取配置前注入；不传时沿用调用方此前的 setKitConfig 结果或库默认表。
   */
  hostConfig?: KitConfig
  /** 业务覆盖的 faces；未给的走 Taro 默认实现。 */
  faces?: Partial<PlatformFaces>
  /** core 配置（timeout / debug / headers），透传 configure。 */
  core?: Partial<CoreConfig>
  /** storage driver；不传用 Taro 默认实现。只注册默认 driver，不进指纹。 */
  storage?: { driver?: import('../storage/driver.js').StorageDriver }
  /**
   * 主题：mode + 宿主 theme.json + 暗色副作用。
   * onDarkChange 默认用 themeConfig 同步窗口背景，给了就覆盖。
   */
  theme?: {
    mode?: ThemeMode
    themeConfig?: ThemeConfig
    onDarkChange?: (dark: boolean) => void
  }
  /**
   * 要挂载的命令宿主，默认空（不挂任何命令宿主）。
   * 用哪个命令就从 mp-taro-kit/app 显式 import 对应 Host 传进来；不传即不挂，调命令会抛错。
   */
  hosts?: readonly CommandHost[]
  /**
   * 应用启动。init 完成后页面生命周期继续；background 在 init 成功后启动，
   * 与页面流程并行，失败记录日志。跨阶段传值用业务闭包变量。
   * 未配置时页面直接进入自身生命周期。
   */
  startup?: StartupHooks
  /**
   * kit-page 域的 app 级配置：`share`（分享默认值）、`navBar`（导航栏策略）、
   * `behaviors`（页面 / 组件基类行为）。消费方都在 mp-taro-kit/kit-page。
   */
  kitPage?: KitPageDefaults
}

interface KitAppSlot {
  /** 上次初始化的配置指纹；相同则不重放，不同则整体重配（兼顾 HMR / 多 App 实例）。 */
  fingerprint: string | null
}

/**
 * 函数按引用分配稳定 id。JSON.stringify 会直接丢掉函数值，曾经只记 `hasFaces` 布尔，
 * 于是 HMR 换了 faces / onDarkChange 实现也认不出，仍沿用第一次注入的旧函数。
 */
type AnyFunction = (...args: never[]) => unknown

/*
 * 函数 id 必须跨副本共享分配：指纹存在共享单例里，而 WeakMap / 计数器是模块级的，
 * 两个副本会各自从 1 编号，两份不同的 faces 可能都算出 `fn:1`，第二份配置被当成「没变」直接跳过。
 */
const functionIdSlot = createSingleton('kit-app-fnids', () => ({
  ids: new WeakMap<AnyFunction, number>(),
}))

function fingerprintValue(value: unknown): unknown {
  if (typeof value === 'function') {
    const fn = value as AnyFunction
    let id = functionIdSlot.ids.get(fn)
    if (id === undefined) {
      id = nextGlobalSeq('app-fn')
      functionIdSlot.ids.set(fn, id)
    }
    return `fn:${String(id)}`
  }
  if (Array.isArray(value)) return value.map(fingerprintValue)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fingerprintValue(item)]))
  }
  return value
}

function slot(): KitAppSlot {
  return createSingleton<KitAppSlot>('kit-app', () => ({ fingerprint: null }))
}

function applyWindowBackground(dark: boolean, themeConfig?: ThemeConfig): void {
  if (themeConfig === undefined) return
  const bgColor = dark ? themeConfig.dark.bgColor : themeConfig.light.bgColor
  void Taro.setBackgroundColor({
    backgroundColor: bgColor,
    backgroundColorTop: bgColor,
    backgroundColorBottom: bgColor,
  })
}

/**
 * 消费方 app 入口一行接入：configure(faces) + storage driver + 安全区 + 主题 + 命令宿主 + 行为注册。
 * 初始化按配置指纹去重：configure 是整体覆盖，同样配置只做一次，
 * 配置变了（改 faces / 主题，或 HMR 重载）则整体重放，不静默吞掉新配置。
 */
export function createKitApp<P extends { children?: ReactNode }>(
  App: ComponentType<P>,
  options: CreateKitAppOptions = {},
): ComponentType<P> {
  if (options.hostConfig !== undefined) setKitConfig(options.hostConfig)
  const themeConfig = options.theme?.themeConfig
  const fingerprint = JSON.stringify(fingerprintValue({
    core: options.core ?? null,
    mode: options.theme?.mode ?? 'auto',
    colors: themeConfig === undefined ? null : [themeConfig.light.bgColor, themeConfig.dark.bgColor],
    faces: options.faces ?? null,
    onDarkChange: options.theme?.onDarkChange ?? null,
    share: options.kitPage?.share ?? null,
    // 前缀决定 persist 落在哪个域：它变了必须重建存储实例，否则业务按新配置读不到旧数据。
    storagePrefix: getKitConfig().runtime.core.storagePrefix,
  }))

  const state = slot()
  if (state.fingerprint !== fingerprint) {
    configure(createTaroFaces(options.faces), options.core)
    if (options.storage?.driver !== undefined) setDefaultStorageDriver(options.storage.driver)
    else if (!hasDefaultStorageDriver()) setDefaultStorageDriver(createTaroStorageDriver())
    // store.persist 不传 storage 时落到这里：Taro 存储、persist 命名空间，业务只写 persist.name。
    // 前缀在这里注入：storage 层不认识 kit.config，装配点是唯一知道宿主配置的地方。
    const storagePrefix = getKitConfig().runtime.core.storagePrefix
    setDefaultPersistStorage(toStateStorage(createStorage({ namespace: 'persist', prefix: storagePrefix })))

    const windowInfo = Taro.getWindowInfo()
    const menuButton = Taro.getMenuButtonBoundingClientRect()
    // 底部横条真值 = 屏幕高 - 安全区底边。safeArea 在 H5 / 部分机型缺失，取不到按 0，
    // 交 CSS env() 兜底。Skyline 下不能靠 env(safe-area-inset-bottom) 自己取，必须注入。
    const safeArea = windowInfo.safeArea
    const bottomInset =
      safeArea && typeof windowInfo.screenHeight === 'number'
        ? Math.max(windowInfo.screenHeight - safeArea.bottom, 0)
        : 0
    configureSafeArea({
      statusBarHeight: windowInfo.statusBarHeight ?? 0,
      menuButton: { top: menuButton.top, height: menuButton.height },
      bottomInset,
    })

    const onDarkChange =
      options.theme?.onDarkChange ?? ((dark: boolean) => applyWindowBackground(dark, themeConfig))
    // 页面切换会把窗口色重置回官方 DarkMode 配置；注册给 KitPage 在每次 onShow 重刷。
    // 业务自定义 onDarkChange 时同样要同步：它只覆盖「主题变化」的副作用，不含页面切换。
    setWindowBackgroundSync(themeConfig === undefined ? null : (dark) => applyWindowBackground(dark, themeConfig))
    setThemeMode(options.theme?.mode ?? 'auto', {
      systemDark: () => Taro.getAppBaseInfo().theme === 'dark',
      onSystemDarkChange: (notify) => {
        const onChange = (res: { theme: 'light' | 'dark' }) => notify(res.theme === 'dark')
        Taro.onThemeChange(onChange)
        return () => Taro.offThemeChange(onChange)
      },
      onDarkChange,
    })
    setGlobalShareDefaults(options.kitPage?.share)
    state.fingerprint = fingerprint
  }

  // 应用启动在 configure 之后起跑：init 里常要发请求 / 读存储，依赖上面的平台装配。
  // startStartup 自带单例幂等，HMR / 多 App 实例都只跑一轮；不受配置指纹重放影响。
  startStartup(options.startup)

  // Taro 的 App 根节点不投影成页面可见子树，宿主只在 KitPage 里渲染才能进入当前页面。
  setKitHosts(options.hosts ?? [])
  setPageKeyProvider(currentPageKeyFromTaro)
  setPageRouteProvider(currentPageRouteFromTaro)
  setShareCurrentPagePathProvider(currentPageUrlFromTaro)

  // 行为注册表跨副本单例：每次 createKitApp 整体重设（不传即清空），不进配置指纹。
  // 已挂载的宿主只在后续相位读新实现；方法在首个相位才注入，构造期读不到 behaviors 字段。
  setBehaviorRegistry({
    behaviors: options.kitPage?.behaviors,
  })

  // 停止回调：页面调用 stopLifecycle 且未自行接管（onLifecycleStop 返回 false）时执行。
  // 与行为注册表同一口径：每次调用整体重设、不传即清空，不进配置指纹。
  setLifecycleStopHandler(options.kitPage?.onLifecycleStop)

  // 导航栏回首页策略：app 级一次注入，页面级同名键在 NavBar 上覆盖。
  // 注册首页与 tabBar 清单懒读：createKitApp 执行时 App 还没构造，Taro.getApp() 取不到配置。
  const navBar = options.kitPage?.navBar
  setNavBarHomePolicy({
    ...navBar,
    entryPage: navBar?.entryPage ?? (() => {
      const config = readTaroAppConfig()
      return config?.entryPagePath ?? config?.pages?.[0]
    }),
    tabPages: navBar?.tabPages ?? (() => {
      const config = readTaroAppConfig()
      return (config?.tabBar?.list ?? [])
        .map((item) => item.pagePath)
        .filter((path): path is string => typeof path === 'string' && path !== '')
    }),
  })

  function KitApp(props: P) {
    return <App {...props} />
  }
  return KitApp
}
