import test from 'node:test'
import assert from 'node:assert/strict'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from '@typescript/typescript6'
import {
  configure,
  getConfig,
  getFaces,
  request,
  get,
  post,
  joinUrl,
  navigateTo,
  navigateBack,
  buildUrl,
  weapp,
} from '../dist/core/index.js'
import { resetKitForTests } from '../dist/testing/index.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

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
  assert.throws(() => getConfig(), /configure/)
  assert.throws(() => getFaces(), /configure/)
  await assert.rejects(request({ url: '/x' }), /configure/)
  await assert.rejects(navigateTo({ url: '/a' }), /configure/)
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

test('configure() 合并默认值与覆盖值，重复调用整体覆盖', () => {
  resetKitForTests()
  const { faces } = makeFaces()
  configure(faces, { timeout: 500 })
  assert.equal(getConfig().timeout, 500)
  assert.equal(getConfig().debug, false)
  assert.deepEqual(getConfig().headers, {})
  configure(faces)
  assert.equal(getConfig().timeout, 10_000)
})

test('request：合并 header（大小写归一）、方法别名、URL 原样透传', async () => {
  resetKitForTests()
  const { faces, calls } = makeFaces()
  configure(faces, { headers: { 'X-Base': '1' } })
  const res = await get('/user', { header: { 'X-One': '2' } })
  assert.equal(res.success, true)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.data, { ok: true })
  assert.equal(calls[0].options.url, '/user')
  assert.equal(calls[0].options.method, 'GET')
  assert.deepEqual(calls[0].options.header, { 'x-base': '1', 'x-one': '2' })
  await post('/user', { data: { a: 1 } })
  assert.equal(calls[1].options.method, 'POST')
  await request({ url: 'https://other.example.com/x' })
  assert.equal(calls[2].options.url, 'https://other.example.com/x')
  assert.equal(joinUrl('', '/plain'), '/plain')
})

test('request：非 2xx 与平台异常都返回结果对象、不抛', async () => {
  resetKitForTests()
  const failingStatus = makeFaces({
    request: async () => ({ statusCode: 500, data: 'server error' }),
  })
  configure(failingStatus.faces)
  const r1 = await request({ url: '/x' })
  assert.equal(r1.success, false)
  assert.equal(r1.statusCode, 500)
  assert.equal(r1.error, 'HTTP 500')
  const offline = makeFaces({
    request: async () => {
      throw new Error('offline')
    },
  })
  configure(offline.faces)
  const r2 = await request({ url: '/x' })
  assert.equal(r2.success, false)
  assert.equal(r2.statusCode, 0)
  assert.match(r2.error, /offline/)
})

test('router：参数序列化、在途锁防连点、finally 释放、平台异常返回 false', async () => {
  resetKitForTests()
  const { faces, calls } = makeFaces()
  configure(faces)
  assert.equal(buildUrl('/pages/a', { id: 7, q: 'a b', skip: undefined }), '/pages/a?id=7&q=a%20b')
  assert.equal(buildUrl('/pages/a?x=1', { id: 2 }), '/pages/a?x=1&id=2')
  assert.equal(buildUrl('/pages/a'), '/pages/a')
  const [first, second] = await Promise.all([navigateTo({ url: '/a' }), navigateTo({ url: '/b' })])
  assert.deepEqual([first, second], [true, false])
  assert.equal(calls.filter((call) => call.kind === 'navigateTo').length, 1)
  assert.equal(await navigateBack(), true)
  const failing = makeFaces({
    navigateTo: async () => {
      throw new Error('route failed')
    },
  })
  configure(failing.faces)
  assert.equal(await navigateTo({ url: '/x' }), false)
  assert.equal(await navigateBack(), true)
})

