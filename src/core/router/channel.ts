import { createSingleton } from '../../runtime/singleton.js'
import type { RouteParams } from './types.js'

interface RouteChannel {
  values: WeakMap<object, RouteParams>
}

function channel(): RouteChannel {
  return createSingleton<RouteChannel>('core/route-channel', () => ({ values: new WeakMap() }))
}

/** 按页面对象存参，新建的同路径实例不会读到旧参数。 */
export function setParams(target: object, params: RouteParams | undefined): void {
  channel().values.set(target, params ?? {})
}

export function takeParams(target: object): RouteParams | null {
  const values = channel().values
  if (!values.has(target)) return null
  const params = values.get(target) ?? {}
  values.delete(target)
  return params
}

export function clearParams(target: object): void {
  channel().values.delete(target)
}
