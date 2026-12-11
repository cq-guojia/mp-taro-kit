import { currentPageKey } from '../utils/page-route.js'
import { sharedLoadingSlot } from './state.js'

export interface BeginLoadingOptions {
  /**
   * 页内幂等标识：同页同 key 再调返回同一个句柄，计数不会叠成「调用了几次」。
   * 适合按钮提交这类可能连点 / 重试的场景；不传则每次都是新句柄。
   */
  readonly key?: string
}

/** 一次等待的句柄：`close()` 幂等，适合 try/finally 或跨回调持有。 */
export interface LoadingHandle {
  readonly id: number
  close(): boolean
}

/**
 * 记一笔等待，返回句柄。这是唯一的开启入口。
 *
 * 只写计数、不渲染：库没有 Loading 界面，也没有可校验的宿主。读取侧用
 * `useLoadingState()` 订阅；关掉用 `handle.close()`。
 */
export function beginLoading(options: BeginLoadingOptions = {}): LoadingHandle {
  const id = sharedLoadingSlot().show(currentPageKey(), options.key)
  return { id, close: () => sharedLoadingSlot().hide(id) }
}

/**
 * 推荐用法：自动收口。
 * task 正常返回、同步抛错、异步 reject、提前 return 都保证关掉自己这一次，
 * 不会因为漏写一个 catch 就把计数永久留在页面上。
 */
export async function withLoading<T>(task: () => T | Promise<T>): Promise<T> {
  const handle = beginLoading()
  try {
    return await task()
  } finally {
    handle.close()
  }
}
