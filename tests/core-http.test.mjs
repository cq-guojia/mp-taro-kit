import test from 'node:test'
import assert from 'node:assert/strict'
import { configure, createHttp, bearerAuth } from '../dist/core/index.js'
import { resetKitForTests } from '../dist/testing/index.js'

function mkFaces(requestImpl) {
  const calls = []
  const faces = {
    request: async (o) => { calls.push({ ...o }); return requestImpl(o, calls.length) },
    navigateTo: async (o) => calls.push({ kind: 'navigateTo', o }),
    redirectTo: async () => {}, switchTab: async () => {}, navigateBack: async () => {},
    reLaunch: async (o) => calls.push({ kind: 'reLaunch', o }),
    login: async () => ({ code: 'x' }), scanCode: async () => ({ result: 'x' }), requestPayment: async () => {},
  }
  return { faces, calls }
}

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
  const r = await api.get('/admin/users', { params: { page: 1 } })
  assert.equal(r.ok, true)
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

test('POST 失效不重发，返回失败交 hook 处理', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: { ensureAuth: async () => ({}), isExpired: (c) => c.data?.flag === -9999 },
  })
  const r = await api.post('/order', { data: { a: 1 } })
  assert.equal(r.ok, false)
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
  const r = await api.get('/x')
  assert.equal(r.ok, false)
  assert.equal(after, 0)
  assert.equal(calls.some((c) => c.kind === 'reLaunch'), true)
})

test('hook 改 ctx.data 传给下游', async () => {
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
  const r = await api.get('/x')
  assert.deepEqual(r.data, { rows: [1], list: [1] })
})

test('内置 bearerAuth 助手组装 header', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: bearerAuth(() => 'abc', (c) => c.statusCode === 401),
  })
  await api.get('/x')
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
  const r = await api.get('/x')
  assert.equal(r.ok, false)
  assert.equal(r.errorKind, 'network')
  assert.equal(errors, 1)
})

test('hook 抛错不穿透为 reject', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { onResponse: [() => { throw new Error('boom') }] },
  })
  const r = await api.get('/x')
  assert.equal(r.ok, false)
  assert.equal(r.errorKind, 'hook')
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
  const r = await api.get('/x', { retryOnAuth: false })
  assert.equal(r.ok, false)
  assert.equal(authN, 1)
  assert.equal(calls, 1)
})
