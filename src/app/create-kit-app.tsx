import type { ComponentType, ReactNode } from 'react'
import Taro from '@tarojs/taro'
import * as generatedConfig from 'mp-taro-kit/config/generated'
import { configure } from '../platform/configure.js'
import { getKitConfig, setKitConfig, type KitConfig } from '../config/kit-config.js'
import { setThemeLock, setThemeMode, type ThemeMode } from '../theme/theme.js'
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
import { setGlobalShare } from '../share/registry.js'
import { setShareCurrentPagePathProvider } from '../share/platform.js'
import type { KitShareOptions } from '../share/types.js'
import { setBehaviorRegistry } from '../behaviors/registry.js'
import type { KitBehaviorsOption, KitBehaviorSchedule } from '../behaviors/index.js'
import { setLifecycleStopHandler, type LifecycleStopHandler } from './lifecycle-stop.js'
import { configureHttp } from '../http/registry.js'
import type { HttpInstanceOptions } from '../http/types.js'

export type { CommandHost } from './kit-hosts.js'
export type { StartupHooks } from './startup.js'

/**
 * kit-page 域的 app 级配置：分享默认值、导航栏策略、页面 / 组件生命周期行为。
 * 消费方都在 mp-taro-kit/kit-page（KitPage 与三个生命周期 hook），页面级可覆盖。
 */
export interface KitPageDefaults {
  /**
   * 应用级分享配置：`defaults` 全局默认值（title / imageUrl / path / params），
   * 只作为各页面的默认来源，本身不打开任何页面分享；`transform` 在页面 / 组件打开分享并求值后改写最终结果。
   * 页面 / 组件仍需写自己的分享配置（useShare）。
   */
  share?: KitShareOptions
  /**
   * 导航栏回首页策略：全局默认首页 + 整体接管。
   * 不传也能用——注册首页（entryPagePath / pages[0]）与 tabBar 清单自动从 app 配置读；
   * 页面级同名配置走 KitPage 的 navBar，优先于这里。
   */
  navBar?: NavBarHomePolicy
  /**
   * 页面 / 组件生命周期行为：一个键、两种形状。
   * - 一套配置（含 `scope` / `methods` / 任一 `on*` / `after*` 键）：所有页面与组件默认执行，
   *   宿主不写选择字段，方法平铺成 `behaviors.<方法>()`。
   * - 分组字典（键为分组名）：宿主用数组调度分组、用对象覆盖默认调度参数，
   *   方法挂成 `behaviors.<分组>.<方法>()`；页面不写选择时按 `behaviorsDefault` 执行。
   * 形状判别只认键名，所以多套的分组名不能与 `scope` / `methods` / 十个钩子名重名。
   */
  behaviors?: KitBehaviorsOption
  /**
   * 多套行为的默认调度清单：页面 / 组件不写 `behaviors` 时按顺序执行。
   * 每项是分组名字符串或 `[分组名, 参数?]` 元组；引用未注册分组、重复分组当场抛错。
   * 只与多套 `behaviors` 一起使用，单套配置同时写它会当场抛错。
   */
  behaviorsDefault?: KitBehaviorSchedule
  /**
   * 生命周期停止的全局兜底：页面调用 `stop()` 后、页面自己的 `onLifecycleStop`
   * 没返回 `false` 时执行。只对页面生效（组件停止只影响组件自己）。
   */
  onLifecycleStop?: LifecycleStopHandler
}

export interface CreateKitAppOptions {
  /**
   * 主题：运行时初始模式与明暗切换回调。
   * 主题样式打包模式由 kit.config.mjs 的 theme 决定，不在这里。
   */
  theme?: {
    mode?: ThemeMode
    /** 明暗结果变化时触发；参数 dark = 当前是否暗色。 */
    onThemeChange?: (dark: boolean) => void
  }
  /**
   * 要挂载的命令宿主，默认空（不挂任何命令宿主）。
   * 用哪个命令就从 mp-taro-kit/app 显式 import 对应 Host 传进来；不传即不挂，调命令会抛错。
   */
  commandHosts?: readonly CommandHost[]
  /**
   * 应用启动。init 完成后页面生命周期继续；background 在 init 成功后启动，
   * 与页面流程并行，失败记录日志。跨阶段传值用业务闭包变量。
   * 未配置时页面直接进入自身生命周期。
   */
  startup?: StartupHooks
  /**
   * kit-page 域的 app 级配置：`share`（分享默认值）、`navBar`（导航栏策略）、
   * `behaviors` / `behaviorsDefault`（页面 / 组件生命周期行为与默认调度）。
   * 消费方都在 mp-taro-kit/kit-page。
   */
  kitPage?: KitPageDefaults
  /**
   * 应用级命名 http 实例：任意模块 `getHttp(name)` 按名取，无默认实例。
   * 独立指纹——配置没变不重建（保留各实例的缓存 / 去重 / 鉴权状态），变化才整体替换；
   * 不传不触碰已有注册表。配置在 `configure` 之后、`startStartup` 之前生效，init 里即可发请求。
   */
  http?: { instances: Record<string, HttpInstanceOptions> }
}

