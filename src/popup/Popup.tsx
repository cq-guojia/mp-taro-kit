import { useSyncExternalStore } from 'react'
import { View } from '@tarojs/components'
import type { CSSProperties, ReactNode } from 'react'
import { safeAreaState } from '../utils/safe-area.js'
import { Button } from '../button/Button.js'
import { CloseGlyph } from '../close-glyph/CloseGlyph.js'
import { type EdgeOffset } from '../utils/edge-offset.js'
import { cssLength, designToPx, pxString } from '../utils/css-length.js'
import { closeOffsetVars } from './close-offset.js'
import { resolveCloseStyle, type PopupCloseShape } from './close-style.js'
import {
  isOnOverlayClosePosition,
  isOutsideClosePosition,
  resolveClosePosition,
  type PopupClosePosition,
  type PopupPosition,
} from './close-position.js'
import { LayerLockContext, useLayerLock } from '../hooks/use-layer-lock.js'
import { decideGate, mergeNestedLock } from '../utils/gate-decide.js'
import type { PopupLockState } from '../utils/gate-decide.js'
import { Overlay, type OverlayOpacity, type OverlayTone } from '../overlay/Overlay.js'
import { usePresence } from '../hooks/use-presence.js'
import { VisibilityProvider } from '../hooks/visibility-context.js'
import { MOTION_DURATION } from '../utils/motion.js'
import { isTopAnchored, resolveBottomInset, resolveTopInset, TOP_BREATH_PX, type TopInsetLevel } from '../utils/safe-inset.js'

export type { PopupClosePosition, PopupPosition } from './close-position.js'
export type { PopupCloseShape } from './close-style.js'

/**
 * 顶部让位：`none` 不让；`status-bar` 只让状态栏；`nav-bar` 让状态栏 + 导航栏（避开胶囊）。
 * 页面 `navigationStyle: 'custom'` 时 fixed 从屏幕顶起，必须让；不传时按位置推导。
 */
export type PopupInsetTop = TopInsetLevel

/** 面板圆角尺寸档：平角 / 小 / 中 / 大；只作用于圆角已开启（round 或居中档）的面板。 */
export type PopupRoundSize = 'none' | 'sm' | 'md' | 'lg'

/** 面板表面：`panel`（默认，有底色 / 内边距 / 圆角）或 `none`（裸壳，只留遮罩 / 浮起 / 关闭能力，内容自己画）。 */
export type PopupSurface = 'panel' | 'none'

/**
 * 内容内边距：数字四边统一，或按边给；单位 px。
 * 替换面板预留的 16px（--mptk-space-4），不替换让位——让位独立加在 body 上，两者相加。
 */
export type PopupContentPadding = number | Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>

export interface PopupProps {
  open: boolean
  /**
   * 首帧的展开状态；默认 false = 先挂载关闭态、下一帧再展开，挂载即 open 也有进场过渡。
   * 确实需要首帧直接展开不播动画时显式传 true；animateOnMount 是它的命令侧旧别名。
   */
  initialOpen?: boolean
  /** 命令弹窗专用旧别名，等价于 initialOpen=false；新调用方用 initialOpen */
  animateOnMount?: boolean
  /** 退场动画完成后触发一次；外部状态源据此做物理清理，逻辑关闭只翻 open */
  onExited?: () => void
  position?: PopupPosition
  children?: ReactNode
  onClose?: () => void
  /** 是否渲染遮罩，默认渲染 */
  overlay?: boolean
  /** 遮罩底色档：dark 黑（默认）/ light 泛白；透传给内部 Overlay */
  overlayTone?: OverlayTone
  /** 遮罩浓度档：thin / default（默认）/ thick；透传给内部 Overlay */
  overlayOpacity?: OverlayOpacity
  /** 点遮罩是否关闭，默认关闭 */
  closable?: boolean
  lockScroll?: boolean
  duration?: number
  className?: string
  /** 面板表面，默认 `panel`（有底色 / 内边距 / 圆角）；`none` 是裸壳，只留浮层能力，内容自己画 */
  surface?: PopupSurface
  /** 面板圆角，默认关（平角）；开时尺寸由 roundSize 决定 */
  round?: boolean
  /** 面板圆角尺寸档：none / sm / md（默认）/ lg；居中档恒圆，贴边档需同时开 round */
  roundSize?: PopupRoundSize
  /** 显示关闭按钮，默认关；bottom / center / top 档支持，左右抽屉忽略 */
  closeable?: boolean
  /** 关闭按钮形状，默认 circle（正圆）；rounded 为圆角方 */
  closeShape?: PopupCloseShape
  /** 关闭按钮是否带描边，默认 true；与 closeBackground 组合出核心 Button 的四种底色形态 */
  closeBorder?: boolean
  /** 关闭按钮底色，默认透明（false）；传 true 走实底，描边轴单独决定有无边 */
  closeBackground?: boolean
  /** 关闭按钮位置：按面板形态取可用档，不传用该形态默认值；左右抽屉忽略 */
  closePosition?: PopupClosePosition
  /** 关闭按钮四向微调，叠加在 closePosition 档位之上；正=向内收、负=向外伸。 */
  closeOffset?: EdgeOffset
  /**
   * 顶部让位：status-bar 只让状态栏，nav-bar 再让导航栏（避开胶囊）。
   * 不传时按位置推导：top/left/right 默认 nav-bar，bottom/center 默认 none。
   * 真值来自 runtime 注入（getWindowInfo + 胶囊几何）；未注入时走 CSS env() 兜底。
   */
  insetTop?: PopupInsetTop
  /** 内容内边距：替换面板预留的 16px，不替换让位；数字四边统一，对象按边给（未给的边留默认） */
  contentPadding?: PopupContentPadding
  /** 面板内联样式：ImagePopup 用它让裸壳面板贴合图片宽度；不传走各档位默认 */
  panelStyle?: CSSProperties
  /** 异步操作进行中：整框屏蔽，操作完成才解锁；与 locked 取或 */
  busy?: boolean
  /** 外部强制锁：所有控件不可点、三条关闭路径全封，直到解锁 */
  locked?: boolean
  /** 锁期间的例外键：'close' / 'overlay' 或按钮自己的 lockKey */
  lockExceptions?: readonly string[]
}

