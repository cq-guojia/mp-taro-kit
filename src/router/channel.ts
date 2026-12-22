import { createSingleton } from '../utils/singleton.js'
import type { RouteParams } from './types.js'
import { normalizePath } from './url.js'

interface RouteChannel {
  values: WeakMap<object, RouteParams>
  pendingByPath: Map<string, RouteParams>
}

function channel(): RouteChannel {
  return createSingleton<RouteChannel>('core/route-channel', () => ({
    values: new WeakMap(),
    pendingByPath: new Map(),
  }))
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

/**
 * 按规范化路径暂存 switchTab 的参数，目标页对象此时可能还不存在。
 * 不传或空参数（含全部 undefined）时清掉该路径旧待取项，避免上次未消费残留。
 */
export function setPendingParams(path: string, params: RouteParams | undefined): void {
  const key = normalizePath(path)
  if (key === '') return
  const map = channel().pendingByPath
  if (params === undefined) {
    map.delete(key)
    return
  }
  const entries = Object.entries(params).filter(([, value]) => value !== undefined)
  if (entries.length === 0) {
    map.delete(key)
    return
  }
  map.set(key, Object.fromEntries(entries) as RouteParams)
}

/** 目标页加载或显示时一次性取走该路径的待取参数，取走即删。 */
export function takePendingParams(path: string): RouteParams | null {
  const key = normalizePath(path)
  if (key === '') return null
  const map = channel().pendingByPath
  const params = map.get(key)
  if (params === undefined) return null
  map.delete(key)
  return params
}

export function clearPendingParams(path: string): void {
  const key = normalizePath(path)
  if (key !== '') channel().pendingByPath.delete(key)
}
