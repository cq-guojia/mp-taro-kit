import test from 'node:test'
import assert from 'node:assert/strict'
import { configure } from '../dist/platform/index.js'
import { buildUrl, navigateTo, router } from '../dist/router/index.js'
import { resetKitForTests } from '../dist/testing/index.js'

function routeOf(url) {
  return url.split(/[?#]/, 1)[0].replace(/^\/+/, '')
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
  assert.equal(await router.to('pages/b/index', { id: 'a b' }), true)
  assert.deepEqual(calls[0], ['navigateTo', '/pages/b/index?id=a%20b'])
  assert.deepEqual(router.stack(), ['pages/a/index', 'pages/b/index'])
  assert.equal(router.depth(), 2)
})

test('to()：命中栈内下方页回栈复用，参数按页面实例一次性消费', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  assert.equal(await router.to('/pages/a/index', { fresh: '1' }), true)
  assert.deepEqual(calls[0], ['navigateBack', 2])
  assert.equal(router.depth(), 1)
  assert.deepEqual(router.consumeParams(), { fresh: '1' })
  assert.equal(router.consumeParams(), null)
})

test('to()：命中当前页重开自身，参数走 URL 不走信道', async () => {
  resetKitForTests()
  const { calls } = setup()
  assert.equal(await router.to('pages/a/index', { v: 2 }), true)
  assert.deepEqual(calls[0], ['redirectTo', '/pages/a/index?v=2'])
  assert.equal(router.consumeParams(), null)
})

test('to(force) 跳过查重；栈满降级为替换栈顶', async () => {
  resetKitForTests()
  const forced = setup(['pages/a/index', 'pages/b/index'])
  assert.equal(await router.to('/pages/a/index', undefined, { force: true }), true)
  assert.equal(forced.calls[0][0], 'navigateTo')

  resetKitForTests()
  const full = setup(Array.from({ length: 10 }, (_, i) => `pages/p${i}/index`))
  assert.equal(await router.to('pages/new/index'), true)
  assert.equal(full.calls[0][0], 'redirectTo')
})

test('replace()：命中回栈更参，未命中替换栈顶', async () => {
  resetKitForTests()
  const hit = setup(['pages/a/index', 'pages/b/index'])
  assert.equal(await router.replace('/pages/a/index', { v: 1 }), true)
  assert.deepEqual(hit.calls[0], ['navigateBack', 1])
  assert.deepEqual(router.consumeParams(), { v: 1 })

  resetKitForTests()
  const miss = setup()
  assert.equal(await router.replace('/pages/new/index'), true)
  assert.equal(miss.calls[0][0], 'redirectTo')
})

test('back()：带参回退、超深收敛、仅剩一页拒绝，后置钩子拿到实际退到的页', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  const seen = []
  router.afterEach((result) => { seen.push(result) })
  assert.equal(await router.back(2, { ret: 'ok' }), true)
  assert.deepEqual(calls[0], ['navigateBack', 2])
  assert.deepEqual(router.consumeParams(), { ret: 'ok' })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].success, true)
  assert.equal(seen[0].to, 'pages/a/index', 'back 的 RouteResult.to 必须是实际退到的目标页（归一化纯路径，无前导斜杠）')
  assert.equal(seen[0].from, 'pages/c/index')

  resetKitForTests()
  const shallow = setup()
  assert.equal(await router.back(5), false)
  assert.equal(shallow.calls.length, 0)
})

