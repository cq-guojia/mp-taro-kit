/**
 * 本页路由：页面 `onLoad` 认领身份时固定快照，`load` 相位兑现后返回，之后不随导航漂移。
 * 优先读本页 `PageScope` 的不可变快照；页面没走 `usePageLifecycle` 时才退回当前路由读取器。
 * 拿不到页面身份（H5 非页面子树 / 未注入读取器）时返回空串。
 */
import { useEffect, useRef, useState } from 'react'
import { useLoad, useUnload } from '@tarojs/taro'
import { currentPageKey, currentPageRoute } from '../utils/page-route.js'
import { getPageScope } from './page-scope.js'

export function usePageRoute(): string {
  const [route, setRoute] = useState('')
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  // 常规路径：按挂载时所在页的作用域等 load 门，后挂载组件也能直接拿到固定快照。
  useEffect(() => {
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
  }, [])

  // 页面 onUnload 先于 React effect cleanup：提前关掉存活标记，避免卸载中 setState。
  useUnload(() => {
    aliveRef.current = false
  })

  // 页面自身 onLoad 时栈顶就是本页：抓一份快照，并用本页 key 纠正首帧可能绑到上一页 scope 的情况。
  useLoad(() => {
    const key = currentPageKey()
    const snapshot = currentPageRoute()
    // 同页 useLoad 回调（usePageLifecycle 认领身份）同步跑完后，再按 key 取本页作用域与快照。
    void Promise.resolve().then(async () => {
      if (!aliveRef.current) return
      const scope = getPageScope(key)
      await scope.load
      if (!aliveRef.current) return
      const scopedRoute = scope.readRoute()
      setRoute(scopedRoute !== '' ? scopedRoute : snapshot)
    })
  })

  return route
}
