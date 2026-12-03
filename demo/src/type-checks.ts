// 类型契约守门：本文件不参与小程序打包，仅由 demo tsc 检查（package.json test）。
import { navigateTo, router } from 'mp-taro-kit/core/router'

declare module 'mp-taro-kit/core/router' {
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
void router.switchTab('/pages/index/index', { meta: { permission: 'home' } })
void router.back(1, undefined, { meta: { permission: 'back' } })

// 低层不接受跳过锁的开关；force 只属于高层 router.to / replace。
// @ts-expect-error 低层 RouteOptions 无 force 字段
void navigateTo({ url: '/pages/index/index', force: true })
