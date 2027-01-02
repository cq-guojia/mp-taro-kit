/**
 * 行为注册表：内部模块，不单独作为公开子路径。
 *
 * `createKitApp` 每次执行都整体重设（与 HMR / 多 App 实例对齐），不进配置指纹：
 * 注册表变了不影响已完成的装配，后续相位直接读新实现。
 * 状态放跨副本单例，主包 / 分包各打一份时仍只有一套。
 *
 * 一台宿主的生命周期 hook 拿到自己的执行器，相位到达时按选择读注册表；
 * 宿主选择写在 `usePageLifecycle` / `useComponentLifecycle` 的 `behaviors` 选项里，
 * 多套不写选择时走默认调度清单（`withBehaviors` 的第二个参数 `{ default }`）。
 */
import { createSingleton } from '../utils/singleton.js'
import type { KitBehaviorConfig, KitBehaviorScope } from './index.js'
import { isPlainObject, normalizeSchedule, type NormalizedBehaviorEntry } from './schedule.js'

export interface BehaviorRegistry {
  /** 单套：全局生效，宿主不写选择字段。 */
  single: KitBehaviorConfig | undefined
  /** 多套：键为分组名，宿主按 behaviors 字段调度。 */
  named: Map<string, KitBehaviorConfig>
  /** 多套默认调度：宿主不写 behaviors 时按顺序执行。 */
  defaultSchedule: readonly NormalizedBehaviorEntry[]
}

const SCOPES: readonly KitBehaviorScope[] = ['page', 'component', 'both']

const HOOK_NAMES = [
  'onLoad',
  'onReady',
  'onShow',
  'onHide',
  'onUnload',
  'afterLoad',
  'afterReady',
  'afterShow',
  'afterHide',
  'afterUnload',
] as const

function slot(): BehaviorRegistry {
  return createSingleton<BehaviorRegistry>('behaviors', () => ({
    single: undefined,
    named: new Map<string, KitBehaviorConfig>(),
    defaultSchedule: [],
  }))
}

/** 判定「一套配置」的保留键；多套的分组名不许用它们，分组配置里也不许出现别的键。 */
const RESERVED_KEYS: ReadonlySet<string> = new Set<string>([...HOOK_NAMES, 'scope', 'methods'])

function assertConfig(name: string, value: unknown): asserts value is KitBehaviorConfig {
  if (!isPlainObject(value)) {
    throw new Error(`[mp-taro-kit/behaviors] ${name} 必须是对象`)
  }
  for (const key of Object.keys(value)) {
    if (!RESERVED_KEYS.has(key)) {
      throw new Error(
        `[mp-taro-kit/behaviors] ${name}.${key} 不是可识别的行为字段；可用字段：scope / methods / ${HOOK_NAMES.join(' / ')}`,
      )
    }
  }
  const scope = value.scope
  if (scope !== undefined && !SCOPES.includes(scope as KitBehaviorScope)) {
    throw new Error(`[mp-taro-kit/behaviors] ${name}.scope 只能是 page / component / both`)
  }
  for (const hook of HOOK_NAMES) {
    const fn = value[hook]
    if (fn !== undefined && typeof fn !== 'function') {
      throw new Error(`[mp-taro-kit/behaviors] ${name}.${hook} 必须是函数`)
    }
  }
  const methods = value.methods
  if (methods !== undefined) {
    if (!isPlainObject(methods)) {
      throw new Error(`[mp-taro-kit/behaviors] ${name}.methods 必须是对象`)
    }
    for (const [method, fn] of Object.entries(methods)) {
      if (typeof fn !== 'function') {
        throw new Error(`[mp-taro-kit/behaviors] ${name}.methods.${method} 必须是函数`)
      }
    }
  }
}

export interface SetBehaviorRegistryOptions {
  /**
   * 一个键、两种形状：含 `scope` / `methods` / 任一钩子键即一套配置（单套），
   * 否则按键为分组名的字典处理（多套）。形状判别只认键名，不认值。
   */
  behaviors?: unknown
  /** 多套默认调度清单；只与多套 behaviors 一起使用，条目写组名或 `[组名, 参数?]`。 */
  schedule?: unknown
}

function freezeConfig(config: KitBehaviorConfig): KitBehaviorConfig {
  const source = config as unknown as Record<string, unknown>
  const copy: Record<string, unknown> = {}
  for (const key of Object.keys(source)) {
    const value = source[key]
    copy[key] = key === 'methods' && isPlainObject(value) ? Object.freeze({ ...value }) : value
  }
  return Object.freeze(copy) as unknown as KitBehaviorConfig
}

