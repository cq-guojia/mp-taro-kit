/**
 * 页面生命周期宿主身份采集：内部模块，不单独作为公开子路径。
 *
 * 页面组件与 `<KitPage>` 在同一棵页面树里首次渲染时采到同一个页面实例，用实例对象作为
 * 共享核心的 WeakMap 键；实例不可用（H5 / 非页面子树）时退回 createKitApp 注入的页面 key。
 */
import Taro from '@tarojs/taro'
import { pageKeyOf } from '../app/current-page.js'
import { currentPageKey } from '../utils/page-route.js'
import type { PageLifecycleHost } from './page-lifecycle-slot.js'

export function capturePageLifecycleHost(): PageLifecycleHost {
  const raw = Taro.getCurrentInstance()?.page
  const instance = typeof raw === 'object' && raw !== null ? raw : null
  if (instance !== null) {
    return { instance, key: pageKeyOf(instance) ?? '' }
  }
  return { instance: null, key: currentPageKey() }
}
