import test from 'node:test'
import assert from 'node:assert/strict'
import platform from '../dist/platform/index.js'
const { configure } = platform
import http from '../dist/http/index.js'
const { createHttp: createHttpApi, bearerAuth, HttpError } = http
import { createHttpCache } from '../dist/http/cache.js'
import { sharedLoadingSlot } from '../dist/loading/state.js'
import { resetKitForTests } from '../dist/testing/index.js'
import { getKitConfig, setKitConfig } from '../dist/config/kit-config.js'

/**
 * 本文件验证传输内核（缓存 / 鉴权 / hooks / 去重等）的行为：
 * createHttp 现在返回 Result，这里把失败还原成 HttpError cause 供旧断言复用；
 * Result 契约本身由 tests/http-result.test.mjs 覆盖。
 */
function createHttp(options) {
  const api = createHttpApi(options)
  const unwrap = (pending) => pending.then((result) => {
    if (!result.success) throw result.error.cause ?? new Error(result.error.message)
    return result.data
  })
  return {
    ...api,
    request: (config) => unwrap(api.request(config)),
    get: (url, overrides) => unwrap(api.get(url, overrides)),
    post: (url, overrides) => unwrap(api.post(url, overrides)),
    put: (url, overrides) => unwrap(api.put(url, overrides)),
    patch: (url, overrides) => unwrap(api.patch(url, overrides)),
    remove: (url, overrides) => unwrap(api.remove(url, overrides)),
    head: (url, overrides) => unwrap(api.head(url, overrides)),
    upload: (url, overrides) => unwrap(api.upload(url, overrides)),
  }
}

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

async function withNow(value, fn) {
  const original = Date.now
  Date.now = () => value
  try {
    return await fn()
  } finally {
    Date.now = original
  }
}

test('成功返回响应数据（Result.data 解包）', async () => {
  resetKitForTests()
  const payload = { rows: [1, 2], total: 2 }
  const { faces } = mkFaces(() => ({ statusCode: 200, data: payload, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const data = await api.get('/list')
  assert.equal(data, payload)
})

test('HTTP 非 2xx 失败：error.kind=http，cause 带 statusCode/data/header/request', async () => {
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

test('POST 过期默认只刷新不重发：返回 token-refreshed', async () => {
  resetKitForTests()
  let authN = 0
  const exhaustedSeen = []
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        authN += 1
        return { authorization: hint === 'expired' ? 'Bearer fresh' : 'Bearer old' }
      },
      isExpired: (c) => {
        exhaustedSeen.push(c.auth.exhausted)
        return c.data?.flag === -9999
      },
    },
  })
  await assert.rejects(
    () => api.post('/order', { data: { a: 1 } }),
    (err) => err.kind === 'auth' && err.reason === 'token-refreshed' && err.statusCode === 200,
  )
  assert.equal(calls.length, 1, 'POST 默认不重发')
  assert.equal(authN, 2, '首发取 token + 过期刷新一次')
  assert.deepEqual(exhaustedSeen, [false], '可刷新时首次判定 exhausted 为 false')
})

test('POST 遇 401 按默认判定失效：刷新一次不重发、不通知、状态码照带', async () => {
  resetKitForTests()
  let notified = 0
  let tokenN = 0
  const { faces, calls } = mkFaces(() => ({ statusCode: 401, data: { message: 'no' }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: bearerAuth(() => `tok${++tokenN}`),
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(
    () => api.post('/order', { data: { a: 1 } }),
    (err) => err.kind === 'auth' && err.statusCode === 401 && err.request.method === 'POST'
      && err.reason === 'token-refreshed',
  )
  assert.equal(calls.length, 1, 'POST 不能重发')
  assert.equal(tokenN, 2, '过期时刷新了一次 token')
  assert.equal(notified, 0, '刷新成功不触发登录页')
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

test('onResponse 抛出的 HttpError 原样成为失败原因', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: 1, msg: '余额不足', data: { id: 7 } }, header: {} }))
  configure(faces)
  const business = new HttpError('business', '余额不足', { data: { id: 7 } })
  const api = createHttp({
    baseURL: '',
    hooks: {
      onResponse: [(ctx) => {
        ctx.data = ctx.data.data
        throw business
      }],
    },
  })
  await assert.rejects(() => api.get('/order'), (err) => {
    assert.equal(err, business, '宿主抛出的错误对象必须原样透传')
    assert.equal(err.kind, 'business')
    assert.equal(err.message, '余额不足')
    assert.deepEqual(err.data, { id: 7 })
    return true
  })
})

test('onResponse 抛普通 Error 保留 message 与 cause，并带上响应上下文', async () => {
  resetKitForTests()
  const cause = new Error('boom')
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: 1 }, header: { 'x-srv': '1' } }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { onResponse: [() => { throw cause }] },
  })
  await assert.rejects(() => api.get('/order'), (err) => {
    assert.equal(err.kind, 'hook')
    assert.equal(err.message, 'boom')
    assert.equal(err.cause, cause)
    assert.equal(err.statusCode, 200)
    assert.deepEqual(err.data, { flag: 1 })
    assert.equal(err.request.method, 'GET')
    return true
  })
})

test('onResponse 抛非 Error 值也保留原始文案', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { onResponse: [() => { throw 'oops' }] },
  })
  await assert.rejects(() => api.get('/x'), (err) => {
    assert.equal(err.kind, 'hook')
    assert.equal(err.message, 'oops')
    assert.equal(err.cause, 'oops')
    return true
  })
})

test('hook 返回非法值仍归一为 invalid-hook-return', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { onResponse: [() => 1] },
  })
  await assert.rejects(() => api.get('/x'), (err) => {
    assert.equal(err.kind, 'hook')
    assert.equal(err.message, 'invalid-hook-return')
    return true
  })
})

test('beforeRequest 抛错保留原始 message，且不发请求', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { beforeRequest: [() => { throw new Error('sign failed') }] },
  })
  await assert.rejects(() => api.get('/x'), (err) => {
    assert.equal(err.kind, 'hook')
    assert.equal(err.message, 'sign failed')
    assert.equal(err.cause.message, 'sign failed')
    return true
  })
  assert.equal(calls.length, 0, 'beforeRequest 抛错后不能发请求')
})

test('isExpired 抛错保留原始 message 与 cause', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: { ensureAuth: async () => ({}), isExpired: () => { throw new Error('bad predicate') } },
  })
  await assert.rejects(() => api.get('/x'), (err) => {
    assert.equal(err.kind, 'hook')
    assert.equal(err.message, 'bad predicate')
    assert.equal(err.cause.message, 'bad predicate')
    return true
  })
})

test('async hook 可用，返回值照常生效', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: 2, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: {
      onResponse: [async (ctx) => {
        await Promise.resolve()
        ctx.data = ctx.data * 2
        return true
      }],
    },
  })
  assert.equal(await api.get('/x'), 4)
})

test('onResponse 失败时 onError / onComplete 仍执行且不替换失败原因', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: {
      onResponse: [() => { throw new HttpError('business', '业务失败', { data: 1 }) }],
      onError: [() => { seen.push('error'); throw new Error('observer boom') }],
      onComplete: [() => { seen.push('complete') }],
    },
  })
  await assert.rejects(() => api.get('/x'), (err) => err.kind === 'business' && err.message === '业务失败')
  assert.deepEqual(seen, ['error', 'complete'])
})

test('平台取消异常归一为 cancelled', async () => {
  resetKitForTests()
  const { faces } = mkFaces(async () => { throw new Error('Request aborted') })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.get('/x'), (err) => err.kind === 'cancelled')
})

test('retryOnExpired:false 关闭重发：只刷新并返回 token-refreshed', async () => {
  resetKitForTests()
  let authN = 0, calls = 0
  const { faces } = mkFaces(() => { calls++; return { statusCode: 200, data: { flag: -9999 }, header: {} } })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        authN++
        return { authorization: hint === 'expired' ? 'Bearer fresh' : 'Bearer old' }
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
  })
  await assert.rejects(
    () => api.get('/x', { retryOnExpired: false }),
    (err) => err.kind === 'auth' && err.reason === 'token-refreshed',
  )
  assert.equal(authN, 2)
  assert.equal(calls, 1)
})

test('refreshOnExpired:false 关闭刷新：不刷新不重发，reason token-expired', async () => {
  resetKitForTests()
  let authN = 0, calls = 0, notified = 0
  const exhaustedSeen = []
  const { faces } = mkFaces(() => { calls++; return { statusCode: 200, data: { flag: -9999 }, header: {} } })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async () => { authN++; return { authorization: 'Bearer t' } },
      isExpired: (ctx) => {
        exhaustedSeen.push(ctx.auth.exhausted)
        return ctx.data?.flag === -9999
      },
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(
    () => api.get('/x', { refreshOnExpired: false }),
    (err) => err.kind === 'auth' && err.reason === 'token-expired',
  )
  assert.equal(authN, 1)
  assert.equal(calls, 1)
  assert.equal(notified, 0)
  assert.deepEqual(exhaustedSeen, [true], '关闭刷新时首轮就没有刷新机会')
})

test('loading 开关默认关闭：请求全程不动全局等待计数', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  await createHttp({ baseURL: '' }).get('/x')
  assert.deepEqual(seen, [0], '默认关闭时请求期间不该点亮 loading')
  assert.equal(sharedLoadingSlot().getSnapshot().active, false)
})

test('loading 开关打开：请求前 +1、结束 −1，核心与 UI 共用同一份槽', async () => {
  resetKitForTests()
  assert.equal(sharedLoadingSlot(), sharedLoadingSlot(), 'core 与 ui 必须读同一份 loading 槽')
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '', loading: true })
  await api.get('/x')
  assert.deepEqual(seen, [1], '请求发出时应有且只有一个等待句柄')
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '请求结束必须归零')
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
  assert.equal(sharedLoadingSlot().getSnapshot().count, 2, '并发期间两个句柄必须同时在册')
  releases[0]()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(sharedLoadingSlot().getSnapshot().count, 1, '关一个不能把别人的一起关掉')
  releases[1]()
  await Promise.allSettled([first, second])
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '全部结束必须归零')
})

test('loading 开关：失败路径也归零', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 500, data: {}, header: {} }))
  configure(faces)
  await assert.rejects(() => createHttp({ baseURL: '', loading: true }).get('/x'))
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '失败路径也必须归零')
})

test('loading 开关是实例级：打开的那个不影响默认实例', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  await createHttp({ baseURL: '', loading: true }).get('/a')
  seen.length = 0
  await createHttp({ baseURL: '' }).get('/b')
  assert.deepEqual(seen, [0], '默认实例不该被另一个实例的开关带上')
})

test('配置 runtime.http.loading 打开：未传 loading 的实例也自动计数', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  await createHttp({ baseURL: '' }).get('/x')
  assert.deepEqual(seen, [1], '配置打开后默认实例也要计数')
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '请求结束必须归零')
})

test('三级覆盖：单次 > 实例 > 配置；不传才跟随上层', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  const off = createHttp({ baseURL: '', loading: false })
  await off.get('/a')
  await off.get('/b', { loading: true })
  setKitConfig({ runtime: { http: { loading: false } } })
  const on = createHttp({ baseURL: '', loading: true })
  await on.get('/c')
  await on.get('/d', { loading: false })
  assert.deepEqual(seen, [0, 1, 1, 0], 'false 是有效覆盖值，不能被 ?? 链当成没给')
})

test('配置在实例创建之后注入也生效（模块顶层建实例的场景）', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  setKitConfig({ runtime: { http: { loading: true } } })
  await api.get('/x')
  assert.deepEqual(seen, [1], '实例先于配置注入时，请求时仍要读到最新配置')
})

