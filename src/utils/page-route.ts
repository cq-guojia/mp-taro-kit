import { createSingleton } from './singleton.js'

type PageKeyProvider = () => string

interface PageKeySlot {
  get: PageKeyProvider
}

function store(): PageKeySlot {
  return createSingleton<PageKeySlot>('page-key', () => ({ get: () => '' }))
}

/** 由 app 层注入 Taro 页面栈读取器；命令在调用时惰性取当前页，不能被页面渲染覆盖。 */
export function setPageKeyProvider(provider: PageKeyProvider): void {
  store().get = provider
}

export function currentPageKey(): string {
  try {
    return store().get()
  } catch {
    return ''
  }
}

type PageRouteProvider = () => string

interface PageRouteSlot {
  get: PageRouteProvider
}

function routeStore(): PageRouteSlot {
  return createSingleton<PageRouteSlot>('page-route', () => ({ get: () => '' }))
}

/** 由 app 层注入 Taro 页面栈读取器；页面/组件在构造期快照本页路由，不随后续导航变化。 */
export function setPageRouteProvider(provider: PageRouteProvider): void {
  routeStore().get = provider
}

export function currentPageRoute(): string {
  try {
    return routeStore().get()
  } catch {
    return ''
  }
}
