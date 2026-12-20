/**
 * 真实 DOM 渲染自检：jsdom + React 18 createRoot + act，覆盖 SSR 测不到的 effect / 卸载清理 / 订阅。
 *
 * 与 SSR 的 render.test.mjs 分成两份：本文件安装全局 DOM 与可控 Taro 页面 hook 桩，
 * 混在一份里会让全局状态互相污染。组件仍是 dist 原样，只把 @tarojs/components 与
 * @tarojs/taro 换成极薄直通桩；react / react-dom/client 与现有 SSR 测试同源解析。
 */
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { installDom, setRenderer, mount, cleanupDom, fireTaroHook, taroHookCount, flush } from './helpers/dom.mjs'
import { preResolve } from './helpers/resolve.mjs'
import { makeComponentsStub } from './helpers/components-stub.mjs'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client'])

const componentsStub = makeComponentsStub(PRE_RESOLVED.get('react'), 'mptk-')

/** 页面 hook 用可控桩登记到全局表；页面栈与实例由用例注入，身份与路由读取保持同源。 */
const reactUrl = JSON.stringify(PRE_RESOLVED.get('react'))
const taroStub = `
import React from ${reactUrl}
const noop = () => {}
const bucket = (name) => (globalThis.__mptkDomTaroHooks ??= {})[name] ??= []
const register = (name) => (fn) => {
  const fnRef = React.useRef(fn)
  fnRef.current = fn
  React.useLayoutEffect(() => {
    const callback = (...args) => fnRef.current(...args)
    bucket(name).push(callback)
    return () => {
      const list = bucket(name)
      const index = list.indexOf(callback)
      if (index >= 0) list.splice(index, 1)
    }
  }, [])
}
export const useLoad = register('useLoad')
export const useReady = register('useReady')
export const useDidShow = register('useDidShow')
export const useDidHide = register('useDidHide')
export const useUnload = register('useUnload')
export const useShareAppMessage = register('useShareAppMessage')
export default {
  getCurrentInstance: () => ({ page: globalThis.__mptkDomPage }),
  getCurrentPages: () => globalThis.__mptkDomStack ?? [],
  createSelectorQuery: () => ({ select: () => ({ node: () => ({}) }), exec: (cb) => cb([{ node: {} }]) }),
  getApp: () => globalThis.__mptkTestApp,
${TARO_COMMON_API}}
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/components') return { url: 'mptk-test:components', shortCircuit: true }
    if (specifier === '@tarojs/taro') return { url: 'mptk-test:taro', shortCircuit: true }
    if (PRE_RESOLVED.has(specifier)) return { url: PRE_RESOLVED.get(specifier), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk-test:components') return { format: 'module', shortCircuit: true, source: componentsStub }
    if (url === 'mptk-test:taro') return { format: 'module', shortCircuit: true, source: taroStub }
    return next(url, context)
  },
})

installDom()
const React = await import('react')
const { createRoot } = await import('react-dom/client')
setRenderer({ React, createRoot, act: React.act })
const h = React.createElement

const { resetKitForTests } = await import('../dist/testing/index.js')
const { pageKeyOf } = await import('../dist/app/current-page.js')
const { setPageKeyProvider, setPageRouteProvider, currentPageRoute } = await import('../dist/utils/page-route.js')
const { KitPage, useComponentLifecycle, usePageLifecycle, usePageRoute } = await import(
  '../dist/kit-page/index.js'
)
const { setBehaviorRegistry } = await import('../dist/behaviors/registry.js')
const { sharedLoadingSlot } = await import('../dist/loading/state.js')

function makePage(route) {
  return { route }
}

function setStack(pages) {
  globalThis.__mptkDomStack = pages
  globalThis.__mptkDomPage = pages[pages.length - 1]
}

const providerOf = (field) => () => {
  const stack = globalThis.__mptkDomStack ?? []
  const top = stack[stack.length - 1]
  if (field === 'route') return top?.route ?? ''
  return top === undefined ? '' : pageKeyOf(top)
}

beforeEach(() => {
  installDom()
  resetKitForTests()
  setStack([makePage('pages/a/index')])
  setPageKeyProvider(providerOf('key'))
  setPageRouteProvider(providerOf('route'))
})

afterEach(async () => {
  await cleanupDom()
})

function pageTree(options = {}) {
  function Page() {
    usePageLifecycle(options)
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  return h(Page)
}

// ---------- A6：页面卸载清本页 loading ----------

test('A6 端到端：卸载 KitPage 延迟清本页 loading，别页与空 scope 保留', async () => {
  const scopeA = pageKeyOf(globalThis.__mptkDomPage)
  const scopeB = pageKeyOf(makePage('pages/b/index'))
  const slot = sharedLoadingSlot()
  slot.show(scopeA)
  slot.show(scopeB)
  slot.show('')

  const view = mount(pageTree())
  assert.equal(slot.getScopeSnapshot(scopeA).count, 1, '挂载期句柄仍在')
  view.unmount()
  assert.equal(slot.getScopeSnapshot(scopeA).count, 1, '卸载当拍不立刻清（StrictMode 复挂需要保留）')
  await flush()
  assert.equal(slot.getScopeSnapshot(scopeA).count, 0, '下一拍清掉本页句柄')
  assert.equal(slot.getScopeSnapshot(scopeB).count, 1, '别页句柄保留')
  assert.equal(slot.getScopeSnapshot('').count, 1, '空 scope 是共用桶，不误清')
})

test('A6 端到端：StrictMode 模拟卸载再挂载后首帧 loading 句柄仍在', async () => {
  const scopeA = pageKeyOf(globalThis.__mptkDomPage)
  const slot = sharedLoadingSlot()
  slot.show(scopeA)

  const view = mount(pageTree(), { strict: true })
  await flush()
  assert.equal(slot.getScopeSnapshot(scopeA).count, 1, '模拟卸载触发的延迟清理被复挂取消')
  view.unmount()
  await flush()
  assert.equal(slot.getScopeSnapshot(scopeA).count, 0, '真正卸载后仍会清')
})

test('A6 端到端：useUnload 同步清本页 loading，不误清别页', async () => {
  const scopeA = pageKeyOf(globalThis.__mptkDomPage)
  const scopeB = pageKeyOf(makePage('pages/b/index'))
  const slot = sharedLoadingSlot()
  slot.show(scopeA)
  slot.show(scopeB)

  const view = mount(pageTree())
  // 前置条件（桩自检，不计入覆盖）：确认 hook 确实被捕获，真正的行为断言在下面两行。
  assert.equal(taroHookCount('useUnload'), 1, 'usePageLifecycle 捕获了 useUnload 回调')
  fireTaroHook('useUnload')
  assert.equal(slot.getScopeSnapshot(scopeA).count, 0, 'unload 同步清本页句柄')
  assert.equal(slot.getScopeSnapshot(scopeB).count, 1, 'unload 不误清别页')
  view.unmount()
  await flush()
})

test('A6 端到端：身份漂移后卸载仍按首帧实例清本页，不按当前栈顶', async () => {
  const pageA = globalThis.__mptkDomPage
  const pageB = makePage('pages/b/index')
  const scopeA = pageKeyOf(pageA)
  const scopeB = pageKeyOf(pageB)
  const slot = sharedLoadingSlot()
  slot.show(scopeA)
  slot.show(scopeB)

  const view = mount(pageTree())
  setStack([pageA, pageB])
  view.unmount()
  await flush()
  assert.equal(slot.getScopeSnapshot(scopeA).count, 0, '清理认的是首帧冻结的实例，不是卸载时的栈顶')
  assert.equal(slot.getScopeSnapshot(scopeB).count, 1, '不误清新栈顶的句柄')
})

test('A6 端到端：身份漂移后 useUnload 仍按认领身份清本页，不按当前栈顶', async () => {
  const pageA = globalThis.__mptkDomPage
  const pageB = makePage('pages/b/index')
  const scopeA = pageKeyOf(pageA)
  const scopeB = pageKeyOf(pageB)
  const slot = sharedLoadingSlot()
  slot.show(scopeA)
  slot.show(scopeB)

  const view = mount(pageTree())
  setStack([pageA, pageB])
  fireTaroHook('useUnload')
  assert.equal(slot.getScopeSnapshot(scopeA).count, 0, 'dispose 用的是认领时固定的 pageKey')
  assert.equal(slot.getScopeSnapshot(scopeB).count, 1, '不误清当前栈顶的句柄')
  view.unmount()
  await flush()
})

// ---------- usePageRoute：真实 effect 环境 ----------

test('usePageRoute 真渲染：onLoad 前空串，onLoad 后本页路由，栈顶漂移不串页', async () => {
  const pageA = globalThis.__mptkDomPage
  let seen = null
  function Probe() {
    seen = usePageRoute()
    return h('mptk-view', null, seen)
  }
  function Page({ probeKey = 'first' }) {
    usePageLifecycle({})
    return h(KitPage, null, h(Probe, { key: probeKey }))
  }

  const view = mount(h(Page))
  assert.equal(seen, '', 'load 兑现前为空串')

  fireTaroHook('useLoad', { id: 1 })
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.equal(seen, 'pages/a/index', 'load 后返回本页路由')

  setStack([pageA, makePage('pages/b/index')])
  // 前置条件（桩自检）：确认栈顶确实被切走，下面的漂移断言才有意义。
  assert.equal(currentPageRoute(), 'pages/b/index', '栈顶已切到 B')
  // 换 key 强制 Probe 重新挂载并重订阅：否则 effect 依赖 [key] 不变，断言只是沿用旧 state。
  view.rerender(h(Page, { probeKey: 'after-drift' }))
  await flush()
  assert.equal(seen, 'pages/a/index', '重新订阅仍读本页快照，不跟栈顶漂移')
})

test('usePageRoute 真渲染：隐藏页内动态挂载子组件按 PageKeyContext 拿本页路由', async () => {
  const pageA = globalThis.__mptkDomPage
  let seen = null
  function LateChild() {
    seen = usePageRoute()
    return h('mptk-view', null, seen)
  }
  function Page({ late }) {
    usePageLifecycle({})
    return h(KitPage, null, late ? h(LateChild) : null)
  }

  const view = mount(h(Page, { late: false }))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()

  setStack([pageA, makePage('pages/b/index')])
  view.rerender(h(Page, { late: true }))
  await flush()
  // 前置条件（桩自检）：确认 A 已被 B 盖住，下面的路由断言才排除「恰好同页」的假绿。
  assert.equal(currentPageRoute(), 'pages/b/index', 'A 已被 B 盖住')
  assert.equal(seen, 'pages/a/index', '动态子组件读 A 的路由，不读栈顶 B')
})

test('usePageRoute 真渲染：不用 KitPage 的页面保持当前栈顶兜底', async () => {
  setStack([makePage('pages/plain/index')])
  let seen = null
  function PlainPage() {
    usePageLifecycle({})
    seen = usePageRoute()
    return h('mptk-view', null, seen)
  }

  const view = mount(h(PlainPage))
  assert.equal(seen, '', 'load 前为空串')
  fireTaroHook('useLoad', {})
  await flush()
  assert.equal(seen, 'pages/plain/index', '无 context 时按当前栈顶路由兜底')
  view.unmount()
  await flush()
})

// ---------- KitPage 自动驱动 behaviors ----------

test('KitPage 自动驱动：页面不调 usePageLifecycle，behaviors 仍按页面生命周期执行', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onLoad(context, selection) {
        calls.push(['load', context.route, context.params, selection])
      },
      onShow(context) {
        calls.push(['show', context.route, context.params])
      },
      onHide(context) {
        calls.push(['hide', context.route])
      },
      onUnload(context) {
        calls.push(['unload', context.route, context.params])
      },
    },
  })
  function Page() {
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  assert.equal(taroHookCount('useLoad'), 1, 'KitPage 自动挂了页面驱动')
  assert.equal(taroHookCount('useUnload'), 1, '卸载相位同样由 KitPage 驱动')
  fireTaroHook('useLoad', { id: 9 })
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  fireTaroHook('useDidHide')
  await flush()
  fireTaroHook('useUnload')
  await flush()
  assert.deepEqual(calls, [
    ['load', 'pages/a/index', { id: 9 }, undefined],
    ['show', 'pages/a/index', { id: 9 }],
    ['hide', 'pages/a/index'],
    ['unload', 'pages/a/index', { id: 9 }],
  ])
  view.unmount()
  await flush()
})

test('KitPage 自动驱动多套：不写选择时按 behaviorsDefault 执行', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      A: { onLoad(context, params) { calls.push(['A', context.route, params]) } },
      B: { onLoad(context, params) { calls.push(['B', context.route, params]) } },
    },
    behaviorsDefault: ['A', ['B', { level: 2 }]],
  })
  function Page() {
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 3 })
  await flush()
  assert.deepEqual(calls, [
    ['A', 'pages/a/index', undefined],
    ['B', 'pages/a/index', { level: 2 }],
  ])
  view.unmount()
  await flush()
})

test('KitPage 同页多个实例：只有一个驱动组件生效，show / hide 不重复', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onLoad() { calls.push('load') },
      onShow() { calls.push('show') },
      onHide() { calls.push('hide') },
      onUnload() { calls.push('unload') },
    },
  })
  function Page() {
    return h(
      'mptk-view',
      null,
      h(KitPage, null, h('mptk-view', null, 'A')),
      h(KitPage, null, h('mptk-view', null, 'B')),
    )
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  fireTaroHook('useDidHide')
  await flush()
  fireTaroHook('useUnload')
  await flush()
  assert.deepEqual(calls, ['load', 'show', 'hide', 'unload'])
  view.unmount()
  await flush()
})

test('KitPage 同页多个实例：原驱动卸载后剩余实例接管，不丢后续事件', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onLoad() { calls.push('load') },
      onShow() { calls.push('show') },
      onHide() { calls.push('hide') },
      onUnload() { calls.push('unload') },
    },
  })
  let setFirst
  function Page() {
    const [first, setFirstState] = React.useState(true)
    setFirst = setFirstState
    return h(
      'mptk-view',
      null,
      first ? h(KitPage, { key: 'A' }, h('mptk-view', null, 'A')) : null,
      h(KitPage, { key: 'B' }, h('mptk-view', null, 'B')),
    )
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['load', 'show'])
  await React.act(async () => {
    setFirst(false)
  })
  await flush()
  fireTaroHook('useDidShow')
  await flush()
  fireTaroHook('useDidHide')
  await flush()
  fireTaroHook('useUnload')
  await flush()
  assert.deepEqual(calls, ['load', 'show', 'show', 'hide', 'unload'])
  view.unmount()
  await flush()
})

test('usePageLifecycle 与 KitPage 共存：共用核心，行为只跑一次且排在页面钩子前', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  function Page() {
    usePageLifecycle({ onShow: () => calls.push('page:show') })
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  assert.equal(taroHookCount('useLoad'), 1, 'KitPage 不再重复挂驱动')
  assert.equal(taroHookCount('useUnload'), 1, '卸载回调也只有一份')
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'page:show'])
  view.unmount()
  await flush()
})

test('KitPage 页面用 behaviors: null 跳过全部行为', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onLoad() {
        calls.push('behavior')
      },
    },
  })
  function Page() {
    usePageLifecycle({ behaviors: null })
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, [])
  view.unmount()
  await flush()
})

test('KitPage 内子组件行为拿所属页面路由上下文', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      probe: {
        scope: 'component',
        onLoad(context, params) {
          calls.push([context.route, context.params, params])
        },
      },
    },
    behaviorsDefault: [['probe', { level: 1 }]],
  })
  function Child() {
    useComponentLifecycle()
    return null
  }
  function Page() {
    return h(KitPage, null, h(Child))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 5 })
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, [['pages/a/index', { id: 5 }, { level: 1 }]])
  view.unmount()
  await flush()
})
