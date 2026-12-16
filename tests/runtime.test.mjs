import test from 'node:test'
import assert from 'node:assert/strict'
import { isThenable, isSuccess } from '../dist/utils/thenable.js'
import { createSingleton } from '../dist/utils/singleton.js'
import { createOverlayStack } from '../dist/overlay/overlay-stack.js'
import { createLoadingSlot } from '../dist/loading/state.js'
import { defineKitConfig, setKitConfig, getKitConfig, DEFAULT_KIT_CONFIG } from '../dist/config/kit-config.js'
import { setPageKeyProvider, currentPageKey } from '../dist/utils/page-route.js'

test('thenable：只判定，不 await、不吞错、不改原值', () => {
  const pending = Promise.resolve(1)
  assert.equal(isThenable(pending), true)
  const callableThen = {}
  Object.defineProperty(callableThen, 'then', { value: () => {} })
  assert.equal(isThenable(callableThen), true)
  const nonCallableThen = {}
  Object.defineProperty(nonCallableThen, 'then', { value: 1 })
  assert.equal(isThenable(nonCallableThen), false)
  assert.equal(isThenable(null), false)
  assert.equal(isThenable(undefined), false)
  assert.equal(isThenable('x'), false)
  assert.equal(isSuccess(true), true)
  assert.equal(isSuccess(undefined), true)
  assert.equal(isSuccess(0), true)
  assert.equal(isSuccess(null), true)
  assert.equal(isSuccess(false), false)
})

test('singleton：同 key 懒建一次，不同 key 互不干扰', () => {
  let calls = 0
  const first = createSingleton('test-runtime/singleton-a', () => {
    calls += 1
    return { tag: 'a' }
  })
  const second = createSingleton('test-runtime/singleton-a', () => {
    calls += 1
    return { tag: 'other' }
  })
  assert.equal(calls, 1)
  assert.equal(first, second)
  const other = createSingleton('test-runtime/singleton-b', () => ({ tag: 'b' }))
  assert.notEqual(first, other)
})

test('runtime 单点出口：配置契约与页面身份 provider 可直接用', () => {
  const patch = defineKitConfig({ runtime: { dialog: { confirmText: '确定' } } })
  assert.deepEqual(patch, { runtime: { dialog: { confirmText: '确定' } } })
  assert.ok(getKitConfig().runtime && getKitConfig().window)
  assert.ok(DEFAULT_KIT_CONFIG.runtime && DEFAULT_KIT_CONFIG.window)
  assert.equal(typeof setKitConfig, 'function')
  assert.equal(currentPageKey(), '')
  setPageKeyProvider(() => 'pages/index/index')
  assert.equal(currentPageKey(), 'pages/index/index')
  setPageKeyProvider(() => '')
  assert.equal(currentPageKey(), '')
})

test('singleton + stack：两个副本拿到同一份栈', () => {
  const first = createSingleton('test-runtime/overlay-stack', () => createOverlayStack())
  first.push('共享条目')
  const second = createSingleton('test-runtime/overlay-stack', () => createOverlayStack())
  assert.equal(first, second)
  assert.equal(second.getSnapshot().length, 1)
})

test('跨副本工厂各建独立实例：自增 id 不被各自模块计数器撞掉', async () => {
  const first = await import('../dist/loading/state.js')
  const second = await import('../dist/loading/state.js?copy=factory')
  const a = first.createLoadingSlot()
  const b = second.createLoadingSlot()
  assert.notEqual(a, b, '两次工厂调用应是不同实例')
  assert.notEqual(a.getSnapshot(), b.getSnapshot(), '两个实例不该共享同一 store 快照')
  const idA = a.show()
  const idB = b.show()
  assert.equal(a.getSnapshot().count, 1)
  assert.equal(b.getSnapshot().count, 1)
  b.hide(idB)
  assert.equal(a.getSnapshot().count, 1, 'b 关闭句柄不能影响 a')
  a.hide(idA)
  assert.equal(a.getSnapshot().count, 0)
})

