/**
 * 行为执行器：内部模块，不单独作为公开子路径。
 *
 * 页面 / 组件生命周期各持一个执行器；相位到达时先跑行为的 `on*`、再跑宿主自己的回调、
 * 最后跑 `after*`。方法不再注入宿主实例，而是在第一个相位解析出稳定的句柄对象，
 * 由 `usePageLifecycle` / `useComponentLifecycle` 以 `behaviors` 返回给调用方：
 * 单套平铺 `behaviors.<方法>()`，多套 `behaviors.<分组>.<方法>()`。
 *
 * 选择规则：
 * - 单套：不写执行单套，`null` 跳过，其余值忽略；
 * - 多套：不写走 `behaviorsDefault`，`null` 跳过，数组是完整调度，对象只覆盖默认调度参数。
 *
 * 中止语义：任一钩子返回 `false` 即停止该宿主后续钩子与相位；相位门照常兑现，
 * 等门的子组件不会悬挂。每个行为单独 try/catch，一个抛错不影响其他行为。
 */
import { getBehaviorRegistry } from './registry.js'
import { isPlainObject, mergeBehaviorParams, normalizeScheduleEntry } from './schedule.js'
import type {
  KitBehaviorConfig,
  KitBehaviorHandles,
  KitBehaviorPageContext,
  KitBehaviorPhase,
  KitBehaviorScope,
} from './index.js'

export type KitBehaviorHostKind = 'page' | 'component'

export interface KitBehaviorRunner {
  /** 行为 `on*`；宿主回调之前调用。返回行为钩子收集的 params 补丁数组（仅 load 相位有意义）。 */
  before(phase: KitBehaviorPhase): Promise<Partial<Record<string, unknown>>[]>
  /** 行为 `after*`；宿主回调之后调用。返回行为钩子收集的 params 补丁数组（调用方通常忽略）。 */
  after(phase: KitBehaviorPhase): Promise<Partial<Record<string, unknown>>[]>
  /** 方法句柄：单套平铺，多套按分组挂；没配 methods 时是空对象。 */
  handles(): KitBehaviorHandles
  /** 是否已被行为中止（返回过 false）。 */
  halted(): boolean
  /** 外部停止：当前相位的 after* 与后续相位都不再跑。 */
  halt(): void
  /** 解除中止状态（组件卸载后复挂用）：后续相位重新允许执行。 */
  reset(): void
}

type OnHookName = 'onLoad' | 'onReady' | 'onShow' | 'onHide' | 'onUnload'
type AfterHookName = 'afterLoad' | 'afterReady' | 'afterShow' | 'afterHide' | 'afterUnload'

const ON_HOOK: Record<KitBehaviorPhase, OnHookName> = {
  load: 'onLoad',
  ready: 'onReady',
  show: 'onShow',
  hide: 'onHide',
  unload: 'onUnload',
}

