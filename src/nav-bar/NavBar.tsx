import { View, Text } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useReducer, useRef, type CSSProperties, type ReactNode } from 'react'
import router from '../router/index.js'
import { Icon } from '../icon/Icon.js'
import { getNavBarHomePolicy, resolveNavBarLeft } from './home.js'
import {
  getNavBarPresets,
  resolveNavBarExtraHeight,
  resolveNavBarProps as resolvePresetNavBarProps,
  type NavBarPreset,
  type NavBarPresetName,
  type NavBarScrollFadeMode,
  type NavBarSlot,
  type NavBarSlotContext,
} from './preset.js'

export interface NavBarMenuButton {
  /** 胶囊按钮顶部相对屏幕顶部的距离（px） */
  top: number
  /** 胶囊按钮高度（px） */
  height: number
  /** 胶囊按钮左侧相对屏幕左边的距离（px），平台提供时透传 */
  left?: number
  /** 胶囊按钮宽度（px），平台提供时透传 */
  width?: number
}

export interface NavBarProps extends Omit<NavBarPreset, 'extends'> {
  /** 档案名；先展开档案再按本 props 覆盖（KitPage 已解析过的产物不再携带） */
  preset?: NavBarPresetName
  /** 分层渲染视图：single 独立使用；base / scrolled 供滚动渐显双态层使用 */
  variant?: 'single' | 'base' | 'scrolled'
  /** 渐显托管模式：背景与底线统一由原生 #mptk-header-bg 承担，NavBar 自身透明且不画底线 */
  managedBg?: boolean
  statusBarHeight: number
  /** 右上胶囊按钮几何信息，由调用方从平台取 */
  menuButton: NavBarMenuButton
  /**
   * 左侧按钮三态：不传 = 按页面栈自动判断（有上一页返回；根页 / tabBar 页不渲染，其余有可回目标才出首页键，没有目标也不渲染）；
   * `true` = 强制返回（栈深 1 也照出，`router.back()` 会自行取消，根页要返回请给 `onBack`）；
   * `false` = 不渲染。手动压掉自动判断时才传，此时不读页面栈、不跑 `isRoot` / `resolveHome`。
   * 自动返回且没给 `onBack` 时走 `router.back()`。
   */
  showBack?: boolean
  /** 双击回顶的计时共享 ref：`KitPage` 的 `scrollFade` 双层 NavBar 共用一份，独立使用无需传。 */
  backToTopTapRef?: { current: number | null }
}

const EMPTY_STACK: readonly string[] = []
const CAPSULE_FALLBACK_INSET = 104
const CAPSULE_FALLBACK_MARGIN = 16
/** 两次点击间隔小于该值（ms）才算双击回顶，与 Motion Press / Scale 双击窗口同口径。 */
const NAV_BAR_DOUBLE_TAP_MS = 300

/** 栈读不到（未 configure / 非页面环境）按空栈处理，交给判定降级为不渲染。 */
function readStack(): readonly string[] {
  try {
    return router.stack()
  } catch {
    return EMPTY_STACK
  }
}

function readWindowWidth(): number {
  try {
    const width = Taro.getWindowInfo?.()?.windowWidth
    return typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 0
  } catch {
    return 0
  }
}

type NavBarAutoLeft = {
  stack: readonly string[]
  route: string
  action: 'back' | 'home' | 'none'
  target: ReturnType<typeof resolveNavBarLeft>['target']
}

/** 左键自动判定：NavBar 渲染与 KitPage 首屏可见性判定共用同一份解析，避免两处口径漂移。 */
function resolveAutoLeft(props: NavBarProps): NavBarAutoLeft {
  const stack = readStack()
  const route = stack.length === 0 ? '' : stack[stack.length - 1] ?? ''
  return {
    stack,
    route,
    ...resolveNavBarLeft({
      route,
      stack,
      page: {
        home: props.home,
        isRoot: props.isRoot,
        resolveHome: props.resolveHome,
        onHome: props.onHome,
        homeIcon: props.homeIcon,
      },
      policy: getNavBarHomePolicy(),
    }),
  }
}

