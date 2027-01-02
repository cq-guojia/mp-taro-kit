import type { Result, ResultError } from 'js-utils-depot/result'
import { getFaces } from '../platform/configure.js'
import { getKitConfig } from '../config/kit-config.js'
import type { PageStackEntry } from '../platform/faces.js'
import { clearParams, clearPendingParams, setParams, setPendingParams, takeParams, takePendingParams } from './channel.js'
import {
  beginGuardedNavigation,
  CANCELLED,
  enterDispatch,
  finishNavigation,
  isCurrent,
  MAX_GUARD_DEPTH,
} from './navigation.js'
import { messageOf, routeError, routeFailure, routeSuccess } from './outcome.js'
import { currentStack, findInStack, normalizePath, pagePath, stackDepth, stackPaths } from './stack.js'
import { routerState } from './state.js'
import type {
  AfterHook,
  RouteActions,
  BeforeHook,
  BeforeResult,
  RedirectMode,
  RouteAction,
  RouteGuardDisposer,
  RouteHookContext,
  RouteMeta,
  RouteOutcome,
  RouteParams,
  RouteRedirect,
  RouteResult,
  RouteTarget,
  RouteToOptions,
} from './types.js'
import { absolutePath } from './url.js'

export type {
  AfterHook,
  AfterResult,
  BeforeHook,
  BeforeResult,
  RedirectMode,
  RouteAction,
  RouteGuardDisposer,
  RouteHookContext,
  RouteMeta,
  RouteOutcome,
  RouteParams,
  RouteRedirect,
  RouteResult,
  RouteTarget,
  RouteToOptions,
  RouteActions,
} from './types.js'
interface RunOptions {
  meta?: RouteMeta
  force?: boolean
  skipBefore?: boolean
  skipAfter?: boolean
  before?: BeforeHook | BeforeHook[]
  after?: AfterHook | AfterHook[]
  delta?: number
}

export interface RouterCore {
  to(path: string, params?: RouteParams, options?: RouteToOptions): Promise<Result<RouteOutcome>>
  replace(path: string, params?: RouteParams, options?: RouteToOptions): Promise<Result<RouteOutcome>>
  reLaunch(path: string, params?: RouteParams, options?: Pick<RouteToOptions, 'meta'>): Promise<Result<RouteOutcome>>
  switchTab(
    path: string,
    params?: RouteParams,
    options?: Pick<RouteToOptions, 'meta'>,
  ): Promise<Result<RouteOutcome>>
  back(delta?: number, params?: RouteParams, options?: Pick<RouteToOptions, 'meta'>): Promise<Result<RouteOutcome>>
  navigate(target: RouteTarget): Promise<Result<RouteOutcome>>
  consumeParams(): RouteParams | null
  depth(): number
  stack(): readonly string[]
  beforeEach(fn: BeforeHook): RouteGuardDisposer
  afterEach(fn: AfterHook): RouteGuardDisposer
  extend(actions: Record<string, unknown>): void
}

const MAX_DEPTH = 10
const CORE_METHODS = new Set<keyof RouterCore>([
  'to', 'replace', 'reLaunch', 'switchTab', 'back', 'navigate',
  'consumeParams', 'depth', 'stack', 'beforeEach', 'afterEach', 'extend',
])

function warn(message: string): void {
  if (getKitConfig().runtime.router.warn) console.warn(`[mp-taro-kit/router] ${message}`)
}

function asRedirect(decision: BeforeResult): RouteRedirect | null {
  if (typeof decision === 'string') return { to: decision }
  if (decision !== null && typeof decision === 'object' && 'to' in decision) {
    return decision as RouteRedirect
  }
  return null
}

async function callFaces(
  kind: 'navigateTo' | 'redirectTo' | 'reLaunch',
  path: string,
  params?: RouteParams,
): Promise<boolean> {
  await getFaces()[kind]({ url: absolutePath(path, params) })
  return true
}

