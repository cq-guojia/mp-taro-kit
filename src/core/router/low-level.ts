import { getFaces } from '../configure.js'
import type { RouteOptions } from './types.js'
import { acquireRouteLock, releaseRouteLock } from './lock.js'
import { buildUrl } from './url.js'

type RouteKind = 'navigateTo' | 'redirectTo' | 'switchTab' | 'reLaunch'

async function go(kind: RouteKind, options: RouteOptions): Promise<boolean> {
  const faces = getFaces()
  const ownsLock = options.force !== true
  if (ownsLock && !acquireRouteLock()) return false
  try {
    await faces[kind]({ url: buildUrl(options.url, options.params) })
    return true
  } catch {
    return false
  } finally {
    if (ownsLock) releaseRouteLock()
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
  if (!acquireRouteLock()) return false
  try {
    await faces.navigateBack(delta)
    return true
  } catch {
    return false
  } finally {
    releaseRouteLock()
  }
}
