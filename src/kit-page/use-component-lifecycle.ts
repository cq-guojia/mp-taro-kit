/**
 * 子组件生命周期入口：与页面同一套相位与行为，只服务本组件。
 *
 * 相位来自页面（见 `useAfterPagePhase` / `useOnPageShow`）：页面对应相位兑现后才调用；
 * 页面没发布作用域时 load / ready 已兑现且按已显示处理，组件照常初始化；`onShow` 跟随页面每次显示触发。
 * 停止只影响本组件：后续相位不再进入，当前相位的 `after*` 也跳过。
 * 行为钩子拿到所属页面的路由上下文快照（`route` / `params`）；拿不到页面作用域时为空值。
 */
import { useEffect, useRef } from 'react'
import { usePageKey } from '../hooks/use-page-context.js'
import {
  createComponentLifecycle,
  type ComponentLifecycleCore,
  type ComponentLifecycleHandle,
  type ComponentLifecycleOptions,
} from './lifecycle-core.js'
import { getPageScope, scopeKeyOf } from './page-scope.js'
import { useAfterPagePhase, useOnPageShow } from './use-after-page-phase.js'

export function useComponentLifecycle(options: ComponentLifecycleOptions = {}): ComponentLifecycleHandle {
  const pageKeyRef = useRef<string | undefined>(undefined)
  pageKeyRef.current = scopeKeyOf(usePageKey())
  const coreRef = useRef<ComponentLifecycleCore | null>(null)
  if (coreRef.current === null) {
    coreRef.current = createComponentLifecycle(options, () => {
      const scope = getPageScope(pageKeyRef.current)
      return { route: scope.readRoute(), params: scope.readParams() }
    })
  }
  const core = coreRef.current
  core.update(options)

  useEffect(() => {
    core.activate()
    return () => {
      core.dispose()
    }
  }, [core])
  useAfterPagePhase('load', () => core.load())
  useAfterPagePhase('ready', () => core.ready())
  useOnPageShow(() => core.show())

  return core
}

export type { ComponentLifecycleHandle, ComponentLifecycleOptions } from './lifecycle-core.js'
