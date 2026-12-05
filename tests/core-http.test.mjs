import test from 'node:test'
import assert from 'node:assert/strict'
import { configure, createHttp, bearerAuth } from '../dist/core/index.js'
import { sharedLoadingSlot } from '../dist/runtime/loading-slot.js'
import { uiState } from '../dist/ui/index.js'
import { resetKitForTests } from '../dist/testing/index.js'

function mkFaces(requestImpl) {
  const calls = []
  const faces = {
    request: async (o) => { calls.push({ ...o }); return requestImpl(o, calls.length) },
    navigateTo: async (o) => calls.push({ kind: 'navigateTo', o }),
    redirectTo: async () => {}, switchTab: async () => {}, navigateBack: async () => {},
    getPageStack: () => [],
    reLaunch: async (o) => calls.push({ kind: 'reLaunch', o }),
  }
  return { faces, calls }
}

test('成功直接返回响应数据本身，不做 ok/data 包装', async () => {
  resetKitForTests()
  const payload = { rows: [1, 2], total: 2 }
  const { faces } = mkFaces(() => ({ statusCode: 200, data: payload, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const data = await api.get('/list')
  assert.equal(data, payload)
})

test('HTTP 非 2xx 抛 HttpError，带 statusCode/data/header/request', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 500, data: { message: 'boom' }, header: { 'x-req': '1' } }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(
    () => api.get('/fail'),
    (err) => {
      assert.equal(err.name, 'HttpError')
      assert.equal(err.kind, 'http')
      assert.equal(err.statusCode, 500)
      assert.deepEqual(err.data, { message: 'boom' })
      assert.deepEqual(err.header, { 'x-req': '1' })
      assert.deepEqual(err.request, { url: '/fail', method: 'GET' })
      return true
    },
  )
})

test('token 失效：重取一次并用新 token 重发，用户无感', async () => {
  resetKitForTests()
  let n = 0, authN = 0
  const { faces, calls } = mkFaces(() => {
    n++
    return { statusCode: n === 1 ? 401 : 200, data: { flag: n === 1 ? -9999 : 0 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: 'https://a.com',
    auth: {
      ensureAuth: async () => ({ authorization: `Bearer t${++authN}` }),
      isExpired: (c) => c.data?.flag === -9999,
    },
  })
  const data = await api.get('/admin/users', { params: { page: 1 } })
  assert.deepEqual(data, { flag: 0 })
  assert.equal(authN, 2)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].header.authorization, 'Bearer t1')
  assert.equal(calls[1].header.authorization, 'Bearer t2')
  assert.equal(calls[0].url, 'https://a.com/admin/users?page=1')
})

test('并发失效：single-flight 只取一次 token', async () => {
  resetKitForTests()
  let authN = 0
  const { faces, calls } = mkFaces(async () => {
    await new Promise((r) => setTimeout(r, 20))
    return { statusCode: 200, data: { flag: 0 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async () => { authN++; await new Promise((r) => setTimeout(r, 20)); return { authorization: 'Bearer t' } },
      isExpired: () => false,
    },
  })
  await Promise.all([api.get('/1'), api.get('/2'), api.get('/3')])
  assert.equal(authN, 1)
  assert.equal(calls.length, 3)
})

test('POST 失效不重发，抛业务错交 hook 处理', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: { ensureAuth: async () => ({}), isExpired: (c) => c.data?.flag === -9999 },
  })
  await assert.rejects(() => api.post('/order', { data: { a: 1 } }), (err) => err.kind === 'business')
  assert.equal(calls.length, 1)
})

test('hook 有序短路：false 后不再执行，承接方法不调用', async () => {
  resetKitForTests()
  let after = 0
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { flag: -1 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: {
      onResponse: [
        (ctx) => { if (ctx.data?.flag === -1) { ctx.faces.reLaunch({ url: '/login' }); return false } return true },
        () => { after++; return true },
      ],
    },
  })
  await assert.rejects(() => api.get('/x'), (err) => err.kind === 'hook')
  assert.equal(after, 0)
  assert.equal(calls.some((c) => c.kind === 'reLaunch'), true)
})

test('hook 改 ctx.data 传给下游并作为返回值', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { rows: [1] }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: {
      onResponse: [
        (ctx) => { ctx.data = { ...ctx.data, list: ctx.data.rows }; return true },
        (ctx) => { assert.deepEqual(ctx.data.list, [1]); return true },
      ],
    },
  })
  assert.deepEqual(await api.get('/x'), { rows: [1], list: [1] })
})

