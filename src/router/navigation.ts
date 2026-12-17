import { createSingleton } from '../utils/singleton.js'

/** 守卫链嵌套上限：守卫内 router.* 会完整重跑守卫，防止无条件重定向形成死循环。 */
export const MAX_GUARD_DEPTH = 10

/** 取消哨兵：与 BeforeResult 的 boolean / void / string / RouteRedirect 都不冲突。 */
export const CANCELLED = Symbol('navigation-cancelled')

export type NavigationPhase = 'guarding' | 'dispatching'

export interface NavigationTicket {
  phase: NavigationPhase
  depth: number
  cancelled: boolean
  cancelledPromise: Promise<typeof CANCELLED>
  cancel(): void
}

interface NavigationState {
  active: NavigationTicket | null
}

function state(): NavigationState {
  return createSingleton<NavigationState>('core/router-navigation', () => ({ active: null }))
}

function createTicket(depth: number): NavigationTicket {
  let resolve!: (value: typeof CANCELLED) => void
  const cancelledPromise = new Promise<typeof CANCELLED>((resolveCancel) => {
    resolve = resolveCancel
  })
  const ticket: NavigationTicket = {
    phase: 'guarding',
    depth,
    cancelled: false,
    cancelledPromise,
    cancel: () => {
      if (ticket.cancelled) return
      ticket.cancelled = true
      resolve(CANCELLED)
    },
  }
  return ticket
}

/** busy = 平台调用在飞（丢弃）；depth = 守卫链超上限（告警后中止）。 */
export type NavigationBegin =
  | { status: 'ok'; ticket: NavigationTicket }
  | { status: 'busy' }
  | { status: 'depth' }

/** 高层导航：空位新建；守卫中被新导航取代（新票 depth + 1）；平台在飞返回 busy。 */
export function beginGuardedNavigation(): NavigationBegin {
  const current = state()
  const active = current.active
  if (active === null) {
    const ticket = createTicket(1)
    current.active = ticket
    return { status: 'ok', ticket }
  }
  if (active.phase === 'dispatching') return { status: 'busy' }
  const depth = active.depth + 1
  active.cancel()
  if (depth > MAX_GUARD_DEPTH) {
    current.active = null
    return { status: 'depth' }
  }
  const ticket = createTicket(depth)
  current.active = ticket
  return { status: 'ok', ticket }
}

/** 低层导航：守卫中直接取代并立即进入 dispatching（不跑守卫）；平台在飞返回 null（静默丢弃）。 */
export function beginDirectNavigation(): NavigationTicket | null {
  const current = state()
  const active = current.active
  if (active !== null) {
    if (active.phase === 'dispatching') return null
    active.cancel()
  }
  const ticket = createTicket(active === null ? 1 : active.depth + 1)
  ticket.phase = 'dispatching'
  current.active = ticket
  return ticket
}

export function isCurrent(ticket: NavigationTicket): boolean {
  return state().active === ticket && !ticket.cancelled
}

/** 守卫通过后切平台在飞；已被取代则不切，调用方据此放弃 dispatch。 */
export function enterDispatch(ticket: NavigationTicket): boolean {
  if (!isCurrent(ticket)) return false
  ticket.phase = 'dispatching'
  return true
}

/** 收尾只认票对象身份：旧调用的 finally 不会误清新导航。 */
export function finishNavigation(ticket: NavigationTicket): void {
  if (state().active !== ticket) return
  state().active = null
}

/** 仅供测试复位：兑现并清空当前票，避免挂起守卫的 Promise 链跨用例残留。 */
export function cancelActiveForTests(): void {
  const current = state()
  current.active?.cancel()
  current.active = null
}