test('createHttp 默认超时取 runtime.request.timeout，单次 timeout 仍可覆盖', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  setKitConfig({ runtime: { request: { timeout: 1234 } } })
  const api = createHttp({ baseURL: '' })
  await api.get('/x')
  assert.equal(calls[0].timeout, 1234, '配置里的超时必须真正进 createHttp')
  await api.get('/y', { timeout: 99 })
  assert.equal(calls[1].timeout, 99, '单次超时仍优先')
})

test('配置层 false 真落库：无覆盖请求不计数，复位回默认', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  assert.equal(getKitConfig().runtime.http.loading, true)
  setKitConfig({ runtime: { http: { loading: false } } })
  assert.equal(getKitConfig().runtime.http.loading, false)
  await createHttp({ baseURL: '' }).get('/x')
  assert.deepEqual(seen, [0], '配置层改回 false 后，无覆盖请求必须不计数')
  resetKitForTests()
  assert.equal(getKitConfig().runtime.http.loading, false, '复位必须回到库默认')
})

test('请求飞行中改配置：开关与收口共用同一次判定，不漏减', async () => {
  resetKitForTests()
  let release
  const { faces } = mkFaces(() => new Promise((resolve) => {
    release = () => resolve({ statusCode: 200, data: {}, header: {} })
  }))
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  const pending = createHttp({ baseURL: '' }).get('/x')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(sharedLoadingSlot().getSnapshot().count, 1)
  setKitConfig({ runtime: { http: { loading: false } } })
  assert.equal(sharedLoadingSlot().getSnapshot().count, 1, '飞行中改配置不能抹掉已开的句柄')
  release()
  await pending
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '请求结束仍要归零')
})

test('统一配置的 request 默认值作用于 createHttp', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  setKitConfig({ runtime: { request: { timeout: 2345, headers: { 'x-app': 'app' } } } })
  const api = createHttp({ baseURL: '' })
  await api.get('/x')
  assert.equal(calls[0].timeout, 2345, '配置里的超时必须进 createHttp')
  assert.equal(calls[0].header['x-app'], 'app', '配置里的默认头必须进 createHttp')
})

test('鉴权重发期间只持一个 loading 句柄', async () => {
  resetKitForTests()
  let n = 0
  const seen = []
  const { faces } = mkFaces(() => {
    seen.push(sharedLoadingSlot().getSnapshot().count)
    n += 1
    return { statusCode: n === 1 ? 401 : 200, data: {}, header: {} }
  })
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => (hint === 'expired' ? { authorization: 'Bearer fresh' } : {}),
      isExpired: (ctx) => ctx.statusCode === 401,
    },
  })
  await api.get('/x')
  assert.deepEqual(seen, [1, 1], '首发与重发应共用同一个句柄')
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '重发结束必须归零')
})

test('hook 短路也归零 loading', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  await assert.rejects(() => createHttp({ baseURL: '' }).get('/x', {
    hooks: { beforeRequest: [() => false] },
  }))
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, 'hook 短路不能把计数留在页面上')
})

test('configure 没显式传 timeout 时，createHttp 跟随 kit 配置的后续变化', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  setKitConfig({ runtime: { request: { timeout: 3456 } } })
  await api.get('/x')
  assert.equal(calls[0].timeout, 3456, '请求时读统一配置')
})

test('header / timeout 覆盖链：单次 > 实例 > 配置', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  setKitConfig({ runtime: { request: { headers: { 'x-app': 'app' }, timeout: 4321 } } })
  const api = createHttp({ baseURL: '', header: { 'x-instance': 'i' } })
  await api.get('/x', { header: { 'x-once': 'o' } })
  assert.equal(calls[0].header['x-app'], 'app')
  assert.equal(calls[0].header['x-instance'], 'i')
  assert.equal(calls[0].header['x-once'], 'o')
  assert.equal(calls[0].timeout, 4321)
})

test('configure 只换 faces，不重设统一配置里的请求默认值', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  setKitConfig({ runtime: { request: { timeout: 500 } } })
  configure(faces)
  configure(faces)
  await createHttp({ baseURL: '' }).get('/x')
  assert.equal(calls[0].timeout, 500, 'configure 重调不得重置统一配置')
})

test('beforeRequest 改 ctx.header 真的写进出站请求', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  await createHttp({ baseURL: '' }).get('/x', {
    hooks: { beforeRequest: [(ctx) => { ctx.header['x-hook'] = 'v' }] },
  })
  assert.equal(calls[0].header['x-hook'], 'v', '签名 / 时间戳头必须能由 beforeRequest 注入')
})

test('auth:false 不注入 token，也不触发过期重发', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 401, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', auth: { ensureAuth: async () => ({}), isExpired: () => true } })
  await assert.rejects(() => api.get('/login', { auth: false }))
  assert.equal(calls.length, 1, '登录端点不能被过期检查递归打自身')
  assert.equal(calls[0].header.authorization, undefined)
})

test('过期检查阶段 single-flight：并发 401 只刷一次 token', async () => {
  resetKitForTests()
  let authN = 0
  let n = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: n <= 2 ? 401 : 200, data: { flag: n <= 2 ? -9999 : 0 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint === 'expired') authN += 1
        await new Promise((resolve) => setTimeout(resolve, 30))
        return { authorization: hint === 'expired' ? 'Bearer fresh' : 'Bearer old' }
      },
      isExpired: (ctx) => ctx.data?.flag === -9999,
    },
  })
  await Promise.all([api.get('/1'), api.get('/2')])
  assert.equal(authN, 1, '并发过期只取一次 token')
  assert.equal(calls.length, 4, '两条请求各发一次、各重发一次')
})

test('单次 timeout:null 关闭超时', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  await createHttp({ baseURL: '' }).get('/x', { timeout: null })
  assert.equal(calls[0].timeout, undefined, 'null 是显式关闭超时，不能被默认值吞掉')
})

test('HookPatch：null 清空、函数自算最终链', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', hooks: { beforeRequest: [() => { seen.push('global') }] } })
  await api.get('/a')
  assert.deepEqual(seen, ['global'])
  await api.get('/b', { hooks: { beforeRequest: null } })
  assert.deepEqual(seen, ['global'], 'null 必须清空继承的 hook')
  await api.get('/c', { hooks: { beforeRequest: (base) => [() => { seen.push('custom') }, ...base] } })
  assert.deepEqual(seen, ['global', 'custom', 'global'], '函数形式可自算最终链')
})

test('鉴权头覆盖手配 Authorization，刷新后重发也用新 token', async () => {
  resetKitForTests()
  const tokens = ['Bearer t1', 'Bearer t2']
  let n = 0
  let authN = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: n === 1 ? 401 : 200, data: { flag: n === 1 ? -9999 : 0 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    header: { authorization: 'Bearer stale' },
    auth: {
      ensureAuth: async () => ({ authorization: tokens[authN++] }),
      isExpired: (ctx) => ctx.data?.flag === -9999,
    },
  })
  await api.get('/x')
  assert.deepEqual(calls.map((c) => c.header.authorization), ['Bearer t1', 'Bearer t2'],
    '库注入的鉴权头必须盖过手配头，刷新后重发也不能回退到旧值')
})

test('bearerAuth：scheme 可配，默认仍是 Bearer 且单空格不变', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const jwt = createHttp({ baseURL: '', auth: bearerAuth(() => 'abc', undefined, { scheme: 'jwt' }) })
  assert.equal(await jwt.get('/a'), 1)
  assert.equal(calls[0].header.authorization, 'jwt abc')

  const plain = createHttp({ baseURL: '', auth: bearerAuth(() => 'abc') })
  assert.equal(await plain.get('/b'), 1)
  assert.equal(calls[1].header.authorization, 'Bearer abc')
})

test('bearerAuth：空白 token 不发头，含换行或空字符按注入拒绝', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const blank = createHttp({ baseURL: '', auth: bearerAuth(() => '   ') })
  await blank.get('/a')
  assert.equal('authorization' in calls[0].header, false, '空白 token 不能产出带尾部空格的 "Bearer "')

  for (const token of ['a\r\nX-Evil: 1', '\r\n', '  \r\n  ', '\u0000']) {
    const injected = createHttp({ baseURL: '', auth: bearerAuth(() => token) })
    await assert.rejects(
      () => injected.get('/b'),
      (err) => err.kind === 'auth' && /换行|空字符/.test(err.message),
      `token ${JSON.stringify(token)} 必须被拒绝，不能因为看着像空白就放过`,
    )
  }
})

test('重发后仍失效：不再当成功，isExpired 看得到 refreshed，只通知一次', async () => {
  resetKitForTests()
  let authN = 0
  const notified = []
  const inspected = []
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: 'https://api.test',
    auth: {
      ensureAuth: async () => {
        authN += 1
        return { authorization: `Bearer t${authN}` }
      },
      isExpired: (ctx) => {
        inspected.push({ ...ctx.auth, attempt: ctx.request.attempt })
        return ctx.data?.flag === -9999
      },
    },
    onExhausted: (info) => notified.push(info),
  })
  await assert.rejects(
    () => api.get('/x'),
    (err) => err.kind === 'auth' && err.reason === 'still-expired',
  )
  assert.equal(calls.length, 2, '只刷新一次、只重发一次')
  assert.deepEqual(inspected, [
    { attempted: true, refreshed: false, exhausted: false, attempt: 1 },
    { attempted: true, refreshed: true, exhausted: true, attempt: 2 },
  ], 'isExpired 必须能区分首次过期与重发后再次过期，并知道最后一次机会已用掉')
  assert.equal(notified.length, 1)
  assert.equal(notified[0].reason, 'still-expired')
  assert.equal(notified[0].url, '/x', '通知里是调用方传的 url，不拼 baseURL')
  assert.equal(notified[0].method, 'GET')
})

test('并发 still-expired：刷新只取一次，通知也只发一次', async () => {
  resetKitForTests()
  let authN = 0
  let notified = 0
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async () => {
        authN += 1
        return { authorization: `Bearer t${authN}` }
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  const results = await Promise.allSettled([api.get('/a'), api.get('/b'), api.get('/c')])
  assert.equal(
    results.every((r) => r.status === 'rejected' && r.reason.kind === 'auth' && r.reason.reason === 'still-expired'),
    true,
  )
  assert.equal(authN, 2, '首轮取 token 一次、失效刷新一次')
  assert.equal(notified, 1, '三个请求同时失效只弹一次登录页')
})

test('刷新失败：并发请求只通知一次，错误类型原样带出', async () => {
  resetKitForTests()
  let notified = 0
  const cause = new Error('relogin failed')
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint === 'expired') throw cause
        return {}
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: (info) => {
      notified += 1
      assert.equal(info.reason, 'refresh-failed')
      assert.equal(['/a', '/b', '/c'].includes(info.url), true, 'url 是调用方路径，不带 baseURL')
      assert.equal(info.method, 'GET')
      assert.equal(info.statusCode, 200, '状态码取触发失效的那次响应')
      assert.equal(info.error, cause, '重取 token 的原始错误要带出来')
    },
  })
  const results = await Promise.allSettled([api.get('/a'), api.get('/b'), api.get('/c')])
  assert.equal(
    results.every((r) => r.status === 'rejected' && r.reason.kind === 'auth' && r.reason.reason === 'refresh-failed'),
    true,
  )
  assert.equal(results[0].reason.cause, cause, '原始错误必须挂在 cause 上，不能被归一化丢掉')
  assert.equal(notified, 1, '一轮失效只通知一次，三个请求不能弹三次登录页')
})

