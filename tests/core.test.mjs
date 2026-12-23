import test from 'node:test'
import assert from 'node:assert/strict'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from '@typescript/typescript6'
import platform from '../dist/platform/index.js'
const { configure, getFaces } = platform
import { getKitConfig, setKitConfig } from '../dist/config/kit-config.js'
import { joinUrl } from '../dist/http/url.js'
import router from '../dist/router/index.js'
import { buildUrl } from '../dist/router/url.js'
import weapp from '../dist/native.js'
import { resetKitForTests } from '../dist/testing/index.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const okResult = (data) => ({ success: true, data, error: { kind: '', message: '' } })

/** 用宿主的 tsconfig 编译一段探针源码，返回诊断文本。 */
function typeDiagnostics(probe, source, extraOptions = {}) {
  const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const options = { ...parsed.options, noEmit: true, ...extraOptions }
  const host = ts.createCompilerHost(options)
  const original = host.getSourceFile.bind(host)
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) =>
    file === probe
      ? ts.createSourceFile(file, source, languageVersion, true, ts.ScriptKind.TS)
      : original(file, languageVersion, onError, shouldCreateNewSourceFile)
  host.fileExists = (file) => file === probe || ts.sys.fileExists(file)
  host.readFile = (file) => (file === probe ? source : ts.sys.readFile(file))
  return ts
    .getPreEmitDiagnostics(ts.createProgram([probe], options, host))
    .map((item) => ts.flattenDiagnosticMessageText(item.messageText, ' '))
}

function makeFaces(overrides = {}) {
  const store = new Map()
  const calls = []
  const faces = {
    request: async (options) => {
      calls.push({ kind: 'request', options })
      return { statusCode: 200, data: { ok: true } }
    },
    navigateTo: async (options) => {
      calls.push({ kind: 'navigateTo', options })
    },
    redirectTo: async (options) => {
      calls.push({ kind: 'redirectTo', options })
    },
    switchTab: async (options) => {
      calls.push({ kind: 'switchTab', options })
    },
    navigateBack: async (delta) => {
      calls.push({ kind: 'navigateBack', delta })
    },
    reLaunch: async (options) => {
      calls.push({ kind: 'reLaunch', options })
    },
    getPageStack: () => [],
    invoke: async (name) => ({ name }),
    ...overrides,
  }
  return { faces, calls, store }
}

test('未 configure() 时每个 core 能力都抛错，消息带修复指引', async () => {
  resetKitForTests()
  assert.throws(() => getFaces(), /configure/)
  await assert.rejects(router.to('/a'), /configure/)
  await assert.rejects(weapp.call('login'), /configure/)
  assert.throws(() => weapp.callSync('getStorageSync'), /configure/)
})

test('configure() 缺字段当场抛，消息点名字段；非对象也抛', () => {
  resetKitForTests()
  const { faces } = makeFaces()
  assert.throws(() => configure({ ...faces, navigateBack: undefined }), /navigateBack/)
  assert.throws(() => configure(null), /faces 对象/)
  assert.throws(() => getFaces(), /configure/)
})

test('configure() 只注入 faces；重复调用整体覆盖，默认值只来自统一配置', () => {
  resetKitForTests()
  const { faces } = makeFaces()
  configure(faces)
  assert.equal(getKitConfig().runtime.request.timeout, 10_000)
  assert.equal(getKitConfig().runtime.router.warn, false)
  assert.deepEqual(getKitConfig().runtime.request.headers, {})
  const next = makeFaces().faces
  configure(next)
  assert.equal(getFaces(), next, '重复 configure 应整体替换 faces')
})

test('http 出口不再公开平台直通层与 joinUrl', async () => {
  const mod = await import('../dist/http/index.js')
  assert.deepEqual(Object.keys(mod), ['default'], 'http 出口运行时只允许默认导出')
  const http = mod.default
  for (const name of [
    'platformRequest', 'platformGet', 'platformPost', 'platformPut',
    'platformPatch', 'platformDelete', 'joinUrl',
    'http', 'get', 'post', 'put', 'patch', 'remove', 'head', 'upload',
  ]) {
    assert.equal(name in http, false, `http 默认门面不应再挂 ${name}`)
  }
  assert.equal(joinUrl('', '/plain'), '/plain')
})

