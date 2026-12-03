import type { NavigateOptions } from '../faces.js'

export type RouteParams = NonNullable<NavigateOptions['params']>
export type RouteAction = 'push' | 'replace' | 'reLaunch' | 'switchTab' | 'back'
export type RedirectMode = 'push' | 'replace' | 'reLaunch'

export interface RouteHookContext {
  action: RouteAction
  to: string
  from: string
  params?: RouteParams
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
  ok: boolean
  action: RouteAction
  to: string
  from: string
  error?: unknown
}

// biome-ignore lint/suspicious/noConfusingVoidType: 钩子允许不写 return（void 表示继续）
export type AfterResult = boolean | void
export type AfterHook = (result: RouteResult) => AfterResult | Promise<AfterResult>

export interface RouteOptions extends NavigateOptions {
  /** 跳过查重，强制新开实例。 */
  force?: boolean
  /** 跳过全部前置守卫，后置仍执行。 */
  skipGuard?: boolean
  /** 跳过全部后置守卫，前置不受影响。 */
  skipAfterGuard?: boolean
  /** 本次追加的前置守卫，排在全局 beforeEach 之后；可传单个或数组。 */
  guard?: BeforeHook | BeforeHook[]
  /** 本次追加的后置守卫，排在全局 afterEach 之后；可传单个或数组。 */
  afterGuard?: AfterHook | AfterHook[]
}

/** 宿主用 declare module 扩充业务跳转方法；标记字段不参与运行。 */
export interface RouteActions {
  readonly __mptkRouteActions?: never
}
