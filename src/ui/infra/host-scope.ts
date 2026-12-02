/**
 * 页面身份 → 宿主挂载口径。三个命令宿主（Toast / Dialog / Loading）必须用同一套判定：
 * 各写一份的后果是其中一个把「拿不到身份」当成兜底宿主，命令侧因此以为内容有人渲染。
 */
export type HostPageIdentity = string | null | undefined

/**
 * 返回要登记的 scope；返回 null 表示这个宿主不该登记。
 *
 * - string：正常页面，只登记自己这一页；
 * - undefined：没有 KitPage Provider 的手动宿主，登记空 scope 作全局兜底；
 * - null：在 KitPage 内但页面身份还没就绪，不登记、不认领——
 *   登记成兜底会让命令「校验通过、屏幕上什么都没有」，调用方永远等不到自己以为已经发生的事。
 */
export function hostMountScope(pageKey: HostPageIdentity): string | null {
  if (pageKey === null) return null
  return pageKey ?? ''
}
