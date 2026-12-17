/**
 * 子组件生命周期入口：与页面同一套相位与行为，只服务本组件。
 *
 * 相位来自页面（见 `useAfterPagePhase`）：页面对应相位兑现后才调用；
 * 页面没发布相位时三相都已兑现，组件照常初始化。
 * 停止只影响本组件：后续相位不再进入，当前相位的 `after*` 也跳过。
 */
import { useEffect, useRef } from 'react'
import {
  createComponentLifecycle,
  type ComponentLifecycleCore,
  type ComponentLifecycleHandle,
  type ComponentLifecycleOptions,
} from './lifecycle-core.js'
import { useAfterPagePhase } from './use-after-page-phase.js'

export function useComponentLifecycle(options: ComponentLifecycleOptions = {}): ComponentLifecycleHandle {
  const coreRef = useRef<ComponentLifecycleCore | null>(null)
  if (coreRef.current === null) coreRef.current = createComponentLifecycle(options)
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
  useAfterPagePhase('show', () => core.show())

  return core
}

export type { ComponentLifecycleHandle, ComponentLifecycleOptions } from './lifecycle-core.js'
