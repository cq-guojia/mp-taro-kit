import './style/index.css'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import Taro, { useDidHide, useDidShow, useLoad, useReady, useUnload } from '@tarojs/taro'
import { ScrollView, View } from '@tarojs/components'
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
import { PageKeyContext } from '../hooks/use-page-context.js'
import { LoadingFollowCount } from './LoadingFollowCount.js'
import { sharedLoadingSlot } from '../loading/state.js'
import { pageKeyOf } from '../app/current-page.js'
import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'
import { kitHosts } from '../app/kit-hosts.js'
import { syncWindowBackground } from '../app/kit-window-background.js'
import { injectFirstScrollView } from './scroll-inject.js'
import { NavBar, type NavBarProps } from '../nav-bar/NavBar.js'
import { getSafeAreaSnapshot } from '../utils/safe-area.js'
import { currentPageKey } from '../utils/page-route.js'
import { hasPageShare, subscribePageShare } from '../share/registry.js'
import { usePageShareFor } from './use-page-share.js'
import { createPageLifecycle, type PageLifecycleCore } from './lifecycle-core.js'
import { capturePageLifecycleHost } from './page-lifecycle-host.js'
import {
  getPageLifecycleEntry,
  releasePageLifecycleEntry,
  setPageLifecycleEntry,
  type PageLifecycleHost,
} from './page-lifecycle-slot.js'

interface ScrollNode {
  scrollTo?: (option: { top: number; duration?: number; animated?: boolean }) => void
}

type ScrollReceiver = (top: number) => void