test('switchTab()/reLaunch()：走原生动作，前者不带参', async () => {
  resetKitForTests()
  const h = setup()
  assert.equal(await router.switchTab('pages/index/index'), true)
  assert.deepEqual(h.calls[0], ['switchTab', '/pages/index/index'])
  assert.equal(await router.reLaunch('/pages/index/index', { a: 1 }), true)
  assert.deepEqual(h.calls[1], ['reLaunch', '/pages/index/index?a=1'])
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
  assert.equal(await router.to('pages/b/index'), false)
  assert.equal(cancelled.calls.length, 0)
  assert.deepEqual(seen, ['push'])

  resetKitForTests()
  const redirected = setup()
  const results = []
  router.beforeEach(() => ({ to: '/pages/login/index', mode: 'replace' }))
  router.afterEach((result) => results.push(result))
  assert.equal(await router.to('pages/order/detail'), true)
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
    assert.equal(await router.to(path), true)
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
  assert.equal(await router.to('pages/b/index', undefined, { before: () => { seen.push('call'); return true } }), true)
  assert.deepEqual(seen, ['global', 'call'])
  seen.length = 0
  assert.equal(await router.to('pages/c/index', undefined, {
    before: [
      () => { seen.push('a'); return true },
      () => { seen.push('b'); return true },
    ],
  }), true)
  assert.deepEqual(seen, ['global', 'a', 'b'])
  seen.length = 0
  assert.equal(await router.to('pages/d/index', undefined, { skipBefore: true }), true)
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
  assert.equal(await router.to('pages/b/index'), false)
  assert.equal(results.length, 1)
  assert.equal(results[0].success, false)
  assert.match(String(results[0].error), /boom/)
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
  assert.deepEqual(failed[0].meta, { k: 'v' })
})

test('extend()：业务方法可用、禁止覆盖核心方法、复位后不残留', async () => {
  resetKitForTests()
  const { calls } = setup()
  router.extend({ toOrderDetail: (id) => router.to('/pages/order/detail', { id }) })
  assert.equal(await router.toOrderDetail('42'), true)
  assert.deepEqual(calls[0], ['navigateTo', '/pages/order/detail?id=42'])
  assert.throws(() => router.extend({ to: () => false }), /不允许覆盖/)
  resetKitForTests()
  assert.equal(router.toOrderDetail, undefined)
})

test('meta 传给前后置钩子，且不进 URL、不进目标页参数', async () => {
  resetKitForTests()
  const h = setup()
  const metas = []
  router.beforeEach((ctx) => { metas.push(['before', ctx.meta.permission]); return true })
  router.afterEach((result) => metas.push(['after', result.meta.permission]))
  assert.equal(await router.to('pages/b/index', { id: '42' }, { meta: { permission: 'read' } }), true)
  assert.deepEqual(metas, [['before', 'read'], ['after', 'read']])
  assert.deepEqual(h.calls[0], ['navigateTo', '/pages/b/index?id=42'])

  metas.length = 0
  assert.equal(await router.reLaunch('pages/a/index', undefined, { meta: { permission: 'launch' } }), true)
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
  assert.equal(await router.to('pages/b/index'), true)
  assert.deepEqual(empty, [undefined, 'from-before'])
  assert.deepEqual(h2.calls[0], ['navigateTo', '/pages/b/index'])
})

test('meta：replace/switchTab/back 也透传，且不与 params 串键', async () => {
  resetKitForTests()
  const h = setup(['pages/a/index', 'pages/b/index'])
  const seen = []
  router.beforeEach((ctx) => { seen.push([ctx.action, ctx.meta.k]); return true })
  router.afterEach((result) => { if (result.meta.k !== undefined) seen.push(['after', result.meta.k]) })
  assert.equal(await router.replace('pages/r/index', { id: '42' }, { meta: { k: 'replace' } }), true)
  assert.equal(await router.back(1, { ret: 'ok' }, { meta: { k: 'back' } }), true)
  assert.deepEqual(router.consumeParams(), { ret: 'ok' })
  assert.equal(await router.switchTab('pages/t/index', { meta: { k: 'tab' } }), true)
  assert.deepEqual(seen, [
    ['replace', 'replace'], ['after', 'replace'],
    ['back', 'back'], ['after', 'back'],
    ['switchTab', 'tab'], ['after', 'tab'],
  ])
  assert.deepEqual(h.calls[0], ['redirectTo', '/pages/r/index?id=42'])
})