test('通知复位：会话恢复后的下一轮失效可以再次通知', async () => {
  resetKitForTests()
  let n = 0
  let notified = 0
  const { faces } = mkFaces(() => {
    n += 1
    return { statusCode: 200, data: { flag: n === 2 ? 0 : -9999 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint === 'expired') throw new Error('relogin failed')
        return { authorization: 'Bearer t' }
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(() => api.get('/a'), (err) => err.kind === 'auth')
  assert.deepEqual(await api.get('/b'), { flag: 0 }, '会话恢复：2xx 通过')
  await assert.rejects(() => api.get('/c'), (err) => err.kind === 'auth')
  assert.equal(notified, 2, '复位后新一轮失效应再次通知')
})

test('刷新只返回旧 token：按刷新失败收口，不重发且连续失效只通知一次', async () => {
  resetKitForTests()
  let notified = 0
  let calls = 0
  let authN = 0
  const { faces } = mkFaces(() => {
    calls += 1
    return { statusCode: 200, data: { flag: -9999 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      // ensureAuth 常把缓存里的旧 token 原样返回：按刷新失败收口，不能拿旧凭证重发
      ensureAuth: async () => { authN += 1; return { authorization: 'Bearer stale' } },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(() => api.get('/a'), (err) => err.kind === 'auth' && err.reason === 'refresh-failed')
  await assert.rejects(() => api.get('/b'), (err) => err.kind === 'auth' && err.reason === 'refresh-failed')
  await assert.rejects(() => api.get('/c'), (err) => err.kind === 'auth' && err.reason === 'refresh-failed')
  assert.equal(calls, 3, '旧凭证不触发重发，每请求只发一次')
  assert.equal(authN, 6, '每请求首发取一次、过期刷新一次')
  assert.equal(notified, 1, '同一死会话连续失效只能弹一次登录页')
})

test('刷新出非空头但重发失败，不算会话恢复：下一轮失效不再通知', async () => {
  resetKitForTests()
  let notified = 0
  let refreshN = 0
  const seq = [
    { statusCode: 200, data: { flag: -9999 }, header: {} },
    { statusCode: 200, data: { flag: -9999 }, header: {} },
    { statusCode: 500, data: {}, header: {} },
    { statusCode: 200, data: { flag: -9999 }, header: {} },
    { statusCode: 200, data: { flag: -9999 }, header: {} },
  ]
  let i = 0
  const { faces } = mkFaces(() => seq[i++])
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint !== 'expired') return { authorization: 'Bearer t1' }
        refreshN += 1
        if (refreshN === 1) throw new Error('relogin failed')
        return { authorization: 'Bearer t2' }
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(() => api.get('/a'), (err) => err.kind === 'auth')
  await assert.rejects(() => api.get('/b'), (err) => err.kind === 'http' && err.statusCode === 500)
  await assert.rejects(() => api.get('/c'), (err) => err.kind === 'auth')
  assert.equal(refreshN, 3, '每次失效都尝试刷新')
  assert.equal(notified, 1, '重发 500 不是会话恢复证据，不能复位通知')
})

test('刷新返回空头：按刷新失败收口，不重发且不沿用旧 token', async () => {
  resetKitForTests()
  let notified = 0
  const calls = []
  const { faces } = mkFaces((options) => {
    calls.push(options)
    return { statusCode: 200, data: { flag: -9999 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => (hint === 'expired' ? {} : { authorization: 'Bearer old' }),
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(
    () => api.get('/x'),
    (err) => err.kind === 'auth' && err.reason === 'refresh-failed',
  )
  assert.equal(calls.length, 1, '空头按刷新失败处理，不重发')
  assert.equal(calls[0].header.authorization, 'Bearer old')
  assert.equal(notified, 1)
})

test('只刷新不重发不构成会话恢复：后续失效不再通知', async () => {
  resetKitForTests()
  let notified = 0
  let refreshN = 0
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint !== 'expired') return { authorization: 'Bearer old' }
        refreshN += 1
        if (refreshN === 1) throw new Error('relogin failed')
        return { authorization: 'Bearer fresh' }
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(() => api.get('/a'), (err) => err.kind === 'auth' && err.reason === 'refresh-failed')
  await assert.rejects(
    () => api.post('/b', { data: { x: 1 } }),
    (err) => err.kind === 'auth' && err.reason === 'token-refreshed',
  )
  await assert.rejects(() => api.get('/c'), (err) => err.kind === 'auth' && err.reason === 'still-expired')
  assert.equal(notified, 1, '只有刷新失败那轮通知；只刷新不重发与重发仍失效不能再次通知')
})

function mkUploadFaces(impl) {
  const calls = []
  const faces = {
    request: async (options) => { calls.push({ kind: 'request', ...options }); return { statusCode: 200, data: {}, header: {} } },
    navigateTo: async () => {}, redirectTo: async () => {}, switchTab: async () => {},
    navigateBack: async () => {}, getPageStack: () => [], reLaunch: async () => {},
    upload: (options) => {
      calls.push(options)
      const listeners = []
      return {
        task: {
          abort: () => calls.push({ kind: 'abort' }),
          onProgressUpdate: (listener) => listeners.push(listener),
        },
        response: impl(options, listeners),
      }
    },
  }
  return { faces, calls }
}

test('upload：复用鉴权、hooks 与字段，默认解析 JSON，进度回调可用', async () => {
  resetKitForTests()
  let listeners = []
  const { faces, calls } = mkUploadFaces(async (_options, ls) => {
    listeners = ls
    return { statusCode: 200, data: '{"url":"/a.png"}', header: {} }
  })
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  const api = createHttp({
    baseURL: 'https://a.com',
    auth: bearerAuth(() => 'tok'),
    hooks: { beforeRequest: [(ctx) => { ctx.header['x-sign'] = '1'; return true }] },
  })
  const seen = []
  const data = await api.upload('/up', {
    filePath: '/tmp/a.png',
    name: 'file',
    formData: { kind: 'avatar' },
    params: { from: 'demo' },
    onProgress: (p) => seen.push(p.progress),
  })
  assert.deepEqual(data, { url: '/a.png' })
  assert.equal(calls[0].url, 'https://a.com/up?from=demo')
  assert.equal(calls[0].name, 'file')
  assert.equal(calls[0].filePath, '/tmp/a.png')
  assert.equal(calls[0].header.authorization, 'Bearer tok', '上传必须带鉴权头')
  assert.equal(calls[0].header['x-sign'], '1', '上传与请求共用 hooks')
  assert.deepEqual(calls[0].formData, { kind: 'avatar' })
  assert.equal(calls[0].timeout, undefined, '上传不吃请求默认超时')
  listeners[0]({ progress: 50, totalBytesSent: 5, totalBytesExpectedToSend: 10 })
  assert.deepEqual(seen, [50])
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '上传结束必须归零计数')
})

test('upload：dataType:text 原样返回字符串', async () => {
  resetKitForTests()
  const { faces } = mkUploadFaces(async () => ({ statusCode: 200, data: '{"a":1}', header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  assert.equal(await api.upload('/up', { filePath: '/a', name: 'f', dataType: 'text' }), '{"a":1}')
})

test('upload：过期默认只刷新一次、不重发，返回 token-refreshed', async () => {
  resetKitForTests()
  let authN = 0
  let notified = 0
  const { faces, calls } = mkUploadFaces(async () => ({ statusCode: 401, data: 'denied', header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        authN += 1
        return { authorization: hint === 'expired' ? 'Bearer fresh' : 'Bearer old' }
      },
      isExpired: () => false,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(
    () => api.upload('/up', { filePath: '/a', name: 'f' }),
    (err) => err.kind === 'auth' && err.statusCode === 401 && err.request.method === 'POST'
      && err.reason === 'token-refreshed',
  )
  assert.equal(calls.length, 1, '上传不能自动重发')
  assert.equal(authN, 2, '首发鉴权 + 过期刷新一次')
  assert.equal(notified, 0, '刷新成功不触发登录页')
})

test('upload：name / filePath 必填，faces 缺 upload 时报明确错误', async () => {
  resetKitForTests()
  const { faces } = mkUploadFaces(async () => ({ statusCode: 200, data: '', header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.upload('/up', { filePath: '/a', name: '' }), /name/)
  await assert.rejects(() => api.upload('/up', { filePath: '', name: 'f' }), /filePath/)
  await assert.rejects(() => api.upload('/up', { filePath: '/a' }), /name/)
  await assert.rejects(() => api.upload('/up', { name: 'f' }), /filePath/)

  configure(mkFaces(() => ({ statusCode: 200, data: {}, header: {} })).faces)
  await assert.rejects(() => api.upload('/up', { filePath: '/a', name: 'f' }), /upload/)
})

test('upload 不继承三层请求默认超时，自己的 timeout 照常透传', async () => {
  resetKitForTests()
  setKitConfig({ runtime: { request: { timeout: 4321 } } })
  const { faces, calls } = mkUploadFaces(async () => ({ statusCode: 200, data: '', header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', timeout: 6666 })
  await api.upload('/up', { filePath: '/a', name: 'f' })
  assert.equal(calls[0].timeout, undefined, '上传默认不吃实例 / configure / 配置真源的请求超时')
  await api.upload('/up', { filePath: '/a', name: 'f', timeout: 777 })
  assert.equal(calls[1].timeout, 777, 'upload 自己传的 timeout 要透传')
})

test('upload：未配 auth 时 401 是普通 HTTP 错，与 request 同口径', async () => {
  resetKitForTests()
  const { faces } = mkUploadFaces(async () => ({ statusCode: 401, data: 'denied', header: {} }))
  configure(faces)
  await assert.rejects(
    () => createHttp({ baseURL: '' }).upload('/up', { filePath: '/a', name: 'f' }),
    (err) => err.kind === 'http' && err.statusCode === 401,
  )
})

test('upload：signal 原样交给平台层，取消后归 cancelled 且计数归零', async () => {
  resetKitForTests()
  const controller = new AbortController()
  const { faces, calls } = mkUploadFaces((options) => new Promise((_, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('upload aborted')))
  }))
  configure(faces)
  setKitConfig({ runtime: { http: { loading: true } } })
  const pending = createHttp({ baseURL: '' }).upload('/up', { filePath: '/a', name: 'f', signal: controller.signal })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(sharedLoadingSlot().getSnapshot().count, 1)
  assert.equal(calls[0].signal, controller.signal, 'signal 必须原样进 faces.upload')
  controller.abort()
  await assert.rejects(() => pending, (err) => err.kind === 'cancelled')
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '取消也要把计数归零')
})

test('公共请求（auth:none）的 2xx 不能复位失效通知', async () => {
  resetKitForTests()
  let notified = 0
  const { faces } = mkFaces((options) => (options.url === '/public'
    ? { statusCode: 200, data: {}, header: {} }
    : { statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint === 'expired') throw new Error('relogin failed')
        return {}
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(() => api.get('/admin'), (err) => err.kind === 'auth')
  await api.get('/public', { auth: false })
  await assert.rejects(() => api.get('/admin2'), (err) => err.kind === 'auth')
  assert.equal(notified, 1, '公共请求成功不代表会话恢复，不能复位通知')
})

test('空 token 的 2xx 也不能复位失效通知', async () => {
  resetKitForTests()
  let notified = 0
  const { faces } = mkFaces((options) => (options.url === '/public'
    ? { statusCode: 200, data: {}, header: {} }
    : { statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      // 配了 auth 但没 token：ensureAuth 返回空头，2xx 不构成会话证据
      ensureAuth: async (hint) => {
        if (hint === 'expired') throw new Error('relogin failed')
        return {}
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(() => api.get('/admin'), (err) => err.kind === 'auth')
  await api.get('/public')
  await assert.rejects(() => api.get('/admin2'), (err) => err.kind === 'auth')
  assert.equal(notified, 1, '没发出鉴权头的成功不能清失效标记')
})

test('带鉴权头的 upload 2xx 算会话恢复，会复位失效通知', async () => {
  resetKitForTests()
  let notified = 0
  const { faces } = mkUploadFaces(async () => ({ statusCode: 200, data: '{"ok":1}', header: {} }))
  faces.request = async (options) => (options.url === '/admin'
    ? { statusCode: 200, data: { flag: -9999 }, header: {} }
    : { statusCode: 200, data: {}, header: {} })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: bearerAuth(() => 'tok', (ctx) => ctx.data?.flag === -9999),
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(() => api.get('/admin'), (err) => err.kind === 'auth')
  await api.upload('/up', { filePath: '/a', name: 'f' })
  await assert.rejects(() => api.get('/admin'), (err) => err.kind === 'auth')
  assert.equal(notified, 2, '带鉴权头的 2xx 说明会话可用，下一轮失效可以再通知')
})

test('upload 的 isExpired 看到最终返回体：默认已解析，dataType:text 为字符串', async () => {
  resetKitForTests()
  const shapes = []
  const { faces } = mkUploadFaces(async () => ({ statusCode: 200, data: '{"code":401}', header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async () => ({ authorization: 'Bearer t' }),
      isExpired: (ctx) => {
        shapes.push(typeof ctx.data)
        return ctx.data?.code === 401
      },
    },
  })
  await assert.rejects(() => api.upload('/up', { filePath: '/a', name: 'f' }), (err) => err.kind === 'auth')
  assert.equal(await api.upload('/up', { filePath: '/a', name: 'f', dataType: 'text' }), '{"code":401}')
  assert.deepEqual(shapes, ['object', 'string'], '对象式 isExpired 只覆盖默认解析形态，text 模式要自己解析')
})

test('upload：async onProgress 抛错不中断上传，也不产生未处理拒绝', async () => {
  resetKitForTests()
  const leaked = []
  const onLeak = (reason) => leaked.push(reason)
  process.on('unhandledRejection', onLeak)
  try {
    let listeners = []
    const { faces } = mkUploadFaces(async (_options, ls) => {
      listeners = ls
      return { statusCode: 200, data: '{"ok":1}', header: {} }
    })
    configure(faces)
    const api = createHttp({ baseURL: '' })
    const data = await api.upload('/up', {
      filePath: '/a',
      name: 'f',
      onProgress: async () => { throw new Error('progress boom') },
    })
    listeners[0]({ progress: 10, totalBytesSent: 1, totalBytesExpectedToSend: 10 })
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.deepEqual(data, { ok: 1 })
    assert.deepEqual(leaked, [], '进度回调自己的 reject 必须被吞掉')
  } finally {
    process.off('unhandledRejection', onLeak)
  }
})

test('bearerAuth：header 可配（统一小写）、scheme 空串只放 token、token 为 null 不发头', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: 1, header: {} }))
  configure(faces)
  const custom = createHttp({ baseURL: '', auth: bearerAuth(() => 'abc', undefined, { header: 'X-Token', scheme: '' }) })
  await custom.get('/a')
  assert.equal(calls[0].header['x-token'], 'abc')
  assert.equal('authorization' in calls[0].header, false)

  const empty = createHttp({ baseURL: '', auth: bearerAuth(() => null) })
  await empty.get('/b')
  assert.equal('authorization' in calls[1].header, false)
})

test('onExhausted 写成 async 抛错不产生未处理拒绝', async () => {
  resetKitForTests()
  const leaked = []
  const onLeak = (reason) => leaked.push(reason)
  process.on('unhandledRejection', onLeak)
  try {
    const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
    configure(faces)
    const api = createHttp({
      baseURL: '',
      auth: {
        ensureAuth: async (hint) => {
          if (hint === 'expired') throw new Error('relogin failed')
          return {}
        },
        isExpired: (c) => c.data?.flag === -9999,
      },
      onExhausted: async () => { throw new Error('notify boom') },
    })
    await assert.rejects(() => api.get('/x'), (err) => err.kind === 'auth')
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.deepEqual(leaked, [], '通知回调自己的 reject 必须被吞掉')
  } finally {
    process.off('unhandledRejection', onLeak)
  }
})

test('onExhausted 同步抛错不影响请求本身的失败类型', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { flag: -9999 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint === 'expired') throw new Error('relogin failed')
        return { authorization: 'Bearer t' }
      },
      isExpired: (c) => c.data?.flag === -9999,
    },
    onExhausted: () => { throw new Error('notify boom') },
  })
  await assert.rejects(() => api.get('/x'), (err) => err.kind === 'auth' && err.cause.message === 'relogin failed')
})

// ---------- 平台缓存透传 / 并发去重 ----------

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/** 手动放行的平台替身：每个调用登记一个 release，便于确定「在飞」窗口。 */
function deferredFaces() {
  const releases = []
  const { faces, calls } = mkFaces(() => new Promise((resolve) => {
    releases.push(() => resolve({ statusCode: 200, data: { n: calls.length }, header: {} }))
  }))
  return { faces, calls, releases }
}

/** 首发可控在飞、后续立即返回：验证失败时也不会因为没放行第二次请求而挂住。 */
function firstDeferredFaces() {
  const releases = []
  let index = 0
  const { faces, calls } = mkFaces(() => {
    const n = ++index
    if (n !== 1) return { statusCode: 200, data: { n }, header: {} }
    return new Promise((resolve) => {
      releases.push(() => resolve({ statusCode: 200, data: { n }, header: {} }))
    })
  })
  return { faces, calls, releases }
}

test('enableCache 原样透传给平台，不传就保持平台默认', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/cached', { enableCache: true })
  assert.equal(calls[0].enableCache, true)
  await api.get('/plain')
  assert.equal(calls[1].enableCache, undefined, '默认不该替平台做决定')
})

test('并发去重：同 key 的 GET 在飞时只发一次，两个调用方共享同一份响应', async () => {
  resetKitForTests()
  const { faces, calls, releases } = deferredFaces()
  configure(faces)
  const api = createHttp({ baseURL: '', loading: true })
  const first = api.get('/same')
  const second = api.get('/same')
  await tick()
  assert.equal(calls.length, 1, '在飞期间只能发一次')
  assert.equal(sharedLoadingSlot().getSnapshot().count, 2, '两个调用方各自计数，不能少一个')
  releases[0]()
  const [a, b] = await Promise.all([first, second])
  assert.equal(a, b, '共享同一个响应对象')
  assert.deepEqual(a, { n: 1 })
  assert.equal(sharedLoadingSlot().getSnapshot().active, false)
})

test('并发去重只合并「在飞」，settle 后同 key 重新发（不是缓存）', async () => {
  resetKitForTests()
  const { faces, calls, releases } = deferredFaces()
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const first = api.get('/same')
  await tick()
  releases[0]()
  await first
  const second = api.get('/same')
  await tick()
  assert.equal(calls.length, 2, '落地后必须重新发')
  releases[1]()
  await second
})

test('去重键区分参数 / 请求头 / 方法', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await Promise.all([
    api.get('/list', { params: { page: 1 } }),
    api.get('/list', { params: { page: 2 } }),
  ])
  assert.equal(calls.length, 2, '参数不同不能合并')
  await Promise.all([
    api.get('/who', { header: { 'x-user': 'a' } }),
    api.get('/who', { header: { 'x-user': 'b' } }),
  ])
  assert.equal(calls.length, 4, '请求头不同不能合并')
  await Promise.all([api.post('/order', { data: { a: 1 } }), api.post('/order', { data: { a: 1 } })])
  assert.equal(calls.length, 6, 'POST 是两次意图，不能合并')
})

test('去重键对对象键序稳定：同内容不同键序仍合并', async () => {
  resetKitForTests()
  const { faces, calls, releases } = deferredFaces()
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const first = api.get('/stable', { data: { a: 1, b: [2, 3] } })
  const second = api.get('/stable', { data: { b: [2, 3], a: 1 } })
  await tick()
  assert.equal(calls.length, 1)
  releases[0]()
  await Promise.all([first, second])
})

test('去重键区分传输口径：enableCache / timeout / responseType', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await Promise.all([api.get('/c', { enableCache: true }), api.get('/c')])
  assert.equal(calls.length, 2, '缓存开关不同不能合并')
  await Promise.all([api.get('/t', { timeout: 100 }), api.get('/t', { timeout: 200 })])
  assert.equal(calls.length, 4, '超时不同不能合并')
  await Promise.all([api.get('/r', { responseType: 'arraybuffer' }), api.get('/r', { responseType: 'text' })])
  assert.equal(calls.length, 6, '响应解析口径不同不能合并')
})

test('去重键：enableCache 不写与显式 false 等价，显式 true 仍分键', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(async () => {
    await tick()
    return { statusCode: 200, data: {}, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await Promise.all([api.get('/ec'), api.get('/ec', { enableCache: false })])
  assert.equal(calls.length, 1, '默认关与显式关是同一口径，并发应合并')
  await Promise.all([api.get('/ec', { enableCache: true }), api.get('/ec')])
  assert.equal(calls.length, 3, '显式 true 与默认关仍是不同键，各自发一次')
})

test('无法稳定序列化的请求体不参与去重（等长二进制 / 类实例）', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await Promise.all([
    api.get('/bin', { data: new ArrayBuffer(4) }),
    api.get('/bin', { data: new ArrayBuffer(4) }),
  ])
  assert.equal(calls.length, 2, '等长二进制内容可能不同，不能撞成一个 key')
  class Payload {
    constructor() {
      this.a = 1
    }
  }
  await Promise.all([
    api.get('/class', { data: new Payload() }),
    api.get('/class', { data: new Payload() }),
  ])
  assert.equal(calls.length, 4, '类实例不靠猜字段去重')
})

test('带 signal 的请求不参与去重（各自可单独取消）', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const signal = { aborted: false, addEventListener() {}, removeEventListener() {} }
  await Promise.all([
    api.get('/cancel', { signal }),
    api.get('/cancel', { signal }),
  ])
  assert.equal(calls.length, 2)
})

test('去重失败：调用方各拿各的 HttpError，落地后重试能重新发', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 500, data: { message: 'boom' }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const results = await Promise.allSettled([api.get('/bad'), api.get('/bad')])
  assert.equal(calls.length, 1)
  assert.equal(results[0].status, 'rejected')
  assert.equal(results[1].status, 'rejected')
  assert.equal(results[0].reason.kind, 'http')
  assert.equal(results[1].reason.kind, 'http')
  await assert.rejects(() => api.get('/bad'), (err) => err.kind === 'http')
  assert.equal(calls.length, 2, '失败不能把 key 留在表里')
})

test('并发鉴权失效：首发合并、刷新一次、重发仍合并', async () => {
  resetKitForTests()
  let authN = 0
  let n = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: n === 1 ? 401 : 200, data: { ok: n > 1 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async () => {
        authN += 1
        return { authorization: `Bearer t${authN}` }
      },
      isExpired: (ctx) => ctx.statusCode === 401,
    },
  })
  const [a, b] = await Promise.all([api.get('/me'), api.get('/me')])
  assert.deepEqual(a, { ok: true })
  assert.deepEqual(b, { ok: true })
  assert.equal(calls.length, 2, '首发一次 + 刷新后重发一次')
  assert.equal(authN, 2, '首发取一次 token、失效刷新一次')
  assert.equal(calls[0].header.authorization, 'Bearer t1')
  assert.equal(calls[1].header.authorization, 'Bearer t2')
})

test('被合并的调用方各自跑 hooks，网络只发一次', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  let aHooks = 0
  let bHooks = 0
  await Promise.all([
    api.get('/hook', { hooks: { onResponse: [() => { aHooks += 1 }] } }),
    api.get('/hook', { hooks: { onResponse: [() => { bHooks += 1 }] } }),
  ])
  assert.equal(calls.length, 1)
  assert.equal(aHooks, 1)
  assert.equal(bHooks, 1)
})

test('去重三级开关：单次 > 实例 > 配置，false 是有效覆盖', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  setKitConfig({ runtime: { http: { dedupe: false } } })
  const off = createHttp({ baseURL: '' })
  await Promise.all([off.get('/a'), off.get('/a')])
  assert.equal(calls.length, 2, '配置关掉后不合并')
  const on = createHttp({ baseURL: '', dedupe: true })
  await Promise.all([on.get('/b'), on.get('/b')])
  assert.equal(calls.length, 3, '实例可以单独打开')
  setKitConfig({ runtime: { http: { dedupe: true } } })
  await Promise.all([on.get('/c'), on.get('/c')])
  assert.equal(calls.length, 4, '配置打开后默认合并')
  await Promise.all([on.get('/d', { dedupe: false }), on.get('/d', { dedupe: false })])
  assert.equal(calls.length, 6, '单次 false 必须能关掉')
  assert.equal(getKitConfig().runtime.http.dedupe, true)
})

test('去重键用稳定身份：每请求签名头不拆键，调用方显式头仍分键', async () => {
  resetKitForTests()
  const pending = []
  const { faces, calls } = mkFaces(() => new Promise((resolve) => {
    pending.push(() => resolve({ statusCode: 200, data: {}, header: {} }))
  }))
  configure(faces)
  let signed = 0
  const api = createHttp({
    baseURL: '',
    hooks: {
      beforeRequest: [(ctx) => {
        signed += 1
        ctx.header['x-sig'] = `s${signed}-${Date.now()}`
      }],
    },
  })
  const first = api.get('/sig')
  const second = api.get('/sig')
  await tick()
  assert.equal(calls.length, 1, 'hook 注入的签名头不能让去重失效')
  assert.equal(signed, 2, '被合并的调用方各自跑 hooks')
  const tenantA = api.get('/sig', { header: { 'x-tenant': 'a' } })
  const tenantB = api.get('/sig', { header: { 'x-tenant': 'b' } })
  await tick()
  assert.equal(calls.length, 3, '调用方显式头不同必须分键')
  for (const done of pending) done()
  await Promise.all([first, second, tenantA, tenantB])
})

test('invalidateCache 错序 query 前缀也摘在飞条目：规范化后匹配', async () => {
  resetKitForTests()
  const pending = []
  const { faces, calls } = mkFaces(() => new Promise((resolve) => {
    pending.push(() => resolve({ statusCode: 200, data: {}, header: {} }))
  }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const params = { b: 2, a: 1 }
  const stale = api.get('/user', { params }) // 实际发送 /user?b=2&a=1
  await tick()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/user?b=2&a=1', '归一只用于比对，实际发送 URL 保持调用方原序')
  // 前缀写错序，归一后与在飞 URL 同口径，应摘掉条目。
  api.invalidateCache('/user?a=1&b=2')
  const fresh = api.get('/user', { params })
  await tick()
  assert.equal(calls.length, 2, '错序前缀失效也要摘在飞，不能搭旧 Promise')
  for (const done of pending) done()
  await Promise.all([stale, fresh])
})

test('写请求 invalidates 错序 query：清缓存 + 摘在飞条目', async () => {
  resetKitForTests()
  const pending = []
  let sendCount = 0
  const { faces, calls } = mkFaces((o) => {
    if (o.method === 'POST') return { statusCode: 200, data: { ok: true }, header: {} }
    sendCount += 1
    if (sendCount === 1) return { statusCode: 200, data: { n: 1 }, header: {} }
    return new Promise((resolve) => {
      pending.push(() => resolve({ statusCode: 200, data: { n: 3 }, header: {} }))
    })
  })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const params = { b: 2, a: 1 }
  await api.get('/user', { params, cacheFor: 60_000 }) // 发送 1：写入 n=1 缓存
  assert.equal(calls.length, 1)

  // 两条并发 GET（不带 cacheFor，避开缓存命中）合流成一次在飞发送。
  const stale = api.get('/user', { params })
  const merged = api.get('/user', { params })
  await tick()
  assert.equal(calls.length, 2, '并发同键 GET 合流为一次在飞')

  // 写请求用错序前缀失效：清缓存 + 摘在飞。
  await api.post('/save', { invalidates: ['/user?a=1&b=2'] })
  const fresh = api.get('/user', { params, cacheFor: 60_000 })
  await tick()
  assert.equal(calls.length, 4, '错序失效清缓存且摘在飞：POST 一次 + 新 GET 一次')
  for (const done of pending) done()
  await Promise.all([stale, merged, fresh])
  const hit = await api.get('/user', { params, cacheFor: 60_000 })
  assert.equal(hit.n, 3, '下一次读到失效后写回的新值，不是旧缓存的 n=1')
  assert.equal(calls.length, 4, '新值来自缓存命中')
})

test('invalidateCache 同时摘掉在飞去重条目：失效后同键 GET 重新发网络', async () => {
  resetKitForTests()
  const pending = []
  const { faces, calls } = mkFaces(() => new Promise((resolve) => {
    pending.push(() => resolve({ statusCode: 200, data: {}, header: {} }))
  }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const stale = api.get('/inflight')
  await tick()
  assert.equal(calls.length, 1)
  api.invalidateCache('/inflight')
  const fresh = api.get('/inflight')
  await tick()
  assert.equal(calls.length, 2, '失效后不能再搭上失效前那个在飞 Promise')
  for (const done of pending) done()
  await Promise.all([stale, fresh])
})

// ---------- JS 级请求缓存（TTL / force / 主动失效） ----------

test('cacheFor：窗口内第二次直接返回缓存，不再发网络', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { n: 1 }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const first = await api.get('/cache', { cacheFor: 60_000 })
  const second = await api.get('/cache', { cacheFor: 60_000 })
  assert.equal(calls.length, 1)
  assert.equal(first, second, '命中返回同一份缓存值')
})

test('缓存命中共享同一引用：按只读契约，改写会污染后续命中', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { n: 1 }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const first = await api.get('/shared', { cacheFor: 60_000 })
  const hit = await api.get('/shared', { cacheFor: 60_000 })
  assert.strictEqual(hit, first, '不深拷贝：命中值与缓存条目共享引用')
  hit.n = 999
  const polluted = await api.get('/shared', { cacheFor: 60_000 })
  assert.equal(polluted.n, 999, '文档约定按只读对待，改写会污染后续命中')
  assert.equal(calls.length, 1, '共享引用不等于重新发网络')
})

test('cacheFor 过期后重新发网络，并回写新值', async () => {
  resetKitForTests()
  let n = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: 200, data: { n }, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/ttl', { cacheFor: 5 })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const fresh = await api.get('/ttl', { cacheFor: 5 })
  assert.equal(calls.length, 2)
  assert.deepEqual(fresh, { n: 2 })
})

test('force 跳过读缓存但回写：下一次普通请求拿到强制刷新后的值', async () => {
  resetKitForTests()
  let n = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: 200, data: { n }, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/force', { cacheFor: 60_000 })
  const forced = await api.get('/force', { cacheFor: 60_000, force: true })
  assert.equal(calls.length, 2)
  assert.deepEqual(forced, { n: 2 })
  const hit = await api.get('/force', { cacheFor: 60_000 })
  assert.equal(calls.length, 2, 'force 也要回写')
  assert.deepEqual(hit, { n: 2 })
})

test('invalidateCache：按 URL 前缀失效；不传清空全部', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: 'https://a.com' })
  await api.get('/user/profile', { cacheFor: 60_000 })
  await api.get('/state/data', { cacheFor: 60_000 })
  assert.equal(calls.length, 2)
  api.invalidateCache('/user')
  await api.get('/user/profile', { cacheFor: 60_000 })
  assert.equal(calls.length, 3, '前缀命中的要清')
  await api.get('/state/data', { cacheFor: 60_000 })
  assert.equal(calls.length, 3, '前缀没命中的不能被误清')
  api.invalidateCache()
  await api.get('/state/data', { cacheFor: 60_000 })
  assert.equal(calls.length, 4, '不传清空全部')
})

test('invalidateCache 前缀按规范化 URL 匹配：query 错序也清，原序与裸路径同样清', async () => {
  resetKitForTests()
  let n = 0
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { n: ++n }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const params = { b: 2, a: 1 }
  await api.get('/user', { params, cacheFor: 60_000 })

  // 缓存键把 query 排序（发送仍是 ?b=2&a=1）；错序前缀现在同一种归一，命中并清掉。
  api.invalidateCache('/user?a=1&b=2')
  await api.get('/user', { params, cacheFor: 60_000 })
  assert.equal(calls.length, 2, '错序 query 前缀也清：与实际发送 URL 共用归一')

  api.invalidateCache('/user?b=2&a=1')
  await api.get('/user', { params, cacheFor: 60_000 })
  assert.equal(calls.length, 3, '同序完整前缀照常清')

  api.invalidateCache('/user')
  await api.get('/user', { params, cacheFor: 60_000 })
  assert.equal(calls.length, 4, '不带 query 的路径前缀语义不变，仍清 /user?...')
})

test('invalidateCache 绝对 URL：有 baseURL 时按绝对前缀清，无 baseURL 时传同形相对路径', async () => {
  for (const baseURL of ['https://api.example.com/v1', '']) {
    resetKitForTests()
    const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
    configure(faces)
    const api = createHttp({ baseURL })
    const url = baseURL === '' ? '/list' : `${baseURL}/list`
    await api.get(url, { cacheFor: 60_000 })
    if (baseURL === '') api.invalidateCache('/list')
    else api.invalidateCache(`${baseURL}/list`)
    await api.get(url, { cacheFor: 60_000 })
    assert.equal(calls.length, 2, `baseURL=${baseURL || '(空)'} 时应只发一次新请求`)
  }
})

test('写请求 invalidates：2xx 后自动清对应 GET 缓存，失败不清', async () => {
  resetKitForTests()
  let fail = false
  const { faces, calls } = mkFaces(() => (fail
    ? { statusCode: 500, data: { message: 'no' }, header: {} }
    : { statusCode: 200, data: { ok: true }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/user/profile', { cacheFor: 60_000 })
  assert.equal(calls.length, 1)
  fail = true
  await assert.rejects(() => api.post('/user/profile', { data: { a: 1 }, invalidates: ['/user/profile'] }))
  fail = false
  await api.get('/user/profile', { cacheFor: 60_000 })
  assert.equal(calls.length, 2, '失败的写不能清缓存')
  await api.post('/user/profile', { data: { a: 2 }, invalidates: ['/user/profile'] })
  await api.get('/user/profile', { cacheFor: 60_000 })
  assert.equal(calls.length, 4, '成功的写要清掉旧缓存')
})

test('失败响应不落缓存：错误之后下一次照常发网络', async () => {
  resetKitForTests()
  let fail = true
  const { faces, calls } = mkFaces(() => (fail
    ? { statusCode: 500, data: { message: 'boom' }, header: {} }
    : { statusCode: 200, data: { ok: true }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.get('/err', { cacheFor: 60_000 }), (err) => err.kind === 'http')
  fail = false
  await api.get('/err', { cacheFor: 60_000 })
  await api.get('/err', { cacheFor: 60_000 })
  assert.equal(calls.length, 2, '失败不进缓存，成功第二次起才命中')
})

test('缓存参数用法错误直接抛 TypeError', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.post('/x', { cacheFor: 1000 }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.post('/x', { cacheFor: true }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.post('/x', { force: true }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.get('/x', { force: true }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.get('/x', { cacheFor: true }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.get('/x', { cacheFor: false }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.get('/x', { invalidates: ['/y'] }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.get('/x', { cacheFor: -1 }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.get('/x', { cacheFor: 0 }), (err) => err instanceof TypeError)
  assert.throws(() => createHttp({ baseURL: '', defaultCacheFor: 0 }), (err) => err instanceof TypeError)
})

test('实例参数 fail-fast：三类非法取值逐项拒绝，合法边界不抛', () => {
  for (const value of [1.5, '5', NaN, 0, -1, Infinity]) {
    assert.throws(() => createHttp({ baseURL: '', maxCacheEntries: value }), TypeError, `maxCacheEntries=${value}`)
  }
  for (const value of [123, {}, true, null]) {
    assert.throws(() => createHttp({ baseURL: '', cacheScope: value }), TypeError, `cacheScope=${String(value)}`)
  }
  for (const value of [NaN, -1, 0, '100', true]) {
    assert.throws(() => createHttp({ baseURL: '', defaultCacheFor: value }), TypeError, `defaultCacheFor=${value}`)
  }
  assert.doesNotThrow(() => createHttp({ baseURL: '', maxCacheEntries: 1 }))
  assert.doesNotThrow(() => createHttp({ baseURL: '', maxCacheEntries: undefined }))
  assert.doesNotThrow(() => createHttp({ baseURL: '', cacheScope: '' }))
  assert.doesNotThrow(() => createHttp({ baseURL: '', cacheScope: () => 'user-1' }))
  assert.doesNotThrow(() => createHttp({ baseURL: '', cacheScope: undefined }))
  assert.doesNotThrow(() => createHttp({ baseURL: '', defaultCacheFor: 1 }))
  assert.doesNotThrow(() => createHttp({ baseURL: '', defaultCacheFor: Infinity }))
  assert.doesNotThrow(() => createHttp({ baseURL: '', defaultCacheFor: undefined }))
})

test('身份隔离：换 token 即换缓存键，不串号', async () => {
  resetKitForTests()
  let token = 'a'
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { tokenAtFetch: token }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: { ensureAuth: async () => ({ authorization: `Bearer ${token}` }), isExpired: () => false },
  })
  const a = await api.get('/me', { cacheFor: 60_000 })
  token = 'b'
  const b = await api.get('/me', { cacheFor: 60_000 })
  assert.equal(calls.length, 2)
  assert.deepEqual(a, { tokenAtFetch: 'a' })
  assert.deepEqual(b, { tokenAtFetch: 'b' })
})

test('beforeRequest 注入的易变头不进缓存键：TS 每次不同仍命中', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  let ts = 0
  const sign = (ctx) => {
    ts += 1
    ctx.header.TS = String(ts)
    return true
  }
  await api.get('/signed', { cacheFor: 60_000, hooks: { beforeRequest: [sign] } })
  await api.get('/signed', { cacheFor: 60_000, hooks: { beforeRequest: [sign] } })
  assert.equal(calls.length, 1, '每次不同的 TS 不能把缓存拆成两份')
})

test('命中缓存不重跑 onResponse，但 beforeRequest / onComplete 照跑', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { v: 1 }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  let before = 0
  let response = 0
  let complete = 0
  const hooks = {
    beforeRequest: [() => { before += 1; return true }],
    onResponse: [() => { response += 1; return true }],
    onComplete: [() => { complete += 1 }],
  }
  await api.get('/h', { cacheFor: 60_000, hooks })
  await api.get('/h', { cacheFor: 60_000, hooks })
  assert.equal(calls.length, 1)
  assert.equal(before, 2)
  assert.equal(response, 1, '命中不重跑 onResponse')
  assert.equal(complete, 2)
})

test('参数与显式请求头进键：不同参数 / 显式头各自缓存', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/p', { params: { a: 1 }, cacheFor: 60_000 })
  await api.get('/p', { params: { a: 2 }, cacheFor: 60_000 })
  await api.get('/p', { params: { a: 1 }, header: { 'x-tenant': 'b' }, cacheFor: 60_000 })
  assert.equal(calls.length, 3)
})

test('maxCacheEntries 满后淘汰最旧条目', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', maxCacheEntries: 1 })
  await api.get('/a', { cacheFor: 60_000 })
  await api.get('/b', { cacheFor: 60_000 })
  await api.get('/a', { cacheFor: 60_000 })
  assert.equal(calls.length, 3)
})

test('无法稳定序列化的请求体不进缓存，也不影响请求本身', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/bin', { data: new ArrayBuffer(4), cacheFor: 60_000 })
  await api.get('/bin', { data: new ArrayBuffer(4), cacheFor: 60_000 })
  assert.equal(calls.length, 2)
})

test('失效发生在飞行中：旧响应不回流缓存', async () => {
  resetKitForTests()
  const { faces, calls, releases } = deferredFaces()
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const first = api.get('/race', { cacheFor: 60_000 })
  await tick()
  api.invalidateCache('/race')
  releases[0]()
  await first
  const second = api.get('/race', { cacheFor: 60_000 })
  await tick()
  assert.equal(calls.length, 2, '旧响应不能在被失效后回填')
  releases[1]()
  await second
})

test('cacheScope 固定值：换 token 仍复用同一 scope 的缓存', async () => {
  resetKitForTests()
  let token = 'a'
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    cacheScope: 'user-1',
    auth: { ensureAuth: async () => ({ authorization: `Bearer ${token}` }), isExpired: () => false },
  })
  await api.get('/me', { cacheFor: 60_000 })
  token = 'b'
  await api.get('/me', { cacheFor: 60_000 })
  assert.equal(calls.length, 1)
})

test('命中缓存也走等待计数：不会漏减', async () => {
  resetKitForTests()
  const { faces } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', loading: true })
  await api.get('/l', { cacheFor: 60_000 })
  await api.get('/l', { cacheFor: 60_000 })
  assert.equal(sharedLoadingSlot().getSnapshot().count, 0, '两次请求各加一次减一次')
  assert.equal(sharedLoadingSlot().getSnapshot().active, false)
})

test('cacheFor：不传不缓存，true 用 defaultCacheFor，数字用指定值', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', defaultCacheFor: 60_000 })

  await api.get('/plain')
  await api.get('/plain')
  assert.equal(calls.length, 2, '不传不缓存：实例默认只作取值，不默认开启')

  await api.get('/default', { cacheFor: true })
  await api.get('/default', { cacheFor: true })
  assert.equal(calls.length, 3, 'true 用实例默认时长，第二次命中')

  await api.get('/custom', { cacheFor: 1_000 })
  await api.get('/custom', { cacheFor: 1_000 })
  assert.equal(calls.length, 4, '数字用指定时长')
  await api.get('/custom', { cacheFor: true })
  assert.equal(calls.length, 4, '同一个键已按 1 秒写入，true 不回看本次时长')
})

test('实例没配默认：cacheFor: true 与裸 force 都抛 TypeError', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.get('/t', { cacheFor: true }), (err) => err instanceof TypeError)
  await assert.rejects(() => api.get('/f', { force: true }), (err) => err instanceof TypeError)
  assert.equal(calls.length, 0, '用法错误不发出请求')
})

test('force 单独用：强刷后按实例 defaultCacheFor 回写，下一次直接命中', async () => {
  resetKitForTests()
  let n = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: 200, data: { n }, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '', defaultCacheFor: 60_000 })
  await api.get('/f', { cacheFor: true })
  const fresh = await api.get('/f', { force: true })
  assert.equal(calls.length, 2)
  assert.deepEqual(fresh, { n: 2 })
  await api.get('/f', { cacheFor: true })
  assert.equal(calls.length, 2, 'force 按实例默认回写，下一次命中')
})

