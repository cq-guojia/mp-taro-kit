import { View } from '@tarojs/components'
import type { CSSProperties } from 'react'
import { usePresence } from '../hooks/use-presence.js'
import { MOTION_DURATION } from '../utils/motion.js'

export type OverlayTone = 'dark' | 'light'
export type OverlayOpacity = 'thin' | 'default' | 'thick'

export interface OverlayProps {
  visible?: boolean
  /** 底色档：dark 纯黑遮罩（默认）/ light 白遮罩 */
  tone?: OverlayTone
  /** 任取一个色值，盖过 tone；默认值仍走配置里的 token */
  color?: string
  /** 浓度档，也可直接给 0~1 的数字；数字档走 CSS 变量，内联 opacity 会盖掉进出场过渡 */
  opacity?: OverlayOpacity | number
  /** 点遮罩是否回调 onClose；只想监听不关闭就给 closable={false} + onClick */
  closable?: boolean
  onClose?: () => void
  onClick?: () => void
  /** 吞掉背后页面的滚动（滚动穿透），走 catchMove；位置保持靠页面壳的节点层级隔离，见 overlay 文档 */
  lockScroll?: boolean
  /** 进出场时长（ms），0 = 不做动画 */
  duration?: number
  /** 退场动画完成后触发一次，见 Popup */
  onExited?: () => void
  className?: string
  style?: CSSProperties
}

/** 遮罩：全库唯一实现。底色取 --mptk-c-overlay-color，不取 --mptk-fg（那是字色，暗色下会变成浅灰蒙版）。 */
export function Overlay({
  visible = true,
  tone = 'dark',
  color,
  opacity = 'default',
  closable = true,
  onClose,
  onClick,
  lockScroll = true,
  duration = MOTION_DURATION,
  onExited,
  className,
  style: styleProp,
}: OverlayProps) {
  const { mounted, open } = usePresence(visible, duration, { onExited })
  if (!mounted) return null

  const numeric = typeof opacity === 'number'
  const names = [
    'mptk-overlay',
    `mptk-overlay--${tone}`,
    numeric ? '' : `mptk-overlay--${opacity}`,
    open ? 'mptk-overlay--open' : '',
    className,
  ]
  const style: CSSProperties = {
    ...(numeric ? { '--mptk-overlay-alpha': String(opacity) } : {}),
    ...(color === undefined ? {} : { backgroundColor: color }),
    ...(duration === MOTION_DURATION ? {} : { transitionDuration: `${String(duration)}ms` }),
    ...styleProp,
  } as CSSProperties

  return (
    <View
      className={names.filter(Boolean).join(' ')}
      style={style}
      catchMove={lockScroll}
      onClick={() => {
        onClick?.()
        if (closable) onClose?.()
      }}
    />
  )
}

