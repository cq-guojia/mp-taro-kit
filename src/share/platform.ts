/**
 * 分享的平台读取注入点：库本身零 Taro，当前页 URL 由 createKitApp 注入 Taro 实现。
 * 未注入时返回空串，解析器仍可返回标题 / 图片等配置字段。
 */
import { createSingleton } from '../utils/singleton.js'

type PathProvider = () => string

interface SharePlatformSlot {
  currentPagePath: PathProvider
}

function slot(): SharePlatformSlot {
  return createSingleton<SharePlatformSlot>('share-platform', () => ({
    currentPagePath: () => '',
  }))
}

export function setShareCurrentPagePathProvider(provider: PathProvider): void {
  slot().currentPagePath = provider
}

export function currentSharePagePath(): string {
  return slot().currentPagePath()
}