/** 把页面壳的导航配置补成 NavBar 完整入参；几何只读注入真值，不在页面壳里另算一套。 */
function resolveNavBarProps(navBar: KitPageNavBarProps | false | undefined): NavBarProps | null {
  if (!navBar) return null
  const safeArea = getSafeAreaSnapshot()
  return { statusBarHeight: safeArea.statusBar, menuButton: safeArea.menuButton, ...navBar }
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
function PageLifecycleDriver({ core, host }: { core: PageLifecycleCore; host: PageLifecycleHost }): null {
  const owns = (): boolean => {
    const entry = getPageLifecycleEntry(host)
    return entry !== undefined && entry.core === core && entry.owner === 'kit-page'
  }
  useLoad((params) => {
    if (owns()) core.load(params)
  })
  useReady(() => {
    if (owns()) core.ready()
  })
  useDidShow(() => {
    if (owns()) core.show()
  })
  useDidHide(() => {
    if (owns()) core.hide()
  })
  useUnload(() => {
    if (!owns()) return
    core.unload()
    releasePageLifecycleEntry(host, core)
  })
  return null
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
}: KitPageProps) {
  const nodeRef = useRef<{ id: string; node: ScrollNode } | null>(null)
  const internalIdRef = useRef<string>()
  if (internalIdRef.current === undefined) {
    internalIdRef.current = `mptk-kit-scroll-${String(nextGlobalSeq('scroll-view'))}`
  }
  const { visible, onScroll } = useBackToTop({ visibilityHeight })
  const dark = useThemeDark()
  const navBarProps = resolveNavBarProps(navBar)

  // 官方 DarkMode 按系统主题画首帧；每次页面显示按当前主题重刷窗口色，
  // 覆盖用户自设主题与系统相反时滑入露出的相反色。
  useDidShow(() => {
    syncWindowBackground(getThemeSnapshot().dark)
  })

  // 没显式给 id 就自动认领 children 里的第一个 ScrollView：注入 id / enhanced / onScroll。
  // 认领不到就保持原样、回顶静默无效——不报错、不隐藏按钮。
  const auto = scrollViewId === undefined
    ? injectFirstScrollView(children, ScrollView, { id: internalIdRef.current, onScroll })
    : null
  const renderedChildren = auto?.children ?? children
  const targetId = scrollViewId ?? auto?.id ?? null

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
   * 首帧 page 实例可能还没就绪（H5 / 非页面子树），补几次下一帧重试；重试只认首帧捕获的实例，
   * 重新读执行上下文可能漂到别的页，后面对句柄的回收就会清错页。
   */
  const [pageInstance] = useState(() => Taro.getCurrentInstance().page)
  const [pageKey, setPageKey] = useState<string | null>(() => pageKeyOf(pageInstance) ?? null)
  const lifecycleHostRef = useRef<PageLifecycleHost | null>(null)
  if (lifecycleHostRef.current === null) lifecycleHostRef.current = capturePageLifecycleHost()
  const lifecycleHost = lifecycleHostRef.current
  let lifecycleEntry = getPageLifecycleEntry(lifecycleHost)
  if (lifecycleEntry === undefined) {
    const core = createPageLifecycle({})
    lifecycleEntry = { core, owner: 'kit-page' }
    setPageLifecycleEntry(lifecycleHost, lifecycleEntry)
  }
  const ownsLifecycle = lifecycleEntry.owner === 'kit-page'
  if (ownsLifecycle) lifecycleEntry.core.publish()
  // 重试计数必须是 state：拿不到身份时写回同一个 null 会被 React 跳过（同值不重渲染），
  // effect 的依赖也没变，重试实际只会发生一次，而注释承诺的是「补几次」。
  const [resolveAttempt, setResolveAttempt] = useState(0)
  const pageScopeRef = useRef('')
  const unloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => { pageScopeRef.current = pageKey ?? '' }, [pageKey])
  // 分享桥接按登记状态挂载：页面自己的 useShare 在 effect 里登记，登记后才挂（见 PageShareBridge）。
  const shareKey = pageKey ?? currentPageKey()
  const [bridgeShare, setBridgeShare] = useState(() => shouldBridgePageShare(shareKey))
  useEffect(() => {
    const sync = (): void => setBridgeShare(shouldBridgePageShare(shareKey))
    sync()
    return subscribePageShare(sync)
  }, [shareKey])
  /*
   * 页面卸载回收本页等待句柄：Loading 已无界面宿主，没有别处替它做这件事。
   * 延后一拍执行：React 严格模式会「挂载 → 模拟卸载 → 再挂载」，同步清理会把首帧发起的等待抹掉；
   * 下一拍若已重新挂载则取消。空 scope 是拿不到身份时的共用桶，清它会误伤别页，不清。
   */
  useEffect(() => {
    if (unloadTimerRef.current !== null) {
      clearTimeout(unloadTimerRef.current)
      unloadTimerRef.current = null
    }
    return () => {
      unloadTimerRef.current = setTimeout(() => {
        unloadTimerRef.current = null
        const scope = pageScopeRef.current
        if (scope !== '') sharedLoadingSlot().clear(scope)
      }, 0)
    }
  }, [])
  useEffect(() => {
    if (pageKey !== null || resolveAttempt >= 3) return
    const timer = setTimeout(() => {
      const resolved = pageKeyOf(pageInstance) ?? null
      if (resolved !== null) setPageKey(resolved)
      else setResolveAttempt((attempt) => attempt + 1)
    }, 0)
    return () => clearTimeout(timer)
  }, [pageKey, resolveAttempt, pageInstance])

  return (
    <View className={['mptk-page-shell', dark ? 'mptk-dark' : '', className].filter(Boolean).join(' ')}>
      <KitPageScrollContext.Provider value={onScroll}>
        {/*
         * 宿主渲染在 children 之前：React 的 effect 按子组件顺序执行，
         * 宿主放在后面会让页面首帧的 useEffect 里调 showToast 直接抛「未挂载」。
         * 宿主都是 fixed 覆盖层，绘制顺序由 z-index 决定，不依赖 DOM 次序。
         */}
        <PageKeyContext.Provider value={pageKey}>
          {ownsLifecycle ? <PageLifecycleDriver core={lifecycleEntry.core} host={lifecycleHost} /> : null}
          {bridgeShare ? <PageShareBridge key={shareKey} shareKey={shareKey} fallbackKey={pageScopeRef} /> : null}
          {hosts.map((Host, index) => <Host key={`mptk-command-host-${String(index)}`} />)}
          {getKitConfig().runtime.loading.defaultUi ? <LoadingFollowCount /> : null}
          {navBarProps === null ? null : <NavBar {...navBarProps} />}
          {renderedChildren}
          {items.length === 0 ? null : (
            <FloatingActionGroup position={position}>{items}</FloatingActionGroup>
          )}
        </PageKeyContext.Provider>
      </KitPageScrollContext.Provider>
    </View>
  )
}