test('weapp：只做 try/catch，成功值/错误值原样返回', async () => {
  resetKitForTests()

  const syncValue = { code: 'sync' }
  configure(makeFaces({ invoke: () => syncValue }).faces)
  assert.deepEqual(await weapp.call('login'), { success: true, data: syncValue })

  const asyncValue = { result: 'async' }
  configure(makeFaces({ invoke: async () => asyncValue }).faces)
  assert.deepEqual(await weapp.call('scanCode'), { success: true, data: asyncValue })

  const syncError = new Error('sync')
  configure(makeFaces({ invoke: () => { throw syncError } }).faces)
  const syncFailed = await weapp.call('x')
  assert.equal(syncFailed.success, false)
  assert.equal(syncFailed.error, syncError, '错误对象必须原样透传')

  const asyncError = { errMsg: 'requestPayment:fail cancel' }
  configure(makeFaces({ invoke: async () => { throw asyncError } }).faces)
  const asyncFailed = await weapp.call('requestPayment')
  assert.equal(asyncFailed.success, false)
  assert.equal(asyncFailed.error, asyncError, '错误对象必须原样透传')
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
  assert.deepEqual(await weapp.call('getStorageSync'), { success: true, data: undefined })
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
  assert.deepEqual(weapp.callSync('getSystemInfoSync'), { success: true, data: { brand: 'sync' } })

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
  const entry = JSON.stringify(resolve(root, 'dist/core/weapp'))
  const probe = resolve(root, 'src/__probe-weapp.ts')

  const untyped = typeDiagnostics(probe, `import { weapp } from ${entry};
import type { WeappResult } from ${entry};
export async function probe() {
  const r = await weapp.call('login');
  const data: unknown = r.success ? r.data : r.error;
  const asDefault: Promise<WeappResult<unknown>> = weapp.call('login');
  const syncDefault: WeappResult<unknown> = weapp.callSync('getStorageSync');
  return { data, asDefault, syncDefault };
}
`)
  assert.deepEqual(untyped, [], '未声明 WeappMethods 时不应有任何诊断')

  const declared = typeDiagnostics(probe, `import { weapp } from ${entry};
declare module ${entry} {
  interface WeappMethods {
    login: { code: string };
    getStorageSync: string | undefined;
  }
}
export async function probe() {
  const r = await weapp.call('login');
  const code: string = r.success ? r.data.code : '';
  const token = weapp.callSync('getStorageSync');
  const value: string | undefined = token.success ? token.data : undefined;
  const other = await weapp.call('notDeclared');
  const fallback: unknown = other.success ? other.data : other.error;
  return { code, value, fallback };
}
`)
  assert.deepEqual(declared, [], '声明后 call/callSync 应自动推断 data 类型')

  // 反证：探针本身真的在查类型，且类型来自 declare module 而非 any
  const noInfer = typeDiagnostics(probe, `import { weapp } from ${entry};
export async function probe() {
  const r = await weapp.call('login');
  const code: string = r.success ? r.data : '';
  return code;
}
`)
  assert.ok(noInfer.length > 0, '未声明时把 data 当 string 必须报错')

  const wrongInfer = typeDiagnostics(probe, `import { weapp } from ${entry};
declare module ${entry} {
  interface WeappMethods { login: { code: string } }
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
  const diagnostics = typeDiagnostics(probe, `import { weapp } from 'mp-taro-kit/core';
declare module 'mp-taro-kit/core/weapp' {
  interface WeappMethods { login: { code: string } }
}
export async function probe() {
  const r = await weapp.call('login');
  const code: string = r.success ? r.data.code : '';
  return code;
}
`)
  assert.deepEqual(diagnostics, [], '从 mp-taro-kit/core 引入时增强应同样生效')
})

test('configure 的 timeout:0 / debug:false 是显式覆盖，不被 ?? 吞掉', () => {
  const { faces } = makeFaces()
  configure(faces, { timeout: 0, debug: false })
  assert.equal(getConfig().timeout, 0)
  assert.equal(getConfig().debug, false)
})

test('发布产物类型允许请求级 loading 显式 undefined（strict）', () => {
  const probe = resolve(root, 'src/__probe-loading-optional.ts')
  const diagnostics = typeDiagnostics(probe, `import type { HttpInstanceOptions, RequestOverrides } from '../dist/core/http/types.js';
export const instance: HttpInstanceOptions = { baseURL: '', loading: undefined };
export const once: RequestOverrides = { loading: undefined };
`, { exactOptionalPropertyTypes: true, skipLibCheck: true })
  assert.deepEqual(diagnostics, [], '消费方读的是 dist 声明，严格模式下传 undefined 必须可赋值')
})
