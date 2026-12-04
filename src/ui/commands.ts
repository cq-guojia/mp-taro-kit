import { getKitConfig } from '../runtime/kit-config.js'
import { currentPageKey } from '../runtime/page-route.js'
import { uiState } from './state.js'
import type {
  DialogAction,
  DialogLayout,
  DialogPayload,
  ToastActionDescriptor,
  ToastPayload,
  ToastPosition,
  ToastTone,
  UIState,
} from './state.js'
import type {
  ContentPopupBadge,
  ContentPopupImage,
  ContentPopupPosition,
} from './layout/content-popup/ContentPopup.js'
import type { EdgeOffset } from './layout/edge-offset.js'
import type { ButtonSize } from './actions/Button.js'

type HostKind = string

/** 宿主计数按 kind + pageKey 分槽：多页各挂一份，谁也别替谁作证。 */
function hostScopeKey(kind: HostKind, scope: string): string {
  return `${kind}:${scope}`
}

/** 某类宿主的全局总数由分槽表求和得出，不再维护第二份计数（两份必然有机会写漏一边）。 */
function hostCount(state: UIState, kind: HostKind): number {
  let total = 0
  const head = `${kind}:`
  for (const [key, count] of state.hostScopes) {
    if (key.startsWith(head)) total += count
  }
  return total
}

/**
 * 命令该把载荷挂到哪个 scope 上。
 *
 * - 本页有宿主 → 用本页 pageKey，只画在这一页；
 * - 本页没有、但存在无页身份的兜底宿主（宿主直接 import 手动挂、不经过 KitPage）→ 挂到空 scope，
 *   否则命令会「校验通过、句柄却记在一个没人渲染的页上」；
 * - 两个都没有 → 原样返回，交给 ensureMounted 抛错。
 */
function commandScopeOf(kind: HostKind, scope: string): string {
  if (!scope) return ''
  const state = uiState()
  if ((state.hostScopes.get(hostScopeKey(kind, scope)) ?? 0) > 0) return scope
  if ((state.hostScopes.get(hostScopeKey(kind, '')) ?? 0) > 0) return ''
  return scope
}

/**
 * 宿主名由调用方传字面量：只引 dialog 命令时产物里不会留下 loading 的名字。
 * 给了 pageKey 就按页校验：别页挂着宿主不代表本页有，放行只会让命令成功而屏幕上什么都没有。
 *
 * 空 scope（命令拿不到当前页身份，页面栈为空）只认兜底宿主：
 * 分页宿主不会认领空 scope 的载荷，放行等于让它「调用成功、屏幕上什么都没有」，Promise 还会永久悬挂。
 */
function ensureMounted(kind: HostKind, hint: string, scope?: string): void {
  const state = uiState()
  if (scope) {
    const own = (state.hostScopes.get(hostScopeKey(kind, scope)) ?? 0) > 0
    const fallback = (state.hostScopes.get(hostScopeKey(kind, '')) ?? 0) > 0
    if (own || fallback) return
  } else if ((state.hostScopes.get(hostScopeKey(kind, '')) ?? 0) > 0) {
    return
  }
  throw new Error(
    `[mp-taro-kit/ui] 未挂载 <${hint} />；请在 app 入口 createKitApp(App, { hosts: [...] }) 挂一次，或 import { ${hint} } from 'mp-taro-kit/ui/infra' 手动挂载`,
  )
}

/**
 * 供各 Host 在挂载 / 卸载时调用。只记一份按 kind + pageKey 分槽的计数：
 * 全局总数由它求和派生，避免「全量计数」和「按页计数」两份各写一次、漏一边就对不上。
 */
export function markHostMounted(kind: HostKind, scope?: string): void {
  const state = uiState()
  const key = hostScopeKey(kind, scope ?? '')
  state.hostScopes.set(key, (state.hostScopes.get(key) ?? 0) + 1)
}

export function markHostUnmounted(kind: HostKind, scope?: string): void {
  const state = uiState()
  const key = hostScopeKey(kind, scope ?? '')
  const count = state.hostScopes.get(key) ?? 0
  if (count <= 1) state.hostScopes.delete(key)
  else state.hostScopes.set(key, count - 1)
}

