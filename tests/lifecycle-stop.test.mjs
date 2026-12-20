/**
 * 生命周期停止：stop 停后续相位、清门与 loading、通知页面与全局回调；
 * 核心不判断页面是否退出、不告警、不自动跳转，跳转由业务负责；组件停止只影响自己。
 *
 * 核心是纯逻辑，不依赖 React / Taro，直接驱动即可。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))

const { resetKitForTests } = await import(join(root, 'dist/testing/index.js'))
const { createPageLifecycle, createComponentLifecycle } = await import(
  join(root, 'dist/kit-page/lifecycle-core.js')
)
const { getPageScope, scopeKeyOf, waitPagePhase, OPEN_PAGE_SCOPE } = await import(
  join(root, 'dist/kit-page/page-scope.js')
)
const { setPageKeyProvider, setPageRouteProvider } = await import(join(root, 'dist/utils/page-route.js'))
const { setLifecycleStopHandler } = await import(join(root, 'dist/app/lifecycle-stop.js'))
const { setBehaviorRegistry } = await import(join(root, 'dist/behaviors/registry.js'))
const { sharedLoadingSlot } = await import(join(root, 'dist/loading/state.js'))
const { registerPageShare, registerComponentShare, releaseShare, dispatchShare, hasPageShare } =
  await import(join(root, 'dist/share/registry.js'))

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function setupPage(key = 'page-1', route = 'pages/demo/index') {
  resetKitForTests()
  setPageKeyProvider(() => key)
  setPageRouteProvider(() => route)
}

function mountPage(options) {
  const core = createPageLifecycle(options)
  core.publish()
  return core
}

async function silent(fn) {
  const { error, warn } = console
  console.error = () => {}
  console.warn = () => {}
  try {
    await fn()
  } finally {
    console.error = error
    console.warn = warn
  }
}

test('onLoad 里停止：后续相位不跑，页面与全局回调都收到 payload 与 route', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler((payload, page) => {
    calls.push(['global', payload, page.route])
  })
  const page = mountPage({
    onLoad() {
      page.stop({ reason: 'no-auth' })
    },
    onReady: () => calls.push(['ready']),
    onShow: () => calls.push(['show']),
    onLifecycleStop: (payload) => calls.push(['page', payload]),
  })
  page.load({})
  page.ready()
  page.show()
  await tick()
  await tick()
  assert.deepEqual(calls.map((item) => item[0]), ['page', 'global'], '先页面后全局，ready/show 不跑')
  assert.equal(calls[0][1].reason, 'no-auth', 'payload 原样传给页面回调')
  assert.equal(calls[1][2], 'pages/demo/index', '全局回调拿到本页 route')
})

test('页面 onLifecycleStop 返回 false：不执行全局回调', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler(() => calls.push('global'))
  const page = mountPage({
    onLoad() {
      page.stop({ reason: 'handled' })
    },
    onLifecycleStop: () => {
      calls.push('page')
      return false
    },
  })
  page.load({})
  await tick()
  await tick()
  assert.deepEqual(calls, ['page'], '返回 false 表示自行接管')
})

test('没写 onLifecycleStop：直接执行全局回调', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler((payload) => calls.push(payload))
  const page = mountPage({
    onLoad() {
      page.stop({ reason: 'no-auth' })
    },
  })
  page.load({})
  await tick()
  await tick()
  assert.deepEqual(calls, [{ reason: 'no-auth' }])
})

test('幂等：重复停止只通知一次，也不再跑后续相位', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler(() => calls.push('global'))
  const page = mountPage({
    onLoad: () => page.stop('once'),
    onLifecycleStop: () => calls.push('page'),
    onShow: () => calls.push('show'),
  })
  page.load({})
  page.stop('again')
  page.show()
  await tick()
  await tick()
  assert.deepEqual(calls, ['page', 'global'])
})

test('卸载后调用停止：不再通知', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler(() => calls.push('global'))
  const page = mountPage({ onLifecycleStop: () => calls.push('page') })
  page.dispose()
  page.stop({ reason: 'late' })
  await tick()
  assert.deepEqual(calls, [])
})

test('停止清本页 loading，不清别页', async () => {
  setupPage()
  sharedLoadingSlot().show('page-1')
  sharedLoadingSlot().show('page-2')
  const page = mountPage({ onLoad: () => page.stop() })
  page.load({})
  await tick()
  assert.equal(sharedLoadingSlot().getScopeSnapshot('page-1').count, 0, '本页句柄被清')
  assert.equal(sharedLoadingSlot().getScopeSnapshot('page-2').count, 1, '别页句柄保留')
})

test('组件停止只停自己：页面相位与页面回调不受影响', async () => {
  setupPage()
  const calls = []
  const page = mountPage({
    onShow: () => calls.push('page:show'),
  })
  const component = createComponentLifecycle({
    onLoad: () => {
      calls.push('component:load')
      component.stop()
    },
    onShow: () => calls.push('component:show'),
  })
  component.load()
  component.show()
  page.load({})
  page.ready()
  page.show()
  await tick()
  await tick()
  assert.deepEqual(calls, ['component:load', 'page:show'])
})

test('组件卸载作废：等待中的相位恢复后不跑后续回调与 after*', async () => {
  setupPage()
  const calls = []
  let release
  const gate = new Promise((resolve) => { release = resolve })
  setBehaviorRegistry({
    behaviors: {
      probe: {
        afterLoad: () => calls.push('behavior:afterLoad'),
      },
    },
  })
  const component = createComponentLifecycle({
    behaviors: ['probe'],
    onLoad: async () => {
      calls.push('load:start')
      await gate
      calls.push('load:end')
    },
    onReady: () => calls.push('ready'),
    onLifecycleStop: () => calls.push('stop'),
  })
  component.load()
  component.load()
  await tick()
  assert.deepEqual(calls, ['load:start'], '同一相位重复触发只跑一次')
  component.dispose()
  component.ready()
  component.stop()
  release()
  await tick()
  await tick()
  assert.deepEqual(calls, ['load:start', 'load:end'], '卸载后不再跑 after* 与后续相位，stop 也不通知')
})

test('组件卸载停掉行为执行器：在飞钩子链不再跑剩余条目与 after*', async () => {
  setupPage()
  const calls = []
  let release
  const gate = new Promise((resolve) => { release = resolve })
  setBehaviorRegistry({
    behaviors: {
      first: {
        onLoad: async () => {
          calls.push('first:start')
          await gate
          calls.push('first:end')
        },
        afterLoad: () => calls.push('first:afterLoad'),
      },
      second: {
        onLoad: () => calls.push('second:load'),
      },
    },
  })
  const component = createComponentLifecycle({
    behaviors: ['first', 'second'],
    onLoad: () => calls.push('host:load'),
    onReady: () => calls.push('host:ready'),
  })
  component.load()
  await tick()
  assert.deepEqual(calls, ['first:start'])
  component.dispose()
  component.ready()
  release()
  await tick()
  await tick()
  assert.deepEqual(calls, ['first:start', 'first:end'], '卸载后剩余行为条目、宿主回调与 after* 都不再执行')
})

test('组件带行为卸载后复挂（StrictMode）：执行器恢复，后续相位重新执行', async () => {
  setupPage()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      probe: {
        onReady: () => calls.push('behavior:ready'),
      },
    },
  })
  const component = createComponentLifecycle({ behaviors: ['probe'] })
  component.dispose()
  component.activate()
  component.ready()
  await tick()
  assert.deepEqual(calls, ['behavior:ready'])
})

test('组件模拟卸载后复挂（StrictMode）：重新激活后相位恢复正常', async () => {
  setupPage()
  const calls = []
  const component = createComponentLifecycle({
    onReady: () => calls.push('ready'),
  })
  component.dispose()
  component.activate()
  component.ready()
  await tick()
  assert.deepEqual(calls, ['ready'])
})

test('页面停止同步注销本页与子组件分享登记，旧清理不误删后续登记', async () => {
  setupPage()
  const pageRegistration = registerPageShare('page-1', () => ({ title: '停止前' }))
  const componentRegistration = registerComponentShare('page-1', () => ({
    triggers: { invite: { title: '组件邀请' } },
  }))
  const page = mountPage({})
  page.load({})
  page.stop('x')
  assert.equal(hasPageShare('page-1'), false, '停止后页面分享登记应同步注销')
  assert.equal(dispatchShare('page-1', { from: 'menu' }), undefined)
  assert.equal(dispatchShare('page-1', { from: 'button', target: { dataset: { shareKey: 'invite' } } }), undefined)

  const fresh = registerPageShare('page-1', () => ({ title: '新登记' }))
  releaseShare(pageRegistration)
  releaseShare(componentRegistration)
  assert.equal(dispatchShare('page-1', { from: 'menu' })?.title, '新登记', '旧登记清理不能误删新登记')
  releaseShare(fresh)
})

test('页面卸载同步注销分享登记', () => {
  setupPage()
  registerPageShare('page-1', () => ({ title: '卸载前' }))
  registerComponentShare('page-1', () => ({ triggers: { invite: { title: '组件' } } }))
  const page = mountPage({})
  page.dispose()
  assert.equal(hasPageShare('page-1'), false)
  assert.equal(dispatchShare('page-1', { from: 'menu' }), undefined)
})

test('onReady 里停止：onShow 不再执行', async () => {
  setupPage()
  const calls = []
  const page = mountPage({
    onReady() {
      calls.push('ready')
      page.stop()
    },
    onShow: () => calls.push('show'),
  })
  page.load({})
  page.ready()
  page.show()
  await tick()
  await tick()
  assert.deepEqual(calls, ['ready'])
})

test('onShow 里停止：再次显示不再进入', async () => {
  setupPage()
  const calls = []
  const page = mountPage({
    onShow() {
      calls.push('show')
      page.stop()
    },
  })
  page.load({})
  page.ready()
  page.show()
  await tick()
  page.show()
  await tick()
  assert.deepEqual(calls, ['show'])
})

test('行为 on* 里停止：宿主回调与 after* 都跳过', async () => {
  setupPage()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      guard: {
        onLoad: () => {
          calls.push('behavior:load')
          page.stop()
        },
        afterLoad: () => calls.push('behavior:afterLoad'),
      },
    },
  })
  const page = mountPage({
    behaviors: ['guard'],
    onLoad: () => calls.push('host:load'),
    onReady: () => calls.push('host:ready'),
  })
  page.load({})
  page.ready()
  await tick()
  await tick()
  assert.deepEqual(calls, ['behavior:load'])
})

test('页面回调抛错：记日志后仍执行全局回调', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler(() => calls.push('global'))
  const page = mountPage({
    onLoad: () => page.stop('x'),
    onLifecycleStop: () => {
      throw new Error('stop-boom')
    },
  })
  await silent(async () => {
    page.load({})
    await tick()
    await tick()
  })
  assert.deepEqual(calls, ['global'])
})

test('页面回调里卸载：全局回调不再执行', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler(() => calls.push('global'))
  const page = mountPage({
    onLoad: () => page.stop('x'),
    onLifecycleStop: () => {
      calls.push('page')
      page.dispose()
    },
  })
  page.load({})
  await tick()
  await tick()
  assert.deepEqual(calls, ['page'])
})

test('全局回调抛错：只记日志，不影响后续', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler(() => {
    calls.push('global')
    throw new Error('global-boom')
  })
  const page = mountPage({ onLoad: () => page.stop('x') })
  await silent(async () => {
    page.load({})
    await tick()
    await tick()
  })
  assert.deepEqual(calls, ['global'])
})

test('后渲染的实例覆盖登记：先前实例停止不影响当前登记', async () => {
  setupPage()
  const first = createPageLifecycle({})
  first.publish()
  const second = createPageLifecycle({})
  second.publish()
  assert.equal(getPageScope(), second.scope, '后登记的作用域胜出')
  first.stop('x')
  await tick()
  assert.equal(getPageScope(), second.scope, '旧实例停止不摘掉新作用域')
  second.dispose()
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '卸载后回落到默认作用域')
})

test('route：onLoad 前不采信，onLoad 后取一次不再漂移', () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-1')
  setPageRouteProvider(() => 'pages/old/index')
  const page = createPageLifecycle({})
  page.publish()
  assert.equal(page.route, '', '首帧栈顶可能是上一页，onLoad 前不采信')

  setPageRouteProvider(() => 'pages/order/index')
  page.load({})
  assert.equal(page.route, 'pages/order/index', 'onLoad 后取到本页路由')
  assert.equal(page.scope.readRoute(), 'pages/order/index', 'scope 与本页 route 同源')
  setPageRouteProvider(() => 'pages/other/index')
  assert.equal(page.route, 'pages/order/index', '拿到后不再漂移')
  assert.equal(page.scope.readRoute(), 'pages/order/index', 'scope 快照也不漂移')
  page.dispose()
})

test('停止善后期间页面跳走，全局兜底仍拿到停止前本页路由', async () => {
  resetKitForTests()
  let key = 'page-order'
  let route = 'pages/order/index'
  setPageKeyProvider(() => key)
  setPageRouteProvider(() => route)
  const seen = []
  setLifecycleStopHandler((payload, page) => {
    seen.push([payload, page.route])
  })
  const page = mountPage({
    onLoad() {
      page.stop('no-auth')
    },
    async onLifecycleStop() {
      await Promise.resolve()
      key = 'page-login'
      route = 'pages/login/index'
    },
  })
  page.load({})
  await tick()
  await tick()
  assert.deepEqual(seen, [['no-auth', 'pages/order/index']], '全局兜底拿停止前快照，不拿跳转后新页')
  assert.equal(page.route, 'pages/order/index', '页面自身 route 也保持快照')
  page.dispose()
})

test('PageScope show：每次显示都派发，取消订阅 / 停止 / 卸载后不再派发', async () => {
  setupPage()
  const seen = []
  const page = mountPage({})
  const offA = page.scope.subscribeShow(() => seen.push('a'))
  const offB = page.scope.subscribeShow(() => seen.push('b'))
  assert.equal(page.scope.hasShown(), false, '首次 show 前未标记已显示')
  assert.equal(page.scope.isShowPending(), false, '未触发 show 时没有在途显示事件')

  page.load({})
  page.ready()
  page.show()
  await page.scope.firstShow
  assert.equal(page.scope.hasShown(), true, '首次 show 后标记已显示')
  assert.deepEqual(seen, ['a', 'b'], '首次 show 派发一次')

  page.show()
  await tick()
  await tick()
  assert.deepEqual(seen, ['a', 'b', 'a', 'b'], '页面再次显示继续派发')

  offA()
  page.show()
  await tick()
  await tick()
  assert.deepEqual(seen, ['a', 'b', 'a', 'b', 'b'], '注销只摘自己的订阅')

  offB()
  page.stop('x')
  page.show()
  await tick()
  assert.deepEqual(seen, ['a', 'b', 'a', 'b', 'b'], '停止后不再派发')

  const other = mountPage({})
  const otherSeen = []
  other.scope.subscribeShow(() => otherSeen.push('show'))
  other.load({})
  other.ready()
  other.show()
  await other.scope.firstShow
  other.dispose()
  other.show()
  await tick()
  assert.deepEqual(otherSeen, ['show'], '卸载后不再派发')
})

test('PageScope show：onShow 异步未跑完时再次显示，事件排队不丢', async () => {
  setupPage()
  let release = () => {}
  let runs = 0
  const page = mountPage({
    onShow() {
      runs += 1
      if (runs === 1) {
        return new Promise((resolve) => {
          release = resolve
        })
      }
    },
  })
  page.load({})
  page.ready()
  page.show()
  page.show()
  assert.equal(page.scope.isShowPending(), true, 'show 排队待派发期间标记在途')
  await tick()
  await tick()
  assert.equal(runs, 1, '首次 onShow 未结束，第二次 show 等待前一条链')
  release()
  await tick()
  await tick()
  await tick()
  assert.equal(runs, 2, '首次结束后补跑第二次 show，不丢事件')
  assert.equal(page.scope.isShowPending(), false, '派发完成后清掉在途标记')
})

test('组件生命周期 onShow：异步未跑完时再次显示，排队不丢', async () => {
  const { createComponentLifecycle } = await import(join(root, 'dist/kit-page/lifecycle-core.js'))
  let release = () => {}
  let runs = 0
  const component = createComponentLifecycle({
    onShow() {
      runs += 1
      if (runs === 1) {
        return new Promise((resolve) => {
          release = resolve
        })
      }
    },
  })
  component.show()
  component.show()
  await tick()
  await tick()
  assert.equal(runs, 1, '首次组件 onShow 未结束，第二次排队等待')
  release()
  await tick()
  await tick()
  await tick()
  assert.equal(runs, 2, '首次结束后补跑第二次，不丢 onShow')
})

test('空身份但已注入路由读取器时，onLoad 仍固定路由快照', () => {
  resetKitForTests()
  setPageKeyProvider(() => '')
  setPageRouteProvider(() => 'pages/anonymous/index')
  const page = createPageLifecycle({})
  page.publish()
  page.load({})
  assert.equal(page.route, 'pages/anonymous/index', '缺少页面身份不应导致路由恒空')
  assert.equal(page.scope.readRoute(), 'pages/anonymous/index')
  page.dispose()
})

test('页面行为在 onLoad 中止后，首次 show 门仍兑现且子组件仍收到 show', async () => {
  setupPage()
  setBehaviorRegistry({ behaviors: { onLoad: () => false } })
  const seen = []
  const page = mountPage({ onShow: () => seen.push('page') })
  page.scope.subscribeShow(() => seen.push('child'))
  page.load({})
  page.ready()
  page.show()
  await page.scope.firstShow
  assert.deepEqual(seen, ['child'], '页面 onShow 被行为中止，但 show 门兑现且事件照常派发')
  page.dispose()
})

test('后台页重渲染不抢活跃页的页面作用域', () => {
  setupPage('page-1')
  const background = createPageLifecycle({})
  background.publish()
  assert.equal(getPageScope(), background.scope)

  // 栈顶换成另一页：保留在栈里的旧页仍会因全局状态重渲染
  setPageKeyProvider(() => 'page-2')
  background.publish()
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '重渲染不该把旧页的作用域挂到活跃页上')

  setPageKeyProvider(() => 'page-1')
  assert.equal(getPageScope(), background.scope, '旧页自己的作用域还在')
})

test('首帧读到上一页的路由与身份时不采信，onLoad 认领后再取', () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-old')
  setPageRouteProvider(() => 'pages/old/index')
  const page = createPageLifecycle({})
  page.publish()
  assert.equal(page.route, '', '身份对不上，不能把上一页路由当成本页')

  // 导航完成：栈顶落到本页
  setPageKeyProvider(() => 'page-new')
  setPageRouteProvider(() => 'pages/new/index')
  page.load({})
  assert.equal(page.route, 'pages/new/index', '认领新身份后取到本页路由')
  assert.equal(getPageScope(), page.scope, '新身份下能取到本页页面作用域')

  setPageKeyProvider(() => 'page-old')
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '旧身份那张表已撤销，不留脏数据')
})

test('空身份先登记，后续渲染补取到真实身份时迁移页面作用域', () => {
  resetKitForTests()
  setPageKeyProvider(() => '')
  const page = createPageLifecycle({})
  page.publish()
  assert.equal(getPageScope(), page.scope, '无名页写到 fallback')

  setPageKeyProvider(() => 'page-1')
  page.publish()
  assert.equal(getPageScope(), page.scope, '补取真实身份后按 key 能取到')

  setPageKeyProvider(() => '')
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, 'fallback 里的旧表已撤销')
})

test('隐藏页 A 被 B 盖住：动态挂载子组件按 key 绑 A 的相位/show/路由，非 KitPage 仍走栈顶', async () => {
  resetKitForTests()
  // A 认领身份、固定路由并跑完 load / ready，然后被 B 盖住。
  setPageKeyProvider(() => 'page-a')
  setPageRouteProvider(() => 'pages/a/index')
  const a = createPageLifecycle({})
  a.load({})
  a.ready()
  await a.scope.ready

  setPageKeyProvider(() => 'page-b')
  setPageRouteProvider(() => 'pages/b/index')
  const b = createPageLifecycle({})
  b.load({})
  await b.scope.load
  // B 的 ready 故意留着不兑现，用来证明带 key 的等待不会读栈顶。

  // 栈顶是 B：无 context（非 KitPage）的子组件读到 B 的作用域与路由。
  assert.equal(getPageScope(), b.scope, '无 context 回退当前栈顶 B')
  assert.equal(getPageScope().readRoute(), 'pages/b/index', '无 context 的 usePageRoute 读到栈顶 B 路由')
  // 有 context key（KitPage 子树）：读到 A 自己的作用域与固定路由快照，不回退栈顶。
  assert.equal(getPageScope('page-a'), a.scope, '按 key 取到隐藏页 A 的作用域')
  assert.equal(getPageScope('page-a').readRoute(), 'pages/a/index', '按 key 的 usePageRoute 返回 A 路由')

  // 等 A 的一次性相位：A 已兑现、栈顶 B 尚未 ready，传 key 与不传 key 必须分叉。
  const phases = []
  const unkeyed = []
  let unkeyedAlive = true
  void waitPagePhase('load', () => true, () => phases.push('child:load'), 'page-a')
  void waitPagePhase('ready', () => true, () => phases.push('child:ready'), 'page-a')
  void waitPagePhase('ready', () => unkeyedAlive, () => unkeyed.push('stack:ready'))
  await tick()
  assert.deepEqual(phases, ['child:load', 'child:ready'], '按 key 跟 A 的 load/ready')
  assert.deepEqual(unkeyed, [], '不传 key 时仍等栈顶 B 的 ready')

  // 订阅 A 的 show：B 显示不触发，A 显示才触发（动态挂载在隐藏页内的子组件）。
  const seen = []
  const unsubscribe = getPageScope('page-a').subscribeShow(() => seen.push('child:show'))
  unkeyedAlive = false
  b.ready()
  await b.scope.ready
  b.show()
  await b.scope.firstShow
  assert.deepEqual(seen, [], 'B 的 show 不触发绑 A 的子组件')
  a.show()
  await a.scope.firstShow
  await tick()
  assert.deepEqual(seen, ['child:show'], 'A 的 show 触发绑 A 的子组件')
  unsubscribe()
  resetKitForTests()
})

test('scopeKeyOf：空串 / null / undefined 走栈顶兜底，只有非空字符串绑本页', () => {
  assert.equal(scopeKeyOf(undefined), undefined, '无 KitPage 的 context 归一为无 key')
  assert.equal(scopeKeyOf(null), undefined, 'KitPage 内身份未认领归一为无 key')
  assert.equal(scopeKeyOf(''), undefined, '空串不是有效身份')
  assert.equal(scopeKeyOf('page-a'), 'page-a', '非空字符串按原值绑定')

  resetKitForTests()
  setPageKeyProvider(() => 'page-b')
  const b = createPageLifecycle({})
  b.publish()
  for (const value of [undefined, null, '']) {
    assert.equal(getPageScope(scopeKeyOf(value)), b.scope, '无有效 key 都回退当前栈顶 B')
  }
  resetKitForTests()
})

test('接线自检：子组件相位/路由与失效口径按 context key 与规范化 URL 绑定', async () => {
  const source = await import('node:fs')
  const after = source.readFileSync(join(root, 'src/kit-page/use-after-page-phase.ts'), 'utf8')
  assert.match(after, /usePageKey\(\)/, '相位 hook 要先读页面 key')
  assert.match(after, /scopeKeyOf\(usePageKey\(\)\)/, '相位 key 归一复用统一 helper')
  assert.match(after, /waitPagePhase\(phase, \(\) => live, \(\) => callbackRef\.current\(\), key\)/, '等相位要把 key 传下去')
  assert.match(after, /getPageScope\(key\)/, 'onShow 按 key 取本页作用域')
  assert.match(after, /\}, \[phase, key\]\)/, '相位 effect 依赖含 key，支持身份晚到重绑')
  assert.match(after, /\}, \[key\]\)/, 'onShow effect 依赖含 key')
  const route = source.readFileSync(join(root, 'src/kit-page/use-page-route.ts'), 'utf8')
  assert.match(route, /usePageKey\(\)/, '路由 hook 要先读页面 key')
  assert.match(route, /scopeKeyOf\(usePageKey\(\)\)/, '路由 key 归一复用统一 helper')
  assert.match(route, /if \(key === undefined\) return/, '有 key 分支只读本页作用域')
  assert.match(route, /setRoute\(''\)/, '重绑到新 key 时先清空上一作用域的路由')
  assert.match(route, /setRoute\(scope\.readRoute\(\)\)/, '有 key 时直接返回本页快照，不回退栈顶')
  assert.match(route, /const fallback = currentPageRoute\(\)/, '无 context 仍保留栈顶路由兜底')

  const cache = source.readFileSync(join(root, 'src/http/cache.ts'), 'utf8')
  assert.match(cache, /canonicalUrl\(record\.url\)/, '缓存匹配按规范化 URL')
  const client = source.readFileSync(join(root, 'src/http/client.ts'), 'utf8')
  assert.match(client, /canonicalUrl\(joinUrl\(options\.baseURL, item\)\)/, '失效前缀按规范化 URL 生成')
})

test('接线自检：全局回调挂在 kitPage 下，复位含页面作用域', async () => {
  setupPage()
  const source = await import('node:fs')
  const text = source.readFileSync(join(root, 'src/app/create-kit-app.tsx'), 'utf8')
  assert.match(text, /setLifecycleStopHandler\(options\.kitPage\?\.onLifecycleStop\)/)

  const page = mountPage({})
  resetKitForTests()
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '复位后页面作用域清空')
  assert.equal(page.scope.stopped(), false, '复位不动已创建的核心')
})

test('组件生命周期串行：onLoad 异步未完成时 ready / show 依次等待', async () => {
  setupPage()
  const calls = []
  let release = () => {}
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const component = createComponentLifecycle({
    onLoad: async () => {
      calls.push('load:start')
      await gate
      calls.push('load:end')
    },
    onReady: () => calls.push('ready'),
    onShow: () => calls.push('show'),
  })
  component.load()
  component.ready()
  component.show()
  await tick()
  assert.deepEqual(calls, ['load:start'], 'load 未完成时 ready / show 不能抢跑')
  release()
  await tick()
  await tick()
  await tick()
  assert.deepEqual(calls, ['load:start', 'load:end', 'ready', 'show'])
})

test('组件模拟卸载复挂后相位门重置，仍保持 load → ready → show 串行', async () => {
  setupPage()
  const calls = []
  let release = () => {}
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const component = createComponentLifecycle({
    onLoad: async () => {
      calls.push('load:start')
      await gate
      calls.push('load:end')
    },
    onReady: () => calls.push('ready'),
    onShow: () => calls.push('show'),
  })
  component.dispose()
  component.activate()
  component.load()
  component.ready()
  component.show()
  await tick()
  assert.deepEqual(calls, ['load:start'], '复挂后 load 未完成时 ready / show 仍等待')
  release()
  await tick()
  await tick()
  await tick()
  assert.deepEqual(calls, ['load:start', 'load:end', 'ready', 'show'])
})

test('晚挂载：页面已过 onReady 时跳过未启动的 load / ready，show 与子组件相位继续且不卡死', async () => {
  setupPage()
  const calls = []
  const page = createPageLifecycle({
    onLoad: () => calls.push('page:load'),
    onShow: () => calls.push('page:show'),
  })
  page.publish()
  const loadDone = waitPagePhase('load', () => true, () => calls.push('child:load'))
  const readyDone = waitPagePhase('ready', () => true, () => calls.push('child:ready'))
  page.settleMissedPhases(true)
  page.show()
  await page.scope.firstShow
  await loadDone
  await readyDone
  await tick()
  assert.deepEqual([...calls].sort(), ['child:load', 'child:ready', 'page:show'])
  assert.equal(page.route, '', '跳过 load 后不固定历史路由')
  page.load({ id: 1 })
  page.ready()
  await tick()
  assert.equal(calls.includes('page:load'), false, '跳过后的 load 不再补跑')
  page.dispose()
})

test('页面正常顺序 onLoad → onShow → onReady：onShow 等 onReady，不跳过 ready', async () => {
  setupPage()
  const calls = []
  const page = createPageLifecycle({
    onLoad: () => calls.push('load'),
    onReady: () => calls.push('ready'),
    onShow: () => calls.push('show'),
  })
  page.publish()
  page.load({})
  page.show()
  await tick()
  assert.deepEqual(calls, ['load'], 'ready 未到前 show 等待，不能跳过 ready')
  page.ready()
  await page.scope.firstShow
  await tick()
  assert.deepEqual(calls, ['load', 'ready', 'show'])
  page.dispose()
})

test('晚挂载只错过 load、尚未 onReady 时：跳过 load 后仍正常执行 onReady / onShow', async () => {
  setupPage()
  const calls = []
  const page = createPageLifecycle({
    onLoad: () => calls.push('load'),
    onReady: () => calls.push('ready'),
    onShow: () => calls.push('show'),
  })
  page.publish()
  page.show()
  await tick()
  assert.deepEqual(calls, [], '等待后续 onReady')
  page.ready()
  await page.scope.firstShow
  await tick()
  assert.deepEqual(calls, ['ready', 'show'])
  page.dispose()
})

test('页面 dispose 后收到 onLoad 不再发布作用域、固定路由或执行相位', async () => {
  setupPage()
  const calls = []
  const page = createPageLifecycle({ onLoad: () => calls.push('load') })
  page.publish()
  page.dispose()
  page.load({ id: 1 })
  await tick()
  assert.equal(page.route, '')
  assert.equal(page.scope.readRoute(), '')
  assert.deepEqual(calls, [])
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '已 dispose 的作用域不能被重新塞回表')
})

test('页面 stop 后收到 onLoad 不再执行相位或固定路由', async () => {
  setupPage()
  const calls = []
  const page = createPageLifecycle({ onLoad: () => calls.push('load') })
  page.publish()
  page.stop('x')
  page.load({ id: 1 })
  await tick()
  assert.equal(page.route, '')
  assert.deepEqual(calls, [])
  page.dispose()
})

test('PageScope 可见状态：show 置可见，hide 到达即置隐藏', async () => {
  setupPage()
  const page = mountPage({})
  page.load({})
  page.ready()
  page.show()
  await page.scope.firstShow
  assert.equal(page.scope.isVisible(), true)
  page.hide()
  assert.equal(page.scope.isVisible(), false, 'hide 到达即置隐藏，不等排队')
  await tick()
  page.dispose()
})