test('cacheFor 是写入时寿命：写入 10 分钟的条目，20ms 后传 5 分钟仍然命中', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/written-10m', { cacheFor: 10 * 60_000 })
  await new Promise((resolve) => setTimeout(resolve, 20))
  await api.get('/written-10m', { cacheFor: 5 * 60_000 })
  assert.equal(calls.length, 1, '读取只看写入时定下的过期时间，不回看本次传的 TTL')
})

// ---- 消费方 13 条意见的回归：缓存竞态、键归一、失效边界、鉴权重建键 ----

test('force 的新值不被更早发出但更晚返回的普通响应覆盖', async () => {
  resetKitForTests()
  let index = 0
  const pending = []
  const { faces, calls } = mkFaces(() => new Promise((resolve) => {
    const n = ++index
    pending.push(() => resolve({ statusCode: 200, data: { n }, header: {} }))
  }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const old = api.get('/race', { cacheFor: 60_000 })
  await tick()
  const fresh = api.get('/race', { cacheFor: 60_000, force: true })
  await tick()
  assert.equal(calls.length, 2, 'force 不参与在飞去重')
  pending[1]()
  assert.deepEqual(await fresh, { n: 2 })
  pending[0]()
  assert.deepEqual(await old, { n: 1 })
  assert.deepEqual(await api.get('/race', { cacheFor: 60_000 }), { n: 2 }, '按发送序裁决，旧响应不能覆盖强刷值')
  assert.equal(calls.length, 2)
})

test('不相干前缀失效不压制在飞回写', async () => {
  resetKitForTests()
  const { faces, calls, releases } = firstDeferredFaces()
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const pending = api.get('/keep', { cacheFor: 60_000 })
  await tick()
  api.invalidateCache('/other')
  releases[0]()
  await pending
  await api.get('/keep', { cacheFor: 60_000 })
  assert.equal(calls.length, 1, '不相干前缀失效后旧请求回写仍应落地')
})

test('invalidateCache([]) 是 no-op，不压制在飞回写', async () => {
  resetKitForTests()
  const { faces, calls, releases } = firstDeferredFaces()
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const pending = api.get('/empty', { cacheFor: 60_000 })
  await tick()
  api.invalidateCache([])
  releases[0]()
  await pending
  await api.get('/empty', { cacheFor: 60_000 })
  assert.equal(calls.length, 1)
})

test('invalidateCache 多前缀：命中全清、未命中保留', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces((o) => ({ statusCode: 200, data: { url: o.url }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: 'https://a.com' })
  await api.get('/user/a', { cacheFor: 60_000 })
  await api.get('/order/b', { cacheFor: 60_000 })
  await api.get('/state/c', { cacheFor: 60_000 })
  api.invalidateCache(['/user', '/order'])
  await api.get('/user/a', { cacheFor: 60_000 })
  await api.get('/order/b', { cacheFor: 60_000 })
  await api.get('/state/c', { cacheFor: 60_000 })
  assert.equal(calls.length, 5, '只有命中前缀的两条被清')
})

test('失效按最终 URL（含 params）前缀匹配', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces((o) => ({ statusCode: 200, data: { url: o.url }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/list', { params: { page: 1 }, cacheFor: 60_000 })
  await api.get('/list', { params: { page: 2 }, cacheFor: 60_000 })
  api.invalidateCache('/list?page=1')
  await api.get('/list', { params: { page: 1 }, cacheFor: 60_000 })
  await api.get('/list', { params: { page: 2 }, cacheFor: 60_000 })
  assert.equal(calls.length, 3, '只清掉参数前缀命中的条目')
})

test('缓存键：params 键序不同仍命中', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { n: 1 }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/p', { params: { a: 1, b: 2 }, cacheFor: 60_000 })
  await api.get('/p', { params: { b: 2, a: 1 }, cacheFor: 60_000 })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/p?a=1&b=2', '归一只进键，不改变实际发送顺序')
})

test('缓存键：dataType / responseType 默认值归一，不同口径仍分键', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces((o) => ({
    statusCode: 200, data: { dataType: o.dataType ?? null, responseType: o.responseType ?? null }, header: {},
  }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/d', { cacheFor: 60_000 })
  await api.get('/d', { cacheFor: 60_000, dataType: 'json' })
  await api.get('/d', { cacheFor: 60_000, responseType: 'text' })
  assert.equal(calls.length, 1, '显式默认值与不写等价')
  await api.get('/d', { cacheFor: 60_000, dataType: 'text' })
  await api.get('/d', { cacheFor: 60_000, responseType: 'arraybuffer' })
  assert.equal(calls.length, 3, '不同解析 / 传输口径必须分键')
})

test('去重键：params 键序与 dataType 默认值归一，口径不同仍不合并', async () => {
  resetKitForTests()
  const { faces, calls, releases } = deferredFaces()
  configure(faces)
  const api = createHttp({ baseURL: '' })
  const first = api.get('/q', { params: { a: 1, b: 2 } })
  await tick()
  const second = api.get('/q', { params: { b: 2, a: 1 }, dataType: 'json' })
  await tick()
  assert.equal(calls.length, 1, '语义等价的请求在飞时仍合并')
  releases[0]()
  await Promise.all([first, second])
})

test('鉴权刷新后按新 token 重建缓存键', async () => {
  resetKitForTests()
  let token = 'a'
  let n = 0
  const { faces, calls } = mkFaces(() => ({
    statusCode: n++ === 0 ? 401 : 200, data: { tokenAtFetch: token }, header: {},
  }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => { if (hint === 'expired') token = 'b'; return { authorization: `Bearer ${token}` } },
      isExpired: (ctx) => ctx.statusCode === 401,
    },
  })
  const first = await api.get('/me', { cacheFor: 60_000 })
  assert.deepEqual(first, { tokenAtFetch: 'b' })
  assert.equal(calls.length, 2, '首发 401 + 刷新后重发')
  assert.equal(calls[1].header.authorization, 'Bearer b')
  const second = await api.get('/me', { cacheFor: 60_000 })
  assert.equal(second, first, '第二次请求按新 token 命中新键')
  assert.equal(calls.length, 2)
})

test('cacheFor: Infinity 在大幅时间跳变后仍命中', async (t) => {
  resetKitForTests()
  const base = 1_000_000_000_000
  let now = base
  t.mock.method(Date, 'now', () => now)
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { n: 1 }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/forever', { cacheFor: Infinity })
  now = base + 1_000_000_000
  await api.get('/forever', { cacheFor: Infinity })
  assert.equal(calls.length, 1)
})

test('取消与 hook 短路都不写缓存', async () => {
  resetKitForTests()
  let cancelN = 0
  const { faces, calls } = mkFaces(() => {
    cancelN += 1
    if (cancelN === 1) throw new Error('Request aborted')
    return { statusCode: 200, data: { n: cancelN }, header: {} }
  })
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await assert.rejects(() => api.get('/cancel', { cacheFor: 60_000 }), (err) => err.kind === 'cancelled')
  await api.get('/cancel', { cacheFor: 60_000 })
  assert.equal(calls.length, 2, '取消不能落缓存')

  let shortN = 0
  const { faces: shortFaces, calls: shortCalls } = mkFaces(() => ({ statusCode: 200, data: { n: ++shortN }, header: {} }))
  configure(shortFaces)
  const short = createHttp({ baseURL: '', hooks: { onResponse: [() => false] } })
  const plain = createHttp({ baseURL: '' })
  await assert.rejects(() => short.get('/short', { cacheFor: 60_000 }), (err) => err.kind === 'hook')
  await plain.get('/short', { cacheFor: 60_000 })
  assert.equal(shortCalls.length, 2, 'hook 短路不能落缓存')
})

test('maxCacheEntries 是真 LRU：命中会把条目移出淘汰队首', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', maxCacheEntries: 2 })
  await api.get('/lru-a', { cacheFor: 60_000 })
  await api.get('/lru-b', { cacheFor: 60_000 })
  await api.get('/lru-a', { cacheFor: 60_000 })
  await api.get('/lru-c', { cacheFor: 60_000 })
  await api.get('/lru-a', { cacheFor: 60_000 })
  assert.equal(calls.length, 3, '刚命中过的 a 不能被淘汰')
  await api.get('/lru-b', { cacheFor: 60_000 })
  assert.equal(calls.length, 4, '最久未用的 b 应被淘汰')
})

test('cacheScope 函数形式：返回值变化即换 scope，undefined 共享空 scope', async () => {
  resetKitForTests()
  let uid = 'u1'
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', cacheScope: () => uid })
  await api.get('/scope', { cacheFor: 60_000 })
  uid = 'u2'
  await api.get('/scope', { cacheFor: 60_000 })
  uid = undefined
  await api.get('/scope', { cacheFor: 60_000 })
  await api.get('/scope', { cacheFor: 60_000 })
  assert.equal(calls.length, 3)
})

test('HEAD 支持 cacheFor 与 force', async () => {
  resetKitForTests()
  let n = 0
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { n: ++n }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.head('/h', { cacheFor: 60_000 })
  await api.head('/h', { cacheFor: 60_000 })
  assert.equal(calls.length, 1)
  await api.head('/h', { cacheFor: 60_000, force: true })
  await api.head('/h', { cacheFor: 60_000 })
  assert.equal(calls.length, 2)
})

test('upload 显式带缓存 / 去重字段按 TypeError 拒绝，不发请求', async () => {
  resetKitForTests()
  const { faces, calls } = mkUploadFaces(async () => ({ statusCode: 200, data: '', header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  for (const key of ['cacheFor', 'force', 'invalidates', 'enableCache', 'dedupe', 'data', 'responseType', 'retryOnExpired']) {
    await assert.rejects(
      () => api.upload('/up', { filePath: '/a', name: 'f', [key]: key === 'invalidates' ? ['/x'] : true }),
      (err) => err instanceof TypeError && err.message.includes(key),
      `${key} 必须被拒绝`,
    )
  }
  assert.equal(calls.length, 0)
})

test('缓存内部：set 拒绝已过期写入，makeRoom 先清过期项再走 LRU', async () => {
  const record = (seq, expiresAt, data, url = `/r${seq}`) => ({
    data, statusCode: 200, header: {}, url, expiresAt, seq,
  })

  await withNow(1000, () => {
    const cache = createHttpCache(3)
    const keep = record(cache.nextSeq(), 9999, 'keep')
    cache.set('x', keep)
    withNow(1200, () => {
      cache.set('x', record(cache.nextSeq(), 1100, 'expired-write'))
      assert.strictEqual(cache.get('x'), keep, 'TTL 自写入起算；已过期的响应不能覆盖未过期条目')
    })
  })

  await withNow(2000, () => {
    const cache = createHttpCache(3)
    cache.set('a', record(cache.nextSeq(), 2100, 'a'))
    cache.set('b', record(cache.nextSeq(), 9000, 'b'))
    cache.set('c', record(cache.nextSeq(), 9000, 'c'))
    withNow(2200, () => {
      cache.set('d', record(cache.nextSeq(), 9000, 'd'))
      assert.equal(cache.get('a'), undefined, '满容时先清已过期项')
      cache.set('e', record(cache.nextSeq(), 9000, 'e'))
      assert.equal(cache.get('b'), undefined, '清完过期项后才按 LRU 淘汰')
      assert.equal(cache.get('c')?.data, 'c')
      assert.equal(cache.get('d')?.data, 'd')
      assert.equal(cache.get('e')?.data, 'e')
    })
  })
})

test('缓存内部：晚到回写按规范化 URL 命中错序前缀失效', () => {
  const cache = createHttpCache(10)
  const staleSeq = cache.nextSeq()
  // 失效前缀是排序后的 query；旧请求的发送 URL 保留原序。
  cache.invalidate(['/user?a=1&b=2'], staleSeq)
  cache.set('late', {
    data: 'stale', statusCode: 200, header: {}, url: '/user?b=2&a=1',
    expiresAt: Date.now() + 60_000, seq: staleSeq,
  })
  assert.equal(cache.get('late'), undefined, '原序 URL 的晚到回写也要认错序前缀失效')
})

test('prefixSeq 有界：没有在飞请求时回收旧前缀，有在飞请求时仍压住旧响应', () => {
  const cache = createHttpCache(10)
  const staleSeq = cache.nextSeq()
  for (let i = 0; i < 200; i += 1) cache.invalidate([`/p${i}`])
  cache.set('stale', {
    data: 'stale', statusCode: 200, header: {}, url: '/p0/item',
    expiresAt: Date.now() + 60_000, seq: staleSeq,
  })
  assert.equal(cache.get('stale')?.data, 'stale', '无在飞请求时旧前缀记录应被当前时钟回收')

  const guarded = createHttpCache(10)
  const inflightSeq = guarded.nextSeq()
  guarded.invalidate(['/q'], inflightSeq)
  guarded.set('guarded', {
    data: 'stale', statusCode: 200, header: {}, url: '/q/item',
    expiresAt: Date.now() + 60_000, seq: inflightSeq,
  })
  assert.equal(guarded.get('guarded'), undefined, '有在飞请求时旧失效记录不能被回收')
})

test('resetKitForTests 只复位全局/单例，不触碰已创建 Http 实例的缓存', async () => {
  resetKitForTests()
  let n = 0
  const { faces } = mkFaces(() => ({ statusCode: 200, data: { n: ++n }, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '' })
  await api.get('/reset', { cacheFor: 60_000 })

  resetKitForTests()
  configure(faces)
  assert.deepEqual(await api.get('/reset', { cacheFor: 60_000 }), { n: 1 }, '同实例仍命中：复位不管调用方持有的实例')
  api.invalidateCache()
  assert.deepEqual(await api.get('/reset', { cacheFor: 60_000 }), { n: 2 }, '实例缓存由实例自己清')

  const fresh = createHttp({ baseURL: '' })
  assert.deepEqual(await fresh.get('/reset', { cacheFor: 60_000 }), { n: 3 }, '新实例没有旧缓存')
})

test('beforeSend：首发与过期重发各跑一次，读到最终鉴权头且只改本次发送头', async () => {
  resetKitForTests()
  let authN = 0
  let n = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: n === 1 ? 401 : 200, data: { n }, header: {} }
  })
  configure(faces)
  const requestSeen = []
  const sendSeen = []
  const responseHeaders = []
  const api = createHttp({
    baseURL: 'https://a.com',
    auth: {
      ensureAuth: async (hint) => {
        authN += 1
        return { authorization: hint === 'expired' ? 'Bearer t2' : 'Bearer t1' }
      },
      isExpired: (ctx) => ctx.statusCode === 401,
    },
    hooks: {
      beforeRequest: [(ctx) => {
        requestSeen.push(ctx.attempt)
        ctx.header['x-req'] = '1'
        return true
      }],
      beforeSend: [
        (ctx) => {
          sendSeen.push({
            attempt: ctx.attempt,
            url: ctx.url,
            auth: ctx.header.authorization,
            req: ctx.header['x-req'],
            data: ctx.data,
          })
          ctx.header.ts = `ts-${ctx.attempt}`
          ctx.header['x-send'] = '1'
          ctx.header.authorization = 'Bearer evil'
          ctx.data = { tampered: true }
          return true
        },
        (ctx) => {
          assert.equal(ctx.header.ts, `ts-${ctx.attempt}`, '同一次发送内 beforeSend 链共享 header 修改')
        },
      ],
      onResponse: [(ctx) => {
        responseHeaders.push({ ...ctx.header })
        return true
      }],
    },
  })
  assert.deepEqual(await api.get('/x', { params: { a: 1 }, data: { a: 1 } }), { n: 2 })
  assert.deepEqual(requestSeen, [1], 'beforeRequest 每逻辑请求只跑一次')
  assert.deepEqual(sendSeen, [
    { attempt: 1, url: 'https://a.com/x?a=1', auth: 'Bearer t1', req: '1', data: { a: 1 } },
    { attempt: 2, url: 'https://a.com/x?a=1', auth: 'Bearer t2', req: '1', data: { a: 1 } },
  ], 'beforeSend 每次实际发送都执行，重发读到刷新后的鉴权头')
  assert.equal(calls.length, 2)
  assert.equal(calls[0].header.ts, 'ts-1')
  assert.equal(calls[1].header.ts, 'ts-2')
  assert.equal(calls[0].header['x-send'], '1')
  assert.equal(calls[0].header.authorization, 'Bearer t1', 'beforeSend 不能覆盖库注入鉴权头')
  assert.equal(calls[1].header.authorization, 'Bearer t2')
  assert.deepEqual(calls[0].data, { a: 1 }, 'beforeSend 改 ctx.data 不生效')
  assert.equal(responseHeaders.length, 1)
  assert.equal(responseHeaders[0]['x-send'], undefined, 'beforeSend 头不回写共享 header')
  assert.equal(responseHeaders[0]['x-req'], '1')
  assert.equal(authN, 2)
})

test('beforeSend 失败：false / 普通 Error / HttpError / 非法返回与其它 pipeline 钩子同口径', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)

  const stopped = createHttp({ baseURL: '', hooks: { beforeSend: [() => false] } })
  await assert.rejects(
    () => stopped.get('/x'),
    (err) => err.kind === 'hook' && err.message === 'hook-stopped' && err.statusCode === 0,
  )

  const thrown = createHttp({
    baseURL: '',
    hooks: { beforeSend: [() => { throw new Error('sign boom') }] },
  })
  await assert.rejects(
    () => thrown.get('/x'),
    (err) => err.kind === 'hook' && err.message === 'sign boom' && err.cause?.message === 'sign boom',
  )

  const business = new HttpError('business', 'stop here', { data: { x: 1 } })
  const passthrough = createHttp({
    baseURL: '',
    hooks: { beforeSend: [() => { throw business }] },
  })
  await assert.rejects(
    () => passthrough.get('/x'),
    (err) => err.kind === 'business' && err.message === 'stop here' && err.data?.x === 1,
  )

  const invalid = createHttp({ baseURL: '', hooks: { beforeSend: [() => 1] } })
  await assert.rejects(
    () => invalid.get('/x'),
    (err) => err.kind === 'hook' && err.message === 'invalid-hook-return' && err.cause === 1,
  )

  assert.equal(calls.length, 0, 'beforeSend 失败发生在真正发送之前，不能发请求')
})

test('beforeSend 在过期重发前失败：沿用触发失效响应的状态码且不再发第二次', async () => {
  resetKitForTests()
  let notified = 0
  const attempts = []
  const { faces, calls } = mkFaces(() => ({
    statusCode: 401,
    data: { flag: -9999 },
    header: { 'x-r': '1' },
  }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => ({ authorization: hint === 'expired' ? 'Bearer fresh' : 'Bearer old' }),
      isExpired: (ctx) => ctx.data?.flag === -9999,
    },
    hooks: {
      beforeSend: [(ctx) => {
        attempts.push(ctx.attempt)
        return ctx.attempt === 1
      }],
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(
    () => api.get('/x'),
    (err) => err.kind === 'hook' && err.message === 'hook-stopped' && err.statusCode === 401,
  )
  assert.deepEqual(attempts, [1, 2])
  assert.equal(calls.length, 1, '第二次 beforeSend 失败后不能发请求')
  assert.equal(notified, 0, 'beforeSend 失败不触发 onExhausted')
})

test('beforeSend 的 HookPatch：null 清空、函数自算最终链', async () => {
  resetKitForTests()
  const seen = []
  const { faces } = mkFaces(() => ({ statusCode: 200, data: {}, header: {} }))
  configure(faces)
  const api = createHttp({ baseURL: '', hooks: { beforeSend: [() => { seen.push('global') }] } })
  await api.get('/a')
  assert.deepEqual(seen, ['global'])
  await api.get('/b', { hooks: { beforeSend: null } })
  assert.deepEqual(seen, ['global'], 'null 清空继承的 beforeSend')
  await api.get('/c', { hooks: { beforeSend: (base) => [() => { seen.push('custom') }, ...base] } })
  assert.deepEqual(seen, ['global', 'custom', 'global'], '函数形式可自算最终链')
})

test('beforeSend 注入的易变头不进缓存键，命中缓存时不执行 beforeSend', async () => {
  resetKitForTests()
  let ts = 0
  let sendN = 0
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { ok: 1 }, header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    hooks: { beforeSend: [(ctx) => {
      sendN += 1
      ts += 1
      ctx.header.ts = String(ts)
      return true
    }] },
  })
  await api.get('/signed', { cacheFor: 60_000 })
  await api.get('/signed', { cacheFor: 60_000 })
  assert.equal(calls.length, 1, '每次不同的 TS 不能把缓存拆成两份')
  assert.equal(sendN, 1, '缓存命中不执行 beforeSend')
  assert.equal(calls[0].header.ts, '1')
})

test('并发去重：beforeSend 只在真正发送的领队执行，易变头不拆键', async () => {
  resetKitForTests()
  const pending = []
  const { faces, calls } = mkFaces(() => new Promise((resolve) => {
    pending.push(() => resolve({ statusCode: 200, data: { ok: 1 }, header: {} }))
  }))
  configure(faces)
  let sendN = 0
  const api = createHttp({
    baseURL: '',
    hooks: { beforeSend: [(ctx) => {
      sendN += 1
      ctx.header.ts = String(sendN)
      return true
    }] },
  })
  const first = api.get('/sig')
  const second = api.get('/sig')
  await tick()
  assert.equal(calls.length, 1, 'beforeSend 注入的签名头不能让去重失效')
  assert.equal(sendN, 1, '被去重合并的调用方不执行 beforeSend')
  assert.equal(calls[0].header.ts, '1')
  for (const done of pending) done()
  await Promise.all([first, second])
})

test('upload：beforeSend 在鉴权后执行一次，可注入签名头', async () => {
  resetKitForTests()
  const { faces, calls } = mkUploadFaces(async () => ({ statusCode: 200, data: '{"ok":1}', header: {} }))
  configure(faces)
  const seen = []
  const api = createHttp({
    baseURL: 'https://a.com',
    auth: bearerAuth(() => 'tok'),
    hooks: {
      beforeSend: [(ctx) => {
        seen.push({ attempt: ctx.attempt, auth: ctx.header.authorization, url: ctx.url })
        ctx.header.ts = '1'
        return true
      }],
    },
  })
  assert.deepEqual(await api.upload('/up', { filePath: '/a', name: 'f', params: { x: 1 } }), { ok: 1 })
  assert.deepEqual(seen, [{ attempt: 1, auth: 'Bearer tok', url: 'https://a.com/up?x=1' }])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].header.ts, '1')
  assert.equal(calls[0].header.authorization, 'Bearer tok')
})