/**
 * 不传 scope 时看全局（任一宿主活着）：宿主卸载时用它判断「是不是最后一个」。
 * 传非空 scope 时与 ensureMounted 同口径：本页宿主或兜底宿主都算可用，
 * 否则会出现「isHostMounted 说没挂、命令却不抛」的自相矛盾。
 */
export function isHostMounted(kind: HostKind, scope?: string): boolean {
  const state = uiState()
  if (scope) {
    return (state.hostScopes.get(hostScopeKey(kind, scope)) ?? 0) > 0
      || (state.hostScopes.get(hostScopeKey(kind, '')) ?? 0) > 0
  }
  return hostCount(state, kind) > 0
}

export interface ShowLoadingOptions {
  /**
   * 页内幂等标识：同页同 key 再调返回同一个句柄，计数不会叠成「调用了几次」。
   * 适合按钮提交这类可能连点 / 重试的场景；不传则每次都是新句柄。
   */
  readonly key?: string
}

/** 句柄对象：比裸 id 更难丢，close 幂等，适合 try/finally。 */
export interface LoadingHandle {
  readonly id: number
  close(): boolean
}

/** 句柄记在发起页名下：转圈只画在那一页，别的页关不掉它。 */
export function showLoading(options: ShowLoadingOptions = {}): number {
  const scope = commandScopeOf('loading', currentPageKey())
  ensureMounted('loading', 'LoadingHost', scope)
  return uiState().loading.show(scope, options.key)
}

export function hideLoading(id: number): boolean {
  return uiState().loading.hide(id)
}

/** 显示并直接拿句柄对象；适合「拿到了就一定会关」的写法。 */
export function openLoading(options: ShowLoadingOptions = {}): LoadingHandle {
  const id = showLoading(options)
  return { id, close: () => hideLoading(id) }
}

/**
 * 推荐用法：自动收口。
 * task 正常返回、同步抛错、异步 reject、提前 return 都保证关掉自己这一次，
 * 不会因为漏写一个 catch 就把转圈永久留在页面上。
 */
export async function withLoading<T>(task: () => T | Promise<T>): Promise<T> {
  const handle = openLoading()
  try {
    return await task()
  } finally {
    handle.close()
  }
}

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
  readonly visibleToasts?: number
  /** 毫秒；0 表示常驻，需手动 hideToast。 */
  readonly duration?: number
  /** 命令层回调，不进全局 store；Host 按 phase / mounted / isCurrent 守卫后调用。 */
  readonly onAction?: (key: string) => void
}

function clearToastTimers(id: number): void {
  const state = uiState()
  for (const timer of state.toastTimers.get(id) ?? []) clearTimeout(timer)
  state.toastTimers.delete(id)
}

function clearToastFinishTimer(id: number): void {
  const state = uiState()
  const timer = state.toastFinishTimers.get(id)
  if (timer !== undefined) clearTimeout(timer)
  state.toastFinishTimers.delete(id)
}

/** 退场完成后物理移除。由「关闭成功」驱动，与关闭来源（到点 / 关闭叉 / swipe / action）无关。 */
function scheduleToastFinish(id: number): void {
  const state = uiState()
  clearToastFinishTimer(id)
  const timer = setTimeout(() => {
    state.toastFinishTimers.delete(id)
    state.toastLifecycle.finish(id)
    state.toastCallbacks.delete(id)
    state.toastTimers.delete(id)
  }, 300)
  ;(timer as { unref?: () => void }).unref?.()
  state.toastFinishTimers.set(id, timer)
}

/** 逻辑关闭一条 Toast；幂等，退场完成后由独立 timer 物理移除，节点不再占位。 */
export function closeToast(id: number): boolean {
  clearToastTimers(id)
  const state = uiState()
  const closed = state.toastLifecycle.close(id)
  if (closed) {
    scheduleToastFinish(id)
    const remaining = state.toastLifecycle.getSnapshot().filter((entry) => entry.phase === 'open').length
    if (state.toastExpansion.getState().expanded && remaining <= 1) {
      state.toastCollapseAt = 0
      setToastExpansion(false)
    }
  }
  return closed
}

export function hideToast(id: number): boolean {
  const state = uiState()
  const closed = state.toastLifecycle.close(id)
  if (!closed) return false
  clearToastTimers(id)
  clearToastFinishTimer(id)
  state.toastCallbacks.delete(id)
  state.toastLifecycle.finish(id)
  return true
}

