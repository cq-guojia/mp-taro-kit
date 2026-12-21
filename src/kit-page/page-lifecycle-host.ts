/**
 * 页面生命周期宿主身份捕获：把 Taro 页面实例 / 页面 key 转成共享槽使用的稳定身份。
 * 内部模块，不单独作为公开子路径。
 */
import Taro from '@tarojs/taro'
import { pageKeyOf } from '../app/current-page.js'
import { currentPageKey } from '../utils/page-route.js'
import { nextGlobalSeq } from '../utils/singleton.js'

type TaroWithStack = typeof Taro & {
  getCurrentPages?: () => unknown[]
}

export interface PageLifecycleHost {
  instance: object | null
  key: string
  /**
   * 隐藏页保留渲染时可能拿不到本页实例（实例为 null，或当前实例指向活跃页且外层没有
   * PageKeyContext）：先用唯一临时 key 隔离作用域与核心，等该页回到前台触发 show 时再认领真实身份。
   */
  deferredIdentity: boolean
}

/** 读取当前页的真实身份：优先当前页实例（show 时 Taro 已把 Current.page 设为该页），否则退回栈顶 key。 */
export function resolveCurrentPageIdentity(): { instance: object | null; key: string } {
  const raw = Taro.getCurrentInstance()?.page
  const instance = typeof raw === 'object' && raw !== null ? raw : null
  if (instance !== null) return { instance, key: pageKeyOf(instance) ?? '' }
  return { instance: null, key: currentPageKey() }
}

export function capturePageLifecycleHost(): PageLifecycleHost {
  const { instance, key } = resolveCurrentPageIdentity()
  if (instance !== null) {
    return { instance, key, deferredIdentity: false }
  }
  // 拿不到当前页实例（H5 / 非页面子树）且多页栈：不能退回栈顶 key，
  // 否则晚挂载会把隐藏页作用域写到活跃页 key 下，覆盖活跃页已发布的作用域。
  // 临时 key 每次独立生成：渲染中的隐藏页无法从公开 API 识别，不能按栈快照猜同一张页；
  // 同页多个临时驱动在页面回到前台 show 时按真实身份合并（见 page-lifecycle-slot）。
  const taro = Taro as TaroWithStack
  const stack = typeof taro.getCurrentPages === 'function' ? taro.getCurrentPages() : []
  if (stack.length > 1) {
    return {
      instance: null,
      key: `__mptk_hidden_page_${String(nextGlobalSeq('page-lifecycle-hidden-host'))}`,
      deferredIdentity: true,
    }
  }
  return { instance: null, key, deferredIdentity: false }
}

/**
 * 在捕获结果基础上优先复用外层 KitPage 的 PageKeyContext：
 * 隐藏页保留渲染时 Taro 的当前实例会指向栈顶活跃页，但外层 KitPage 的 Context 仍是本页 key；
 * 只要 Context 与当前实例 key 不一致（或实例缺失），就按 Context key 共享已有核心，
 * 不会误加入活跃页核心、各自建核心或覆盖活跃页作用域。
 */
export function resolvePageLifecycleHost(contextKey: string | null | undefined): PageLifecycleHost {
  const captured = capturePageLifecycleHost()
  if (typeof contextKey === 'string' && contextKey !== '') {
    if (captured.instance === null) {
      return { instance: null, key: contextKey, deferredIdentity: captured.deferredIdentity }
    }
    if (captured.key !== contextKey) {
      return { instance: null, key: contextKey, deferredIdentity: true }
    }
  }
  return captured
}

/** 页面实例上的 onReady 是否已触发：Taro 运行时在 ONREADY 后写入 `onReady.called`。 */
export function hasPageReadyPassed(host: PageLifecycleHost): boolean {
  if (host.deferredIdentity) return true
  const instance = host.instance as { onReady?: { called?: boolean } } | null
  return instance?.onReady?.called === true
}
