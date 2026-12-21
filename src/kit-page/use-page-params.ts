/**
 * 本页路由参数快照：`load` 相位兑现（含行为 `onLoad` 返回的参数补丁合并）后返回。
 * `<KitPage>` 子树内按 context 的页面 key 只读该页 `PageScope` 快照；无 context 按当前栈顶兜底。
 */
import { useEffect, useState } from 'react'
import { usePageKey } from '../hooks/use-page-context.js'
import { EMPTY_PAGE_PARAMS, getPageScope, scopeKeyOf, type PageParams } from './page-scope.js'

export function usePageParams(): PageParams {
  const key = scopeKeyOf(usePageKey())
  const [params, setParams] = useState<PageParams>(EMPTY_PAGE_PARAMS)

  useEffect(() => {
    let live = true
    const scope = getPageScope(key)
    // 切换 scope 时先同步当前快照（load 前是空对象），再等 load 兑现后取最终快照。
    setParams(scope.readParams())
    void scope.load.then(() => {
      if (live) setParams(scope.readParams())
    })
    return () => {
      live = false
    }
  }, [key])

  return params
}
