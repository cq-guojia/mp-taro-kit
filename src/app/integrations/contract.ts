/**
 * 可选集成的统一契约：core 只认品牌对象，不认具体域名，也不静态 import 任何集成实现。
 * 零 React / Taro / 业务域依赖，新增 withXxx 时只需新增一个集成模块并挂出口与类型。
 */
import { createSingleton, nextGlobalSeq } from '../../utils/singleton.js'

/**
 * 品牌键必须跨副本一致：主包 / 分包各打一份时 `Symbol()` 会造出两个不同的键，
 * 另一份代码创建的集成对象会被 core 当成普通对象静默跳过。
 */
const integrationBrand = Symbol.for('mptk.kit-integration')
export const KIT_INTEGRATION: unique symbol = integrationBrand as never

export type IntegrationReplay = 'always' | 'fingerprint' | 'independent'

const REPLAY_MODES: readonly IntegrationReplay[] = ['always', 'fingerprint', 'independent']

export interface KitIntegrationContext {
  /** 本轮总配置指纹是否变化（首帧为 true） */
  readonly fingerprintChanged: boolean
}

export interface KitIntegration<TOptions = unknown> {
  readonly [KIT_INTEGRATION]: true
  readonly name: string
  readonly order: number
  readonly replay: IntegrationReplay
  readonly options: TOptions
  /** 每次 createKitApp 都执行：幂等 provider / 胶水注册 */
  install?(ctx: KitIntegrationContext): void
  /** 按 replay 策略执行真正的配置下发 */
  apply?(ctx: KitIntegrationContext): void
  /** 上一次注册过、本次 createKitApp 不再携带时调用：清理其留下的全局配置 */
  cleanup?(): void
  /** fingerprint / independent 模式的指纹来源，默认稳定序列化 options */
  fingerprint?(): unknown
}

function assertIntegration(candidate: unknown): asserts candidate is KitIntegration {
  if (candidate === null || typeof candidate !== 'object') {
    throw new Error('[mp-taro-kit/app] 集成对象必须是 defineKitIntegration() 创建的对象')
  }
  const item = candidate as Partial<KitIntegration>
  if (typeof item.name !== 'string' || item.name === '') {
    throw new Error('[mp-taro-kit/app] 集成对象必须提供非空 name')
  }
  if (typeof item.order !== 'number' || !Number.isFinite(item.order)) {
    throw new Error(`[mp-taro-kit/app] 集成对象 ${item.name} 的 order 必须是有限数字`)
  }
  if (typeof item.replay !== 'string' || !REPLAY_MODES.includes(item.replay as IntegrationReplay)) {
    throw new Error(`[mp-taro-kit/app] 集成对象 ${item.name} 的 replay 只能是 always / fingerprint / independent`)
  }
  for (const hook of ['install', 'apply', 'cleanup', 'fingerprint'] as const) {
    const value = item[hook]
    if (value !== undefined && typeof value !== 'function') {
      throw new Error(`[mp-taro-kit/app] 集成对象 ${item.name} 的 ${hook} 必须是函数`)
    }
  }
}

export function defineKitIntegration<TOptions>(
  spec: Omit<KitIntegration<TOptions>, typeof KIT_INTEGRATION | 'order'> & { order?: number },
): KitIntegration<TOptions> {
  if (spec === null || typeof spec !== 'object') {
    throw new Error('[mp-taro-kit/app] defineKitIntegration() 需要描述对象')
  }
  const integration = { ...spec, [KIT_INTEGRATION]: true, order: spec.order ?? 0 }
  assertIntegration(integration)
  return integration
}

export function isKitIntegration(value: unknown): value is KitIntegration {
  return value !== null && typeof value === 'object' && (value as Partial<KitIntegration>)[KIT_INTEGRATION] === true
}