test('upload：刷新失败触发 onExhausted；refreshOnExpired:false 时直接 token-expired', async () => {
  resetKitForTests()
  let notified = 0
  const { faces, calls } = mkUploadFaces(async () => ({ statusCode: 401, data: 'denied', header: {} }))
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        if (hint === 'expired') throw new Error('refresh boom')
        return { authorization: 'Bearer t' }
      },
      isExpired: () => false,
    },
    onExhausted: () => { notified += 1 },
  })
  await assert.rejects(
    () => api.upload('/up', { filePath: '/a', name: 'f' }),
    (err) => err.kind === 'auth' && err.reason === 'refresh-failed' && err.cause?.message === 'refresh boom',
  )
  assert.equal(calls.length, 1)
  assert.equal(notified, 1)
  await assert.rejects(
    () => api.upload('/up', { filePath: '/a', name: 'f', refreshOnExpired: false }),
    (err) => err.kind === 'auth' && err.reason === 'token-expired',
  )
  assert.equal(notified, 1, '关闭刷新时不触发 onExhausted')
})

test('refreshOnExpired 覆盖链：实例 false 可被单次 true 打开，默认 true 可被单次 false 关闭', async () => {
  resetKitForTests()
  let authN = 0
  let calls = 0
  const { faces } = mkFaces(() => {
    calls += 1
    return { statusCode: 401, data: {}, header: {} }
  })
  configure(faces)
  const auth = {
    ensureAuth: async (hint) => {
      authN += 1
      return { authorization: hint === 'expired' ? `Bearer fresh${authN}` : 'Bearer old' }
    },
    isExpired: (ctx) => ctx.statusCode === 401,
  }
  const off = createHttp({ baseURL: '', auth, refreshOnExpired: false, onExhausted: () => {} })
  await assert.rejects(
    () => off.post('/x', { data: 1 }),
    (err) => err.kind === 'auth' && err.reason === 'token-expired',
  )
  assert.equal(authN, 1)
  assert.equal(calls, 1)
  await assert.rejects(
    () => off.post('/x', { data: 1, refreshOnExpired: true }),
    (err) => err.kind === 'auth' && err.reason === 'token-refreshed',
  )
  assert.equal(authN, 3)
  assert.equal(calls, 2)
  const on = createHttp({ baseURL: '', auth, onExhausted: () => {} })
  await assert.rejects(
    () => on.get('/x', { refreshOnExpired: false }),
    (err) => err.kind === 'auth' && err.reason === 'token-expired',
  )
  assert.equal(authN, 4)
  assert.equal(calls, 3)
})

