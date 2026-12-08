import { createSingleton } from '../runtime/singleton.js'
import { getKitConfig } from '../runtime/kit-config.js'
import { createKitStore } from '../store/index.js'
import type { KitStore } from '../store/index.js'
import { createOverlayStack } from '../runtime/overlay-stack.js'
import type { OverlayStack } from '../runtime/overlay-stack.js'
import { createOverlayLifecycle } from './infra/overlay-lifecycle.js'
import type { OverlayLifecycle } from './infra/overlay-lifecycle.js'
import { sharedLoadingSlot } from '../runtime/loading-slot.js'
import type { LoadingSlot } from '../runtime/loading-slot.js'
import type { ButtonSize, ButtonType, ButtonVariant } from './actions/Button.js'
import type { ContentPopupBadge, ContentPopupImage, ContentPopupPosition } from './layout/content-popup/ContentPopup.js'
import type { EdgeOffset } from './layout/edge-offset.js'

/** 对话框按钮只描述外观与身份，不含 JSX；行为由 Host 按 key 驱动。 */
export interface DialogAction {
  readonly key: string
  readonly text: string
  readonly type?: 'default' | 'primary' | 'success' | 'warning' | 'danger'
  readonly variant?: 'solid' | 'soft' | 'outline' | 'ghost'
  /** 与 Popup 底栏按钮共用 Button 尺寸轴，默认 md。 */
  readonly size?: ButtonSize
  readonly color?: string
  readonly loadingText?: string
}

/** 标题交给 ContentPopup 按头部形态排布；icon 档额外给图标与备注，说明恒在 body。 */
export interface DialogContent {
  readonly variant: 'text' | 'icon'
  readonly title?: string
  readonly description: string
  readonly note?: string
  readonly icon?: string
  /** 固定类型给 inline 图标的语义色（var(--mptk-*)），只上色、不带底色。 */
  readonly iconColor?: string
}

/** 三形态：横排 spaced / 竖排 stack / 竖线 joined。 */
export type DialogLayout = 'spaced' | 'stack' | 'joined'

interface DialogPayloadCommon {
  readonly content: DialogContent
  readonly actions: readonly DialogAction[]
  /** 动作来自调用方自定义集合还是默认集合：决定键为 confirm 时该走 onAction 还是 onConfirm。 */
  readonly customActions: boolean
  readonly layout: DialogLayout
  readonly position: ContentPopupPosition
  readonly width?: number | string
  /** 关闭叉默认不给，显式开启。 */
  readonly closeable: boolean
  /** 点遮罩默认不关闭，显式开启时映射为 cancel。 */
  readonly maskClosable: boolean
  readonly badge?: ContentPopupBadge
  readonly headerImage?: ContentPopupImage
  readonly offsets?: EdgeOffset
  readonly lockExceptions: readonly string[]
  /** 发起页面的稳定实例 id；由 KitPage 提供，避免上一页遗留宿主抢到弹窗。 */
  readonly pageKey?: string
  readonly resolve: (confirmed: boolean) => void
  /** 确定前的异步闸门：仅返回 Promise 时转圈并整框屏蔽，同步返回不转圈，reject / false 保持打开可重试。 */
  readonly onConfirm?: () => unknown
  /** 自定义按钮（含键为 confirm 的自定义按钮）的异步闸门，key 为按钮 key；同步返回不转圈。 */
  readonly onAction?: (key: string) => unknown
  /** 闸门拒绝（reject / 显式 false / 同步抛错）时的反馈，保持打开可重试。 */
  readonly onFailed?: (key: string) => void
}

/** 弹窗条目的载荷：命令式 API 只把待渲染数据推进栈，resolve 由 <DialogHost /> 调用。 */
export type DialogPayload = DialogPayloadCommon & { readonly kind: 'alert' | 'confirm' }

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

export interface UIState {
  readonly overlays: OverlayStack<DialogPayload>
  /** 命令弹窗的通用生命周期；与 overlays 共享同一份栈。 */
  readonly dialogLifecycle: OverlayLifecycle<DialogPayload>
  /** Toast 只有 lifecycle 这一份真源；栈由它内部持有，不再从 UIState 暴露第二份引用。 */
  readonly toastLifecycle: OverlayLifecycle<ToastPayload>
  readonly loading: LoadingSlot
  /**
   * 宿主挂载计数，key 为 `${kind}:${pageKey}`（无页身份的宿主记 `${kind}:`）。
   * 全局总数由它求和派生：Taro 每页各有一份宿主，布尔标记会因为任一页卸载就误判全局，
   * 两份独立计数又必然有机会只写一边；一张分槽表同时回答「有没有人挂」和「本页能不能显示」。
   */
  readonly hostScopes: Map<string, number>
  readonly toastTimers: Map<number, readonly ReturnType<typeof setTimeout>[]>
  /** 退场后物理移除的计时器：独立于关闭计时器，避免 close 时误删导致 exiting 节点永久残留。 */
  readonly toastFinishTimers: Map<number, ReturnType<typeof setTimeout>>
  /** 命令层回调，不放进 payload；Host 按 id / seq / phase 守卫后调用。 */
  readonly toastCallbacks: Map<number, (key: string) => void>
  /**
   * 折叠堆叠的全局态：expanded 是交互态，stacking/visibleToasts 是 Toaster 级配置（sonner-native）。
   * 走 store 底座：会变且 ToastHost 订阅，同值短路 + 快照引用稳定。
   */
  readonly toastExpansion: KitStore<ToastExpansionSnapshot>
  /** 收起冷却时间戳：只被命令层读写、不通知 UI，不进 store 快照。 */
  toastCollapseAt: number
  /** 计时同步器重入保护：放在单例里，ESM / CJS 两份入口也只会同步一次。 */
  toastSyncing: boolean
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

/** 全局唯一状态：跨副本单例保证主包 / 分包各副本看到同一份栈、队列与挂载计数。 */
export function uiState(): UIState {
  return createSingleton<UIState>('ui', () => {
    const overlays = createOverlayStack<DialogPayload>()
    const toasts = createOverlayStack<ToastPayload>()
    // Toast 的基线配置来自运行时配置（库默认 ⊕ 宿主补丁），不在代码里再写一份常量。
    const toastDefaults = getKitConfig().runtime.toast
    return {
      overlays,
      dialogLifecycle: createOverlayLifecycle(overlays),
      toastLifecycle: createOverlayLifecycle(toasts),
      loading: sharedLoadingSlot(),
      hostScopes: new Map<string, number>(),
      toastTimers: new Map<number, readonly ReturnType<typeof setTimeout>[]>(),
      toastFinishTimers: new Map<number, ReturnType<typeof setTimeout>>(),
      toastCallbacks: new Map<number, (key: string) => void>(),
      toastExpansion: createKitStore<ToastExpansionSnapshot>(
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
      toastCollapseAt: 0,
      toastSyncing: false,
    }
  })
}
