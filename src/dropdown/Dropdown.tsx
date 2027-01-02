import { View } from '@tarojs/components'
import type { ReactNode } from 'react'
import { Overlay } from '../overlay/Overlay.js'
import { usePresence } from '../hooks/use-presence.js'
import { VisibilityProvider } from '../hooks/visibility-context.js'
import { MOTION_DURATION } from '../utils/motion.js'

export interface DropdownProps {
  open: boolean
  children?: ReactNode
  onClose?: () => void
  /** 是否渲染遮罩，默认渲染 */
  overlay?: boolean
  /** 点遮罩是否关闭，默认关闭 */
  closable?: boolean
  lockScroll?: boolean
  duration?: number
  /** 退场动画完成后触发一次，见 Popup */
  onExited?: () => void
  className?: string
}

/** 下拉面板：只给容器与关闭回调，下拉项内容由 children 注入；遮罩走 layout 那一份。 */
export function Dropdown({
  open,
  children,
  onClose,
  overlay = true,
  closable = true,
  lockScroll = true,
  duration = MOTION_DURATION,
  onExited,
  className,
}: DropdownProps) {
  const { mounted, open: shown } = usePresence(open, duration, { onExited })
  if (!mounted) return null

  const names = ['mptk-dropdown', shown ? 'mptk-dropdown--open' : '']
  const panel = ['mptk-dropdown__panel', className]
  const motionStyle = duration === MOTION_DURATION ? undefined : { transitionDuration: `${String(duration)}ms` }

  return (
    <View className={names.filter(Boolean).join(' ')}>
      {overlay ? (
        <Overlay visible={open} closable={closable} lockScroll={lockScroll} duration={duration} onClose={onClose} />
      ) : null}
      <View className={panel.filter(Boolean).join(' ')} style={motionStyle}>
        <VisibilityProvider visible={open && shown}>{children}</VisibilityProvider>
      </View>
    </View>
  )
}

