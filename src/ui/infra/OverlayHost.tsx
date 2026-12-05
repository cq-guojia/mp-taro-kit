import { View } from '@tarojs/components'
import { ToastHost } from './ToastHost.js'
import { DialogHost } from './DialogHost.js'
import { useThemeDark } from './use-theme.js'

export interface OverlayHostProps {
  className?: string
}

/**
 * 兼容出口：ToastHost + DialogHost 的组合。
 * Loading 已不提供界面宿主（状态交给 `useLoadingState()` 由消费端自绘），所以不在此列。
 * 新代码推荐按需只挂需要的那一个宿主；本组件保留只为不打断既有消费方。
 */
export function OverlayHost({ className }: OverlayHostProps) {
  const dark = useThemeDark()
  return (
    <View className={['mptk-overlay-host', dark ? 'mptk-dark' : '', className].filter(Boolean).join(' ')}>
      <ToastHost />
      <DialogHost />
    </View>
  )
}