test('内置 bearerAuth 助手组装 header', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: bearerAuth(() => 'abc', (c) => c.statusCode === 401),
  })
  assert.equal(await api.get('/x'), 1)
  assert.equal(calls[0].header.authorization, 'Bearer abc')
})

test('onError：网络失败时执行，抛错不影响结果', async () => {
  resetKitForTests()
  let errors = 0
  const { faces } = mkFaces(async () => { throw new Error('offline') })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { onError: [() => { errors++; return true }, () => { throw new Error('hook boom') }] },
  })
  await assert.rejects(() => api.get('/x'), (err) => err.kind === 'network')
  assert.equal(errors, 1)
})

test('平台超时归一为 timeout 类失败，超时时长透传给平台', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(async () => { throw new Error('request:fail timeout') })
  configure(faces)
  const api = createHttp({ baseURL: '', timeout: 3000 })
  await assert.rejects(() => api.get('/slow'), (err) => err.kind === 'timeout')
  assert.equal(calls[0].timeout, 3000)
})

test('hook 抛错归一为 hook 类失败并抛出', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { onResponse: [() => { throw new Error('boom') }] },
  })
  await assert.rejects(() => api.get('/x'), (err) => err.kind === 'hook')
})

test('平台取消异常归一为 cancelled', async () => {
  resetKitForTests()
  const { faces } = mkFaces(async () => { throw new Error('Request aborted') })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.get('/x'), (err) => err.kind === 'cancelled')
})

test('retryOnAuth:false 显式关闭重发', async () => {
  resetKitForTests()
  let authN = 0, calls = 0
  const { faces } = mkFaces(() => { calls++; return { statusCode: 200, data: { flag: -9999 }, header: {} } })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: { ensureAuth: async () => { authN++; return {} }, isExpired: (c) => c.data?.flag === -9999 },
  })
  await assert.rejects(() => api.get('/x', { retryOnAuth: false }), (err) => err.kind === 'business')
  assert.equal(authN, 1)
  assert.equal(calls, 1)
})

test('loading 开关默认关闭：请求全程不动全局等待计数', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(uiState().loading.getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  await createHttp({ baseURL: '' }).get('/x')
  assert.deepEqual(seen, [0], '默认关闭时请求期间不该点亮 loading')
  assert.equal(uiState().loading.getSnapshot().active, false)
})

test('loading 开关打开：请求前 +1、结束 −1，核心与 UI 共用同一份槽', async () => {
  resetKitForTests()
  assert.equal(sharedLoadingSlot(), uiState().loading, 'core 与 ui 必须读同一份 loading 槽')
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(uiState().loading.getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '', loading: true })
  await api.get('/x')
  assert.deepEqual(seen, [1], '请求发出时应有且只有一个等待句柄')
  assert.equal(uiState().loading.getSnapshot().active, false, '请求结束必须归零')
})

test('loading 开关：并发各持一个句柄，关一个不误关另一个', async () => {
  resetKitForTests()
  const releases = []
  const { faces } = mkFaces(() => new Promise((resolve) => {
    releases.push(() => resolve({ statusCode: 200, data: {}, header: {} }))
  }))
  configure(faces)
  const api = createHttp({ baseURL: '', loading: true })
  const first = api.get('/a')
  const second = api.get('/b')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(uiState().loading.getSnapshot().count, 2, '并发期间两个句柄必须同时在册')
  releases[0]()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(uiState().loading.getSnapshot().count, 1, '关一个不能把别人的一起关掉')
  releases[1]()
  await Promise.allSettled([first, second])
  assert.equal(uiState().loading.getSnapshot().active, false, '全部结束必须归零')
})

test('loading 开关：失败路径也归零', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 500, data: {}, header: {} }))
  configure(faces)
  await assert.rejects(() => createHttp({ baseURL: '', loading: true }).get('/x'))
  assert.equal(uiState().loading.getSnapshot().active, false, '失败路径也必须归零')
})

test('loading 开关是实例级：打开的那个不影响默认实例', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(uiState().loading.getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  await createHttp({ baseURL: '', loading: true }).get('/a')
  seen.length = 0
  await createHttp({ baseURL: '' }).get('/b')
  assert.deepEqual(seen, [0], '默认实例不该被另一个实例的开关带上')
})
