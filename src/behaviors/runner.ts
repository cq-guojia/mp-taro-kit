/**
 * 行为执行器：内部模块，不单独作为公开子路径。
 *
 * 每个宿主（页面 / 组件）构造时拿一个执行器；相位到达时先跑行为的 `on*`、再跑宿主自己的钩子、
 * 最后跑行为的 `after*`。方法在第一个相位注入宿主实例（构造期读不到派生类字段，选择字段
 * `behaviors` 只在相位期才有值），因此 `onWillMount` 起就能用 `this.<分组>.<方法>()`。
 *
 * 中止语义：任一钩子返回 `false` 即停止该宿主后续钩子与相位；相位门由基类照常兑现，
 * 等门的子组件不会悬挂。每个行为单独 try/catch，一个抛错不影响其他行为。
 */
import { getBehaviorRegistry } from './registry.js'
import type { KitBehaviorConfig, KitBehaviorPhase, KitBehaviorScope } from './index.js'

export type KitBehaviorHostKind = 'page' | 'component'

/** 宿主只要求可能带 `behaviors` 选择字段；具体类型由消费方扩展。 */
export interface KitBehaviorHost {
  behaviors?: unknown
}

export interface KitBehaviorRunner {
  /** 行为 `on*`；宿主钩子之前调用。 */
  before(phase: KitBehaviorPhase): Promise<void>
  /** 行为 `after*`；宿主钩子之后调用。 */
  after(phase: KitBehaviorPhase): Promise<void>
  /** 是否已被行为中止（返回过 false）。 */
  halted(): boolean
  /** 外部停止（页面/组件 stopLifecycle）：当前相位的 after* 与后续相位都不再跑。 */
  halt(): void
}

type OnHookName = 'onWillMount' | 'onDidMount' | 'onDidShow'
type AfterHookName = 'afterWillMount' | 'afterDidMount' | 'afterDidShow'

const ON_HOOK: Record<KitBehaviorPhase, OnHookName> = {
  willMount: 'onWillMount',
  didMount: 'onDidMount',
  didShow: 'onDidShow',
}

const AFTER_HOOK: Record<KitBehaviorPhase, AfterHookName> = {
  willMount: 'afterWillMount',
  didMount: 'afterDidMount',
  didShow: 'afterDidShow',
}

interface ResolvedBehavior {
  /** 单套固定为 `behavior`（只用于日志），多套是分组名（日志 + 命名空间）。 */
  name: string
  config: KitBehaviorConfig
  params: unknown
}

function scopeMatches(scope: KitBehaviorScope | undefined, kind: KitBehaviorHostKind): boolean {
  return scope === undefined || scope === 'both' || scope === kind
}

function readSelection(host: KitBehaviorHost): Record<string, unknown> | undefined {
  const value = host.behaviors
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

export function createBehaviorRunner(
  host: KitBehaviorHost & object,
  kind: KitBehaviorHostKind,
): KitBehaviorRunner {
  let halted = false
  let injectedSingle = false
  let warnedSelection = false
  const injectedGroups = new Set<string>()

  function resolve(): { single: boolean; entries: ResolvedBehavior[] } {
    const registry = getBehaviorRegistry()
    if (registry.single !== undefined) {
      const config = registry.single
      if (!scopeMatches(config.scope, kind)) return { single: true, entries: [] }
      return { single: true, entries: [{ name: 'behavior', config, params: undefined }] }
    }
    const selection = readSelection(host)
    if (selection === undefined) {
      // 多套已注册、宿主却把 behaviors 写成了非对象：按未选择处理，但告警一次，
      // 否则「一个行为都不跑」最难排查。没写（undefined）是正常情况，不告警。
      if (host.behaviors !== undefined && registry.named.size > 0 && !warnedSelection) {
        warnedSelection = true
        console.warn(
          '[mp-taro-kit/behaviors] 宿主的 behaviors 必须是「分组名 → 参数」的对象，已按未选择任何分组处理',
        )
      }
      return { single: false, entries: [] }
    }
    const entries: ResolvedBehavior[] = []
    // 按宿主声明序执行；注册了但宿主没选的、scope 不匹配的都跳过。
    for (const name of Object.keys(selection)) {
      const config = registry.named.get(name)
      if (config === undefined || !scopeMatches(config.scope, kind)) continue
      entries.push({ name, config, params: selection[name] })
    }
    return { single: false, entries }
  }

  function inject(resolution: { single: boolean; entries: ResolvedBehavior[] }): void {
    const target = host as unknown as Record<string, unknown>
    for (const entry of resolution.entries) {
      const methods = entry.config.methods
      if (methods === undefined) continue
      if (resolution.single) {
        if (injectedSingle) continue
        injectedSingle = true
        for (const [method, fn] of Object.entries(methods)) {
          if (method in host) {
            console.warn(`[mp-taro-kit/behaviors] 宿主已有 ${method}，行为方法未注入，保留宿主实现`)
            continue
          }
          target[method] = fn.bind(host)
        }
        continue
      }
      if (injectedGroups.has(entry.name)) continue
      injectedGroups.add(entry.name)
      // 分组名是宿主实例上的保留命名空间：宿主自己声明了同名成员就以宿主为准。
      if (entry.name in host) {
        console.warn(
          `[mp-taro-kit/behaviors] 分组 ${entry.name} 与宿主成员同名，行为方法未注入，保留宿主实现`,
        )
        continue
      }
      const bag: Record<string, unknown> = {}
      for (const [method, fn] of Object.entries(methods)) bag[method] = fn.bind(host)
      target[entry.name] = bag
    }
  }

  async function run(phase: KitBehaviorPhase, timing: 'on' | 'after'): Promise<void> {
    if (halted) return
    const resolution = resolve()
    inject(resolution)
    const hookName = timing === 'on' ? ON_HOOK[phase] : AFTER_HOOK[phase]
    for (const entry of resolution.entries) {
      if (halted) return
      const hook = entry.config[hookName] as ((params: unknown) => unknown) | undefined
      if (typeof hook !== 'function') continue
      try {
        const result = await hook.call(host, entry.params)
        if (result === false) halted = true
      } catch (error) {
        console.error(`[mp-taro-kit/behaviors] ${entry.name} ${hookName}`, error)
      }
    }
  }

  return {
    before: (phase) => run(phase, 'on'),
    after: (phase) => run(phase, 'after'),
    halted: () => halted,
    halt: () => {
      halted = true
    },
  }
}
