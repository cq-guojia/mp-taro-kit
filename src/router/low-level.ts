import type { Result } from 'js-utils-depot/result'
import { getFaces } from '../platform/configure.js'
import { clearPendingParams, setPendingParams } from './channel.js'
import { beginDirectNavigation, finishNavigation } from './navigation.js'
import { messageOf, routeError, routeFailure, routeSuccess } from './outcome.js'
import { normalizePath, pagePath } from './stack.js'
import type { RouteAction, RouteOptions, RouteOutcome } from './types.js'
import { buildUrl } from './url.js'

type RouteKind = 'navigateTo' | 'redirectTo' | 'switchTab' | 'reLaunch'

const ROUTE_ACTION: Record<RouteKind, RouteAction> = {
  navigateTo: 'push',
  redirectTo: 'replace',
  switchTab: 'switchTab',
  reLaunch: 'reLaunch',
}

async function go(kind: RouteKind, options: RouteOptions): Promise<Result<RouteOutcome>> {
  const faces = getFaces()
  const to = normalizePath(options.url)
  const ticket = beginDirectNavigation()
  if (ticket === null) {
    return routeFailure(routeError('busy', '已有跳转在途，本次调用被丢弃'))
  }
  const isSwitchTab = kind === 'switchTab'
  if (isSwitchTab) setPendingParams(options.url, options.params)
  try {
    const stack = faces.getPageStack() ?? []
    const current = stack[stack.length - 1]
    const from = current === undefined ? '' : pagePath(current)
    // switchTab 的平台 URL 不能带 query，参数经参数信道送达目标页。
    await faces[kind]({ url: isSwitchTab ? options.url : buildUrl(options.url, options.params) })
    return routeSuccess(ROUTE_ACTION[kind], to, from, {})
  } catch (error) {
    if (isSwitchTab) clearPendingParams(options.url)
    return routeFailure(routeError('platform', messageOf(error), error))
  } finally {
    finishNavigation(ticket)
  }
}

export function navigateTo(options: RouteOptions): Promise<Result<RouteOutcome>> {
  return go('navigateTo', options)
}

export function redirectTo(options: RouteOptions): Promise<Result<RouteOutcome>> {
  return go('redirectTo', options)
}

export function switchTab(options: RouteOptions): Promise<Result<RouteOutcome>> {
  return go('switchTab', options)
}

export function reLaunch(options: RouteOptions): Promise<Result<RouteOutcome>> {
  return go('reLaunch', options)
}

export async function navigateBack(delta = 1): Promise<Result<RouteOutcome>> {
  const faces = getFaces()
  const ticket = beginDirectNavigation()
  if (ticket === null) {
    return routeFailure(routeError('busy', '已有跳转在途，本次调用被丢弃'))
  }
  try {
    const stack = faces.getPageStack() ?? []
    const current = stack[stack.length - 1]
    const from = current === undefined ? '' : pagePath(current)
    const target = stack[stack.length - 1 - delta]
    const to = target === undefined ? '' : pagePath(target)
    await faces.navigateBack(delta)
    return routeSuccess('back', to, from, {})
  } catch (error) {
    return routeFailure(routeError('platform', messageOf(error), error))
  } finally {
    finishNavigation(ticket)
  }
}
