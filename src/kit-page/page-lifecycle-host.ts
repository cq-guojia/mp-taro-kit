/**
 * 页面生命周期宿主身份捕获：把 Taro 页面实例 / 页面 key 转成共享槽使用的稳定身份。
 * 内部模块，不单独作为公开子路径。
 */
import Taro from '@tarojs/taro'
import { pageKeyOf } from '../app/current-page.js'
import { currentPageKey } from '../utils/page-route.js'
import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'

type TaroWithStack = typeof Taro & {
  getCurrentPages?: () => unknown[]
}

/**
 * 隐藏页临时 key 复用缓存：按「当前栈长度 + 所有页面 route 组合」做 cacheKey，
 * 同一隐藏页上多个顶层驱动（无外层 PageKeyContext）在同一渲染帧拿到同一个临时 key，
 * 不会各自建 entry/core、show/hide 重复执行。栈变化（导航）后新 cacheKey 自然分配新 key。
 */
const hiddenHostKeyCache = createSingleton('hidden-host-key-cache', () => new Map<string, string>())

function buildHiddenPageTempKey(): string {
  const taro = Taro as TaroWithStack
  const stack = typeof taro.getCurrentPages === 'function' ? taro.getCurrentPages() : []
  if (stack.length <= 1) {
    // 单页栈没有"隐藏页保留渲染"的场景，直接自增即可。
    return `__mptk_hidden_page_${String(nextGlobalSeq('page-lifecycle-hidden-host'))}`
  }
  const routes = stack
    .map((p) => {
      const any = p as { route?: string; __route__?: string; $taroPath?: string }
      return any.route ?? any.__route__ ?? any.$taroPath ?? ''
    })
    .join('|')
  const cacheKey = `${stack.length}:${routes}`
  let cached = hiddenHostKeyCache.get(cacheKey)
  if (cached === undefined) {
    cached = `__mptk_hidden_page_${String(nextGlobalSeq('page-lifecycle-hidden-host'))}`
    hiddenHostKeyCache.set(cacheKey, cached)
  }
  return cached
}

export interface PageLifecycleHost {
  readonly instance: object | null
  readonly key: string
  /**
   * 隐藏页保留渲染时可能拿不到本页实例（实例为 null，或当前实例指向活跃页且外层没有
   * PageKeyContext）：先用唯一临时 key 隔离作用域与核心，等该页回到前台触发 show 时再认领真实身份。
   */
  readonly deferredIdentity: boolean
}

export function capturePageLifecycleHost(): PageLifecycleHost {
  const raw = Taro.getCurrentInstance()?.page
  const instance = typeof raw === 'object' && raw !== null ? raw : null
  if (instance !== null) {
    return { instance, key: pageKeyOf(instance) ?? '', deferredIdentity: false }
  }
  // 拿不到当前页实例（H5 / 非页面子树）且多页栈：不能退回栈顶 key，
  // 否则晚挂载会把隐藏页作用域写到活跃页 key 下，覆盖活跃页已发布的作用域。
  const taro = Taro as TaroWithStack
  const stack = typeof taro.getCurrentPages === 'function' ? taro.getCurrentPages() : []
  if (stack.length > 1) {
    return {
      instance: null,
      key: buildHiddenPageTempKey(),
      deferredIdentity: true,
    }
  }
  return { instance: null, key: currentPageKey(), deferredIdentity: false }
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
