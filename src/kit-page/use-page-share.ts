/**
 * 页面分享桥接：把注册表里的本页分享配置接到平台的分享回调上。
 *
 * 分享是两段式：`useShare` 只往注册表**登记**，真正让平台拿走标题、
 * 图片与路径的是这里注册的 `useShareAppMessage` 回调。`<KitPage>` 自带一份桥接，
 * 函数页面若不用页面壳，就自己调一次 `usePageShare()` 补上。
 *
 * 页面没声明分享时回调返回 `undefined`，不会凭空打开分享。
 */
import { useRef } from 'react'
import { useShareAppMessage } from '@tarojs/taro'
import { currentPageKey } from '../utils/page-route.js'
import { dispatchShare, hasPageShare } from '../share/registry.js'
import { isPageStopped } from './page-scope.js'

/**
 * 函数页面自接分享回调：不传参数，点击时按当前页身份取。
 * 已用 `<KitPage>` 的页面不要调（壳里已经调了同一份，Taro 只取第一条回调）。
 */
export function usePageShare(): void {
  usePageShareCallback(undefined, undefined)
}

/**
 * `<KitPage>` 专用：把壳解析出的身份与身份晚到时的兜底读取器传进来。
 * 只从模块内被页面壳引用，不从 `mp-taro-kit/kit-page` 出口导出。
 */
export function usePageShareFor(pageKey: string, fallbackKey: { current: string }): void {
  usePageShareCallback(pageKey, fallbackKey)
}

function usePageShareCallback(
  pageKey: string | undefined,
  fallbackKey: { current: string } | undefined,
): void {
  const pageKeyRef = useRef(pageKey)
  pageKeyRef.current = pageKey
  const fallbackKeyRef = useRef(fallbackKey)
  fallbackKeyRef.current = fallbackKey

  useShareAppMessage((payload) => {
    const fixed = pageKeyRef.current
    const key =
      fixed !== undefined && fixed !== '' ? fixed : (fallbackKeyRef.current?.current ?? currentPageKey())
    const result =
      key === '' || !hasPageShare(key) || isPageStopped(key)
        ? undefined
        : dispatchShare(key, payload)
    // 平台回调类型不接受 undefined，实际语义是「本次不产出内容」，由平台按默认处理。
    return result as unknown as { title?: string; path?: string; imageUrl?: string }
  })
}
