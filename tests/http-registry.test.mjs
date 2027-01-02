/**
 * 应用级命名 http 注册表自检：configureHttp / getHttp 的按名取用、实例隔离、
 * 原子替换、跨副本共享，以及 createHttp 的 baseURL 入口校验。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

const { configure } = (await import('../dist/platform/index.js')).default
const httpExports = await import('../dist/http/index.js')
const { createHttp, configureHttp, getHttp, bearerAuth } = httpExports.default
const { resetKitForTests } = await import('../dist/testing/index.js')

function mkFaces(requestImpl, uploadImpl) {
  const calls = []
  const listeners = []
  const faces = {
    request: async (o) => { calls.push({ kind: 'request', ...o }); return requestImpl(o, calls.length) },
    upload: (o) => {
      calls.push({ kind: 'upload', ...o })
      return {
        task: { abort: () => {}, onProgressUpdate: (fn) => listeners.push(fn) },
        response: uploadImpl ? uploadImpl(o, listeners) : Promise.resolve({ statusCode: 200, data: '{}', header: {} }),
      }
    },
    navigateTo: async () => {}, redirectTo: async () => {}, switchTab: async () => {},
    navigateBack: async () => {}, getPageStack: () => [], reLaunch: async () => {},
  }
  return { faces, calls, listeners }
}

test('http 出口保留默认门面与同名具名导出，没有顶层散函数 / 默认实例', () => {
  assert.deepEqual(
    Object.keys(httpExports).filter((k) => k !== 'default').sort(),
    ['HttpError', 'RETRYABLE_METHODS', 'bearerAuth', 'configureHttp', 'createHttp', 'getHttp', 'isCancelled', 'normalizeError'],
    'http 具名导出必须与默认门面成员一致',
  )
  const http = httpExports.default
  assert.equal(typeof http, 'object')
  assert.deepEqual(
    Object.keys(http).sort(),
    [
      'HttpError', 'RETRYABLE_METHODS', 'bearerAuth', 'configureHttp',
      'createHttp', 'getHttp', 'isCancelled', 'normalizeError',
    ],
    'http 默认门面成员必须精确匹配',
  )
  for (const name of ['http', 'get', 'post', 'put', 'patch', 'remove', 'head', 'upload']) {
    assert.equal(http[name], undefined, `http 默认门面不该再挂顶层 ${name}`)
  }
  assert.equal(typeof http.configureHttp, 'function')
  assert.equal(typeof http.getHttp, 'function')
  assert.equal(typeof http.createHttp, 'function')
})

test('getHttp：未配置名字抛错并列出当前可用名字', () => {
  resetKitForTests()
  configureHttp({
    instances: {
      api: { baseURL: 'https://api.test' },
      file: { baseURL: 'https://file.test' },
    },
  })
  assert.throws(
    () => getHttp('missing'),
    (err) => {
      assert.match(err.message, /未配置的 http 实例 "missing"/)
      assert.match(err.message, /api/)
      assert.match(err.message, /file/)
      return true
    },
  )
  configureHttp({ instances: {} })
  assert.throws(
    () => getHttp('api'),
    (err) => {
      assert.match(err.message, /api/)
      assert.match(err.message, /（无）/)
      return true
    },
  )
})

test('getHttp 返回完整 HttpInstance：request / upload / invalidateCache 都走命名实例', async () => {
  resetKitForTests()
  let listeners = []
  const { faces, calls } = mkFaces(
    () => ({ statusCode: 200, data: { ok: 1 }, header: {} }),
    (_options, ls) => {
      listeners = ls
      return { statusCode: 200, data: '{"url":"https://file.test/a.png"}', header: {} }
    },
  )
  configure(faces)
  configureHttp({ instances: { api: { baseURL: 'https://api.test', defaultCacheFor: 60_000 } } })
  const api = getHttp('api')
  assert.equal(api.baseURL, 'https://api.test')
  assert.deepEqual((await api.get('/list')).data, { ok: 1 })
  const progress = []
  assert.deepEqual(
    (await api.upload('/up', { filePath: '/tmp/a', name: 'f', onProgress: (p) => progress.push(p.progress) })).data,
    { url: 'https://file.test/a.png' },
  )
  listeners[0]({ progress: 50, totalBytesSent: 5, totalBytesExpectedToSend: 10 })
  assert.deepEqual(progress, [50], '命名实例的 upload 进度回调照常透传')
  await api.get('/cache', { cacheFor: 60_000 })
  await api.get('/cache', { cacheFor: 60_000 })
  const cachedCalls = () => calls.filter((c) => c.kind === 'request' && c.url.endsWith('/cache')).length
  assert.equal(cachedCalls(), 1)
  api.invalidateCache('/cache')
  await api.get('/cache', { cacheFor: 60_000 })
  assert.equal(cachedCalls(), 2)
})

test('不同命名实例去重与鉴权隔离：各自在飞表与 token 互不串', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(async (o) => {
    await tick()
    return { statusCode: 200, data: { auth: o.header.authorization ?? null }, header: {} }
  })
  configure(faces)
  configureHttp({
    instances: {
      api: { baseURL: 'https://api.test', auth: bearerAuth(() => 'A') },
      admin: { baseURL: 'https://admin.test', auth: bearerAuth(() => 'B') },
    },
  })
  const api = getHttp('api')
  const admin = getHttp('admin')
  assert.notStrictEqual(api, admin)
  const [first, second] = await Promise.all([api.get('/same'), api.get('/same')])
  assert.strictEqual(first.data, second.data, '同实例并发同键合并成一次在飞')
  assert.deepEqual(first.data, { auth: 'Bearer A' })
  assert.deepEqual((await admin.get('/same')).data, { auth: 'Bearer B' })
  const requests = calls.filter((c) => c.kind === 'request')
  assert.equal(requests.filter((c) => c.header.authorization === 'Bearer A').length, 1)
  assert.equal(requests.filter((c) => c.header.authorization === 'Bearer B').length, 1)
})

test('invalidateCache 只清目标实例，另一实例缓存不受影响', async () => {
  resetKitForTests()
  const { faces, calls } = mkFaces(() => ({ statusCode: 200, data: { n: calls.length }, header: {} }))
  configure(faces)
  configureHttp({
    instances: {
      api: { baseURL: 'https://api.test' },
      file: { baseURL: 'https://file.test' },
    },
  })
  const api = getHttp('api')
  const file = getHttp('file')
  await api.get('/cache', { cacheFor: 60_000 })
  await file.get('/cache', { cacheFor: 60_000 })
  assert.equal(calls.length, 2)
  api.invalidateCache('/cache')
  await api.get('/cache', { cacheFor: 60_000 })
  await file.get('/cache', { cacheFor: 60_000 })
  assert.equal(calls.length, 3, 'file 实例的缓存未被 api 的失效波及')
})

test('configureHttp 先建全部再原子替换：非法 options 抛错且旧注册表不变', () => {
  resetKitForTests()
  configureHttp({ instances: { api: { baseURL: 'https://old.test' } } })
  const oldApi = getHttp('api')
  assert.throws(
    () => configureHttp({ instances: { api: { baseURL: 'https://new.test' }, bad: { baseURL: 123 } } }),
    (err) => err instanceof TypeError && /baseURL/.test(err.message),
  )
  assert.strictEqual(getHttp('api'), oldApi, '非法配置不能替换旧表')
  assert.throws(() => getHttp('bad'), /未配置的 http 实例/)
  // instances 容器本身非法（原始值 / 数组 / null）也必须抛错且旧表不变，
  // 不能让 Object.entries 把数字等当成空表、静默清掉全部命名实例。
  for (const bad of [123, true, 0, '', [], null, undefined]) {
    assert.throws(
      () => configureHttp({ instances: bad }),
      (err) => err instanceof TypeError && /instances/.test(err.message),
    )
    assert.strictEqual(getHttp('api'), oldApi, '非法容器不能替换旧表')
  }
  configureHttp({ instances: { api: { baseURL: 'https://new.test' } } })
  assert.notStrictEqual(getHttp('api'), oldApi, '合法配置整体替换')
  assert.equal(getHttp('api').baseURL, 'https://new.test')
})

test('旧实例在飞不被新注册表污染：新实例从空在飞表重新发网络', async () => {
  resetKitForTests()
  const pending = []
  const { faces, calls } = mkFaces(() => new Promise((resolve) => {
    const n = calls.length
    pending.push(() => resolve({ statusCode: 200, data: { n }, header: {} }))
  }))
  configure(faces)
  configureHttp({ instances: { api: { baseURL: 'https://api.test' } } })
  const oldApi = getHttp('api')
  const stale = oldApi.get('/slow')
  await tick()
  assert.equal(calls.length, 1)
  configureHttp({ instances: { api: { baseURL: 'https://api.test' } } })
  const freshApi = getHttp('api')
  assert.notStrictEqual(freshApi, oldApi)
  const fresh = freshApi.get('/slow')
  await tick()
  assert.equal(calls.length, 2, '新实例在飞表为空，必须重新发网络')
  for (const done of pending) done()
  assert.deepEqual((await stale).data, { n: 1 })
  assert.deepEqual((await fresh).data, { n: 2 })
})

test('跨副本共享注册表：两份 registry 模块读同一批命名实例', async () => {
  resetKitForTests()
  configureHttp({ instances: { api: { baseURL: 'https://api.test' } } })
  const second = await import('../dist/http/registry.js?copy=2')
  assert.strictEqual(second.getHttp('api'), getHttp('api'))
  second.configureHttp({ instances: { file: { baseURL: 'https://file.test' } } })
  assert.throws(() => getHttp('api'), /未配置的 http 实例/)
  assert.equal(getHttp('file').baseURL, 'https://file.test')
})

test('resetKitForTests 清空命名实例注册表', () => {
  resetKitForTests()
  configureHttp({ instances: { api: { baseURL: 'https://api.test' } } })
  assert.equal(getHttp('api').baseURL, 'https://api.test')
  resetKitForTests()
  assert.throws(
    () => getHttp('api'),
    (err) => {
      assert.match(err.message, /未配置的 http 实例/)
      assert.match(err.message, /（无）/)
      return true
    },
  )
})

test('createHttp 入口：baseURL 必须是字符串（空串允许）', () => {
  resetKitForTests()
  for (const bad of [undefined, null, 123, {}, []]) {
    assert.throws(
      () => createHttp({ baseURL: bad }),
      (err) => err instanceof TypeError && /baseURL/.test(err.message),
    )
  }
  // options 本身缺失也走同一条契约消息，不留原生属性访问错误
  for (const bad of [undefined, null]) {
    assert.throws(
      () => createHttp(bad),
      (err) => err instanceof TypeError && /baseURL/.test(err.message),
    )
  }
  assert.throws(
    () => configureHttp({ instances: { bad: undefined } }),
    (err) => err instanceof TypeError && /baseURL/.test(err.message),
  )
  assert.equal(createHttp({ baseURL: '' }).baseURL, '')
})