function hasSlotContent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== ''
}

function scrollFadeModeOf(scrollFade: NavBarProps['scrollFade']): NavBarScrollFadeMode | undefined {
  if (typeof scrollFade === 'object' && scrollFade !== null) return scrollFade.mode ?? 'overlay'
  if (scrollFade === true) return 'overlay'
  return undefined
}

/**
 * 首屏（scrollTop = 0）顶部是否会展示出可见的导航栏内容。
 * scrollFade 首屏只看 base 层（透明背景不算展示）；槽位函数按已提供计，无法预判返回值的视为可见。
 */
export function isNavBarVisibleAtTop(
  inputProps: NavBarProps,
  options?: { scrollFade?: boolean },
): boolean {
  const props = inputProps.preset !== undefined
    ? resolvePresetNavBarProps(inputProps, getNavBarPresets())
    : inputProps
  const baseLayer = options?.scrollFade
    ?? (props.scrollFade !== undefined && props.scrollFade !== false)
  const fadeMode = scrollFadeModeOf(props.scrollFade)
  let leftVisible: boolean
  if (props.left !== undefined) {
    leftVisible = hasSlotContent(props.left)
  } else if (props.showBack === false) {
    leftVisible = false
  } else if (props.showBack === true) {
    leftVisible = true
  } else {
    leftVisible = resolveAutoLeft(props).action !== 'none'
  }
  let centerVisible: boolean
  if (props.center !== undefined && props.center !== null) {
    centerVisible = hasSlotContent(props.center)
  } else {
    const hideBaseDefaultTitle = baseLayer && fadeMode === 'overlay' && props.scrolledTitle === undefined
    centerVisible = !hideBaseDefaultTitle && (hasSlotContent(props.title) || hasSlotContent(props.titleIcon))
  }
  const rightVisible = props.right !== undefined
    && props.right !== null
    && hasSlotContent(props.right)
  return leftVisible || centerVisible || rightVisible
}

/**
 * 导航栏双击回顶判定（单一真源）：`NavBar` 自身点击与 `KitPage` 接收 `MotionScroll` 原生透明穿透
 * 的 `onHeadertap` 共用同一份 `tapAtRef` 与 `< 300ms` 窗口。
 */
export function triggerNavBarDoubleTap(
  tapAtRef: { current: number | null },
  options: { enableBackToTop?: boolean; onBackToTop?: () => void },
): void {
  if (options.enableBackToTop === false || options.onBackToTop === undefined) return
  const now = Date.now()
  const last = tapAtRef.current
  if (last !== null && now - last < NAV_BAR_DOUBLE_TAP_MS) {
    tapAtRef.current = null
    invokeCallback('onBackToTop', options.onBackToTop)
    return
  }
  tapAtRef.current = now
}

/** 消费方回调抛错只告警：导航栏不该因为一次回调失败白屏。 */
function invokeCallback(label: string, fn: () => void | Promise<void>): void {
  const report = (error: unknown): void => {
    console.warn(`[mp-taro-kit/nav-bar] ${label} 回调抛错：`, error)
  }
  // 同步抛与异步 reject 都收口；返回的 Promise 一律吞掉，不留未处理拒绝。
  try {
    void Promise.resolve(fn()).catch(report)
  } catch (error) {
    report(error)
  }
}

/** 默认导航动作兜底：`run` 是 async，未 configure 的契约错会变成 rejected promise，必须 catch。 */
function reportNavError(action: string): (error: unknown) => void {
  return (error) => {
    console.warn(`[mp-taro-kit/nav-bar] ${action}失败：`, error)
  }
}

