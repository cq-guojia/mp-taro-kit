/**
 * 宿主相位执行：行为 `on*` → 宿主自己的钩子 → 行为 `after*`。
 * 行为中止（钩子返回 false）后，宿主钩子与 `after*` 都不再调用；相位门由基类照常兑现。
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
): Promise<void> {
  await runner.before(phase)
  if (runner.halted()) return
  const name = HOST_HOOK[phase]
  const hook = host[name]
  if (typeof hook === 'function') {
    try {
      await hook.call(host)
    } catch (error) {
      console.error(`${logPrefix} ${name}`, error)
    }
  }
  if (runner.halted()) return
  await runner.after(phase)
}
