import type { RequestSignal } from '../platform/faces.js'

/**
 * 把取消信号接到平台任务上：signal 中止时调 `abort()`，任务结束后摘掉监听。
 *
 * 两处（request / upload）原本各抄一份，任何一处漏掉「结束后摘监听」都会让长命 signal
 * 上越挂越多失效回调；抽出来一份实现，Node 自检可直接测。本文件不 import Taro。
 *
 * 已经中止的 signal 立即触发一次 abort，不再挂监听（它不会再触发第二次）。
 */
export function linkAbort(
  signal: RequestSignal | undefined,
  abort: () => void,
  settled: Promise<unknown>,
): void {
  if (signal === undefined) return
  if (signal.aborted) {
    abort()
    return
  }
  const onAbort = (): void => abort()
  signal.addEventListener('abort', onAbort)
  const detach = (): void => signal.removeEventListener('abort', onAbort)
  void settled.then(detach, detach)
}
