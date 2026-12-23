import type { ReactNode } from 'react'
import { readAppConfig } from '../utils/app-config.js'
import { createSingleton } from '../utils/singleton.js'

/**
 * 导航栏左侧按钮与回首页策略。
 *
 * 判定只看当前页路由与页面栈，不存跨页状态：同一页每次渲染都重新解析。
 * 解析链：本页配置 → 全局配置 → 注册首页（`entryPagePath ?? pages[0]`）；
 * 任一级算出的目标等于本页就跳过、继续下一级，避免原地反复跳转。
 */

/** 回首页目标；参数只做 URL 编码，库不解析业务含义。 */
export interface NavBarHomeTarget {
  path: string
  params?: Record<string, string | number | boolean | undefined>
}

/** 回首页回调载荷：本页路由、页面栈快照与解析出的目标。 */
export interface NavBarHomePayload {
  route: string
  stack: readonly string[]
  target: NavBarHomeTarget
}

/**
 * 页面级首页配置：同名键覆盖全局；函数返回 `undefined` 表示「这一级不接管」。
 * 只有 `home` 是常用项，其余三项是整体接管的逃生口。
 */
export interface NavBarHomeOptions {
  /** 本页的回首页目标，优先于全局默认。 */
  home?: string | NavBarHomeTarget
  /** 本页是否算根页：`true` 不出左键，`false` 显式要首页键（tabBar 页也出，解析不到目标仍不渲染），`undefined` 走默认。 */
  isRoot?: (route: string, stack: readonly string[]) => boolean | undefined
  /** 按路由动态解析本页首页目标；返回 `null` / `undefined` 继续下一级。 */
  resolveHome?: (route: string) => string | NavBarHomeTarget | null | undefined
  /** 点击首页键的动作；不传走全局，再退回默认 `reLaunch`。 */
  onHome?: (payload: NavBarHomePayload) => void | Promise<void>
  /** 首页键图标；不传走全局，再退回内置图标。 */
  homeIcon?: ReactNode
}

/** 全局策略：app 入口一次注入，页面级同名键在 NavBar 上覆盖。 */
export interface NavBarHomePolicy extends NavBarHomeOptions {
  /** 注册首页；不传时懒读 app 配置（`entryPagePath ?? pages[0]`）。 */
  entryPage?: string | (() => string | undefined)
  /** tabBar 页清单；不传时懒读 app 配置的 `tabBar.list`。 */
  tabPages?: readonly string[] | (() => readonly string[])
}

export interface NavBarLeftResolution {
  action: 'back' | 'home' | 'none'
  target: NavBarHomeTarget | null
}

interface HomeSlot {
  policy: NavBarHomePolicy
}

function slot(): HomeSlot {
  return createSingleton<HomeSlot>('nav-bar-home', () => ({ policy: {} }))
}

/** app 入口一次注入；只存全局默认，页面级覆盖走 NavBar 的 props。 */
export function setNavBarHomePolicy(policy: NavBarHomePolicy = {}): void {
  slot().policy = policy
}

export function getNavBarHomePolicy(): NavBarHomePolicy {
  return slot().policy
}

/** 与 router 的页面栈同口径：去查询串、去首尾斜杠。 */
function normalizeRoute(value: string): string {
  const head = value.split(/[?#]/, 1)[0] ?? ''
  return head.replace(/^\/+/, '').replace(/\/+$/, '')
}

function toTarget(value: string | NavBarHomeTarget | null | undefined): NavBarHomeTarget | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    const path = normalizeRoute(value)
    return path === '' ? null : { path }
  }
  const path = normalizeRoute(value.path)
  return path === '' ? null : { path, params: value.params }
}

function defaultEntryPage(): string | undefined {
  const config = readAppConfig()
  return config?.entryPagePath ?? config?.pages?.[0]
}

function defaultTabPages(): readonly string[] {
  const config = readAppConfig()
  return (config?.tabBar?.list ?? [])
    .map((item) => item.pagePath)
    .filter((path): path is string => typeof path === 'string' && path !== '')
}