/** 导航 Result 的失败兜底：只有平台路由调用失败（`kind: 'platform'`）才告警，其余失败分类静默。 */
function reportNavFailure(action: string, result: Awaited<ReturnType<typeof router.back>>): void {
  if (result.success || result.error.kind !== 'platform') return
  console.warn(`[mp-taro-kit/nav-bar] ${action}失败：`, result.error.cause ?? result.error.message)
}

function renderSlot(slot: NavBarSlot, ctx: NavBarSlotContext): ReactNode {
  if (typeof slot !== 'function') return slot
  try {
    return slot(ctx)
  } catch (error) {
    console.warn('[mp-taro-kit/nav-bar] 槽位渲染函数抛错：', error)
    return null
  }
}

function noop(): void {}

function renderTitle(title: ReactNode): ReactNode {
  if (title === undefined || title === null) return null
  if (typeof title === 'string' || typeof title === 'number') {
    // 双端单行截断：Skyline 走原生 overflow="ellipsis" + maxLines={1}，WebView 走 CSS text-overflow。
    return (
      <Text className="mptk-navbar__title" overflow="ellipsis" maxLines={1}>
        {title}
      </Text>
    )
  }
  return title
}

/**
 * 自定义导航栏：Skyline 页面 `navigationStyle: custom` 时替代原生导航条。
 * 尺寸对齐微信原生（内容区 44px、标题 17px），内容区高度 = 胶囊高 + 上下对称留白。
 * 状态栏与胶囊几何由调用方注入；左侧按钮按页面栈与回首页策略自动判断，
 * 策略默认值来自 createKitApp 的 `navBar`，页面级同名 props 覆盖；页面重新显示时重算。
 * 不使用 Skyline 命中不可靠的 fixed。
 * `extraHeight` 让内容区在胶囊行基准之下向下加高：内置返回键 / 首页键 / 默认标题仍锁胶囊行，
 * 自定义槽位占满整高；overlay 模式下 scrolled 层只渲染显式 `scrolledCenter`，不会自动沿用 `center`。
 */
