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
import { PageKeyContext, usePageKey } from '../hooks/use-page-context.js'
import { LoadingFollowCount } from './LoadingFollowCount.js'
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
  /**
   * 内置等待角标相对默认位置的额外底部上移量，750 设计稿口径（数值 120 = 120rpx，与自定义 tabBar 同单位），
   * 叠加在安全区 / 默认间距之上。不传（undefined）时用全局 runtime.loading.bottomOffset；显式传 0 覆盖全局为 0。
   * 只影响本页默认 loading 角标（runtime.loading.defaultUi 开启时），不动其它 loading 行为。
   */
  loadingBottomOffset?: number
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

  return (
    <View className={['mptk-page-shell', dark ? 'mptk-dark' : '', className].filter(Boolean).join(' ')}>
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
          {hosts.map((Host, index) => <Host key={`mptk-command-host-${String(index)}`} />)}
          {getKitConfig().runtime.loading.defaultUi
            ? <LoadingFollowCount bottomOffset={loadingBottomOffset} />
            : null}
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
