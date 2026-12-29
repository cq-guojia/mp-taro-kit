/**
 * Taro app 配置读取注入点：导航栏默认首页 / tabBar 清单在渲染时懒读，
 * 注入实现由 app 层提供；本工具槽零平台依赖。
 */
import { createSingleton } from './singleton.js'

/** 只声明底座用到的 app 配置字段，不引入平台类型包。 */
export interface TaroAppConfig {
  pages?: readonly string[]
  entryPagePath?: string
  renderer?: 'skyline' | 'webview'
  tabBar?: { list?: readonly { pagePath?: string }[] }
}

type AppConfigProvider = () => TaroAppConfig | null

interface AppConfigSlot {
  get: AppConfigProvider
}

function slot(): AppConfigSlot {
  return createSingleton<AppConfigSlot>('app-config', () => ({ get: () => null }))
}

/** 由 app 层注入 Taro app 配置读取器。 */
export function setAppConfigProvider(provider: AppConfigProvider): void {
  slot().get = provider
}

/** 取不到配置返回 null，调用方按无注册首页降级，不抛错。 */
export function readAppConfig(): TaroAppConfig | null {
  try {
    return slot().get()
  } catch {
    return null
  }
}
