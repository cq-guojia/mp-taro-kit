import { createSingleton } from '../utils/singleton.js'
import { DEFAULT_KIT_CONFIG, getKitConfig } from '../config/kit-config.js'
import { createKitStore } from '../store/index.js'
import type { KitStore } from '../store/index.js'
import { createOverlayStack } from '../overlay/overlay-stack.js'
import { createOverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import type { OverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import type { ButtonSize, ButtonType, ButtonVariant } from '../button/Button.js'

/** Toast 只存可序列化 descriptor；ReactNode / onClick / resolve 一律不进全局 store。 */
export type ToastTone = 'info' | 'success' | 'warning' | 'danger'
export type ToastPosition = 'top' | 'bottom' | 'center'

/** Toast 操作按钮只描述可序列化外观与身份；行为由 onAction(key) 按 key 驱动。 */
export interface ToastActionDescriptor {
  readonly key: string
  readonly text: string
  /** 前置图标，`库名:图标名`，走 Button 的 icon。 */
  readonly icon?: string
  /** 语义色档；color 传了任意色值时优先于它。默认 default。 */
  readonly type?: ButtonType
  /** 底色形态，默认 soft。 */
  readonly variant?: ButtonVariant
  /** 任意品牌色，覆盖 type；#rgb / #rrggbb / rgb() 可完整派生。 */
  readonly color?: string
}

export interface ToastPayload {
  readonly title?: string
  readonly description: string
  readonly tone: ToastTone
  readonly icon?: string
  readonly closeButton: boolean
  readonly actions?: readonly ToastActionDescriptor[]
  /** 该条 toast 所有操作按钮的统一尺寸。 */
  readonly actionSize: ButtonSize
  readonly position: ToastPosition
  readonly enableStacking: boolean
  readonly visibleToasts: number
  readonly duration: number
  readonly createdAt: number
  /** 绝对到期时间：计时与切页兜底共用同一时钟。 */
  readonly expiresAt: number
}

export interface ToastExpansionSnapshot {
  readonly expanded: boolean
  /** 展开视图的显示权归属：只有该 scope 的宿主能展开；页面切走后自动失效。与计时无关。 */
  readonly expandedScope: string | null
  readonly stacking: boolean
  /** 每摞堆叠上限：按位置分组后各自裁剪，不是全屏总数。 */
  readonly visibleToasts: number
  readonly configSnapshot: {
    enableStacking: boolean
    visibleToasts: number
    exitDuration: number
    stackGap: number
    edgeInset: number
    estimatedHeight: number
  }
}

/** Toast 私有状态：自己的队列、计时器与展开态，不与其他功能共用一张篮子。 */
export interface ToastState {
  readonly lifecycle: OverlayLifecycle<ToastPayload>
  readonly timers: Map<number, readonly ReturnType<typeof setTimeout>[]>
  /** 退场后物理移除的计时器：独立于关闭计时器，避免 close 时误删导致 exiting 节点永久残留。 */
  readonly finishTimers: Map<number, ReturnType<typeof setTimeout>>
  /** 命令层回调，不放进 payload；Host 按 id / seq / phase 守卫后调用。 */
  readonly callbacks: Map<number, (key: string) => void>
  readonly expansion: KitStore<ToastExpansionSnapshot>
  /** 收起冷却时间戳：只被命令层读写、不通知 UI，不进 store 快照。 */
  collapseAt: number
  /** 计时同步器重入保护：放在单例里，ESM / CJS 两份入口也只会同步一次。 */
  syncing: boolean
}

export function toastState(): ToastState {
  return createSingleton<ToastState>('toast', () => {
    // Toast 的基线配置来自运行时配置（库默认 ⊕ 宿主补丁），不在代码里再写一份常量。
    const toastDefaults = getKitConfig().runtime.toast
    const lifecycle = createOverlayLifecycle(createOverlayStack<ToastPayload>())
    return {
      lifecycle,
      timers: new Map<number, readonly ReturnType<typeof setTimeout>[]>(),
      finishTimers: new Map<number, ReturnType<typeof setTimeout>>(),
      callbacks: new Map<number, (key: string) => void>(),
      expansion: createKitStore<ToastExpansionSnapshot>(
        () => ({
          expanded: false,
          expandedScope: null,
          stacking: toastDefaults.enableStacking,
          visibleToasts: toastDefaults.visibleToasts,
          configSnapshot: {
            enableStacking: toastDefaults.enableStacking,
            visibleToasts: toastDefaults.visibleToasts,
            exitDuration: toastDefaults.exitDuration,
            stackGap: toastDefaults.stackGap,
            edgeInset: toastDefaults.edgeInset,
            estimatedHeight: toastDefaults.estimatedHeight,
          },
        }),
        { id: 'toast.expansion' },
      ),
      collapseAt: 0,
      syncing: false,
    }
  })
}

/**
 * 仅供单测清空全局状态；产品代码不要调用。
 * @internal d.ts 里不出现，避免被当成业务 API。
 */
export function resetToastForTests(): void {
  const state = toastState()
  for (const timers of state.timers.values()) {
    for (const timer of timers) clearTimeout(timer)
  }
  state.timers.clear()
  for (const timer of state.finishTimers.values()) clearTimeout(timer)
  state.finishTimers.clear()
  state.callbacks.clear()
  state.lifecycle.clear()
  // 复位读编译期默认值而不是 live 槽：resetToastForTests 跑在 deleteSingleton('kit-config') 之前，
  // 读 live 会把上一个用例注入过的宿主补丁当成基线。
  const toastDefaults = DEFAULT_KIT_CONFIG.runtime.toast
  state.expansion.setState({
    expanded: false,
    expandedScope: null,
    stacking: toastDefaults.enableStacking,
    visibleToasts: toastDefaults.visibleToasts,
    configSnapshot: {
      enableStacking: toastDefaults.enableStacking,
      visibleToasts: toastDefaults.visibleToasts,
      exitDuration: toastDefaults.exitDuration,
      stackGap: toastDefaults.stackGap,
      edgeInset: toastDefaults.edgeInset,
      estimatedHeight: toastDefaults.estimatedHeight,
    },
  })
  state.collapseAt = 0
  state.syncing = false
}