test('在途锁：同一次跳转未 settle 时丢弃后续调用', async () => {
  resetKitForTests()
  const h = setup()
  let settle
  h.faces.navigateTo = () => new Promise((resolve) => { settle = resolve })
  const first = router.to('pages/b/index')
  assert.equal(await router.to('pages/c/index'), false)
  settle()
  assert.equal(await first, true)
})

test('低层 navigateTo 无跳过锁开关：额外传 force 仍丢弃并发调用', async () => {
  resetKitForTests()
  const h = setup()
  let settle
  h.faces.navigateTo = () => new Promise((resolve) => { settle = resolve })
  const first = navigateTo({ url: '/pages/b/index', force: true })
  assert.equal(await navigateTo({ url: '/pages/c/index' }), false)
  settle()
  assert.equal(await first, true)
  assert.equal(h.calls.length, 0)
})

test('navigate()：push 与 to 等效，未命中压栈、命中回栈', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index'])
  assert.equal(await router.navigate({ path: 'pages/c/index', params: { id: 'a b' } }), true)
  assert.deepEqual(calls[0], ['navigateTo', '/pages/c/index?id=a%20b'])
  assert.equal(await router.navigate({ path: '/pages/a/index', params: { ok: 1 } }), true)
  assert.deepEqual(calls[1], ['navigateBack', 2])
})

test('navigate()：force 在 push 分支真跳过查重', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index'])
  assert.equal(await router.navigate({ path: 'pages/a/index', force: true }), true)
  assert.deepEqual(calls[0], ['navigateTo', '/pages/a/index'])
})

test('navigate()：replace 命中回栈更参、未命中替换栈顶', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index'])
  assert.equal(await router.navigate({ action: 'replace', path: 'pages/a/index', params: { r: 1 } }), true)
  assert.deepEqual(calls[0], ['navigateBack', 1])
  assert.deepEqual(router.consumeParams(), { r: 1 })
  assert.equal(await router.navigate({ action: 'replace', path: 'pages/z/index' }), true)
  assert.deepEqual(calls[1], ['redirectTo', '/pages/z/index'])
})

test('navigate()：reLaunch 带参进 URL，switchTab 不带参', async () => {
  resetKitForTests()
  const { calls } = setup()
  assert.equal(await router.navigate({ action: 'reLaunch', path: 'pages/home/index', params: { tab: 1 } }), true)
  assert.deepEqual(calls[0], ['reLaunch', '/pages/home/index?tab=1'])
  assert.equal(await router.navigate({ action: 'switchTab', path: 'pages/tab/index' }), true)
  assert.deepEqual(calls[1], ['switchTab', '/pages/tab/index'])
})

test('navigate()：back 按 delta 回退并经参数信道送参', async () => {
  resetKitForTests()
  const { calls } = setup(['pages/a/index', 'pages/b/index', 'pages/c/index'])
  assert.equal(await router.navigate({ action: 'back', delta: 2, params: { refresh: true } }), true)
  assert.deepEqual(calls[0], ['navigateBack', 2])
  assert.deepEqual(router.consumeParams(), { refresh: true })
})

test('navigate()：配置写错当场抛 TypeError，不发平台调用、不占在途锁', async () => {
  resetKitForTests()
  const { calls } = setup()
  const bad = [
    { action: 'go', path: 'pages/b/index' },
    { path: '' },
    { path: '   ' },
    { path: 'pages/b/index?id=1' },
    { action: 'switchTab', path: 'pages/tab/index', params: { a: 1 } },
    { action: 'back', delta: 0 },
    { action: 'back', delta: 1.5 },
    { action: 'back', delta: Number.NaN },
  ]
  for (const target of bad) {
    await assert.rejects(() => router.navigate(target), TypeError)
  }
  assert.equal(calls.length, 0)
  assert.equal(await router.to('pages/b/index'), true)
})

test('navigate()：守卫取消与一等方法同口径', async () => {
  resetKitForTests()
  const { calls } = setup()
  router.beforeEach(() => false)
  assert.equal(await router.navigate({ path: 'pages/b/index' }), false)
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
  assert.equal(await router.navigate({ path: 'pages/b/index' }), true)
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
