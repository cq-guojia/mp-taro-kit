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
const { getPagePhases, OPEN_PAGE_PHASES } = await import(
  join(root, 'dist/kit-page/page-phase.js')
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
    behaviors: { probe: {} },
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
    behaviors: { guard: {} },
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
  assert.equal(getPagePhases(), second.phases, '后登记的表胜出')
  first.stop('x')
  await tick()
  assert.equal(getPagePhases(), second.phases, '旧实例停止不摘掉新表')
  second.dispose()
  assert.equal(getPagePhases(), OPEN_PAGE_PHASES, '卸载后回落到默认表')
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
  setPageRouteProvider(() => 'pages/other/index')
  assert.equal(page.route, 'pages/order/index', '拿到后不再漂移')
  page.dispose()
})

test('后台页重渲染不抢活跃页的相位表', () => {
  setupPage('page-1')
  const background = createPageLifecycle({})
  background.publish()
  assert.equal(getPagePhases(), background.phases)

  // 栈顶换成另一页：保留在栈里的旧页仍会因全局状态重渲染
  setPageKeyProvider(() => 'page-2')
  background.publish()
  assert.equal(getPagePhases(), OPEN_PAGE_PHASES, '重渲染不该把旧页的表挂到活跃页上')

  setPageKeyProvider(() => 'page-1')
  assert.equal(getPagePhases(), background.phases, '旧页自己的表还在')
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
  assert.equal(getPagePhases(), page.phases, '新身份下能取到本页相位表')

  setPageKeyProvider(() => 'page-old')
  assert.equal(getPagePhases(), OPEN_PAGE_PHASES, '旧身份那张表已撤销，不留脏数据')
})

test('空身份先登记，后续渲染补取到真实身份时迁移相位表', () => {
  resetKitForTests()
  setPageKeyProvider(() => '')
  const page = createPageLifecycle({})
  page.publish()
  assert.equal(getPagePhases(), page.phases, '无名页写到 fallback')

  setPageKeyProvider(() => 'page-1')
  page.publish()
  assert.equal(getPagePhases(), page.phases, '补取真实身份后按 key 能取到')

  setPageKeyProvider(() => '')
  assert.equal(getPagePhases(), OPEN_PAGE_PHASES, 'fallback 里的旧表已撤销')
})

test('接线自检：全局回调挂在 kitPage 下，复位含页面相位表', async () => {
  setupPage()
  const source = await import('node:fs')
  const text = source.readFileSync(join(root, 'src/app/create-kit-app.tsx'), 'utf8')
  assert.match(text, /setLifecycleStopHandler\(options\.kitPage\?\.onLifecycleStop\)/)

  const page = mountPage({})
  resetKitForTests()
  assert.equal(getPagePhases(), OPEN_PAGE_PHASES, '复位后相位表清空')
  assert.equal(page.phases.stopped(), false, '复位不动已创建的核心')
})
