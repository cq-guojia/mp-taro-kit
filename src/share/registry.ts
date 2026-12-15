/**
 * 按页分享注册表 + 点击求值入口。内部模块，不单独作为公开子路径。
 *
 * 页面/组件注册的是“点击时读”的闭包，因此派生类字段初始化晚于构造期也没关系，
 * 用户操作后改 state 再分享也能拿到最新内容。
 * 回收按登记时的 key + token 双重身份校验：同 key 重建 / 严格模式双构造时只删自己那份。
 */
import { createSingleton } from '../utils/singleton.js'
import { shareContextFromPayload } from './context.js'
import { currentSharePagePath } from './platform.js'
import { resolveShareContent } from './resolve.js'
import type { KitShareDefaults, KitShareResult, KitShareSource } from './types.js'

export type ShareScope = 'page' | 'component'

export interface ShareRegistration {
  readonly key: string
  readonly token: object
  readonly scope: ShareScope
}

interface PageShareEntry {
  token: object
  read: () => KitShareSource | undefined
}

interface ComponentShareEntry extends PageShareEntry {}

interface ShareSlot {
  pages: Map<string, PageShareEntry>
  components: Map<string, ComponentShareEntry[]>
  globalDefaults: KitShareDefaults | undefined
  memo: WeakMap<object, { key: string; result: KitShareResult | undefined }>
}

function slot(): ShareSlot {
  return createSingleton<ShareSlot>('share', () => ({
    pages: new Map<string, PageShareEntry>(),
    components: new Map<string, ComponentShareEntry[]>(),
    globalDefaults: undefined,
    memo: new WeakMap<object, { key: string; result: KitShareResult | undefined }>(),
  }))
}

function readSafely(read: (() => KitShareSource | undefined) | undefined): KitShareSource | undefined {
  if (read === undefined) return undefined
  try {
    return read()
  } catch (error) {
    console.error('[mp-taro-kit/share] 读取分享配置失败', error)
    return undefined
  }
}

export function registerPageShare(
  key: string,
  read: () => KitShareSource | undefined,
): ShareRegistration {
  const token: object = {}
  slot().pages.set(key, { token, read })
  return { key, token, scope: 'page' }
}

export function registerComponentShare(
  key: string,
  read: () => KitShareSource | undefined,
): ShareRegistration {
  const token: object = {}
  const state = slot()
  const list = state.components.get(key)
  if (list === undefined) state.components.set(key, [{ token, read }])
  else list.push({ token, read })
  return { key, token, scope: 'component' }
}

export function releaseShare(registration: ShareRegistration): void {
  const state = slot()
  if (registration.scope === 'page') {
    const entry = state.pages.get(registration.key)
    if (entry?.token === registration.token) state.pages.delete(registration.key)
    return
  }
  const list = state.components.get(registration.key)
  if (list === undefined) return
  const next = list.filter((entry) => entry.token !== registration.token)
  if (next.length === 0) state.components.delete(registration.key)
  else state.components.set(registration.key, next)
}

/** app 级总配置：只是默认值，不注册页面/组件，不会单独打开任何分享。 */
export function setGlobalShareDefaults(defaults: KitShareDefaults | undefined): void {
  slot().globalDefaults = defaults
}

/**
 * 点击分享时求值。同一分享事件对象可能同时触发类页面实例方法与 KitPage 里的
 * Taro hook 回调（Taro 会执行全部注册回调但只返回 res[0]），用对象身份缓存一次求值。
 */
export function dispatchShare(pageKey: string, payload: unknown): KitShareResult | undefined {
  const state = slot()
  const memoKey = typeof payload === 'object' && payload !== null ? payload : null
  if (memoKey !== null) {
    const cached = state.memo.get(memoKey)
    if (cached !== undefined && cached.key === pageKey) return cached.result
  }

  const pageEntry = state.pages.get(pageKey)
  const componentSources: KitShareSource[] = []
  for (const entry of state.components.get(pageKey) ?? []) {
    const source = readSafely(entry.read)
    if (source !== undefined) componentSources.push(source)
  }
  const result = resolveShareContent({
    context: shareContextFromPayload(payload),
    globalDefaults: state.globalDefaults,
    pageSource: readSafely(pageEntry?.read),
    componentSources,
    currentPagePath: currentSharePagePath(),
  })

  if (memoKey !== null) state.memo.set(memoKey, { key: pageKey, result })
  return result
}

export function resetShareForTests(): void {
  const state = slot()
  state.pages.clear()
  state.components.clear()
  state.globalDefaults = undefined
  state.memo = new WeakMap()
}