export function clearToasts(): void {
  const state = uiState()
  for (const id of [...state.toastTimers.keys()]) clearToastTimers(id)
  for (const id of [...state.toastFinishTimers.keys()]) clearToastFinishTimer(id)
  state.toastCallbacks.clear()
  state.toastLifecycle.clear()
  state.toastExpansion.setState({ expanded: false })
}

/** 订阅全局展开态；ToastHost 用它驱动 useSyncExternalStore。 */
export function subscribeToastExpansion(listener: () => void): () => void {
  return uiState().toastExpansion.subscribe(listener)
}

/** 当前是否展开（sonner-native 按 channel 存，本库无 channel 概念故全局一份）。 */
export function getToastExpansion(): boolean {
  return uiState().toastExpansion.getState().expanded
}

/** 全局配置折叠堆叠与最大可见条数（sonner-native 的 Toaster 级 props，不是每条 toast 字段）。 */
export function setToastConfig(config: { enableStacking?: boolean; visibleToasts?: number }): void {
  const expansion = uiState().toastExpansion
  const prev = expansion.getState()
  const nextStacking = config.enableStacking ?? prev.stacking
  const nextLimit = config.visibleToasts ?? prev.visibleToasts
  if (nextStacking === prev.stacking && nextLimit === prev.visibleToasts) return
  expansion.setState({
    stacking: nextStacking,
    visibleToasts: nextLimit,
    configSnapshot: { enableStacking: nextStacking, visibleToasts: nextLimit },
  })
}

/** 当前全局折叠堆叠配置（返回稳定引用，供 useSyncExternalStore）。 */
export function getToastConfig(): { enableStacking: boolean; visibleToasts: number } {
  return uiState().toastExpansion.getState().configSnapshot
}

/**
 * 展开时暂停所有 Toast 计时（sonner-native expand 的 pauseAllTimers）；
 * 收起时按 expiresAt 剩余时间重排，并加 100ms 冷却防误触即刻重展开。
 */
export function setToastExpansion(next: boolean): boolean {
  const state = uiState()
  const expansion = state.toastExpansion
  if (expansion.getState().expanded === next) return false
  const now = Date.now()
  if (!next && now - state.toastCollapseAt < 100) return false
  expansion.setState({ expanded: next })
  if (next) {
    for (const id of [...state.toastTimers.keys()]) clearToastTimers(id)
  } else {
    state.toastCollapseAt = now
    for (const entry of state.toastLifecycle.getSnapshot()) {
      if (entry.phase !== 'open' || !Number.isFinite(entry.payload.expiresAt)) continue
      const remaining = entry.payload.expiresAt - now
      if (remaining <= 0) {
        closeToast(entry.id)
        continue
      }
      const timer = setTimeout(() => closeToast(entry.id), remaining)
      ;(timer as { unref?: () => void }).unref?.()
      state.toastTimers.set(entry.id, [timer])
    }
  }
  return true
}

/** 显示权交接：把仍有效的 Toast 交给当前栈顶页渲染，页面卸载不清。navigateTo / navigateBack / redirectTo / switchTab 同此语义。 */
export function retargetToasts(scope: string): void {
  if (!scope) return
  const lifecycle = uiState().toastLifecycle
  for (const entry of lifecycle.getSnapshot()) {
    if (entry.phase === 'open') lifecycle.setScope(entry.id, scope)
  }
}

/** 绝对到期兜底；timer 只负责及时触发，切页 / 前台恢复也调它。 */
export function sweepExpiredToasts(now = Date.now()): void {
  if (uiState().toastExpansion.getState().expanded) return
  const lifecycle = uiState().toastLifecycle
  for (const entry of lifecycle.getSnapshot()) {
    if (entry.phase === 'open' && now >= entry.payload.expiresAt) closeToast(entry.id)
  }
}

