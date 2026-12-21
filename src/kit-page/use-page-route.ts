/**
 * 本页路由：页面 `onLoad` 认领身份时固定快照，`load` 相位兑现后返回，之后不随导航漂移。
 * `<KitPage>` 子树内按 context 的页面 key 只读该页 `PageScope` 快照：隐藏页里动态挂载的子组件
 * 拿到本页路由，不回退当前栈顶路由，load 前为空串；无 context（未用 `<KitPage>`）才退回当前栈顶读取器。
 */
import { useEffect, useRef, useState } from 'react'
import { useLoad, useUnload } from '@tarojs/taro'
import { usePageKey } from '../hooks/use-page-context.js'
import { currentPageKey, currentPageRoute } from '../utils/page-route.js'
import { getPageScope, scopeKeyOf } from './page-scope.js'

export function usePageRoute(): string {
  const [route, setRoute] = useState('')
  const aliveRef = useRef(true)
  const prevKeyRef = useRef<string | undefined>(undefined)
  const key = scopeKeyOf(usePageKey())

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  // 有 context key：只读该页作用域的不可变快照，load 前保持空串，不回退当前栈顶路由。
  useEffect(() => {
    if (key === undefined) return
    let live = true
    const scope = getPageScope(key)
    // 切到不同 scope 才清空；同 scope 的身份认领（隐藏页临时 key → 真实 key）
    // scope 是同一个对象（publishScopeKey 迁登记），清空只会闪一帧空路由。
    if (prevKeyRef.current !== undefined && prevKeyRef.current !== key) {
      const prevScope = getPageScope(prevKeyRef.current)
      if (prevScope !== scope) setRoute('')
    } else if (prevKeyRef.current === undefined) {
      setRoute('')
    }
    prevKeyRef.current = key
    void scope.load.then(() => {
      if (live) setRoute(scope.readRoute())
    })
    return () => {
      live = false
    }
  }, [key])

  // 无 context：保持原逻辑——按挂载时所在页的栈顶作用域等 load 门，拿不到快照时用当前路由兜底。
  useEffect(() => {
    if (key !== undefined) return
    let live = true
    const scope = getPageScope()
    const fallback = currentPageRoute()
    void scope.load.then(() => {
      if (!live) return
      const snapshot = scope.readRoute()
      setRoute(snapshot !== '' ? snapshot : fallback)
    })
    return () => {
      live = false
    }
  }, [key])

  // 页面 onUnload 先于 React effect cleanup：提前关掉存活标记，避免卸载中 setState。
  useUnload(() => {
    aliveRef.current = false
  })

  // 页面自身 onLoad 时栈顶就是本页：无 context 才抓快照并按本页 key 纠正首帧绑到上一页 scope 的情况。
  // 有 context key 的子组件只认本页作用域，不读当前栈顶路由。
  useLoad(() => {
    if (key !== undefined) return
    const pageKey = currentPageKey()
    const snapshot = currentPageRoute()
    // 同页 useLoad 回调（usePageLifecycle 认领身份）同步跑完后，再按 key 取本页作用域与快照。
    void Promise.resolve().then(async () => {
      if (!aliveRef.current) return
      const scope = getPageScope(pageKey)
      await scope.load
      if (!aliveRef.current) return
      const scopedRoute = scope.readRoute()
      setRoute(scopedRoute !== '' ? scopedRoute : snapshot)
    })
  })

  return route
}
