/**
 * 分享的平台读取注入点：库本身零 Taro，当前页 URL 由 app 层注入共享槽。
 * 未显式注入分享专用 provider 时回落到 app 层注入的当前页 URL；都拿不到返回空串，
 * 解析器仍可返回标题 / 图片等配置字段。
 */
import { createSingleton } from '../utils/singleton.js'
import { currentPageUrl } from '../utils/page-url.js'

type PathProvider = () => string

interface SharePlatformSlot {
  currentPagePath: PathProvider
}

function slot(): SharePlatformSlot {
  return createSingleton<SharePlatformSlot>('share-platform', () => ({
    currentPagePath: currentPageUrl,
  }))
}

export function setShareCurrentPagePathProvider(provider: PathProvider): void {
  slot().currentPagePath = provider
}

export function currentSharePagePath(): string {
  return slot().currentPagePath()
}
