import { createSingleton } from './singleton.js'

type HostKind = string

/** 宿主计数：key 为 `${kind}:${pageKey}`（无页身份的宿主记 `${kind}:`）。 */
function hostScopes(): Map<string, number> {
  return createSingleton<Map<string, number>>('host-mounts', () => new Map<string, number>())
}

function hostScopeKey(kind: HostKind, scope: string): string {
  return `${kind}:${scope}`
}

function hostCount(kind: HostKind): number {
  let total = 0
  const head = `${kind}:`
  for (const [key, count] of hostScopes()) {
    if (key.startsWith(head)) total += count
  }
  return total
}

/** 命令该把载荷挂到哪个 scope 上。 */
export function commandScopeOf(kind: HostKind, scope: string): string {
  if (!scope) return ''
  const scopes = hostScopes()
  if ((scopes.get(hostScopeKey(kind, scope)) ?? 0) > 0) return scope
  if ((scopes.get(hostScopeKey(kind, '')) ?? 0) > 0) return ''
  return scope
}

/** 给了 pageKey 就按页校验：别页挂着宿主不代表本页有。 */
export function ensureMounted(kind: HostKind, hint: string, scope?: string): void {
  const scopes = hostScopes()
  if (scope) {
    const own = (scopes.get(hostScopeKey(kind, scope)) ?? 0) > 0
    const fallback = (scopes.get(hostScopeKey(kind, '')) ?? 0) > 0
    if (own || fallback) return
  } else if ((scopes.get(hostScopeKey(kind, '')) ?? 0) > 0) {
    return
  }
  throw new Error(
    `[mp-taro-kit] 未挂载 <${hint} />；请在 app 入口 app.createKitApp(App, { commandHosts: [...] }) 挂一次，或 import { ${hint} } from 'mp-taro-kit/${kind}' 手动挂载`,
  )
}

export function markHostMounted(kind: HostKind, scope?: string): void {
  const scopes = hostScopes()
  const key = hostScopeKey(kind, scope ?? '')
  scopes.set(key, (scopes.get(key) ?? 0) + 1)
}

export function markHostUnmounted(kind: HostKind, scope?: string): void {
  const scopes = hostScopes()
  const key = hostScopeKey(kind, scope ?? '')
  const count = scopes.get(key) ?? 0
  if (count <= 1) scopes.delete(key)
  else scopes.set(key, count - 1)
}

export function isHostMounted(kind: HostKind, scope?: string): boolean {
  const scopes = hostScopes()
  if (scope !== undefined) {
    const own = (scopes.get(hostScopeKey(kind, scope)) ?? 0) > 0
    // 空 scope 只认全局兜底宿主；页面级 Host 不能替空 scope 认领，否则条目无人认领。
    if (own || scope === '') return own
    return (scopes.get(hostScopeKey(kind, '')) ?? 0) > 0
  }
  return hostCount(kind) > 0
}

/**
 * 页面身份 → 宿主挂载口径。返回 null 表示这个宿主不该登记。
 *
 * - string：正常页面，只登记自己这一页；
 * - undefined：没有 KitPage Provider 的手动宿主，登记空 scope 作全局兜底；
 * - null：在 KitPage 内但页面身份还没就绪，不登记、不认领。
 */
export type HostPageIdentity = string | null | undefined

export function hostMountScope(pageKey: HostPageIdentity): string | null {
  if (pageKey === null) return null
  return pageKey ?? ''
}

/**
 * 仅供单测清空全局状态；产品代码不要调用。
 * @internal d.ts 里不出现，避免被当成业务 API。
 */
export function resetHostMountsForTests(): void {
  hostScopes().clear()
}

