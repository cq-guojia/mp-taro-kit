import './style/index.css'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import Taro, { useDidHide, useDidShow, useLoad, useReady, useUnload } from '@tarojs/taro'
import { ScrollView, Slot, Text, View } from '@tarojs/components'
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
import { LoadingFollowCount } from './LoadingFollowCount.js'
import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'
import { kitHosts } from '../app/kit-hosts.js'
import { syncWindowBackground } from '../app/kit-window-background.js'
import { hasDirectScrollView, injectFirstScrollView } from './scroll-inject.js'
import {
  clampPullDistance,
  resolvePullStatus,
  resolveRefresherDefaultStyle,
  usePullDownRefresh,
  type PullDownRefreshIndicatorState,
  type PullDownRefreshStatus,
  type PullDownRefreshStyle,
} from './pull-down-refresh.js'
import {
  getPullDownRefreshPolicy,
  type PullDownRefreshBackground,
  type PullDownRefreshGradientStop,
  type PullDownRefreshPolicy,
  type PullDownRefreshRingOptions,
  type PullDownRefreshWaveGradient,
  type PullDownRefreshWaveState,
} from './pull-down-policy.js'
import { ElasticWaveIndicator } from './ElasticWaveIndicator.js'
import {
  normalizeRefresherStatus,
  resolveEffectiveMaxDistance,
  resolvePullProgress,
  resolveSecondFloorHeight,
  resolveSecondFloorStatus,
  type RefresherNativeStatus,
  type SecondFloorMode,
  type SecondFloorStatus,
} from './second-floor.js'
import { CloseGlyph } from '../close-glyph/CloseGlyph.js'
import { NavBar, type NavBarProps } from '../nav-bar/NavBar.js'
import { getSafeAreaSnapshot } from '../utils/safe-area.js'
import { readAppConfig } from '../utils/app-config.js'
import { currentPageKey } from '../utils/page-route.js'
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
  closeTwoLevel?: (option?: { duration?: number }) => void
}

type ScrollReceiver = (top: number) => void

/** 把页面壳的导航配置补成 NavBar 完整入参；几何只读注入真值，不在页面壳里另算一套。 */
function resolveNavBarProps(navBar: KitPageNavBarProps | false | undefined): NavBarProps | null {
  if (!navBar) return null
  const safeArea = getSafeAreaSnapshot()
  return { statusBarHeight: safeArea.statusBar, menuButton: safeArea.menuButton, ...navBar }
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
  /** 触底触发阈值（px）。 */
  lowerThreshold?: number
  /** 滚动条显隐；Skyline 不显示滚动条，WebView 生效。 */
  showScrollbar?: boolean
  /** 底部安全区是否作为滚动内容尾距。 */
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
}

/**
 * 下拉二楼配置：基于微信 Skyline 原生 scroll-view `refresherTwoLevelEnabled`。
 * 可独立使用，也可与 `pullDownRefresh` 同时开启（两段阈值衔接，不再互斥）。
 */
export interface KitPageSecondFloorOptions {
  /** 二楼内容（ReactNode 或渲染函数）；重度业务可放过渡封面并在 `onOpen` 里跳独立页。 */
  content?: ReactNode | ((state: KitPageSecondFloorState) => ReactNode)
  /** `full` 全屏铺满（默认）；`panel` 局部面板（配合 `height`）。 */
  mode?: KitPageSecondFloorMode
  /** 局部面板高度（number 按 750 稿 rpx；string 原样透传）。 */
  height?: number | string
  /** 触发二楼的下拉距离（px）；默认 `runtime.kitPage.secondFloor.threshold`。 */
  threshold?: number
  /** 二楼内上推关闭的阈值（px）；默认 `runtime.kitPage.secondFloor.closeThreshold`。 */
  closeThreshold?: number
  /** 处于二楼状态时是否允许滚动；默认 `runtime.kitPage.secondFloor.scrollEnabled`。 */
  scrollEnabled?: boolean
  /** 即将打开二楼时是否定住吸附；默认 `runtime.kitPage.secondFloor.pinned`。 */
  pinned?: boolean
  /** 超过二楼阈值时的提示文案，默认 `'松手进入二楼'`。 */
  readyText?: string
  /** 底部小圆点/把手关闭提示，默认 `'点击或上滑返回'`。 */
  closeText?: string
  /** 二楼展开后回调。 */
  onOpen?: (ctx: KitPageSecondFloorOpenContext) => void
  /** 二楼关闭返回一楼后回调。 */
  onClose?: () => void
}

