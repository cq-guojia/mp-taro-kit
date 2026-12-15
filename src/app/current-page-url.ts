import Taro from '@tarojs/taro'

type TaroWithUrl = typeof Taro & {
  getCurrentPages?: () => unknown[]
  getCurrentInstance?: () => {
    router?: { path?: unknown; params?: Record<string, unknown> } | null
  } | undefined
}

function withLeadingSlash(path: string): string {
  if (path === '') return path
  return path.startsWith('/') ? path : `/${path}`
}

/**
 * 当前页完整 URL（含当前参数），作为分享 path 的平台默认值。
 * 只剔除 Taro 注入的 $taro* 系统参数，不替业务删业务参数（如 _inviter）。
 */
export function currentPageUrlFromTaro(): string {
  const taro = Taro as TaroWithUrl
  let path = ''
  let params: Record<string, unknown> = {}
  try {
    const instance = typeof taro.getCurrentInstance === 'function' ? taro.getCurrentInstance() : undefined
    const router = instance?.router
    if (router !== undefined && router !== null && typeof router.path === 'string') {
      path = router.path
      if (router.params !== undefined && typeof router.params === 'object' && router.params !== null) {
        params = router.params
      }
    }
  } catch {
    // 执行上下文不可用时走页面栈兜底
  }
  if (path === '') {
    const stack = typeof taro.getCurrentPages === 'function' ? taro.getCurrentPages() : []
    const current = stack[stack.length - 1] as
      | { route?: unknown; options?: Record<string, unknown>; $taroParams?: Record<string, unknown> }
      | undefined
    if (current !== undefined) {
      if (typeof current.route === 'string') path = current.route
      const raw = current.options ?? current.$taroParams
      if (raw !== undefined && typeof raw === 'object' && raw !== null) params = raw
    }
  }
  if (path === '') return ''
  const base = withLeadingSlash(path)
  const query: string[] = []
  for (const [key, value] of Object.entries(params)) {
    if (key.startsWith('$taro')) continue
    if (value === undefined || value === null) continue
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue
    query.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  }
  if (query.length === 0) return base
  return `${base}${base.includes('?') ? '&' : '?'}${query.join('&')}`
}