/**
 * switchTab 的平台 URL 不能带 query：参数按目标路径暂存，目标页 load / show 时取走。
 * 写入放在平台调用前、失败立即清掉；成功且不带参数时也会清掉该路径旧待取项。
 */
async function callSwitchTab(path: string, params?: RouteParams): Promise<boolean> {
  setPendingParams(path, params)
  try {
    await getFaces().switchTab({ url: absolutePath(path) })
    return true
  } catch (error) {
    clearPendingParams(path)
    throw error
  }
}

async function backBy(step: number, target?: PageStackEntry, params?: RouteParams): Promise<boolean> {
  if (target !== undefined) setParams(target, params)
  try {
    await getFaces().navigateBack(step)
    return true
  } catch (error) {
    if (target !== undefined) clearParams(target)
    throw error
  }
}

async function dispatchPush(path: string, params: RouteParams | undefined, force: boolean): Promise<boolean> {
  const stack = currentStack()
  const index = force ? -1 : findInStack(stack, path)
  if (index >= 0) {
    const target = stack[index]
    if (index === stack.length - 1) return callFaces('redirectTo', path, params)
    return backBy(stack.length - 1 - index, target, params)
  }
  if (stack.length >= MAX_DEPTH) {
    warn(`页面栈已达 ${MAX_DEPTH} 层，to() 降级为替换栈顶：${path}`)
    return callFaces('redirectTo', path, params)
  }
  return callFaces('navigateTo', path, params)
}

async function dispatchReplace(path: string, params: RouteParams | undefined, force: boolean): Promise<boolean> {
  const stack = currentStack()
  const index = force ? -1 : findInStack(stack, path)
  if (index >= 0 && index < stack.length - 1) {
    return backBy(stack.length - 1 - index, stack[index], params)
  }
  return callFaces('redirectTo', path, params)
}

/** 一次跳转的执行结果：`to` 只在回退时回填（前进路径由 run 自己算 finalPath）。 */
interface DispatchOutcome {
  success: boolean
  to?: string
  error?: ResultError
}

async function dispatchBack(delta: number, params?: RouteParams): Promise<DispatchOutcome> {
  const stack = currentStack()
  if (stack.length <= 1) {
    const message = '页面栈仅剩一页，back() 已取消'
    warn(message)
    return { success: false, error: routeError('cancelled', message) }
  }
  const step = Math.max(1, Math.min(delta, stack.length - 1))
  const target = stack[stack.length - 1 - step]
  const success = await backBy(step, target, params)
  return target === undefined ? { success } : { success, to: pagePath(target) }
}

async function dispatchRedirect(mode: RedirectMode | undefined, path: string, params?: RouteParams): Promise<boolean> {
  if (mode === 'push') return dispatchPush(path, params, false)
  if (mode === 'reLaunch') return callFaces('reLaunch', path, params)
  return callFaces('redirectTo', path, params)
}

async function dispatch(
  action: RouteAction,
  path: string,
  params: RouteParams | undefined,
  options: RunOptions,
): Promise<DispatchOutcome> {
  if (action === 'back') return dispatchBack(options.delta ?? 1, params)
  if (action === 'push') return { success: await dispatchPush(path, params, options.force === true) }
  if (action === 'replace') return { success: await dispatchReplace(path, params, options.force === true) }
  if (action === 'reLaunch') return { success: await callFaces('reLaunch', path, params) }
  return { success: await callSwitchTab(path, params) }
}

async function runAfter(result: RouteResult, extra: AfterHook | AfterHook[] = []): Promise<void> {
  const extras = Array.isArray(extra) ? extra : [extra]
  for (const hook of [...routerState().after, ...extras]) {
    try {
      if ((await hook(result)) === false) break
    } catch (error) {
      warn(`afterEach 抛错，后续后置钩子不再执行：${String(error)}`)
      break
    }
  }
}

