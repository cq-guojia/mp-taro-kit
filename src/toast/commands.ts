import { getKitConfig } from '../config/kit-config.js'
import { currentPageKey } from '../utils/page-route.js'
import { toastState } from './state.js'
import type {
  ToastActionDescriptor,
  ToastExpansionSnapshot,
  ToastPayload,
  ToastPosition,
  ToastTone,
} from './state.js'
import type { ButtonSize } from '../button/Button.js'
import { commandScopeOf, ensureMounted } from '../utils/host-mounts.js'

export interface ToastOptions {
  readonly description: string
  readonly title?: string
  readonly tone?: ToastTone
  readonly icon?: string
  readonly closeButton?: boolean
  readonly actions?: readonly ToastActionDescriptor[]
  /** 该条 toast 所有操作按钮的统一尺寸，默认 xs。 */
  readonly actionSize?: ButtonSize
  readonly position?: ToastPosition
  readonly enableStacking?: boolean
  /** 每摞堆叠上限；全局配置，top / center / bottom 各自裁剪，不是全屏总数。 */
  readonly visibleToasts?: number
  /** 毫秒；0 表示常驻，需手动 hideToast。 */
  readonly duration?: number
  /** 命令层回调，不进全局 store；Host 按 phase / mounted / isCurrent 守卫后调用。 */
  readonly onAction?: (key: string) => void
}

function clearToastTimers(id: number): void {
  const state = toastState()
  for (const timer of state.timers.get(id) ?? []) clearTimeout(timer)
  state.timers.delete(id)
}

function clearToastFinishTimer(id: number): void {
  const state = toastState()
  const timer = state.finishTimers.get(id)
  if (timer !== undefined) clearTimeout(timer)
  state.finishTimers.delete(id)
}

/** 展开态是否属于这个显示 scope：旧页面的展开视图不能算到新页面头上。 */
export function isToastExpanded(scope: string): boolean {
  const snapshot = toastState().expansion.getState()
  return snapshot.expanded && snapshot.stacking && snapshot.expandedScope === scope
}

/** 收起展开态本身：纯视图操作，与计时无关。 */
function collapseToastExpansion(): void {
  const expansion = toastState().expansion
  if (!expansion.getState().expanded) return
  expansion.setState({ expanded: false, expandedScope: null })
}

/** 关闭到只剩 1 条以内时自动收起，避免展开视图挂在没有交互入口的页面上。 */
function collapseExpansionIfIdle(): void {
  const state = toastState()
  if (!state.expansion.getState().expanded) return
  const open = state.lifecycle.getSnapshot().filter((entry) => entry.phase === 'open').length
  if (open > 1) return
  state.collapseAt = 0
  collapseToastExpansion()
}

/**
 * 唯一的计时同步器：按 expiresAt 补齐 timer，到期的关闭。
 * 计时只认时间，与显示形态（平铺 / 折叠 / 折叠展开）无关：形态切换只改视图，不动 timer。
 * 所有状态迁移都只改数据再调它；这样新增路由/宿主出口不需要各自补计时分支。
 */
function syncToastTimers(now = Date.now()): void {
  const state = toastState()
  if (state.syncing) return
  state.syncing = true
  try {
    for (const entry of state.lifecycle.getSnapshot()) {
      if (entry.phase !== 'open') continue
      const expiresAt = entry.payload.expiresAt
      if (!Number.isFinite(expiresAt)) {
        clearToastTimers(entry.id)
        continue
      }
      if (now >= expiresAt) {
        closeToast(entry.id)
        continue
      }
      if (!state.timers.has(entry.id)) {
        const timer = setTimeout(() => closeToast(entry.id), expiresAt - now)
        ;(timer as { unref?: () => void }).unref?.()
        state.timers.set(entry.id, [timer])
      }
    }
  } finally {
    state.syncing = false
  }
}

