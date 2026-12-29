import { useEffect, useState } from 'react'
import { useDidShow } from '@tarojs/taro'
import { resolveRendererInfo, type RendererInfo } from '../utils/renderer.js'

function sameInfo(a: RendererInfo, b: RendererInfo): boolean {
  return a.renderer === b.renderer && a.source === b.source && a.reason === b.reason
}

/**
 * 响应式读取当前页面真实渲染引擎：首帧按统一口径求值，挂载后与 `onShow` 时复核，
 * 避免 `page.renderer` 在首帧尚未挂载完成时停留在旧兜底值。
 */
export function useRendererInfo(): RendererInfo {
  const [info, setInfo] = useState<RendererInfo>(() => resolveRendererInfo())
  const sync = (): void => {
    const next = resolveRendererInfo()
    setInfo((prev) => (sameInfo(prev, next) ? prev : next))
  }
  useEffect(() => {
    sync()
  }, [])
  useDidShow(() => {
    sync()
  })
  return info
}
