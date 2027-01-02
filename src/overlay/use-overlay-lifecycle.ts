import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { isHostMounted, markHostMounted, markHostUnmounted } from '../utils/host-mounts.js'
import type { OverlayLifecycle, OverlayLifecycleEntry, OverlayScope } from './overlay-lifecycle.js'

/** 宿主视角的生命周期：只看到自己认领的条目（含正在退场、owner 保留的条目）。 */
export interface OverlayLifecycleView<T> {
  readonly entries: readonly OverlayLifecycleEntry<T>[]
  /** 卸载后为 false；异步回调据此不再 setState。 */
  readonly mountedRef: { readonly current: boolean }
}

export interface ScopedHostMountOptions<T> {
  /** 宿主能力标识（如 'dialog' / 'image-popup' / 自定义 kind）。 */
  kind: string
  /** hostMountScope(pageKey) 的结果；null = 身份未就绪不登记不认领，'' = 兜底宿主。 */
  scope: string | null
  /** 跨副本唯一的宿主 token。 */
  token: string
  /** 目标生命周期栈。 */
  lifecycle: OverlayLifecycle<T>
  /** 释放或兜底清空仍在 open 相位条目时的 Promise 结算回调。 */
  onSettle: (payload: T) => void
}

/**
 * 把通用生命周期接到 React：订阅快照、按 scope 认领、记录挂载状态。
 * 认领沿用既有语义（render 期只写一次 owner，多页宿主不会抢同一条），
 * 卸载时的结算与 release 由调用方在自己的 effect（或 useScopedHostMount）里做。
 */
export function useOverlayLifecycle<T>(
  lifecycle: OverlayLifecycle<T>,
  owner: { token: string; scope: OverlayScope },
): OverlayLifecycleView<T> {
  const subscribe = useCallback(
    (listener: () => void) => lifecycle.subscribe(listener),
    [lifecycle],
  )
  const getSnapshot = useCallback(() => lifecycle.getSnapshot(), [lifecycle])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const entries: OverlayLifecycleEntry<T>[] = []
  for (const entry of snapshot) {
    lifecycle.claim(entry.id, owner.token, owner.scope)
    if (lifecycle.owns(entry.id, owner.token)) entries.push(entry)
  }
  return { entries, mountedRef: mounted }
}

/**
 * 命令式弹窗宿主统一的挂载登记与 StrictMode 安全的微任务卸载结算：
 * - 拿不到页面身份（scope === null）时不登记，避免误导命令侧；
 * - 卸载后延后一微任务检查 aliveRef，同拍复挂（React StrictMode）不误收正在打开的弹窗；
 * - 真实卸载时先释放本宿主认领条目，若已无任何同类宿主挂载则兜底清空栈。
 */
export function useScopedHostMount<T>({
  kind,
  scope,
  token,
  lifecycle,
  onSettle,
}: ScopedHostMountOptions<T>): void {
  const aliveRef = useRef(false)
  const onSettleRef = useRef(onSettle)
  onSettleRef.current = onSettle

  useEffect(() => {
    if (scope === null) return undefined
    aliveRef.current = true
    markHostMounted(kind, scope || undefined)
    return () => {
      aliveRef.current = false
      markHostUnmounted(kind, scope || undefined)
      // 延迟一微任务结算：React StrictMode 同拍卸载-重挂会将 aliveRef 置回 true，不会误关弹窗。
      // 低版本基础库可能没有全局 queueMicrotask，用 Promise.resolve().then 兜底。
      const defer = typeof queueMicrotask === 'function'
        ? queueMicrotask
        : (fn: () => void) => {
            void Promise.resolve().then(fn)
          }
      defer(() => {
        if (aliveRef.current) return
        const snapshot = lifecycle.getSnapshot()
        for (const id of lifecycle.release(token)) {
          const payload = lifecycle.dismiss(id)
          if (payload !== undefined && snapshot.find((entry) => entry.id === id)?.phase === 'open') {
            onSettleRef.current(payload)
          }
        }
        if (!isHostMounted(kind)) {
          lifecycle.clear((payload) => onSettleRef.current(payload))
        }
      })
    }
  }, [kind, scope, token, lifecycle])
}