/** 退场完成后物理移除。由「关闭成功」驱动，与关闭来源（到点 / 关闭叉 / swipe / action）无关。 */
function scheduleToastFinish(id: number): void {
  const state = toastState()
  clearToastFinishTimer(id)
  // 时长从编译期配置走，不在代码里复制一份；生成器已校验它与 CSS 动画同值。
  const exitDuration = state.expansion.getState().configSnapshot.exitDuration
  const timer = setTimeout(() => {
    state.finishTimers.delete(id)
    state.lifecycle.finish(id)
    state.callbacks.delete(id)
    state.timers.delete(id)
  }, exitDuration)
  ;(timer as { unref?: () => void }).unref?.()
  state.finishTimers.set(id, timer)
}

/** 逻辑关闭一条 Toast；幂等，退场完成后由独立 timer 物理移除，节点不再占位。 */
export function closeToast(id: number): boolean {
  clearToastTimers(id)
  const state = toastState()
  const closed = state.lifecycle.close(id)
  if (closed) {
    scheduleToastFinish(id)
    collapseExpansionIfIdle()
    syncToastTimers()
  }
  return closed
}

export function hideToast(id: number): boolean {
  const state = toastState()
  const closed = state.lifecycle.close(id)
  if (!closed) return false
  clearToastTimers(id)
  clearToastFinishTimer(id)
  state.callbacks.delete(id)
  state.lifecycle.finish(id)
  collapseExpansionIfIdle()
  syncToastTimers()
  return true
}

export function clearToasts(): void {
  const state = toastState()
  for (const id of [...state.timers.keys()]) clearToastTimers(id)
  for (const id of [...state.finishTimers.keys()]) clearToastFinishTimer(id)
  state.callbacks.clear()
  state.lifecycle.clear()
  state.expansion.setState({ expanded: false, expandedScope: null })
}

/** 订阅全局展开态；ToastHost 用它驱动 useSyncExternalStore。 */
export function subscribeToastExpansion(listener: () => void): () => void {
  return toastState().expansion.subscribe(listener)
}

/** 当前是否展开（原始全局态；某页真正是否展开用 isToastExpanded(scope)）。 */
export function getToastExpansion(): boolean {
  return toastState().expansion.getState().expanded
}

/** 全局配置折叠堆叠与最大可见条数（sonner-native 的 Toaster 级 props，不是每条 toast 字段）。 */
export function setToastConfig(config: { enableStacking?: boolean; visibleToasts?: number }): void {
  const state = toastState()
  const expansion = state.expansion
  const prev = expansion.getState()
  const nextStacking = config.enableStacking ?? prev.stacking
  const nextLimit = config.visibleToasts ?? prev.visibleToasts
  if (nextStacking === prev.stacking && nextLimit === prev.visibleToasts) {
    // 配置没变但展开视图还挂着：关掉堆叠时把视图收回来，计时不受影响。
    if (!nextStacking && prev.expanded) collapseToastExpansion()
    return
  }
  // 堆叠开关切换时展开态重新开始：平铺下的残留展开不能在下次开堆叠时自动生效。
  const keepExpansion = nextStacking && nextStacking === prev.stacking
  expansion.setState({
    expanded: keepExpansion ? prev.expanded : false,
    expandedScope: keepExpansion ? prev.expandedScope : null,
    stacking: nextStacking,
    visibleToasts: nextLimit,
    configSnapshot: { ...prev.configSnapshot, enableStacking: nextStacking, visibleToasts: nextLimit },
  })
}

/** 当前全局折叠堆叠配置（返回稳定引用，供 useSyncExternalStore）。 */
export function getToastConfig(): ToastExpansionSnapshot['configSnapshot'] {
  return toastState().expansion.getState().configSnapshot
}

/**
 * 展开态是「折叠」的第三种显示形态（折叠展开），只影响本页怎么画，不影响任何计时：
 * 展开期间条目照样按各自的 expiresAt 到点消失。归属绑定当前显示 scope。
 * 100ms 冷却防误触即刻重展开。
 */
export function setToastExpansion(next: boolean, scope?: string): boolean {
  const state = toastState()
  const expansion = state.expansion
  const prev = expansion.getState()
  if (next && !prev.stacking) return false
  const owner = next ? (scope ?? currentPageKey()) : null
  if (prev.expanded === next && prev.expandedScope === owner) return false
  const now = Date.now()
  if (next && now - state.collapseAt < 100) return false
  expansion.setState({ expanded: next, expandedScope: owner })
  if (!next) state.collapseAt = now
  return true
}

