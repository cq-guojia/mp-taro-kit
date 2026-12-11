/** 内置等待 UI 的显隐状态机：只吃 active 边沿，不碰计数槽。 */
export type FollowTimerKind = 'show' | 'hide'

export interface FollowState {
  visible: boolean
  pending: { kind: FollowTimerKind; token: number } | null
  seq: number
}

export type FollowEffect =
  | { type: 'arm'; kind: FollowTimerKind; token: number; delay: number }
  | { type: 'cancel' }
  | { type: 'visible'; value: boolean }
  | { type: 'none' }

/**
 * 出现延迟与消失延迟是两件事，默认值相同但语义不同：
 * 出现延迟挡「请求很快、角标闪一下」；消失延迟挡「两个请求之间的间隙里角标眨一下」。
 * 实际取值由 `runtime.loading.showDelay / hideDelay` 决定，这里只放库默认值，
 * 状态机保持纯函数，不读配置、不碰计时器。
 */
export interface FollowDelays {
  readonly show: number
  readonly hide: number
}

export const FOLLOW_DELAYS: FollowDelays = Object.freeze({ show: 120, hide: 120 })

export function createFollowState(): FollowState {
  return { visible: false, pending: null, seq: 0 }
}

/** active 翻转：先取消旧计时，再按新组合决定是否起计时。cleanup 只清计时，不改 visible。 */
export function followOnActiveChange(
  state: FollowState,
  active: boolean,
  delays: FollowDelays = FOLLOW_DELAYS,
): { state: FollowState; effects: FollowEffect[] } {
  const effects: FollowEffect[] = []
  if (state.pending !== null) effects.push({ type: 'cancel' })
  const seq = state.seq + 1
  const next: FollowState = { ...state, seq, pending: null }
  const kind: FollowTimerKind | null = !state.visible && active ? 'show' : state.visible && !active ? 'hide' : null
  if (kind === null) return { state: next, effects: effects.length === 0 ? [{ type: 'none' }] : effects }
  next.pending = { kind, token: seq }
  effects.push({ type: 'arm', kind, token: seq, delay: delays[kind] })
  return { state: next, effects }
}

/** 计时到点：过期记录一律丢弃；再核一次最新 active，防止出队回调在状态翻转后生效。 */
export function followOnTimer(
  state: FollowState,
  kind: FollowTimerKind,
  token: number,
  active: boolean,
): { state: FollowState; effects: FollowEffect[] } {
  if (state.pending === null || state.pending.token !== token || state.pending.kind !== kind) {
    return { state, effects: [{ type: 'none' }] }
  }
  const next: FollowState = { ...state, pending: null }
  if (kind === 'show' && !active) return { state: next, effects: [{ type: 'none' }] }
  if (kind === 'hide' && active) return { state: next, effects: [{ type: 'none' }] }
  next.visible = kind === 'show'
  return { state: next, effects: [{ type: 'visible', value: next.visible }] }
}