const AFTER_HOOK: Record<KitBehaviorPhase, AfterHookName> = {
  load: 'afterLoad',
  ready: 'afterReady',
  show: 'afterShow',
  hide: 'afterHide',
  unload: 'afterUnload',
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

const EMPTY_CONTEXT: KitBehaviorPageContext = Object.freeze({ route: '', params: Object.freeze({}) })

export function createBehaviorRunner(
  readSelection: () => unknown,
  kind: KitBehaviorHostKind,
  readContext: () => KitBehaviorPageContext = () => EMPTY_CONTEXT,
): KitBehaviorRunner {
  let halted = false
  let resolvedHandles: KitBehaviorHandles | null = null
  const warned = new Set<string>()
  // 记录已执行的 `${phase}:${timing}` key，避免同一相位在宿主回调和补丁收集两条路径重复跑。
  // reset() 时清空：页面 restart / hidden page merge 后相位需要重新来。
  const executedPhases = new Set<string>()

  function warn(tag: string, message: string): void {
    if (warned.has(tag)) return
    warned.add(tag)
    console.warn(message)
  }

  function resolve(): { single: boolean; entries: ResolvedBehavior[] } {
    const registry = getBehaviorRegistry()
    const selection = readSelection()
    if (registry.single !== undefined) {
      if (selection === null) return { single: true, entries: [] }
      const config = registry.single
      if (!scopeMatches(config.scope, kind)) return { single: true, entries: [] }
      return { single: true, entries: [{ name: 'behavior', config, params: undefined }] }
    }

    const defaultEntries = registry.defaultSchedule
    const defaultParams = new Map<string, unknown>()
    for (const entry of defaultEntries) defaultParams.set(entry.group, entry.params)

    if (selection === undefined) {
      const entries: ResolvedBehavior[] = []
      for (const item of defaultEntries) {
        const config = registry.named.get(item.group)
        if (config === undefined || !scopeMatches(config.scope, kind)) continue
        entries.push({ name: item.group, config, params: item.params })
      }
      return { single: false, entries }
    }
    if (selection === null) return { single: false, entries: [] }

    if (Array.isArray(selection)) {
      const entries: ResolvedBehavior[] = []
      const seen = new Set<string>()
      for (const raw of selection) {
        let item: { group: string; params: unknown }
        try {
          item = normalizeScheduleEntry(raw, 'behaviors')
        } catch (error) {
          warn('invalid-schedule', error instanceof Error ? error.message : '[mp-taro-kit/behaviors] behaviors 调度项非法，已跳过')
          continue
        }
        if (seen.has(item.group)) {
          warn('duplicate-group', `[mp-taro-kit/behaviors] behaviors 里分组 ${item.group} 重复，已跳过重复项`)
          continue
        }
        seen.add(item.group)
        const config = registry.named.get(item.group)
        if (config === undefined) {
          warn('unknown-group', `[mp-taro-kit/behaviors] behaviors 引用了未注册的分组 ${item.group}，已跳过`)
          continue
        }
        if (!scopeMatches(config.scope, kind)) continue
        entries.push({
          name: item.group,
          config,
          params: mergeBehaviorParams(defaultParams.get(item.group), item.params),
        })
      }
      return { single: false, entries }
    }

    if (isPlainObject(selection)) {
      const knownDefault = new Set(defaultEntries.map((entry) => entry.group))
      for (const key of Object.keys(selection)) {
        if (!knownDefault.has(key)) {
          warn('override-default', `[mp-taro-kit/behaviors] behaviors 覆盖参数引用了不在 behaviorsDefault 里的分组 ${key}，已忽略`)
          break
        }
      }
      const overrides = new Map(Object.entries(selection))
      const entries: ResolvedBehavior[] = []
      for (const item of defaultEntries) {
        const config = registry.named.get(item.group)
        if (config === undefined || !scopeMatches(config.scope, kind)) continue
        entries.push({
          name: item.group,
          config,
          params: mergeBehaviorParams(item.params, overrides.get(item.group)),
        })
      }
      return { single: false, entries }
    }

    warn('invalid-type', '[mp-taro-kit/behaviors] behaviors 必须是 null、调度数组或覆盖参数对象，已按不执行任何行为处理')
    return { single: false, entries: [] }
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

  async function run(phase: KitBehaviorPhase, timing: 'on' | 'after'): Promise<Partial<Record<string, unknown>>[]> {
    // 只有 load 相位需要防重复：load 既要在 lifecycle-core 外层预跑拿 params 补丁，
    // 又要在 runHostPhase 内层调一次，两个路径指向同一个相位时机。
    // show/hide/ready/unload 是可重复触发的相位（每次页面显示都调），不能防。
    if (phase === 'load') {
      const phaseKey = `${phase}:${timing}`
      if (executedPhases.has(phaseKey)) return []
      executedPhases.add(phaseKey)
    }
    if (halted) return []
    const resolution = resolve()
    const hookName = timing === 'on' ? ON_HOOK[phase] : AFTER_HOOK[phase]
    const context = Object.freeze({ ...readContext() })
    const patches: Partial<Record<string, unknown>>[] = []
    for (const entry of resolution.entries) {
      if (halted) return patches
      const hook = entry.config[hookName] as
        | ((context: KitBehaviorPageContext, params: unknown) => unknown)
        | undefined
      if (typeof hook !== 'function') continue
      try {
        const result = await hook(context, entry.params)
        if (result === false) {
          halted = true
        } else if (isPlainObject(result)) {
          // plain object 返回值：load 相位时作为 params 补丁合并，其他相位返回但调用方忽略。
          patches.push(result)
        }
      } catch (error) {
        console.error(`[mp-taro-kit/behaviors] ${entry.name} ${hookName}`, error)
      }
    }
    return patches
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
      executedPhases.clear()
    },
  }
}
