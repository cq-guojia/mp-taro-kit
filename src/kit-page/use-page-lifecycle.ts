/**
 * 页面生命周期入口：一个 hook 接管本页的 load / ready / show 三个相位。
 *
 * 相位由 Taro 的页面 hooks 触发，顺序由核心串行保证：启动门 → load → ready → show。
 * 停止用返回的 `stop()`，全局兜底仍由 `createKitApp` 的 `kitPage.onLifecycleStop` 装配。
 *
 * 只用于页面组件：内部依赖 Taro 的页面级 hooks（`useLoad` / `useReady` / `useDidShow` / `useUnload`），
 * 在普通子组件里调用不会报错但也不会触发任何相位。
 */
import { useRef } from 'react'
import { useDidShow, useLoad, useReady, useUnload } from '@tarojs/taro'
import {
  createPageLifecycle,
  type PageLifecycleCore,
  type PageLifecycleHandle,
  type PageLifecycleOptions,
} from './lifecycle-core.js'

export function usePageLifecycle(options: PageLifecycleOptions = {}): PageLifecycleHandle {
  const coreRef = useRef<PageLifecycleCore | null>(null)
  if (coreRef.current === null) coreRef.current = createPageLifecycle(options)
  const core = coreRef.current
  core.update(options)
  // 每次渲染覆盖登记：严格模式会丢弃第一次渲染，提交的那次后写，登记槽位里永远指向活实例。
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
  useUnload(() => {
    core.dispose()
  })

  return core
}

export type { PageLifecycleHandle, PageLifecycleOptions } from './lifecycle-core.js'
