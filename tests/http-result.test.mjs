import test from 'node:test'
import assert from 'node:assert/strict'
import platform from '../dist/platform/index.js'
const { configure } = platform
import http from '../dist/http/index.js'
const { createHttp, bearerAuth, HttpError } = http
import { resetKitForTests } from '../dist/testing/index.js'

function mkFaces(requestImpl) {
  const calls = []
  const faces = {
    request: async (o) => { calls.push({ ...o }); return requestImpl(o, calls.length) },
    navigateTo: async () => {}, redirectTo: async () => {}, switchTab: async () => {},
    navigateBack: async () => {}, getPageStack: () => [], reLaunch: async () => {},
  }
  return { faces, calls }
}

function mkUploadFaces(impl) {
  const calls = []
  const faces = {
    request: async () => ({ statusCode: 200, data: {}, header: {} }),
    navigateTo: async () => {}, redirectTo: async () => {}, switchTab: async () => {},
    navigateBack: async () => {}, getPageStack: () => [], reLaunch: async () => {},
    upload: (options) => {
      calls.push(options)
      return {
        task: { abort: () => {}, onProgressUpdate: () => {} },
        response: impl(options),
      }
    },
  }
  return { faces, calls }
}

test('createHttp：2xx 返回 success 对象，data 为响应体', async () => {
  resetKitForTests()
  const payload = { rows: [1, 2], total: 2 }
  const { faces } = mkFaces(() => ({ statusCode: 200, data: payload, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const result = await api.get('/list')
  assert.equal(result.success, true)
  assert.equal(result.data, payload)
  assert.deepEqual(result.error, { kind: '', message: '' })
})

test('createHttp：HTTP 非 2xx 返回 http 失败，code 为状态码，cause 保留 HttpError', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 500, data: { message: 'boom' }, header: { 'x-req': '1' } }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const result = await api.get('/fail')
  assert.equal(result.success, false)
  assert.equal(result.data, undefined)
  assert.equal(result.error.kind, 'http')
  assert.equal(result.error.code, 500)
  assert.equal(result.error.message, 'HTTP 500')
  assert.deepEqual(result.error.detail, { message: 'boom' })
  assert.ok(result.error.cause instanceof HttpError)
  assert.equal(result.error.cause.statusCode, 500)
})

test('createHttp：网络失败与超时返回对应 kind，且不写 code: 0', async () => {
  resetKitForTests()
  const timeoutFaces = mkFaces(async () => { throw new Error('request:fail timeout') })
  configure(timeoutFaces.faces)
  const timeout = await createHttp({ baseURL: '', timeout: 3000 }).get('/slow')
  assert.equal(timeout.success, false)
  assert.equal(timeout.error.kind, 'timeout')
  assert.equal(timeout.error.code, undefined)

  const networkFaces = mkFaces(async () => { throw new Error('request:fail network') })
  configure(networkFaces.faces)
  const network = await createHttp({ baseURL: '' }).get('/x')
  assert.equal(network.success, false)
  assert.equal(network.error.kind, 'network')
  assert.equal(network.error.code, undefined)
})

test('createHttp：取消归一为 cancelled', async () => {
  resetKitForTests()
  const { faces } = mkFaces(async () => { throw new Error('Request aborted') })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const result = await api.get('/x')
  assert.equal(result.success, false)
  assert.equal(result.error.kind, 'cancelled')
  assert.equal(result.error.code, undefined)
})

test('createHttp：鉴权失败返回 auth 与状态码，不抛出', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 401, data: { message: 'no' }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', auth: bearerAuth(() => 'tok') })
  const result = await api.post('/order', { data: { a: 1 } })
  assert.equal(result.success, false)
  assert.equal(result.error.kind, 'auth')
  assert.equal(result.error.code, 401)
  assert.ok(result.error.cause instanceof HttpError)
  assert.equal(result.error.cause.reason, 'refresh-failed', '同凭证刷新失败在 cause.reason 里标准化')
})

test('createHttp：只刷新不重发返回 auth + token-refreshed，reason 挂在 cause 上', async () => {
  resetKitForTests()
  let tokenN = 0
  const { faces, calls } = mkFaces(() => ({ statusCode: 401, data: { message: 'expired' }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', auth: bearerAuth(() => `tok${++tokenN}`) })
  const result = await api.post('/order', { data: { a: 1 } })
  assert.equal(result.success, false)
  assert.equal(result.error.kind, 'auth')
  assert.equal(result.error.code, 401)
  assert.ok(result.error.cause instanceof HttpError)
  assert.equal(result.error.cause.reason, 'token-refreshed')
  assert.equal(calls.length, 1)
})

test('createHttp：hook 抛出的 HttpError 原样保留 kind / message / data', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: 1 }, header: {} }))
  configure(faces)
  const business = new HttpError('business', '余额不足', { data: { id: 7 } })
  const api = createHttp({
    baseURL: '',
    hooks: { onResponse: [() => { throw business }] },
  })
  const result = await api.get('/order')
  assert.equal(result.success, false)
  assert.equal(result.error.kind, 'business')
  assert.equal(result.error.message, '余额不足')
  assert.deepEqual(result.error.detail, { id: 7 })
  assert.equal(result.error.cause, business)
  assert.equal(result.error.code, undefined)
})

test('createHttp：参数误用的 TypeError 原样抛出，不伪装成 Result 失败', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.get('/x', { cacheFor: 0 }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.post('/x', { cacheFor: 1000 }), (err) => err instanceof TypeError)
})

test('createHttp：upload 同口径返回 Result', async () => {
  resetKitForTests()
  const { faces } = mkUploadFaces(async () => ({ statusCode: 200, data: '{"url":"/a.png"}', header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const result = await api.upload('/up', { filePath: '/tmp/a.png', name: 'file' })
  assert.equal(result.success, true)
  assert.deepEqual(result.data, { url: '/a.png' })
})

test('createHttp：invalidateCache 透传到原实例', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces((_o, n) => ({ statusCode: 200, data: { n }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })

  const first = await api.get('/c', { cacheFor: 10000 })
  const cached = await api.get('/c', { cacheFor: 10000 })
  assert.equal(first.data.n, 1)
  assert.equal(cached.data.n, 1)
  assert.equal(calls.length, 1)

  api.invalidateCache('/c')
  const refreshed = await api.get('/c', { cacheFor: 10000 })
  assert.equal(refreshed.success, true)
  assert.equal(refreshed.data.n, 2)
  assert.equal(calls.length, 2)
})
