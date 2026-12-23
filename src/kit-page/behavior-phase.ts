/**
 * 宿主相位执行：行为 `on*` → 宿主自己的回调 → 行为 `after*`。
 * 行为中止（钩子返回 false）后，宿主回调与 `after*` 都不再调用；相位门由生命周期核心照常兑现。
 * `isActive` 在每个 await 之后复查：等钩子期间宿主可能已经停止，恢复后不能再跑 `after*`。
 * 内部模块，不单独作为公开子路径。
 */
import type { KitBehaviorPhase } from '../behaviors/index.js'
import type { KitBehaviorRunner } from '../behaviors/runner.js'

export async function runHostPhase(
  runner: KitBehaviorRunner,
  phase: KitBehaviorPhase,
  hook: (() => void | Promise<void>) | undefined,
  logPrefix: string,
  isActive: () => boolean = () => true,
): Promise<void> {
  const canContinue = (): boolean => !runner.halted() && isActive()
  const isCancelled = (): boolean => !canContinue()
  await runner.before(phase, isCancelled)
  if (!canContinue()) return
  if (typeof hook === 'function') {
    try {
      await hook()
    } catch (error) {
      console.error(`${logPrefix} ${phase}`, error)
    }
  }
  if (!canContinue()) return
  await runner.after(phase, isCancelled)
}
