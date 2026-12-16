import { createSingleton } from '../utils/singleton.js'
import type { PlatformFaces } from './faces.js'

interface CoreSlot {
  state: { faces: PlatformFaces } | null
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
 * 低层宿主启动时调用一次，注入平台能力实现。
 * 只接收 faces：请求超时 / 默认请求头 / 路由告警 / 存储前缀等默认值
 * 统一来自 kit.config.mjs，不在这里重复配置。缺字段是开发者契约违例 ⇒ 当场抛错。
 */
export function configure(faces: PlatformFaces): void {
  if (faces === null || typeof faces !== 'object') {
    throw new Error('[mp-taro-kit/platform] configure() 需要一个 faces 对象；请在 app 入口注入平台能力')
  }
  for (const key of REQUIRED_FACES) {
    if (typeof faces[key] !== 'function') {
      throw new Error(`[mp-taro-kit/platform] configure() 的 faces 缺少 ${key}()；请注入该方法`)
    }
  }
  slot().state = { faces }
}

/** 未配置时每次调用都抛，消息直接给修复动作。 */
export function getFaces(): PlatformFaces {
  const state = slot().state
  if (state === null) throw new Error(NOT_CONFIGURED)
  return state.faces
}

/**
 * 仅供单测清空注入状态；产品代码不要调用。
 * @deprecated 使用 `mp-taro-kit/testing` 的 `resetKitForTests()` 统一复位。
 */
export function resetForTests(): void {
  slot().state = null
}