/** 弹出层：遮罩 + 定位面板，面板高度由 children 撑开；超高要滚由调用方在 children 里包 scroll-view 并给高。 */
export function Popup({
  open,
  initialOpen = false,
  animateOnMount = false,
  onExited,
  position = 'bottom',
  children,
  onClose,
  overlay = true,
  overlayTone,
  overlayOpacity,
  closable = true,
  lockScroll = true,
  duration = MOTION_DURATION,
  className,
  surface = 'panel',
  round = false,
  roundSize = 'md',
  closeable = false,
  closeShape = 'circle',
  closeBorder = true,
  closeBackground = false,
  closePosition,
  closeOffset,
  insetTop,
  contentPadding,
  panelStyle,
  busy = false,
  locked = false,
  lockExceptions,
}: PopupProps) {
  const { mounted, open: shown } = usePresence(open, duration, {
    initialOpen: initialOpen && !animateOnMount,
    onExited,
  })
  const outerLock = useLayerLock()
  const safeStore = safeAreaState()
  const safeSnapshot = useSyncExternalStore(safeStore.subscribe, safeStore.getSnapshot, safeStore.getSnapshot)
  if (!mounted) return null

  // 嵌套浮层继承外层锁；例外必须两层都放行才算放行，避免内层绕过外层锁。
  const lockState: PopupLockState = mergeNestedLock(
    outerLock,
    { blocked: busy || locked, exceptions: lockExceptions },
  )
  const blocked = lockState.blocked
  const overlayExempt = decideGate(lockState, 'overlay').exempt

  // 让位只对上 / 左 / 右生效：先按位置判定，center / bottom 即使传了 insetTop 也强制 none。
  const resolvedInset: PopupInsetTop = isTopAnchored(position) ? insetTop ?? 'nav-bar' : 'none'
  // 面板贴边定位不动，让位只加在内容上：WebView / Skyline 同一套几何。
  // 未注入真值时为 0，由 CSS 的 env() 兜底。
  const inset = resolveTopInset(resolvedInset, safeSnapshot)

  // 面板四边 padding：默认走 CSS 的 --mptk-space-4，显式传入的边按 750 设计稿口径覆盖。
  const pad: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>> =
    typeof contentPadding === 'number'
      ? { top: contentPadding, right: contentPadding, bottom: contentPadding, left: contentPadding }
      : contentPadding ?? {}
  // 顶部：安全区真值（逻辑 px）与显式 contentPadding（750 稿）同一目的取较大者，不累加。
  // 比较前把设计稿值折算到逻辑 px，避免 rpx 与 px 直接比大小；安全区胜出输出 px，设计稿胜出输出 cssLength。
  const topPadCss = (() => {
    if (inset.paddingTop > 0) {
      // resolveTopInset 保证 paddingTop ≥ TOP_BREATH_PX：pad.top 未传时 targetPx 就是呼吸值，
      // 必然走上面的安全区胜出分支，这里只剩显式设计稿值可比。
      const targetPx = pad.top === undefined ? TOP_BREATH_PX : designToPx(pad.top)
      if (inset.paddingTop >= targetPx) return pxString(inset.paddingTop)
      // pad.top 未传时不可能走到这里（paddingTop ≥ 呼吸值已在上面返回），undefined 臂仅作类型收窄。
      return pad.top === undefined ? undefined : cssLength(pad.top)
    }
    return pad.top === undefined ? undefined : cssLength(pad.top)
  })()
  const anchoredBottom = position === 'bottom' || position === 'left' || position === 'right'
  const bottomInset = anchoredBottom ? resolveBottomInset(safeSnapshot).paddingBottom : 0
  const bottomPadCss = (() => {
    if (bottomInset > 0) {
      // 未显式传 pad.bottom 时与 CSS 默认底部呼吸值 --mptk-space-4（16px）取较大者，避免小安全区反而压小留白。
      const targetPx = pad.bottom === undefined ? TOP_BREATH_PX : designToPx(pad.bottom)
      if (bottomInset >= targetPx) return pxString(bottomInset)
      // pad.bottom 未传时不可能走到这里（targetPx 为呼吸值，需保留 undefined 收窄）。
      return pad.bottom === undefined ? undefined : cssLength(pad.bottom)
    }
    return pad.bottom === undefined ? undefined : cssLength(pad.bottom)
  })()
  const rightPadCss = pad.right === undefined ? undefined : cssLength(pad.right)
  const leftPadCss = pad.left === undefined ? undefined : cssLength(pad.left)
  const padStyle: CSSProperties | undefined =
    topPadCss === undefined && rightPadCss === undefined && bottomPadCss === undefined && leftPadCss === undefined
      ? undefined
      : {
          ...(topPadCss === undefined ? null : { paddingTop: topPadCss }),
          ...(bottomPadCss === undefined ? null : { paddingBottom: bottomPadCss }),
          ...(rightPadCss === undefined ? null : { paddingRight: rightPadCss }),
          ...(leftPadCss === undefined ? null : { paddingLeft: leftPadCss }),
        }

  // 关闭按钮按面板形态取档：左右抽屉直接不渲染；不支持的位置回落到该形态默认值。
  const resolvedClosePosition = resolveClosePosition(position, closePosition)
  const closeOutside = resolvedClosePosition !== null && isOutsideClosePosition(resolvedClosePosition)
  const closeOnOverlay = resolvedClosePosition !== null && isOnOverlayClosePosition(resolvedClosePosition)
  const closeStyle = resolveCloseStyle(closeShape, closeBorder, closeBackground)

  const names = [
    'mptk-popup',
    `mptk-popup--${position}`,
    surface === 'none' ? 'mptk-popup--surface-none' : '',
    round ? 'mptk-popup--round' : '',
    `mptk-popup--radius-${roundSize}`,
    resolvedInset === 'none' ? '' : `mptk-popup--inset-${resolvedInset}`,
    closeOutside ? 'mptk-popup--close-outside' : '',
    blocked ? 'mptk-popup--blocked' : '',
    shown ? 'mptk-popup--open' : '',
  ]
  const panel = ['mptk-popup__panel', `mptk-popup__panel--${position}`, className]

  const motionStyle: CSSProperties | undefined =
    duration === MOTION_DURATION ? undefined : { transitionDuration: `${String(duration)}ms` }
  const mergedPanelStyle: CSSProperties | undefined =
    padStyle === undefined && motionStyle === undefined && panelStyle === undefined
      ? undefined
      : { ...padStyle, ...motionStyle, ...panelStyle }

  return (
    <LayerLockContext.Provider value={lockState}>
    <View className={names.filter(Boolean).join(' ')}>
      {overlay ? (
        <Overlay
          visible={shown}
          tone={overlayTone}
          opacity={overlayOpacity}
          closable={closable && (!blocked || overlayExempt)}
          lockScroll={lockScroll}
          duration={duration}
          onClose={onClose}
        />
      ) : null}
      <View
        className={panel.filter(Boolean).join(' ')}
        style={mergedPanelStyle}
        catchMove={blocked}
      >
        {/* 两档 body 都用 View 直出：面板高度由 children 撑开，不写死 35vh。
            要滚由调用方自己在 children 里包 scroll-view 并给确定高（长列表 / 长图走这条，
            与 ImagePopup 长图档一致）；surface 只差底色 / 内边距 / 圆角。 */}
        <View className="mptk-popup__body">
          <VisibilityProvider visible={open && shown}>{children}</VisibilityProvider>
        </View>
        {/* 关闭按钮必须排在内容容器后面：Skyline 下 scroll-view 是原生视图、绘制在后，
            放前面会被它盖住，点上去没反应。按钮复用核心 Button 的 xs 档与按压变色。 */}
        {closeable && onClose && resolvedClosePosition !== null ? (
          <Button
            glyph={<CloseGlyph size={25.6} />}
            size="xs"
            type="default"
            variant={closeStyle.variant}
            radius={closeStyle.radius}
            className={[
              'mptk-popup__close',
              `mptk-popup__close--${resolvedClosePosition}`,
              closeOnOverlay ? 'mptk-popup__close--on-overlay' : '',
              closeStyle.translucent ? 'mptk-popup__close--translucent' : 'mptk-popup__close--solid-bg',
            ].filter(Boolean).join(' ')}
            style={closeOffsetVars(closeOffset) as CSSProperties}
            onClick={onClose}
            lockKey="close"
          />
        ) : null}
      </View>
    </View>
    </LayerLockContext.Provider>
  )
}

