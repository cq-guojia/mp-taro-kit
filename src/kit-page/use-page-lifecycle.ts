/**
 * 页面生命周期入口：把本页的 Taro 生命周期接到页面核心上。
 *
 * 页面不调用它时，只要渲染了 `<KitPage>`，由 `<KitPage>` 内部自动驱动同一套核心；
 * 两者同时存在时共用同一核心，不会重复执行相位。同一页重复调用时只有首个认领的 hook
 * 生效（更新选项与驱动事件），其余共享核心并告警一次。
 *
 * 返回值整体保留为常量（不解构），`route` 是 getter：`onLoad` 认领身份时固定，
 * 解构会立刻求值成空串，之后不会更新。
 * 内部模块，不单独作为公开子路径。
 */
import { useEffect, useRef } from 'react'
import { useDidHide, useDidShow, useLoad, useReady, useUnload } from '@tarojs/taro'
import { usePageKey } from '../hooks/use-page-context.js'
import { nextGlobalSeq } from '../utils/singleton.js'
import type { PageLifecycleHandle, PageLifecycleOptions } from './lifecycle-core.js'
import { createPageLifecycle } from './lifecycle-core.js'
import { hasPageReadyPassed, resolvePageLifecycleHost } from './page-lifecycle-host.js'
import {
  createPageLifecycleEntry,
  getPageLifecycleEntry,
  isPageLifecycleHookOwner,
  notifyPageLifecycleIdentityChange,
  ownsPageLifecycleDriver,
  registerPageLifecycleHookDriver,
  releasePageLifecycleEntry,
  rekeyPageLifecycleEntry,
  setPageLifecycleEntry,
  unregisterPageLifecycleDriver,
  type PageLifecycleHost,
} from './page-lifecycle-slot.js'

export type { PageLifecycleHandle, PageLifecycleOptions }

/**
 * 页面生命周期 hook：相位按 `load → ready → show` 串行，`onShow` 会等 `onReady` 结束。
 * 每个相位先跑行为 `on*`、再跑宿主回调、最后跑 `after*`；返回 `false` 中止后续相位。
 * `hide` / `unload` 同样接入行为与页面回调；正常卸载会先执行 `onUnload` 相位再收口。
 *
 * @param options 页面生命周期回调、停止善后与行为调度选择。
 * @returns 含 `route` / `stop` / `behaviors` 的常量句柄；不需要 `stop` 时可以忽略返回值。
 */
export function usePageLifecycle(options: PageLifecycleOptions = {}): PageLifecycleHandle {
  const contextPageKey = usePageKey()
  const hostRef = useRef<PageLifecycleHost | null>(null)
  if (hostRef.current === null) hostRef.current = resolvePageLifecycleHost(contextPageKey)
  const host = hostRef.current
  const tokenRef = useRef<{ order: number } | null>(null)
  if (tokenRef.current === null) {
    tokenRef.current = { order: nextGlobalSeq('page-lifecycle-hook') }
  }
  const token = tokenRef.current
  const optionsRef = useRef(options)
  optionsRef.current = options
  const coreRef = useRef<ReturnType<typeof createPageLifecycle> | null>(null)
  if (coreRef.current === null) {
    const existing = getPageLifecycleEntry(host)
    if (existing !== undefined) {
      if (existing.owner !== 'hook') {
        existing.owner = 'hook'
        existing.driver = null
        existing.core.update(options)
      }
      coreRef.current = existing.core
    } else {
      const core = createPageLifecycle(
        options,
        host.instance === null ? host.key : undefined,
        host.deferredIdentity,
      )
      coreRef.current = core
      setPageLifecycleEntry(host, createPageLifecycleEntry(core, 'hook'))
    }
  }
  const core = coreRef.current
  if (isPageLifecycleHookOwner(host, core, token)) core.update(options)
  core.publish()

  useEffect(() => {
    registerPageLifecycleHookDriver(host, core, token, token.order, () => {
      core.update(optionsRef.current)
    })
    return () => {
      unregisterPageLifecycleDriver(host, core, token, 'hook')
    }
  }, [host, core, token])

  // 晚挂载兜底：下一拍仍未收到 onLoad 时跳过 load；页面实例已过 onReady 才一并跳过 ready。
  // 正常小程序顺序 onLoad → onShow → onReady，不能因 onShow 先到就跳过 ready。
  useEffect(() => {
    const timer = setTimeout(() => {
      core.settleMissedPhases(hasPageReadyPassed(host))
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [core, host])

  const owns = (): boolean => ownsPageLifecycleDriver(host, core, token, 'hook')
  const adoptIdentity = (): void => {
    if (!host.deferredIdentity) return
    const key = core.adoptCurrentPageKey()
    rekeyPageLifecycleEntry(host, core, key)
    notifyPageLifecycleIdentityChange(host, core)
  }
  useLoad((params) => {
    if (owns()) core.load(params)
  })
  useReady(() => {
    if (owns()) core.ready()
  })
  useDidShow(() => {
    if (!owns()) return
    adoptIdentity()
    core.settleMissedPhases(hasPageReadyPassed(host))
    core.show()
  })
  useDidHide(() => {
    if (!owns()) return
    adoptIdentity()
    core.settleMissedPhases(hasPageReadyPassed(host))
    core.hide()
  })
  useUnload(() => {
    if (!owns()) return
    core.unload()
    releasePageLifecycleEntry(host, core)
  })
  return core
}
