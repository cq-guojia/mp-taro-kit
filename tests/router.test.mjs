import test from 'node:test'
import assert from 'node:assert/strict'
import platform from '../dist/platform/index.js'
const { configure } = platform
import { setKitConfig } from '../dist/config/kit-config.js'
import router from '../dist/router/index.js'
import { buildUrl } from '../dist/router/url.js'
import { resetKitForTests } from '../dist/testing/index.js'
import { createPageLifecycle } from '../dist/kit-page/lifecycle-core.js'
import { setPageKeyProvider, setPageRouteProvider } from '../dist/utils/page-route.js'

function routeOf(url) {
  return url.split(/[?#]/, 1)[0].replace(/^\/+/, '')
}

function assertOk(result, message) {
  assert.equal(result.success, true, message)
  assert.deepEqual(result.error, { kind: '', message: '' }, message)
  assert.deepEqual(Object.keys(result.data).sort(), ['action', 'from', 'meta', 'to'], message)
  return result.data
}

function assertFail(result, kind, message) {
  assert.equal(result.success, false, message)
  assert.equal(result.error.kind, kind, message)
  assert.equal(typeof result.error.message, 'string', message)
  assert.ok(result.error.message.length > 0, message)
  assert.equal(result.data, undefined, message)
  return result.error
}

function setup(routes = ['pages/a/index']) {
  const pages = routes.map((route) => ({ route }))
  const calls = []
  const faces = {
    request: async () => ({ statusCode: 200, data: {} }),
    navigateTo: async (options) => {
      calls.push(['navigateTo', options.url])
      pages.push({ route: routeOf(options.url) })
    },
    redirectTo: async (options) => {
      calls.push(['redirectTo', options.url])
      pages[pages.length - 1] = { route: routeOf(options.url) }
    },
    switchTab: async (options) => {
      calls.push(['switchTab', options.url])
      pages.length = 0
      pages.push({ route: routeOf(options.url) })
    },
    reLaunch: async (options) => {
      calls.push(['reLaunch', options.url])
      pages.length = 0
      pages.push({ route: routeOf(options.url) })
    },
    navigateBack: async (delta) => {
      calls.push(['navigateBack', delta])
      pages.splice(Math.max(0, pages.length - delta))
    },
    getPageStack: () => pages,
  }
  configure(faces)
  return { pages, calls, faces }
}

test('router 默认对象包含全部高层成员，具名只导出 router 门面', async () => {
  const mod = await import('../dist/router/index.js')
  assert.deepEqual(Object.keys(mod), ['default', 'router'], 'router 出口具名只留 router 门面')
  for (const name of [
    'to', 'replace', 'reLaunch', 'switchTab', 'back', 'navigate',
    'consumeParams', 'depth', 'stack', 'beforeEach', 'afterEach', 'extend',
  ]) {
    assert.equal(typeof mod.default[name], 'function', `router 默认对象缺 ${name}`)
  }
})

test('buildUrl：过滤 undefined、编码查询串、兼容已有 query', () => {
  assert.equal(buildUrl('/pages/a', { id: 7, q: 'a b', skip: undefined }), '/pages/a?id=7&q=a%20b')
  assert.equal(buildUrl('/pages/a?x=1', { id: 2 }), '/pages/a?x=1&id=2')
  assert.equal(buildUrl('/pages/a'), '/pages/a')
})

test('configure(): getPageStack 是必填 face', () => {
  resetKitForTests()
  const h = setup()
  assert.throws(() => configure({ ...h.faces, getPageStack: undefined }), /getPageStack/)
})

test('to()：未命中压栈，路径归一与参数编码生效', async () => {
  resetKitForTests()
  const { calls } = setup()
  const data = assertOk(await router.to('pages/b/index', { id: 'a b' }))
  assert.deepEqual(data, { action: 'push', to: 'pages/b/index', from: 'pages/a/index', meta: {} })
  assert.deepEqual(calls[0], ['navigateTo', '/pages/b/index?id=a%20b'])
  assert.deepEqual(router.stack(), ['pages/a/index', 'pages/b/index'])
  assert.equal(router.depth(), 2)
})

test('to()：命中栈内下方页回栈复用，参数按页面实例一次性消费', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  const data = assertOk(await router.to('/pages/a/index', { fresh: '1' }))
  assert.deepEqual(data, { action: 'push', to: 'pages/a/index', from: 'pages/c/index', meta: {} })
  assert.deepEqual(calls[0], ['navigateBack', 2])
  assert.equal(router.depth(), 1)
  assert.deepEqual(router.consumeParams(), { fresh: '1' })
  assert.equal(router.consumeParams(), null)
})

test('to()：命中当前页重开自身，参数走 URL 不走信道', async () => {
  resetKitForTests()
  const { calls } = setup()
  assertOk(await router.to('pages/a/index', { v: 2 }))
  assert.deepEqual(calls[0], ['redirectTo', '/pages/a/index?v=2'])
  assert.equal(router.consumeParams(), null)
})

test('to(force) 跳过查重；栈满降级为替换栈顶', async () => {
  resetKitForTests()
  const forced = setup(['pages/a/index', 'pages/b/index'])
  assertOk(await router.to('/pages/a/index', undefined, { force: true }))
  assert.equal(forced.calls[0][0], 'navigateTo')

  resetKitForTests()
  const full = setup(Array.from({ length: 10 }, (_, i) => `pages/p${i}/index`))
  assertOk(await router.to('pages/new/index'))
  assert.equal(full.calls[0][0], 'redirectTo')
})

test('replace()：命中回栈更参，未命中替换栈顶', async () => {
  resetKitForTests()
  const hit = setup(['pages/a/index', 'pages/b/index'])
  assertOk(await router.replace('/pages/a/index', { v: 1 }))
  assert.deepEqual(hit.calls[0], ['navigateBack', 1])
  assert.deepEqual(router.consumeParams(), { v: 1 })

  resetKitForTests()
  const miss = setup()
  assertOk(await router.replace('/pages/new/index'))
  assert.equal(miss.calls[0][0], 'redirectTo')
})

test('back()：带参回退、超深收敛、仅剩一页拒绝，后置钩子拿到实际退到的页', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  const seen = []
  router.afterEach((result) => { seen.push(result) })
  const backData = assertOk(await router.back(2, { ret: 'ok' }))
  assert.deepEqual(backData, {
    action: 'back',
    to: 'pages/a/index',
    from: 'pages/c/index',
    meta: {},
  })
  assert.deepEqual(calls[0], ['navigateBack', 2])
  assert.deepEqual(router.consumeParams(), { ret: 'ok' })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].success, true)
  assert.equal(seen[0].to, 'pages/a/index', 'back 的 RouteResult.to 必须是实际退到的目标页（归一化纯路径，无前导斜杠）')
  assert.equal(seen[0].from, 'pages/c/index')

  resetKitForTests()
  const shallow = setup()
  const cancelled = assertFail(await router.back(5), 'cancelled')
  assert.match(cancelled.message, /页面栈仅剩一页/)
  assert.equal(shallow.calls.length, 0)
})

