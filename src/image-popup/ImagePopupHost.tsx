import { useContext, useEffect, useState } from 'react'
import { View } from '@tarojs/components'
import { ImagePopup } from './ImagePopup.js'
import { imagePopupState } from './state.js'
import { useOverlayLifecycle } from '../overlay/use-overlay-lifecycle.js'
import {
  hostMountScope,
  isHostMounted,
  markHostMounted,
  markHostUnmounted,
} from '../utils/host-mounts.js'
import { PageKeyContext } from '../hooks/use-page-context.js'
import { nextGlobalSeq } from '../utils/singleton.js'

export interface ImagePopupHostProps {
  className?: string
}

/**
 * showImagePopup / hideImagePopup 的渲染宿主：按页 scope 认领条目，
 * 一条载荷只归一个宿主；关闭时结算 Promise，退场完成后物理清理。
 */
export function ImagePopupHost({ className }: ImagePopupHostProps) {
  const pageKey = useContext(PageKeyContext)
  /** null = 页面身份未就绪；'' = 手动挂载的兜底宿主；其余是本页 id。 */
  const scope = hostMountScope(pageKey)
  const state = imagePopupState()
  const [token] = useState(() => `mptk-image-popup-host-${String(nextGlobalSeq('image-popup-host'))}`)
  const { entries } = useOverlayLifecycle(state.lifecycle, { token, scope: pageKey })
  const visible = entries.filter((entry) => state.lifecycle.owns(entry.id, token))

  useEffect(() => {
    // 身份未就绪时不登记：别让命令侧以为本页有宿主、实际没人认领。
    if (scope === null) return undefined
    let active = true
    markHostMounted('image-popup', scope || undefined)
    return () => {
      active = false
      markHostUnmounted('image-popup', scope || undefined)
      // 延迟一微任务结算，避免 React StrictMode 同拍卸载-重挂误关弹窗。
      queueMicrotask(() => {
        if (active) return
        const snapshot = state.lifecycle.getSnapshot()
        for (const id of state.lifecycle.release(token)) {
          const payload = state.lifecycle.dismiss(id)
          if (payload !== undefined && snapshot.find((entry) => entry.id === id)?.phase === 'open') {
            payload.resolve()
          }
        }
        if (!isHostMounted('image-popup')) {
          state.lifecycle.clear((payload) => payload.resolve())
        }
      })
    }
  }, [token, scope])

  const requestClose = (id: number): void => {
    state.lifecycle.close(id, (payload) => payload.resolve())
  }
  const finish = (id: number): void => {
    state.lifecycle.finish(id)
  }

  return (
    <View className={['mptk-command-host', 'mptk-image-popup-host', className].filter(Boolean).join(' ')}>
      {visible.map((entry) => {
        const { options } = entry.payload
        const exiting = entry.phase === 'exiting'
        return (
          <ImagePopup
            key={entry.id}
            {...options}
            open={!exiting}
            onClose={() => {
              if (exiting) return
              options.onClose?.()
              requestClose(entry.id)
            }}
            onExited={() => {
              if (!exiting) return
              options.onExited?.()
              finish(entry.id)
            }}
          />
        )
      })}
    </View>
  )
}