/** 下拉刷新配置：可只写要覆盖的单项（其余继承 `withPullDownRefresh` 全局默认），`onRefresh` 不传时自动调本页 `usePageLifecycle.onRefresh`。 */
export interface KitPagePullDownRefreshOptions extends PullDownRefreshPolicy {
  /** 可选：显式刷新回调（优先于生命周期 `onRefresh`）；返回 Promise，期间防重入，结束（含 reject）后自动复位。 */
  onRefresh?: () => void | Promise<void>
}

export type {
  PullDownRefreshBackground,
  PullDownRefreshGradientStop,
  PullDownRefreshPolicy,
  PullDownRefreshRingOptions,
  PullDownRefreshWaveGradient,
  PullDownRefreshWaveState,
}

export interface KitPageProps {
  children?: ReactNode
  /** 追加到页面根容器的 class：外壳布局类（如满屏高度链）挂这里，不再另包一层根节点。 */
  className?: string
  /** 右侧列默认带 backToTop 回顶按钮；传 false 或放进 hideActions 即关。 */
  backToTop?: boolean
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
  /** 下拉二楼配置（Skyline 3.0+ 原生能力，WebView 下自动降级并告警）。 */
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

const PAGE_BASE_BG_LIGHT = '#f2f3f5'
const PAGE_BASE_BG_DARK = '#15181c'

interface PullSinkPayload {
  dy?: number
  nativeStatus?: RefresherNativeStatus | null
}

/**
 * 自定义下拉指示器与二楼预览槽：dy 与原生状态只留在指示器子树，下拉逐帧不重渲染 KitPage 和页面 children。
 * Taro 的 <Slot name="refresher"> 编译成原生 <view slot="refresher">，进入 scroll-view 的 refresher 插槽。
 */
function PullRefreshSlot({
  sinkRef,
  hasRefresh,
  triggered,
  threshold,
  maxDistance,
  indicator,
  waveDark,
  waveHasNavBar,
  waveBackground,
  waveOffsetY,
  waveRing,
  wavePulling,
  waveLoading,
  waveContent,
  twoLevelActive,
  twoLevelOpen,
  twoLevelMode,
  twoLevelHeight,
  twoLevelThreshold,
  twoLevelContent,
  twoLevelReadyText,
  twoLevelCloseText,
  scrollHeight,
  onCloseSecondFloor,
}: {
  sinkRef: { current: ((payload: PullSinkPayload) => void) | null }
  hasRefresh: boolean
  triggered: boolean
  threshold: number
  maxDistance: number
  indicator?: KitPagePullDownRefreshOptions['indicator']
  waveDark: boolean
  waveHasNavBar: boolean
  waveBackground?: PullDownRefreshBackground
  waveOffsetY: number
  waveRing?: PullDownRefreshRingOptions
  wavePulling?: ReactNode
  waveLoading?: ReactNode
  waveContent?: (state: PullDownRefreshWaveState) => ReactNode
  twoLevelActive: boolean
  twoLevelOpen: boolean
  twoLevelMode: SecondFloorMode
  twoLevelHeight?: number | string
  twoLevelThreshold: number
  twoLevelContent?: KitPageSecondFloorOptions['content']
  twoLevelReadyText: string
  twoLevelCloseText: string
  scrollHeight: number | null
  onCloseSecondFloor: () => void
}): ReactNode {
  const [pull, setPull] = useState<{
    dy: number
    rawDy: number
    status: PullDownRefreshStatus
    nativeStatus: RefresherNativeStatus | null
  }>({ dy: 0, rawDy: 0, status: 'idle', nativeStatus: null })
  useEffect(() => {
    sinkRef.current = (payload: PullSinkPayload) => {
      setPull((prev) => {
        const hasDy = typeof payload.dy === 'number' && Number.isFinite(payload.dy)
        const nextRawDy = hasDy ? Math.max(0, Math.round(payload.dy as number)) : prev.rawDy
        const dy = hasDy ? clampPullDistance(nextRawDy, maxDistance) : prev.dy
        const status: PullDownRefreshStatus = dy === 0 ? 'idle' : resolvePullStatus(nextRawDy, threshold)
        const nativeStatus = payload.nativeStatus === undefined ? prev.nativeStatus : payload.nativeStatus
        if (prev.dy === dy && prev.rawDy === nextRawDy && prev.status === status && prev.nativeStatus === nativeStatus) return prev
        return { dy, rawDy: nextRawDy, status, nativeStatus }
      })
    }
    return () => {
      sinkRef.current = null
    }
  }, [sinkRef, threshold, maxDistance])
  useEffect(() => {
    if (!triggered && !twoLevelOpen) {
      setPull((prev) => (prev.dy === 0 && prev.rawDy === 0 && prev.status === 'idle' && prev.nativeStatus === null
        ? prev
        : { dy: 0, rawDy: 0, status: 'idle', nativeStatus: null }))
    }
  }, [triggered, twoLevelOpen])
  const refreshStatus: PullDownRefreshStatus = triggered ? 'refreshing' : pull.status
  const secondFloorStatus: SecondFloorStatus = twoLevelActive
    ? resolveSecondFloorStatus({
      dy: pull.dy,
      threshold: twoLevelThreshold,
      nativeStatus: pull.nativeStatus,
      triggered: twoLevelOpen,
    })
    : 'idle'
  const showSecondFloorStage = twoLevelActive && (
    secondFloorStatus === 'ready'
    || secondFloorStatus === 'opening'
    || secondFloorStatus === 'open'
    || (!hasRefresh && secondFloorStatus === 'pulling')
  )
  const isTwoLevelExpanded = twoLevelActive && (secondFloorStatus === 'opening' || secondFloorStatus === 'open')
  const dy = triggered ? Math.max(pull.dy, threshold) : pull.dy
  // 下拉阶段 slot 固定在 threshold 高度（与首页完全一致）；展开二楼时再切换为完整二楼高度。
  const slotHeight = isTwoLevelExpanded
    ? resolveSecondFloorHeight(twoLevelMode, twoLevelHeight, scrollHeight)
    : `${String(threshold)}px`
  const state: KitPagePullDownRefreshState = { status: refreshStatus, dy, threshold }
  const custom = typeof indicator === 'function' ? indicator(state) : indicator
  const secondFloorState: KitPageSecondFloorState = {
    status: secondFloorStatus,
    dy: pull.dy,
    threshold: twoLevelThreshold,
    progress: resolvePullProgress(pull.dy, twoLevelThreshold),
  }
  const secondFloorNode = typeof twoLevelContent === 'function'
    ? twoLevelContent(secondFloorState)
    : twoLevelContent
  const isPullActive = dy > 0 || refreshStatus === 'refreshing' || isTwoLevelExpanded
  const slotClasses = [
    'mptk-kit-pull-refresh',
    isPullActive ? 'mptk-kit-pull-refresh--active' : '',
    twoLevelActive ? 'mptk-kit-pull-refresh--two-level' : '',
    isTwoLevelExpanded ? 'mptk-kit-pull-refresh--expanded' : '',
  ].filter(Boolean).join(' ')
  const cardClasses = [
    'mptk-kit-second-floor',
    twoLevelMode === 'panel' ? 'mptk-kit-second-floor--panel' : 'mptk-kit-second-floor--full',
    isTwoLevelExpanded ? 'mptk-kit-second-floor--visible mptk-kit-second-floor--open' : '',
  ].filter(Boolean).join(' ')
  const showWaveBlock = hasRefresh || twoLevelActive
  return (
    <Slot
      name="refresher"
      className={slotClasses}
      style={slotHeight === undefined ? undefined : { height: slotHeight }}
    >
      {/* 仅在二楼真正展开（slot 已切到 full/panel 高度）时才渲染二楼内容，避免下拉阶段把大卡片压扁塞进 84px 条里。 */}
      {twoLevelActive && isTwoLevelExpanded ? (
        <View className={cardClasses} style={{ opacity: 1, transform: 'scale(1)' }}>
          <View className="mptk-kit-second-floor__body">{secondFloorNode}</View>
          {secondFloorStatus === 'open' || secondFloorStatus === 'opening' ? (
            <View className="mptk-kit-second-floor__handle" onClick={onCloseSecondFloor}>
              <View className="mptk-kit-second-floor__close-btn">
                <CloseGlyph size={28} />
              </View>
              <Text className="mptk-kit-second-floor__close-text">{twoLevelCloseText}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {showWaveBlock ? (
        (isTwoLevelExpanded ? null : custom) ?? (
          <ElasticWaveIndicator
            state={state}
            dark={waveDark}
            hasNavBar={waveHasNavBar}
            background={waveBackground}
            offsetY={waveOffsetY}
            ring={waveRing}
            pulling={wavePulling}
            loading={waveLoading}
            content={waveContent}
            hasRefresh={hasRefresh}
            twoLevelActive={twoLevelActive}
            twoLevelThreshold={twoLevelThreshold}
            twoLevelOpen={isTwoLevelExpanded}
            sweepHeight={scrollHeight}
          />
        )
      ) : null}
    </Slot>
  )
}

/** 页面壳：每页包一层即得到页面根容器（主题根标记 + 内容区底色）与右侧浮动列（默认回顶 + 业务 actions）。
 * 不继承、不编译注入、不碰滚动容器的受控状态——滚动位置只读喂给 hook。
 */
export function KitPage({
  children,
  className,
  backToTop = true,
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
  const lowerThreshold = resolvePositiveNumber(
    scrollOverrides?.lowerThreshold,
    kitPageDefaults.lowerThreshold,
    'scroll.lowerThreshold',
  )
  const showScrollbar = scrollOverrides?.showScrollbar ?? kitPageDefaults.showScrollbar
  const safeAreaBottom = scrollOverrides?.safeAreaBottom ?? kitPageDefaults.safeAreaBottom
  const scrollBounces = scrollOverrides?.bounces ?? kitPageDefaults.bounces

  const globalPullPolicy = getPullDownRefreshPolicy()
  const pullEnabled = pullDownRefresh !== undefined && pullDownRefresh !== false
  const pagePullOptions = typeof pullDownRefresh === 'object' ? pullDownRefresh : undefined
  if (!builtInScroll && (pullEnabled || secondFloor !== undefined || onReachBottom !== undefined)) {
    console.warn(
      '[mp-taro-kit/kit-page] scroll={false} 时 pullDownRefresh / secondFloor / onReachBottom 不会生效；'
      + '请配置 runtime.kitPage.scroll: true 或传 scroll={true}',
    )
  }
  const lifecycleRefreshRef = useRef<(() => Promise<void>) | null>(null)
  const refreshState = usePullDownRefresh(() => {
    if (typeof pagePullOptions?.onRefresh === 'function') return pagePullOptions.onRefresh()
    return lifecycleRefreshRef.current?.()
  })
  const pullSinkRef = useRef<((payload: PullSinkPayload) => void) | null>(null)
  const hasRefresh = builtInScroll && pullEnabled
  const hasSecondFloor = builtInScroll && secondFloor !== undefined
  // Taro.getRenderer() 在 page.renderer 缺失时会直接回落 'webview'，误关 Skyline 真机二楼。
  // 依次取：页面实例显式 renderer -> 栈顶页面显式 renderer -> app.json 全局 renderer -> Taro.getRenderer()。
  const rawPageRenderer = (
    (typeof Taro.getCurrentInstance === 'function' ? Taro.getCurrentInstance()?.page : undefined) as
      | { renderer?: string }
      | undefined
  )?.renderer
  const topPageRenderer = (() => {
    try {
      const stack = typeof Taro.getCurrentPages === 'function' ? Taro.getCurrentPages() : undefined
      const top = stack && stack.length > 0 ? stack[stack.length - 1] : undefined
      return (top as { renderer?: string } | undefined)?.renderer
    } catch {
      return undefined
    }
  })()
  const appRenderer = readAppConfig()?.renderer
  const renderer = rawPageRenderer === 'skyline' || rawPageRenderer === 'webview'
    ? rawPageRenderer
    : topPageRenderer === 'skyline' || topPageRenderer === 'webview'
      ? topPageRenderer
      : appRenderer === 'skyline' || appRenderer === 'webview'
        ? appRenderer
        : (typeof Taro.getRenderer === 'function' ? Taro.getRenderer() : undefined)
  const webviewFallbackWarnedRef = useRef(false)
  const twoLevelActive = hasSecondFloor && renderer !== 'webview'
  useEffect(() => {
    if (hasSecondFloor && renderer === 'webview' && !webviewFallbackWarnedRef.current) {
      webviewFallbackWarnedRef.current = true
      console.warn('[mp-taro-kit/kit-page] secondFloor 原生下拉二楼仅在 Skyline（基础库 3.0+）下生效，当前为 WebView，已降级为仅下拉刷新')
    }
  }, [hasSecondFloor, renderer])
  // 微信原生要求开启二楼时同时开启 refresherEnabled；仅二楼时底座吞掉刷新触发。
  const hasRefresher = hasRefresh || twoLevelActive
  const refreshStyle = pagePullOptions?.style ?? globalPullPolicy?.style ?? kitPageDefaults.pullDownRefresh.style
  const refreshThreshold = resolvePositiveNumber(
    pagePullOptions?.threshold ?? globalPullPolicy?.threshold,
    kitPageDefaults.pullDownRefresh.threshold,
    'pullDownRefresh.threshold',
  )
  const configuredMaxDistance = resolvePositiveNumber(
    pagePullOptions?.maxDistance ?? globalPullPolicy?.maxDistance,
    kitPageDefaults.pullDownRefresh.maxDistance,
    'pullDownRefresh.maxDistance',
  )
  if (hasRefresh && configuredMaxDistance < refreshThreshold) {
    console.warn(
      `[mp-taro-kit/kit-page] pullDownRefresh.maxDistance (${String(configuredMaxDistance)}) 小于 threshold `
      + `(${String(refreshThreshold)})，已按 threshold 纠正`,
    )
  }
  const refreshMaxDistance = Math.max(configuredMaxDistance, refreshThreshold)
  const secondFloorThreshold = resolvePositiveNumber(
    secondFloor?.threshold,
    kitPageDefaults.secondFloor.threshold,
    'secondFloor.threshold',
  )
  const secondFloorCloseThreshold = resolvePositiveNumber(
    secondFloor?.closeThreshold,
    kitPageDefaults.secondFloor.closeThreshold,
    'secondFloor.closeThreshold',
  )
  const secondFloorScrollEnabled = secondFloor?.scrollEnabled ?? kitPageDefaults.secondFloor.scrollEnabled
  const secondFloorPinned = secondFloor?.pinned ?? kitPageDefaults.secondFloor.pinned
  const secondFloorMode: SecondFloorMode = secondFloor?.mode ?? 'full'
  const secondFloorReadyText = secondFloor?.readyText ?? '松手进入二楼'
  const secondFloorCloseText = secondFloor?.closeText ?? '点击或上滑返回'
  const effectiveMaxDistance = resolveEffectiveMaxDistance(refreshMaxDistance, twoLevelActive, secondFloorThreshold)
  const customIndicator = pagePullOptions?.indicator ?? globalPullPolicy?.indicator
  const waveBackground = pagePullOptions?.background ?? globalPullPolicy?.background
  const waveOffsetY = pagePullOptions?.offsetY ?? globalPullPolicy?.offsetY ?? 0
  const waveRing = pagePullOptions?.ring !== undefined || globalPullPolicy?.ring !== undefined
    ? { ...globalPullPolicy?.ring, ...pagePullOptions?.ring }
    : undefined
  const wavePulling = pagePullOptions?.pulling ?? globalPullPolicy?.pulling
  const waveLoading = pagePullOptions?.loading ?? globalPullPolicy?.loading
  const waveContent = pagePullOptions?.content ?? globalPullPolicy?.content
  const refresherDefaultStyle = hasRefresher
    ? (twoLevelActive ? 'none' : resolveRefresherDefaultStyle(refreshStyle, customIndicator !== undefined))
    : undefined
  const trackDy = hasRefresher && refresherDefaultStyle === 'none'
  const [twoLevelOpen, setTwoLevelOpen] = useState(false)
  const twoLevelOpenRef = useRef(false)
  const secondFloorRef = useRef(secondFloor)
  secondFloorRef.current = secondFloor

  const nodeRef = useRef<{ id: string; node: ScrollNode } | null>(null)
  const internalIdRef = useRef<string>()
  if (internalIdRef.current === undefined) {
    internalIdRef.current = `mptk-kit-scroll-${String(nextGlobalSeq('scroll-view'))}`
  }
  const { visible, onScroll } = useBackToTop({ visibilityHeight })
  const dark = useThemeDark()
  const navBarProps = resolveNavBarProps(navBar)
  // Skyline 不支持 scroll-view 子节点的百分比高度，量滚动区实高给内容确定 px 兜底，
  // 保证短内容也能触发顶部下拉、长内容自然溢出可滚。
  const [contentMinHeight, setContentMinHeight] = useState<number | null>(null)
  const [headerHeight, setHeaderHeight] = useState<number | null>(null)
  const measureLayout = useCallback((): void => {
    if (!builtInScroll) return
    Taro.createSelectorQuery()
      .select(`#${internalIdRef.current}-header`)
      .boundingClientRect()
      .select(`#${internalIdRef.current}`)
      .boundingClientRect()
      .exec((res) => {
        const header = (res?.[0] as { height?: unknown } | null | undefined)?.height
        const height = (res?.[1] as { height?: unknown } | null | undefined)?.height
        const nextHeader = typeof header === 'number' && Number.isFinite(header) ? header : null
        setHeaderHeight((prev) => (prev === nextHeader ? prev : nextHeader))
        if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
          setContentMinHeight((prev) => (prev === height ? prev : height))
        }
      })
  }, [builtInScroll])
  // resize 监听只跟 builtInScroll 走，不让内联 header 的每次渲染反复 off/on。
  useEffect(() => {
    if (!builtInScroll) return
    Taro.onWindowResize(measureLayout)
    return () => {
      Taro.offWindowResize(measureLayout)
    }
  }, [measureLayout, builtInScroll])
  // 同一 header 节点内部高度动态变化无 ResizeObserver 监听：由 window resize / useDidShow / headerHeight 变化重算。
  useEffect(() => {
    measureLayout()
  }, [measureLayout, navBarProps === null, header != null, headerHeight])

  // 官方 DarkMode 按系统主题画首帧；每次页面显示按当前主题重刷窗口色，
  // 覆盖用户自设主题与系统相反时滑入露出的相反色。
  useDidShow(() => {
    syncWindowBackground(getThemeSnapshot().dark)
    measureLayout()
  })

  // 没显式给 id 就自动认领 children 里的第一个 ScrollView：注入 id / enhanced / onScroll。
  // 认领不到就保持原样、回顶静默无效——不报错、不隐藏按钮。
  const auto = !builtInScroll && scrollViewId === undefined
    ? injectFirstScrollView(children, ScrollView, { id: internalIdRef.current, onScroll })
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

  const handleBack = (): void => resolveNode((node) => scrollViewToTop(node, duration))

  // backToTop 是保留 id：业务 action 用它会在切页/屏蔽时和默认项混在一起，当场拒绝。
  for (const action of actions) {
    if (action.id === 'backToTop') {
      throw new Error('[mp-taro-kit/kit-page] KitPage 的 actions 里 id="backToTop" 是保留字；默认回顶请用 backToTop 开关')
    }
  }

  const hidden = new Set<string>(hideActions)
  const items: ReactNode[] = []

  if (backToTop) {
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

  // 与 NavBar 的 invokeCallback 同口径：同步抛与异步 reject 都告警，不留未处理拒绝；
  // settle 时与 triggered 同批复位指示器 dy，避免旧 ready 帧闪动。
  const resetPullSink = (): void => {
    pullSinkRef.current?.({ dy: 0, nativeStatus: null })
  }
  const closeSecondFloor = useCallback((): void => {
    resolveNode((node) => {
      try {
        // 微信 Skyline closeTwoLevel 必须传对象参数，否则内部读取 undefined.duration 会抛 TypeError。
        node.closeTwoLevel?.({ duration: 300 })
      } catch (error) {
        console.warn('[mp-taro-kit/kit-page] closeTwoLevel 抛错：', error)
      }
    })
    if (twoLevelOpenRef.current) {
      twoLevelOpenRef.current = false
      setTwoLevelOpen(false)
      resetPullSink()
      try {
        secondFloorRef.current?.onClose?.()
      } catch (error) {
        console.warn('[mp-taro-kit/kit-page] secondFloor.onClose 抛错：', error)
      }
    }
  }, [resolveNode])
  const openSecondFloor = useCallback((): void => {
    if (twoLevelOpenRef.current) return
    twoLevelOpenRef.current = true
    setTwoLevelOpen(true)
    try {
      secondFloorRef.current?.onOpen?.({ close: closeSecondFloor })
    } catch (error) {
      console.warn('[mp-taro-kit/kit-page] secondFloor.onOpen 抛错：', error)
    }
  }, [closeSecondFloor])
  // 只在 detail.dy 是有效数字时喂给指示器；缺 dy 的 status 事件不得把当前位移打回 0。
  const handleRefresherPull = (event: unknown): void => {
    const detail = (event as { detail?: { dy?: unknown; status?: unknown } } | undefined)?.detail
    const payload: PullSinkPayload = {}
    if (typeof detail?.dy === 'number' && Number.isFinite(detail.dy)) payload.dy = detail.dy
    if (detail?.status !== undefined) {
      const normalized = normalizeRefresherStatus(detail.status)
      if (normalized !== null) {
        payload.nativeStatus = normalized
        if (twoLevelActive) {
          if (normalized === 'twoLevelOpening' || normalized === 'twoLeveling') openSecondFloor()
          else if (normalized === 'twoLevelClosing' || normalized === 'idle') {
            if (twoLevelOpenRef.current) closeSecondFloor()
          }
        }
      }
    }
    if (payload.dy !== undefined || payload.nativeStatus !== undefined) pullSinkRef.current?.(payload)
  }
  const handleRefresherRefresh = (): void => {
    // 仅二楼模式内部开启 refresherEnabled，但不触发刷新、不点亮 Spinner。
    if (!hasRefresh) {
      resetPullSink()
      return
    }
    if (refreshState.isInFlight()) return
    const report = (error: unknown): void => {
      console.warn('[mp-taro-kit/kit-page] 下拉刷新回调抛错：', error)
    }
    try {
      void Promise.resolve(refreshState.refresh()).catch(report).finally(resetPullSink)
    } catch (error) {
      report(error)
      resetPullSink()
    }
  }
  // 在飞或二楼打开时不打断指示器；其余（含未过阈值松手）一律复位，避免 pulling / ready 卡住。
  const handleRefresherEnd = (): void => {
    if (!refreshState.isInFlight() && !twoLevelOpenRef.current) resetPullSink()
  }

  return (
    <View className={['mptk-page-shell', builtInScroll ? 'mptk-page-shell--scroll' : '', dark ? 'mptk-dark' : '', className].filter(Boolean).join(' ')}>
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
          {getKitConfig().runtime.loading.defaultUi
            ? <LoadingFollowCount bottomOffset={loadingBottomOffset} />
            : null}
          {navBarProps === null ? null : <NavBar {...navBarProps} />}
          {header !== null && header !== undefined
            ? <View id={`${internalIdRef.current}-header`}>{header}</View>
            : null}
          {builtInScroll ? (
            <ScrollView
              id={internalIdRef.current}
              className="mptk-kit-page__scroll"
              style={hasRefresher ? { backgroundColor: dark ? PAGE_BASE_BG_DARK : PAGE_BASE_BG_LIGHT } : undefined}
              type="custom"
              scrollY
              enhanced
              lowerThreshold={lowerThreshold}
              showScrollbar={showScrollbar}
              bounces={scrollBounces}
              onScroll={(event) => onScroll(event.detail.scrollTop)}
              onScrollToLower={onReachBottom}
              refresherEnabled={hasRefresher}
              refresherBackground={hasRefresher ? (dark ? PAGE_BASE_BG_DARK : PAGE_BASE_BG_LIGHT) : undefined}
              refresherTriggered={hasRefresh ? refreshState.state.triggered : false}
              refresherDefaultStyle={refresherDefaultStyle}
              refresherThreshold={hasRefresher ? refreshThreshold : undefined}
              refresherTwoLevelEnabled={twoLevelActive}
              refresherTwoLevelTriggered={twoLevelActive ? twoLevelOpen : false}
              refresherTwoLevelThreshold={twoLevelActive ? secondFloorThreshold : undefined}
              refresherTwoLevelCloseThreshold={twoLevelActive ? secondFloorCloseThreshold : undefined}
              refresherTwoLevelScrollEnabled={twoLevelActive ? secondFloorScrollEnabled : undefined}
              refresherTwoLevelPinned={twoLevelActive ? secondFloorPinned : undefined}
              onRefresherPulling={trackDy ? handleRefresherPull : undefined}
              onRefresherStatusChange={trackDy ? handleRefresherPull : undefined}
              onRefresherRefresh={hasRefresher ? handleRefresherRefresh : undefined}
              onRefresherRestore={hasRefresher ? handleRefresherEnd : undefined}
              onRefresherAbort={hasRefresher ? handleRefresherEnd : undefined}
            >
              {trackDy ? (
                <PullRefreshSlot
                  sinkRef={pullSinkRef}
                  hasRefresh={hasRefresh}
                  triggered={hasRefresh ? refreshState.state.triggered : false}
                  threshold={refreshThreshold}
                  maxDistance={effectiveMaxDistance}
                  indicator={customIndicator}
                  waveDark={dark}
                  waveHasNavBar={navBarProps !== null}
                  waveBackground={waveBackground}
                  waveOffsetY={waveOffsetY}
                  waveRing={waveRing}
                  wavePulling={wavePulling}
                  waveLoading={waveLoading}
                  waveContent={waveContent}
                  twoLevelActive={twoLevelActive}
                  twoLevelOpen={twoLevelOpen}
                  twoLevelMode={secondFloorMode}
                  twoLevelHeight={secondFloor?.height}
                  twoLevelThreshold={secondFloorThreshold}
                  twoLevelContent={secondFloor?.content}
                  twoLevelReadyText={secondFloorReadyText}
                  twoLevelCloseText={secondFloorCloseText}
                  scrollHeight={contentMinHeight}
                  onCloseSecondFloor={closeSecondFloor}
                />
              ) : null}
              <View
                className={['mptk-kit-page__content', safeAreaBottom ? 'mptk-kit-page__content--safe-bottom' : ''].filter(Boolean).join(' ')}
                style={contentMinHeight === null ? undefined : { minHeight: `${String(contentMinHeight)}px` }}
              >
                {renderedChildren}
              </View>
            </ScrollView>
          ) : renderedChildren}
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
