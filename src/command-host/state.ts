import { createOverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import type { OverlayLifecycle } from '../overlay/overlay-lifecycle.js'
import { createOverlayStack } from '../overlay/overlay-stack.js'
import { createSingleton, deleteSingleton } from '../utils/singleton.js'

/** 命令宿主条目：数据归业务，resolve 归工厂；状态层不碰 React / Taro。 */
export interface CommandHostEntry {
  readonly command: unknown
  readonly resolve: (result: unknown) => void
}

/** 同一 JS 副本内首次创建时的配置；跨副本不做函数引用比较。 */
export interface CommandHostConfig {
  readonly render: unknown
  readonly fallbackResult: unknown
  readonly exclusive: boolean
}

export interface CommandHostState {
  readonly lifecycle: OverlayLifecycle<CommandHostEntry>
  readonly configsByCopy: Map<object, CommandHostConfig>
}

function kinds(): Set<string> {
  return createSingleton<Set<string>>('command-host-kinds', () => new Set<string>())
}

/**
 * 按 kind 取跨副本共享的状态：主包 / 分包各自调用 createCommandHost 时，
 * 挂载登记、条目栈与 scope 认领仍走同一份，避免两边各持半套。
 */
export function commandHostState(kind: string): CommandHostState {
  kinds().add(kind)
  return createSingleton<CommandHostState>(`command-host:${kind}`, () => ({
    lifecycle: createOverlayLifecycle(createOverlayStack<CommandHostEntry>()),
    configsByCopy: new Map(),
  }))
}

/**
 * 仅供单测清空全局状态；产品代码不要调用。
 * 挂起条目统一 resolve(undefined)，不走业务 fallbackResult。
 * @internal d.ts 里不出现，避免被当成业务 API。
 */
export function resetCommandHostsForTests(): void {
  for (const kind of kinds()) {
    commandHostState(kind).lifecycle.clear((payload) => payload.resolve(undefined))
    deleteSingleton(`command-host:${kind}`)
  }
  kinds().clear()
}
