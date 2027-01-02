import { useSyncExternalStore } from 'react'
import { ScrollView, View } from '@tarojs/components'
import type { ReactNode } from 'react'
import { safeAreaState } from '../utils/safe-area.js'
import { Overlay, type OverlayOpacity, type OverlayTone } from '../overlay/Overlay.js'
import { usePresence } from '../hooks/use-presence.js'
import { VisibilityProvider } from '../hooks/visibility-context.js'
import { LayerLockContext, useLayerLock } from '../hooks/use-layer-lock.js'
import { decideGate, mergeNestedLock, type PopupLockState } from '../utils/gate-decide.js'
import { MOTION_DURATION } from '../utils/motion.js'
import { resolveBottomInset, resolveTopInset } from '../utils/safe-inset.js'

export type DrawerSide = 'left' | 'right'

export interface DrawerProps {
  open: boolean
  side?: DrawerSide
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
  /** 内容区纵向滚动条显隐，默认隐藏 */
  showScrollbar?: boolean
  duration?: number
  /** 退场动画完成后触发一次，见 Popup */
  onExited?: () => void
  className?: string
}

/** 侧滑面板：不用 Skyline 独占手势 API，两端表现一致；遮罩走 layout 那一份。 */
export function Drawer({
  open,
  side = 'left',
  children,
  onClose,
  overlay = true,
  overlayTone,
  overlayOpacity,
  closable = true,
  lockScroll = true,
  showScrollbar = false,
  duration = MOTION_DURATION,
  onExited,
  className,
}: DrawerProps) {
  const { mounted, open: shown } = usePresence(open, duration, { onExited })
  const outerLock = useLayerLock()
  const safeStore = safeAreaState()
  const snapshot = useSyncExternalStore(safeStore.subscribe, safeStore.getSnapshot, safeStore.getSnapshot)
  if (!mounted) return null

  const lockState: PopupLockState = mergeNestedLock(outerLock, { blocked: false })
  const blocked = lockState.blocked
  const overlayExempt = decideGate(lockState, 'overlay').exempt

  // 抽屉与 Popup 左右档同口径：面板贴边，让位单独加在内容上。
  const inset = resolveTopInset('nav-bar', snapshot)
  const bodyStyle = inset.paddingTop > 0 ? { paddingTop: `${inset.paddingTop}px` } : undefined
  // 底部横条留白 = max(呼吸, 横条)，放在滚动内容末尾的尾距 View 上（随内容滚、能滑上去），
  // 不写在面板/ScrollView 自身上——那会把全高抽屉的滚动可视区截短、滚不到底。
  // 未注入时不写，交 CSS 尾距兜底。
  const bottomPadding = resolveBottomInset(snapshot).paddingBottom
  const tailStyle = bottomPadding > 0 ? { paddingBottom: `${bottomPadding}px` } : undefined

  const names = ['mptk-drawer', `mptk-drawer--${side}`, shown ? 'mptk-drawer--open' : '']
  const panel = ['mptk-drawer__panel', `mptk-drawer__panel--${side}`, className]
  const motionStyle = duration === MOTION_DURATION ? undefined : { transitionDuration: `${String(duration)}ms` }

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
        <View className={panel.filter(Boolean).join(' ')} style={motionStyle} catchMove={blocked}>
          <ScrollView
            scrollY
            enhanced
            showScrollbar={showScrollbar}
            className={showScrollbar ? 'mptk-drawer__body' : 'mptk-drawer__body mptk-drawer__body--hide-bar'}
            style={bodyStyle}
          >
            <VisibilityProvider visible={open && shown}>{children}</VisibilityProvider>
            <View className="mptk-drawer__tail" style={tailStyle} />
          </ScrollView>
        </View>
      </View>
    </LayerLockContext.Provider>
  )
}

