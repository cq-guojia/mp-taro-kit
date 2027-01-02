/**
 * 可见性门控的 deps 副作用：useVisibleEffect / useVisibleUpdateEffect 共用同一调度器。
 * 有效可见 = 页面可见 && 组件祖先可见；可见时触发即执行，隐藏时记 pending 等下次恢复补一次。
 * 单飞 + 尾随一次；仅组件卸载 / 页面停止时 abort 在途 effect，hide 不中止。
 */
import { useEffect, useRef } from 'react'
import { usePageKey } from '../hooks/use-page-context.js'
import type { RequestSignal } from '../platform/faces.js'
import { isThenable } from '../utils/thenable.js'
import { getPageScope, scopeKeyOf, type PageScope } from './page-scope.js'
import { useComponentVisible } from '../hooks/visibility-context.js'

export interface VisibleEffectContext {
  signal: RequestSignal
}

export type VisibleEffectCallback = (ctx: VisibleEffectContext) => void | Promise<void>

export interface UseVisibleEffectOptions {
  /** 默认 true；false 时不监听、不执行、不记 pending。 */
  enabled?: boolean
}

interface EffectController {
  readonly signal: RequestSignal
  abort(): void
}

/** 小程序运行时可能没有全局 AbortController：缺失时退回满足 HTTP RequestSignal 的最小实现。 */
function createEffectController(): EffectController {
  if (typeof AbortController === 'function') return new AbortController()
  const state = { aborted: false }
  const listeners = new Set<() => void>()
  const signal: RequestSignal = {
    get aborted() {
      return state.aborted
    },
    addEventListener(event, listener) {
      if (event === 'abort') listeners.add(listener)
    },
    removeEventListener(event, listener) {
      if (event === 'abort') listeners.delete(listener)
    },
  }
  return {
    signal,
    abort() {
      if (state.aborted) return
      state.aborted = true
      for (const listener of [...listeners]) {
        try {
          listener()
        } catch (error) {
          console.error('[mp-taro-kit/kit-page] abort listener', error)
        }
      }
      listeners.clear()
    },
  }
}

interface Scheduler {
  scope: PageScope
  pending: boolean
  running: boolean
  alive: boolean
  controller: EffectController | null
  offVisibility: (() => void) | null
  offStop: (() => void) | null
  trigger(): void
  drain(): void
  abort(): void
}

function createScheduler(
  scope: PageScope,
  readRun: () => VisibleEffectCallback,
  readComponentVisible: () => boolean,
): Scheduler {
  const scheduler: Scheduler = {
    scope,
    pending: false,
    running: false,
    alive: false,
    controller: null,
    offVisibility: null,
    offStop: null,
    trigger() {
      if (!scheduler.alive || scheduler.scope.stopped()) return
      scheduler.pending = true
      scheduler.drain()
    },
    drain() {
      const scope = scheduler.scope
      if (!scheduler.alive || scheduler.running || !scheduler.pending) return
      if (!scope.isVisible() || !readComponentVisible() || scope.stopped()) return
      scheduler.pending = false
      scheduler.running = true
      const controller = createEffectController()
      scheduler.controller = controller
      const clearController = (): void => {
        if (scheduler.controller === controller) scheduler.controller = null
      }
      const fail = (error: unknown): void => {
        clearController()
        scheduler.running = false
        // 卸载 / 页面停止 / enabled 关闭导致的 abort 是预期收尾，不记日志也不重新挂 pending。
        if (!scheduler.alive) return
        if (controller.signal.aborted) {
          // enabled true → false → true 在旧任务结算前发生时，新的 pending 需继续派发以免死锁。
          scheduler.drain()
          return
        }
        console.error('[mp-taro-kit/kit-page] visible effect', error)
        // 失败保留 pending 供下次触发或恢复可见后重试，不在可见状态下自动循环重试。
        scheduler.pending = true
      }
      let result: void | Promise<void>
      try {
        result = readRun()({ signal: controller.signal })
      } catch (error) {
        fail(error)
        return
      }
      if (isThenable(result)) {
        void Promise.resolve(result).then(
          () => {
            clearController()
            scheduler.running = false
            scheduler.drain()
          },
          fail,
        )
      } else {
        clearController()
        scheduler.running = false
        scheduler.drain()
      }
    },
    abort() {
      scheduler.controller?.abort()
      scheduler.controller = null
    },
  }
  return scheduler
}

