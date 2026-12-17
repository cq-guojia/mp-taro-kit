/**
 * 行为执行器：内部模块，不单独作为公开子路径。
 *
 * 页面 / 组件生命周期各持一个执行器；相位到达时先跑行为的 `on*`、再跑宿主自己的回调、
 * 最后跑 `after*`。方法不再注入宿主实例，而是在第一个相位解析出稳定的句柄对象，
 * 由 `usePageLifecycle` / `useComponentLifecycle` 以 `behaviors` 返回给调用方：
 * 单套平铺 `behaviors.<方法>()`，多套 `behaviors.<分组>.<方法>()`。
 *
 * 中止语义：任一钩子返回 `false` 即停止该宿主后续钩子与相位；相位门照常兑现，
 * 等门的子组件不会悬挂。每个行为单独 try/catch，一个抛错不影响其他行为。
 */
import { getBehaviorRegistry } from './registry.js'
import type {
  KitBehaviorConfig,
  KitBehaviorHandles,
  KitBehaviorPhase,
  KitBehaviorScope,
} from './index.js'

export type KitBehaviorHostKind = 'page' | 'component'

export interface KitBehaviorRunner {
  /** 行为 `on*`；宿主回调之前调用。 */
  before(phase: KitBehaviorPhase): Promise<void>
  /** 行为 `after*`；宿主回调之后调用。 */
  after(phase: KitBehaviorPhase): Promise<void>
  /** 方法句柄：单套平铺，多套按分组挂；没配 methods 时是空对象。 */
  handles(): KitBehaviorHandles
  /** 是否已被行为中止（返回过 false）。 */
  halted(): boolean
  /** 外部停止：当前相位的 after* 与后续相位都不再跑。 */
  halt(): void
  /** 解除中止状态（组件卸载后复挂用）：后续相位重新允许执行。 */
  reset(): void
}

type OnHookName = 'onLoad' | 'onReady' | 'onShow'
type AfterHookName = 'afterLoad' | 'afterReady' | 'afterShow'

const ON_HOOK: Record<KitBehaviorPhase, OnHookName> = {
  load: 'onLoad',
  ready: 'onReady',
  show: 'onShow',
}

const AFTER_HOOK: Record<KitBehaviorPhase, AfterHookName> = {
  load: 'afterLoad',
  ready: 'afterReady',
  show: 'afterShow',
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

function readSelection(selection: unknown): Record<string, unknown> | undefined {
  if (typeof selection !== 'object' || selection === null || Array.isArray(selection)) return undefined
  return selection as Record<string, unknown>
}

export function createBehaviorRunner(selection: unknown, kind: KitBehaviorHostKind): KitBehaviorRunner {
  let halted = false
  let resolvedHandles: KitBehaviorHandles | null = null
  let warnedSelection = false

  function resolve(): { single: boolean; entries: ResolvedBehavior[] } {
    const registry = getBehaviorRegistry()
    if (registry.single !== undefined) {
      const config = registry.single
      if (!scopeMatches(config.scope, kind)) return { single: true, entries: [] }
      return { single: true, entries: [{ name: 'behavior', config, params: undefined }] }
    }
    const picked = readSelection(selection)
    if (picked === undefined) {
      // 多套已注册、宿主却把 behaviors 写成了非对象：按未选择处理，但告警一次，
      // 否则「一个行为都不跑」最难排查。没写（undefined）是正常情况，不告警。
      if (selection !== undefined && registry.named.size > 0 && !warnedSelection) {
        warnedSelection = true
        console.warn(
          '[mp-taro-kit/behaviors] behaviors 必须是「分组名 → 参数」的对象，已按未选择任何分组处理',
        )
      }
      return { single: false, entries: [] }
    }
    const entries: ResolvedBehavior[] = []
    // 按宿主声明序执行；注册了但宿主没选的、scope 不匹配的都跳过。
    for (const name of Object.keys(picked)) {
      const config = registry.named.get(name)
      if (config === undefined || !scopeMatches(config.scope, kind)) continue
      entries.push({ name, config, params: picked[name] })
    }
    return { single: false, entries }
  }

  function buildHandles(): KitBehaviorHandles {
    const resolution = resolve()
    const out: Record<string, unknown> = {}
    for (const entry of resolution.entries) {
      const methods = entry.config.methods
      if (methods === undefined) continue
      if (resolution.single) {
        for (const [method, fn] of Object.entries(methods)) out[method] = fn
        continue
      }
      out[entry.name] = { ...methods }
    }
    return out as KitBehaviorHandles
  }

  async function run(phase: KitBehaviorPhase, timing: 'on' | 'after'): Promise<void> {
    if (halted) return
    const resolution = resolve()
    const hookName = timing === 'on' ? ON_HOOK[phase] : AFTER_HOOK[phase]
    for (const entry of resolution.entries) {
      if (halted) return
      const hook = entry.config[hookName] as ((params: unknown) => unknown) | undefined
      if (typeof hook !== 'function') continue
      try {
        const result = await hook(entry.params)
        if (result === false) halted = true
      } catch (error) {
        console.error(`[mp-taro-kit/behaviors] ${entry.name} ${hookName}`, error)
      }
    }
  }

  return {
    before: (phase) => run(phase, 'on'),
    after: (phase) => run(phase, 'after'),
    handles: () => {
      // 句柄在第一个相位解析：此时页面/组件已经渲染过，注册表与选择都已就绪。
      if (resolvedHandles === null) resolvedHandles = buildHandles()
      return resolvedHandles
    },
    halted: () => halted,
    halt: () => {
      halted = true
    },
    reset: () => {
      halted = false
    },
  }
}
