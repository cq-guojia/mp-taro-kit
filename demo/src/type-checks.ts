// 类型契约守门：本文件不参与小程序打包，仅由 demo tsc 检查（package.json test）。
import type { Result } from 'mp-taro-kit/js-utils/result'
import { navigateTo, router } from 'mp-taro-kit/router'
import type { RouteOutcome } from 'mp-taro-kit/router'
import type { KitShareOptions } from 'mp-taro-kit/share'

declare module 'mp-taro-kit/router' {
  interface RouteMeta {
    permission?: string
  }
}

router.beforeEach((ctx) => {
  const permission: string | undefined = ctx.meta.permission
  return permission === undefined
})
router.afterEach((result) => {
  const permission: string | undefined = result.meta.permission
  void permission
})

// 高层 options 不含必填 url / params；这些调用必须能通过类型检查。
void router.to('/pages/order/detail', { id: '42' }, { meta: { permission: 'order.read' } })
void router.to('/pages/order/detail', undefined, { before: () => true, force: true })
void router.replace('/pages/order/detail', undefined, { before: [() => true], skipBefore: true })
void router.reLaunch('/pages/index/index', undefined, { meta: { permission: 'home' } })
void router.switchTab('/pages/index/index', undefined, { meta: { permission: 'home' } })
void router.switchTab('/pages/index/index', { tab: 'home' })
void router.back(1, undefined, { meta: { permission: 'back' } })

// 高层与低层导航统一返回 Result<RouteOutcome>。
const outcome: Promise<Result<RouteOutcome>> = router.to('/pages/order/detail')
void outcome
const lowOutcome: Promise<Result<RouteOutcome>> = navigateTo({ url: '/pages/index/index' })
void lowOutcome

// 数据驱动的 navigate：五种 action 各自合法的字段；配置数据直接喂即可。
void router.navigate({ path: '/pages/order/detail', params: { id: '42' }, meta: { permission: 'order.read' } })
void router.navigate({ action: 'replace', path: '/pages/index/index', force: true })
void router.navigate({ action: 'reLaunch', path: '/pages/index/index', params: { from: 'pay' } })
void router.navigate({ action: 'switchTab', path: '/pages/index/index', params: { id: '1' } })
void router.navigate({ action: 'back', delta: 1, params: { refresh: true } })

// force 只属于 push/replace，类型层就该挡住。
// @ts-expect-error back 分支不接受 force
void router.navigate({ action: 'back', force: true })

// 低层不接受跳过锁的开关；force 只属于高层 router.to / replace。
// @ts-expect-error 低层 RouteOptions 无 force 字段
void navigateTo({ url: '/pages/index/index', force: true })

// 应用级分享配置：defaults 与 transform 同属一套；transform 允许不返回结果。
const shareOptions: KitShareOptions = {
  defaults: { title: '默认', params: { from: 'global' } },
  transform: ({ result }) => (result.path ? { ...result, path: `/pages/init?_to=${result.path}` } : undefined),
}
const shareVoidTransform: KitShareOptions = {
  transform: () => {
    // 没有要改写的内容时不返回，保留原结果。
  },
}
void shareOptions
void shareVoidTransform