test('switchTab()/reLaunch()：走原生动作；switchTab 的参数不进 URL，reLaunch 进查询串', async () => {
  resetKitForTests()
  const h = setup()
  assertOk(await router.switchTab('pages/index/index'))
  assert.deepEqual(h.calls[0], ['switchTab', '/pages/index/index'])
  assertOk(await router.switchTab('pages/index/index', { id: 9 }))
  assert.deepEqual(h.calls[1], ['switchTab', '/pages/index/index'])
  assertOk(await router.reLaunch('/pages/index/index', { a: 1 }))
  assert.deepEqual(h.calls[2], ['reLaunch', '/pages/index/index?a=1'])
})

test('switchTab 带参：首次 load 整份投递、目标页已加载时下次 show 整份替换、不串页、失败与空参清理', async () => {
  resetKitForTests()
  const h = setup()
  const settle = async () => {
    for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const originalSwitch = h.faces.switchTab

  // 平台失败：待取参数立即清掉，不让目标页读到
  h.faces.switchTab = async () => {
    throw new Error('switchTab 失败')
  }
  assertFail(await router.switchTab('pages/fail/index', { bad: 1 }), 'platform')
  h.faces.switchTab = originalSwitch
  setPageKeyProvider(() => 'page-fail')
  setPageRouteProvider(() => 'pages/fail/index')
  const failedLoaded = []
  const failedPage = createPageLifecycle({ onLoad(ctx) { failedLoaded.push({ ...ctx.params }) } })
  failedPage.publish()
  failedPage.load({ clean: true })
  await settle()
  assert.deepEqual(failedLoaded[0], { clean: true }, '失败调用不能留下待取参数')

  // 成功带参：按路径暂存，不消费的其他页读不到；目标页首次 load 整份替换 Taro 参数
  setPageKeyProvider(() => 'page-tab')
  setPageRouteProvider(() => 'pages/tab/index')
  assertOk(await router.switchTab('/pages/tab/index', { from: 'init', id: 1 }))
  assert.deepEqual(h.calls.at(-1), ['switchTab', '/pages/tab/index'])

  setPageKeyProvider(() => 'page-other')
  setPageRouteProvider(() => 'pages/other/index')
  const otherLoaded = []
  const other = createPageLifecycle({ onLoad(ctx) { otherLoaded.push({ ...ctx.params }) } })
  other.publish()
  other.load({ keep: 'other' })
  await settle()
  assert.deepEqual(otherLoaded[0], { keep: 'other' }, '不同路径互不串参')

  setPageKeyProvider(() => 'page-tab')
  setPageRouteProvider(() => 'pages/tab/index')
  const loaded = []
  const shown = []
  const target = createPageLifecycle({
    onLoad(ctx) { loaded.push({ ...ctx.params }) },
    onShow(ctx) { shown.push({ ...ctx.params }) },
  })
  target.publish()
  target.load({ fromQuery: 'ignored' })
  target.ready()
  target.show()
  await settle()
  assert.deepEqual(loaded[0], { from: 'init', id: 1 }, '首次 load 拿到 switchTab 参数并整份替换')
  assert.deepEqual(shown[0], { from: 'init', id: 1 })

  // 目标 tab 页已经加载过，再次带参 show 时整份替换 ctx.params
  assertOk(await router.switchTab('/pages/tab/index', { iso: 2 }))
  target.show()
  await settle()
  assert.deepEqual(shown.at(-1), { iso: 2 }, '已加载页下次 show 整份替换，旧键不残留')

  // 通过 navigate 指令再次带参：整份替换，旧键不残留，参数与 meta 不串
  assertOk(await router.navigate({ action: 'switchTab', path: 'pages/tab/index', params: { b: 2, meta: 'x' } }))
  target.show()
  await settle()
  assert.deepEqual(shown.at(-1), { b: 2, meta: 'x' }, 'navigate 的 switchTab 带参同样生效')

  // 不带参：目标页已有参数不变
  assertOk(await router.switchTab('/pages/tab/index'))
  target.show()
  await settle()
  assert.deepEqual(shown.at(-1), { b: 2, meta: 'x' }, '不带参数不做任何替换')

  // 上次带参未被消费时，不带参 switchTab 会清掉旧待取，不误投递
  assertOk(await router.switchTab('/pages/tab/index', { stale: 1 }))
  assertOk(await router.switchTab('/pages/tab/index'))
  target.show()
  await settle()
  assert.deepEqual(shown.at(-1), { b: 2, meta: 'x' }, '空参 switchTab 清除上次未消费的待取参数')

  // 再次带参 switchTab 同样把参数走信道、URL 不带 query
  assertOk(await router.switchTab('/pages/tab/index', { low: 5 }))
  assert.deepEqual(h.calls.at(-1), ['switchTab', '/pages/tab/index'])
  target.show()
  await settle()
  assert.deepEqual(shown.at(-1), { low: 5 }, '带参 switchTab 参数同样送达目标页')
})

test('前置守卫：false 取消跳转且不跑后置，返回目标改跳并跑后置', async () => {
  resetKitForTests()
  const cancelled = setup()
  const seen = []
  router.beforeEach(async (ctx) => {
    seen.push(ctx.action)
    return false
  })
  router.afterEach(() => seen.push('after'))
  const denied = assertFail(await router.to('pages/b/index'), 'guard')
  assert.match(denied.message, /前置守卫返回 false/)
  assert.equal(cancelled.calls.length, 0)
  assert.deepEqual(seen, ['push'])

  resetKitForTests()
  const redirected = setup()
  const results = []
  router.beforeEach(() => ({ to: '/pages/login/index', mode: 'replace' }))
  router.afterEach((result) => results.push(result))
  const data = assertOk(await router.to('pages/order/detail'))
  assert.deepEqual(data, {
    action: 'push',
    to: 'pages/login/index',
    from: 'pages/a/index',
    meta: {},
  })
  assert.deepEqual(redirected.calls[0], ['redirectTo', '/pages/login/index'])
  assert.equal(results.length, 1)
  assert.equal(results[0].success, true)
  assert.equal(results[0].to, 'pages/login/index')
})

test('beforeEach / afterEach 返回注销函数：只摘自己那份，重复调用无副作用', async () => {
  resetKitForTests()
  setup()
  const seen = []
  const run = async (path) => {
    seen.length = 0
    assertOk(await router.to(path))
    return [...seen]
  }
  const offFirst = router.beforeEach(() => {
    seen.push('first')
    return true
  })
  const offSecond = router.beforeEach(() => {
    seen.push('second')
    return true
  })
  const offAfter = router.afterEach(() => seen.push('after'))

  assert.deepEqual(await run('pages/b/index'), ['first', 'second', 'after'])
  assert.equal(typeof offFirst, 'function', 'beforeEach 要返回注销函数')
  assert.equal(typeof offAfter, 'function', 'afterEach 要返回注销函数')
  offFirst()
  offFirst()
  assert.deepEqual(await run('pages/c/index'), ['second', 'after'], '重复注销不能误删别人')
  offAfter()
  assert.deepEqual(await run('pages/d/index'), ['second'])
  offSecond()
  assert.deepEqual(await run('pages/e/index'), [])

  // 同一函数注册两次：两个注销函数各摘各的
  const duplicate = () => {
    seen.push('dup')
    return true
  }
  const offDuplicateA = router.beforeEach(duplicate)
  const offDuplicateB = router.beforeEach(duplicate)
  assert.deepEqual(await run('pages/f/index'), ['dup', 'dup'])
  offDuplicateA()
  offDuplicateA()
  assert.deepEqual(await run('pages/g/index'), ['dup'], '重复调用同一注销函数不能误删另一份同名注册')
  offDuplicateB()
  assert.deepEqual(await run('pages/h/index'), [])
})

test('守卫顺序、单次前后守卫（单个/数组）、skipBefore 与 force 的语义互不替代', async () => {
  resetKitForTests()
  const h = setup()
  const seen = []
  router.beforeEach(() => {
    seen.push('global')
    return true
  })
  assertOk(await router.to('pages/b/index', undefined, { before: () => { seen.push('call'); return true } }))
  assert.deepEqual(seen, ['global', 'call'])
  seen.length = 0
  assertOk(await router.to('pages/c/index', undefined, {
    before: [
      () => { seen.push('a'); return true },
      () => { seen.push('b'); return true },
    ],
  }))
  assert.deepEqual(seen, ['global', 'a', 'b'])
  seen.length = 0
  assertOk(await router.to('pages/d/index', undefined, { skipBefore: true }))
  assert.deepEqual(seen, [])
  assert.equal(h.calls.length, 3)
})

test('单次后置守卫支持数组，排在全局 afterEach 之后且 false 只停后续', async () => {
  resetKitForTests()
  setup()
  const seen = []
  router.afterEach(() => { seen.push('global'); return true })
  await router.to('pages/b/index', undefined, {
    after: [
      () => { seen.push('a'); return true },
      () => { seen.push('b'); return false },
      () => { seen.push('c'); return true },
    ],
  })
  assert.deepEqual(seen, ['global', 'a', 'b'])

  seen.length = 0
  await router.to('pages/c/index', undefined, {
    after: () => seen.push('call'),
    skipAfter: true,
  })
  assert.deepEqual(seen, [])
})

test('skipBefore / skipAfter 与 meta 组合：跳过对应侧但另一侧仍收到 meta', async () => {
  resetKitForTests()
  setup()
  const seen = []
  router.beforeEach((ctx) => { seen.push(['before', ctx.meta.k]); return true })
  router.afterEach((result) => { seen.push(['after', result.meta.k]) })
  await router.to('pages/b/index', undefined, {
    meta: { k: 'v' },
    skipBefore: true,
    before: () => { seen.push(['call', 'x']); return true },
  })
  assert.deepEqual(seen, [['after', 'v']])

  seen.length = 0
  await router.to('pages/c/index', undefined, {
    meta: { k: 'w' },
    skipAfter: true,
    after: () => seen.push(['call', 'x']),
  })
  assert.deepEqual(seen, [['before', 'w']])
})

test('后置钩子：平台失败也执行，返回 false 只停后续钩子', async () => {
  resetKitForTests()
  const h = setup()
  h.faces.navigateTo = async () => {
    throw new Error('boom')
  }
  const results = []
  router.afterEach((result) => {
    results.push(result)
    return false
  })
  router.afterEach(() => results.push('second'))
  const failed = assertFail(await router.to('pages/b/index'), 'platform')
  assert.match(failed.message, /boom/)
  assert.ok(failed.cause instanceof Error)
  assert.equal(results.length, 1)
  assert.equal(results[0].success, false)
  assert.equal(results[0].error, failed)
  assert.deepEqual(results[0].meta, {})
})

test('meta：改跳与平台失败时 result.meta 保留，特殊键值不丢', async () => {
  resetKitForTests()
  setup()
  const results = []
  router.beforeEach(() => ({ to: '/pages/login/index', mode: 'replace' }))
  router.afterEach((result) => results.push(result))
  await router.to('pages/order/detail', undefined, { meta: { 0: 'z', flag: false, nil: null } })
  assert.equal(results[0].to, 'pages/login/index')
  assert.deepEqual(results[0].meta, { 0: 'z', flag: false, nil: null })

  resetKitForTests()
  const h = setup()
  h.faces.navigateTo = async () => { throw new Error('boom') }
  const failed = []
  router.afterEach((result) => failed.push(result))
  await router.to('pages/b/index', undefined, { meta: { k: 'v' } })
  assert.equal(failed[0].success, false)
  assert.equal(failed[0].error.kind, 'platform')
  assert.deepEqual(failed[0].meta, { k: 'v' })
})

test('back()：delta 必须是正整数，非法值当场抛 TypeError', () => {
  resetKitForTests()
  for (const delta of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '2']) {
    assert.throws(
      () => router.back(delta),
      /back 的 delta 必须是正整数/,
      `非法 delta ${String(delta)} 应在调用前抛错`,
    )
  }
})

