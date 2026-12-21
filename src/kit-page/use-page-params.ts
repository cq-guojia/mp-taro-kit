/**
 * 本页路由参数快照：`load` 相位兑现（页面级行为 / 页面钩子直接修改后的结果）后返回。
 * `<KitPage>` 子树内按 context 的页面 key 只读该页 `PageScope` 快照；无 context 由页面 `onLoad`
 * 按本页 key 纠正，load 前保持空对象（不先读当前栈顶，避免首帧闪一帧上一页参数）。
 * 后续相位再改参数时通过 `subscribeParams` 拿到最新冻结快照。
 */
import { useEffect, useRef, useState } from 'react'
import { useLoad, useUnload } from '@tarojs/taro'
import { usePageKey } from '../hooks/use-page-context.js'
import { currentPageKey } from '../utils/page-route.js'
import { EMPTY_PAGE_PARAMS, getPageScope, scopeKeyOf, type PageParams } from './page-scope.js'

export function usePageParams(): PageParams {
  const key = scopeKeyOf(usePageKey())
  const [params, setParams] = useState<PageParams>(EMPTY_PAGE_PARAMS)
  const aliveRef = useRef(true)
  const paramsOffRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      paramsOffRef.current?.()
      paramsOffRef.current = null
    }
  }, [])

  // 有 context key：只读该页作用域的不可变快照，load 前保持空对象，不回退当前栈顶。
  // 无 context：页面自身调用时不在 KitPage 子树内，首帧栈顶可能还是上一页，不在这里读栈顶，
  // 交给下面的 useLoad 按本页 key 纠正。
  useEffect(() => {
    if (key === undefined) {
      setParams(EMPTY_PAGE_PARAMS)
      return
    }
    let live = true
    const scope = getPageScope(key)
    setParams(scope.readParams())
    const off = scope.subscribeParams(() => {
      if (live) setParams(scope.readParams())
    })
    void scope.load.then(() => {
      if (live) setParams(scope.readParams())
    })
    return () => {
      live = false
      off()
    }
  }, [key])

  // 无 context：页面自身调用时不在 KitPage 子树内，首帧栈顶可能还是上一页。
  // 本页 useLoad 回调里栈顶就是本页，按 currentPageKey() 取本页 scope，等 load 兑现后纠正参数。
  useLoad(() => {
    if (key !== undefined) return
    const pageKey = currentPageKey()
    void Promise.resolve().then(async () => {
      if (!aliveRef.current) return
      const scope = getPageScope(pageKey)
      await scope.load
      if (!aliveRef.current) return
      setParams(scope.readParams())
      paramsOffRef.current?.()
      paramsOffRef.current = scope.subscribeParams(() => {
        if (aliveRef.current) setParams(scope.readParams())
      })
    })
  })

  // 页面 onUnload 先于 React effect cleanup：提前关掉存活标记，避免卸载中 setState。
  useUnload(() => {
    aliveRef.current = false
  })

  return params
}
