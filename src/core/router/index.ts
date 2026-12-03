import { createSingleton } from '../../runtime/singleton.js'
import { getConfig, getFaces } from '../configure.js'
import type { PageStackEntry } from '../faces.js'
import { clearParams, setParams, takeParams } from './channel.js'
import { acquireRouteLock, releaseRouteLock } from './lock.js'
import { currentStack, findInStack, normalizePath, pagePath, stackDepth, stackPaths } from './stack.js'
import type {
  AfterHook,
  RouteActions,
  BeforeHook,
  BeforeResult,
  RedirectMode,
  RouteAction,
  RouteHookContext,
  RouteMeta,
  RouteParams,
  RouteRedirect,
  RouteResult,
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
  RouteHookContext,
  RouteMeta,
  RouteOptions,
  RouteParams,
  RouteRedirect,
  RouteResult,
  RouteToOptions,
  RouteActions,
} from './types.js'
export {
  navigateTo,
  redirectTo,
  switchTab,
  reLaunch,
  navigateBack,
} from './low-level.js'
export { buildUrl } from './url.js'

interface RouterState {
  before: BeforeHook[]
  after: AfterHook[]
  extended: string[]
}

interface RunOptions {
  meta?: RouteMeta
  force?: boolean
  skipGuard?: boolean
  skipAfterGuard?: boolean
  guard?: BeforeHook | BeforeHook[]
  afterGuard?: AfterHook | AfterHook[]
  delta?: number
}

export interface RouterCore {
  to(path: string, params?: RouteParams, options?: RouteToOptions): Promise<boolean>
  replace(path: string, params?: RouteParams, options?: RouteToOptions): Promise<boolean>
  reLaunch(path: string, params?: RouteParams, options?: Pick<RouteToOptions, 'meta'>): Promise<boolean>
  switchTab(path: string, options?: Pick<RouteToOptions, 'meta'>): Promise<boolean>
  back(delta?: number, params?: RouteParams, options?: Pick<RouteToOptions, 'meta'>): Promise<boolean>
  consumeParams(): RouteParams | null
  depth(): number
  stack(): readonly string[]
  beforeEach(fn: BeforeHook): void
  afterEach(fn: AfterHook): void
  extend(actions: Record<string, unknown>): void
}

const MAX_DEPTH = 10
const CORE_METHODS = new Set<keyof RouterCore>([
  'to', 'replace', 'reLaunch', 'switchTab', 'back',
  'consumeParams', 'depth', 'stack', 'beforeEach', 'afterEach', 'extend',
])

function state(): RouterState {
  return createSingleton<RouterState>('core/router-hooks', () => ({ before: [], after: [], extended: [] }))
}

function warn(message: string): void {
  if (getConfig().debug) console.warn(`[mp-taro-kit/router] ${message}`)
}

function asRedirect(decision: BeforeResult): RouteRedirect | null {
  if (typeof decision === 'string') return { to: decision }
  if (decision !== null && typeof decision === 'object' && 'to' in decision) {
    return decision as RouteRedirect
  }
  return null
}