test('extend()：业务方法跨 router 模块副本共享，复位统一清空', async () => {
  resetKitForTests()
  const second = (await import(new URL('../dist/router/index.js?copy=extend-test', import.meta.url).href)).default
  assert.notEqual(second, router)
  try {
    router.extend({ toOrderDetail: (id) => router.to('/pages/order/detail', { id }) })
    assert.equal(typeof second.toOrderDetail, 'function', '副本 A 注册的业务方法副本 B 也要能读到')
    second.extend({ toAuth: () => router.to('/pages/auth/index') })
    assert.equal(typeof router.toAuth, 'function', '副本 B 注册的业务方法副本 A 也要能读到')
    assert.equal(Object.hasOwn(router, 'toAuth'), true)
    resetKitForTests()
    assert.equal(router.toOrderDetail, undefined)
    assert.equal(second.toOrderDetail, undefined, '复位后另一个副本的扩展方法也不能残留')
    assert.equal(second.toAuth, undefined)
  } finally {
    resetKitForTests()
  }
})

test('extend()：业务方法可用、禁止覆盖核心方法、复位后不残留', async () => {
  resetKitForTests()
  const { calls } = setup()
  router.extend({ toOrderDetail: (id) => router.to('/pages/order/detail', { id }) })
  assertOk(await router.toOrderDetail('42'))
  assert.deepEqual(calls[0], ['navigateTo', '/pages/order/detail?id=42'])
  assert.throws(() => router.extend({ to: () => false }), /不允许覆盖/)
  resetKitForTests()
  assert.equal(router.toOrderDetail, undefined)
})