async function run(
  action: RouteAction,
  path: string,
  params: RouteParams | undefined,
  options: RunOptions,
): Promise<Result<RouteOutcome>> {
  // 未 configure 属开发者契约违例：在取导航票之前抛，
  // 否则会被下面的 catch 吞成失败，宿主看不到修复指引
  getFaces()
  const begun = beginGuardedNavigation()
  if (begun.status === 'busy') {
    const message = '已有跳转在途，本次调用被丢弃'
    warn(message)
    return routeFailure(routeError('busy', message))
  }
  if (begun.status === 'depth') {
    const message = `守卫内跳转嵌套超过上限 ${MAX_GUARD_DEPTH} 层，已中止本次跳转`
    warn(message)
    return routeFailure(routeError('depth', message))
  }
  const ticket = begun.ticket
  let error: ResultError | undefined
  if (action !== 'back' && /[?#]/.test(path)) {
    warn(`path 带查询串或 hash，将被归一化剥离：${path}；参数请放 params`)
  }
  let finalPath = normalizePath(path)
  let from = ''
  const meta = options.meta ?? {}
  try {
    const stack = currentStack()
    const current = stack[stack.length - 1]
    from = current === undefined ? '' : pagePath(current)
    let redirect: RouteRedirect | null = null
    if (options.skipBefore !== true) {
      try {
        const ctx: RouteHookContext = { action, to: finalPath, from, params, meta }
        const extra = options.before === undefined ? [] : Array.isArray(options.before) ? options.before : [options.before]
        const hooks = [...routerState().before, ...extra]
        for (const hook of hooks) {
          // 包一层让同步抛错也变 rejection；race 保证旧 hook 之后 settle 不产生未处理拒绝
          const decision = await Promise.race([(async () => hook(ctx))(), ticket.cancelledPromise])
          if (decision === CANCELLED || !isCurrent(ticket)) {
            return routeFailure(routeError('cancelled', '跳转已被新的导航取代'))
          }
          if (decision === false) {
            return routeFailure(routeError('guard', '前置守卫返回 false，跳转已取消'))
          }
          redirect = asRedirect(decision)
          if (redirect !== null) break
        }
      } catch (guardError) {
        if (!isCurrent(ticket)) {
          return routeFailure(routeError('cancelled', '跳转已被新的导航取代'))
        }
        warn(`前置守卫抛错，跳转已取消：${String(guardError)}`)
        return routeFailure(routeError('guard', messageOf(guardError), guardError))
      }
    }
    if (!enterDispatch(ticket)) {
      return routeFailure(routeError('cancelled', '跳转已被新的导航取代'))
    }
    if (redirect !== null) {
      if (/[?#]/.test(redirect.to)) {
        warn(`重定向 path 带查询串或 hash，将被归一化剥离：${redirect.to}；参数请放 params`)
      }
      finalPath = normalizePath(redirect.to)
      await dispatchRedirect(redirect.mode, finalPath, redirect.params)
    } else {
      const outcome = await dispatch(action, finalPath, params, options)
      // back 的前进路径是空串，最终目标由 dispatchBack 回填，后置钩子才能按 to 记账
      if (outcome.to !== undefined) finalPath = outcome.to
      error = outcome.error
    }
  } catch (caught) {
    error = routeError('platform', messageOf(caught), caught)
  } finally {
    finishNavigation(ticket)
  }
  // 测试复位会在平台调用在飞时取消票；迟到的 settle 不得把旧结果喂给下一用例的 afterEach
  if (ticket.cancelled) {
    return error === undefined
      ? routeSuccess(action, finalPath, from, meta)
      : routeFailure(error)
  }
  if (options.skipAfter !== true) {
    const result: RouteResult = error === undefined
      ? { success: true, action, to: finalPath, from, meta }
      : { success: false, action, to: finalPath, from, meta, error }
    await runAfter(result, options.after)
  }
  return error === undefined
    ? routeSuccess(action, finalPath, from, meta)
    : routeFailure(error)
}

function to(path: string, params?: RouteParams, options?: RouteToOptions): Promise<Result<RouteOutcome>> {
  return run('push', path, params, options ?? {})
}

function replace(path: string, params?: RouteParams, options?: RouteToOptions): Promise<Result<RouteOutcome>> {
  return run('replace', path, params, options ?? {})
}

function relaunch(
  path: string,
  params?: RouteParams,
  options?: Pick<RouteToOptions, 'meta'>,
): Promise<Result<RouteOutcome>> {
  return run('reLaunch', path, params, { meta: options?.meta })
}

function switchTab(
  path: string,
  params?: RouteParams,
  options?: Pick<RouteToOptions, 'meta'>,
): Promise<Result<RouteOutcome>> {
  return run('switchTab', path, params, { meta: options?.meta })
}

function back(
  delta = 1,
  params?: RouteParams,
  options?: Pick<RouteToOptions, 'meta'>,
): Promise<Result<RouteOutcome>> {
  if (typeof delta !== 'number' || !Number.isInteger(delta) || delta < 1) {
    throw new TypeError(`[mp-taro-kit/router] back 的 delta 必须是正整数，收到 ${JSON.stringify(delta)}`)
  }
  return run('back', '', params, { delta, meta: options?.meta })
}

/** 跳转指令归一化后的形态，与 run() 的入参一一对应。 */
interface NavPlan {
  action: RouteAction
  path: string
  params?: RouteParams
  meta?: RouteMeta
  force?: boolean
  delta?: number
}

const NAV_ACTIONS: readonly RouteAction[] = ['push', 'replace', 'reLaunch', 'switchTab', 'back']

/**
 * 把数据驱动的指令校验成一次调用的参数。
 * 配置写错（action 不认识、path 为空或带查询串、delta 非正整数）
 * 当场抛 TypeError：既不能混进 `false`，也不能被 run() 的 catch 吞掉。
 */
function planOf(input: RouteTarget): NavPlan {
  const raw = input as unknown as {
    action?: unknown
    path?: unknown
    params?: unknown
    meta?: RouteMeta
    force?: unknown
    delta?: unknown
  } | null
  if (raw === null || typeof raw !== 'object') {
    throw new TypeError('[mp-taro-kit/router] navigate() 需要 RouteTarget 对象')
  }
  const action = (raw.action ?? 'push') as RouteAction
  if (!NAV_ACTIONS.includes(action)) {
    throw new TypeError(
      `[mp-taro-kit/router] navigate() 收到未知 action ${JSON.stringify(raw.action)}；支持 ${NAV_ACTIONS.join(' / ')}`,
    )
  }
  const params = raw.params as RouteParams | undefined
  if (action === 'back') {
    const delta = raw.delta ?? 1
    if (typeof delta !== 'number' || !Number.isInteger(delta) || delta < 1) {
      throw new TypeError(`[mp-taro-kit/router] back 的 delta 必须是正整数，收到 ${JSON.stringify(raw.delta)}`)
    }
    return { action, path: '', params, meta: raw.meta, force: raw.force === true, delta }
  }
  const path = raw.path
  if (typeof path !== 'string' || path.trim() === '') {
    throw new TypeError(`[mp-taro-kit/router] ${action} 需要非空 path`)
  }
  if (/[?#]/.test(path)) {
    throw new TypeError(`[mp-taro-kit/router] path 不能带查询串或 hash（会被归一化剥掉）：${path}；参数请放 params`)
  }
  return { action, path, params, meta: raw.meta, force: raw.force === true }
}

/**
 * 数据驱动的跳转入口：一份可序列化指令 → 一次等效的一等方法调用。
 * 只做分发，不复制查重、锁、守卫与参数信道；失败语义与 `to` / `replace` 同口径。
 */
async function navigate(target: RouteTarget): Promise<Result<RouteOutcome>> {
  const plan = planOf(target)
  if (plan.force === true && plan.action !== 'push' && plan.action !== 'replace') {
    warn(`force 只对 push / replace 生效，${plan.action} 已忽略`)
  }
  if (plan.action === 'back') return back(plan.delta, plan.params, { meta: plan.meta })
  if (plan.action === 'switchTab') return switchTab(plan.path, plan.params, { meta: plan.meta })
  if (plan.action === 'reLaunch') return relaunch(plan.path, plan.params, { meta: plan.meta })
  const options: RouteToOptions = { meta: plan.meta, force: plan.force }
  return plan.action === 'replace' ? replace(plan.path, plan.params, options) : to(plan.path, plan.params, options)
}

function consumeParams(): RouteParams | null {
  const stack = currentStack()
  const current = stack[stack.length - 1]
  if (current === undefined) return null
  return takeParams(current) ?? takePendingParams(pagePath(current))
}

function beforeEach(fn: BeforeHook): RouteGuardDisposer {
  return registerHook(routerState().before, fn)
}

function afterEach(fn: AfterHook): RouteGuardDisposer {
  return registerHook(routerState().after, fn)
}

/**
 * 注册一条守卫并返回只生效一次的注销函数。
 * 同一函数注册两次就得到两个注销函数，各自摘掉一份；
 * 重复调用同一个注销函数不再动手，避免把另一份同名注册误删。
 */
function registerHook<T>(hooks: T[], fn: T): RouteGuardDisposer {
  hooks.push(fn)
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    const index = hooks.indexOf(fn)
    if (index >= 0) hooks.splice(index, 1)
  }
}

const FORBIDDEN_EXTEND_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function extend(actions: Record<string, unknown>): void {
  const keys = Object.keys(actions)
  for (const key of keys) {
    if (CORE_METHODS.has(key as keyof RouterCore)) {
      throw new Error(`[mp-taro-kit/router] extend() 不允许覆盖核心方法 ${key}`)
    }
    if (FORBIDDEN_EXTEND_KEYS.has(key)) {
      throw new Error(`[mp-taro-kit/router] extend() 不允许注册保留键 ${key}`)
    }
  }
  // 业务扩展方法存在跨副本单例里，由 router 代理读取；写自有属性会命中 __proto__ setter，这里只写 null 原型表。
  const current = routerState()
  for (const key of keys) {
    current.actions[key] = actions[key]
    if (!current.extended.includes(key)) current.extended.push(key)
  }
}

const routerBase = {
  to,
  replace,
  reLaunch: relaunch,
  switchTab,
  back,
  navigate,
  consumeParams,
  depth: stackDepth,
  stack: stackPaths,
  beforeEach,
  afterEach,
  extend,
} as RouterCore & RouteActions

const router = new Proxy(routerBase, {
  get(target, key, receiver) {
    if (typeof key === 'string') {
      const current = routerState()
      if (Object.getOwnPropertyDescriptor(current.actions, key) !== undefined) return current.actions[key]
    }
    return Reflect.get(target, key, receiver)
  },
  has(target, key) {
    if (typeof key === 'string') {
      const current = routerState()
      if (Object.getOwnPropertyDescriptor(current.actions, key) !== undefined) return true
    }
    return Reflect.has(target, key)
  },
  ownKeys(target) {
    const keys = Reflect.ownKeys(target)
    const current = routerState()
    for (const key of Object.keys(current.actions)) {
      if (!keys.includes(key)) keys.push(key)
    }
    return keys
  },
  getOwnPropertyDescriptor(target, key) {
    if (typeof key === 'string') {
      const current = routerState()
      if (Object.getOwnPropertyDescriptor(current.actions, key) !== undefined) {
        return { value: current.actions[key], enumerable: true, writable: true, configurable: true }
      }
    }
    return Reflect.getOwnPropertyDescriptor(target, key)
  },
})

export { router }
export default router
export type { NavigateOptions } from '../platform/faces.js'