export function NavBar(inputProps: NavBarProps) {
  const props = inputProps.preset !== undefined
    ? resolvePresetNavBarProps(inputProps, getNavBarPresets())
    : inputProps
  const {
    title,
    titleIcon,
    align = 'center',
    left,
    center,
    right,
    scrolledTitle,
    scrolledLeft,
    scrolledCenter,
    scrolledRight,
    immersed,
    scrollFade,
    extraHeight,
    variant = 'single',
    managedBg,
    statusBarHeight,
    menuButton,
    showBack,
    backIcon,
    onBack,
    enableBackToTop = true,
    onBackToTop,
    backToTopTapRef,
    className,
    onHome,
    homeIcon,
  } = props
  const gap = Math.max(menuButton.top - statusBarHeight, 0)
  const baseContentHeight = menuButton.height + gap * 2
  const safeExtraHeight = resolveNavBarExtraHeight(extraHeight)
  const contentHeight = baseContentHeight + safeExtraHeight
  const totalHeight = statusBarHeight + contentHeight
  const isScrolled = variant === 'scrolled'
  const fadeMode: NavBarScrollFadeMode | undefined = typeof scrollFade === 'object' && scrollFade !== null
    ? (scrollFade.mode ?? 'overlay')
    : scrollFade === true
      ? 'overlay'
      : undefined
  const overlayScrolled = isScrolled && fadeMode === 'overlay'
  const transparent = managedBg === true || variant === 'base' || (variant === 'single' && immersed === true)
  const border = managedBg !== true
    && variant !== 'base'
    && typeof scrollFade === 'object'
    && scrollFade !== null
    && scrollFade.borderBottom === true
  const names = [
    'mptk-navbar',
    `mptk-navbar--align-${align}`,
    transparent ? 'mptk-navbar--transparent' : '',
    border ? 'mptk-navbar--border' : '',
    className,
  ].filter(Boolean)

  // overlay 的 scrolled 层只渲染显式 scrolled* 槽与标题，没有槽位消费上下文时不读栈、不跑首页判定。
  const skipAuto = overlayScrolled
    && scrolledLeft === undefined
    && scrolledRight === undefined
    && scrolledCenter === undefined

  // 页面栈是全局视图：隐藏页重渲染会读到别的栈顶，重新显示时必须再算一次。
  const [, refreshOnShow] = useReducer((tick: number) => tick + 1, 0)
  useDidShow(skipAuto ? noop : refreshOnShow)

  // 显式 showBack 时不跑自动判定：不读页面栈、不触发 isRoot / resolveHome 回调。
  const auto = showBack === undefined && !skipAuto ? resolveAutoLeft(props) : null
  const stack = auto?.stack ?? EMPTY_STACK
  const route = auto?.route ?? ''
  const policy = getNavBarHomePolicy()
  const action = showBack === true ? 'back' : showBack === false ? 'none' : (auto?.action ?? 'none')
  const target = auto?.target ?? null
  const homeHandler = onHome ?? policy.onHome
  const homeNode = homeIcon ?? policy.homeIcon ?? <Icon name="common.base:home" size="md" />
  const windowWidth = readWindowWidth()
  const capsuleLeft = typeof menuButton.left === 'number' && Number.isFinite(menuButton.left) && menuButton.left > 0
    ? menuButton.left
    : 0
  const capsuleWidth = typeof menuButton.width === 'number' && Number.isFinite(menuButton.width) && menuButton.width > 0
    ? menuButton.width
    : 0
  const capsuleInset = windowWidth > 0 && capsuleLeft > 0
    ? windowWidth - capsuleLeft
    : capsuleWidth > 0
      ? capsuleWidth + CAPSULE_FALLBACK_MARGIN
      : CAPSULE_FALLBACK_INSET
  const availableWidth = capsuleLeft > 0
    ? Math.max(0, capsuleLeft)
    : windowWidth > 0
      ? Math.max(0, windowWidth - CAPSULE_FALLBACK_INSET)
      : 0
  // 双击回顶：导航栏本身计数；内置返回/首页键先调用本函数停止冒泡并重置计时，
  // 保证按钮双击不误触回顶、也不会和按钮外的一次点击拼成双击。
  // left / center / right 自定义槽位容器都不整块阻断（空白区域照常回顶）；槽内按钮用 ctx.suppressBackToTopTap 排除。
  const internalTapAtRef = useRef<number | null>(null)
  const lastNavTapAtRef = backToTopTapRef ?? internalTapAtRef
  const suppressNavTap = (event?: { stopPropagation?: () => void }): void => {
    lastNavTapAtRef.current = null
    event?.stopPropagation?.()
  }
  const slotCtx: NavBarSlotContext = {
    statusBarHeight,
    navbarHeight: contentHeight,
    totalHeight,
    menuButton,
    availableWidth,
    route,
    stack,
    leftAction: action,
    scrolled: isScrolled,
    suppressBackToTopTap: suppressNavTap,
  }
  const effectiveLeft = isScrolled
    ? (scrolledLeft !== undefined ? scrolledLeft : overlayScrolled ? null : left)
    : left
  const effectiveCenter = isScrolled
    ? (scrolledCenter !== undefined ? scrolledCenter : overlayScrolled ? undefined : center)
    : center
  const effectiveRight = isScrolled
    ? (scrolledRight !== undefined ? scrolledRight : overlayScrolled ? null : right)
    : right
  const effectiveTitle = isScrolled && scrolledTitle !== undefined
    ? scrolledTitle
    : overlayScrolled && center !== undefined && center !== null
      ? undefined
      : title
  const effectiveTitleIcon = isScrolled && scrolledTitle !== undefined
    ? undefined
    : overlayScrolled && center !== undefined && center !== null
      ? undefined
      : titleIcon
  const hideBaseDefaultTitle = variant === 'base' && fadeMode === 'overlay' && scrolledTitle === undefined
  const hasCenterSlot = effectiveCenter !== undefined && effectiveCenter !== null
  const hasRightSlot = effectiveRight !== undefined && effectiveRight !== null
  const hasRight = hasRightSlot
  const rightStyle: CSSProperties | undefined = !hasRight
    ? undefined
    : align === 'center'
      ? { right: `${String(capsuleInset)}px` }
      : { paddingRight: `${String(capsuleInset)}px` }
  const centerStyle: CSSProperties = align === 'center'
    ? { marginLeft: `${String(capsuleInset)}px`, marginRight: `${String(capsuleInset)}px` }
    : hasRight
      ? {}
      : { paddingRight: `${String(capsuleInset)}px` }
  // 加高只在底部扩展：内置返回键与默认标题锁回胶囊行，自定义槽位占满整高；
  // 未加高（extraHeight 缺省 / 0）时不注入任何内联样式，与现状一像素不差。
  const builtinRowStyle: CSSProperties | undefined = safeExtraHeight > 0
    ? { height: `${String(baseContentHeight)}px`, bottom: 'auto', alignSelf: 'flex-start' }
    : undefined
  const slotStretchStyle: CSSProperties | undefined = safeExtraHeight > 0
    ? { alignSelf: 'stretch' }
    : undefined
  const centerIsBuiltin = effectiveCenter === undefined || effectiveCenter === null

  const handleNavBarTap = (): void => {
    triggerNavBarDoubleTap(lastNavTapAtRef, { enableBackToTop, onBackToTop })
  }

  const handleLeft = (event?: { stopPropagation?: () => void }): void => {
    suppressNavTap(event)
    if (action === 'back') {
      if (onBack !== undefined) {
        invokeCallback('onBack', onBack)
        return
      }
      void router.back()
        .then((result) => reportNavFailure('返回', result))
        .catch(reportNavError('返回'))
      return
    }
    if (action !== 'home' || target === null) return
    if (homeHandler === undefined) {
      void router.reLaunch(target.path, target.params)
        .then((result) => reportNavFailure('回首页', result))
        .catch(reportNavError('回首页'))
      return
    }
    invokeCallback('onHome', () => homeHandler({ route, stack, target }))
  }

  const leftNode = effectiveLeft === null
    ? null
    : effectiveLeft !== undefined
      ? <View className="mptk-navbar__left" style={slotStretchStyle}>{renderSlot(effectiveLeft, slotCtx)}</View>
      : action === 'none'
        ? null
        : (
            <View className="mptk-navbar__back" style={builtinRowStyle} onClick={handleLeft}>
              {action === 'back'
                ? backIcon ?? <Icon name="common.base:move-left" size="md" />
                : <View className="mptk-navbar__back-icon">{homeNode}</View>}
            </View>
          )

  return (
    <View className={names.join(' ')} style={{ paddingTop: `${statusBarHeight}px` }} onClick={handleNavBarTap}>
      <View className="mptk-navbar__content" style={{ height: `${contentHeight}px` }}>
        {leftNode}
        <View
          className="mptk-navbar__center"
          style={centerIsBuiltin ? { ...centerStyle, ...builtinRowStyle } : { ...centerStyle, ...slotStretchStyle }}
        >
          {hasCenterSlot
            ? renderSlot(effectiveCenter, slotCtx)
            : hideBaseDefaultTitle
              ? null
              : (
                  <>
                    {effectiveTitleIcon === undefined ? null : <View className="mptk-navbar__icon">{effectiveTitleIcon}</View>}
                    {renderTitle(effectiveTitle)}
                  </>
                )}
        </View>
        {hasRight ? (
          <View className="mptk-navbar__right" style={{ ...rightStyle, ...slotStretchStyle }}>
            {renderSlot(effectiveRight, slotCtx)}
          </View>
        ) : null}
      </View>
    </View>
  )
}
