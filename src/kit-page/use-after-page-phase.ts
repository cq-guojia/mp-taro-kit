/**
 * 子组件相位订阅：等页面相位兑现后跑回调，页面没发布作用域时按「已兑现」处理。
 *
 * 与页面生命周期共用同一个 PageScope：`<KitPage>` 子树内按 context 的页面 key 取本页作用域，
 * 隐藏页内动态挂载的子组件因此跟本页而非栈顶；context 为空（页面未用 `<KitPage>`）才按当前栈顶兜底。
 * - `useAfterPagePhase('load' | 'ready')`：一次性相位，兑现后跑一次；
 * - `useOnPageShow()`：页面每次显示都跑；页面已经显示过时挂载补跑一次首次 onShow。
 * 页面停止 / 启动失败时回调跳过；组件卸载后恢复的 await 不再执行回调。
 */
import { useEffect, useRef } from 'react'
import { usePageKey } from '../hooks/use-page-context.js'
import { isThenable } from '../utils/thenable.js'
import { getPageScope, scopeKeyOf, waitPagePhase, type PagePhaseName } from './page-scope.js'

export function useAfterPagePhase(phase: PagePhaseName, callback: () => void | Promise<void>): void {
  const callbackRef = useRef(callback)
  callbackRef.current = callback
  const key = scopeKeyOf(usePageKey())

  useEffect(() => {
    let live = true
    void waitPagePhase(phase, () => live, () => callbackRef.current(), key)
    return () => {
      live = false
    }
  }, [phase, key])
}

/** 页面 `load` 相位兑现后执行一次；不占用 `usePageLifecycle` 首个 hook 的 owner 名额。 */
export function usePageLoad(callback: () => void | Promise<void>): void {
  useAfterPagePhase('load', callback)
}

export function useOnPageShow(callback: () => void | Promise<void>): void {
  const callbackRef = useRef(callback)
  callbackRef.current = callback
  const key = scopeKeyOf(usePageKey())

  useEffect(() => {
    const scope = getPageScope(key)
    if (scope.stopped()) return
    let live = true
    const run = (): void => {
      if (!live || scope.stopped()) return
      try {
        const result = callbackRef.current()
        if (isThenable(result)) {
          void Promise.resolve(result).catch((error) => {
            console.error('[mp-taro-kit/kit-page] onShow', error)
          })
        }
      } catch (error) {
        console.error('[mp-taro-kit/kit-page] onShow', error)
      }
    }
    const unsubscribe = scope.subscribeShow(run)
    if (scope.hasShown() && scope.isVisible() && !scope.isShowPending()) {
      // 页面当前可见且没有进行中的显示事件：后挂载组件补一次首次 onShow；
      // 放到微任务里，避免严格模式第一次 effect 立刻触发后 cleanup 拦不住导致重复执行。
      // 若当前已有 show 在途，等这次 `show` 派发即可，避免同一次显示触发两遍。
      void Promise.resolve().then(run)
    }
    return () => {
      live = false
      unsubscribe()
    }
  }, [key])
}
