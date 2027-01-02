import '../overlay/style/index.css'
import '../loading/style/index.css'
import '../close-glyph/style/index.css'
import '../nav-bar/style/index.css'
import '../icon/fonts/common-base/style/index.css'
import './style/index.css'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Taro, { useDidHide, useDidShow, useLoad, useReady, useUnload } from '@tarojs/taro'
import { ScrollView, Text, View } from '@tarojs/components'
import { getThemeSnapshot } from '../theme/theme.js'
import { useThemeDark } from '../theme/use-theme.js'
import { getKitConfig } from '../config/kit-config.js'
import {
  BackToTop,
  FloatingAction,
  FloatingActionGroup,
  scrollViewToTop,
  useBackToTop,
  type FloatingActionPosition,
} from '../floating-action/index.js'
import { PageKeyContext, ToastBottomOffsetContext, usePageKey } from '../hooks/use-page-context.js'
import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'
import { kitHosts } from '../app/kit-hosts.js'
import { syncWindowBackground } from '../app/kit-window-background.js'
import { hasDirectScrollView, injectFirstScrollView } from './scroll-inject.js'
import {
  clampPullDistance,
  resolvePullStatus,
  usePullDownRefresh,
  type PullDownRefreshIndicatorState,
  type PullDownRefreshStatus,
  type PullDownRefreshStyle,
} from './pull-down-refresh.js'
import {
  getPullDownRefreshPolicy,
  mergePullDownRefreshPolicy,
  resolveBackgroundStyle,
  resolvePullBackdrop,
  resolvePullLeadingGeometry,
  resolveThemedColor,
  type LinearGradient,
  type PullBackground,
  type PullDownRefreshBackground,
  type PullDownRefreshGradientStop,
  type PullDownRefreshPolicy,
  type PullDownRefreshRingOptions,
  type PullDownRefreshSafeTop,
  type PullDownRefreshTransitionOptions,
  type PullDownRefreshWaveGradient,
  type PullDownRefreshWaveOptions,
  type PullDownRefreshWaveState,
  type ThemedColor,
} from './pull-down-policy.js'
import type { ElasticWaveIndicatorProps } from './ElasticWaveIndicator.js'
import { getKitPageCapabilities, noopUseSecondFloorGuide, warnMissingCapabilityOnce } from './capability-slot.js'
import {
  resolveDefaultSecondFloorThreshold,
  resolveEffectiveMaxDistance,
  resolvePullProgress,
  resolveSecondFloorHeight,
  resolveSecondFloorHeightPx,
  resolveSecondFloorPreview,
  resolveSecondFloorStatus,
  type SecondFloorMode,
  type SecondFloorStatus,
} from './second-floor.js'
import {
  getSecondFloorPolicy,
  isZeroSecondFloorRadius,
  mergeSecondFloorGuideOptions,
  mergeSecondFloorPolicy,
  resolveSecondFloorBackgroundCss,
  resolveSecondFloorCloseButton,
  resolveSecondFloorIndicatorColors,
  resolveSecondFloorPanelCornerColor,
  resolveSecondFloorPanelRadius,
  resolveSecondFloorPreviewConfig,
  resolveSecondFloorTransition,
  SECOND_FLOOR_DEFAULT_INDICATOR_FADE_RANGE,
  SECOND_FLOOR_DEFAULT_INDICATOR_OFFSET_Y,
  type SecondFloorCloseButtonOptions,
  type SecondFloorGuideCommonOptions,
  type SecondFloorIndicatorState,
  type SecondFloorPolicy,
  type SecondFloorPreviewOptions,
  type SecondFloorStateSnapshot,
  type SecondFloorTransitionOptions,
} from './second-floor-policy.js'
import type { KitPageSecondFloorGuideOptions } from './second-floor-guide-types.js'
import {
  MotionScroll,
  type MotionScrollMoveDetail,
  type MotionScrollSettleDetail,
  type MotionScrollThresholdDetail,
} from '../motion-scroll/index.js'
import { CloseGlyph } from '../close-glyph/CloseGlyph.js'
import { NavBar, isNavBarVisibleAtTop, triggerNavBarDoubleTap, type NavBarProps } from '../nav-bar/NavBar.js'
import { getNavBarPresets, resolveNavBarExtraHeight, resolveNavBarProps as resolveNavBarPresetProps } from '../nav-bar/preset.js'
import { getSafeAreaSnapshot } from '../utils/safe-area.js'
import { resolveLengthPx } from '../utils/css-length.js'
import { getPageNavigationStyle } from './navigation-style.js'

export type {
  KitPageSecondFloorGuideInterruptReason,
  KitPageSecondFloorGuideOptions,
} from './second-floor-guide-types.js'
import { currentPageKey, currentPageRoute } from '../utils/page-route.js'
import { hasPageShare, subscribePageShare } from '../share/registry.js'
import { usePageShareFor } from './use-page-share.js'
import { createPageLifecycle, type PageLifecycleCore } from './lifecycle-core.js'
import { hasPageReadyPassed, resolveCurrentPageIdentity, resolvePageLifecycleHost } from './page-lifecycle-host.js'
import {
  bindPageLifecycleIdentity,
  createPageLifecycleEntry,
  getPageLifecycleEntry,
  ownsPageLifecycleDriver,
  registerPageLifecycleKitPageDriver,
  releasePageLifecycleEntry,
  setPageLifecycleEntry,
  subscribePageLifecycleOwner,
  unregisterPageLifecycleDriver,
  type PageLifecycleHost,
} from './page-lifecycle-slot.js'

interface ScrollNode {
  scrollTo?: (option: { top: number; duration?: number; animated?: boolean }) => void
}

type ScrollReceiver = (top: number) => void

/** 下拉位移帧通道：dy 只广播给指示器与二楼预览局部子树，不触发 KitPage / 页面 children 重渲染。 */
interface MotionFrameChannel {
  get(): number
  emit(dy: number): void
  subscribe(listener: (dy: number) => void): () => void
}

