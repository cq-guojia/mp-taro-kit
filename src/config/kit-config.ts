// 配置契约与运行时槽：唯一真源是项目根 kit.config.mjs，默认值由生成器写成
// ./kit-config.generated.js（字面量产物，不是第二份真源）。
import { createSingleton } from '../utils/singleton.js'
import { DEFAULT_KIT_CONFIG } from './kit-config.generated.js'
import type { KitConfigDefaults } from './kit-config.generated.js'

/**
 * 逐层可选；字典（headers / 窗口字段表）按键覆盖。
 * 显式 `undefined` 视为「没给」，不得把默认值删成 undefined——生成的 theme.json 永远是全表。
 */
export type DeepPartial<T> = {
  [K in keyof T]?: string extends keyof T[K]
    ? T[K] | undefined
    : T[K] extends object
      ? DeepPartial<T[K]> | undefined
      : T[K] | undefined
}

export type KitConfig = DeepPartial<KitConfigDefaults>

interface KitSlot {
  config: KitConfigDefaults
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 递归按键覆盖：显式 undefined 是「没给」，不能抹掉默认键。
 * runtime.request.headers 是整表覆盖（默认表为空对象，没有可继承的键）。
 * 不逐个 hand-write 子组——漏写一个子组就会整组被替换，且不报错；新增 runtime 子组自动纳管。
 */
function mergeDeep<T>(base: T, override: unknown, path = ''): T {
  if (path === 'runtime.request.headers') {
    return (override === undefined || override === null ? base : { ...(override as object) }) as T
  }
  if (!isPlainObject(base) || !isPlainObject(override)) {
    // null 与 undefined 一样是「没给」：JSON 拼配置时给 null 不能把整组打成空值。
    return (override === undefined || override === null ? base : override) as T
  }
  const merged: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue
    const nextPath = path === '' ? key : `${path}.${key}`
    merged[key] = mergeDeep((base as Record<string, unknown>)[key], value, nextPath)
  }
  return merged as T
}

/** 宿主可写的差异形状：只写要改的键，其余吃库默认。 */
export function defineKitConfig(config: KitConfig): KitConfig {
  return config
}

function slot(): KitSlot {
  return createSingleton<KitSlot>('kit-config', () => ({ config: deepFreeze(DEFAULT_KIT_CONFIG) }))
}

/** 默认表与合并结果都冻结：调用方原地改 getKitConfig() 会绕过 setKitConfig 的合并语义。 */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

/** 写运行时配置槽；createKitApp 会自动注入插件生成的宿主配置，此处保留给高级手动接入。 */
export function setKitConfig(overrides: KitConfig = {}): KitConfigDefaults {
  const current = slot().config
  const merged: KitConfigDefaults = {
    ...current,
    runtime: mergeDeep(current.runtime, overrides.runtime, 'runtime'),
    window: mergeDeep(current.window, overrides.window, 'window'),
  }
  slot().config = deepFreeze(merged)
  return slot().config
}

/** 库内部读取生效配置；未显式注入时就是库默认表，不抛错。 */
export function getKitConfig(): KitConfigDefaults {
  return slot().config
}

export { DEFAULT_KIT_CONFIG }
export type { KitConfigDefaults }