test('extend()：拒绝 __proto__ / constructor / prototype 且不污染原型', () => {
  resetKitForTests()
  const before = Object.getPrototypeOf(router)
  const polluted = {}
  assert.throws(
    () => router.extend(JSON.parse('{"__proto__": {"polluted": true}}')),
    /不允许注册保留键 __proto__/,
  )
  assert.equal(({}).polluted, undefined, 'Object.prototype 不能被 __proto__ 赋值污染')
  assert.equal(polluted.polluted, undefined)
  assert.equal(Object.getPrototypeOf(router), before, 'router 自身原型不能被改写')
  assert.throws(() => router.extend({ constructor: () => false }), /不允许注册保留键 constructor/)
  assert.throws(() => router.extend({ prototype: {} }), /不允许注册保留键 prototype/)
  assert.equal('__proto__' in router, true, '__proto__ 是原型访问器，不是可注册方法')
  assert.equal(Object.hasOwn(router, '__proto__'), false)
  resetKitForTests()
})

test('meta 传给前后置钩子，且不进 URL、不进目标页参数', async () => {
  resetKitForTests()
  const h = setup()
  const metas = []
  router.beforeEach((ctx) => { metas.push(['before', ctx.meta.permission]); return true })
  router.afterEach((result) => metas.push(['after', result.meta.permission]))
  const data = assertOk(await router.to('pages/b/index', { id: '42' }, { meta: { permission: 'read' } }))
  assert.deepEqual(data.meta, { permission: 'read' })
  assert.deepEqual(metas, [['before', 'read'], ['after', 'read']])
  assert.deepEqual(h.calls[0], ['navigateTo', '/pages/b/index?id=42'])

  metas.length = 0
  assertOk(await router.reLaunch('pages/a/index', undefined, { meta: { permission: 'launch' } }))
  assert.deepEqual(metas, [['before', 'launch'], ['after', 'launch']])

  resetKitForTests()
  const h2 = setup()
  const empty = []
  router.beforeEach((ctx) => {
    ctx.meta.injected = 'from-before'
    empty.push(ctx.meta.permission)
    return true
  })
  router.afterEach((result) => empty.push(result.meta.injected))
  assertOk(await router.to('pages/b/index'))
  assert.deepEqual(empty, [undefined, 'from-before'])
  assert.deepEqual(h2.calls[0], ['navigateTo', '/pages/b/index'])
})

test('meta：replace/switchTab/back 也透传，且不与 params 串键', async () => {
  resetKitForTests()
  const h = setup(['pages/a/index', 'pages/b/index'])
  const seen = []
  router.beforeEach((ctx) => { seen.push([ctx.action, ctx.meta.k, ctx.params?.id]); return true })
  router.afterEach((result) => { if (result.meta.k !== undefined) seen.push(['after', result.meta.k]) })
  assertOk(await router.replace('pages/r/index', { id: '42' }, { meta: { k: 'replace' } }))
  assertOk(await router.back(1, { ret: 'ok' }, { meta: { k: 'back' } }))
  assert.deepEqual(router.consumeParams(), { ret: 'ok' })
  assertOk(await router.switchTab('pages/t/index', { id: '9' }, { meta: { k: 'tab' } }))
  assert.deepEqual(seen, [
    ['replace', 'replace', '42'], ['after', 'replace'],
    ['back', 'back', undefined], ['after', 'back'],
    ['switchTab', 'tab', '9'], ['after', 'tab'],
  ])
  assert.deepEqual(h.calls[0], ['redirectTo', '/pages/r/index?id=42'])
})

