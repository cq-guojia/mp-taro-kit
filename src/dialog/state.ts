import { createSingleton } from '../utils/singleton.js'
import { createOverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import type { OverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import { overlayState } from '../overlay/state.js'
import type { ButtonSize } from '../button/Button.js'
import type {
  ContentPopupBadge,
  ContentPopupImage,
  ContentPopupPosition,
} from '../content-popup/ContentPopup.js'
import type { EdgeOffset } from '../utils/edge-offset.js'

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

/** 对话框状态：生命周期包在浮层条目栈上，栈实例归 overlay。 */
export interface DialogState {
  readonly lifecycle: OverlayLifecycle<DialogPayload>
}

export function dialogState(): DialogState {
  return createSingleton<DialogState>('dialog', () => ({
    lifecycle: createOverlayLifecycle(overlayState().overlays),
  }))
}

/**
 * 仅供单测清空全局状态；产品代码不要调用。
 * @internal d.ts 里不出现，避免被当成业务 API。
 */
export function resetDialogForTests(): void {
  dialogState().lifecycle.clear((payload) => payload.resolve(false))
}