function sameDeps(prev: readonly unknown[] | null, next: readonly unknown[]): boolean {
  return prev !== null && prev.length === next.length && prev.every((item, index) => Object.is(item, next[index]))
}

function useVisibleScheduler(
  effect: VisibleEffectCallback,
  deps: readonly unknown[],
  options: UseVisibleEffectOptions | undefined,
  runOnFirst: boolean,
): void {
  const effectRef = useRef(effect)
  effectRef.current = effect
  const key = scopeKeyOf(usePageKey())
  const componentVisible = useComponentVisible()
  const componentVisibleRef = useRef(componentVisible)
  componentVisibleRef.current = componentVisible
  const enabled = options?.enabled ?? true
  const schedulerRef = useRef<Scheduler | null>(null)
  if (schedulerRef.current === null) {
    schedulerRef.current = createScheduler(
      getPageScope(key),
      () => effectRef.current,
      () => componentVisibleRef.current,
    )
  }
  const lastDepsRef = useRef<readonly unknown[] | null>(null)

  useEffect(() => {
    const scheduler = schedulerRef.current
    if (scheduler === null || !enabled) return
    const scope = getPageScope(key)
    scheduler.scope = scope
    scheduler.alive = true
    scheduler.offVisibility = scope.subscribeVisibility((visible) => {
      if (visible) scheduler.drain()
    })
    scheduler.offStop = scope.subscribeStop(() => {
      scheduler.alive = false
      scheduler.abort()
      scheduler.offVisibility?.()
      scheduler.offVisibility = null
    })
    return () => {
      scheduler.alive = false
      scheduler.abort()
      scheduler.offVisibility?.()
      scheduler.offVisibility = null
      scheduler.offStop?.()
      scheduler.offStop = null
    }
  }, [key, enabled])

  // 无依赖数组：每次渲染后自行比较 deps，避免动态长度依赖数组引发 React 告警。
  // 既有契约：enabled=false 期间记录 deps 变更且不记 pending，false→true 不自动补触发。
  useEffect(() => {
    const scheduler = schedulerRef.current
    const first = lastDepsRef.current === null
    const changed = !sameDeps(lastDepsRef.current, deps)
    lastDepsRef.current = deps.slice()
    if (!enabled) {
      if (scheduler !== null) scheduler.pending = false
      return
    }
    if (!changed || (first && !runOnFirst)) return
    scheduler?.trigger()
  })

  // 组件祖先从隐藏恢复可见时补执行 pending（页面可见性由 subscribeVisibility 驱动）。
  // 放在 deps effect 之后：同一次渲染既有 deps 变化又恢复可见时，只执行一次。
  const prevComponentVisibleRef = useRef(componentVisible)
  useEffect(() => {
    if (componentVisible && !prevComponentVisibleRef.current) schedulerRef.current?.drain()
    prevComponentVisibleRef.current = componentVisible
  }, [componentVisible])
}

/** 对齐 React useEffect：首次页面显示执行一次，之后 deps 变化执行；有效可见为页面且组件祖先可见。 */
export function useVisibleEffect(
  effect: VisibleEffectCallback,
  deps: readonly unknown[],
  options?: UseVisibleEffectOptions,
): void {
  useVisibleScheduler(effect, deps, options, true)
}

/** 对齐社区 useUpdateEffect：首次不执行，只处理 deps 变化；有效可见为页面且组件祖先可见。 */
export function useVisibleUpdateEffect(
  effect: VisibleEffectCallback,
  deps: readonly unknown[],
  options?: UseVisibleEffectOptions,
): void {
  useVisibleScheduler(effect, deps, options, false)
}