test('导航状态机：同一次跳转未 settle 时丢弃后续调用', async () => {
  resetKitForTests()
  const h = setup()
  let settle
  h.faces.navigateTo = () => new Promise((resolve) => { settle = resolve })
  const first = router.to('pages/b/index')
  assertFail(await router.to('pages/c/index'), 'busy')
  settle()
  assertOk(await first)
})

test('force 只跳过查重，仍遵守并发锁：额外传 force 也丢弃在飞调用', async () => {
  resetKitForTests()
  const h = setup()
  let settle
  h.faces.navigateTo = () => new Promise((resolve) => { settle = resolve })
  const first = router.to('/pages/b/index', undefined, { force: true })
  assertFail(await router.to('/pages/c/index'), 'busy')
  settle()
  assertOk(await first)
  assert.equal(h.calls.length, 0)
})

test('navigate()：push 与 to 等效，未命中压栈、命中回栈', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index'])
  const data = assertOk(await router.navigate({ path: 'pages/c/index', params: { id: 'a b' } }))
  assert.deepEqual(data, { action: 'push', to: 'pages/c/index', from: 'pages/b/index', meta: {} })
  assert.deepEqual(calls[0], ['navigateTo', '/pages/c/index?id=a%20b'])
  assertOk(await router.navigate({ path: '/pages/a/index', params: { ok: 1 } }))
  assert.deepEqual(calls[1], ['navigateBack', 2])
})

test('navigate()：force 在 push 分支真跳过查重', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index'])
  assertOk(await router.navigate({ path: 'pages/a/index', force: true }))
  assert.deepEqual(calls[0], ['navigateTo', '/pages/a/index'])
})

test('navigate()：replace 命中回栈更参、未命中替换栈顶', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index'])
  assertOk(await router.navigate({ action: 'replace', path: 'pages/a/index', params: { r: 1 } }))
  assert.deepEqual(calls[0], ['navigateBack', 1])
  assert.deepEqual(router.consumeParams(), { r: 1 })
  assertOk(await router.navigate({ action: 'replace', path: 'pages/z/index' }))
  assert.deepEqual(calls[1], ['redirectTo', '/pages/z/index'])
})

test('navigate()：reLaunch 带参进 URL，switchTab 带参走信道且 URL 不带 query', async () => {
  resetKitForTests()
  const { calls } = setup()
  assertOk(await router.navigate({ action: 'reLaunch', path: 'pages/home/index', params: { tab: 1 } }))
  assert.deepEqual(calls[0], ['reLaunch', '/pages/home/index?tab=1'])
  assertOk(await router.navigate({ action: 'switchTab', path: 'pages/tab/index', params: { id: '7' } }))
  assert.deepEqual(calls[1], ['switchTab', '/pages/tab/index'])
})

test('navigate()：back 按 delta 回退并经参数信道送参', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  const data = assertOk(await router.navigate({ action: 'back', delta: 2, params: { refresh: true } }))
  assert.deepEqual(data, { action: 'back', to: 'pages/a/index', from: 'pages/c/index', meta: {} })
  assert.deepEqual(calls[0], ['navigateBack', 2])
  assert.deepEqual(router.consumeParams(), { refresh: true })
})

test('navigate()：force 只对 push / replace 生效，back / switchTab / reLaunch 忽略时告警', async () => {
  resetKitForTests()
  const h = setup(['pages/a/index', 'pages/b/index'])
  const { warnings, restore } = captureRouterWarnings()
  try {
    assertOk(await router.navigate({ action: 'back', force: true }))
    assertOk(await router.navigate({ action: 'switchTab', path: 'pages/tab/index', force: true }))
    assertOk(await router.navigate({ action: 'reLaunch', path: 'pages/home/index', force: true }))
    assert.deepEqual(h.calls, [
      ['navigateBack', 1],
      ['switchTab', '/pages/tab/index'],
      ['reLaunch', '/pages/home/index'],
    ])
    assert.deepEqual(warnings.map((line) => /force 只对 push \/ replace 生效，(\w+) 已忽略/.exec(line)?.[1]), [
      'back',
      'switchTab',
      'reLaunch',
    ])
  } finally {
    restore()
  }
})

test('navigate()：配置写错当场抛 TypeError，不发平台调用、不占导航票', async () => {
  resetKitForTests()
  const { calls } = setup()
  const bad = [
    { action: 'go', path: 'pages/b/index' },
    { path: '' },
    { path: '   ' },
    { path: 'pages/b/index?id=1' },
    { action: 'back', delta: 0 },
    { action: 'back', delta: 1.5 },
    { action: 'back', delta: Number.NaN },
  ]
  for (const target of bad) {
    await assert.rejects(() => router.navigate(target), TypeError)
  }
  assert.equal(calls.length, 0)
  assertOk(await router.to('pages/b/index'))
})

test('navigate()：守卫取消与一等方法同口径', async () => {
  resetKitForTests()
  const { calls } = setup()
  router.beforeEach(() => false)
  assertFail(await router.navigate({ path: 'pages/b/index' }), 'guard')
  assert.equal(calls.length, 0)
})

test('navigate()：改跳由守卫决定，后置钩子按最终目标记账', async () => {
  resetKitForTests()
  const { calls } = setup()
  const seen = []
  router.beforeEach(() => ({ to: 'pages/r/index', mode: 'reLaunch' }))
  router.afterEach((result) => {
    seen.push([result.action, result.to, result.success])
  })
  assertOk(await router.navigate({ path: 'pages/b/index' }))
  assert.deepEqual(calls[0], ['reLaunch', '/pages/r/index'])
  assert.deepEqual(seen[0], ['push', 'pages/r/index', true])
})

