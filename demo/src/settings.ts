import { useSyncExternalStore } from 'react'
import { getKitConfig } from 'mp-taro-kit/config'
import { setThemeMode, type ThemeMode } from 'mp-taro-kit/theme'
import { createStorage } from 'mp-taro-kit/storage'
import { STORAGE_KEY, resolveSettings, type DemoSettings, type MenuScope } from './settings-core'

let snapshot: DemoSettings | undefined
const listeners = new Set<() => void>()

/**
 * 前缀显式从配置读：storage 层不再自己看 kit.config，
 * 这里必须和 createKitApp 注入给库内实例的前缀保持一致，否则同一个 key 读不到。
 */
function storage() {
  return createStorage({ namespace: 'demo-settings', prefix: getKitConfig().runtime.core.storagePrefix })
}

function current(): DemoSettings {
  if (snapshot === undefined) {
    const read = storage().getSync<DemoSettings>(STORAGE_KEY, isDemoSettings)
    snapshot = read.status === 'success' ? read.value : resolveSettings(undefined)
  }
  return snapshot
}

function isDemoSettings(value: unknown): value is DemoSettings {
  if (value === null || typeof value !== 'object') return false
  const candidate = value as Partial<DemoSettings>
  return ['light', 'dark', 'auto'].includes(candidate.themeMode ?? '')
    && ['developed', 'all'].includes(candidate.menuScope ?? '')
}

function write(patch: Partial<DemoSettings>): void {
  const next = { ...current(), ...patch }
  snapshot = next
  storage().setSync(STORAGE_KEY, next)
  for (const listener of listeners) listener()
}

/** 入口在 createKitApp 之前读，避免主题每次冷启动回到 auto。 */
export function initialThemeMode(): ThemeMode {
  return current().themeMode
}

/** 两个主题开关共用一个写入口，避免只改内存不改缓存。 */
export function setDemoThemeMode(mode: ThemeMode): void {
  setThemeMode(mode)
  write({ themeMode: mode })
}

export function useMenuScope(): MenuScope {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => current().menuScope,
    () => current().menuScope,
  )
}

export function setMenuScope(scope: MenuScope): void {
  write({ menuScope: scope })
}
