/**
 * 可见性门控的 deps 副作用：useVisibleEffect / useVisibleUpdateEffect 共用同一调度器。
 * 页面可见时触发即执行；隐藏时记 pending 等下次 onShow 补一次；单飞 + 尾随一次。
 */
import { useEffect, useRef } from 'react'
import { usePageKey } from '../hooks/use-page-context.js'
import { isThenable } from '../utils/thenable.js'
import { getPageScope, scopeKeyOf, type PageScope } from './page-scope.js'

export interface UseVisibleEffectOptions {
  /** 默认 true；false 时不监听、不执行、不记 pending。 */
  enabled?: boolean
}

interface Scheduler {
  scope: PageScope
  pending: boolean
  running: boolean
  alive: boolean
  offVisibility: (() => void) | null
  trigger(): void
  drain(): void
}

function createScheduler(run: () => void | Promise<void>): Scheduler {
  const scheduler: Scheduler = {
    scope: getPageScope(),
    pending: false,
    running: false,
    alive: false,
    offVisibility: null,
    trigger() {
      if (!scheduler.alive || scheduler.scope.stopped()) return
      scheduler.pending = true
      scheduler.drain()
    },
    drain() {
      const scope = scheduler.scope
      if (!scheduler.alive || scheduler.running || !scheduler.pending) return
      if (!scope.isVisible() || scope.stopped()) return
      scheduler.pending = false
      scheduler.running = true
      const fail = (error: unknown): void => {
        console.error('[mp-taro-kit/kit-page] visible effect', error)
        scheduler.running = false
        // 失败保留 pending 供下次触发或 onShow 重试，不在可见状态下自动循环重试。
        scheduler.pending = true
      }
      let result: void | Promise<void>
      try {
        result = run()
      } catch (error) {
        fail(error)
        return
      }
      if (isThenable(result)) {
        void Promise.resolve(result).then(
          () => {
            scheduler.running = false
            scheduler.drain()
          },
          fail,
        )
      } else {
        scheduler.running = false
        scheduler.drain()
      }
    },
  }
  return scheduler
}

function sameDeps(prev: readonly unknown[] | null, next: readonly unknown[]): boolean {
  return prev !== null && prev.length === next.length && prev.every((item, index) => Object.is(item, next[index]))
}

function useVisibleScheduler(
  effect: () => void | Promise<void>,
  deps: readonly unknown[],
  options: UseVisibleEffectOptions | undefined,
  runOnFirst: boolean,
): void {
  const effectRef = useRef(effect)
  effectRef.current = effect
  const key = scopeKeyOf(usePageKey())
  const enabled = options?.enabled ?? true
  const schedulerRef = useRef<Scheduler | null>(null)
  if (schedulerRef.current === null) schedulerRef.current = createScheduler(() => effectRef.current())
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
    return () => {
      scheduler.alive = false
      scheduler.offVisibility?.()
      scheduler.offVisibility = null
    }
  }, [key, enabled])

  // 无依赖数组：每次渲染后自行比较 deps，避免动态长度依赖数组引发 React 告警。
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
}

/** 对齐 React useEffect：首次页面显示执行一次，之后 deps 变化执行；页面隐藏时延迟到下次 onShow。 */
export function useVisibleEffect(
  effect: () => void | Promise<void>,
  deps: readonly unknown[],
  options?: UseVisibleEffectOptions,
): void {
  useVisibleScheduler(effect, deps, options, true)
}

/** 对齐社区 useUpdateEffect：首次不执行，只处理 deps 变化；页面隐藏时延迟到下次 onShow。 */
export function useVisibleUpdateEffect(
  effect: () => void | Promise<void>,
  deps: readonly unknown[],
  options?: UseVisibleEffectOptions,
): void {
  useVisibleScheduler(effect, deps, options, false)
}
