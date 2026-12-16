/**
 * 本页路由：页面 `load` 相位完成后取一次，之后不随导航漂移。
 * 与 `usePageLifecycle` 返回的 `route` 同一时序：页面 onLoad 之前为空串（首帧栈顶可能还是上一页）。
 * 拿不到页面身份（H5 非页面子树 / 未注入读取器）时同样返回空串。
 */
import { useState } from 'react'
import { currentPageRoute } from '../utils/page-route.js'
import { useAfterPagePhase } from './use-after-page-phase.js'

export function usePageRoute(): string {
  const [route, setRoute] = useState('')
  useAfterPagePhase('load', () => {
    setRoute(currentPageRoute())
  })
  return route
}
