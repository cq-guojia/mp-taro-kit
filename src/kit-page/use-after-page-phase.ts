/**
 * 子组件相位订阅：等页面对应相位兑现后跑回调，页面没发布相位时按「已兑现」处理。
 *
 * 与页面生命周期同一个相位表（按当前页身份取），不要求页面用 `<KitPage>` 包一层。
 * 页面停止 / 启动失败时回调跳过；组件卸载后恢复的 await 不再执行回调。
 */
import { useEffect, useRef } from 'react'
import { whenPagePhase, type PagePhaseName } from './page-phase.js'

export function useAfterPagePhase(phase: PagePhaseName, callback: () => void | Promise<void>): void {
  const callbackRef = useRef(callback)
  callbackRef.current = callback

  useEffect(() => {
    let live = true
    void whenPagePhase(phase, () => live, () => callbackRef.current())
    return () => {
      live = false
    }
  }, [phase])
}