/** 只收集 options 顶层带品牌的集成对象；按 order、name 稳定排序；重名直接抛错。 */
export function collectIntegrations(options: Record<string, unknown>): KitIntegration[] {
  if (options === null || typeof options !== 'object') {
    throw new Error('[mp-taro-kit/app] collectIntegrations() 需要 options 对象')
  }
  const found: KitIntegration[] = []
  const seen = new Set<string>()
  for (const value of Object.values(options)) {
    if (!isKitIntegration(value)) continue
    assertIntegration(value)
    if (seen.has(value.name)) {
      throw new Error(`[mp-taro-kit/app] 重复的集成对象 ${value.name}；同一个能力只能注册一次`)
    }
    seen.add(value.name)
    found.push(value)
  }
  return found.sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

type AnyFunction = (...args: never[]) => unknown

/*
 * 函数 id 必须跨副本共享分配：指纹存在共享单例里，而 WeakMap / 计数器是模块级的，
 * 两个副本会各自从 1 编号，两份不同的回调可能都算出 `fn:1`，第二份配置被当成「没变」直接跳过。
 */
const functionIdSlot = createSingleton('kit-app-fnids', () => ({
  ids: new WeakMap<AnyFunction, number>(),
}))

function functionId(fn: AnyFunction): number {
  let id = functionIdSlot.ids.get(fn)
  if (id === undefined) {
    id = nextGlobalSeq('app-fn')
    functionIdSlot.ids.set(fn, id)
  }
  return id
}

/*
 * 本地 symbol 的标识也必须跨副本共享分配：两个副本各自从 1 编号，会让
 * `Symbol('x')` 在不同的集成选项里算出同一个指纹，配置变化被误判为「没变」。
 * 优先使用 ES2023 WeakMap<symbol, number> 自动回收临时 symbol，老引擎退回 Map。
 */
interface SymbolIdStore {
  get(key: symbol): number | undefined
  set(key: symbol, value: number): unknown
}

function createSymbolIdStore(): SymbolIdStore {
  try {
    const weak = new WeakMap<object, number>() as unknown as SymbolIdStore
    weak.set(Symbol('probe'), 0)
    return new WeakMap<object, number>() as unknown as SymbolIdStore
  } catch {
    return new Map<symbol, number>()
  }
}

const symbolIdSlot = createSingleton('kit-app-symids', () => ({
  ids: createSymbolIdStore(),
}))

/*
 * 自定义原型也要跨副本共享身份：只记 constructor.name 时，两个同名但行为不同的类
 * 会算出相同指纹；Object.create(null) 与 {} 也需要区分。
 */
const prototypeIdSlot = createSingleton('kit-app-protoids', () => ({
  ids: new WeakMap<object, number>(),
}))

function prototypeId(proto: object): number {
  let id = prototypeIdSlot.ids.get(proto)
  if (id === undefined) {
    id = nextGlobalSeq('app-proto')
    prototypeIdSlot.ids.set(proto, id)
  }
  return id
}

function symbolKey(value: symbol): string {
  const globalKey = Symbol.keyFor(value)
  if (globalKey !== undefined) return `global:${globalKey}`
  let id = symbolIdSlot.ids.get(value)
  if (id === undefined) {
    id = nextGlobalSeq('app-sym')
    symbolIdSlot.ids.set(value, id)
  }
  return `local:${value.description ?? ''}#${id}`
}

/**
 * 稳定指纹值：函数按跨副本 id、容器与特殊类型带类型标签、对象键排序，
 * 并处理 Date / RegExp / Map / Set / BigInt / Symbol / 循环引用 / undefined，
 * 输出一定能被 JSON.stringify 序列化，不会因特殊值抛错或丢字段。
 */
export function fingerprintValue(value: unknown): unknown {
  const ancestors = new Map<object, number>()
  let depth = 0

  function encodeObjectKey(key: string | symbol): unknown {
    return typeof key === 'symbol' ? { $type: 'symbol-key', key: symbolKey(key) } : key
  }

  function encodeEntries(entries: Array<readonly [unknown, unknown]>): Array<readonly [unknown, unknown]> {
    return entries.sort((a, b) => {
      const left = JSON.stringify(a[0])
      const right = JSON.stringify(b[0])
      return left < right ? -1 : left > right ? 1 : 0
    })
  }

  function walk(current: unknown): unknown {
    if (current === null) return null
    const kind = typeof current
    if (kind === 'function') return { $type: 'function', id: functionId(current as AnyFunction) }
    if (kind === 'symbol') return { $type: 'symbol', key: symbolKey(current as symbol) }
    if (kind === 'bigint') return { $type: 'bigint', value: String(current) }
    if (kind === 'undefined') return { $type: 'undefined' }
    if (kind === 'number') {
      const num = current as number
      if (Number.isNaN(num)) return { $type: 'number', value: 'NaN' }
      if (num === Infinity) return { $type: 'number', value: 'Infinity' }
      if (num === -Infinity) return { $type: 'number', value: '-Infinity' }
      if (Object.is(num, -0)) return { $type: 'number', value: '-0' }
      return num
    }
    if (kind !== 'object') return current

    const object = current as object
    if (ancestors.has(object)) return { $type: 'circular', depth: ancestors.get(object) }
    depth += 1
    ancestors.set(object, depth)
    try {
      // 用内部槽调用判断特殊类型：只判断 instanceof 会让 Object.create(Date.prototype) 这类伪对象在访问方法时抛错。
      try {
        const time = Date.prototype.getTime.call(object as Date)
        return { $type: 'date', value: Number.isNaN(time) ? 'Invalid Date' : new Date(time).toISOString() }
      } catch { /* 不是真正的 Date */ }
      try {
        const source = Reflect.get(RegExp.prototype, 'source', object) as unknown
        const flags = Reflect.get(RegExp.prototype, 'flags', object) as unknown
        if (typeof source === 'string' && typeof flags === 'string') {
          return { $type: 'regexp', source, flags }
        }
      } catch { /* 不是真正的 RegExp */ }
      try {
        const entries = [...Map.prototype.entries.call(object as Map<unknown, unknown>)]
          .map(([key, item]) => {
            const pair = [walk(key), walk(item)] as const
            return { sort: JSON.stringify(pair), pair }
          })
          .sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0))
          .map((entry) => entry.pair)
        return { $type: 'map', entries }
      } catch { /* 不是真正的 Map */ }
      try {
        const values = [...Set.prototype.values.call(object as Set<unknown>)]
          .map((item) => {
            const serialized = walk(item)
            return { sort: JSON.stringify(serialized), value: serialized }
          })
          .sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0))
          .map((entry) => entry.value)
        return { $type: 'set', values }
      } catch { /* 不是真正的 Set */ }
      if (Array.isArray(object)) {
        const items: unknown[] = []
        for (let index = 0; index < object.length; index += 1) {
          items.push(
            Object.getOwnPropertyDescriptor(object, index) !== undefined
              ? walk(object[index])
              : { $type: 'hole' },
          )
        }
        const extraKeys = Reflect.ownKeys(object).filter((key) => {
          if (key === 'length') return false
          if (typeof key === 'string' && /^(?:0|[1-9]\d*)$/.test(key)) {
            const index = Number(key)
            if (index < object.length) return false
          }
          return Object.prototype.propertyIsEnumerable.call(object, key)
        })
        if (extraKeys.length === 0) return { $type: 'array', items }
        const entries = encodeEntries(extraKeys.map((key) => [
          encodeObjectKey(key),
          walk((object as unknown as Record<PropertyKey, unknown>)[key]),
        ] as const))
        return { $type: 'array', items, entries }
      }
      const entries = encodeEntries(
        Reflect.ownKeys(object)
          .filter((key) => Object.prototype.propertyIsEnumerable.call(object, key))
          .map((key) => [
            encodeObjectKey(key),
            walk((object as Record<PropertyKey, unknown>)[key]),
          ] as const),
      )
      const prototype = Object.getPrototypeOf(object) as { constructor?: { name?: unknown } } | null
      if (prototype === null) {
        return { $type: 'object', proto: 'null', entries }
      }
      if (prototype === Object.prototype) return { $type: 'object', entries }
      const ctor = prototype.constructor?.name
      const tag = typeof ctor === 'string' && ctor !== '' && ctor !== 'Object' ? ctor : null
      return tag === null
        ? { $type: 'object', protoId: prototypeId(prototype), entries }
        : { $type: 'object', ctor: tag, protoId: prototypeId(prototype), entries }
    } finally {
      ancestors.delete(object)
      depth -= 1
    }
  }

  return walk(value)
}

/** 集成指纹：始终返回字符串，特殊值不会让序列化抛错或变成 undefined。 */
export function fingerprintOf(integration: KitIntegration): string {
  const source = integration.fingerprint === undefined ? integration.options : integration.fingerprint()
  return JSON.stringify(fingerprintValue(source))
}

/** 按相位执行：install 每次跑；fingerprint 仅总指纹变化时跑；independent 独立判指纹；always 每次跑。 */
export function runIntegrationPhase(
  integrations: readonly KitIntegration[],
  phase: 'install' | 'fingerprint' | 'independent' | 'always',
  ctx: KitIntegrationContext,
  slots: { integrationFingerprints: Map<string, string> },
): void {
  for (const integration of integrations) {
    if (phase === 'install') {
      integration.install?.(ctx)
      continue
    }
    if (phase === 'independent') {
      if (integration.replay !== 'independent') continue
      const next = fingerprintOf(integration)
      if (slots.integrationFingerprints.get(integration.name) === next) continue
      integration.apply?.(ctx)
      slots.integrationFingerprints.set(integration.name, next)
      continue
    }
    if (integration.replay !== phase) continue
    if (phase === 'fingerprint' && !ctx.fingerprintChanged) continue
    integration.apply?.(ctx)
  }
}
