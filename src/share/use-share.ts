/**
 * 函数页面/组件的统一配置入口：配置形状与 class 的 `share` 字段完全一致。
 * 页面顶层调用（不在 KitPage 内）是页面默认；组件内调用（KitPage 子树内）是组件配置，
 * 只按 trigger key 服务组件自己的按钮，不污染页面默认。
 * 点击时才读取最新 source，因此函数里能读到最新 state。
 */
import { useEffect, useRef } from 'react'
import { usePageKey } from '../hooks/use-page-context.js'
import { currentPageKey } from '../utils/page-route.js'
import {
  registerComponentShare,
  registerPageShare,
  releaseShare,
  type ShareRegistration,
} from './registry.js'
import type { KitShareSource } from './types.js'

export function useShare(source: KitShareSource): void {
  // PageKeyContext：undefined = 不在 KitPage 内（页面配置）；null / string = KitPage 子树内（组件配置）。
  const contextPageKey = usePageKey()
  const scope = contextPageKey === undefined ? 'page' : 'component'
  const pageKey = typeof contextPageKey === 'string' ? contextPageKey : currentPageKey()
  const sourceRef = useRef<KitShareSource>(source)
  sourceRef.current = source
  const registrationRef = useRef<ShareRegistration | null>(null)

  useEffect(() => {
    const read = (): KitShareSource => sourceRef.current
    const registration =
      scope === 'page'
        ? registerPageShare(pageKey, read)
        : registerComponentShare(pageKey, read)
    registrationRef.current = registration
    return () => {
      if (registrationRef.current === registration) {
        releaseShare(registration)
        registrationRef.current = null
      }
    }
    // pageKey / scope 变化时重新登记；配置内容每次渲染经 sourceRef 更新，不重复注册。
  }, [scope, pageKey])
}
