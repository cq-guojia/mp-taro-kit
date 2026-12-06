// 配置契约与运行时槽：唯一真源是项目根 kit.config.mjs，默认值由生成器写成
// ./kit-config.generated.js（字面量产物，不是第二份真源）。
import { createSingleton } from './singleton.js'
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

/** 字典按键覆盖；显式 undefined 是「没给」，不能抹掉默认键。 */
function mergeDefined<T extends object>(base: T, override: object | undefined): T {
  if (override === undefined) return base
  const merged: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) merged[key] = value
  }
  return merged as T
}

/** 宿主可写的差异形状：只写要改的键，其余吃库默认。 */
export function defineKitConfig(config: KitConfig): KitConfig {
  return config
}

function slot(): KitSlot {
  return createSingleton<KitSlot>('kit-config', () => ({ config: DEFAULT_KIT_CONFIG }))
}

/** 消费方在 app 入口调一次；宿主差异由插件生成 `HOST_KIT_CONFIG`，导入后直接传入即可。 */
export function setKitConfig(overrides: KitConfig = {}): KitConfigDefaults {
  const current = slot().config
  const merged = {
    ...current,
    runtime: {
      ...current.runtime,
      ...(overrides.runtime ?? {}),
      buttonColor: {
        ...current.runtime.buttonColor,
        ...(overrides.runtime?.buttonColor ?? {}),
        light: { ...current.runtime.buttonColor.light, ...(overrides.runtime?.buttonColor?.light ?? {}) },
        dark: { ...current.runtime.buttonColor.dark, ...(overrides.runtime?.buttonColor?.dark ?? {}) },
      },
      core: {
        ...mergeDefined(current.runtime.core, overrides.runtime?.core),
        headers: mergeDefined(current.runtime.core.headers, overrides.runtime?.core?.headers),
      },
      http: {
        ...mergeDefined(current.runtime.http, overrides.runtime?.http),
      },
      dialog: {
        ...current.runtime.dialog,
        ...(overrides.runtime?.dialog ?? {}),
        confirm: { ...current.runtime.dialog.confirm, ...(overrides.runtime?.dialog?.confirm ?? {}) },
        cancel: { ...current.runtime.dialog.cancel, ...(overrides.runtime?.dialog?.cancel ?? {}) },
      },
    },
    window: {
      light: mergeDefined(current.window.light, overrides.window?.light),
      dark: mergeDefined(current.window.dark, overrides.window?.dark),
    },
  }
  slot().config = merged
  return merged
}

/** 库内部读取生效配置；未显式注入时就是库默认表，不抛错。 */
export function getKitConfig(): KitConfigDefaults {
  return slot().config
}

export { DEFAULT_KIT_CONFIG }
export type { KitConfigDefaults }
