import { useContext, useEffect } from 'react'
import { View, Text } from '@tarojs/components'
import { markHostMounted, markHostUnmounted } from '../commands.js'
import { uiState } from '../state.js'
import { KitPageKeyContext } from './page-key-context.js'
import { hostMountScope } from './host-scope.js'
import { useLoadingState } from './use-store.js'
import { useThemeDark } from './use-theme.js'

export interface LoadingHostProps {
  className?: string
  /** 提示文案；不传用库默认「加载中」。宿主改文案时在 createKitApp 里包一层传进来。 */
  text?: string
}

/**
 * 全局 Loading 命令的渲染宿主：app 入口挂一次即可，不带遮罩。
 *
 * 三种身份，行为不同：
 * - 有页 id（KitPage 正常渲染）→ 只画本页句柄，卸载时回收本页句柄；
 * - 无 Provider（宿主自己 import 手动挂）→ 认领无页归属的句柄，当全局兜底宿主；
 * - 有 Provider 但取不到页面身份（pageKey 为 null）→ 不认领、不挂载、不清空，
 *   与 DialogHost 的「null 不认领」保持一致，避免把兜底宿主的句柄当成自己的清掉。
 */
export function LoadingHost({ className, text = '加载中' }: LoadingHostProps) {
  const dark = useThemeDark()
  const pageKey = useContext(KitPageKeyContext)
  /** null = 拿不到页面身份；'' = 手动挂载的兜底宿主；其余是本页 id。 */
  const scope = hostMountScope(pageKey)
  const loading = useLoadingState(scope ?? '')

  useEffect(() => {
    if (scope === null) return undefined
    markHostMounted('loading', scope || undefined)
    return () => {
      markHostUnmounted('loading', scope || undefined)
      uiState().loading.clear(scope)
    }
  }, [scope])

  if (scope === null || !loading.active) return null
  return (
    <View className={['mptk-loading-host', dark ? 'mptk-dark' : '', className].filter(Boolean).join(' ')}>
      <View className="mptk-loading">
        <Text className="mptk-loading__text">{text}</Text>
      </View>
    </View>
  )
}