test('navigate()：meta 只进钩子，不进 URL 与页面参数', async () => {
  resetKitForTests()
  const { calls } = setup()
  const seen = []
  router.afterEach((result) => {
    seen.push([result.to, result.meta.k])
  })
  await router.navigate({ path: 'pages/b/index', params: { p: 1 }, meta: { k: 'm' } })
  assert.deepEqual(calls[0], ['navigateTo', '/pages/b/index?p=1'])
  assert.deepEqual(seen[0], ['pages/b/index', 'm'])
})

test('navigate() 已登记为核心方法，extend 不能覆盖', () => {
  resetKitForTests()
  setup()
  assert.throws(() => router.extend({ navigate: () => false }), /核心方法/)
})

// ===== B8：导航状态机（守卫内再导航） =====

/** 打开路由开发态告警并捕获，离开时还原 console.warn。router.warn 默认随 reset 复位。 */
function captureRouterWarnings() {
  const warnings = []
  const original = console.warn
  setKitConfig({ runtime: { router: { warn: true } } })
  console.warn = (...args) => {
    if (String(args[0]).startsWith('[mp-taro-kit/router]')) warnings.push(args.join(' '))
  }
  return { warnings, restore: () => { console.warn = original } }
}

const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve))
  await new Promise((resolve) => setImmediate(resolve))
}

test('守卫内 await router.replace：旧调用 false、只 dispatch 一次、afterEach 只跑内层、无丢弃告警', async () => {
  resetKitForTests()
  const h = setup()
  const { warnings, restore } = captureRouterWarnings()
  try {
    const seen = []
    let first = true
    let inner
    router.beforeEach(async (ctx) => {
      seen.push(['before', ctx.to])
      if (first) {
        first = false
        inner = router.replace('/pages/login/index')
        await inner
      }
      return true
    })
    router.afterEach((result) => seen.push(['after', result.to, result.success]))

    assertFail(await router.to('/pages/order/index'), 'cancelled')
    assertOk(await inner)
    assert.deepEqual(h.calls, [['redirectTo', '/pages/login/index']])
    assert.deepEqual(seen.filter((row) => row[0] === 'before').map((row) => row[1]), [
      'pages/order/index', 'pages/login/index',
    ])
    assert.deepEqual(seen.filter((row) => row[0] === 'after'), [['after', 'pages/login/index', true]])
    assert.deepEqual(warnings, [], '守卫内新导航不应打「被丢弃」告警')
  } finally {
    restore()
  }
})

test('守卫内不 await 调 router.to 并返回 true：旧调用被取消，无二次 dispatch', async () => {
  resetKitForTests()
  const h = setup()
  let first = true
  let inner
  router.beforeEach(() => {
    if (first) {
      first = false
      inner = router.to('/pages/c/index')
    }
    return true
  })
  const after = []
  router.afterEach((result) => after.push(result.to))

  assertFail(await router.to('/pages/b/index'), 'cancelled')
  assertOk(await inner)
  assert.deepEqual(h.calls, [['navigateTo', '/pages/c/index']])
  assert.deepEqual(after, ['pages/c/index'])
})

test('守卫内 router.back / router.switchTab：新导航走原生动作并成功', async () => {
  resetKitForTests()
  const backH = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  let firstBack = true
  let backInner
  router.beforeEach(() => {
    if (firstBack) {
      firstBack = false
      backInner = router.back(1)
    }
    return true
  })
  assertFail(await router.to('/pages/d/index'), 'cancelled')
  assertOk(await backInner)
  assert.deepEqual(backH.calls, [['navigateBack', 1]])

  resetKitForTests()
  const tabH = setup()
  let firstTab = true
  let tabInner
  router.beforeEach(() => {
    if (firstTab) {
      firstTab = false
      tabInner = router.switchTab('/pages/tab/index')
    }
    return true
  })
  assertFail(await router.to('/pages/d/index'), 'cancelled')
  assertOk(await tabInner)
  assert.deepEqual(tabH.calls, [['switchTab', '/pages/tab/index']])
})

test('守卫内新导航重新过一遍守卫', async () => {
  resetKitForTests()
  const h = setup()
  const seen = []
  let first = true
  let inner
  router.beforeEach((ctx) => {
    seen.push(ctx.to)
    if (first) {
      first = false
      inner = router.to('/pages/c/index')
    }
    return true
  })

  assertFail(await router.to('/pages/b/index'), 'cancelled')
  assertOk(await inner)
  assert.deepEqual(seen, ['pages/b/index', 'pages/c/index'])
  assert.equal(h.calls.length, 1)
})

test('守卫内跳转嵌套 10 层上限：告警、平台 0 次调用，之后深度重置', async () => {
  resetKitForTests()
  const h = setup()
  const { warnings, restore } = captureRouterWarnings()
  try {
    let guardCount = 0
    const innerCalls = []
    const off = router.beforeEach(() => {
      guardCount++
      innerCalls.push(router.to('/pages/loop/index'))
      return true
    })

    assertFail(await router.to('/pages/start/index'), 'cancelled')
    const innerResults = await Promise.all(innerCalls)
    const depthErrors = innerResults.filter((item) => !item.success && item.error.kind === 'depth')
    assert.equal(depthErrors.length, 1, '第 11 层那次跳转返回 depth')
    assert.match(depthErrors[0].error.message, /守卫内跳转嵌套超过上限 10 层/)
    for (const item of innerResults) {
      if (item.success) continue
      assert.ok(['cancelled', 'depth'].includes(item.error.kind), `不应出现其他失败分类：${item.error.kind}`)
    }
    assert.equal(guardCount, 10)
    assert.ok(warnings.some((w) => /守卫内跳转嵌套超过上限 10 层/.test(w)), warnings.join(' | '))
    assert.equal(h.calls.length, 0)

    off()
    router.beforeEach(() => true)
    assertOk(await router.to('/pages/after-reset/index'))
    assert.equal(h.calls.length, 1)
  } finally {
    restore()
  }
})