interface KitAppSlot {
  /** 上次初始化的配置指纹；相同则不重放，不同则整体重配（兼顾 HMR / 多 App 实例）。 */
  fingerprint: string | null
  /** http 独立指纹：与其余配置解耦，主题等无关配置变化不重建 http 实例。 */
  httpFingerprint: string | null
}

/**
 * 函数按引用分配稳定 id。JSON.stringify 会直接丢掉函数值，曾经只记 `hasFaces` 布尔，
 * 于是 HMR 换了 onThemeChange 实现也认不出，仍沿用第一次注入的旧函数。
 */
type AnyFunction = (...args: never[]) => unknown

/*
 * 函数 id 必须跨副本共享分配：指纹存在共享单例里，而 WeakMap / 计数器是模块级的，
 * 两个副本会各自从 1 编号，两份不同的回调可能都算出 `fn:1`，第二份配置被当成「没变」直接跳过。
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
  return createSingleton<KitAppSlot>('kit-app', () => ({ fingerprint: null, httpFingerprint: null }))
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
 * 消费方 app 入口一行接入：自动注入统一配置，再装配平台能力 / 存储 / 安全区 / 主题 / 命令宿主 / 行为注册。
 * 初始化按配置指纹去重：同样配置只做一次，配置变了（HMR 重载或主题回调变化）则整体重放。
 */
export function createKitApp<P extends { children?: ReactNode }>(
  App: ComponentType<P>,
  options: CreateKitAppOptions = {},
): ComponentType<P> {
  const { buildTheme } = injectGeneratedConfig()
  const config = getKitConfig()
  // 构建期固定单色时，运行时强制锁定该模式：CSS 只打包了一套，不能按系统或手动切到另一套。
  const effectiveMode: ThemeMode = buildTheme === 'auto' ? (options.theme?.mode ?? 'auto') : buildTheme
  const fingerprint = JSON.stringify(fingerprintValue({
    buildTheme,
    mode: effectiveMode,
    onThemeChange: options.theme?.onThemeChange ?? null,
    share: options.kitPage?.share ?? null,
    // 前缀决定 persist 落在哪个域：它变了必须重建存储实例，否则业务按新配置读不到旧数据。
    storagePrefix: config.runtime.storage.prefix,
    request: config.runtime.request,
    router: config.runtime.router,
    window: config.window,
  }))
  // http 单独算指纹：不进上面的总指纹，主题 / 统一配置变化时不动命名实例，
  // 避免无谓重建丢掉缓存 / 去重 / 鉴权状态。函数值同样经 fingerprintValue 分配稳定 id。
  const httpFingerprint = options.http === undefined
    ? null
    : JSON.stringify(fingerprintValue(options.http))

  const state = slot()
  if (state.fingerprint !== fingerprint) {
    configure(createTaroFaces())
    if (!hasDefaultStorageDriver()) setDefaultStorageDriver(createTaroStorageDriver())
    // store.persist 不传 storage 时落到这里：Taro 存储、persist 命名空间，业务只写 persist.name。
    // 前缀在这里注入：storage 层不认识 kit.config，装配点是唯一知道宿主配置的地方。
    const storagePrefix = config.runtime.storage.prefix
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

    // 窗口色始终按主题同步：颜色来自 kit.config.mjs 的 platform.weapp.window，消费方无开关。
    // 页面切换会把窗口色重置回官方 DarkMode 配置；注册给 KitPage 在每次 onShow 重刷。
    setWindowBackgroundSync((dark) => applyWindowBackground(dark))
    const userOnThemeChange = options.theme?.onThemeChange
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
    setGlobalShare(options.kitPage?.share)
    state.fingerprint = fingerprint
  }

  // http 注册表独立指纹：配置在 configure 之后、startStartup 之前生效，
  // 让 startup.init 里就能 getHttp(name) 发请求。不传 http 不碰已有注册表。
  if (options.http !== undefined && state.httpFingerprint !== httpFingerprint) {
    configureHttp(options.http)
    state.httpFingerprint = httpFingerprint
  }

  // Taro 的 App 根节点不投影成页面可见子树，宿主只在 KitPage 里渲染才能进入当前页面。
  setKitHosts(options.commandHosts ?? [])
  setPageKeyProvider(currentPageKeyFromTaro)
  setPageRouteProvider(currentPageRouteFromTaro)
  setShareCurrentPagePathProvider(currentPageUrlFromTaro)

  // 行为注册表跨副本单例：每次 createKitApp 整体重设（不传即清空），不进配置指纹。
  // 已挂载的宿主只在后续相位读新实现；方法在首个相位才解析，渲染期读不到 behaviors 字段。
  setBehaviorRegistry({
    behaviors: options.kitPage?.behaviors,
    behaviorsDefault: options.kitPage?.behaviorsDefault,
  })

  // 停止回调：页面调用 stop() 且未自行接管（onLifecycleStop 返回 false）时执行。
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

  // 应用启动在 configure 与全部宿主/身份/行为/停止/导航装配之后起跑：
  // init 里同步调 showLoading / showToast / dialog 时页面归属与依赖都已就绪。
  // startStartup 自带单例幂等，HMR / 多 App 实例都只跑一轮；不受配置指纹重放影响。
  startStartup(options.startup)

  function KitApp(props: P) {
    return <App {...props} />
  }
  return KitApp
}
