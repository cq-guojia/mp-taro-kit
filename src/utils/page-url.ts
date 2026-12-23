/**
 * 当前页 URL 读取注入点：库内部共享的平台槽，零平台依赖。
 * app 层每次装配注入 Taro 实现；分享默认值等模块在调用时惰性读取。
 */
import { createSingleton } from './singleton.js'

type PageUrlProvider = () => string

interface PageUrlSlot {
  get: PageUrlProvider
}

function slot(): PageUrlSlot {
  return createSingleton<PageUrlSlot>('page-url', () => ({ get: () => '' }))
}

/** 由 app 层注入 Taro 当前页 URL 读取器；命令与分享求值时惰性读取。 */
export function setPageUrlProvider(provider: PageUrlProvider): void {
  slot().get = provider
}

export function currentPageUrl(): string {
  try {
    return slot().get()
  } catch {
    return ''
  }
}