test('守卫等待期间外部调用取代：旧调用先返回 false，旧守卫之后 resolve 不 dispatch、不跑后置', async () => {
  resetKitForTests()
  const h = setup()
  let releaseOld
  let first = true
  router.beforeEach(() => {
    if (first) {
      first = false
      return new Promise((resolve) => { releaseOld = resolve })
    }
    return true
  })
  const after = []
  router.afterEach((result) => after.push(result.to))

  const oldCall = router.to('/pages/old/index')
  assertOk(await router.to('/pages/new/index'))
  assertFail(await oldCall, 'cancelled')
  assert.deepEqual(h.calls, [['navigateTo', '/pages/new/index']])
  assert.deepEqual(after, ['pages/new/index'])

  releaseOld('/pages/redirect/index')
  await flush()
  assert.deepEqual(h.calls, [['navigateTo', '/pages/new/index']], '旧守卫之后 resolve 不得 dispatch')
  assert.deepEqual(after, ['pages/new/index'], '旧守卫之后 resolve 不得跑后置')
})

test('守卫等待期间被取代：旧守卫之后 reject 不产生 dispatch 或未处理拒绝', async () => {
  resetKitForTests()
  const h = setup()
  let rejectOld
  let first = true
  const { warnings, restore } = captureRouterWarnings()
  const unhandled = []
  const onUnhandled = (reason) => { unhandled.push(reason) }
  process.on('unhandledRejection', onUnhandled)
  try {
    router.beforeEach(() => {
      if (first) {
        first = false
        return new Promise((_, reject) => { rejectOld = reject })
      }
      return true
    })
    const oldCall = router.to('/pages/old/index')
    assertOk(await router.to('/pages/new/index'))
    assertFail(await oldCall, 'cancelled')

    rejectOld(new Error('late guard error'))
    await flush()
    assert.deepEqual(unhandled, [])
    assert.deepEqual(h.calls, [['navigateTo', '/pages/new/index']])
    assert.ok(!warnings.some((w) => /前置守卫抛错/.test(w)), warnings.join(' | '))
  } finally {
    process.off('unhandledRejection', onUnhandled)
    restore()
  }
})

test('发送阶段并发仍丢弃：在飞期间后续跳转一律 busy 并告警', async () => {
  resetKitForTests()
  const highH = setup()
  let settleHigh
  highH.faces.navigateTo = (options) => {
    highH.calls.push(['navigateTo', options.url])
    return new Promise((resolve) => { settleHigh = resolve })
  }
  const high = router.to('/pages/b/index')
  assertFail(await router.to('/pages/low/index'), 'busy')
  settleHigh()
  assertOk(await high)
  assert.deepEqual(highH.calls, [['navigateTo', '/pages/b/index']])

  resetKitForTests()
  const secondH = setup()
  const { warnings, restore } = captureRouterWarnings()
  try {
    let settleSecond
    secondH.faces.navigateTo = (options) => {
      secondH.calls.push(['navigateTo', options.url])
      return new Promise((resolve) => { settleSecond = resolve })
    }
    const second = router.to('/pages/low/index')
    assertFail(await router.to('/pages/high/index'), 'busy')
    assert.ok(warnings.some((w) => /已有跳转在途，本次调用被丢弃/.test(w)), warnings.join(' | '))
    settleSecond()
    assertOk(await second)
    assert.deepEqual(secondH.calls, [['navigateTo', '/pages/low/index']])
  } finally {
    restore()
  }
})

test('守卫内高层导航：取代当前导航并发送', async () => {
  resetKitForTests()
  const h = setup()
  let first = true
  let inner
  router.beforeEach(() => {
    if (first) {
      first = false
      inner = router.navigate({ path: '/pages/low/index' })
    }
    return true
  })

  assertFail(await router.to('/pages/high/index'), 'cancelled')
  assertOk(await inner)
  assert.deepEqual(h.calls, [['navigateTo', '/pages/low/index']])
})

test('afterEach 内仍可导航：active 清空后才执行后置钩子', async () => {
  resetKitForTests()
  const h = setup()
  let once = true
  router.afterEach(async () => {
    if (once) {
      once = false
      assertOk(await router.to('/pages/after/index'))
    }
  })

  assertOk(await router.to('/pages/b/index'))
  assert.deepEqual(h.calls, [
    ['navigateTo', '/pages/b/index'],
    ['navigateTo', '/pages/after/index'],
  ])
})

test('navigate() 非法指令不影响守卫中的导航', async () => {
  resetKitForTests()
  const h = setup()
  let releaseGuard
  router.beforeEach(() => new Promise((resolve) => { releaseGuard = resolve }))

  const pending = router.to('/pages/b/index')
  await assert.rejects(() => router.navigate({ action: 'go', path: '/pages/x/index' }), TypeError)
  assert.equal(h.calls.length, 0)
  releaseGuard(true)
  assertOk(await pending)
  assert.equal(h.calls.length, 1)
})

test('前置守卫抛错：当前票告警、false、不 dispatch、不跑后置，且票已释放', async () => {
  resetKitForTests()
  const h = setup()
  const { warnings, restore } = captureRouterWarnings()
  try {
    const after = []
    router.afterEach(() => after.push('after'))
    const off = router.beforeEach(() => { throw new Error('sync boom') })

    const guardError = assertFail(await router.to('/pages/b/index'), 'guard')
    assert.equal(guardError.message, 'sync boom')
    assert.ok(guardError.cause instanceof Error)
    assert.equal(h.calls.length, 0)
    assert.deepEqual(after, [])
    assert.ok(warnings.some((w) => /前置守卫抛错/.test(w)), warnings.join(' | '))

    off()
    router.beforeEach(() => true)
    assertOk(await router.to('/pages/c/index'), '守卫抛错后 active 必须清空')
    assert.equal(h.calls.length, 1)
  } finally {
    restore()
  }
})

