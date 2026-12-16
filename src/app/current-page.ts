import Taro from '@tarojs/taro'
import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'

type TaroWithStack = typeof Taro & {
  getCurrentPages?: () => unknown[]
}

/**
 * 页面身份表必须跨副本：主包与分包各打一份库时，若各自持有 WeakMap，
 * 同一个页面实例会在两侧各算出一个 id，命令侧与宿主侧对不上，直接误报「未挂载」。
 */
const pageKeys = createSingleton('page-keys', () => new WeakMap<object, string>())

function keyOf(page: unknown): string | null {
  if (typeof page !== 'object' || page === null) return null
  const existing = pageKeys.get(page)
  if (existing !== undefined) return existing
  // 序列也挂 globalThis：两个副本各自从 1 计数会让不相干的页面撞同一个 id。
  const key = `mptk-page-${String(nextGlobalSeq('page-key'))}`
  pageKeys.set(page, key)
  return key
}

/** 当前页只认页面栈顶：执行上下文实例会随全局重渲染漂移，不能当业务身份。 */
export function currentPageKeyFromTaro(): string {
  const taro = Taro as TaroWithStack
  const stack = typeof taro.getCurrentPages === 'function' ? taro.getCurrentPages() : []
  const current = stack.length === 0 ? undefined : stack[stack.length - 1]
  return keyOf(current) ?? ''
}

/**
 * 当前页路由（如 pages/pay/index）：与页面身份同源读栈顶，供页面 hook 在首次渲染时快照。
 * 拿不到时返回空串，调用方按降级处理。
 */
export function currentPageRouteFromTaro(): string {
  const taro = Taro as TaroWithStack
  const stack = typeof taro.getCurrentPages === 'function' ? taro.getCurrentPages() : []
  const current = stack.length === 0 ? undefined : (stack[stack.length - 1] as
    | { route?: string; __route__?: string; $taroPath?: string }
    | undefined)
  // 微信 / 支付宝走 route；H5 等运行时可能只给 __route__ 或 $taroPath。
  return current?.route ?? current?.__route__ ?? current?.$taroPath ?? ''
}

/** KitPage 用自己的 page 实例取同一个 id，和命令侧的身份体系一致。 */
export function pageKeyOf(page: unknown): string | null {
  return keyOf(page)
}
