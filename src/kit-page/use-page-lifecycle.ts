/**
 * 页面生命周期入口：把本页的 Taro 生命周期接到页面核心上。
 *
 * 页面不调用它时，只要渲染了 `<KitPage>`，由 `<KitPage>` 内部自动驱动同一套核心；
 * 两者同时存在时共用同一核心，不会重复执行相位。
 *
 * 返回值整体保留为常量（不解构），`route` 是 getter：`onLoad` 认领身份时固定，
 * 解构会立刻求值成空串，之后不会更新。
 * 内部模块，不单独作为公开子路径。
 */
import { useRef } from 'react'
import { useDidHide, useDidShow, useLoad, useReady, useUnload } from '@tarojs/taro'
import type { PageLifecycleHandle, PageLifecycleOptions } from './lifecycle-core.js'
import { createPageLifecycle } from './lifecycle-core.js'
import { capturePageLifecycleHost } from './page-lifecycle-host.js'
import {
  getPageLifecycleEntry,
  releasePageLifecycleEntry,
  setPageLifecycleEntry,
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
  const hostRef = useRef<PageLifecycleHost | null>(null)
  if (hostRef.current === null) hostRef.current = capturePageLifecycleHost()
  const host = hostRef.current
  const coreRef = useRef<ReturnType<typeof createPageLifecycle> | null>(null)
  if (coreRef.current === null) {
    const existing = getPageLifecycleEntry(host)
    if (existing !== undefined) {
      existing.owner = 'hook'
      existing.driver = null
      coreRef.current = existing.core
    } else {
      const core = createPageLifecycle(options)
      coreRef.current = core
      setPageLifecycleEntry(host, { core, owner: 'hook', driver: null })
    }
  } else {
    const entry = getPageLifecycleEntry(host)
    if (entry !== undefined && entry.core === coreRef.current) {
      entry.owner = 'hook'
      entry.driver = null
    }
  }
  const core = coreRef.current
  core.update(options)
  core.publish()
  useLoad((params) => {
    core.load(params)
  })
  useReady(() => {
    core.ready()
  })
  useDidShow(() => {
    core.show()
  })
  useDidHide(() => {
    core.hide()
  })
  useUnload(() => {
    core.unload()
    releasePageLifecycleEntry(host, core)
  })
  return core
}