test('router：参数序列化、dispatching 防连点、finally 释放、平台异常归 platform', async () => {
  resetKitForTests()
  const { faces, calls } = makeFaces()
  configure(faces)
  assert.equal(buildUrl('/pages/a', { id: 7, q: 'a b', skip: undefined }), '/pages/a?id=7&q=a%20b')
  assert.equal(buildUrl('/pages/a?x=1', { id: 2 }), '/pages/a?x=1&id=2')
  assert.equal(buildUrl('/pages/a'), '/pages/a')
  const [first, second] = await Promise.all([router.to('/a', { id: 7 }), router.to('/b')])
  assert.equal(first.success, true)
  assert.deepEqual(first.data, { action: 'push', to: 'a', from: '', meta: {} })
  assert.equal(second.success, false)
  assert.equal(second.error.kind, 'busy')
  assert.equal(calls.filter((call) => call.kind === 'navigateTo').length, 1)
  assert.equal((await router.to('/c', undefined, { force: true })).success, true, '导航票应在上次结束后释放')
  assert.equal((await router.to('/d')).success, true, '失败结束后非 force 调用也可继续（导航票已释放）')
  const failing = makeFaces({
    navigateTo: async () => {
      throw new Error('route failed')
    },
  })
  configure(failing.faces)
  const failed = await router.to('/x')
  assert.equal(failed.success, false)
  assert.equal(failed.error.kind, 'platform')
  assert.match(failed.error.message, /route failed/)
  assert.equal(failed.error.cause.message, 'route failed')
  const badStack = makeFaces({
    getPageStack: () => {
      throw new Error('stack failed')
    },
  })
  configure(badStack.faces)
  const stackFailed = await router.to('/s')
  assert.equal(stackFailed.success, false)
  assert.equal(stackFailed.error.kind, 'platform')
  assert.equal(stackFailed.error.message, 'stack failed')

  const empty = makeFaces({ getPageStack: () => [] })
  configure(empty.faces)
  const emptyBack = await router.back()
  assert.equal(emptyBack.success, false, '空栈 back() 应取消')
  assert.equal(emptyBack.error.kind, 'cancelled')
  assert.equal(empty.calls.filter((call) => call.kind === 'navigateBack').length, 0, '空栈 back() 不该调用 navigateBack')
})

test('weapp：成功返回 Result，失败归一 ResultError 并保留原始 cause', async () => {
  resetKitForTests()

  const syncValue = { code: 'sync' }
  configure(makeFaces({ invoke: () => syncValue }).faces)
  assert.deepEqual(await weapp.call('login'), okResult(syncValue))

  const asyncValue = { result: 'async' }
  configure(makeFaces({ invoke: async () => asyncValue }).faces)
  assert.deepEqual(await weapp.call('scanCode'), okResult(asyncValue))

  const syncError = new Error('sync')
  configure(makeFaces({ invoke: () => { throw syncError } }).faces)
  const syncFailed = await weapp.call('x')
  assert.equal(syncFailed.success, false)
  assert.equal(syncFailed.data, undefined)
  assert.deepEqual(syncFailed.error, { kind: 'native', message: 'sync', cause: syncError })

  const asyncError = { errMsg: 'requestPayment:fail cancel' }
  configure(makeFaces({ invoke: async () => { throw asyncError } }).faces)
  const asyncFailed = await weapp.call('requestPayment')
  assert.equal(asyncFailed.success, false)
  assert.deepEqual(asyncFailed.error, {
    kind: 'native',
    message: 'requestPayment:fail cancel',
    cause: asyncError,
  })
})

test('weapp：失败 message 依次取 Error.message / 对象 errMsg / String(error)', async () => {
  resetKitForTests()

  configure(makeFaces({ invoke: () => { throw 'plain-fail' } }).faces)
  const plain = await weapp.call('x')
  assert.equal(plain.success, false)
  assert.deepEqual(plain.error, { kind: 'native', message: 'plain-fail', cause: 'plain-fail' })
  assert.equal(plain.data, undefined)

  const errMsgOnly = { errMsg: 'auth:fail', errCode: 2 }
  configure(makeFaces({ invoke: async () => { throw errMsgOnly } }).faces)
  const withErrMsg = await weapp.call('x')
  assert.deepEqual(withErrMsg.error, { kind: 'native', message: 'auth:fail', cause: errMsgOnly })

  const plainObject = { reason: 'x' }
  configure(makeFaces({ invoke: () => { throw plainObject } }).faces)
  const fallback = await weapp.call('x')
  assert.equal(fallback.error.kind, 'native')
  assert.equal(fallback.error.message, '[object Object]')
  assert.equal(fallback.error.cause, plainObject)
})

