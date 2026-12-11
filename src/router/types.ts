import type { NavigateOptions } from '../platform/faces.js'

export type RouteParams = NonNullable<NavigateOptions['params']>
export type RouteAction = 'push' | 'replace' | 'reLaunch' | 'switchTab' | 'back'
export type RedirectMode = 'push' | 'replace' | 'reLaunch'

/** 宿主用 declare module 扩充业务元数据；不扩充时也能直接传任意字段。 */
export interface RouteMeta extends Record<string | number | symbol, unknown> {}

export interface RouteHookContext {
  action: RouteAction
  to: string
  from: string
  params?: RouteParams
  meta: RouteMeta
}

export interface RouteRedirect {
  to: string
  params?: RouteParams
  mode?: RedirectMode
}

// biome-ignore lint/suspicious/noConfusingVoidType: 钩子允许不写 return（void 表示继续）
export type BeforeResult = boolean | void | string | RouteRedirect
export type BeforeHook = (ctx: RouteHookContext) => BeforeResult | Promise<BeforeResult>

export interface RouteResult {
  /** 与 weapp / request 统一：布尔结果一律叫 success。 */
  success: boolean
  action: RouteAction
  to: string
  from: string
  meta: RouteMeta
  error?: unknown
}

// biome-ignore lint/suspicious/noConfusingVoidType: 钩子允许不写 return（void 表示继续）
export type AfterResult = boolean | void
export type AfterHook = (result: RouteResult) => AfterResult | Promise<AfterResult>

/** 低层导航选项，供 core/navigateTo 等直接调 faces 的出口使用；低层一律抢锁，不提供跳过锁的开关。 */
export interface RouteOptions extends NavigateOptions {}

/** 高层跳转选项；url 与 params 由方法位置参数提供，不在此重复。 */
export interface RouteToOptions extends Omit<RouteOptions, 'url' | 'params'> {
  /** 跳过查重，强制新开实例；不会跳过在途锁。 */
  force?: boolean
  /** 传给钩子的元数据；不进 URL、不进目标页参数。 */
  meta?: RouteMeta
  /** 跳过全部前置守卫，后置仍执行。 */
  skipBefore?: boolean
  /** 跳过全部后置守卫，前置不受影响。 */
  skipAfter?: boolean
  /** 本次追加的前置守卫，排在全局 beforeEach 之后；可传单个或数组。 */
  before?: BeforeHook | BeforeHook[]
  /** 本次追加的后置守卫，排在全局 afterEach 之后；可传单个或数组。 */
  after?: AfterHook | AfterHook[]
}

/** 宿主用 declare module 扩充业务跳转方法；标记字段不参与运行。 */
export interface RouteActions {
  readonly __mptkRouteActions?: never
}