function cloneAndFreeze(value: unknown, seen = new WeakMap<object, unknown>()): unknown {
  if (value === null || typeof value !== 'object') return value
  if (seen.has(value)) return seen.get(value)
  if (Array.isArray(value)) {
    const copy: unknown[] = []
    seen.set(value, copy)
    for (const item of value) copy.push(cloneAndFreeze(item, seen))
    return Object.freeze(copy)
  }
  if (isPlainObject(value)) {
    const copy: Record<string, unknown> = {}
    seen.set(value, copy)
    for (const key of Object.keys(value)) copy[key] = cloneAndFreeze(value[key], seen)
    return Object.freeze(copy)
  }
  // 类实例 / Map / Set / Date / 函数等不可安全克隆：原样返回，不得冻结调用方传入的对象。
  return value
}

function freezeParams(params: unknown): unknown {
  return cloneAndFreeze(params)
}

function freezeSchedule(entries: NormalizedBehaviorEntry[]): readonly NormalizedBehaviorEntry[] {
  return Object.freeze(
    entries.map((entry) =>
      Object.freeze({
        group: entry.group,
        params: freezeParams(entry.params),
      }),
    ),
  )
}

/**
 * 整体重设注册表。没给 behaviors 即清空——`createKitApp` 不再带行为时，上一次注册不残留。
 * 单套 / 多套由对象形状决定：出现保留键按单套；既有一套配置的字段又出现别的分组名则当场抛，
 * 不做「猜一半、静默忽略一半」。校验与拷贝全部完成后才一次性替换状态，中途失败不破坏旧注册表。
 */
export function setBehaviorRegistry(options: SetBehaviorRegistryOptions): void {
  const behaviors = options.behaviors
  const schedule = options.schedule
  let nextSingle: KitBehaviorConfig | undefined
  const nextNamed = new Map<string, KitBehaviorConfig>()
  let nextDefault: readonly NormalizedBehaviorEntry[] = []

  if (behaviors !== undefined) {
    if (!isPlainObject(behaviors)) {
      throw new Error('[mp-taro-kit/behaviors] behaviors 必须是对象：一套行为的配置，或「分组名 → 配置」的字典')
    }
    const keys = Object.keys(behaviors)
    const looksSingle = keys.some((key) => RESERVED_KEYS.has(key))
    if (looksSingle) {
      if (schedule !== undefined) {
        throw new Error('[mp-taro-kit/behaviors] 单套 behaviors 不支持默认调度')
      }
      const strays = keys.filter((key) => !RESERVED_KEYS.has(key))
      if (strays.length > 0) {
        const functionStray = strays.find((key) => typeof behaviors[key] === 'function')
        if (functionStray !== undefined) {
          throw new Error(
            `[mp-taro-kit/behaviors] behaviors.${functionStray} 不是可识别的行为字段（可能拼错钩子名）；可用字段：scope / methods / ${HOOK_NAMES.join(' / ')}；若它是多套分组名，则不能与单套字段混用`,
          )
        }
        throw new Error(
          `[mp-taro-kit/behaviors] behaviors.${strays[0]}：同一个对象里不能既有一套行为的字段（scope / methods / on* / after*）又有分组名；多套时分组名也不能用这些保留键；若本意是单套字段，请检查是否拼错字段名`,
        )
      }
      assertConfig('behaviors', behaviors)
      nextSingle = freezeConfig(behaviors)
    } else {
      for (const [group, config] of Object.entries(behaviors)) {
        if (config === undefined) continue
        assertConfig(`behaviors.${group}`, config)
        nextNamed.set(group, freezeConfig(config))
      }
      if (schedule !== undefined) {
        const entries = normalizeSchedule(schedule, '默认调度')
        for (const entry of entries) {
          if (!nextNamed.has(entry.group)) {
            throw new Error(`[mp-taro-kit/behaviors] 默认调度引用了未注册的分组 ${entry.group}`)
          }
        }
        nextDefault = freezeSchedule(entries)
      }
    }
  } else if (schedule !== undefined) {
    throw new Error('[mp-taro-kit/behaviors] 默认调度需要同时注册多套 behaviors')
  }

  const state = slot()
  state.single = nextSingle
  state.named = nextNamed
  state.defaultSchedule = nextDefault
}

export function getBehaviorRegistry(): Readonly<BehaviorRegistry> {
  return slot()
}

/** 仅供 resetKitForTests 使用。 */
export function resetBehaviorsForTests(): void {
  const state = slot()
  state.single = undefined
  state.named = new Map<string, KitBehaviorConfig>()
  state.defaultSchedule = []
}