test('weapp.call：方法名不存在与无返回值都按调用层结果返回，不额外解释', async () => {
  resetKitForTests()

  // invoke 层抛错（例如方法名拼错）与平台失败落同一支：success:false，error 原样带出
  configure(makeFaces({ invoke: () => { throw new Error('invoke: notAnApi 不存在') } }).faces)
  const missing = await weapp.call('notAnApi')
  assert.equal(missing.success, false)
  assert.match(missing.error.message, /notAnApi/)

  // 同步 API 返回 undefined 也是 success:true：库不替调用方判断「有没有值」
  configure(makeFaces({ invoke: () => undefined }).faces)
  assert.deepEqual(await weapp.call('getStorageSync'), okResult(undefined))
})

test('weapp：参数按位置原样透传，多参 API 与无参 API 都不改形态', async () => {
  resetKitForTests()
  const seen = []
  configure(makeFaces({
    invoke: (...callArgs) => {
      seen.push(callArgs)
      return { ok: true }
    },
  }).faces)
  await weapp.call('scanCode', { onlyFromCamera: true })
  await weapp.call('setStorageSync', 'k', 1)
  weapp.callSync('getStorageSync', 'k')
  weapp.callSync('createSelectorQuery')
  assert.deepEqual(seen, [
    ['scanCode', { onlyFromCamera: true }],
    ['setStorageSync', 'k', 1],
    ['getStorageSync', 'k'],
    ['createSelectorQuery'],
  ])
})

test('weapp.callSync：同步原样返回，命中 thenable 按开发者错误抛出', () => {
  resetKitForTests()
  configure(makeFaces({ invoke: () => ({ brand: 'sync' }) }).faces)
  assert.deepEqual(weapp.callSync('getSystemInfoSync'), okResult({ brand: 'sync' }))

  configure(makeFaces({ invoke: async () => ({}) }).faces)
  assert.throws(() => weapp.callSync('scanCode'), /callSync/)
})

