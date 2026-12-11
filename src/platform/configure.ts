import { createSingleton } from '../utils/singleton.js'
import { getKitConfig } from '../config/kit-config.js'
import type { PlatformFaces } from './faces.js'

export interface CoreConfig {
  timeout: number
  debug: boolean
  headers: Record<string, string>
}

interface CoreSlot {
  state: { faces: PlatformFaces; config: CoreConfig; timeoutOverride: boolean; headersOverride: boolean } | null
}

const REQUIRED_FACES: readonly (keyof PlatformFaces)[] = [
  'request',
  'navigateTo',
  'redirectTo',
  'switchTab',
  'navigateBack',
  'getPageStack',
  'reLaunch',
]

const NOT_CONFIGURED =
  '[mp-taro-kit/platform] 未调用 configure() 注入平台能力；请在 app 入口配置一次（mp-taro-kit/platform 的 configure）'

/** 配置槽用 runtime 的跨副本单例，保证「注入一次」对主包 / 分包各副本都生效。 */
function slot(): CoreSlot {
  return createSingleton<CoreSlot>('core', () => ({ state: null }))
}

/**
 * 宿主启动时调用一次，注入平台能力与库配置。
 * 默认值不再散落在 core 里，统一取 kit.config.mjs 的 runtime.core；
 * 单次传值仍可覆盖。缺字段是开发者契约违例 ⇒ 当场抛错，不静默降级。
 */
export function configure(faces: PlatformFaces, options: Partial<CoreConfig> = {}): void {
  if (faces === null || typeof faces !== 'object') {
    throw new Error('[mp-taro-kit/platform] configure() 需要一个 faces 对象；请在 app 入口注入平台能力')
  }
  for (const key of REQUIRED_FACES) {
    if (typeof faces[key] !== 'function') {
      throw new Error(`[mp-taro-kit/platform] configure() 的 faces 缺少 ${key}()；请注入该方法`)
    }
  }
  const defaults = getKitConfig().runtime.core
  slot().state = {
    faces,
    config: {
      timeout: options.timeout ?? defaults.timeout,
      debug: options.debug ?? defaults.debug,
      headers: options.headers ?? defaults.headers,
    },
    timeoutOverride: options.timeout !== undefined,
    headersOverride: options.headers !== undefined,
  }
}

/** @internal configure() 显式传入的 timeout 覆盖；没传就返回 undefined，回退 kit 配置真源。 */
export function getConfigureTimeoutOverride(): number | undefined {
  const state = slot().state
  return state?.timeoutOverride === true ? state.config.timeout : undefined
}

/** @internal configure() 显式传入的 headers 覆盖；没传就返回 undefined。 */
export function getConfigureHeadersOverride(): Record<string, string> | undefined {
  const state = slot().state
  return state?.headersOverride === true ? state.config.headers : undefined
}

/** 未配置时每次调用都抛，消息直接给修复动作。 */
export function getFaces(): PlatformFaces {
  const state = slot().state
  if (state === null) throw new Error(NOT_CONFIGURED)
  return state.faces
}

export function getConfig(): CoreConfig {
  const state = slot().state
  if (state === null) throw new Error(NOT_CONFIGURED)
  return state.config
}

/**
 * 仅供单测清空注入状态；产品代码不要调用。
 * @deprecated 使用 `mp-taro-kit/testing` 的 `resetKitForTests()` 统一复位。
 */
export function resetForTests(): void {
  slot().state = null
}
