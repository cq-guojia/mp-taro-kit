import { View, Text } from '@tarojs/components'
import { useDidShow } from '@tarojs/taro'
import { useReducer, type ReactNode } from 'react'
import router from '../router/index.js'
import { Icon } from '../icon/Icon.js'
import { getNavBarHomePolicy, resolveNavBarLeft, type NavBarHomeOptions } from './home.js'

export interface NavBarMenuButton {
  /** 胶囊按钮顶部相对屏幕顶部的距离（px） */
  top: number
  /** 胶囊按钮高度（px） */
  height: number
}

export interface NavBarProps extends NavBarHomeOptions {
  title?: string
  /** 标题前的内容（通常是项目 logo），由调用方注入 */
  titleIcon?: ReactNode
  /** 状态栏高度（px），由调用方从平台取 */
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
  /** 返回按钮内容，默认是 `common.base:move-left` 图标（`size="md"`）；调用方可换成其他节点 */
  backIcon?: ReactNode
  onBack?: () => void
  className?: string
}

const EMPTY_STACK: readonly string[] = []

/** 栈读不到（未 configure / 非页面环境）按空栈处理，交给判定降级为不渲染。 */
function readStack(): readonly string[] {
  try {
    return router.stack()
  } catch {
    return EMPTY_STACK
  }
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

/**
 * 自定义导航栏：Skyline 页面 `navigationStyle: custom` 时替代原生导航条。
 * 尺寸对齐微信原生（内容区 44px、标题 17px），内容区高度 = 胶囊高 + 上下对称留白。
 * 状态栏与胶囊几何由调用方注入；左侧按钮按页面栈与回首页策略自动判断，
 * 策略默认值来自 createKitApp 的 `navBar`，页面级同名 props 覆盖；页面重新显示时重算。
 * 不使用 Skyline 命中不可靠的 fixed。
 */
export function NavBar({
  title,
  titleIcon,
  statusBarHeight,
  menuButton,
  showBack,
  backIcon,
  onBack,
  className,
  home,
  isRoot,
  resolveHome,
  onHome,
  homeIcon,
}: NavBarProps) {
  const gap = Math.max(menuButton.top - statusBarHeight, 0)
  const contentHeight = menuButton.height + gap * 2
  const names = ['mptk-navbar', className].filter(Boolean)

  // 页面栈是全局视图：隐藏页重渲染会读到别的栈顶，重新显示时必须再算一次。
  const [, refreshOnShow] = useReducer((tick: number) => tick + 1, 0)
  useDidShow(refreshOnShow)

  // 显式 showBack 时不跑自动判定：不读页面栈、不触发 isRoot / resolveHome 回调。
  const auto = showBack === undefined
    ? (() => {
        const stack = readStack()
        const route = stack.length === 0 ? '' : stack[stack.length - 1] ?? ''
        return {
          stack,
          route,
          ...resolveNavBarLeft({
            route,
            stack,
            page: { home, isRoot, resolveHome, onHome, homeIcon },
            policy: getNavBarHomePolicy(),
          }),
        }
      })()
    : null
  const stack = auto?.stack ?? EMPTY_STACK
  const route = auto?.route ?? ''
  const policy = getNavBarHomePolicy()
  const action = showBack === true ? 'back' : showBack === false ? 'none' : (auto?.action ?? 'none')
  const target = auto?.target ?? null
  const homeHandler = onHome ?? policy.onHome
  const homeNode = homeIcon ?? policy.homeIcon ?? <Icon name="common.base:home" size="md" />

  const handleLeft = (): void => {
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

  return (
    <View className={names.join(' ')} style={{ paddingTop: `${statusBarHeight}px` }}>
      <View className="mptk-navbar__content" style={{ height: `${contentHeight}px` }}>
        {action === 'none' ? null : (
          <View className="mptk-navbar__back" onClick={handleLeft}>
            {action === 'back'
              ? backIcon ?? <Icon name="common.base:move-left" size="md" />
              : <View className="mptk-navbar__back-icon">{homeNode}</View>}
          </View>
        )}
        {titleIcon === undefined ? null : <View className="mptk-navbar__icon">{titleIcon}</View>}
        {title === undefined ? null : <Text className="mptk-navbar__title">{title}</Text>}
      </View>
    </View>
  )
}