function createMotionFrameChannel(): MotionFrameChannel {
  let value = 0
  const listeners = new Set<(dy: number) => void>()
  return {
    get: () => value,
    emit: (dy) => {
      const next = Number.isFinite(dy) ? Math.max(0, dy) : 0
      value = next
      for (const listener of [...listeners]) listener(next)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/** 把页面壳的导航配置补成 NavBar 完整入参；几何只读注入真值，不在页面壳里另算一套。 */
function buildKitPageNavBarProps(navBar: KitPageNavBarProps | false | undefined): NavBarProps | null {
  if (!navBar) return null
  const safeArea = getSafeAreaSnapshot()
  return resolveNavBarPresetProps(
    { statusBarHeight: safeArea.statusBar, menuButton: safeArea.menuButton, ...navBar },
    getNavBarPresets(),
  )
}

/** 渐显阈值折算：750 稿数字 / 'Npx' / 'Nrpx' / 'N%'（百分比按视口高）→ 设备逻辑 px；非法值告警回默认。 */
function resolveScrollFadeLength(
  value: number | string | undefined,
  fallbackPx: number,
  viewportHeight: number,
  label: string,
): number {
  if (value === undefined) return fallbackPx
  if (typeof value === 'string' && value.trim().endsWith('%')) {
    const percent = Number(value.trim().slice(0, -1))
    if (Number.isFinite(percent)) return Math.max(0, (viewportHeight * percent) / 100)
  }
  const px = resolveLengthPx(value)
  if (px !== null) return Math.max(0, px)
  console.warn(`[mp-taro-kit/kit-page] scrollFade.${label} 长度非法：${String(value)}，已回落默认值`)
  return fallbackPx
}

/** 页面级数值覆盖只接受有限正数，非法值开发期告警并回落全局默认。 */
function resolvePositiveNumber(value: number | undefined, fallback: number, label: string): number {
  if (value === undefined) return fallback
  if (!Number.isFinite(value) || value <= 0) {
    console.warn(`[mp-taro-kit/kit-page] ${label} 必须是有限正数，收到 ${String(value)}，已回落默认值 ${String(fallback)}`)
    return fallback
  }
  return value
}

/** 有限数值覆盖（允许负数 / 0，非法值开发期告警并回落默认）。 */
function resolveFiniteNumber(value: number | undefined, fallback: number, label: string): number {
  if (value === undefined) return fallback
  if (!Number.isFinite(value)) {
    console.warn(`[mp-taro-kit/kit-page] ${label} 必须是有限数值，收到 ${String(value)}，已回落默认值 ${String(fallback)}`)
    return fallback
  }
  return value
}

/** 从触摸事件里取首个接触点的 clientY，非法值回 null。 */
function touchClientY(event: unknown, field: 'touches' | 'changedTouches'): number | null {
  const touch = (event as Record<string, readonly { clientY?: unknown }[] | undefined> | undefined)?.[field]?.[0]
  return typeof touch?.clientY === 'number' && Number.isFinite(touch.clientY) ? touch.clientY : null
}

/** 阻止触摸事件继续冒泡，避免同一手势在 ScrollView 与面板父节点被处理两次。 */
function stopTouchPropagation(event: unknown): void {
  const stop = (event as { stopPropagation?: () => void } | undefined)?.stopPropagation
  if (typeof stop === 'function') stop.call(event)
}

/**
 * null = 不在 KitPage 内；消费方 scroll-view 的 onScroll 调它喂回顶显隐，不触发 setState 回灌。
 * Context 对象跨副本共享：主包的 KitPage 与分包里的消费组件各持一个 context 时，
 * useContext 只能读到默认 null，回顶能力会直接失效。
 */
const KitPageScrollContext = createSingleton('kit-page-scroll-context', () => createContext<ScrollReceiver | null>(null))

/** 在消费方 scroll-view 所在组件调用，绑到 onScroll={(e) => onScroll(e.detail.scrollTop)}。 */
export function useKitPageScroll(): ScrollReceiver {
  const receiver = useContext(KitPageScrollContext)
  if (receiver === null) {
    throw new Error('[mp-taro-kit/kit-page] useKitPageScroll 必须在 <KitPage> 内使用；请把页面用 <KitPage> 包一层')
  }
  return receiver
}

export interface KitAction {
  /** 稳定 key；hideActions 用同一个 id 屏蔽。 */
  id: string
  icon: string
  onClick: () => void
  className?: string
}

/** 页面壳装配的导航栏配置；几何由 createKitApp 注入的安全区真值补齐，调用方只管内容与行为。 */
export type KitPageNavBarProps = Omit<NavBarProps, 'statusBarHeight' | 'menuButton'>

/** 内置滚动壳的页面级覆盖；不传的项回落 runtime.kitPage。 */
export interface KitPageScrollOptions {
  /** 滚动模式：flow（默认，普通流视口）/ custom（scroll-view type="custom"，直接子节点交给布局原语）。挂载期不可变。 */
  mode?: 'flow' | 'custom'
  /** 触底触发阈值（px）。 */
  lowerThreshold?: number
  /** 滚动条显隐；Skyline 不显示滚动条，WebView 生效。 */
  showScrollbar?: boolean
  /** 底部安全区是否作为滚动内容尾距；custom 模式下不生效（改由布局原语 safeAreaBottom 承接）。 */
  safeAreaBottom?: boolean
  /** 到顶/到底弹性回弹；默认 `runtime.kitPage.bounces`（false，未配置刷新/二楼时不拉出底色）。 */
  bounces?: boolean
}

export type KitPagePullDownRefreshStyle = PullDownRefreshStyle
export type KitPagePullDownRefreshState = PullDownRefreshIndicatorState
export type KitPageSecondFloorMode = SecondFloorMode
export type KitPageSecondFloorStatus = SecondFloorStatus

export interface KitPageSecondFloorOpenContext {
  /** 主动关闭二楼并返回一楼（如业务跳独立页后收起二楼态）。 */
  close: () => void
}

export interface KitPageSecondFloorState {
  status: KitPageSecondFloorStatus
  /** 当前下拉位移（px）。 */
  dy: number
  /** 触发二楼的下拉阈值（px）。 */
  threshold: number
  /** 0..1 归一化下拉进度，供二楼内容做渐显/缩放。 */
  progress: number
  /** 主动关闭二楼并返回一楼（供自定义关闭按钮调用）。 */
  close: () => void
  /** 是否配置了展开二楼时收起顶部固定区（对应 `secondFloor.hideNavBar`）。 */
  hideNavBar: boolean
  /** `hideNavBar` 为真且二楼处于展开态（顶部固定区已全部收起）时为 true。 */
  navBarCollapsed: boolean
  /** 顶部固定区（navBar + header）实测总高度（px）；均未传时为 0。 */
  topAreaHeight: number
  /** 状态栏高度（px），取自 getSafeAreaSnapshot().statusBar。 */
  statusBarHeight: number
  /** 右上胶囊几何（px），取自 getSafeAreaSnapshot().menuButton；供业务避让胶囊。 */
  menuButton: { top: number; height: number; left?: number; width?: number }
}

/**
 * 下拉二楼配置：Skyline 与 WebView、full 与 panel 共用一套 `<MotionScroll>` 状态流与 UI 契约。
 * 可与 `pullDownRefresh` 同时开启（两段阈值衔接，不再互斥）。
 * 外观 / 时序字段由页面级 > `withSecondFloor` > `runtime.kitPage.secondFloor` 三层字段级合并。
 */
export interface KitPageSecondFloorOptions extends SecondFloorPolicy {
  /** 二楼内容（ReactNode 或渲染函数）；重度业务可放过渡封面并在 `onOpen` 里跳独立页。 */
  content?: ReactNode | ((state: KitPageSecondFloorState) => ReactNode)
  /** 二楼展开后回调。 */
  onOpen?: (ctx: KitPageSecondFloorOpenContext) => void
  /** 二楼关闭返回一楼后回调。 */
  onClose?: () => void
  /** 可选：二楼入口单次水滴预览引导（频控 + 露出高度 / 时长 / 底部指示）；不传完全关闭、零渲染零读写。 */
  guide?: KitPageSecondFloorGuideOptions
}

/** 下拉刷新配置：可只写要覆盖的单项（其余继承 `withPullDownRefresh` 全局默认），`onRefresh` 不传时自动调本页 `usePageLifecycle.onRefresh`。 */
export interface KitPagePullDownRefreshOptions extends PullDownRefreshPolicy {
  /** 可选：显式刷新回调（优先于生命周期 `onRefresh`）；返回 Promise，期间防重入，结束（含 reject）后自动复位。 */
  onRefresh?: () => void | Promise<void>
}

export type {
  LinearGradient,
  PullBackground,
  PullDownRefreshBackground,
  PullDownRefreshGradientStop,
  PullDownRefreshPolicy,
  PullDownRefreshRingOptions,
  PullDownRefreshSafeTop,
  PullDownRefreshTransitionOptions,
  PullDownRefreshWaveGradient,
  PullDownRefreshWaveOptions,
  PullDownRefreshWaveState,
  SecondFloorCloseButtonOptions,
  SecondFloorIndicatorState,
  SecondFloorPolicy,
  SecondFloorPreviewOptions,
  SecondFloorStateSnapshot,
  SecondFloorTransitionOptions,
  SecondFloorGuideCommonOptions,
  ThemedColor,
}

export interface KitPageProps {
  children?: ReactNode
  /** 追加到页面根容器的 class：外壳布局类（如满屏高度链）挂这里，不再另包一层根节点。 */
  className?: string
  /** 右侧列默认带 backToTop 回顶按钮；传 false 或放进 hideActions 即关。 */
  backToTop?: boolean
  /**
   * 导航栏回顶（双击导航栏非按钮区域触发回顶动画），默认 `true`：
   * 自定义导航栏走 `NavBar` 手势；原生导航栏走 `scroll-view` 的 `enable-back-to-top`
   * （iOS 点状态栏 / 安卓双击标题栏，仅 WebView 生效，Skyline 平台未支持）。
   * 只控制导航栏回顶，不影响右下角 `backToTop` 浮动按钮；`navBar.enableBackToTop` 优先于本项。
   */
  enableBackToTop?: boolean
  /**
   * 回顶目标滚动容器的 id。不传则自动取 children 里第一个 ScrollView 并注入回顶能力；
   * 传了就按这个 id 查节点（滚动区包在自定义组件里时用），消费方自行保证 id 匹配。
   */
  scrollViewId?: string
  /** 回顶阈值，默认 300。 */
  visibilityHeight?: number
  /** 回顶时长：0 = 瞬间，正数 = 动画（仅 iOS 生效，安卓平台限制）。 */
  duration?: number
  /** 业务追加的按钮，如设置入口；与默认回顶一起竖排在右侧列。 */
  actions?: readonly KitAction[]
  /** 屏蔽默认项或业务项：传 id，如 ['backToTop']。 */
  hideActions?: readonly string[]
  /** 列的位置档，默认右下。 */
  position?: FloatingActionPosition
  /**
   * 自定义导航栏配置；不传即不渲染（默认关闭），全屏页与原生导航页无需处理。
   * 状态栏高度与胶囊几何取自 createKitApp 注入的安全区真值，调用方只传标题、图标与返回行为。
   */
  navBar?: KitPageNavBarProps | false
  /**
   * 内置等待角标相对默认位置的额外底部上移量，750 设计稿口径（数值 120 = 120rpx，与自定义 tabBar 同单位），
   * 叠加在安全区 / 默认间距之上。不传（undefined）时用全局 runtime.loading.bottomOffset；显式传 0 覆盖全局为 0。
   * 只影响本页默认 loading 角标（runtime.loading.defaultUi 开启时），不动其它 loading 行为。
   */
  loadingBottomOffset?: number
  /**
   * 底部位置 Toast 相对默认位置的额外底部上移量，750 设计稿口径（数值 160 = 160rpx，与自定义 tabBar 同单位），
   * 叠加在安全区 / edgeInset 基线之上，只作用于 position="bottom" 的 Toast。
   * 不传（undefined）时用全局 runtime.toast.bottomOffset；显式传 0 覆盖全局为 0。top / center Toast 不受影响。
   */
  toastBottomOffset?: number
  /**
   * 内置滚动壳：默认取 `runtime.kitPage.scroll`（6.x 库默认 false，宿主配置可全页打开）。
   * `false` 走旧版页面自管布局；`true` 或对象覆盖均启用内置滚动，此时 children 里不能再放 ScrollView。
   */
  scroll?: boolean | KitPageScrollOptions
  /** 触底回调，转发给内置滚动区的 onScrollToLower；内部滚动区场景不用 Taro useReachBottom。 */
  onReachBottom?: () => void
  /** 滚动区上方的固定自绘头；跟内容一起滚的头放 children 即可。 */
  header?: ReactNode
  /** 滚动区外的恒定浮层容器，供 TabBarMenu / 页面内弹窗使用，避免浮层开合重建原生 scroll-view。 */
  overlay?: ReactNode
  /** 下拉刷新配置：`true` 直接开启（走全局 `withPullDownRefresh` 默认与生命周期 `onRefresh`）；对象只覆盖单项。可与 `secondFloor` 同时开启。 */
  pullDownRefresh?: boolean | KitPagePullDownRefreshOptions
  /** 下拉二楼配置（Skyline 与 WebView 统一支持：下拉过二楼阈值松手后一楼与二楼上下连动推拉）。 */
  secondFloor?: KitPageSecondFloorOptions
}

/**
 * 页面分享桥接：只在本页确实登记了页面级分享时挂载。
 * 条件挂载用子组件实现，hook 调用本身仍然无条件——这样未声明分享的页面不会注册回调，
 * 与插件「按页面自身声明注入了才可分享」是同一个判定来源。
 * 回调实现与公开的 `usePageShare` 是同一份（同一个 hook owner）。
 */
function PageShareBridge({
  shareKey,
  fallbackKey,
}: {
  shareKey: string
  fallbackKey: { current: string }
}): null {
  usePageShareFor(shareKey, fallbackKey)
  return null
}

function shouldBridgePageShare(shareKey: string): boolean {
  return shareKey !== '' && hasPageShare(shareKey)
}

/**
 * 页面没调 usePageLifecycle 时，由它驱动共享的页面生命周期核心；
 * 页面调了 hook 则 hook 是 owner，本驱动不挂载，避免同一页跑两套相位。
 */
function PageLifecycleDriver({
  host,
  token,
}: {
  host: PageLifecycleHost
  token: object
}): null {
  // 每次事件都按 host 现查核心：隐藏页认领身份 / 并入已有核心后 host 已切到真实身份，
  // 不能用渲染闭包里旧的核心引用，否则会驱动已停掉的临时核心。
  const readCore = (): PageLifecycleCore | null => getPageLifecycleEntry(host)?.core ?? null
  // 同一页可能有多个 KitPage：事件到来时无人认领则由当前实例接管，已认领则只有认领者生效；
  // 认领者卸载后释放 token，剩余实例在下一次页面事件自然接管。
  const owns = (): boolean => {
    const current = readCore()
    return current !== null && ownsPageLifecycleDriver(host, current, token, 'kit-page')
  }
  const adoptIdentity = (): PageLifecycleCore | null => {
    if (!host.deferredIdentity) return null
    const current = readCore()
    if (current === null) return null
    const binding = bindPageLifecycleIdentity(host, current, resolveCurrentPageIdentity())
    if (binding === null) return null
    registerPageLifecycleKitPageDriver(host, binding.core, token)
    return binding.core
  }
  // 隐藏页合并 show 被延后到微任务期间，同拍紧接的 hide 必须同样延后，
  // 否则 hide() 同步调用会先于延后的 show() 入队，相位顺序颠倒。
  const pendingMergedShowRef = useRef(false)
  // 晚挂载兜底：下一拍仍未收到 onLoad 时跳过 load；页面已过 onReady 才一并跳过 ready。
  useEffect(() => {
    const timer = setTimeout(() => {
      const current = readCore()
      if (current !== null) current.settleMissedPhases(hasPageReadyPassed(host))
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [host])
  useLoad((params) => {
    if (!owns()) return
    readCore()?.load(params)
  })
  useReady(() => {
    if (!owns()) return
    readCore()?.ready()
  })
  useDidShow(() => {
    if (host.deferredIdentity) {
      const adopted = adoptIdentity()
      if (adopted !== null) {
        // 同一次页面事件会同步派发给本页所有驱动：等全部临时驱动完成合并与驱动选举后，
        // 再由唯一认领者跑一次 show，避免同页多个顶层驱动重复执行页面行为。
        // 标记 pendingMergedShow：hide 分支据此决定是否需要延后一拍。
        pendingMergedShowRef.current = true
        void Promise.resolve().then(() => {
          pendingMergedShowRef.current = false
          if (!owns()) return
          const current = readCore()
          if (current === null) return
          current.settleMissedPhases(hasPageReadyPassed(host))
          current.show()
        })
        return
      }
    }
    if (!owns()) return
    const current = readCore()
    if (current === null) return
    current.settleMissedPhases(hasPageReadyPassed(host))
    current.show()
  })
  useDidHide(() => {
    if (!owns()) return
    const run = () => {
      const current = readCore()
      if (current === null) return
      current.settleMissedPhases(hasPageReadyPassed(host))
      current.hide()
    }
    // 隐藏页合并 show 仍在微任务队列中时，hide 必须等它执行完再入队，
    // 否则 hide() 同步先入队、show() 后入队，相位顺序颠倒。
    if (pendingMergedShowRef.current) {
      void Promise.resolve().then(run)
      return
    }
    run()
  })
  useUnload(() => {
    if (!owns()) return
    const current = readCore()
    if (current === null) return
    current.unload()
    releasePageLifecycleEntry(host, current)
  })
  return null
}

/** 引导 peek 手势判定阈值：额外下拉超 8px 交还跟手控制，超 40px 才认定为用户要展开二楼。 */
const GUIDE_PULL_SLOP_PX = 8
const GUIDE_PULL_COMMIT_PX = 40
const GUIDE_PEEK_SWIPE_PX = 30
/** 二楼开合与顶栏收起共用同一对称时长与缓动，保证一楼 / 二楼 / 顶部区同拍倒带。 */
const DEFAULT_REFRESH_RETRACT_MS = 380
const DEFAULT_SETTLE_ANIMATION_MS = 240

/** 首帧在 onViewport 测量完成前先取设备窗高兜底，避免小屏/大屏初始阈值偏离。 */
function readInitialViewportHeight(): number {
  const api = Taro as {
    getWindowInfo?: () => { windowHeight?: unknown }
    getSystemInfoSync?: () => { windowHeight?: unknown }
  }
  try {
    const winHeight = api.getWindowInfo?.()?.windowHeight
    if (typeof winHeight === 'number' && Number.isFinite(winHeight) && winHeight > 0) return winHeight
  } catch {
    // ignore
  }
  try {
    const sysHeight = api.getSystemInfoSync?.()?.windowHeight
    if (typeof sysHeight === 'number' && Number.isFinite(sysHeight) && sysHeight > 0) return sysHeight
  } catch {
    // ignore
  }
  return 750
}

type TwoLevelPhase = 'idle' | 'open' | 'closing'

/** 二楼卡片：预览态（半透明微缩）与展开/收起态共用同一节点，full / panel 只差容器高度。 */
function SecondFloorPanel({
  mode,
  height,
  node,
  onClose,
  closeButton,
  scrollEnabled = true,
  closeThreshold = 80,
  closing = false,
  phaseClass = '',
  panelStyle,
  panelRadius,
  panelBackgroundStyle,
}: {
  mode: SecondFloorMode
  height?: string
  node: ReactNode
  onClose: () => void
  closeButton: {
    enabled: boolean
    render?: (close: () => void) => ReactNode
    iconSize: number
    bottom?: string
    text: string
  }
  scrollEnabled?: boolean
  closeThreshold?: number
  closing?: boolean
  phaseClass?: string
  panelStyle?: CSSProperties
  panelRadius?: string
  panelBackgroundStyle?: CSSProperties
}): ReactNode {
  const gestureRef = useRef<{ startY: number | null; startTop: number; scrolled: boolean }>({
    startY: null,
    startTop: 0,
    scrolled: false,
  })
  const innerScrollTopRef = useRef(0)

  const handleTouchStart = (event: unknown): void => {
    gestureRef.current = { startY: touchClientY(event, 'touches'), startTop: innerScrollTopRef.current, scrolled: false }
  }
  const handleInnerScroll = (event: unknown): void => {
    const top = (event as { detail?: { scrollTop?: unknown } } | undefined)?.detail?.scrollTop
    if (typeof top !== 'number' || !Number.isFinite(top)) return
    innerScrollTopRef.current = top
    if (Math.abs(top - gestureRef.current.startTop) > 2) gestureRef.current.scrolled = true
  }
  const handleTouchEnd = (event: unknown): void => {
    const { startY, scrolled } = gestureRef.current
    gestureRef.current.startY = null
    if (startY === null || scrolled) return
    const endY = touchClientY(event, 'changedTouches')
    if (endY === null) return
    if (startY - endY >= closeThreshold) onClose()
  }
  // Skyline 下 ScrollView 内的触摸不冒泡到外层，内滚区自己接一份并阻断冒泡，避免 WebView 双触发。
  const handleScrollTouchStart = (event: unknown): void => {
    stopTouchPropagation(event)
    handleTouchStart(event)
  }
  const handleScrollTouchEnd = (event: unknown): void => {
    stopTouchPropagation(event)
    handleTouchEnd(event)
  }

  const classes = [
    'mptk-kit-second-floor',
    `mptk-kit-second-floor--${mode}`,
    phaseClass,
  ].filter(Boolean).join(' ')
  const style: CSSProperties = {
    ...(height === undefined ? {} : { height }),
    ...(mode === 'panel' && panelRadius !== undefined
      ? { borderBottomLeftRadius: panelRadius, borderBottomRightRadius: panelRadius }
      : {}),
    ...panelBackgroundStyle,
    ...panelStyle,
  }

  return (
    <View
      className={classes}
      style={style}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <ScrollView
        className="mptk-kit-second-floor__body mptk-kit-second-floor__scroll mptk-kit-second-floor__scroll--hide-bar"
        type="custom"
        scrollY={scrollEnabled}
        enhanced
        bounces={false}
        showScrollbar={false}
        onScroll={handleInnerScroll}
        onTouchStart={handleScrollTouchStart}
        onTouchEnd={handleScrollTouchEnd}
        onTouchCancel={handleScrollTouchEnd}
      >
        {node}
      </ScrollView>
      {closeButton.enabled ? (
        <View
          className={[
            'mptk-kit-second-floor__handle',
            mode === 'panel' ? 'mptk-kit-second-floor__handle--panel' : '',
            closing ? 'mptk-kit-second-floor__handle--closing' : '',
          ].filter(Boolean).join(' ')}
          style={closeButton.bottom === undefined ? undefined : { bottom: closeButton.bottom }}
          onClick={closeButton.render !== undefined || closing ? undefined : onClose}
        >
          {closeButton.render !== undefined ? closeButton.render(onClose) : (
            <>
              <View className="mptk-kit-second-floor__close-btn">
                <CloseGlyph size={closeButton.iconSize} />
              </View>
              {closeButton.text ? <Text className="mptk-kit-second-floor__close-text">{closeButton.text}</Text> : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  )
}

/**
 * 下拉指示器局部子树：订阅 dy 帧通道只重渲染这里，不重渲染 KitPage 与页面 children。
 * 挂在 <MotionScroll leading> 槽内，随位移层从视口顶边 1:1 滑入/滑出。
 */
function PullRefreshSlot({
  channel,
  hasRefresh,
  triggered,
  postRefreshRetract,
  threshold,
  maxDistance,
  insetTop,
  restHeight,
  indicator,
  dark,
  hasNavBar,
  background,
  offsetY,
  wave,
  ring,
  pulling,
  loading,
  content,
  twoLevelActive,
  twoLevelThreshold,
  arrowFading,
  arrowHidden,
  openFlatten,
  guidePeekActive = false,
  guideIndicator,
  waveColor,
  twoLevelIndicator,
  switchRange,
  waveFlattenMs,
  onStateChange,
}: {
  channel: MotionFrameChannel
  hasRefresh: boolean
  triggered: boolean
  postRefreshRetract: boolean
  threshold: number
  maxDistance: number
  /** 顶部安全起点（px）：局部下拉位移 localDy = max(0, rawDy - insetTop)。 */
  insetTop: number
  /** 停驻槽高（px）：来自 resolvePullLeadingGeometry().refreshRestHeight，触发阈值与停驻高度解耦时不等于 threshold。 */
  restHeight: number
  indicator?: KitPagePullDownRefreshOptions['indicator']
  dark: boolean
  hasNavBar: boolean
  background?: PullBackground
  offsetY: number
  wave?: PullDownRefreshWaveOptions
  ring?: PullDownRefreshRingOptions
  pulling?: ReactNode
  loading?: ReactNode
  content?: (state: PullDownRefreshWaveState) => ReactNode
  twoLevelActive: boolean
  twoLevelThreshold: number
  arrowFading?: boolean
  arrowHidden?: boolean
  openFlatten?: boolean
  guidePeekActive?: boolean
  guideIndicator?: ReactNode | false
  waveColor?: ThemedColor
  twoLevelIndicator?: ElasticWaveIndicatorProps['twoLevelIndicator']
  switchRange?: number
  waveFlattenMs?: number
  onStateChange?: (state: PullDownRefreshWaveState) => void
}): ReactNode {
  const [rawDy, setRawDy] = useState(() => channel.get())
  useEffect(() => channel.subscribe((next) => {
    setRawDy((prev) => (prev === next ? prev : next))
  }), [channel])

  const localDy = Math.max(0, rawDy - insetTop)
  const dy = clampPullDistance(localDy, maxDistance)
  const status: PullDownRefreshStatus = triggered ? 'refreshing' : dy === 0 ? 'idle' : resolvePullStatus(dy, threshold)
  const state: KitPagePullDownRefreshState = {
    status,
    dy: triggered ? Math.max(dy, threshold) : dy,
    threshold,
    insetTop,
    rawDy,
  }
  const lastStatusRef = useRef(status)
  const onStateChangeRef = useRef(onStateChange)
  onStateChangeRef.current = onStateChange
  useEffect(() => {
    if (lastStatusRef.current === status) return
    lastStatusRef.current = status
    const progress = threshold > 0 ? Math.min(state.dy / threshold, 1) : 0
    try {
      onStateChangeRef.current?.({ status, dy: state.dy, threshold, progress })
    } catch (error) {
      console.warn('[mp-taro-kit/kit-page] pullDownRefresh.onStateChange 抛错：', error)
    }
  }, [status, state.dy, threshold])
  const custom = typeof indicator === 'function' ? indicator(state) : indicator
  const ElasticWaveIndicator = getKitPageCapabilities().ElasticWaveIndicator
  const active = triggered || postRefreshRetract || rawDy > 0 || guidePeekActive
  const slotClasses = [
    'mptk-kit-pull-refresh',
    active ? 'mptk-kit-pull-refresh--active' : '',
    twoLevelActive ? 'mptk-kit-pull-refresh--two-level' : '',
  ].filter(Boolean).join(' ')

  return (
    <View className={slotClasses} style={{ height: `${String(restHeight)}px` }}>
      {custom ?? (ElasticWaveIndicator ? (
        <ElasticWaveIndicator
          state={state}
          dark={dark}
          hasNavBar={hasNavBar}
          background={background}
          offsetY={offsetY}
          wave={wave}
          ring={ring}
          restHeight={restHeight}
          pulling={pulling}
          loading={loading}
          content={content}
          hasRefresh={hasRefresh}
          twoLevelActive={twoLevelActive}
          twoLevelThreshold={twoLevelThreshold}
          arrowFading={arrowFading}
          arrowHidden={arrowHidden}
          openFlatten={openFlatten}
          postRefreshRetract={postRefreshRetract}
          guidePeekActive={guidePeekActive}
          guideIndicator={guideIndicator}
          waveColor={waveColor}
          twoLevelIndicator={twoLevelIndicator}
          switchRange={switchRange}
          waveFlattenMs={waveFlattenMs}
        />
      ) : null)}
    </View>
  )
}

/**
 * 二楼浮层局部子树：同样订阅 dy 帧通道，独立承担预览渐显/微缩与展开/收起过渡，
 * 不随一楼滚动内容移动，也不触发整页重渲染。
 */
function SecondFloorLayer({
  channel,
  phase,
  settling,
  settlingTargetHeight,
  suppressed,
  mode,
  resolvedHeight,
  threshold,
  revealHeight,
  previewStart,
  hintEnd,
  closeThreshold,
  scrollEnabled,
  closeButton,
  panelCornersVisible,
  panelRadius,
  panelCornerColor,
  panelBackgroundCss,
  previewCurve,
  guideOpacity,
  transitionDurationMs,
  transitionEasing,
  onStateChange,
  hideNavBar,
  navBarCollapsed,
  topAreaHeight,
  statusBarHeight,
  menuButton,
  content,
  onClose,
  guidePeekActive = false,
  guidePeekHeight = 0,
}: {
  channel: MotionFrameChannel
  phase: TwoLevelPhase
  settling: boolean
  settlingTargetHeight: number
  suppressed: boolean
  mode: SecondFloorMode
  resolvedHeight?: string
  threshold: number
  revealHeight: number
  previewStart: number
  hintEnd: number
  closeThreshold: number
  scrollEnabled: boolean
  closeButton: {
    enabled: boolean
    render?: (close: () => void) => ReactNode
    iconSize: number
    bottom?: string
    text: string
  }
  panelCornersVisible: boolean
  panelRadius: string
  panelCornerColor: string
  panelBackgroundCss: string
  previewCurve: { minOpacity: number; hintOpacity: number; maxOpacity: number; minScale: number; maxScale: number }
  guideOpacity: number
  transitionDurationMs: number
  transitionEasing: string
  onStateChange?: (state: SecondFloorStateSnapshot) => void
  hideNavBar: boolean
  navBarCollapsed: boolean
  topAreaHeight: number
  statusBarHeight: number
  menuButton: { top: number; height: number; left?: number; width?: number }
  content?: KitPageSecondFloorOptions['content']
  onClose: () => void
  guidePeekActive?: boolean
  guidePeekHeight?: number
}): ReactNode {
  const [rawDy, setRawDy] = useState(() => channel.get())
  useEffect(() => channel.subscribe((next) => {
    setRawDy((prev) => (prev === next ? prev : next))
  }), [channel])

  // 松手进二楼时，把 content(state) 的 progress/dy 从松手瞬间平滑推进到 100%，与承载台/轨道 320ms 滑开同拍。
  const progressCeiling = Math.max(revealHeight, threshold)
  const [openProgressDy, setOpenProgressDy] = useState<number | null>(null)
  useEffect(() => {
    if (phase !== 'open') {
      setOpenProgressDy(null)
      return
    }
    const startDy = Math.max(channel.get(), 0)
    const targetDy = progressCeiling
    if (startDy >= targetDy) {
      setOpenProgressDy(targetDy)
      return
    }
    setOpenProgressDy(startDy)
    const startAt = Date.now()
    const timer = setInterval(() => {
      const elapsed = Date.now() - startAt
      const t = Math.min(elapsed / transitionDurationMs, 1)
      const eased = 1 - (1 - t) ** 3
      const next = startDy + (targetDy - startDy) * eased
      setOpenProgressDy(t >= 1 ? targetDy : next)
      if (t >= 1) clearInterval(timer)
    }, 24)
    return () => { clearInterval(timer) }
  }, [phase, progressCeiling, channel, transitionDurationMs])

  // 满宽同色底板从 dy=0 到展开全程恒定；刷新转圈与回缩期间只屏蔽二楼内容，绝不漏出预览残影。
  // 引导 peek / retract 全程锁定 100% 宽度/缩放、60% 不透明度（不因微抖 rawDy>0 骤降到预览 0.08 闪烁消失）；
  // 只有用户明确继续下拉（releaseForPull 把 guidePeekActive 置 false）后才切回跟手预览插值。
  const guideVisual = phase === 'idle' && guidePeekActive && !settling
  const effectiveRawDy = rawDy > 0 ? rawDy : guidePeekActive ? Math.max(guidePeekHeight, 0) : 0
  const hidePanel = phase === 'idle' && suppressed
  const preview = guideVisual
    ? { progress: 1, opacity: guideOpacity, scale: 1 }
    : resolveSecondFloorPreview(effectiveRawDy, previewStart, progressCeiling, hintEnd, previewCurve)
  const inPreview = effectiveRawDy > previewStart || guideVisual
  const visible = (phase !== 'idle' || inPreview || settling || guidePeekActive) && !hidePanel

  let phaseClass = 'mptk-kit-second-floor--preview'
  let panelStyle: CSSProperties
  if (phase === 'open') {
    phaseClass = 'mptk-kit-second-floor--open'
    panelStyle = {
      opacity: 1,
      transform: 'scale(1)',
      pointerEvents: 'auto',
      transitionDuration: `${String(transitionDurationMs)}ms`,
      transitionTimingFunction: transitionEasing,
    }
  } else if (phase === 'closing') {
    phaseClass = 'mptk-kit-second-floor--closing'
    panelStyle = {
      opacity: 0,
      transform: `scale(${String(Number(previewCurve.minScale.toFixed(4)))})`,
      pointerEvents: 'none',
      transitionDuration: `${String(transitionDurationMs)}ms`,
      transitionTimingFunction: transitionEasing,
    }
  } else if (settling) {
    phaseClass = 'mptk-kit-second-floor--settling'
    panelStyle = {
      opacity: 0,
      transform: `scale(${String(Number(previewCurve.minScale.toFixed(4)))})`,
      pointerEvents: 'none',
      transitionDuration: `${String(transitionDurationMs)}ms`,
      transitionTimingFunction: transitionEasing,
    }
  } else if (guideVisual) {
    phaseClass = 'mptk-kit-second-floor--preview'
    panelStyle = { opacity: guideOpacity, transform: 'scale(1)', pointerEvents: 'none' }
  } else {
    panelStyle = {
      opacity: Number(preview.opacity.toFixed(4)),
      transform: `scale(${String(Number(preview.scale.toFixed(4)))})`,
      pointerEvents: 'none',
    }
  }

  const closing = phase === 'closing'
  const effectiveOpenDy = openProgressDy ?? progressCeiling
  const openSettled = phase === 'open' && effectiveOpenDy >= progressCeiling
  const state: KitPageSecondFloorState = {
    status: closing
      ? 'closing'
      : phase === 'open'
        ? 'open'
        : resolveSecondFloorStatus({ dy: effectiveRawDy, threshold, nativeStatus: null, triggered: false }),
    dy: closing ? 0 : phase === 'open' ? (openSettled ? threshold : Math.round(effectiveOpenDy)) : effectiveRawDy,
    threshold,
    progress: closing
      ? 0
      : phase === 'open'
        ? (openSettled ? 1 : resolvePullProgress(effectiveOpenDy, progressCeiling))
        : resolvePullProgress(effectiveRawDy, progressCeiling),
    close: onClose,
    hideNavBar,
    navBarCollapsed,
    topAreaHeight,
    statusBarHeight,
    menuButton,
  }
  const lastReportedStatusRef = useRef(state.status)
  const onStateChangeRef = useRef(onStateChange)
  onStateChangeRef.current = onStateChange
  useEffect(() => {
    if (lastReportedStatusRef.current === state.status) return
    lastReportedStatusRef.current = state.status
    try {
      onStateChangeRef.current?.({
        status: state.status,
        dy: state.dy,
        threshold: state.threshold,
        progress: state.progress,
      })
    } catch (error) {
      console.warn('[mp-taro-kit/kit-page] secondFloor.onStateChange 抛错：', error)
    }
  }, [state.status, state.dy, state.threshold, state.progress])
  const node = typeof content === 'function' ? content(state) : content
  const height = resolvedHeight ?? (mode === 'full' ? '100%' : undefined)
  const panelBackgroundStyle = phase === 'open' || phase === 'closing'
    ? resolveBackgroundStyle(panelBackgroundCss)
    : undefined
  const panel = (
    <SecondFloorPanel
      mode={mode}
      height={height}
      node={node}
      onClose={onClose}
      closeButton={closeButton}
      scrollEnabled={scrollEnabled}
      closeThreshold={closeThreshold}
      closing={closing}
      phaseClass={phaseClass}
      panelStyle={panelStyle}
      panelRadius={panelRadius}
      panelBackgroundStyle={panelBackgroundStyle}
    />
  )
  // 单一承载台始终包住 panel：idle → open → closing 零卸载重挂，松手时 height / scale / opacity 连续过渡。
  const previewStageHeight = Math.max(Math.round(effectiveRawDy), 0)
  const stageClass = [
    'mptk-kit-second-floor__preview-stage',
    phase === 'open' ? 'mptk-kit-second-floor__preview-stage--open' : '',
    phase === 'closing' ? 'mptk-kit-second-floor__preview-stage--closing' : '',
    phase === 'idle' && settling ? 'mptk-kit-second-floor__preview-stage--settling' : '',
  ].filter(Boolean).join(' ')
  // collapse 模式展开时从顶部区下沿过渡到 y = 0，关闭时原样倒带回下沿；fixed 始终贴顶部区下沿。
  const previewStageTop = hideNavBar && phase === 'open' ? 0 : topAreaHeight
  const stageHeightStyle: CSSProperties = phase === 'open' || phase === 'closing'
    ? { height: height ?? `${String(progressCeiling)}px` }
    : settling
      ? { height: `${String(Math.max(Math.round(settlingTargetHeight), 0))}px` }
      : { height: `${String(previewStageHeight)}px` }
  const stageStyle: CSSProperties = {
    ...(previewStageTop > 0 ? { top: `${String(previewStageTop)}px` } : {}),
    ...stageHeightStyle,
    ...(phase === 'open' || phase === 'closing' || (phase === 'idle' && settling)
      ? {
          transitionDuration: `${String(transitionDurationMs)}ms`,
          transitionTimingFunction: transitionEasing,
        }
      : {}),
  }
  return (
    <View className="mptk-kit-second-floor-backdrop">
      {!visible ? null : (
        <View className={stageClass} style={stageStyle}>
          {mode === 'panel' && phase === 'open' && panelCornersVisible ? (
            <View
              className="mptk-kit-second-floor__panel-corners"
              style={{
                top: `calc(${height ?? '520rpx'} - ${panelRadius})`,
                height: panelRadius,
                backgroundColor: panelCornerColor,
              }}
            />
          ) : null}
          {panel}
        </View>
      )}
    </View>
  )
}

/** 页面壳：每页包一层即得到页面根容器（主题根标记 + 内容区底色）与右侧浮动列（默认回顶 + 业务 actions）。
 * 不继承、不编译注入、不碰滚动容器的受控状态——滚动位置只读喂给 hook。
 */
export function KitPage({
  children,
  className,
  backToTop = true,
  enableBackToTop = true,
  scrollViewId,
  visibilityHeight = 300,
  duration = 450,
  actions = [],
  hideActions = [],
  position = 'bottom-right',
  navBar,
  // 不给默认值：undefined 是「未传」，要保留给 LoadingFollowCount 回落全局；显式 0 仍须覆盖全局。
  loadingBottomOffset,
  toastBottomOffset, // 同理不设默认值：undefined 让 ToastHost 回落全局 runtime.toast.bottomOffset，显式 0 覆盖全局
  scroll,
  onReachBottom,
  header,
  overlay,
  pullDownRefresh,
  secondFloor,
}: KitPageProps) {
  const kitPageDefaults = getKitConfig().runtime.kitPage
  const scrollOption = scroll ?? kitPageDefaults.scroll
  const builtInScroll = scrollOption !== false
  if (builtInScroll && hasDirectScrollView(children, ScrollView)) {
    throw new Error('[mp-taro-kit/kit-page] 内置滚动已开启，children 里不要再放 ScrollView；自管滚动请传 scroll={false}')
  }
  const scrollOverrides = typeof scrollOption === 'object' ? scrollOption : null
  const scrollMode = scrollOverrides?.mode === 'custom' ? 'custom' : 'flow'
  const customScroll = scrollMode === 'custom'
  const lowerThreshold = resolvePositiveNumber(
    scrollOverrides?.lowerThreshold,
    kitPageDefaults.lowerThreshold,
    'scroll.lowerThreshold',
  )
  const showScrollbar = scrollOverrides?.showScrollbar ?? kitPageDefaults.showScrollbar
  const safeAreaBottom = customScroll ? false : (scrollOverrides?.safeAreaBottom ?? kitPageDefaults.safeAreaBottom)
  const customSafeAreaBottomWarn = customScroll && scrollOverrides?.safeAreaBottom === true
  const scrollBounces = scrollOverrides?.bounces ?? kitPageDefaults.bounces

  const globalPullPolicy = getPullDownRefreshPolicy()
  const globalSecondFloorPolicy = getSecondFloorPolicy()
  const pullEnabled = pullDownRefresh !== undefined && pullDownRefresh !== false
  const pagePullOptions = typeof pullDownRefresh === 'object' ? pullDownRefresh : undefined
  const invalidScrollOptionWarn = !builtInScroll && (pullEnabled || secondFloor !== undefined || onReachBottom !== undefined)
  useEffect(() => {
    if (!invalidScrollOptionWarn) return
    console.warn(
      '[mp-taro-kit/kit-page] scroll={false} 时 pullDownRefresh / secondFloor / onReachBottom 不会生效；'
      + '请配置 runtime.kitPage.scroll: true 或传 scroll={true}',
    )
  }, [invalidScrollOptionWarn])
  const mergedPull = mergePullDownRefreshPolicy(pagePullOptions, globalPullPolicy, kitPageDefaults.pullDownRefresh)
  const mergedSecondFloor = mergeSecondFloorPolicy(secondFloor, globalSecondFloorPolicy, kitPageDefaults.secondFloor)
  const lifecycleRefreshRef = useRef<(() => Promise<void>) | null>(null)
  const refreshState = usePullDownRefresh(() => {
    if (typeof pagePullOptions?.onRefresh === 'function') return pagePullOptions.onRefresh()
    return lifecycleRefreshRef.current?.()
  })
  const channelRef = useRef<MotionFrameChannel | null>(null)
  if (channelRef.current === null) channelRef.current = createMotionFrameChannel()
  const channel = channelRef.current
  const hasRefresh = builtInScroll && pullEnabled
  const hasSecondFloor = builtInScroll && secondFloor !== undefined
  const secondFloorMode: SecondFloorMode = mergedSecondFloor.mode ?? 'full'
  const hasRefresher = hasRefresh || hasSecondFloor
  const refreshThreshold = resolvePositiveNumber(
    mergedPull.threshold,
    kitPageDefaults.pullDownRefresh.threshold,
    'pullDownRefresh.threshold',
  )
  const configuredMaxDistance = resolvePositiveNumber(
    mergedPull.maxDistance,
    kitPageDefaults.pullDownRefresh.maxDistance,
    'pullDownRefresh.maxDistance',
  )
  const refreshMaxDistance = Math.max(configuredMaxDistance, refreshThreshold)
  const refreshHaptic = mergedPull.haptic ?? true
  const dampingPage = (hasRefresh ? pagePullOptions?.damping : undefined)
    ?? (hasSecondFloor ? secondFloor?.damping : undefined)
  const dampingGlobal = (hasRefresh ? globalPullPolicy?.damping : undefined)
    ?? (hasSecondFloor ? globalSecondFloorPolicy?.damping : undefined)
  const dampingRuntime = (hasRefresh ? kitPageDefaults.pullDownRefresh.damping : undefined)
    ?? (hasSecondFloor ? kitPageDefaults.secondFloor.damping : undefined)
  const refreshDamping = resolvePositiveNumber(
    dampingPage ?? dampingGlobal ?? dampingRuntime,
    1,
    'damping',
  )
  const pullTransition = {
    settleMs: resolvePositiveNumber(
      mergedPull.transition?.settleMs,
      DEFAULT_SETTLE_ANIMATION_MS,
      'pullDownRefresh.transition.settleMs',
    ),
    retractMs: resolvePositiveNumber(
      mergedPull.transition?.retractMs,
      DEFAULT_REFRESH_RETRACT_MS,
      'pullDownRefresh.transition.retractMs',
    ),
  }
  const waveOffsetY = resolveFiniteNumber(mergedPull.offsetY, 0, 'pullDownRefresh.offsetY')
  const waveRing = mergedPull.ring
  const wavePulling = mergedPull.pulling
  const waveLoading = mergedPull.loading
  const waveContent = mergedPull.content
  const waveBackground = mergedPull.background
  const secondFloorCloseThreshold = resolvePositiveNumber(
    mergedSecondFloor.closeThreshold,
    kitPageDefaults.secondFloor.closeThreshold,
    'secondFloor.closeThreshold',
  )
  const secondFloorScrollEnabled = mergedSecondFloor.scrollEnabled ?? kitPageDefaults.secondFloor.scrollEnabled
  const secondFloorHaptic = mergedSecondFloor.haptic ?? false
  const guideOption = hasSecondFloor && secondFloor?.guide !== undefined
    ? mergeSecondFloorGuideOptions(
        secondFloor.guide,
        globalSecondFloorPolicy?.guide,
        kitPageDefaults.secondFloor.guide ?? undefined,
      )
    : undefined
  const customIndicator = mergedPull.indicator

  const lastMoveDyRef = useRef(0)
  const refreshHapticFiredRef = useRef(false)
  const secondFloorHapticFiredRef = useRef(false)
  const vibrateLight = (): void => {
    try {
      void Promise.resolve(Taro.vibrateShort?.({ type: 'light' })).catch(() => {
        // 低版本或不支持震动的环境静默忽略
      })
    } catch {
      // ignore
    }
  }
  // 统一二楼状态机（Skyline 与 WebView、full 与 panel 共用一套）：
  // idle（含跟手预览）→ open（MotionScroll activeSnap 停驻让位高度）→ closing（activeSnap 归零）→ idle。
  const [twoLevelPhase, setTwoLevelPhase] = useState<TwoLevelPhase>('idle')
  const twoLevelPhaseRef = useRef<TwoLevelPhase>('idle')
  const twoLevelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const waveFlattenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const motionResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [openWaveFlattening, setOpenWaveFlattening] = useState(false)
  const [panelCornersVisible, setPanelCornersVisible] = useState(false)
  const [settling, setSettling] = useState(false)
  const settlingRef = useRef(false)
  // 刷新+二楼且松手时二楼已露出预览：先用 240ms 把预览与轨道平滑倒放回 refreshThreshold，再开始转圈刷新。
  const [preRefreshSettling, setPreRefreshSettling] = useState(false)
  const preRefreshSettlingRef = useRef(false)
  const preRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 刷新结束回缩窗口（380ms）保持平底与转圈随轨道上滑；窗口自然结束或新一轮下拉时解除。
  const [refreshRetracting, setRefreshRetracting] = useState(false)
  const refreshRetractingRef = useRef(false)
  const refreshRetractTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [scrollTopToken, setScrollTopToken] = useState<number | null>(null)
  const secondFloorRef = useRef(secondFloor)
  secondFloorRef.current = secondFloor
  useEffect(() => () => {
    if (twoLevelTimerRef.current !== null) clearTimeout(twoLevelTimerRef.current)
    if (waveFlattenTimerRef.current !== null) clearTimeout(waveFlattenTimerRef.current)
    if (motionResetTimerRef.current !== null) clearTimeout(motionResetTimerRef.current)
    if (preRefreshTimerRef.current !== null) clearTimeout(preRefreshTimerRef.current)
    if (refreshRetractTimerRef.current !== null) clearTimeout(refreshRetractTimerRef.current)
  }, [])

  const nodeRef = useRef<{ id: string; node: ScrollNode } | null>(null)
  const internalIdRef = useRef<string>()
  const shieldSwipeStartRef = useRef<number | null>(null)
  const guidePeekTouchStartRef = useRef<number | null>(null)
  const guidePeekSwipeHandledRef = useRef(false)
  const guideGestureRef = useRef<{ startDy: number; released: boolean; fromPhase: 'peek' | 'retract' } | null>(null)
  const prevGuidePeekActiveRef = useRef(false)
  if (internalIdRef.current === undefined) {
    internalIdRef.current = `mptk-kit-scroll-${String(nextGlobalSeq('scroll-view'))}`
  }
  const { visible, onScroll } = useBackToTop({ visibilityHeight })
  const dark = useThemeDark()
  const pageRouteRef = useRef('')
  if (pageRouteRef.current === '') {
    const resolvedRoute = currentPageRoute()
    if (resolvedRoute !== '') pageRouteRef.current = resolvedRoute
  }
  const pageRoute = pageRouteRef.current
  const safeArea = getSafeAreaSnapshot()
  const navBarProps = buildKitPageNavBarProps(navBar)
  const hasTopArea = navBarProps !== null || (header !== null && header !== undefined)
  const effectiveHideNavBar = builtInScroll && hasTopArea && mergedSecondFloor.hideNavBar === true
  const motionHeaderOffsetMode = effectiveHideNavBar ? 'collapse' : 'none'
  // 首帧量测前仅导航栏时可用安全区真值兜底，避免内容顶距闪烁；有 header 时量测后修正。
  const [measuredTopAreaHeight, setMeasuredTopAreaHeight] = useState<number | null>(null)
  // Skyline 不支持 scroll-view 子节点的百分比高度，量整舞台实高给内容与全屏二楼确定 px 高度。
  const [contentMinHeight, setContentMinHeight] = useState<number | null>(null)
  const viewportHeight = contentMinHeight ?? readInitialViewportHeight()
  useEffect(() => {
    if (customSafeAreaBottomWarn) {
      console.warn('[mp-taro-kit/kit-page] scroll.mode="custom" 下 safeAreaBottom 不生效：安全区由布局原语承接（如 GridView / ListView 的 safeAreaBottom）')
    }
  }, [customSafeAreaBottomWarn])
  if (
    !builtInScroll
    && navBarProps !== null
    && (navBarProps.immersed === true || (navBarProps.scrollFade !== undefined && navBarProps.scrollFade !== false))
  ) {
    console.warn('[mp-taro-kit/kit-page] scroll={false} 时 navBar 的 immersed / scrollFade 不会生效；请开启内置滚动壳')
  }
  const resolvedScrollFade = navBarProps?.scrollFade
  const scrollFadeEnabled = builtInScroll && navBarProps !== null
    && resolvedScrollFade !== undefined && resolvedScrollFade !== false
  const fadeDefaultStart = resolveLengthPx(80) ?? 40
  const fadeDefaultEnd = resolveLengthPx(280) ?? 140
  const fadeOptions = scrollFadeEnabled && typeof resolvedScrollFade === 'object' ? resolvedScrollFade : {}
  const fadeStartRaw = resolveScrollFadeLength(fadeOptions.start, fadeDefaultStart, viewportHeight, 'start')
  const fadeStart = Math.max(0, fadeStartRaw)
  let fadeEnd = resolveScrollFadeLength(fadeOptions.end, fadeDefaultEnd, viewportHeight, 'end')
  if (fadeEnd < fadeStart + 1) {
    console.warn(`[mp-taro-kit/kit-page] scrollFade.end (${String(fadeEnd)}) 必须大于 start (${String(fadeStart)})，已纠正为 start + 1`)
    fadeEnd = fadeStart + 1
  }
  const fadeMode = fadeOptions.mode === 'crossfade' ? 'crossfade' : 'overlay'
  const fadeDefaultBg = 'var(--mptk-surface-1)'
  const fadeBgColor = resolveThemedColor(fadeOptions.background, dark, fadeDefaultBg) ?? fadeDefaultBg
  const fadeBorderColor = scrollFadeEnabled && fadeOptions.borderBottom === true ? 'var(--mptk-border)' : ''
  const headerOverlay = navBarProps !== null
    && (navBarProps.immersed === true || (scrollFadeEnabled && navBarProps.immersed !== false))
  // headerOverlay 管内容从 y=0 排布的布局；首屏顶部实际是否有遮挡还要看导航栏有没有可见内容：
  // scrollFade 首屏只有透明 base 层 / 无可见内容时，下拉 loading 按无栏 custom 页走 safeTop，只避让状态栏。
  const topAreaVisibleAtTop = (header !== null && header !== undefined)
    || (headerOverlay && navBarProps !== null
      && isNavBarVisibleAtTop(navBarProps, { scrollFade: scrollFadeEnabled }))
  const pullHeaderOverlay = headerOverlay && topAreaVisibleAtTop
  // 导航栏内容区向下加高（与 NavBar 同一归一化口径）：scrollFade 首帧兜底用 safeArea.top（含基准胶囊行）
  // 再补 extraHeight；非 scrollFade 走实测（实测已含加高），仅首帧兜底补上。
  const navBarExtraHeight = resolveNavBarExtraHeight(navBarProps?.extraHeight)
  const topAreaHeight = scrollFadeEnabled
    ? safeArea.top + navBarExtraHeight + (header != null ? (measuredTopAreaHeight ?? 0) : 0)
    : (measuredTopAreaHeight ?? (navBarProps !== null && header == null ? safeArea.top + navBarExtraHeight : 0))
  // 透明覆盖层（headerOverlay）首屏无可见顶栏时，不按 topAreaHeight 让位，交给 safeTop 分支按状态栏口径算。
  const pullTopAreaHeight = headerOverlay && !topAreaVisibleAtTop ? 0 : topAreaHeight
  const headerCollapsed = effectiveHideNavBar && hasSecondFloor && twoLevelPhase === 'open'
  const waveHasNavBar = navBarProps !== null
  // 顶部安全起点：自定义导航栏下让出状态栏/导航栏，原生导航栏为 0；业务零配置，插件元数据自动判定。
  const navigationStyleMeta = getPageNavigationStyle(pageRoute)
  const isCustomNavigation = navigationStyleMeta !== undefined ? navigationStyleMeta === 'custom' : navBarProps !== null
  // 原生导航栏页没有可挂 JS 手势的导航栏，改由原生 scroll-view 的 enable-back-to-top 承接双击回顶。
  // 无 navBar 的 custom 页既没有可挂双击的导航栏也不挂原生属性（页面无 JS 双击目标）。
  const nativeBackToTop = enableBackToTop && !isCustomNavigation
  // 二楼原始阈值先行：几何函数要拿它做「二楼阈值 >= max(触发点, 停驻点) + 48」保底。
  const panelHeightForThreshold = secondFloorMode === 'panel'
    ? resolveSecondFloorHeightPx('panel', mergedSecondFloor.height, viewportHeight)
    : null
  const defaultSecondFloorThreshold = resolveDefaultSecondFloorThreshold(
    refreshThreshold,
    viewportHeight,
    { mode: secondFloorMode, panelHeightPx: panelHeightForThreshold },
  )
  // 页面级 → withSecondFloor → 宿主显式 runtime.kitPage.secondFloor.threshold → 动态默认（视口 27%）。
  const secondFloorThreshold = resolvePositiveNumber(
    mergedSecondFloor.threshold,
    defaultSecondFloorThreshold,
    'secondFloor.threshold',
  )
  // 顶部避让与停驻几何唯一真源：无栏 custom 页用 safeTop 只调顶部起点（默认 'auto' 只避状态栏），
  // 停驻槽高与触发/停驻相对位置和有导航栏时一致，不因避让规则改高度。
  const pullGeometry = resolvePullLeadingGeometry({
    headerOverlay: pullHeaderOverlay,
    isCustomNavigation,
    topAreaHeight: pullTopAreaHeight,
    statusBarHeight: safeArea.statusBar,
    refreshThreshold,
    safeTop: mergedPull.safeTop,
    ringSize: mergedPull.ring?.size,
    hasCustomIndicator: mergedPull.indicator !== undefined
      || mergedPull.content !== undefined
      || mergedPull.pulling !== undefined
      || mergedPull.loading !== undefined,
    hasRefresh,
    hasSecondFloor,
    secondFloorThreshold,
  })
  const effectiveSecondFloorThreshold = pullGeometry.effectiveSecondFloorThreshold ?? secondFloorThreshold
  const secondFloorIndicatorThreshold = pullGeometry.secondFloorIndicatorThreshold
    ?? Math.max(effectiveSecondFloorThreshold - pullGeometry.leadingInset, 0)
  const maxDistanceFloor = Math.max(refreshThreshold, pullGeometry.triggerThreshold)
  const maxDistanceClampedWarn = hasRefresh && configuredMaxDistance < maxDistanceFloor
  useEffect(() => {
    if (!maxDistanceClampedWarn) return
    console.warn(
      `[mp-taro-kit/kit-page] pullDownRefresh.maxDistance (${String(configuredMaxDistance)}) 小于 threshold `
      + `(${String(refreshThreshold)}) 或实际触发阈值 (${String(maxDistanceFloor)})，已按 ${String(maxDistanceFloor)} 纠正`,
    )
  }, [maxDistanceClampedWarn, configuredMaxDistance, refreshThreshold, maxDistanceFloor])
  const gradientHeight = resolvePositiveNumber(
    mergedPull.backgroundHeight,
    Math.max(pullGeometry.triggerSnap, pullGeometry.refreshSnap),
    'pullDownRefresh.backgroundHeight',
  )
  // 两层正交：background 只管露出区底板（二楼模式保留 backdropBackground 兼容覆盖）；waveColor 只管波浪唇边与 panel 二楼下两角。
  const effectiveBackdropBackground = hasSecondFloor
    ? (mergedSecondFloor.backdropBackground ?? mergedPull.backdropBackground)
    : null
  const secondFloorWaveColor = hasSecondFloor ? mergedSecondFloor.waveColor : undefined
  const effectiveWaveColor = secondFloorWaveColor ?? mergedPull.waveColor
  const pullBackdrop = resolvePullBackdrop({
    background: waveBackground ?? effectiveBackdropBackground,
    waveColor: effectiveWaveColor ?? null,
    hasNavBar: waveHasNavBar,
    dark,
    gradientHeight,
  })
  const secondFloorPreview = resolveSecondFloorPreviewConfig(
    mergedSecondFloor.preview,
    viewportHeight,
    effectiveSecondFloorThreshold,
  )
  const secondFloorPreviewStart = Math.max(secondFloorPreview.previewStart, pullGeometry.leadingInset)
  const secondFloorPreviewHintEnd = secondFloorPreview.hintEnd
  const secondFloorTransition = resolveSecondFloorTransition(mergedSecondFloor.transition)
  const secondFloorPanelRadius = resolveSecondFloorPanelRadius(mergedSecondFloor.panelRadius)
  const secondFloorPanelCornersEnabled = !isZeroSecondFloorRadius(secondFloorPanelRadius)
  const secondFloorPanelCornerColor = resolveSecondFloorPanelCornerColor(
    mergedSecondFloor.panelCornerBackground,
    dark,
    effectiveWaveColor,
  )
  const secondFloorBackgroundCss = resolveSecondFloorBackgroundCss(mergedSecondFloor.background, dark)
  const secondFloorCloseButton = resolveSecondFloorCloseButton({
    showCloseButton: mergedSecondFloor.showCloseButton,
    closeText: mergedSecondFloor.closeText,
    closeButton: mergedSecondFloor.closeButton,
    runtime: kitPageDefaults.secondFloor.closeButton,
  })
  const secondFloorIndicatorColors = resolveSecondFloorIndicatorColors({
    indicatorColor: mergedSecondFloor.indicatorColor,
    indicatorActiveColor: mergedSecondFloor.indicatorActiveColor,
    ringColor: waveRing?.color,
    dark,
  })
  const secondFloorIndicatorOffsetY = resolveFiniteNumber(
    mergedSecondFloor.indicatorOffsetY,
    SECOND_FLOOR_DEFAULT_INDICATOR_OFFSET_Y,
    'secondFloor.indicatorOffsetY',
  )
  const secondFloorIndicatorFadeRange = resolvePositiveNumber(
    mergedSecondFloor.indicatorFadeRange,
    SECOND_FLOOR_DEFAULT_INDICATOR_FADE_RANGE,
    'secondFloor.indicatorFadeRange',
  )
  const secondFloorSwitchRange = Math.max(
    0,
    resolveFiniteNumber(mergedSecondFloor.switchRange, 0, 'secondFloor.switchRange'),
  )
  const effectiveMaxDistance = resolveEffectiveMaxDistance(
    Math.max(refreshMaxDistance, pullGeometry.triggerThreshold),
    hasSecondFloor,
    effectiveSecondFloorThreshold,
    viewportHeight,
  )
  const panelReach = secondFloorMode === 'panel' && panelHeightForThreshold
    ? Math.min(panelHeightForThreshold, viewportHeight)
    : viewportHeight
  const defaultRefreshOverscroll = pullGeometry.triggerSnap + Math.max(Math.round(viewportHeight * 0.45), 320)
  const explicitMaxOverscroll = mergedPull.maxOverscroll === undefined
    ? undefined
    : resolvePositiveNumber(mergedPull.maxOverscroll, defaultRefreshOverscroll, 'pullDownRefresh.maxOverscroll')
  const refreshOverscrollTopMax = Math.max(explicitMaxOverscroll ?? defaultRefreshOverscroll, pullGeometry.triggerSnap)
  // 二楼开启时允许一直拉到目标展开高度（full = 整屏滚动视口；panel = 面板高度或蓄力上限），不再卡在 59% 屏高。
  const overscrollTopMax = hasSecondFloor
    ? Math.max(effectiveMaxDistance, panelReach, explicitMaxOverscroll ?? 0)
    : (hasRefresh ? refreshOverscrollTopMax : 0)
  // 软上限：阈值内 1:1 跟手，超过后双曲线橡胶阻尼（纯刷新为手势触发点，二楼为二楼阈值）。
  const softMax = hasSecondFloor
    ? effectiveSecondFloorThreshold
    : (hasRefresh ? pullGeometry.triggerSnap : null)
  const motionThresholds: number[] = []
  if (hasRefresh) motionThresholds.push(pullGeometry.triggerSnap)
  if (hasSecondFloor) motionThresholds.push(effectiveSecondFloorThreshold)
  const measureLayout = useCallback((): void => {
    if (!builtInScroll) return
    Taro.createSelectorQuery()
      .select(`#${internalIdRef.current}-top-area`)
      .boundingClientRect()
      .select(`#${internalIdRef.current}`)
      .boundingClientRect()
      .exec((res) => {
        const topArea = (res?.[0] as { height?: unknown } | null | undefined)?.height
        const scrollRect = res?.[1] as { height?: unknown } | null | undefined
        const height = scrollRect?.height
        const nextTopArea = typeof topArea === 'number' && Number.isFinite(topArea) ? Math.max(0, topArea) : 0
        setMeasuredTopAreaHeight((prev) => (prev === nextTopArea ? prev : nextTopArea))
        if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
          setContentMinHeight((prev) => (prev === height ? prev : height))
        }
      })
  }, [builtInScroll])
  // resize 监听只跟 builtInScroll 走，不让内联 header 的每次渲染反复 off/on。
  useEffect(() => {
    if (!builtInScroll || typeof Taro.onWindowResize !== 'function') return undefined
    Taro.onWindowResize(measureLayout)
    return () => {
      if (typeof Taro.offWindowResize === 'function') Taro.offWindowResize(measureLayout)
    }
  }, [measureLayout, builtInScroll])
  // 同一 header 节点内部高度动态变化无 ResizeObserver 监听：由 window resize / useDidShow / 顶部区显隐变化重算。
  useEffect(() => {
    measureLayout()
  }, [measureLayout, navBarProps === null, header != null])

  const capabilities = getKitPageCapabilities()
  const LoadingFollowCount = capabilities.LoadingFollowCount
  const useSecondFloorGuide = capabilities.useSecondFloorGuide ?? noopUseSecondFloorGuide
  const defaultLoadingUiEnabled = getKitConfig().runtime.loading.defaultUi
  const missingPullIndicator = hasRefresh && customIndicator === undefined && !capabilities.ElasticWaveIndicator
  const missingSecondFloorGuide = hasSecondFloor && guideOption !== undefined && !capabilities.useSecondFloorGuide
  const missingLoadingUi = defaultLoadingUiEnabled && !LoadingFollowCount
  useEffect(() => {
    if (missingPullIndicator) {
      warnMissingCapabilityOnce(
        'ElasticWaveIndicator',
        'pullDownRefresh 已开启但 ElasticWaveIndicator 未注册；请显式 import \'mp-taro-kit/kit-page/with-features\'',
      )
    }
    if (missingSecondFloorGuide) {
      warnMissingCapabilityOnce(
        'useSecondFloorGuide',
        'secondFloor.guide 已开启但 useSecondFloorGuide 未注册；请显式 import \'mp-taro-kit/kit-page/with-features\'',
      )
    }
    if (missingLoadingUi) {
      warnMissingCapabilityOnce(
        'LoadingFollowCount',
        'runtime.loading.defaultUi 已开启但 LoadingFollowCount 未注册；请显式 import \'mp-taro-kit/kit-page/with-features\'',
      )
    }
  }, [missingPullIndicator, missingSecondFloorGuide, missingLoadingUi])
  const guide = useSecondFloorGuide({
    guide: guideOption,
    enabled: hasSecondFloor,
    viewportHeight,
    retractMs: secondFloorTransition.durationMs,
    canStart: () => (
      twoLevelPhaseRef.current === 'idle'
      && !refreshState.isInFlight()
      && !refreshState.state.triggered
      && !preRefreshSettlingRef.current
      && !refreshRetractingRef.current
      && lastMoveDyRef.current <= 0
    ),
  })

  // 官方 DarkMode 按系统主题画首帧；每次页面显示按当前主题重刷窗口色，
  // 覆盖用户自设主题与系统相反时滑入露出的相反色。
  useDidShow(() => {
    syncWindowBackground(getThemeSnapshot().dark)
    measureLayout()
  })

  // 没显式给 id 就自动认领 children 里的第一个 ScrollView：注入 id / enhanced / onScroll / enableBackToTop。
  // 认领不到就保持原样、回顶静默无效——不报错、不隐藏按钮；显式传 scrollViewId 时不注入，由调用方自行配。
  const auto = !builtInScroll && scrollViewId === undefined
    ? injectFirstScrollView(children, ScrollView, {
        id: internalIdRef.current,
        onScroll,
        enableBackToTop: nativeBackToTop,
        showScrollbar,
      })
    : null
  const renderedChildren = builtInScroll ? children : (auto?.children ?? children)
  const targetId = builtInScroll ? internalIdRef.current : (scrollViewId ?? auto?.id ?? null)

  const resolveNode = useCallback((emit: (node: ScrollNode) => void): void => {
    if (targetId === null) return
    const cached = nodeRef.current
    if (cached !== null && cached.id === targetId) {
      emit(cached.node)
      return
    }
    Taro.createSelectorQuery()
      .select(`#${targetId}`)
      .node()
      .exec((res) => {
        const node = res?.[0]?.node as ScrollNode | null | undefined
        if (node !== null && node !== undefined) {
          nodeRef.current = { id: targetId, node }
          emit(node)
        }
      })
  }, [targetId])

  const handleBack = (): void => {
    if (builtInScroll) {
      setScrollTopToken((prev) => (prev ?? 0) + 1)
      return
    }
    resolveNode((node) => scrollViewToTop(node, duration))
  }

  // 导航栏双击回顶与浮动按钮共用同一个回顶动作；页面显式传 onBackToTop 时由页面接管。
  // scrollFade 会同时挂 base / scrolled 两层 NavBar，双击计时 ref 由页面共享，跨层两击也能识别。
  const navBarTapAtRef = useRef<number | null>(null)
  const runtimeNavBarProps: NavBarProps | null = navBarProps === null
    ? null
    : {
        ...navBarProps,
        enableBackToTop: navBarProps.enableBackToTop ?? enableBackToTop,
        onBackToTop: navBarProps.onBackToTop ?? handleBack,
        backToTopTapRef: navBarTapAtRef,
      }

  // backToTop 是保留 id：业务 action 用它会在切页/屏蔽时和默认项混在一起，当场拒绝。
  for (const action of actions) {
    if (action.id === 'backToTop') {
      throw new Error('[mp-taro-kit/kit-page] KitPage 的 actions 里 id="backToTop" 是保留字；默认回顶请用 backToTop 开关')
    }
  }

  const hidden = new Set<string>(hideActions)
  const items: ReactNode[] = []

  if (backToTop && !hidden.has('backToTop')) {
    items.push(<BackToTop key="backToTop" visible={visible} onClick={handleBack} />)
  }
  for (const action of actions) {
    if (hidden.has(action.id)) continue
    items.push(
      <FloatingAction key={action.id} icon={action.icon} className={action.className} onClick={action.onClick} />,
    )
  }

  const hosts = kitHosts()
  /*
   * 身份只在页面首次渲染时取一次并固定：全局 store 重渲染保留页时，执行上下文会指向活跃页。
   * 首帧 page 实例拿不到（H5 / 非页面子树）时保持 null，不重读执行上下文（重读可能漂到活跃页，
   * 后续句柄回收会清错页）；分享等场景按 currentPageKey 兜底，空身份不清理 loading 共用桶。
   */
  const parentPageKey = usePageKey()
  const lifecycleHostRef = useRef<PageLifecycleHost | null>(null)
  if (lifecycleHostRef.current === null) lifecycleHostRef.current = resolvePageLifecycleHost(parentPageKey)
  const lifecycleHost = lifecycleHostRef.current
  const [adoptedPageKey, setAdoptedPageKey] = useState<string | null>(null)
  // 隐藏页认领真实身份后，Context / 命令宿主 / loading / 分享都切到真实 key；
  // 临时 key 仍保留为同一张页面作用域的别名，子组件重绑后读到的还是同一作用域。
  // 身份以 host 为准：隐藏页晚挂时 Taro 当前实例指向活跃页，不能再用 pageKeyOf(当前实例)。
  const pageKey = lifecycleHost.key !== '' ? lifecycleHost.key : null
  const contextPageKey = adoptedPageKey ?? pageKey
  const shareKey = contextPageKey ?? currentPageKey()
  let lifecycleEntry = getPageLifecycleEntry(lifecycleHost)
  if (lifecycleEntry === undefined) {
    const core = createPageLifecycle(
      {},
      lifecycleHost.instance === null ? lifecycleHost.key : undefined,
      lifecycleHost.deferredIdentity,
    )
    lifecycleEntry = createPageLifecycleEntry(core, 'kit-page')
    setPageLifecycleEntry(lifecycleHost, lifecycleEntry)
  }
  const ownsLifecycle = lifecycleEntry.owner === 'kit-page'
  if (ownsLifecycle) lifecycleEntry.core.publish()
  lifecycleRefreshRef.current = () => lifecycleEntry.core.refresh()
  const lifecycleTokenRef = useRef<object | null>(null)
  if (lifecycleTokenRef.current === null) lifecycleTokenRef.current = {}
  const lifecycleToken = lifecycleTokenRef.current
  const [, setLifecycleOwnerVersion] = useState(0)
  useEffect(() => {
    const entry = getPageLifecycleEntry(lifecycleHost)
    if (entry === undefined || entry.core !== lifecycleEntry.core) return
    return subscribePageLifecycleOwner(lifecycleHost, lifecycleEntry.core, () => {
      // 身份认领 / 并入已有核心后，host 或当前核心可能已切到真实 key：按当前核心更新 Context。
      const current = getPageLifecycleEntry(lifecycleHost)
      const key = current?.core.pageKey ?? lifecycleEntry.core.pageKey
      if (key !== '' && key !== pageKey) setAdoptedPageKey(key)
      setLifecycleOwnerVersion((value) => value + 1)
    })
  }, [lifecycleHost, lifecycleEntry, pageKey])
  // 每个 KitPage 都登记自身驱动 token（即使当前由 hook 驱动）：hook 卸载后 KitPage 仍存活，
  // 不会因 drivers 为空被提前收口，并能在 owner 切回 kit-page 后重新挂载驱动接管。
  useEffect(() => {
    registerPageLifecycleKitPageDriver(lifecycleHost, lifecycleEntry.core, lifecycleToken)
    return () => {
      unregisterPageLifecycleDriver(lifecycleHost, lifecycleEntry.core, lifecycleToken, 'kit-page')
    }
  }, [lifecycleHost, lifecycleEntry, lifecycleToken])
  const pageScopeRef = useRef('')
  useEffect(() => { pageScopeRef.current = contextPageKey ?? '' }, [contextPageKey])
  // 分享桥接按登记状态挂载：页面自己的 useShare 在 effect 里登记，登记后才挂（见 PageShareBridge）。
  const [bridgeShare, setBridgeShare] = useState(() => shouldBridgePageShare(shareKey))
  useEffect(() => {
    const sync = (): void => setBridgeShare(shouldBridgePageShare(shareKey))
    sync()
    return subscribePageShare(sync)
  }, [shareKey])

  const clearPreRefreshSettling = (): void => {
    if (preRefreshTimerRef.current !== null) {
      clearTimeout(preRefreshTimerRef.current)
      preRefreshTimerRef.current = null
    }
    if (preRefreshSettlingRef.current) {
      preRefreshSettlingRef.current = false
      setPreRefreshSettling(false)
    }
  }
  const clearMotionResetTimer = (): void => {
    if (waveFlattenTimerRef.current !== null) {
      clearTimeout(waveFlattenTimerRef.current)
      waveFlattenTimerRef.current = null
    }
    if (motionResetTimerRef.current !== null) {
      clearTimeout(motionResetTimerRef.current)
      motionResetTimerRef.current = null
    }
    clearPreRefreshSettling()
    setOpenWaveFlattening(false)
    setPanelCornersVisible(false)
  }
  const resetPullFrame = (): void => {
    lastMoveDyRef.current = 0
    refreshHapticFiredRef.current = false
    secondFloorHapticFiredRef.current = false
    channel.emit(0)
  }
  const clearRefreshRetracting = (): void => {
    if (refreshRetractTimerRef.current !== null) {
      clearTimeout(refreshRetractTimerRef.current)
      refreshRetractTimerRef.current = null
    }
    if (refreshRetractingRef.current) {
      refreshRetractingRef.current = false
      setRefreshRetracting(false)
    }
  }
  const beginRefreshRetracting = (): void => {
    if (refreshRetractTimerRef.current !== null) clearTimeout(refreshRetractTimerRef.current)
    refreshRetractingRef.current = true
    setRefreshRetracting(true)
    refreshRetractTimerRef.current = setTimeout(() => {
      refreshRetractTimerRef.current = null
      refreshRetractingRef.current = false
      setRefreshRetracting(false)
    }, pullTransition.retractMs)
  }
  const beginSettling = (): void => {
    settlingRef.current = true
    setSettling(true)
    clearMotionResetTimer()
    motionResetTimerRef.current = setTimeout(() => {
      motionResetTimerRef.current = null
      settlingRef.current = false
      setSettling(false)
      resetPullFrame()
    }, pullTransition.settleMs)
  }
  const closeSecondFloor = (): void => {
    if (twoLevelPhaseRef.current !== 'open') return
    twoLevelPhaseRef.current = 'closing'
    setTwoLevelPhase('closing')
    clearMotionResetTimer()
    clearRefreshRetracting()
    resetPullFrame()
    if (twoLevelTimerRef.current !== null) clearTimeout(twoLevelTimerRef.current)
    twoLevelTimerRef.current = setTimeout(() => {
      twoLevelTimerRef.current = null
      if (twoLevelPhaseRef.current !== 'closing') return
      twoLevelPhaseRef.current = 'idle'
      setTwoLevelPhase('idle')
      resetPullFrame()
    }, secondFloorTransition.durationMs)
    try {
      secondFloorRef.current?.onClose?.()
    } catch (error) {
      console.warn('[mp-taro-kit/kit-page] secondFloor.onClose 抛错：', error)
    }
  }
  const handleCloseSecondFloor = (): void => closeSecondFloor()
  const handleShieldTouchStart = (event: unknown): void => {
    shieldSwipeStartRef.current = touchClientY(event, 'touches')
  }
  const handleShieldTouchEnd = (event: unknown): void => {
    const startY = shieldSwipeStartRef.current
    shieldSwipeStartRef.current = null
    if (startY === null) return
    const endY = touchClientY(event, 'changedTouches')
    if (endY !== null && startY - endY >= secondFloorCloseThreshold) handleCloseSecondFloor()
  }
  const openSecondFloor = (): void => {
    if (twoLevelPhaseRef.current !== 'idle') return
    clearRefreshRetracting()
    if (twoLevelTimerRef.current !== null) {
      clearTimeout(twoLevelTimerRef.current)
      twoLevelTimerRef.current = null
    }
    twoLevelPhaseRef.current = 'open'
    setTwoLevelPhase('open')
    guide.notifyOpen()
    // 先保持波浪原弧形随一楼轨道滑到目标位置，到达后再触发压平收没动画，动画结束后复位隐藏。
    clearMotionResetTimer()
    waveFlattenTimerRef.current = setTimeout(() => {
      waveFlattenTimerRef.current = null
      if (twoLevelPhaseRef.current !== 'open') return
      setOpenWaveFlattening(true)
      setPanelCornersVisible(true)
    }, secondFloorTransition.durationMs)
    motionResetTimerRef.current = setTimeout(() => {
      motionResetTimerRef.current = null
      setOpenWaveFlattening(false)
      resetPullFrame()
    }, secondFloorTransition.durationMs + secondFloorTransition.waveFlattenMs + 20)
    try {
      secondFloorRef.current?.onOpen?.({ close: handleCloseSecondFloor })
    } catch (error) {
      console.warn('[mp-taro-kit/kit-page] secondFloor.onOpen 抛错：', error)
    }
  }
  const triggerRefresh = (): void => {
    if (refreshState.isInFlight()) return
    clearRefreshRetracting()
    const report = (error: unknown): void => {
      console.warn('[mp-taro-kit/kit-page] 下拉刷新回调抛错：', error)
    }
    const finish = (): void => {
      beginRefreshRetracting()
      resetPullFrame()
    }
    try {
      void Promise.resolve(refreshState.refresh()).catch(report).finally(finish)
    } catch (error) {
      report(error)
      finish()
    }
  }
  const handleMotionMove = (detail: MotionScrollMoveDetail): void => {
    const value = typeof detail.value === 'number' && Number.isFinite(detail.value) && detail.value > 0
      ? detail.value
      : 0
    if (guide.phase === 'peek' || guide.phase === 'retract') {
      if (guideGestureRef.current === null) {
        const startDy = guide.phase === 'peek' ? guide.peekHeight : value
        guideGestureRef.current = { startDy, released: false, fromPhase: guide.phase }
      }
      const gesture = guideGestureRef.current
      if (!gesture.released && value >= gesture.startDy + GUIDE_PULL_SLOP_PX) {
        gesture.released = true
        guide.releaseForPull()
      }
    } else if (value > 0) {
      guide.notifyMove(value)
    }
    lastMoveDyRef.current = value
    if (settlingRef.current) {
      clearMotionResetTimer()
      settlingRef.current = false
      setSettling(false)
    }
    if (refreshRetractingRef.current && !refreshState.isInFlight()) clearRefreshRetracting()
    channel.emit(value)
  }
  const handleMotionThreshold = (detail: MotionScrollThresholdDetail): void => {
    if (hasRefresh && detail.threshold === pullGeometry.triggerSnap) {
      if (detail.direction === 'down') {
        refreshHapticFiredRef.current = false
        return
      }
      if (!refreshHaptic || refreshHapticFiredRef.current) return
      refreshHapticFiredRef.current = true
      vibrateLight()
      return
    }
    if (!hasSecondFloor || detail.threshold !== effectiveSecondFloorThreshold) return
    if (detail.direction === 'down') {
      secondFloorHapticFiredRef.current = false
      return
    }
    if (!secondFloorHaptic || secondFloorHapticFiredRef.current) return
    secondFloorHapticFiredRef.current = true
    vibrateLight()
  }
  const handleMotionSettle = (detail: MotionScrollSettleDetail): void => {
    const settleDy = detail.cancelled ? 0 : lastMoveDyRef.current
    if (detail.cancelled) {
      refreshHapticFiredRef.current = false
      secondFloorHapticFiredRef.current = false
    }
    const guideGesture = guideGestureRef.current
    guideGestureRef.current = null
    if (guideGesture !== null) {
      const pullDelta = settleDy - guideGesture.startDy
      if (!detail.cancelled && hasSecondFloor && pullDelta >= GUIDE_PULL_COMMIT_PX && settleDy >= effectiveSecondFloorThreshold) {
        openSecondFloor()
        return
      }
      guide.notifySettle()
      if (guideGesture.released) {
        beginSettling()
      } else if (guideGesture.fromPhase === 'peek') {
        guide.dismiss('touch')
      }
      return
    }
    if (!detail.cancelled && hasSecondFloor && settleDy >= effectiveSecondFloorThreshold) {
      openSecondFloor()
      return
    }
    guide.notifySettle()
    if (!detail.cancelled && hasRefresh && settleDy >= pullGeometry.triggerSnap) {
      if (hasSecondFloor && settleDy > secondFloorPreviewStart && !refreshState.isInFlight()) {
        clearMotionResetTimer()
        preRefreshSettlingRef.current = true
        setPreRefreshSettling(true)
        preRefreshTimerRef.current = setTimeout(() => {
          preRefreshTimerRef.current = null
          preRefreshSettlingRef.current = false
          setPreRefreshSettling(false)
          triggerRefresh()
        }, pullTransition.settleMs)
        return
      }
      triggerRefresh()
      return
    }
    beginSettling()
  }

  const secondFloorHeight = resolveSecondFloorHeight(secondFloorMode, mergedSecondFloor.height, contentMinHeight)
  const secondFloorHeightPx = resolveSecondFloorHeightPx(secondFloorMode, mergedSecondFloor.height, contentMinHeight)
  // 二楼展开后占的可见区高度：fixed 从顶部区下沿起（扣掉顶部区），collapse 顶边收到 y=0 占满整屏。
  // 关闭按钮与内层滚动都以此为容器高度，否则 fixed 下整块面板会多出 topAreaHeight 溢出屏幕底部。
  const secondFloorOpenTop = effectiveHideNavBar ? 0 : topAreaHeight
  const fullOpenHeightPx = Math.max(0, viewportHeight - secondFloorOpenTop)
  const secondFloorBoxHeight = secondFloorMode === 'full'
    ? `${String(fullOpenHeightPx)}px`
    : secondFloorHeight
  // 进度 100% 对齐真实展开高度：下拉阶段二楼从顶部区下沿拉出，行程扣除顶部区高度。
  const secondFloorRevealHeight = secondFloorMode === 'panel' && secondFloorHeightPx > 0
    ? Math.min(secondFloorHeightPx, viewportHeight)
    : Math.max(0, viewportHeight - topAreaHeight)
  // 展开让位高度：一楼从顶部区下沿滑出屏幕底沿；collapse 额外把顶部区整条收起。
  const fullOpenSnap = Math.max(0, viewportHeight - topAreaHeight)
  const panelOpenSnap = effectiveHideNavBar
    ? Math.max(0, secondFloorHeightPx - topAreaHeight)
    : secondFloorHeightPx
  const openSnap = secondFloorMode === 'panel' ? panelOpenSnap : fullOpenSnap
  const contentMinHeightPx = headerOverlay ? viewportHeight : Math.max(0, viewportHeight - topAreaHeight)
  const refreshTriggered = hasRefresh && refreshState.state.triggered
  const guidePeekHeight = guide.peekHeight
  const guidePeekActive = guide.peekActive
  useEffect(() => {
    const wasActive = prevGuidePeekActiveRef.current
    prevGuidePeekActiveRef.current = guidePeekActive
    if (wasActive && !guidePeekActive && twoLevelPhaseRef.current === 'idle' && guideGestureRef.current === null) {
      resetPullFrame()
    }
  }, [guidePeekActive])
  const handleGuideContentTap = (): void => {
    if (guide.phase === 'peek') guide.dismiss('touch')
  }
  const handleGuidePeekTouchStart = (event: unknown): void => {
    guidePeekSwipeHandledRef.current = false
    guidePeekTouchStartRef.current = touchClientY(event, 'touches')
  }
  const handleGuidePeekTouchEnd = (event: unknown): void => {
    const startY = guidePeekTouchStartRef.current
    guidePeekTouchStartRef.current = null
    if (guide.phase !== 'peek' || startY === null) return
    const endY = touchClientY(event, 'changedTouches')
    if (endY === null) return
    if (startY - endY >= GUIDE_PEEK_SWIPE_PX) {
      guidePeekSwipeHandledRef.current = true
      guide.dismiss('touch')
      return
    }
    if (endY - startY >= GUIDE_PEEK_SWIPE_PX) {
      guidePeekSwipeHandledRef.current = true
      openSecondFloor()
    }
  }
  const handleGuidePeekClick = (): void => {
    if (guidePeekSwipeHandledRef.current) {
      guidePeekSwipeHandledRef.current = false
      return
    }
    if (guide.phase === 'peek') openSecondFloor()
  }
  const activeSnap = twoLevelPhase === 'open'
    ? openSnap
    : twoLevelPhase === 'closing'
      ? 0
      : (refreshTriggered || preRefreshSettling)
        ? pullGeometry.refreshSnap
        : (hasRefresh && refreshRetracting ? 0 : guide.snap)
  const snapDurationMs = twoLevelPhase !== 'idle' || guide.snap !== null
    ? secondFloorTransition.durationMs
    : (hasRefresh && refreshRetracting ? pullTransition.retractMs : pullTransition.settleMs)
  const motionDisabled = twoLevelPhase !== 'idle' || refreshTriggered || preRefreshSettling || (hasRefresh && refreshRetracting)
  const bounces = twoLevelPhase !== 'idle' ? false : scrollBounces
  // navBar 与 header 统一包成顶部固定区，作为 MotionScroll header 槽与一楼/二楼同拍联动。
  // 开启滚动渐显时导航栏拆成 base / scrolled 两个具名槽，header 仍独立挂在 NavBar 下方。
  const headerNode = header !== null && header !== undefined ? header : null
  const topAreaNode = hasTopArea ? (
    <View id={`${internalIdRef.current}-top-area`} className="mptk-kit-page__top-area">
      {scrollFadeEnabled || runtimeNavBarProps === null ? null : <NavBar {...runtimeNavBarProps} />}
      {headerNode}
    </View>
  ) : undefined
  const fadeHeaderBase = scrollFadeEnabled && runtimeNavBarProps !== null
    ? <NavBar {...runtimeNavBarProps} variant="base" managedBg />
    : undefined
  const fadeHeaderScrolled = scrollFadeEnabled && runtimeNavBarProps !== null
    ? <NavBar {...runtimeNavBarProps} variant="scrolled" managedBg />
    : undefined
  const motionHeader = scrollFadeEnabled ? (headerNode === null ? undefined : topAreaNode) : topAreaNode
  // 局部 panel 遮罩：盖在面板下方一楼之上并拦截点击，点它即关闭二楼返回一楼。
  // 直接挂在 stage 内且层级高于 MotionScroll 内部槽，避免 slot 层 pointer-events / 叠层差异吞点击；高度按视口给确定 px。
  const shieldTop = effectiveHideNavBar ? secondFloorHeightPx : topAreaHeight + secondFloorHeightPx
  const shieldStyle: CSSProperties = secondFloorHeightPx > 0
    ? { top: `${String(shieldTop)}px`, height: `${String(Math.max(0, viewportHeight - shieldTop))}px` }
    : { top: secondFloorBoxHeight }

  return (
    <View
      className={['mptk-page-shell', builtInScroll ? 'mptk-page-shell--scroll' : '', dark ? 'mptk-dark' : '', className].filter(Boolean).join(' ')}
    >
      <KitPageScrollContext.Provider value={onScroll}>
        {/*
         * 宿主渲染在 children 之前：React 的 effect 按子组件顺序执行，
         * 宿主放在后面会让页面首帧的 useEffect 里调 showToast 直接抛「未挂载」。
         * 宿主都是 fixed 覆盖层，绘制顺序由 z-index 决定，不依赖 DOM 次序。
         */}
        <PageKeyContext.Provider value={contextPageKey}>
          {ownsLifecycle ? (
            <PageLifecycleDriver host={lifecycleHost} token={lifecycleToken} />
          ) : null}
          {bridgeShare ? <PageShareBridge key={shareKey} shareKey={shareKey} fallbackKey={pageScopeRef} /> : null}
          <ToastBottomOffsetContext.Provider value={toastBottomOffset}>
            {hosts.map((Host, index) => <Host key={`mptk-command-host-${String(index)}`} />)}
          </ToastBottomOffsetContext.Provider>
          {defaultLoadingUiEnabled && LoadingFollowCount
            ? <LoadingFollowCount bottomOffset={loadingBottomOffset} />
            : null}
          {builtInScroll ? (
            <View className="mptk-kit-page__stage">
              <View id={internalIdRef.current} className="mptk-kit-page__scroll" onClick={handleGuideContentTap}>
                <MotionScroll
                  scrollMode={scrollMode}
                  scrollY
                  bounces={bounces}
                  showScrollbar={showScrollbar}
                  lowerThreshold={lowerThreshold}
                  overscrollTopMax={overscrollTopMax}
                  overscrollBottomMax={0}
                  softMax={softMax}
                  damping={refreshDamping}
                  snapPoints={[0]}
                  activeSnap={activeSnap}
                  snapDuration={snapDurationMs}
                  snapEasing={secondFloorTransition.easing}
                  thresholds={motionThresholds}
                  scrollToTopToken={scrollTopToken}
                  scrollDuration={duration}
                  disabled={motionDisabled}
                  enableBackToTop={nativeBackToTop}
                  backdropInteractive={twoLevelPhase === 'open'}
                  backdropBackground={hasRefresher ? pullBackdrop.background : undefined}
                  backdropBackgroundSize={hasRefresher && pullBackdrop.backgroundSize !== '' ? pullBackdrop.backgroundSize : undefined}
                  backdropFallbackColor={hasRefresher && pullBackdrop.fallbackColor !== '' ? pullBackdrop.fallbackColor : undefined}
                  headerOffsetMode={motionHeaderOffsetMode}
                  headerHeight={topAreaHeight}
                  headerCollapsed={headerCollapsed}
                  headerOverlay={headerOverlay}
                  headerFadeEnabled={scrollFadeEnabled}
                  headerFadeStart={fadeStart}
                  headerFadeEnd={fadeEnd}
                  headerFadeMode={fadeMode}
                  headerBgColor={fadeBgColor}
                  headerBorderColor={fadeBorderColor}
                  headerBase={fadeHeaderBase}
                  headerScrolled={fadeHeaderScrolled}
                  header={motionHeader}
                  leading={hasRefresher ? (
                    <PullRefreshSlot
                      channel={channel}
                      hasRefresh={hasRefresh}
                      triggered={refreshTriggered}
                      postRefreshRetract={refreshRetracting}
                      threshold={pullGeometry.triggerThreshold}
                      maxDistance={effectiveMaxDistance}
                      insetTop={pullGeometry.leadingInset}
                      restHeight={pullGeometry.refreshRestHeight}
                      indicator={customIndicator}
                      dark={dark}
                      hasNavBar={waveHasNavBar}
                      background={waveBackground}
                      offsetY={waveOffsetY}
                      wave={mergedPull.wave}
                      ring={waveRing}
                      pulling={wavePulling}
                      loading={waveLoading}
                      content={waveContent}
                      twoLevelActive={hasSecondFloor}
                      twoLevelThreshold={secondFloorIndicatorThreshold}
                      arrowFading={twoLevelPhase === 'open'}
                      arrowHidden={twoLevelPhase === 'closing'}
                      openFlatten={openWaveFlattening}
                      guidePeekActive={guidePeekActive && twoLevelPhase === 'idle' && !refreshTriggered && !refreshRetracting}
                      guideIndicator={guide.indicator}
                      waveColor={pullBackdrop.waveColor}
                      twoLevelIndicator={{
                        content: mergedSecondFloor.indicator,
                        offsetY: secondFloorIndicatorOffsetY,
                        color: secondFloorIndicatorColors.muted,
                        activeColor: secondFloorIndicatorColors.active,
                        startOffset: mergedSecondFloor.indicatorStartOffset,
                        fadeRange: secondFloorIndicatorFadeRange,
                      }}
                      switchRange={secondFloorSwitchRange}
                      waveFlattenMs={secondFloorTransition.waveFlattenMs}
                      onStateChange={mergedPull.onStateChange}
                    />
                  ) : undefined}
                  backdrop={hasSecondFloor ? (
                    <SecondFloorLayer
                      channel={channel}
                      phase={twoLevelPhase}
                      settling={settling || preRefreshSettling}
                      settlingTargetHeight={preRefreshSettling ? pullGeometry.refreshSnap : 0}
                      suppressed={refreshTriggered || refreshRetracting}
                      mode={secondFloorMode}
                      resolvedHeight={secondFloorBoxHeight}
                      threshold={effectiveSecondFloorThreshold}
                      revealHeight={secondFloorRevealHeight}
                      previewStart={secondFloorPreviewStart}
                      hintEnd={secondFloorPreviewHintEnd}
                      closeThreshold={secondFloorCloseThreshold}
                      scrollEnabled={secondFloorScrollEnabled}
                      closeButton={{
                        ...secondFloorCloseButton,
                        enabled: secondFloorCloseButton.enabled && !guidePeekActive,
                      }}
                      panelCornersVisible={panelCornersVisible && secondFloorPanelCornersEnabled}
                      panelRadius={secondFloorPanelRadius}
                      panelCornerColor={secondFloorPanelCornerColor}
                      panelBackgroundCss={secondFloorBackgroundCss}
                      previewCurve={{
                        minOpacity: secondFloorPreview.minOpacity,
                        hintOpacity: secondFloorPreview.hintOpacity,
                        maxOpacity: secondFloorPreview.maxOpacity,
                        minScale: secondFloorPreview.minScale,
                        maxScale: secondFloorPreview.maxScale,
                      }}
                      guideOpacity={secondFloorPreview.guideOpacity}
                      transitionDurationMs={secondFloorTransition.durationMs}
                      transitionEasing={secondFloorTransition.easing}
                      onStateChange={mergedSecondFloor.onStateChange}
                      guidePeekActive={guidePeekActive}
                      guidePeekHeight={guidePeekHeight}
                      hideNavBar={effectiveHideNavBar}
                      navBarCollapsed={headerCollapsed}
                      topAreaHeight={topAreaHeight}
                      statusBarHeight={safeArea.statusBar}
                      menuButton={safeArea.menuButton}
                      content={secondFloor?.content}
                      onClose={handleCloseSecondFloor}
                    />
                  ) : undefined}
                  onMove={handleMotionMove}
                  onThreshold={handleMotionThreshold}
                  onSettle={handleMotionSettle}
                  onHeaderstatechange={scrollFadeEnabled && navBarProps?.onScrollStateChange !== undefined
                    ? (detail) => {
                        try {
                          navBarProps.onScrollStateChange?.(detail.scrolled)
                        } catch (error) {
                          console.warn('[mp-taro-kit/kit-page] navBar.onScrollStateChange 回调抛错：', error)
                        }
                      }
                    : undefined}
                  onHeadertap={scrollFadeEnabled && runtimeNavBarProps !== null
                    ? () => {
                        triggerNavBarDoubleTap(navBarTapAtRef, {
                          enableBackToTop: runtimeNavBarProps.enableBackToTop,
                          onBackToTop: runtimeNavBarProps.onBackToTop,
                        })
                      }
                    : undefined}
                  onScroll={(detail) => {
                    guide.notifyScroll()
                    onScroll(detail.scrollTop)
                  }}
                  onReachbottom={() => onReachBottom?.()}
                  onViewport={(detail) => {
                    const stageHeight = typeof detail.stageHeight === 'number' && Number.isFinite(detail.stageHeight) && detail.stageHeight > 0
                      ? detail.stageHeight
                      : detail.height
                    if (typeof stageHeight === 'number' && Number.isFinite(stageHeight) && stageHeight > 0) {
                      setContentMinHeight((prev) => (prev === stageHeight ? prev : stageHeight))
                    }
                  }}
                >
                  {customScroll ? renderedChildren : (
                    <View
                      className={['mptk-kit-page__content', safeAreaBottom ? 'mptk-kit-page__content--safe-bottom' : ''].filter(Boolean).join(' ')}
                      style={contentMinHeight === null ? undefined : { minHeight: `${String(contentMinHeightPx)}px` }}
                    >
                      {renderedChildren}
                    </View>
                  )}
                </MotionScroll>
              </View>
              {hasSecondFloor && guide.phase === 'peek' && twoLevelPhase === 'idle' && !refreshTriggered && !refreshRetracting && guidePeekHeight > 0 ? (
                <View
                  className="mptk-kit-page__floor-shield"
                  style={{ top: `${String(topAreaHeight)}px`, height: `${String(guidePeekHeight)}px` }}
                  onClick={handleGuidePeekClick}
                  onTouchStart={handleGuidePeekTouchStart}
                  onTouchEnd={handleGuidePeekTouchEnd}
                  onTouchCancel={() => {
                    guidePeekTouchStartRef.current = null
                    guidePeekSwipeHandledRef.current = false
                  }}
                />
              ) : null}
              {hasSecondFloor && secondFloorMode === 'panel' && twoLevelPhase === 'open' ? (
                <View
                  className="mptk-kit-page__floor-shield"
                  style={shieldStyle}
                  onClick={handleCloseSecondFloor}
                  onTouchStart={handleShieldTouchStart}
                  onTouchEnd={handleShieldTouchEnd}
                  onTouchCancel={handleShieldTouchEnd}
                />
              ) : null}
            </View>
          ) : (
            <>
              {runtimeNavBarProps === null ? null : <NavBar {...runtimeNavBarProps} />}
              {header !== null && header !== undefined
                ? <View id={`${internalIdRef.current}-header`}>{header}</View>
                : null}
              {renderedChildren}
            </>
          )}
          {builtInScroll || overlay !== undefined ? (
            <View className="mptk-kit-page__overlay">{overlay}</View>
          ) : null}
          {items.length === 0 ? null : (
            <FloatingActionGroup position={position}>{items}</FloatingActionGroup>
          )}
        </PageKeyContext.Provider>
      </KitPageScrollContext.Provider>
    </View>
  )
}