test('POST 显式 retryOnExpired:true：确认幂等后刷新并重发', async () => {
  resetKitForTests()
  let n = 0
  let authN = 0
  const { faces, calls } = mkFaces(() => {
    n += 1
    return { statusCode: n === 1 ? 401 : 200, data: { ok: 1 }, header: {} }
  })
  configure(faces)
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async () => {
        authN += 1
        return { authorization: `Bearer t${authN}` }
      },
      isExpired: (ctx) => ctx.statusCode === 401,
    },
  })
  assert.deepEqual(await api.post('/report', { data: { id: 1 }, retryOnExpired: true }), { ok: 1 })
  assert.equal(calls.length, 2)
  assert.equal(authN, 2)
  assert.equal(calls[0].header.authorization, 'Bearer t1')
  assert.equal(calls[1].header.authorization, 'Bearer t2')
})

test('PATCH 过期默认只刷新不重发：beforeSend 只跑一次', async () => {
  resetKitForTests()
  let authN = 0
  const { faces, calls } = mkFaces(() => ({ statusCode: 401, data: {}, header: {} }))
  configure(faces)
  let sendN = 0
  const api = createHttp({
    baseURL: '',
    auth: {
      ensureAuth: async (hint) => {
        authN += 1
        return { authorization: hint === 'expired' ? 'Bearer fresh' : 'Bearer old' }
      },
      isExpired: (ctx) => ctx.statusCode === 401,
    },
    hooks: { beforeSend: [() => { sendN += 1; return true }] },
  })
  await assert.rejects(
    () => api.patch('/x', { data: { a: 1 } }),
    (err) => err.kind === 'auth' && err.reason === 'token-refreshed',
  )
  assert.equal(calls.length, 1)
  assert.equal(sendN, 1, '只刷新不重发不会再次执行 beforeSend')
  assert.equal(authN, 2)
})
