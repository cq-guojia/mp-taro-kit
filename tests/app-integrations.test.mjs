/**
 * 可选集成契约与 app 装配语义：
 * - contract.ts 的品牌收集 / 排序 / 重名 / 重放 / 指纹稳定性 / 特殊值序列化；
 * - createKitApp 的相位顺序、缺席 cleanup、参数校验、抛错后指纹不提交；
 * - withHttp / withShare / withNavBar / withBehaviors / onLifecycleStop 的运行时重放与清理。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'

const taroStub = `
const noop = () => {}
export const useDidShow = noop
export const useDidHide = noop
export const useLoad = noop
export const useReady = noop
export const useUnload = noop
export const useShareAppMessage = noop
export default {
  getApp: () => globalThis.__mptkTestApp,
  getCurrentPages: () => [{ route: 'pages/share/index', options: { a: '1', $taroFrom: 'ignored' } }],
  createSelectorQuery: () => ({ select: () => ({ boundingClientRect: () => {} }), exec: (cb) => cb([null]) }),
${TARO_COMMON_API}
  getWindowInfo: () => ({ statusBarHeight: 20, screenHeight: 812, windowWidth: globalThis.__mptkWindowWidth ?? 375, safeArea: { bottom: 778 } }),
  onWindowResize: (fn) => { (globalThis.__mptkAppResizeListeners ??= []).push(fn) },
  offWindowResize: (fn) => {
    const list = globalThis.__mptkAppResizeListeners
    if (!Array.isArray(list)) return
    const index = list.indexOf(fn)
    if (index >= 0) list.splice(index, 1)
  },
}
`
const jsxStub = `
export const jsx = (t, p, ...c) => ({ t, p, c })
export const jsxs = jsx
export const Fragment = Symbol('fragment')
`
const reactStub = `
const R = {
  createElement: (t, p, ...c) => ({ t, p, c }),
  useState: () => [undefined, () => {}],
  useEffect: () => {},
  useMemo: (f) => f(),
  useRef: () => ({ current: null }),
  useContext: () => undefined,
  createContext: () => ({ Provider: () => null }),
  forwardRef: (f) => f,
  memo: (f) => f,
  useCallback: (f) => f,
}
export default R
export const { createElement, useState, useEffect, useMemo, useRef, useContext, createContext, forwardRef, memo, useCallback } = R
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/taro') return { url: 'mptk:taro', shortCircuit: true }
    if (specifier === 'react/jsx-runtime') return { url: 'mptk:jsx', shortCircuit: true }
    if (specifier === 'react') return { url: 'mptk:react', shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk:taro') return { format: 'module', shortCircuit: true, source: taroStub }
    if (url === 'mptk:jsx') return { format: 'module', shortCircuit: true, source: jsxStub }
    if (url === 'mptk:react') return { format: 'module', shortCircuit: true, source: reactStub }
    return next(url, context)
  },
})

const contract = await import('../dist/app/integrations/contract.js')
const {
  KIT_INTEGRATION,
  defineKitIntegration,
  isKitIntegration,
  collectIntegrations,
  fingerprintOf,
  fingerprintValue,
  runIntegrationPhase,
} = contract

const contractCopy = await import('../dist/app/integrations/contract.js?copy=2')

const appEntry = await import('../dist/app/index.js')
const { createKitApp } = appEntry.default
const { withHttp, withShare, withNavBar, withBehaviors, withSecondFloor } = appEntry
const { getHttp, configureHttp } = (await import('../dist/http/index.js')).default
const { registerPageShare, dispatchShare } = await import('../dist/share/registry.js')
const { currentSharePagePath, setShareCurrentPagePathProvider } = await import('../dist/share/platform.js')
const { getNavBarHomePolicy, resolveNavBarLeft, setNavBarHomePolicy } = await import('../dist/nav-bar/home.js')
const { getNavBarPresets } = await import('../dist/nav-bar/preset.js')
const { getBehaviorRegistry } = await import('../dist/behaviors/registry.js')
const { getSecondFloorPolicy } = await import('../dist/kit-page/second-floor-policy.js')
const { getLifecycleStopHandler } = await import('../dist/app/lifecycle-stop.js')
const { resetKitForTests } = await import('../dist/testing/index.js')
const { getPxPerRpx } = await import('../dist/utils/css-length.js')

test('契约：品牌键跨副本一致，defineKitIntegration 补默认 order 并校验入参', () => {
  assert.equal(KIT_INTEGRATION, Symbol.for('mptk.kit-integration'), '品牌键必须是 Symbol.for，主包与分包才能互认')
  const integration = defineKitIntegration({ name: 'demo', replay: 'always', options: {} })
  assert.equal(integration.order, 0, '未写 order 默认 0')
  assert.equal(integration[KIT_INTEGRATION], true)
  assert.equal(isKitIntegration(integration), true)
  assert.equal(isKitIntegration({ name: 'demo' }), false)
  assert.equal(isKitIntegration(null), false)

  assert.throws(() => defineKitIntegration(null), /描述对象/)
  assert.throws(() => defineKitIntegration({ name: '', replay: 'always', options: {} }), /非空 name/)
  assert.throws(() => defineKitIntegration({ name: 'x', replay: 'always', options: {}, order: Infinity }), /有限数字/)
  assert.throws(() => defineKitIntegration({ name: 'x', replay: 'once', options: {} }), /只能是 always \/ fingerprint \/ independent/)
  assert.throws(() => defineKitIntegration({ name: 'x', replay: 'always', options: {}, apply: 'nope' }), /apply 必须是函数/)
  assert.throws(() => defineKitIntegration({ name: 'x', replay: 'always', options: {}, install: 1 }), /install 必须是函数/)
  assert.throws(() => defineKitIntegration({ name: 'x', replay: 'always', options: {}, cleanup: 1 }), /cleanup 必须是函数/)
  assert.throws(() => defineKitIntegration({ name: 'x', replay: 'always', options: {}, fingerprint: 1 }), /fingerprint 必须是函数/)
})

test('契约：collectIntegrations 只收品牌对象，按 order + name 稳定排序，重名抛错', () => {
  const plain = { name: 'plain' }
  const b = defineKitIntegration({ name: 'b', order: 2, replay: 'always', options: {} })
  const a2 = defineKitIntegration({ name: 'a', order: 1, replay: 'always', options: {} })
  const a1 = defineKitIntegration({ name: 'a', order: 1, replay: 'always', options: {} })
  const z = defineKitIntegration({ name: 'z', order: 0, replay: 'always', options: {} })
  const collected = collectIntegrations({ plain, b, a2, z })
  assert.deepEqual(collected.map((item) => item.name), ['z', 'a', 'b'])
  const sameOrderB = defineKitIntegration({ name: 'b', order: 1, replay: 'always', options: {} })
  const sameOrderA = defineKitIntegration({ name: 'a', order: 1, replay: 'always', options: {} })
  assert.deepEqual(collectIntegrations({ b: sameOrderB, a: sameOrderA }).map((item) => item.name), ['a', 'b'], '同 order 按 name 排序')
  assert.deepEqual(collectIntegrations({ a: sameOrderA, b: sameOrderB }).map((item) => item.name), ['a', 'b'], '排序与传入顺序无关')
  assert.throws(() => collectIntegrations({ first: a1, second: a2 }), /重复的集成对象 a/)
  assert.throws(() => collectIntegrations(null), /需要 options 对象/)
  const forged = { [KIT_INTEGRATION]: true, name: 'forged', order: 0, replay: 'always', options: {}, apply: 1 }
  assert.throws(() => collectIntegrations({ forged }), /apply 必须是函数/, '带品牌但字段非法的对象必须拒绝')
})

test('指纹：对象键顺序无关、特殊值与循环引用稳定且可 JSON 序列化', () => {
  const first = JSON.stringify(fingerprintValue({
    b: 1,
    a: { y: 2, x: [1, undefined, NaN, Infinity, -Infinity] },
  }))
  const second = JSON.stringify(fingerprintValue({
    a: { x: [1, undefined, NaN, Infinity, -Infinity], y: 2 },
    b: 1,
  }))
  assert.equal(first, second, '键顺序不同必须得到同一指纹')

  const map1 = JSON.stringify(fingerprintValue(new Map([['b', 2], ['a', 1]])))
  const map2 = JSON.stringify(fingerprintValue(new Map([['a', 1], ['b', 2]])))
  assert.equal(map1, map2, 'Map 条目顺序不影响指纹')
  assert.notEqual(map1, JSON.stringify(fingerprintValue(new Set([['a', 1], ['b', 2]]))), 'Map 与 Set 不能撞指纹')

  const set1 = JSON.stringify(fingerprintValue(new Set([2, 1])))
  const set2 = JSON.stringify(fingerprintValue(new Set([1, 2])))
  assert.equal(set1, set2, 'Set 值顺序不影响指纹')

  const special = {
    date: new Date('2026-01-01T00:00:00.000Z'),
    badDate: new Date(NaN),
    re: /a+b/gi,
    big: 10n,
    sym: Symbol.for('demo'),
    localSym: Symbol('local'),
    fn: () => 1,
    undef: undefined,
  }
  const serialized = JSON.stringify(fingerprintValue(special))
  assert.match(serialized, /\$type":"date"/)
  assert.match(serialized, /Invalid Date/)
  assert.match(serialized, /\$type":"regexp","source":"a\+b","flags":"gi"/)
  assert.match(serialized, /\$type":"bigint","value":"10"/)
  assert.match(serialized, /global:demo/)
  assert.match(serialized, /local:local/)
  assert.match(serialized, /\$type":"function"/)
  assert.match(serialized, /\$type":"undefined"/)

  const circular = {}
  circular.self = circular
  assert.match(JSON.stringify(fingerprintValue(circular)), /\$type":"circular"/)

  class Custom {}
  assert.match(JSON.stringify(fingerprintValue(new Custom())), /"ctor":"Custom"/)

  const localA = Symbol('same')
  const localB = Symbol('same')
  assert.notEqual(
    JSON.stringify(fingerprintValue({ local: localA })),
    JSON.stringify(fingerprintValue({ local: localB })),
    '不同本地 symbol 不能因 description 相同而撞指纹',
  )
  assert.equal(
    JSON.stringify(fingerprintValue({ local: localA })),
    JSON.stringify(fingerprintValue({ local: localA })),
    '同一本地 symbol 指纹稳定',
  )
  const symbolKey = Symbol('field')
  const symbolObject = { [symbolKey]: 1 }
  assert.match(JSON.stringify(fingerprintValue(symbolObject)), /symbol-key/, 'symbol 键要带类型标签参与指纹')
  assert.notEqual(
    JSON.stringify(fingerprintValue(symbolObject)),
    JSON.stringify(fingerprintValue({})),
    'symbol 键属性不能丢',
  )
  assert.notEqual(
    JSON.stringify(fingerprintValue(symbolObject)),
    JSON.stringify(fingerprintValue({ [Symbol('field')]: 1 })),
    '不同 symbol 键要区分',
  )

  assert.notEqual(
    JSON.stringify(fingerprintValue(-0)),
    JSON.stringify(fingerprintValue(0)),
    '-0 与 0 不能撞指纹',
  )
  const sparse = new Array(1)
  assert.notEqual(
    JSON.stringify(fingerprintValue(sparse)),
    JSON.stringify(fingerprintValue([null])),
    '稀疏数组的空洞不能与 null 混淆',
  )
  assert.notEqual(
    JSON.stringify(fingerprintValue([undefined])),
    JSON.stringify(fingerprintValue(sparse)),
    '稀疏数组的空洞不能与 undefined 混淆',
  )
  const arrayWithProp = [1]
  arrayWithProp.x = 2
  assert.notEqual(
    JSON.stringify(fingerprintValue(arrayWithProp)),
    JSON.stringify(fingerprintValue([1])),
    '数组额外自有属性不能丢',
  )
  for (const fake of [
    Object.create(Date.prototype),
    Object.create(RegExp.prototype),
    Object.create(Map.prototype),
    Object.create(Set.prototype),
  ]) {
    assert.doesNotThrow(() => JSON.stringify(fingerprintValue(fake)), '伪原型对象不能让指纹抛错')
  }
  assert.notEqual(
    JSON.stringify(fingerprintValue(Object.create(Date.prototype))),
    JSON.stringify(fingerprintValue(new Date(0))),
    '伪 Date 不能与真实 Date 撞指纹',
  )

  const options = defineKitIntegration({ name: 'opts', replay: 'fingerprint', options: { a: 1, b: 2 } })
  assert.equal(fingerprintOf(options), JSON.stringify(fingerprintValue({ a: 1, b: 2 })))
  const custom = defineKitIntegration({
    name: 'custom',
    replay: 'fingerprint',
    options: {},
    fingerprint: () => new Date('2026-01-01T00:00:00.000Z'),
  })
  assert.match(fingerprintOf(custom), /2026-01-01T00:00:00\.000Z/)
  const fn1 = () => 1
  const fn2 = () => 2
  const fn1First = defineKitIntegration({ name: 'fn-a', replay: 'fingerprint', options: { cb: fn1 } })
  const fn1Second = defineKitIntegration({ name: 'fn-b', replay: 'fingerprint', options: { cb: fn1 } })
  const fn2Options = defineKitIntegration({ name: 'fn-c', replay: 'fingerprint', options: { cb: fn2 } })
  assert.equal(fingerprintOf(fn1First), fingerprintOf(fn1Second), '同一函数在两个集成里指纹一致')
  assert.notEqual(fingerprintOf(fn1First), fingerprintOf(fn2Options), '不同函数不能撞指纹')
  assert.deepEqual(
    fingerprintValue(fn1),
    contractCopy.fingerprintValue(fn1),
    '跨模块副本对同一函数分到同一个 id',
  )

  const crossSymbol = Symbol('cross')
  assert.deepEqual(
    fingerprintValue({ s: crossSymbol }),
    contractCopy.fingerprintValue({ s: crossSymbol }),
    '跨模块副本对同一本地 symbol 分到同一个 id',
  )
  assert.notEqual(
    JSON.stringify(fingerprintValue({ s: Symbol('cross') })),
    JSON.stringify(contractCopy.fingerprintValue({ s: Symbol('cross') })),
    '两个不同本地 symbol 跨副本也不能撞指纹',
  )
  const crossSymbolKey = Symbol('cross-key')
  assert.deepEqual(
    fingerprintValue({ [crossSymbolKey]: 1 }),
    contractCopy.fingerprintValue({ [crossSymbolKey]: 1 }),
    '跨模块副本对同一 symbol 键分到同一个 id',
  )

  assert.notEqual(
    JSON.stringify(fingerprintValue(Object.create(null))),
    JSON.stringify(fingerprintValue({})),
    'null 原型对象不能与普通对象撞指纹',
  )
  const makeClass = () => class Duplicate { constructor() { this.v = 1 } }
  const First = makeClass()
  const Second = makeClass()
  assert.equal(First.name, 'Duplicate')
  assert.equal(Second.name, 'Duplicate')
  assert.notEqual(
    JSON.stringify(fingerprintValue(new First())),
    JSON.stringify(fingerprintValue(new Second())),
    '同名但不同身份的类不能撞指纹',
  )

  const mapA = new Map([[{ k: 1 }, 'a'], [{ k: 1 }, 'b']])
  const mapB = new Map([[{ k: 1 }, 'b'], [{ k: 1 }, 'a']])
  assert.equal(
    JSON.stringify(fingerprintValue(mapA)),
    JSON.stringify(fingerprintValue(mapB)),
    'Map 键指纹相同而值不同时，仍按值排序保证条目顺序无关',
  )

  const shared = { v: 1 }
  assert.doesNotMatch(
    JSON.stringify(fingerprintValue({ a: shared, b: shared })),
    /\$type":"circular"/,
    '同一非环对象复用不是循环引用',
  )
  const selfRoot = {}
  selfRoot.self = selfRoot
  const nestedLoop = { child: {} }
  nestedLoop.child.self = nestedLoop.child
  assert.match(JSON.stringify(fingerprintValue(selfRoot)), /"\$type":"circular","depth":1/, '顶层自环记深度 1')
  assert.match(JSON.stringify(fingerprintValue(nestedLoop)), /"\$type":"circular","depth":2/, '嵌套自环记自身深度，同形结构不能撞指纹')
  assert.notEqual(
    JSON.stringify(fingerprintValue(selfRoot)),
    JSON.stringify(fingerprintValue(nestedLoop)),
    '环指向不同深度必须区分',
  )
})

test('相位调度：install 每次跑，independent 独立判指纹，fingerprint 随总指纹，always 每次跑', () => {
  const events = []
  const mk = (name, replay, replayFingerprint) => defineKitIntegration({
    name,
    replay,
    options: {},
    fingerprint: replayFingerprint,
    install: () => events.push(`install:${name}`),
    apply: (ctx) => events.push(`apply:${name}:${ctx.fingerprintChanged}`),
  })
  const items = [
    mk('fp', 'fingerprint'),
    mk('ind', 'independent', () => 'ind-v1'),
    mk('always', 'always'),
  ]
  const slots = { integrationFingerprints: new Map() }

  runIntegrationPhase(items, 'fingerprint', { fingerprintChanged: true }, slots)
  runIntegrationPhase(items, 'independent', { fingerprintChanged: true }, slots)
  runIntegrationPhase(items, 'install', { fingerprintChanged: true }, slots)
  runIntegrationPhase(items, 'always', { fingerprintChanged: true }, slots)
  assert.deepEqual(events, [
    'apply:fp:true',
    'apply:ind:true',
    'install:fp', 'install:ind', 'install:always',
    'apply:always:true',
  ])

  events.length = 0
  runIntegrationPhase(items, 'fingerprint', { fingerprintChanged: false }, slots)
  runIntegrationPhase(items, 'independent', { fingerprintChanged: false }, slots)
  runIntegrationPhase(items, 'install', { fingerprintChanged: false }, slots)
  runIntegrationPhase(items, 'always', { fingerprintChanged: false }, slots)
  assert.deepEqual(events, [
    'install:fp', 'install:ind', 'install:always',
    'apply:always:false',
  ], '总指纹未变且独立指纹相同：只重跑 install 与 always')
})

test('createKitApp 参数校验：非对象 / 旧 kitPage 容器 / 未包装的裸对象给明确报错', () => {
  resetKitForTests()
  try {
    assert.throws(() => createKitApp(() => null, null), /第二个参数必须是对象/)
    assert.throws(() => createKitApp(() => null, []), /第二个参数必须是对象/)
    assert.throws(() => createKitApp(() => null, 1), /第二个参数必须是对象/)
    assert.throws(
      () => createKitApp(() => null, { kitPage: { onLifecycleStop: () => {} } }),
      /选项 kitPage 不是集成对象.*旧 kitPage 容器已移除/,
    )
    assert.throws(
      () => createKitApp(() => null, { http: { instances: { api: {} } } }),
      /选项 http 不是集成对象.*withXxx\(\)/,
    )
    assert.throws(
      () => createKitApp(() => null, { kitPage: undefined }),
      /选项 kitPage 不是集成对象/,
      '未知字段即使值是 undefined 也不能静默放过',
    )
    assert.doesNotThrow(() => createKitApp(() => null, { theme: undefined, http: undefined }))
  } finally {
    resetKitForTests()
  }
})

test('createKitApp 相位顺序与缺席清理：清理后重新加入会再次 apply', () => {
  resetKitForTests()
  const events = []
  const mk = (name, order, replay) => defineKitIntegration({
    name,
    order,
    replay,
    options: { name },
    install: () => events.push(`install:${name}`),
    apply: () => events.push(`apply:${name}`),
    cleanup: () => events.push(`cleanup:${name}`),
  })
  try {
    const fp = mk('fp', 1, 'fingerprint')
    const ind = mk('ind', 2, 'independent')
    const always = mk('always', 3, 'always')
    createKitApp(() => null, { fp, ind, always })
    assert.deepEqual(events, [
      'apply:fp', 'apply:ind',
      'install:fp', 'install:ind', 'install:always',
      'apply:always',
    ])

    events.length = 0
    createKitApp(() => null, { fp, ind, always })
    assert.deepEqual(events, [
      'install:fp', 'install:ind', 'install:always',
      'apply:always',
    ], '同配置：fingerprint / independent 不重放')

    events.length = 0
    createKitApp(() => null, { fp, always })
    assert.deepEqual(events, [
      'cleanup:ind',
      'install:fp', 'install:always',
      'apply:always',
    ], '移除的集成必须 cleanup')

    events.length = 0
    createKitApp(() => null, { fp, ind, always })
    assert.deepEqual(events, [
      'apply:ind',
      'install:fp', 'install:ind', 'install:always',
      'apply:always',
    ], '缺席清理后独立指纹槽被删，重新加入必须重新 apply')
  } finally {
    resetKitForTests()
  }
})

test('同一集成从 independent 切到 always 再切回 independent 不沿用旧独立指纹槽', () => {
  resetKitForTests()
  const events = []
  const make = (replay) => defineKitIntegration({
    name: 'switch-replay',
    replay,
    options: { version: 1 },
    apply: () => events.push(`apply:${replay}`),
  })
  try {
    createKitApp(() => null, { integration: make('independent') })
    assert.deepEqual(events, ['apply:independent'])
    events.length = 0
    createKitApp(() => null, { integration: make('always') })
    assert.deepEqual(events, ['apply:always'])
    events.length = 0
    createKitApp(() => null, { integration: make('independent') })
    assert.deepEqual(events, ['apply:independent'], '切回 independent 必须重新 apply，不能命中旧独立指纹槽')
  } finally {
    resetKitForTests()
  }
})

test('缺席清理：没有 cleanup 的集成也删除独立指纹槽，重新加入必须重放', () => {
  resetKitForTests()
  let applies = 0
  const ind = defineKitIntegration({
    name: 'ind',
    replay: 'independent',
    options: { version: 1 },
    apply: () => { applies += 1 },
  })
  try {
    createKitApp(() => null, { ind })
    assert.equal(applies, 1)
    createKitApp(() => null)
    createKitApp(() => null, { ind })
    assert.equal(applies, 2, '缺席后独立指纹槽被删除，同配置重新加入必须再次 apply')

    const { withHttp } = appEntry
    createKitApp(() => null, { http: withHttp({ instances: { api: { baseURL: 'https://a.test' } } }) })
    assert.equal(getHttp('api').baseURL, 'https://a.test')
    createKitApp(() => null)
    configureHttp({ instances: {} })
    createKitApp(() => null, { http: withHttp({ instances: { api: { baseURL: 'https://a.test' } } }) })
    assert.equal(getHttp('api').baseURL, 'https://a.test', 'withHttp 缺席后重新加入不能被旧独立指纹槽跳过')
  } finally {
    resetKitForTests()
  }
})

test('任一相位或 cleanup 抛错都清空缓存，下次同配置或回退旧配置都完整重放', () => {
  resetKitForTests()
  try {
    const cases = [
      { label: 'fingerprint.apply', replay: 'fingerprint', hook: 'apply' },
      { label: 'independent.apply', replay: 'independent', hook: 'apply' },
      { label: 'install', replay: 'fingerprint', hook: 'install' },
      { label: 'always.apply', replay: 'always', hook: 'apply' },
    ]
    for (const item of cases) {
      let calls = 0
      const descriptor = {
        name: `flaky-${item.hook}-${item.replay}`,
        replay: item.replay,
        options: {},
        [item.hook]() {
          calls += 1
          if (calls === 1) throw new Error(`boom:${item.label}`)
        },
      }
      const flaky = defineKitIntegration(descriptor)
      assert.throws(() => createKitApp(() => null, { flaky }), new RegExp(`boom:${item.label.replace('.', '\\.')}`), item.label)
      createKitApp(() => null, { flaky })
      assert.equal(calls, 2, `${item.label} 抛错后下次相同配置必须重试`)
    }

    // 相位抛错后回退旧配置：不能被旧提交指纹误判为「没变」而跳过重放。
    let current = ''
    const makeStateful = (value, extra) => ({
      ...(extra ? { flaky: extra } : {}),
      stateful: defineKitIntegration({
        name: 'stateful',
        order: 1,
        replay: 'fingerprint',
        options: { value },
        apply: () => { current = value },
      }),
    })
    createKitApp(() => null, makeStateful('A'))
    assert.equal(current, 'A')
    const boom = defineKitIntegration({
      name: 'boom',
      order: 2,
      replay: 'always',
      options: {},
      apply: () => { throw new Error('always-boom') },
    })
    assert.throws(() => createKitApp(() => null, makeStateful('B', boom)), /always-boom/)
    assert.equal(current, 'B', 'fingerprint 相位在 always 抛错前已写入新值')
    createKitApp(() => null, makeStateful('A'))
    assert.equal(current, 'A', '回退旧配置时必须重放，不能残留 B')

    // cleanup 抛错：缓存清空、下次重试 cleanup；重新加入同配置也重放。
    let cleanupCalls = 0
    let applyCalls = 0
    const cleaned = defineKitIntegration({
      name: 'cleaned',
      replay: 'fingerprint',
      options: { version: 1 },
      apply: () => { applyCalls += 1 },
      cleanup: () => {
        cleanupCalls += 1
        if (cleanupCalls === 1) throw new Error('cleanup-boom')
      },
    })
    createKitApp(() => null, { cleaned })
    assert.equal(applyCalls, 1)
    assert.throws(() => createKitApp(() => null), /cleanup-boom/)
    createKitApp(() => null)
    assert.equal(cleanupCalls, 2, 'cleanup 抛错后下次仍要重试清理')
    createKitApp(() => null, { cleaned })
    assert.equal(applyCalls, 2, '清理后重新加入同配置必须重放')
  } finally {
    resetKitForTests()
  }
})

test('缺席清理逐个提交：已清理项在中途抛错后不被重复 cleanup', () => {
  resetKitForTests()
  const cleaned = []
  let secondCalls = 0
  const first = defineKitIntegration({
    name: 'first',
    replay: 'fingerprint',
    options: { n: 1 },
    cleanup: () => cleaned.push('first'),
  })
  const second = defineKitIntegration({
    name: 'second',
    replay: 'fingerprint',
    options: { n: 2 },
    cleanup: () => {
      secondCalls += 1
      if (secondCalls === 1) throw new Error('second-boom')
      cleaned.push('second')
    },
  })
  try {
    createKitApp(() => null, { first, second })
    assert.throws(() => createKitApp(() => null), /second-boom/)
    assert.deepEqual(cleaned, ['first'], '第一个缺席集成已清理成功')
    createKitApp(() => null)
    assert.equal(secondCalls, 2, '失败的 cleanup 下次仍要重试')
    assert.deepEqual(cleaned, ['first', 'second'], '已清理成功的集成不得重复 cleanup')
    createKitApp(() => null)
    assert.deepEqual(cleaned, ['first', 'second'], '全部清理完成后不再重复')
  } finally {
    resetKitForTests()
  }
})

test('createKitApp 集成相位抛错后不提交总指纹，相同配置下次重试', () => {
  resetKitForTests()
  let calls = 0
  const changes = []
  const flaky = defineKitIntegration({
    name: 'flaky',
    replay: 'fingerprint',
    options: { version: 1 },
    apply(ctx) {
      calls += 1
      changes.push(ctx.fingerprintChanged)
      if (calls === 1) throw new Error('phase-boom')
    },
  })
  try {
    assert.throws(() => createKitApp(() => null, { flaky }), /phase-boom/)
    createKitApp(() => null, { flaky })
    assert.deepEqual(changes, [true, true], '首轮抛错后指纹未提交，次轮相同配置仍按变更重放')
  } finally {
    resetKitForTests()
  }
})

test('withShare：总指纹重放、不传即清空全局分享配置；默认分享路径回落 app 槽', () => {
  resetKitForTests()
  try {
    registerPageShare('share-page', () => ({ title: 'page' }))
    setShareCurrentPagePathProvider(() => '/custom/share/path')
    const payload = {}
    createKitApp(() => null, {
      share: withShare({ transform: (result) => ({ ...(result ?? {}), title: 'global-transform' }) }),
    })
    assert.equal(currentSharePagePath(), '/custom/share/path', 'withShare 不应覆盖分享专用 provider')
    assert.equal(dispatchShare('share-page', payload).title, 'global-transform')

    createKitApp(() => null, {
      share: withShare({ transform: (result) => ({ ...(result ?? {}), title: 'next-transform' }) }),
    })
    assert.equal(dispatchShare('share-page', payload).title, 'next-transform', 'share 配置变化随总指纹重放')

    createKitApp(() => null)
    assert.equal(dispatchShare('share-page', payload).title, 'page', '不传 share 时清空旧全局配置')

    resetKitForTests()
    createKitApp(() => null, { share: withShare({}) })
    assert.equal(currentSharePagePath(), '/pages/share/index?a=1', '默认分享路径从 core 注入的当前页 URL 槽读取')
    resetKitForTests()
    createKitApp(() => null)
    assert.equal(currentSharePagePath(), '/pages/share/index?a=1', '不传 share 时分享路径仍回落 core 共享槽')
  } finally {
    resetKitForTests()
  }
})

test('withNavBar：显式策略每次重设，缺席清空，默认未配时懒读 app 配置', () => {
  resetKitForTests()
  try {
    globalThis.__mptkTestApp = {
      config: {
        entryPagePath: 'pages/entry/index',
        pages: ['pages/first/index'],
        tabBar: { list: [{ pagePath: 'pages/mine/index' }] },
      },
    }
    const presets = { 'immersed-fade': { immersed: true, scrollFade: true } }
    createKitApp(() => null, { navBar: withNavBar({ home: '/pages/custom/index', presets }) })
    assert.equal(getNavBarHomePolicy().home, '/pages/custom/index')
    assert.equal('presets' in getNavBarHomePolicy(), false, 'presets 不混进回首页策略对象')
    assert.equal(getNavBarPresets()['immersed-fade'], presets['immersed-fade'], '导航栏命名档案随 withNavBar 注入')
    const explicit = resolveNavBarLeft({ route: 'pages/detail/index', stack: ['pages/detail/index'] })
    assert.equal(explicit.target?.path, 'pages/custom/index')

    createKitApp(() => null)
    assert.deepEqual(getNavBarHomePolicy(), {}, '不传 navBar 时清空旧策略')
    assert.deepEqual(getNavBarPresets(), {}, '不传 navBar 时清空旧档案')
    const fallback = resolveNavBarLeft({ route: 'pages/detail/index', stack: ['pages/detail/index'] })
    assert.equal(fallback.target?.path, 'pages/entry/index', '未配 navBar 时懒读 app 配置 entryPagePath')

    delete globalThis.__mptkTestApp.config.entryPagePath
    const second = resolveNavBarLeft({ route: 'pages/detail/index', stack: ['pages/detail/index'] })
    assert.equal(second.target?.path, 'pages/first/index', 'entryPagePath 缺失回退 pages[0]')

    createKitApp(() => null, { navBar: withNavBar({}) })
    const tab = resolveNavBarLeft({ route: 'pages/mine/index', stack: ['pages/mine/index'] })
    assert.equal(tab.action, 'none', 'tabBar 清单默认懒读 app 配置')
  } finally {
    delete globalThis.__mptkTestApp
    setNavBarHomePolicy()
    resetKitForTests()
    assert.deepEqual(getNavBarPresets(), {}, 'resetKitForTests 清空档案单例')
  }
})

test('装配时序：集成相位与停止回调先于 startup.init，init 内可读到已注入的停止处理器', () => {
  resetKitForTests()
  const events = []
  let handlerAtInit = null
  try {
    const marker = defineKitIntegration({
      name: 'order-check',
      replay: 'always',
      options: {},
      apply: () => events.push('apply:always'),
    })
    createKitApp(() => null, {
      marker,
      onLifecycleStop: () => true,
      startup: { init: () => { handlerAtInit = getLifecycleStopHandler(); events.push('startup:init') } },
    })
    assert.equal(typeof handlerAtInit, 'function', 'startup.init 时 onLifecycleStop 已注册')
    assert.deepEqual(events, ['apply:always', 'startup:init'], 'startup.init 必须在集成相位与停止回调之后执行')
  } finally {
    resetKitForTests()
  }
})

test('withBehaviors：每次重设注册表，缺席清空；onLifecycleStop 每次重设并清空', () => {
  resetKitForTests()
  try {
    createKitApp(() => null, {
      behaviors: withBehaviors({ page: { onLoad() {} } }, { default: ['page'] }),
      onLifecycleStop: () => true,
    })
    assert.equal(getBehaviorRegistry().named.size, 1)
    assert.equal(getBehaviorRegistry().defaultSchedule.length, 1)
    assert.equal(typeof getLifecycleStopHandler(), 'function')

    createKitApp(() => null, {
      behaviors: withBehaviors({ other: { onLoad() {} } }),
    })
    assert.equal(getBehaviorRegistry().named.size, 1)
    assert.equal(getBehaviorRegistry().named.has('page'), false, '每次 createKitApp 整体重设 behaviours')
    assert.equal(getBehaviorRegistry().defaultSchedule.length, 0)
    assert.equal(getLifecycleStopHandler(), null, '不传 onLifecycleStop 时清空旧处理器')

    createKitApp(() => null)
    assert.equal(getBehaviorRegistry().named.size, 0, '不传 behaviors 时清空注册表')
  } finally {
    resetKitForTests()
  }
})

test('withSecondFloor：每次重设应用级策略，缺席清空，配置对象原样可合并', () => {
  resetKitForTests()
  try {
    createKitApp(() => null, { secondFloor: withSecondFloor({ threshold: 180, preview: { minScale: 1 } }) })
    assert.equal(getSecondFloorPolicy()?.threshold, 180)
    assert.equal(getSecondFloorPolicy()?.preview?.minScale, 1)

    createKitApp(() => null, { secondFloor: withSecondFloor({ mode: 'panel' }) })
    assert.equal(getSecondFloorPolicy()?.mode, 'panel')
    assert.equal(getSecondFloorPolicy()?.threshold, undefined, '每次重放为最新策略，不残留上次字段')

    createKitApp(() => null)
    assert.equal(getSecondFloorPolicy(), undefined, '不传 secondFloor 时清理应用级策略')
  } finally {
    resetKitForTests()
  }
})

test('withHttp：独立指纹（同配置不重建、无关配置不重建、配置变化重建）', () => {
  resetKitForTests()
  try {
    createKitApp(() => null, { http: withHttp({ instances: { api: { baseURL: 'https://a.test' } } }) })
    const first = getHttp('api')
    assert.equal(first.baseURL, 'https://a.test')

    createKitApp(() => null, { theme: { mode: 'dark' }, http: withHttp({ instances: { api: { baseURL: 'https://a.test' } } }) })
    assert.strictEqual(getHttp('api'), first, '无关配置变化不重建 http 实例')

    createKitApp(() => null, { http: withHttp({ instances: { api: { baseURL: 'https://b.test' } } }) })
    assert.equal(getHttp('api').baseURL, 'https://b.test')
    assert.notStrictEqual(getHttp('api'), first, 'http 配置变化必须重建')
  } finally {
    resetKitForTests()
  }
})

test('createKitApp 监听窗口尺寸变化：同步 windowWidth、防重复监听、非法宽度忽略且复位退订', () => {
  resetKitForTests()
  globalThis.__mptkAppResizeListeners = []
  globalThis.__mptkWindowWidth = 375
  try {
    createKitApp(() => null, { theme: { mode: 'light' } })
    assert.equal(globalThis.__mptkAppResizeListeners.length, 1, '首次初始化注册一次 onWindowResize')
    assert.ok(Math.abs(getPxPerRpx() - 375 / 750) < 1e-6)

    // 模拟屏幕旋转 / 折叠屏展开到 414px
    globalThis.__mptkWindowWidth = 414
    for (const listener of [...globalThis.__mptkAppResizeListeners]) listener()
    assert.ok(Math.abs(getPxPerRpx() - 414 / 750) < 1e-6, 'resize 后 pxPerRpx 必须同步到新宽度')

    // 异常宽度（0 / NaN）不覆盖已有有效值
    globalThis.__mptkWindowWidth = 0
    for (const listener of [...globalThis.__mptkAppResizeListeners]) listener()
    assert.ok(Math.abs(getPxPerRpx() - 414 / 750) < 1e-6, '非法宽度不得覆盖旧值')

    // 指纹变化重放时先退旧监听再挂新监听，不重复订阅
    globalThis.__mptkWindowWidth = 750
    createKitApp(() => null, { theme: { mode: 'dark' } })
    assert.equal(globalThis.__mptkAppResizeListeners.length, 1, '重放时应先退旧监听，仅保留 1 份')
    assert.ok(Math.abs(getPxPerRpx() - 1) < 1e-6)

    resetKitForTests()
    assert.equal(globalThis.__mptkAppResizeListeners.length, 0, '复位时退订窗口监听')
  } finally {
    delete globalThis.__mptkAppResizeListeners
    delete globalThis.__mptkWindowWidth
    resetKitForTests()
  }
})
