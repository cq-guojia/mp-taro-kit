import { getFaces } from '../platform/configure.js'
import { beginDirectNavigation, finishNavigation } from './navigation.js'
import type { RouteOptions } from './types.js'
import { buildUrl } from './url.js'

type RouteKind = 'navigateTo' | 'redirectTo' | 'switchTab' | 'reLaunch'

async function go(kind: RouteKind, options: RouteOptions): Promise<boolean> {
  const faces = getFaces()
  const ticket = beginDirectNavigation()
  if (ticket === null) return false
  try {
    await faces[kind]({ url: buildUrl(options.url, options.params) })
    return true
  } catch {
    return false
  } finally {
    finishNavigation(ticket)
  }
}

export function navigateTo(options: RouteOptions): Promise<boolean> {
  return go('navigateTo', options)
}

export function redirectTo(options: RouteOptions): Promise<boolean> {
  return go('redirectTo', options)
}

export function switchTab(options: RouteOptions): Promise<boolean> {
  return go('switchTab', options)
}

export function reLaunch(options: RouteOptions): Promise<boolean> {
  return go('reLaunch', options)
}

export async function navigateBack(delta = 1): Promise<boolean> {
  const faces = getFaces()
  const ticket = beginDirectNavigation()
  if (ticket === null) return false
  try {
    await faces.navigateBack(delta)
    return true
  } catch {
    return false
  } finally {
    finishNavigation(ticket)
  }
}
