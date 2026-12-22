import type { ResultError } from 'js-utils-depot/result'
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

/** 一次导航成功时的结果数据，与 `Result<RouteOutcome>` 的 `data` 同形。 */
export interface RouteOutcome {
  action: RouteAction
  to: string
  from: string
  meta: RouteMeta
}

export interface RouteResult extends RouteOutcome {
  /** 与 weapp / request 统一：布尔结果一律叫 success。 */
  success: boolean
  /** 失败原因；平台调用失败时 `kind` 为 `'platform'`，`cause` 保留原始错误。 */
  error?: ResultError
}

// biome-ignore lint/suspicious/noConfusingVoidType: 钩子允许不写 return（void 表示继续）
export type AfterResult = boolean | void
export type AfterHook = (result: RouteResult) => AfterResult | Promise<AfterResult>

/** 注销守卫：只摘注册时那一份，重复调用无副作用。 */
export type RouteGuardDisposer = () => void

/**
 * 低层导航选项，供 core/navigateTo 等直接调 faces 的出口使用。
 * 低层与高层共用导航状态机：守卫阶段可取代当前导航直接发送（不跑守卫），
 * 平台调用在飞阶段一律拒绝，不提供跳过状态机的开关。
 */
export interface RouteOptions extends NavigateOptions {}

/** 高层跳转选项；url 与 params 由方法位置参数提供，不在此重复。 */
export interface RouteToOptions extends Omit<RouteOptions, 'url' | 'params'> {
  /** 跳过查重，强制新开实例；不会跳过导航状态机。 */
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

/**
 * 数据驱动的跳转指令：一份可序列化对象对应一次 router 调用，供接口 / 配置下发的场景使用。
 * 字段按 action 分化——`force` 只对 push / replace 有效；`switchTab` 的 params 经参数信道
 * 送达目标页，不进平台 URL；`back` 是相对位移，没有目标页，用 `delta` 表达。
 * 权限、拨号、订阅消息、小程序跳转属业务 / 平台协议，不在此建模。
 */
export type RouteTarget =
  | { action?: 'push' | 'replace'; path: string; params?: RouteParams; meta?: RouteMeta; force?: boolean }
  | { action: 'reLaunch'; path: string; params?: RouteParams; meta?: RouteMeta }
  | { action: 'switchTab'; path: string; params?: RouteParams; meta?: RouteMeta }
  | { action: 'back'; delta?: number; params?: RouteParams; meta?: RouteMeta }