/**
 * 显式配置优先；未配时懒读 app 配置。默认策略不依赖 withNavBar：
 * 没有集成注入时也能按注册首页回落，避免直接引 NavBar / 未传 navBar 的应用丢失首页键。
 */
function readEntryPage(policy: NavBarHomePolicy): string | undefined {
  const value = policy.entryPage ?? defaultEntryPage
  if (typeof value !== 'function') return value
  try {
    return value()
  } catch (error) {
    warn('entryPage 读取失败，按无注册首页处理：', error)
    return undefined
  }
}

function readTabPages(policy: NavBarHomePolicy): readonly string[] {
  const value = policy.tabPages ?? defaultTabPages
  if (typeof value !== 'function') return value
  try {
    return value()
  } catch (error) {
    warn('tabPages 读取失败，按无 tabBar 清单处理：', error)
    return []
  }
}

function warn(message: string, error: unknown): void {
  console.warn(`[mp-taro-kit/nav-bar] ${message}`, error)
}

/** 单级候选：回调抛错只跳过这一级，不把整条导航栏渲染带崩。 */
function readTarget(source: () => string | NavBarHomeTarget | null | undefined): NavBarHomeTarget | null {
  try {
    return toTarget(source())
  } catch (error) {
    warn('首页解析回调抛错，已跳过该级：', error)
    return null
  }
}

function readRoot(
  fn: ((route: string, stack: readonly string[]) => boolean | undefined) | undefined,
  route: string,
  stack: readonly string[],
): boolean | undefined {
  if (fn === undefined) return undefined
  try {
    return fn(route, stack)
  } catch (error) {
    warn('isRoot 回调抛错，已按默认处理：', error)
    return undefined
  }
}

/** 解析本页的回首页目标；解析不到返回 `null`。 */
export function resolveHomeTarget(
  route: string,
  page: NavBarHomeOptions | undefined,
  policy: NavBarHomePolicy,
): NavBarHomeTarget | null {
  // 入口统一归一化：公开 API 可能收到带前导斜杠或查询串的路径，自比较与 tab 判断都靠它。
  const current = normalizeRoute(route)
  // 按优先级惰性求值：前一级命中就不跑后一级的回调。
  const sources = [
    () => page?.resolveHome?.(current),
    () => page?.home,
    () => policy.resolveHome?.(current),
    () => policy.home,
    () => readEntryPage(policy),
  ]
  for (const source of sources) {
    const target = readTarget(source)
    if (target === null || target.path === current) continue
    return target
  }
  return null
}

/**
 * 左侧按钮判定：栈深 > 1 一律返回；栈深 1 时先问 `isRoot`，
 * 没人接管就按「本页是首页目标 / tabBar 页 / 解析不到目标 → 不渲染，否则回首页」。
 * 栈读不到（空数组）按未知处理、不渲染——不能凭猜测给一个点了会抛错的按钮。
 */
export function resolveNavBarLeft(input: {
  route: string
  stack: readonly string[]
  page?: NavBarHomeOptions
  policy?: NavBarHomePolicy
}): NavBarLeftResolution {
  const { stack, page } = input
  const policy = input.policy ?? getNavBarHomePolicy()
  const route = normalizeRoute(input.route)
  if (stack.length === 0) return { action: 'none', target: null }
  if (stack.length > 1) return { action: 'back', target: null }

  // 先判身份：根页 / tabBar 页不必解析目标，也就不跑页面的 resolveHome 回调。
  const root = readRoot(page?.isRoot, route, stack) ?? readRoot(policy.isRoot, route, stack)
  if (root === true) return { action: 'none', target: null }
  if (root === undefined && readTabPages(policy).some((tab) => normalizeRoute(tab) === route)) {
    return { action: 'none', target: null }
  }
  const target = resolveHomeTarget(route, page, policy)
  return target === null ? { action: 'none', target: null } : { action: 'home', target }
}