/** 页面隐藏 / 切回平铺时收起展开视图；owner 不匹配说明已经被新页接管，不误伤。纯显示层，不碰计时。 */
export function releaseToastExpansion(scope?: string): void {
  const expansion = toastState().expansion
  const snapshot = expansion.getState()
  if (!snapshot.expanded) return
  if (scope !== undefined && snapshot.expandedScope !== scope) return
  expansion.setState({ expanded: false, expandedScope: null })
}

/** 显示权交接：把仍有效的 Toast 交给当前栈顶页渲染，页面卸载不清。navigateTo / navigateBack / redirectTo / switchTab 同此语义。 */
export function retargetToasts(scope: string): void {
  if (!scope) return
  const state = toastState()
  const lifecycle = state.lifecycle
  // 展开视图跟着显示权走：条目交给新页后，旧页的展开不再成立，直接收起（纯视图，不碰计时）。
  const snapshot = state.expansion.getState()
  if (snapshot.expanded && snapshot.expandedScope !== scope) {
    state.expansion.setState({ expanded: false, expandedScope: null })
  }
  for (const entry of lifecycle.getSnapshot()) {
    if (entry.phase === 'open') lifecycle.setScope(entry.id, scope)
  }
  // 交接后统一按 expiresAt 补一次：页面隐藏期间到点的条目在这里收口。
  syncToastTimers()
}

/** 绝对到期兜底；timer 只负责及时触发，切页 / 前台恢复也调它。 */
export function sweepExpiredToasts(now = Date.now()): void {
  syncToastTimers(now)
}

export function showToast(options: ToastOptions | string): number {
  const opts: ToastOptions = typeof options === 'string' ? { description: options } : options
  // 本页没宿主但有兜底宿主时，挂到空 scope 交给它渲染，不然会记在一个没人画的页上。
  const scope = commandScopeOf('toast', currentPageKey())
  ensureMounted('toast', 'ToastHost', scope)
  const state = toastState()
  const createdAt = Date.now()
  // setTimeout 的延时上限是 2^31-1：超了会被平台按 1ms 触发，和「常驻」语义直接冲突。
  // NaN 走默认时长而不是变成「常驻」；负数按文档约定归 0（0 = 常驻，由调用方显式关闭）。
  const MAX_TIMER = 2_147_483_647
  const fallbackDuration = getKitConfig().runtime.toast.duration
  const requested = opts.duration ?? fallbackDuration
  const duration = Number.isNaN(requested) ? fallbackDuration : Math.min(Math.max(requested, 0), MAX_TIMER)
  // sonner-native 的 enableStacking / visibleToasts 是 Toaster 级配置：显式传了就更新全局，
  // 之后所有 Toast 都按这份配置显示，不再由「第一条」决定。
  if (opts.enableStacking !== undefined || opts.visibleToasts !== undefined) {
    setToastConfig({ enableStacking: opts.enableStacking, visibleToasts: opts.visibleToasts })
  }
  // payload 记「实际生效」的配置，不记调用方传了什么：显式改过全局之后，
  // 条目自述 false/3 而实际按 true/5 渲染，两处真值会打架。
  const effective = getToastConfig()
  const payload: ToastPayload = {
    title: opts.title,
    description: opts.description,
    tone: opts.tone ?? 'info',
    icon: opts.icon,
    closeButton: opts.closeButton ?? false,
    actions: opts.actions,
    actionSize: opts.actionSize ?? 'xs',
    position: opts.position ?? 'bottom',
    enableStacking: effective.enableStacking,
    visibleToasts: effective.visibleToasts,
    duration,
    createdAt,
    expiresAt: duration > 0 ? createdAt + duration : Number.POSITIVE_INFINITY,
  }
  const id = state.lifecycle.open(payload, scope)
  if (opts.onAction !== undefined) state.callbacks.set(id, opts.onAction)
  // 新建条目也交给统一同步器：任何显示形态下都照常按 expiresAt 计时。
  syncToastTimers()
  return id
}

