import { useRef, useState, type ReactNode } from 'react'

/** base = 底座统一指示器；native-black / native-white 保留类型兼容，统一走底座指示器。 */
export type PullDownRefreshStyle = 'base' | 'native-black' | 'native-white'
export type PullDownRefreshStatus = 'idle' | 'pulling' | 'ready' | 'refreshing'

export interface PullDownRefreshIndicatorState {
  status: PullDownRefreshStatus
  /** 当前下拉位移（px，局部坐标系：已扣除顶部安全起点并按 maxDistance 截断）。 */
  dy: number
  threshold: number
  /** 顶部安全起点（px，只读），dy = max(0, rawDy - insetTop)。 */
  readonly insetTop?: number
  /** 整页原始越界位移（px，只读）。 */
  readonly rawDy?: number
}

export interface PullDownRefreshOptions {
  onRefresh: () => void | Promise<void>
  style?: PullDownRefreshStyle
  indicator?: ReactNode | ((state: PullDownRefreshIndicatorState) => ReactNode)
  threshold?: number
  maxDistance?: number
}

/** 控制器只管在飞闸门与受控 triggered；dy / status 由 PullRefreshSlot 单一持有。 */
export interface PullDownRefreshState {
  triggered: boolean
}

export interface PullDownRefreshController {
  getState(): PullDownRefreshState
  isInFlight(): boolean
  refresh(): Promise<void>
}

const IDLE_STATE: PullDownRefreshState = { triggered: false }

export function clampPullDistance(dy: number, maxDistance: number): number {
  if (!Number.isFinite(dy) || dy <= 0) return 0
  return Math.min(dy, maxDistance)
}

export function resolvePullStatus(dy: number, threshold: number): 'pulling' | 'ready' {
  return dy >= threshold ? 'ready' : 'pulling'
}

/**
 * 纯状态机：inFlight / runId 独立管理在飞刷新（triggered 只是给原生 scroll-view 的受控回执），
 * 刷新中 restore / abort 不释放闸门，旧 Promise settle 也不会清掉后续刷新的状态。
 */
export function createPullDownRefreshController(
  onRefresh: () => void | Promise<void>,
  onChange: (state: PullDownRefreshState) => void,
): PullDownRefreshController {
  let state: PullDownRefreshState = IDLE_STATE
  let inFlight = false
  let runId = 0
  const update = (triggered: boolean): void => {
    if (state.triggered === triggered) return
    state = { triggered }
    onChange(state)
  }
  return {
    getState: () => state,
    isInFlight: () => inFlight,
    async refresh() {
      if (inFlight) return
      inFlight = true
      const currentRun = ++runId
      update(true)
      try {
        await onRefresh()
      } finally {
        if (runId === currentRun) {
          inFlight = false
          update(false)
        }
      }
    },
  }
}

/** 在 KitPage 内使用：onRefresh 每渲染读最新闭包，状态机实例跨渲染稳定。 */
export function usePullDownRefresh(onRefresh?: () => void | Promise<void>): {
  state: PullDownRefreshState
  isInFlight: () => boolean
  refresh: () => Promise<void>
} {
  const [state, setState] = useState<PullDownRefreshState>(IDLE_STATE)
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh
  const controllerRef = useRef<PullDownRefreshController | null>(null)
  if (controllerRef.current === null) {
    controllerRef.current = createPullDownRefreshController(
      () => onRefreshRef.current?.(),
      setState,
    )
  }
  const controller = controllerRef.current
  return {
    state,
    isInFlight: () => controller.isInFlight(),
    refresh: () => controller.refresh(),
  }
}
