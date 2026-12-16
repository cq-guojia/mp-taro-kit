/**
 * 宿主相位执行：行为 `on*` → 宿主自己的钩子 → 行为 `after*`。
 * 行为中止（钩子返回 false）后，宿主钩子与 `after*` 都不再调用；相位门由基类照常兑现。
 * `isActive` 在每个 await 之后复查：等钩子期间宿主可能已经卸载 / 停止，
 * 恢复后不能再跑 `after*` 或碰已经销毁的 state。
 * 内部模块，不单独作为公开子路径。
 */
import type { KitBehaviorPhase } from '../behaviors/index.js'
import type { KitBehaviorRunner } from '../behaviors/runner.js'

type HostHookName = 'onWillMount' | 'onDidMount' | 'onDidShow'

interface HostHooks {
  onWillMount?(): void | Promise<void>
  onDidMount?(): void | Promise<void>
  onDidShow?(): void | Promise<void>
}

const HOST_HOOK: Record<KitBehaviorPhase, HostHookName> = {
  willMount: 'onWillMount',
  didMount: 'onDidMount',
  didShow: 'onDidShow',
}

export async function runHostPhase(
  runner: KitBehaviorRunner,
  phase: KitBehaviorPhase,
  host: HostHooks,
  logPrefix: string,
  isActive: () => boolean = () => true,
): Promise<void> {
  const canContinue = (): boolean => !runner.halted() && isActive()
  await runner.before(phase)
  if (!canContinue()) return
  const name = HOST_HOOK[phase]
  const hook = host[name]
  if (typeof hook === 'function') {
    try {
      await hook.call(host)
    } catch (error) {
      console.error(`${logPrefix} ${name}`, error)
    }
  }
  if (!canContinue()) return
  await runner.after(phase)
}