export function showToast(options: ToastOptions | string): number {
  const opts: ToastOptions = typeof options === 'string' ? { description: options } : options
  // 本页没宿主但有兜底宿主时，挂到空 scope 交给它渲染，不然会记在一个没人画的页上。
  const scope = commandScopeOf('toast', currentPageKey())
  ensureMounted('toast', 'ToastHost', scope)
  const state = uiState()
  const createdAt = Date.now()
  // setTimeout 的延时上限是 2^31-1：超了会被平台按 1ms 触发，和「常驻」语义直接冲突。
  // NaN 走默认时长而不是变成「常驻」；负数按文档约定归 0（0 = 常驻，由调用方显式关闭）。
  const MAX_TIMER = 2_147_483_647
  const requested = opts.duration ?? 4000
  const duration = Number.isNaN(requested) ? 4000 : Math.min(Math.max(requested, 0), MAX_TIMER)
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
  const id = state.toastLifecycle.open(payload, scope)
  if (opts.onAction !== undefined) state.toastCallbacks.set(id, opts.onAction)
  // 展开态已 pauseAllTimers：此时新建的条目也不能单独起计时，否则会在展开阅读期间自动消失。
  // 收起时 setToastExpansion(false) 会按 expiresAt 统一重排所有 open 条目。
  if (duration > 0 && !state.toastExpansion.getState().expanded) {
    const closeTimer = setTimeout(() => closeToast(id), duration)
    ;(closeTimer as ReturnType<typeof setTimeout> & { unref?: () => void }).unref?.()
    state.toastTimers.set(id, [closeTimer])
  }
  return id
}

/** alert / confirm 的固定类型：选一个即用配套图标与语义色底，无需自己挑图标。 */
export type DialogType = 'success' | 'error' | 'warning' | 'info'

/** 固定类型 → 库内置图标名；调用方显式传 icon 时以它为准。 */
const DIALOG_TYPE_ICON: Record<DialogType, string> = {
  success: 'common.base:gou',
  error: 'common.base:guanbi',
  warning: 'common.base:warn',
  info: 'common.base:info',
}

/** 固定类型 → 外伸徽标预设色（本身就是轻微渐变底 + 反色图标）。 */
const DIALOG_TYPE_TONE = {
  success: 'green',
  error: 'red',
  warning: 'yellow',
  info: 'blue',
} as const

/** 固定类型 → 普通 inline 图标色：只给图标上色，不造底色。 */
const DIALOG_TYPE_ICON_COLOR = {
  success: 'var(--mptk-c-dialog-type-fg-success)',
  error: 'var(--mptk-c-dialog-type-fg-error)',
  warning: 'var(--mptk-c-dialog-type-fg-warning)',
  info: 'var(--mptk-c-dialog-type-fg-info)',
} as const

export interface DialogOptions {
  /** 标题按 ContentPopup 头部形态排布，说明排进 body；这里只给文案，不接 ReactNode。 */
  title?: string
  confirmText?: string
  cancelText?: string
  /** 文字头备注（主标题下方的小字）；icon 档与纯标题档都生效。 */
  note?: string
  /** 固定类型：选配图标并给 inline 图标上语义色；有 badge 时同时换外伸图标与红黄蓝绿底色。显式 icon 只换图标名。 */
  type?: DialogType
  icon?: string
  /** 自定义按钮：key 用来在锁期间声明例外，也回传给 onAction。 */
  actions?: readonly DialogAction[]
  /** spaced 横排（默认）/ stack 竖排 / joined 竖线等分。 */
  layout?: DialogLayout
  position?: ContentPopupPosition
  width?: number | string
  closeable?: boolean
  maskClosable?: boolean
  badge?: ContentPopupBadge
  headerImage?: ContentPopupImage
  offsets?: EdgeOffset
  /** 转圈期间仍可点的控件 key；confirm 默认放行 cancel。 */
  lockExceptions?: readonly string[]
  /** 确定前的异步闸门：仅返回 Promise 时转圈、整框屏蔽；同步返回不转圈，reject / 返回 false 则保持打开。 */
  onConfirm?: () => unknown
  /** 自定义按钮（含键为 confirm 的自定义按钮，alert 同样适用）的异步闸门，key 为按钮 key；同步返回不转圈；成功即 resolve(true)，只有取消 / 叉 / 遮罩 resolve(false)。 */
  onAction?: (key: string) => unknown
  /** 闸门拒绝（reject 或显式 false）时回调，弹窗保持打开可重试；同步抛错也走这里。 */
  onFailed?: (key: string) => void
}