async function callFaces(
  kind: 'navigateTo' | 'redirectTo' | 'reLaunch' | 'switchTab',
  path: string,
  params?: RouteParams,
): Promise<boolean> {
  await getFaces()[kind]({ url: absolutePath(path, params) })
  return true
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

async function dispatchBack(delta: number, params?: RouteParams): Promise<boolean> {
  const stack = currentStack()
  if (stack.length <= 1) {
    warn('页面栈仅剩一页，back() 已取消')
    return false
  }
  const step = Math.max(1, Math.min(delta, stack.length - 1))
  return backBy(step, stack[stack.length - 1 - step], params)
}

async function dispatchRedirect(mode: RedirectMode | undefined, path: string, params?: RouteParams): Promise<boolean> {
  if (mode === 'push') return callFaces('navigateTo', path, params)
  if (mode === 'reLaunch') return callFaces('reLaunch', path, params)
  return callFaces('redirectTo', path, params)
}

async function dispatch(
  action: RouteAction,
  path: string,
  params: RouteParams | undefined,
  options: RunOptions,
): Promise<boolean> {
  if (action === 'push') return dispatchPush(path, params, options.force === true)
  if (action === 'replace') return dispatchReplace(path, params, options.force === true)
  if (action === 'reLaunch') return callFaces('reLaunch', path, params)
  if (action === 'switchTab') return callFaces('switchTab', path)
  return dispatchBack(options.delta ?? 1, params)
}

async function runAfter(result: RouteResult, extra: AfterHook | AfterHook[] = []): Promise<void> {
  const extras = Array.isArray(extra) ? extra : [extra]
  for (const hook of [...state().after, ...extras]) {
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
): Promise<boolean> {
  if (!acquireRouteLock()) return false
  let ok = false
  let error: unknown
  let finalPath = normalizePath(path)
  let from = ''
  const meta = options.meta ?? {}
  try {
    const stack = currentStack()
    const current = stack[stack.length - 1]
    from = current === undefined ? '' : pagePath(current)
    let redirect: RouteRedirect | null = null
    if (options.skipGuard !== true) {
      try {
        const ctx: RouteHookContext = { action, to: finalPath, from, params, meta }
        const extra = options.guard === undefined ? [] : Array.isArray(options.guard) ? options.guard : [options.guard]
        const hooks = [...state().before, ...extra]
        for (const hook of hooks) {
          const decision: BeforeResult = await hook(ctx)
          if (decision === false) return false
          redirect = asRedirect(decision)
          if (redirect !== null) break
        }
      } catch (guardError) {
        warn(`前置守卫抛错，跳转已取消：${String(guardError)}`)
        return false
      }
    }
    if (redirect !== null) {
      finalPath = normalizePath(redirect.to)
      ok = await dispatchRedirect(redirect.mode, finalPath, redirect.params)
    } else {
      ok = await dispatch(action, finalPath, params, options)
    }
  } catch (caught) {
    error = caught
    ok = false
  } finally {
    releaseRouteLock()
  }
  if (options.skipAfterGuard !== true) {
    await runAfter({ ok, action, to: finalPath, from, meta, error }, options.afterGuard)
  }
  return ok
}

function to(path: string, params?: RouteParams, options?: RouteToOptions): Promise<boolean> {
  return run('push', path, params, options ?? {})
}

function replace(path: string, params?: RouteParams, options?: RouteToOptions): Promise<boolean> {
  return run('replace', path, params, options ?? {})
}

function relaunch(path: string, params?: RouteParams, options?: Pick<RouteToOptions, 'meta'>): Promise<boolean> {
  return run('reLaunch', path, params, { meta: options?.meta })
}

function switchTab(path: string, options?: Pick<RouteToOptions, 'meta'>): Promise<boolean> {
  return run('switchTab', path, undefined, { meta: options?.meta })
}

function back(delta = 1, params?: RouteParams, options?: Pick<RouteToOptions, 'meta'>): Promise<boolean> {
  return run('back', '', params, { delta, meta: options?.meta })
}

function consumeParams(): RouteParams | null {
  const stack = currentStack()
  const current = stack[stack.length - 1]
  return current === undefined ? null : takeParams(current)
}

function beforeEach(fn: BeforeHook): void {
  state().before.push(fn)
}

function afterEach(fn: AfterHook): void {
  state().after.push(fn)
}

function extend(actions: Record<string, unknown>): void {
  const keys = Object.keys(actions)
  for (const key of keys) {
    if (CORE_METHODS.has(key as keyof RouterCore)) {
      throw new Error(`[mp-taro-kit/router] extend() 不允许覆盖核心方法 ${key}`)
    }
  }
  Object.assign(router as unknown as Record<string, unknown>, actions)
  const current = state()
  current.extended.push(...keys.filter((key) => !current.extended.includes(key)))
}

export function resetRouterForTests(): void {
  const current = state()
  const map = router as unknown as Record<string, unknown>
  for (const key of current.extended) delete map[key]
  current.before = []
  current.after = []
  current.extended = []
}

export const router = {
  to,
  replace,
  reLaunch: relaunch,
  switchTab,
  back,
  consumeParams,
  depth: stackDepth,
  stack: stackPaths,
  beforeEach,
  afterEach,
  extend,
} as RouterCore & RouteActions

export type { NavigateOptions } from '../faces.js'
