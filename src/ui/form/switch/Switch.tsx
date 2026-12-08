import { View } from '@tarojs/components'
import type { CSSProperties, ReactNode } from 'react'
import { CONTROL_SIZE_DEFAULT } from '../../../design/index.js'
import { getKitConfig } from '../../../runtime/kit-config.js'
import { resolveControlColor, resolveControlInk, type ControlColor } from '../control-color.js'
import { buttonColorPolicyFromKitConfig } from '../../actions/color-roles.js'
import { useAsyncChange } from '../useAsyncChange.js'
import { useControlGate } from '../../infra/popup-lock/index.js'
import { Spinner } from '../../feedback/spinner/index.js'

/** 控件高度档，取值来自 --mptk-control-h-*。 */
export type SwitchSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

/** round = 传统圆形滑块；block = 圆角方形，两侧可放文字或图标。 */
export type SwitchShape = 'round' | 'block'

export interface SwitchProps {
  /** 宿主给的真值；组件完全受控。 */
  checked: boolean
  /** 返回 Promise 时立刻转圈、位置不动，成功后由宿主把新值传回来；失败只回调 onFailed，不回弹。 */
  onChange?: (next: boolean) => unknown
  /** 异步失败时通知宿主回滚自己的值。 */
  onFailed?: () => void
  size?: SwitchSize
  shape?: SwitchShape
  /** 选中态主色：内置色名或任意 CSS 色值，默认绿（微信原生开关的绿）。 */
  color?: ControlColor
  /** 关侧内容：block 形态放在轨道左侧，round 形态放在滑块里。 */
  offContent?: ReactNode
  /** 开侧内容：block 形态放在轨道右侧，round 形态放在滑块里。 */
  onContent?: ReactNode
  disabled?: boolean
  /** 外部驱动的等待态。 */
  loading?: boolean
  /** 光板开关的转圈节点；不给就用全库共用的自绘 Spinner。有内容位时不画转圈，改由底色呼吸。 */
  loadingContent?: ReactNode
  /**
   * 不变色：轨道底色恒为 `color` 指定的主色，只有滑块位置区分状态。
   * 给图标 / 文字型开关用，避免整块变色跟图标抢注意力。默认 false（关灰、开主色）。
   */
  keepColor?: boolean
  /** 浮层锁里的身份；配在 Popup 的 lockExceptions 里即可在整框屏蔽时仍可操作。 */
  lockKey?: string
  className?: string
}

export function Switch({
  checked,
  onChange,
  onFailed,
  size = CONTROL_SIZE_DEFAULT,
  shape = 'round',
  color,
  offContent,
  onContent,
  disabled = false,
  loading = false,
  loadingContent,
  keepColor = false,
  lockKey,
  className,
}: SwitchProps) {
  const gate = useControlGate(lockKey)
  const { display, busy, change } = useAsyncChange(checked, onChange, disabled || gate.locked, loading, onFailed)
  const on = display
  const locked = disabled || gate.locked || loading || busy
  const { className: colorClass, inlineColor } = resolveControlColor('mptk-switch', color)
  // 自定义色按构建期同一判据现算两组字色，由容器选择器按明暗切换；
  // 同屏明暗并排时不能靠全局主题状态猜，否则内层容器会吃外层的字色。
  const policy = buttonColorPolicyFromKitConfig(getKitConfig())
  const lightInk = resolveControlInk(inlineColor, policy, 'light')
  const darkInk = resolveControlInk(inlineColor, policy, 'dark')
  const custom = inlineColor !== undefined
  const inkStyle = custom && lightInk !== undefined && darkInk !== undefined
    ? ({
      '--mptk-control-on-light': lightInk,
      '--mptk-control-on-dark': darkInk,
    } as CSSProperties)
    : undefined
  /* 圆形形态没有两侧，开 / 关内容放进滑块里。 */
  const thumbContent = shape === 'round' ? (on ? onContent : offContent) : undefined
  const filled = (node: ReactNode): boolean => node !== undefined && node !== null && node !== false
  const hasThumbContent = filled(thumbContent)
  /* 有内容位（滑块里的图标，或方形两侧的文字 / 图标）时，等待态不再盖转圈 ——
     转圈会压住内容，改成整块底色呼吸；只有「光板」开关才继续用转圈。 */
  const hasContent = hasThumbContent || (shape === 'block' && (filled(offContent) || filled(onContent)))
  const names = [
    'mptk-switch',
    `mptk-switch--${size}`,
    `mptk-switch--${shape}`,
    on ? 'mptk-switch--on' : '',
    colorClass,
    custom ? 'mptk-switch--custom' : '',
    locked ? 'mptk-switch--locked' : '',
    busy ? 'mptk-switch--busy' : '',
    busy && hasContent ? 'mptk-switch--breathe' : '',
    keepColor ? 'mptk-switch--keep-color' : '',
    gate.exempt ? 'mptk-switch--lock-exempt' : '',
    className,
  ]
  /* 轨道底色是状态色本身的真源，自定义色值只在选中态内联：关态必须留给 track 灰。
     不变色模式下底色恒为主色，所以自定义色值也一直挂着。 */
  const trackStyle = (on || keepColor) && inlineColor !== undefined ? { backgroundColor: inlineColor } : undefined

  return (
    <View className={names.filter(Boolean).join(' ')} style={inkStyle} onClick={() => change(!on)}>
      <View className="mptk-switch__track" style={trackStyle}>
        <View className="mptk-switch__veil" />
        <View className="mptk-switch__thumb">
          {busy && !hasContent ? (
            loadingContent ?? <Spinner size={16} color={inlineColor} className="mptk-switch__spinner" />
          ) : hasThumbContent ? (
            <View className="mptk-switch__icon">{thumbContent}</View>
          ) : null}
        </View>
        {shape === 'block' ? (
          <View className="mptk-switch__sides">
            <View className="mptk-switch__side mptk-switch__side--off">{offContent}</View>
            <View className="mptk-switch__side mptk-switch__side--on">{onContent}</View>
          </View>
        ) : null}
      </View>
    </View>
  )
}