function pushDialog(
  kind: DialogPayload['kind'],
  message: string,
  options: DialogOptions,
  resolve: (confirmed: boolean) => void,
  pageKey: string,
): void {
  const dialogConfig = getKitConfig().runtime.dialog
  // 默认形态按载荷区分：confirm 不传参走竖线，自定义按钮走横排；调用方显式传了以它为准。
  const layout = options.layout ?? (options.actions === undefined && kind === 'confirm' ? 'joined' : 'spaced')
  // joined 档沿用 ContentPopup 底栏自带的 ghost 文字按钮，不把配置的 variant 灌进去改坏它。
  const configuredVariant = (variant: 'solid' | 'soft' | 'outline' | 'ghost') =>
    layout === 'joined' ? undefined : variant
  const confirmAction: DialogAction = {
    key: 'confirm',
    text: options.confirmText ?? dialogConfig.confirmText,
    type: dialogConfig.confirm.type,
    variant: configuredVariant(dialogConfig.confirm.variant),
    size: 'md',
  }
  const cancelAction: DialogAction = {
    key: 'cancel',
    text: options.cancelText ?? dialogConfig.cancelText,
    type: dialogConfig.cancel.type,
    variant: configuredVariant(dialogConfig.cancel.variant),
    size: 'md',
  }
  const defaultActions = kind === 'confirm' ? [cancelAction, confirmAction] : [confirmAction]
  // 竖排从上到下先看确定；joined 档的自定义按钮只认文字与颜色，样式轴一律不采信。
  const actions = options.actions === undefined
    ? (kind === 'confirm' && layout === 'stack' ? [confirmAction, cancelAction] : defaultActions)
    : layout === 'joined'
      ? options.actions.map(({ key, text, color }) => ({ key, text, color }))
      : options.actions
  const icon = options.type === undefined ? options.icon : options.icon ?? DIALOG_TYPE_ICON[options.type]
  // inline 图标上语义色（无底色）；外伸徽标另走 tone 换渐变底，两者互不牵连。
  const badge = options.badge === undefined || options.type === undefined
    ? options.badge
    : {
      ...options.badge,
      content: { kind: 'icon' as const, name: icon ?? DIALOG_TYPE_ICON[options.type] },
      tone: DIALOG_TYPE_TONE[options.type],
    }
  uiState().dialogLifecycle.open({
    kind,
    content: {
      variant: icon === undefined ? 'text' : 'icon',
      title: options.title,
      description: message,
      note: options.note,
      icon,
      ...(options.type === undefined || options.icon !== undefined
        ? null
        : { iconColor: DIALOG_TYPE_ICON_COLOR[options.type] }),
    },
    actions,
    customActions: options.actions !== undefined,
    layout,
    position: options.position ?? 'center',
    width: options.width,
    closeable: options.closeable ?? false,
    maskClosable: options.maskClosable ?? false,
    badge,
    headerImage: options.headerImage,
    offsets: options.offsets,
    lockExceptions: options.lockExceptions ?? (kind === 'confirm' ? ['cancel'] : []),
    pageKey,
    onConfirm: options.onConfirm,
    onAction: options.onAction,
    onFailed: options.onFailed,
    resolve,
  }, pageKey)
}

/** 解析即关闭；不返回用户选择。 */
export function alert(message: string, options: DialogOptions = {}): Promise<void> {
  // 归属与 toast / loading 同源：宿主挂在页面树外时降级到无页归属，否则载荷没人认领、Promise 永久悬挂。
  const scope = commandScopeOf('dialog', currentPageKey())
  ensureMounted('dialog', 'DialogHost', scope)
  return new Promise<void>((resolve) => {
    pushDialog('alert', message, options, () => resolve(), scope)
  })
}

/** 解析 true = 确认、false = 取消。 */
export function confirm(message: string, options: DialogOptions = {}): Promise<boolean> {
  const scope = commandScopeOf('dialog', currentPageKey())
  ensureMounted('dialog', 'DialogHost', scope)
  return new Promise<boolean>((resolve) => {
    pushDialog('confirm', message, options, resolve, scope)
  })
}

/**
 * 仅供单测清空全局状态；产品代码不要调用。
 * @internal d.ts 里不出现，避免被当成业务 API。
 */
export function resetUIForTests(): void {
  const state = uiState()
  state.loading.clear()
  state.dialogLifecycle.clear((payload) => payload.resolve(false))
  clearToasts()
  state.toastExpansion.setState({
    expanded: false,
    stacking: false,
    visibleToasts: 3,
    configSnapshot: { enableStacking: false, visibleToasts: 3 },
  })
  state.toastCollapseAt = 0
  state.hostScopes.clear()
}