test('weapp.callSync：命中 rejecting thenable 抛开发者错误，且不留下未处理的拒绝', async () => {
  resetKitForTests()
  const unhandled = []
  const onUnhandled = (reason) => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)
  try {
    configure(makeFaces({ invoke: () => Promise.reject(new Error('async-fail')) }).faces)
    assert.throws(() => weapp.callSync('requestPayment'), /callSync/)
    // 显式计数：不依赖 runner 对 unhandledRejection 的默认处置
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(unhandled, [], '被拒绝的 Promise 必须就地消化')
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('weapp：缺 invoke 时抛开发者错误，不吞成 success:false', async () => {
  resetKitForTests()
  configure(makeFaces({ invoke: undefined }).faces)
  await assert.rejects(weapp.call('scanCode'), /invoke/)
  assert.throws(() => weapp.callSync('x'), /invoke/)
})

test('weapp 类型映射：不声明时 data 是 unknown，宿主 declare module 后自动带类型', () => {
  const entry = JSON.stringify(resolve(root, 'dist/native'))
  const resultEntry = JSON.stringify(resolve(root, 'dist/js-utils/result'))
  const probe = resolve(root, 'src/__probe-weapp.ts')

  const untyped = typeDiagnostics(probe, `import weapp from ${entry};
import type { Result } from ${resultEntry};
export async function probe() {
  const r = await weapp.call('login');
  const data: unknown = r.success ? r.data : r.error;
  const asDefault: Promise<Result<unknown>> = weapp.call('login');
  const syncDefault: Result<unknown> = weapp.callSync('getStorageSync');
  const message: string = syncDefault.error.message;
  return { data, asDefault, syncDefault, message };
}
`)
  assert.deepEqual(untyped, [], '未声明 NativeMethods 时不应有任何诊断')

  const declared = typeDiagnostics(probe, `import weapp from ${entry};
declare module ${entry} {
  interface NativeMethods {
    login: { code: string };
    getStorageSync: string | undefined;
  }
}
export async function probe() {
  const r = await weapp.call('login');
  const code: string = r.success ? r.data.code : '';
  const token = weapp.callSync('getStorageSync');
  const value: string | undefined = token.success ? token.data : undefined;
  const errorKind: string = token.error.kind;
  const other = await weapp.call('notDeclared');
  const fallback: unknown = other.success ? other.data : other.error;
  return { code, value, errorKind, fallback };
}
`)
  assert.deepEqual(declared, [], '声明后 call/callSync 应自动推断 data 类型')

  // 反证：探针本身真的在查类型，且类型来自 declare module 而非 any
  const noInfer = typeDiagnostics(probe, `import weapp from ${entry};
export async function probe() {
  const r = await weapp.call('login');
  const code: string = r.success ? r.data : '';
  return code;
}
`)
  assert.ok(noInfer.length > 0, '未声明时把 data 当 string 必须报错')

  const wrongInfer = typeDiagnostics(probe, `import weapp from ${entry};
declare module ${entry} {
  interface NativeMethods { login: { code: string } }
}
export async function probe() {
  const r = await weapp.call('login');
  const code: number = r.success ? r.data.code : 0;
  return code;
}
`)
  assert.ok(wrongInfer.length > 0, '声明后 data.code 是 string，赋给 number 必须报错')
})

test('resolveTaroMethod：只认自有函数，原型链成员与缺方法都抛', async () => {
  const { resolveTaroMethod } = await import(
    pathToFileURL(join(root, 'dist/app/taro-method.js')).href
  )
  const host = {
    name: 'taro-stub',
    call(target, ...args) { return [this.name, target, args] },
    setStorageSync(key, data) { return [key, data] },
  }
  const bound = resolveTaroMethod(host, 'call')
  assert.deepEqual(bound.apply(host, ['x', 1]), ['taro-stub', 'x', [1]])
  assert.deepEqual(resolveTaroMethod(host, 'setStorageSync')('k', 1), ['k', 1])

  for (const name of ['toString', 'constructor', 'hasOwnProperty', 'nope']) {
    assert.throws(() => resolveTaroMethod(host, name), /不存在或当前端不支持/, name)
  }
  assert.throws(() => resolveTaroMethod(null, 'call'), /不存在或当前端不支持/)
  assert.throws(() => resolveTaroMethod({ fn: 1 }, 'fn'), /不存在或当前端不支持/)

  // 函数型宿主也允许：宿主把 Taro 包装成函数对象时仍能解析自有方法
  const fnHost = function fnHost() {}
  fnHost.login = () => 'code'
  assert.equal(resolveTaroMethod(fnHost, 'login')(), 'code')

  // Proxy 未拦截 getOwnPropertyDescriptor 时按目标对象判定，仍能解析
  const proxied = new Proxy({ login: () => 'code' }, {})
  assert.equal(resolveTaroMethod(proxied, 'login')(), 'code')
})

test('weapp 类型映射：从聚合出口引 weapp 也能被 declare module 增强', () => {
  const probe = resolve(root, 'src/__probe-weapp-barrel.ts')
  const diagnostics = typeDiagnostics(probe, `import weapp from 'mp-taro-kit/native';
declare module 'mp-taro-kit/native' {
  interface NativeMethods { login: { code: string } }
}
export async function probe() {
  const r = await weapp.call('login');
  const code: string = r.success ? r.data.code : '';
  return code;
}
`)
  assert.deepEqual(diagnostics, [], '从 mp-taro-kit/native 引入时增强应同样生效')
})

test('统一配置里的 timeout:0 / router.warn:false 是显式值，不被 ?? 吞掉', () => {
  setKitConfig({ runtime: { request: { timeout: 0 }, router: { warn: false } } })
  assert.equal(getKitConfig().runtime.request.timeout, 0)
  assert.equal(getKitConfig().runtime.router.warn, false)
  setKitConfig({ runtime: { request: { timeout: 10_000 }, router: { warn: false } } })
})

test('发布产物类型允许请求级 loading 显式 undefined（strict）', () => {
  const probe = resolve(root, 'src/__probe-loading-optional.ts')
  const diagnostics = typeDiagnostics(probe, `import type { HttpInstanceOptions, RequestOverrides } from '../dist/http/types.js';
export const instance: HttpInstanceOptions = { baseURL: '', loading: undefined };
export const once: RequestOverrides = { loading: undefined };
`, { exactOptionalPropertyTypes: true, skipLibCheck: true })
  assert.deepEqual(diagnostics, [], '消费方读的是 dist 声明，严格模式下传 undefined 必须可赋值')
})

test('weapp.callOn：对象方法拼成 Result，回调与 Promise 两种实现都收', async () => {
  // 不 configure：callOn 直接作用在调用方给的对象上，不需要任何平台注入
  const manager = {
    getLatestUserKey(options) {
      options.success({ encryptKey: 'k', iv: 'iv' })
    },
  }
  assert.deepEqual(await weapp.callOn(manager, 'getLatestUserKey'), okResult({ encryptKey: 'k', iv: 'iv' }))

  const failPayload = { errMsg: 'getLatestUserKey:fail' }
  const failing = {
    getLatestUserKey(options) {
      options.fail(failPayload)
    },
  }
  const failed = await weapp.callOn(failing, 'getLatestUserKey')
  assert.equal(failed.success, false)
  assert.deepEqual(failed.error, {
    kind: 'native',
    message: 'getLatestUserKey:fail',
    cause: failPayload,
  })

  // 类型声明说返回 Promise、真机只认回调：两种都要接住，不能挂死
  const promisified = { getLatestUserKey: async () => ({ encryptKey: 'p' }) }
  assert.deepEqual(await weapp.callOn(promisified, 'getLatestUserKey'), okResult({ encryptKey: 'p' }))
})

test('weapp.callOn：不改写调用方 options，方法缺失与空接收对象落 success:false', async () => {
  const seen = []
  const manager = {
    run(options) {
      seen.push(Object.keys(options).sort())
      options.success(1)
    },
  }
  const options = { mode: 'a' }
  assert.deepEqual(await weapp.callOn(manager, 'run', options), okResult(1))
  assert.deepEqual(options, { mode: 'a' }, '宿主可能复用同一份 options，库不能往里塞 success/fail')
  assert.deepEqual(seen, [['fail', 'mode', 'success']])

  const missing = await weapp.callOn(manager, 'nope')
  assert.equal(missing.success, false)
  assert.equal(missing.error.kind, 'native')
  assert.match(missing.error.message, /nope/)

  const nullTarget = await weapp.callOn(null, 'run')
  assert.equal(nullTarget.success, false, '对象没取到时应明确失败，而不是抛到调用点上')
})

test('weapp.callOn：this 绑在接收对象上，同步抛错与原型方法都按原样处理', async () => {
  const target = {
    value: 7,
    read(options) { options.success(this.value) },
    boom() { throw new Error('boom') },
  }
  assert.deepEqual(await weapp.callOn(target, 'read'), okResult(7))

  const thrown = await weapp.callOn(target, 'boom')
  assert.equal(thrown.success, false)
  assert.equal(thrown.error.kind, 'native')
  assert.match(thrown.error.message, /boom/)

  class Manager {
    read(options) { options.success('from-proto') }
  }
  assert.deepEqual(await weapp.callOn(new Manager(), 'read'), okResult('from-proto'))
  const protoPollution = await weapp.callOn(new Manager(), 'toString')
  assert.equal(protoPollution.success, false, 'Object.prototype 上的名字不是 API')
})

test('weapp.callOnSync：原样返回；命中 thenable 按开发者错误抛出', () => {
  const manager = {
    // 确实同步返回结果的方法才归 callOnSync 管
    getKeyVersion() { return 3 },
    asyncMethod() { return Promise.resolve(1) },
  }
  assert.deepEqual(weapp.callOnSync(manager, 'getKeyVersion'), okResult(3))
  assert.throws(() => weapp.callOnSync(manager, 'asyncMethod'), /callOnSync/)
})

test('weapp.callOnSync：回调式方法会立刻拿到 undefined，文档口径是改用 callOn', async () => {
  const manager = {
    getRandomValues(options) {
      setTimeout(() => options.success?.({ randomValues: 'x' }), 0)
    },
  }
  // 已知限制：同步入口不接管回调，结果发生在返回之后
  assert.deepEqual(weapp.callOnSync(manager, 'getRandomValues', { length: 6 }), okResult(undefined))
  assert.deepEqual(
    await weapp.callOn(manager, 'getRandomValues', { length: 6 }),
    okResult({ randomValues: 'x' }),
  )
})

test('weapp.callOn：库接管 success/fail，调用方自己传的不会被调用', async () => {
  let userCalled = 0
  const manager = { run(options) { options.success('x') } }
  const result = await weapp.callOn(manager, 'run', { success: () => { userCalled += 1 } })
  assert.deepEqual(result, okResult('x'))
  assert.equal(userCalled, 0, '避免一次回调触发两处逻辑')
})

test('weapp.callOn：返回值 then 取值器抛错也落 success:false，不 reject 原始错误', async () => {
  const boom = new Error('rejected getter boom')
  const withThrowingThen = {}
  Object.defineProperty(withThrowingThen, 'then', {
    get() { throw boom },
  })
  const manager = { getLatestUserKey: () => withThrowingThen }
  const leaked = []
  const onLeak = (reason) => leaked.push(reason)
  process.on('unhandledRejection', onLeak)
  try {
    const result = await weapp.callOn(manager, 'getLatestUserKey')
    assert.equal(result.success, false)
    assert.equal(result.error.kind, 'native')
    assert.equal(result.error.message, 'rejected getter boom')
    assert.equal(result.error.cause, boom, '原始错误保留在 cause，但不从 Promise 里逃出去')
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.deepEqual(leaked, [])
  } finally {
    process.off('unhandledRejection', onLeak)
  }
})

test('weapp.callOn：回调与 thenable 同时存在时先到先得，后到的拒绝不成未处理拒绝', async () => {
  let rejectLate
  const late = new Promise((_, reject) => { rejectLate = reject })
  const manager = {
    dual(options) {
      options.success('from-callback')
      return late
    },
  }
  const leaked = []
  const onLeak = (reason) => leaked.push(reason)
  process.on('unhandledRejection', onLeak)
  try {
    assert.deepEqual(await weapp.callOn(manager, 'dual'), okResult('from-callback'))
    rejectLate(new Error('late reject'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.deepEqual(leaked, [], '后到的 thenable 拒绝必须被消化')
  } finally {
    process.off('unhandledRejection', onLeak)
  }
})

test('weapp.callOn：函数接收者不会命中 Function.prototype，取值器抛错落 success:false', async () => {
  const fn = function noop() {}
  for (const method of ['toString', 'bind', 'call', 'apply']) {
    const result = await weapp.callOn(fn, method)
    assert.equal(result.success, false, `${method} 不是平台能力`)
  }

  const throwing = {
    get boom() { throw new Error('getter boom') },
  }
  const failed = await weapp.callOn(throwing, 'boom')
  assert.equal(failed.success, false)
  assert.equal(failed.error.kind, 'native')
  assert.match(failed.error.message, /getter boom/)
  const syncFailed = weapp.callOnSync(throwing, 'boom')
  assert.equal(syncFailed.success, false)
  assert.equal(syncFailed.error.kind, 'native')
  assert.match(syncFailed.error.message, /getter boom/)
})

test('weapp.callOn：constructor / __proto__ 不是平台方法，不能被执行', async () => {
  let constructed = 0
  let protoCalled = 0
  // 必须用函数式构造器：class 的 constructor 不能脱离 new 调用，即使漏挡也只会落 success:false，
  // 测不出「构造器被执行」这个真正的问题。
  function LegacyManager() {
    constructed += 1
    this.hit = true
  }
  LegacyManager.prototype.getKey = (options) => { options.success('k') }
  const manager = new LegacyManager()
  // `__proto__` 平时会被原型链遍历挡在 Object.prototype 外，造一个自有属性才测得到守卫本身。
  Object.defineProperty(manager, '__proto__', {
    value: () => { protoCalled += 1 },
    configurable: true,
  })
  constructed = 0

  for (const method of ['constructor', '__proto__']) {
    // 同步入口先跑：漏挡时这里立刻返回 success:true 让断言失败，不会先把测试挂死
    const syncResult = weapp.callOnSync(manager, method)
    assert.equal(syncResult.success, false, `${method} 同步入口不能被当成方法调用`)
  }
  assert.equal(constructed, 0, '构造器不能被 callOnSync 触发')
  assert.equal(protoCalled, 0, '自有的 __proto__ 不能被 callOnSync 调用')
  for (const method of ['constructor', '__proto__']) {
    const asyncResult = await weapp.callOn(manager, method)
    assert.equal(asyncResult.success, false, `${method} 不能被当成方法调用`)
  }
  assert.equal(constructed, 0, '构造器不能被 callOn 触发')
  assert.equal(protoCalled, 0, '自有的 __proto__ 不能被 callOn 调用')
  assert.equal((await weapp.callOn(manager, 'getKey')).data, 'k', '正常方法不受影响')
})