test('overlay-stack：push / dismiss 交还 payload，快照引用稳定', () => {
  const stack = createOverlayStack()
  const empty = stack.getSnapshot()
  const idOne = stack.push({ title: '第一条' })
  const idTwo = stack.push({ title: '第二条' })
  assert.equal(idTwo, idOne + 1)
  assert.equal(stack.getSnapshot().length, 2)
  assert.notEqual(stack.getSnapshot(), empty)
  const stable = stack.getSnapshot()
  assert.equal(stack.getSnapshot(), stable)
  assert.deepEqual(stack.dismiss(idOne), { title: '第一条' })
  assert.equal(stack.dismiss(idOne), undefined)
  assert.equal(stack.getSnapshot().length, 1)
})

test('overlay-stack：状态真变才通知，无效操作返回兜底不抛', () => {
  const stack = createOverlayStack()
  let hits = 0
  const off = stack.subscribe(() => {
    hits += 1
  })
  stack.push('x')
  assert.equal(hits, 1)
  assert.equal(stack.clear().length, 1)
  assert.equal(hits, 2)
  assert.deepEqual(stack.clear(), [])
  assert.equal(stack.dismiss(999), undefined)
  assert.equal(hits, 2)
  off()
  stack.push('y')
  assert.equal(hits, 2)
  assert.equal(stack.getSnapshot().length, 1)
})


test('loading-slot：句柄配对，重复 hide 不误关别人的', () => {
  const slot = createLoadingSlot()
  assert.deepEqual(slot.getSnapshot(), { active: false, count: 0 })
  const idOne = slot.show()
  const idTwo = slot.show()
  assert.deepEqual(slot.getSnapshot(), { active: true, count: 2 })
  assert.equal(slot.hide(idOne), true)
  assert.equal(slot.hide(idOne), false)
  assert.deepEqual(slot.getSnapshot(), { active: true, count: 1 })
  assert.equal(slot.hide(idTwo), true)
  assert.deepEqual(slot.getSnapshot(), { active: false, count: 0 })
  assert.equal(slot.hide(999), false)
})

test('loading-slot：空闲页快照共用同一对象，不随访问过的页面数缓存', () => {
  const slot = createLoadingSlot()
  const idle = slot.getScopeSnapshot('page-a')
  assert.equal(slot.getScopeSnapshot('page-b'), idle, '空闲态不能每页留一份缓存')
  const id = slot.show('page-a')
  assert.notEqual(slot.getScopeSnapshot('page-a'), idle)
  assert.equal(slot.getScopeSnapshot('page-b'), idle)
  slot.hide(id)
  assert.equal(slot.getScopeSnapshot('page-a'), idle, '回到空闲后不留缓存')
})

test('loading-slot：通知回调里必须读到新快照（归零那次不能丢）', () => {
  const slot = createLoadingSlot()
  const seen = []
  slot.subscribe(() => { seen.push(slot.getScopeSnapshot('page-a').count) })
  const id = slot.show('page-a')
  slot.hide(id)
  assert.deepEqual(seen, [1, 0], '归零通知里 getScopeSnapshot 必须返回 0，否则消费端停在加载中')
  assert.equal(slot.getScopeSnapshot('page-a').active, false)
})

test('loading-slot：计数变化才通知，快照引用在状态不变时稳定', () => {
  const slot = createLoadingSlot()
  let hits = 0
  const off = slot.subscribe(() => {
    hits += 1
  })
  const idOne = slot.show()
  assert.equal(hits, 1)
  const stable = slot.getSnapshot()
  assert.equal(slot.getSnapshot(), stable)
  slot.show()
  assert.equal(hits, 2)
  slot.hide(idOne)
  assert.equal(hits, 3)
  assert.equal(slot.hide(idOne), false)
  assert.equal(hits, 3)
  off()
})

test('setKitConfig 对 request.headers 整表覆盖：旧键不能残留', () => {
  setKitConfig({ runtime: { request: { headers: { 'x-old': '1' } } } })
  assert.deepEqual(getKitConfig().runtime.request.headers, { 'x-old': '1' })
  setKitConfig({ runtime: { request: { headers: { 'x-new': '2' } } } })
  assert.deepEqual(getKitConfig().runtime.request.headers, { 'x-new': '2' }, 'headers 必须整表替换')
  setKitConfig({ runtime: { request: { headers: {} } } })
  assert.deepEqual(getKitConfig().runtime.request.headers, {}, '空表也要真正清掉旧请求头')
})