test('守卫抛错（异步 reject）：同样 false、不 dispatch、不跑后置', async () => {
  resetKitForTests()
  const h = setup()
  const { restore } = captureRouterWarnings()
  try {
    const after = []
    router.beforeEach(() => Promise.reject(new Error('async boom')))
    router.afterEach(() => after.push('after'))
    const guardError = assertFail(await router.to('/pages/b/index'), 'guard')
    assert.equal(guardError.message, 'async boom')
    assert.ok(guardError.cause instanceof Error)
    assert.equal(h.calls.length, 0)
    assert.deepEqual(after, [])
  } finally {
    restore()
  }
})

test('redirect-return 字符串形态：改目标、不重跑守卫、afterEach 一次', async () => {
  resetKitForTests()
  const h = setup()
  let runs = 0
  router.beforeEach(() => {
    runs++
    return '/pages/login/index'
  })
  const after = []
  router.afterEach((result) => after.push(result.to))

  assertOk(await router.to('/pages/order/index'))
  assert.deepEqual(h.calls, [['redirectTo', '/pages/login/index']])
  assert.equal(runs, 1)
  assert.deepEqual(after, ['pages/login/index'])
})

test('守卫内高层 reLaunch / back：统一取代当前导航', async () => {
  resetKitForTests()
  const launchH = setup()
  let firstLaunch = true
  let launchInner
  router.beforeEach(() => {
    if (firstLaunch) {
      firstLaunch = false
      launchInner = router.reLaunch('/pages/root/index')
    }
    return true
  })
  assertFail(await router.to('/pages/b/index'), 'cancelled')
  assertOk(await launchInner)
  assert.deepEqual(launchH.calls, [['reLaunch', '/pages/root/index']])

  resetKitForTests()
  const backH = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  let firstBack = true
  let backInner
  router.beforeEach(() => {
    if (firstBack) {
      firstBack = false
      backInner = router.back(1)
    }
    return true
  })
  assertFail(await router.to('/pages/d/index'), 'cancelled')
  assertOk(await backInner)
  assert.deepEqual(backH.calls, [['navigateBack', 1]])
})

test('未 configure：在 begin 之前抛，不占用导航票', async () => {
  resetKitForTests()
  await assert.rejects(() => router.to('/pages/b/index'), /configure|注入平台能力/)
  const h = setup()
  assertOk(await router.to('/pages/b/index'), '前一次抛错不能残留 active')
  assert.deepEqual(h.calls, [['navigateTo', '/pages/b/index']])
})

test('取消场景组合：外层 skipAfter / meta 不改写内层后置结果', async () => {
  resetKitForTests()
  setup()
  let first = true
  let inner
  router.beforeEach(() => {
    if (first) {
      first = false
      inner = router.to('/pages/inner/index', undefined, { meta: { k: 'inner' } })
    }
    return true
  })
  const after = []
  router.afterEach((result) => after.push([result.to, result.meta.k]))

  assertFail(await router.to('/pages/outer/index', undefined, {
    skipAfter: true, meta: { k: 'outer' },
  }), 'cancelled')
  assertOk(await inner)
  assert.deepEqual(after, [['pages/inner/index', 'inner']])
})

test('守卫链深度 9→10 正向边界：第 10 层可 dispatch（第 11 层拒绝由上限用例覆盖）', async () => {
  resetKitForTests()
  const h = setup()
  let depth = 0
  router.beforeEach(() => {
    depth++
    if (depth < 10) router.to('/pages/loop/index')
    return true
  })

  await router.to('/pages/start/index')
  assert.equal(depth, 10)
  assert.equal(h.calls.length, 1, '第 10 层必须能真正 dispatch')
  assert.deepEqual(h.calls[0], ['navigateTo', '/pages/loop/index'])
})

test('同一票重复 cancel 幂等，取消 Promise 只兑现一次哨兵', async () => {
  resetKitForTests()
  const navigation = await import('../dist/router/navigation.js')
  const begun = navigation.beginGuardedNavigation()
  assert.equal(begun.status, 'ok')
  begun.ticket.cancel()
  begun.ticket.cancel()
  assert.equal(begun.ticket.cancelled, true)
  assert.equal(await begun.ticket.cancelledPromise, navigation.CANCELLED)
  navigation.finishNavigation(begun.ticket)
})

test('跨副本单例：两份导航模块共用同一 active 票', async () => {
  resetKitForTests()
  const first = await import('../dist/router/navigation.js')
  const second = await import('../dist/router/navigation.js?copy=2')
  const begun = first.beginGuardedNavigation()
  assert.equal(begun.status, 'ok')
  const fromOtherCopy = second.beginGuardedNavigation()
  assert.equal(fromOtherCopy.status, 'ok')
  assert.equal(begun.ticket.cancelled, true, '另一副本应取消本副本的守卫票')
  assert.equal(await begun.ticket.cancelledPromise, first.CANCELLED)
  second.finishNavigation(fromOtherCopy.ticket)
})

test('测试复位取消在飞票：迟到的平台 settle 不触发下一用例的 afterEach', async () => {
  resetKitForTests()
  const first = setup()
  let settle
  first.faces.navigateTo = (options) => {
    first.calls.push(['navigateTo', options.url])
    return new Promise((resolve) => { settle = resolve })
  }

  const old = router.to('/pages/old/index')
  await flush()
  assert.equal(typeof settle, 'function', '旧调用应已进入 dispatching')

  resetKitForTests()
  const next = setup()
  const ghost = []
  router.afterEach((result) => ghost.push(result.to))

  settle()
  await old
  await flush()
  assert.deepEqual(first.calls, [['navigateTo', '/pages/old/index']])
  assert.deepEqual(next.calls, [], '旧调用不得用新 faces 再发平台调用')
  assert.deepEqual(ghost, [], '旧调用的迟到 settle 不得触发新用例的 afterEach')
})
