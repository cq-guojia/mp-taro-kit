import { createSingleton } from '../utils/singleton.js'
import type { AfterHook, BeforeHook } from './types.js'

export interface RouterState {
  before: BeforeHook[]
  after: AfterHook[]
  extended: string[]
  actions: Record<string, unknown>
}

/** 路由守卫与业务扩展方法的跨副本单例；复位只经 `mp-taro-kit/testing`。 */
export function routerState(): RouterState {
  return createSingleton<RouterState>('core/router-hooks', () => ({
    before: [],
    after: [],
    extended: [],
    actions: Object.create(null) as Record<string, unknown>,
  }))
}
