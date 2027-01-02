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
  createSelectorQuery: () => globalThis.__mptkDomSelectorQuery ? globalThis.__mptkDomSelectorQuery() : ({ select: () => ({ node: () => ({}) }), exec: (cb) => cb([{ node: {} }]) }),
  onWindowResize: (cb) => { (globalThis.__mptkDomResizeListeners ??= []).push(cb) },
  offWindowResize: (cb) => {
    const list = globalThis.__mptkDomResizeListeners
    if (!list) return
    const idx = list.indexOf(cb)
    if (idx >= 0) list.splice(idx, 1)
  },
  getApp: () => globalThis.__mptkTestApp,
${TARO_COMMON_API.replace(/^\s*(onWindowResize|offWindowResize):.*\n/gm, '')}}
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
const { setKitConfig } = await import('../dist/config/kit-config.js')
const { pageKeyOf } = await import('../dist/app/current-page.js')
const { setPageKeyProvider, setPageRouteProvider, currentPageRoute } = await import('../dist/utils/page-route.js')
const {
  KitPage,
  useComponentLifecycle,
  usePageLifecycle,
  usePageLoad,
  usePageParams,
  usePageRoute,
  useVisibleEffect,
  useVisibleUpdateEffect,
  VisibilityProvider,
  useComponentVisible,
} = await import('../dist/kit-page/index.js')
// 内置 loading UI 已按需注入，本文件真挂载KitPage默认角标，显式注册。
await import('../dist/kit-page/with-features.js')
const { useOnPageShow } = await import('../dist/kit-page/use-after-page-phase.js')
const { Popup } = await import('../dist/popup/index.js')
const { ImagePopup } = await import('../dist/image-popup/index.js')
const { startStartup } = await import('../dist/app/startup.js')
const { PageKeyContext } = await import('../dist/hooks/use-page-context.js')
const { setBehaviorRegistry } = await import('../dist/behaviors/registry.js')
const { sharedLoadingSlot } = await import('../dist/loading/state.js')
const { getPageScope, OPEN_PAGE_SCOPE, publishPageScope } = await import('../dist/kit-page/page-scope.js')
const { createPageLifecycle } = await import('../dist/kit-page/lifecycle-core.js')
const { capturePageLifecycleHost } = await import('../dist/kit-page/page-lifecycle-host.js')
const { usePageKey } = await import('../dist/hooks/use-page-context.js')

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

test('KitPage 自动驱动多套：不写选择时按默认调度执行', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      A: { onLoad(context, params) { calls.push(['A', context.route, params]) } },
      B: { onLoad(context, params) { calls.push(['B', context.route, params]) } },
    },
    schedule: ['A', ['B', { level: 2 }]],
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
    schedule: [['probe', { level: 1 }]],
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

test('同页多个 usePageLifecycle：show / hide 只跑一次，只认领者选项生效并告警一次', async () => {
  const calls = []
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => {
    warnings.push(args.join(' '))
  }
  try {
    function Dup() {
      usePageLifecycle({
        onShow: () => calls.push('dup:show'),
        onHide: () => calls.push('dup:hide'),
      })
      return h('mptk-view', null, 'dup')
    }
    function Page() {
      usePageLifecycle({
        onShow: () => calls.push('page:show'),
        onHide: () => calls.push('page:hide'),
      })
      return h(KitPage, null, h(Dup))
    }
    const view = mount(h(Page))
    fireTaroHook('useLoad', {})
    fireTaroHook('useReady')
    fireTaroHook('useDidShow')
    await flush()
    fireTaroHook('useDidHide')
    await flush()
    assert.deepEqual(calls, ['page:show', 'page:hide'], '重复 hook 不重复触发且不覆盖页面选项')
    assert.equal(
      warnings.filter((item) => item.includes('多个 usePageLifecycle')).length,
      1,
      '重复调用只告警一次',
    )
    view.unmount()
    await flush()
  } finally {
    console.warn = originalWarn
  }
})

test('KitPage 存活期卸载：最后一个驱动卸载才延迟收口，onUnload 执行且 loading / 作用域回收', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onUnload() {
        calls.push('unload')
      },
    },
  })
  let setShowSecond
  function Page() {
    const [showSecond, setState] = React.useState(true)
    setShowSecond = setState
    return h(
      'mptk-view',
      null,
      h(KitPage, { key: 'A' }, h('mptk-view', null, 'A')),
      showSecond ? h(KitPage, { key: 'B' }, h('mptk-view', null, 'B')) : null,
    )
  }
  const scope = pageKeyOf(globalThis.__mptkDomPage)
  const slot = sharedLoadingSlot()
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  slot.show(scope)
  await React.act(async () => {
    setShowSecond(false)
  })
  await flush()
  assert.deepEqual(calls, [], '还有 KitPage 驱动时不收口')
  assert.equal(slot.getScopeSnapshot(scope).count, 1, '非最后驱动卸载不误清 loading')
  assert.notEqual(getPageScope(), OPEN_PAGE_SCOPE, '页面作用域仍在')
  view.unmount()
  await flush()
  await flush()
  assert.deepEqual(calls, ['unload'])
  assert.equal(slot.getScopeSnapshot(scope).count, 0, '最后一个驱动卸载后清 loading')
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '页面作用域回收')
})

test('KitPage 与 hook 共存时卸载 KitPage：hook 仍驱动，不收口也不误清 loading', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onUnload() {
        calls.push('unload')
      },
    },
  })
  let setShowKit
  function Page() {
    const [showKit, setState] = React.useState(true)
    setShowKit = setState
    usePageLifecycle({ onUnload: () => calls.push('page:unload') })
    return showKit ? h(KitPage, null, h('mptk-view', null, 'A')) : h('mptk-view', null, 'no-shell')
  }
  const scope = pageKeyOf(globalThis.__mptkDomPage)
  const slot = sharedLoadingSlot()
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  slot.show(scope)
  await React.act(async () => {
    setShowKit(false)
  })
  await flush()
  assert.deepEqual(calls, [], 'hook 仍是驱动，不因 KitPage 卸载收口')
  assert.equal(slot.getScopeSnapshot(scope).count, 1, 'KitPage 卸载不误清本页 loading')
  view.unmount()
  await flush()
  await flush()
  assert.deepEqual(calls, ['unload', 'page:unload'])
  assert.equal(slot.getScopeSnapshot(scope).count, 0)
})

test('晚挂载 KitPage：跳过错过的 onLoad / onReady，show 与子组件继续不卡死', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad() {
        calls.push('behavior:load')
      },
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  function Child() {
    useComponentLifecycle({
      onLoad: () => calls.push('child:load'),
      onReady: () => calls.push('child:ready'),
      onShow: () => calls.push('child:show'),
    })
    return null
  }
  function Page() {
    return h(KitPage, null, h(Child))
  }
  // 模拟页面已经过 onReady 后才晚挂 KitPage：Taro 页面实例的 onReady.called 为 true。
  globalThis.__mptkDomPage.onReady = { called: true }
  const view = mount(h(Page))
  await flush()
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.equal(calls.includes('behavior:load'), false, '页面 onLoad 已跳过')
  assert.equal(calls.includes('behavior:show'), true, 'show 不被未启动的 gate 卡住')
  assert.equal(calls.includes('child:load'), true, '子组件 load 门被放行')
  assert.equal(calls.includes('child:ready'), true, '子组件 ready 门被放行')
  assert.equal(calls.includes('child:show'), true, '子组件 onShow 不被永久压住')
  fireTaroHook('useLoad', { id: 1 })
  await flush()
  assert.equal(calls.includes('behavior:load'), false, '晚到的 load 不再补跑')
  view.unmount()
  await flush()
})

test('behaviors.onLoad 直接修改 ctx.params：传 ctx 给 helper 也生效，页面 onLoad 与 PageScope 统一读', async () => {
  const calls = []
  const resolveEntryParams = (ctx) => {
    // helper 拿到同一个 ctx 引用，直接改 ctx.params 立即生效
    ctx.params.qrcode = 'QR_12345'
    ctx.params.extra = 'behavior_injected'
    delete ctx.params.scene
  }
  setBehaviorRegistry({
    behaviors: {
      entry: {
        scope: 'page',
        onLoad(ctx) {
          calls.push(['entry:load', { ...ctx.params }])
          resolveEntryParams(ctx)
          return { ignored: true } // 普通对象返回值不再作为补丁
        },
      },
      audit: {
        scope: 'page',
        onLoad(ctx) {
          calls.push(['audit:load', ctx.params.qrcode, 'scene' in ctx.params])
        },
      },
    },
    schedule: ['entry', 'audit'],
  })
  let hostCtx
  function Page() {
    const page = usePageLifecycle()
    page.onLoad = (ctx) => {
      hostCtx = ctx
    }
    return h(KitPage, null, h('mptk-view', null, 'page'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 123, name: 'origin', scene: 'qr' })
  fireTaroHook('useReady')
  await flush()
  await flush()
  assert.deepEqual(calls[0][1], { id: 123, name: 'origin', scene: 'qr' }, 'entry 看到原始参数')
  assert.deepEqual(calls[1], ['audit:load', 'QR_12345', false], '后一个行为直接看到前一个行为的修改')
  const merged = { id: 123, name: 'origin', qrcode: 'QR_12345', extra: 'behavior_injected' }
  assert.equal(hostCtx.route, 'pages/a/index', '页面 onLoad 拿到 ctx.route')
  assert.deepEqual(hostCtx.params, merged, '页面 onLoad 读直接修改后的参数')
  assert.equal('ignored' in hostCtx.params, false, '返回普通对象不再合并')
  assert.equal(Object.isFrozen(hostCtx), true, 'ctx 外壳冻结')
  assert.equal(Object.isFrozen(hostCtx.params), false, '页面级 ctx.params 可写')
  // PageScope.readParams() 也读同一最终快照
  const pageKey = pageKeyOf(globalThis.__mptkDomPage ?? makePage('pages/test/index'))
  const scope = getPageScope(pageKey)
  assert.deepEqual(scope.readParams(), merged, 'PageScope.readParams() 与页面 onLoad 同一快照')
  // 确认快照已冻结：不能原地改
  assert.throws(() => {
    scope.readParams().newField = 'should_fail'
  }, TypeError, '最终快照冻结，不能原地增字段')
  view.unmount()
  await flush()
  await flush()
})

test('usePageParams：load 兑现后读到行为直接修改后的本页参数快照', async () => {
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad(ctx) {
        ctx.params.qrcode = 'QR_12345'
      },
    },
  })
  let seen
  function Child() {
    seen = usePageParams()
    return null
  }
  function Page() {
    usePageLifecycle()
    return h(KitPage, null, h(Child))
  }
  const view = mount(h(Page))
  assert.deepEqual(seen, {}, 'load 前是空对象')
  fireTaroHook('useLoad', { id: 123, name: 'origin' })
  fireTaroHook('useReady')
  await flush()
  await flush()
  assert.deepEqual(seen, { id: 123, name: 'origin', qrcode: 'QR_12345' }, '读到直接修改后的最终快照')
  view.unmount()
  await flush()
  await flush()
})

test('usePageParams：行为在 onShow 后续相位改参数，页面与子组件同步拿到新快照', async () => {
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow(ctx) {
        ctx.params.fromShow = 'yes'
      },
    },
  })
  let seen
  function Child() {
    seen = usePageParams()
    return null
  }
  function Page() {
    usePageLifecycle()
    return h(KitPage, null, h(Child))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 1 })
  fireTaroHook('useReady')
  await flush()
  await flush()
  assert.deepEqual(seen, { id: 1 }, 'show 前只有 load 参数')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(seen, { id: 1, fromShow: 'yes' }, 'onShow 直接改后 usePageParams 同步更新')
  view.unmount()
  await flush()
  await flush()
})

test('属性赋值写法：usePageLifecycle() 返回值的 onLoad/onShow 可直接赋值，相位执行读最新值', async () => {
  const calls = []
  let pageHandle
  function Page() {
    const page = usePageLifecycle()
    pageHandle = page
    // 属性赋值：不传入参 options，直接写 handle 字段；第一个参数是 ctx
    page.onLoad = (ctx) => calls.push('attr:load', ctx.params.id)
    page.onShow = () => calls.push('attr:show')
    return h(KitPage, null, h('mptk-view', null, 'page'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 999 })
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['attr:load', 999, 'attr:show'], '属性赋值的 onLoad/onShow 正常触发')
  // 后续重新赋值拿到最新闭包：属性赋值直接写核心，无需重渲染
  calls.length = 0
  pageHandle.onShow = () => calls.push('attr:show_v2')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['attr:show_v2'], '属性重新赋值后拿到最新闭包')
  view.unmount()
  await flush()
  await flush()
})

test('属性赋值优先级高于入参：同时传 options 和属性赋值时属性值生效', async () => {
  const calls = []
  function Page({ useAttr }) {
    const page = usePageLifecycle({
      onLoad: () => calls.push('arg:load'),
      onShow: () => calls.push('arg:show'),
    })
    if (useAttr) {
      // 属性赋值覆盖入参——优先级更高
      page.onShow = () => calls.push('attr:show_overrides')
    }
    return h(KitPage, null, h('mptk-view', null, 'page'))
  }
  const view = mount(h(Page, { useAttr: false }))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['arg:load', 'arg:show'], '只传 options：走入参写法')
  calls.length = 0
  // 切到属性赋值模式：onLoad 仍走入参，onShow 被覆盖
  view.rerender(h(Page, { useAttr: true }))
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['attr:show_overrides'], '属性赋值覆盖入参 onShow；onLoad 没传属性所以入参保留')
  view.unmount()
  await flush()
  await flush()
})

test('属性赋值写法：useComponentLifecycle() 返回值的钩子可直接赋值并随相位触发', async () => {
  const calls = []
  let childHandle
  function Child() {
    const comp = useComponentLifecycle()
    childHandle = comp
    comp.onLoad = () => calls.push('comp:load')
    comp.onShow = () => calls.push('comp:show')
    return null
  }
  function Page() {
    return h(KitPage, null, h(Child))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['comp:load', 'comp:show'], '组件属性赋值钩子随页面相位触发')
  // 后续重新赋值：属性赋值直接写核心，下一次显示用新闭包
  calls.length = 0
  childHandle.onShow = () => calls.push('comp:show_v2')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['comp:show_v2'], '组件属性重新赋值拿到最新闭包')
  view.unmount()
  await flush()
  await flush()
})

test('页面所有生命周期钩子都收 ctx 且可直接改 params（属性赋值写法）', async () => {
  const seen = []
  let pageHandle
  function Page() {
    const page = usePageLifecycle()
    pageHandle = page
    page.onLoad = (ctx) => {
      ctx.params.load = 'yes'
      seen.push(['load', ctx.route, ctx.params.load])
    }
    page.onReady = (ctx) => {
      ctx.params.ready = 'yes'
      seen.push(['ready', ctx.params.load, ctx.params.ready])
    }
    page.onShow = (ctx) => {
      ctx.params.show = (ctx.params.show ?? 0) + 1
      seen.push(['show', ctx.params.ready, ctx.params.show])
    }
    page.onHide = (ctx) => {
      ctx.params.hide = 'yes'
      seen.push(['hide', ctx.params.hide])
    }
    page.onUnload = (ctx) => {
      ctx.params.unload = 'yes'
      seen.push(['unload', ctx.params.hide, ctx.params.unload])
    }
    return h(KitPage, null, h('mptk-view', null, 'page'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 1 })
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  fireTaroHook('useDidHide')
  await flush()
  await flush()
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  fireTaroHook('useUnload')
  await flush()
  await flush()
  assert.deepEqual(seen, [
    ['load', 'pages/a/index', 'yes'],
    ['ready', 'yes', 'yes'],
    ['show', 'yes', 1],
    ['hide', 'yes'],
    ['show', 'yes', 2],
    ['unload', 'yes', 'yes'],
  ])
  assert.equal(pageHandle.route, 'pages/a/index')
  view.unmount()
  await flush()
  await flush()
})

test('组件宿主钩子收只读 ctx，params 冻结不可改', async () => {
  const seen = []
  function Child() {
    const comp = useComponentLifecycle()
    comp.onLoad = (ctx) => {
      seen.push(['load', ctx.route, ctx.params.id, Object.isFrozen(ctx.params)])
      try {
        ctx.params.id = 99
      } catch {
        // 严格模式下写冻结对象抛 TypeError
      }
      seen.push(['after', ctx.params.id])
    }
    comp.onShow = (ctx) => {
      seen.push(['show', ctx.route, ctx.params.id])
    }
    return null
  }
  function Page() {
    usePageLifecycle()
    return h(KitPage, null, h(Child))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 5 })
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(seen, [
    ['load', 'pages/a/index', 5, true],
    ['after', 5],
    ['show', 'pages/a/index', 5],
  ])
  view.unmount()
  await flush()
  await flush()
})

test('Taro 真实顺序 onLoad → onShow → onReady：onReady 不被跳过，show 等 ready 后执行', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad() {
        calls.push('load')
      },
      onReady() {
        calls.push('ready')
      },
      onShow() {
        calls.push('show')
      },
    },
  })
  function Page() {
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['load'], 'ready 未到前 show 等待，不能跳过 ready')
  fireTaroHook('useReady')
  await flush()
  await flush()
  assert.deepEqual(calls, ['load', 'ready', 'show'])
  view.unmount()
  await flush()
})

test('挂载后定时器先落地也不跳过未到的 onReady', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad() {
        calls.push('load')
      },
      onReady() {
        calls.push('ready')
      },
      onShow() {
        calls.push('show')
      },
    },
  })
  function Page() {
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  await flush()
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['load', 'ready', 'show'])
  view.unmount()
  await flush()
})

test('KitPage 内子组件误调 usePageLifecycle 后卸载：不残留旧回调，KitPage 继续驱动', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  let setShowHook
  function ChildHook() {
    usePageLifecycle({ onShow: () => calls.push('child:show') })
    return null
  }
  function Page() {
    const [showHook, setState] = React.useState(true)
    setShowHook = setState
    return h(KitPage, null, showHook ? h(ChildHook) : null, h('mptk-view', null, 'content'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'child:show'])
  await React.act(async () => {
    setShowHook(false)
  })
  await flush()
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'child:show', 'behavior:show'], '旧 hook 回调不残留，KitPage 仍驱动')
  assert.notEqual(getPageScope(), OPEN_PAGE_SCOPE, 'KitPage 仍存活，作用域不被提前回收')
  view.unmount()
  await flush()
})

test('页面 hook 先挂载、KitPage 后卸载 hook：KitPage 接管驱动且不提前收口', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  let setShowHook
  function HookHost() {
    usePageLifecycle({ onShow: () => calls.push('hook:show') })
    return null
  }
  function Page() {
    const [showHook, setState] = React.useState(true)
    setShowHook = setState
    return h('mptk-view', null, showHook ? h(HookHost) : null, h(KitPage, null, h('mptk-view', null, 'A')))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show'])
  await React.act(async () => {
    setShowHook(false)
  })
  await flush()
  assert.notEqual(getPageScope(), OPEN_PAGE_SCOPE, 'KitPage 仍存活，不能被提前收口')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show', 'behavior:show'], 'KitPage 接管后旧 hook 回调不再执行')
  view.unmount()
  await flush()
})

test('隐藏页已有主核心时，活跃实例指向 B 的晚挂子驱动仍归属 A 且不覆盖 B', async () => {
  const pageA = { route: 'pages/a/index' }
  const pageB = { route: 'pages/b/index' }
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad() {
        calls.push('load')
      },
      onReady() {
        calls.push('ready')
      },
      onShow() {
        calls.push('show')
      },
    },
  })
  let setLate
  const seenKeys = []
  function Probe() {
    seenKeys.push(usePageKey())
    return null
  }
  function Page() {
    const [late, setState] = React.useState(false)
    setLate = setState
    return h(KitPage, null, late ? h(KitPage, null, h(Probe), h('mptk-view', null, 'late')) : null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['load', 'ready', 'show'])
  const aKey = pageKeyOf(pageA)
  const aScope = getPageScope(aKey)
  assert.notEqual(aScope, OPEN_PAGE_SCOPE)
  // A 被 B 盖住：真实 Taro 的当前实例指向活跃页 B，而不是 null。
  setStack([pageA, pageB])
  globalThis.__mptkDomPage = pageB
  const bCore = createPageLifecycle({})
  bCore.publish()
  const bKey = pageKeyOf(pageB)
  const bScope = getPageScope(bKey)
  assert.equal(bScope, bCore.scope)
  await React.act(async () => {
    setLate(true)
  })
  await flush()
  assert.equal(seenKeys[seenKeys.length - 1], aKey, '嵌套 KitPage 的 Context 仍归属 A，不被活跃实例 B 覆盖')
  assert.equal(getPageScope(aKey), aScope, '隐藏页晚挂第二 KitPage 仍共享 A 主作用域')
  assert.equal(getPageScope(bKey), bScope, '活跃页 B 作用域不能被隐藏页晚挂覆盖')
  assert.deepEqual(calls, ['load', 'ready', 'show'], '隐藏页晚挂不误跑相位')
  // A 回到前台：只跑一次 show，作用域不被覆盖。
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['load', 'ready', 'show', 'show'])
  assert.equal(getPageScope(aKey), aScope)
  assert.equal(getPageScope(bKey), bScope)
  view.unmount()
  await flush()
  await flush()
  bCore.dispose()
})

test('Hook 在 KitPage 之前且整页 React 卸载：延迟交接保留 hook onUnload', async () => {
  const calls = []
  function HookChild() {
    usePageLifecycle({ onUnload: () => calls.push('hook:unload') })
    return null
  }
  function Page() {
    return h('mptk-view', null, h(HookChild), h(KitPage, null, h('mptk-view', null, 'A')))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  view.unmount()
  await flush()
  await flush()
  assert.deepEqual(calls, ['hook:unload'], '同一次卸载不能先清掉 hook 的 onUnload')
})

test('隐藏页已有主核心时晚挂 usePageLifecycle 归属本页，回前台 show 只跑一次页面行为', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  let setLate
  function ChildHook() {
    usePageLifecycle({ onShow: () => calls.push('hook:show') })
    return null
  }
  function Page() {
    const [late, setState] = React.useState(false)
    setLate = setState
    return h(KitPage, null, late ? h(ChildHook) : null, h('mptk-view', null, 'A'))
  }
  const pageA = { route: 'pages/a/index' }
  const pageB = { route: 'pages/b/index' }
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['behavior:show'])
  const aKey = pageKeyOf(pageA)
  const aScope = getPageScope(aKey)
  // A 隐藏期间当前实例指向 B，晚挂 hook 仍按 PageKeyContext 共享 A 核心。
  setStack([pageA, pageB])
  globalThis.__mptkDomPage = pageB
  await React.act(async () => {
    setLate(true)
  })
  await flush()
  calls.length = 0
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show'], '同一隐藏页的多个驱动共享核心，页面行为不重复')
  assert.equal(getPageScope(aKey), aScope)
  view.unmount()
  await flush()
  await flush()
})

test('隐藏页实例缺失时按临时身份隔离；回前台认领真实 key 后 Context 切真实 key、新驱动共享核心', async () => {
  const calls = []
  const seenKeys = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  function Probe() {
    seenKeys.push(usePageKey())
    return null
  }
  function ChildHook() {
    usePageLifecycle({ onShow: () => calls.push('hook:show') })
    return null
  }
  let setLate
  function HiddenPage() {
    const [late, setState] = React.useState(false)
    setLate = setState
    return h(KitPage, null, h(Probe), h(ChildHook), late ? h(KitPage, null, h('mptk-view', null, 'late')) : null)
  }
  const pageA = { route: 'pages/a/index' }
  const pageB = { route: 'pages/b/index' }
  setStack([pageA, pageB])
  globalThis.__mptkDomPage = null
  const view = mount(h(HiddenPage))
  await flush()
  const tempKey = seenKeys[seenKeys.length - 1]
  assert.ok(tempKey?.startsWith('__mptk_hidden_page_'), '隐藏页先使用唯一临时 key')
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  const realKey = pageKeyOf(pageA)
  assert.equal(seenKeys[seenKeys.length - 1], realKey, '认领后 PageKeyContext 切到真实 key')
  assert.deepEqual(calls, ['behavior:show', 'hook:show'])
  assert.equal(getPageScope(realKey), getPageScope(tempKey), '临时 key 保留为同一作用域别名')
  // 回前台后再挂新驱动（真实实例）：按真实 key 复用同一核心。
  await React.act(async () => {
    setLate(true)
  })
  await flush()
  calls.length = 0
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show'], '回前台后新驱动共享同一核心，行为不重复')
  view.unmount()
  await flush()
  await flush()
  assert.equal(getPageScope(realKey), OPEN_PAGE_SCOPE)
  assert.equal(getPageScope(tempKey), OPEN_PAGE_SCOPE)
})

test('隐藏页临时身份不按栈 route 快照复用：同路由多实例拿到不同临时 key', async () => {
  const pageA = makePage('pages/a/index')
  const detail1 = makePage('pages/detail/index')
  const detail2 = makePage('pages/detail/index')
  const detail3 = makePage('pages/detail/index')
  setStack([pageA, detail1, detail2, detail3])
  globalThis.__mptkDomPage = null
  const first = capturePageLifecycleHost()
  const second = capturePageLifecycleHost()
  assert.equal(first.deferredIdentity, true)
  assert.equal(second.deferredIdentity, true)
  assert.ok(first.key.startsWith('__mptk_hidden_page_'))
  assert.ok(second.key.startsWith('__mptk_hidden_page_'))
  assert.notEqual(first.key, second.key, '同栈同路由快照的两次捕获不能复用同一临时 key，否则不同隐藏页会错共享核心')
})

test('隐藏页顶层两个 KitPage 各自临时身份，回前台 show 合并为同一核心只跑一次', async () => {
  const calls = []
  const seen = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  function Probe({ label }) {
    seen.push([label, usePageKey()])
    return null
  }
  function HiddenPage() {
    return h(
      React.Fragment,
      null,
      h(KitPage, null, h(Probe, { label: 'one' })),
      h(KitPage, null, h(Probe, { label: 'two' })),
    )
  }
  const pageA = makePage('pages/a/index')
  const pageB = makePage('pages/b/index')
  setStack([pageA, pageB])
  globalThis.__mptkDomPage = null
  const view = mount(h(HiddenPage))
  await flush()
  const lastKey = (label) => seen.filter(([name]) => name === label).at(-1)?.[1]
  const oneTemp = lastKey('one')
  const twoTemp = lastKey('two')
  assert.ok(oneTemp?.startsWith('__mptk_hidden_page_'))
  assert.ok(twoTemp?.startsWith('__mptk_hidden_page_'))
  assert.notEqual(oneTemp, twoTemp, '挂载期两个顶层驱动先各自隔离，不凭栈快照合并')
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  const realKey = pageKeyOf(pageA)
  assert.equal(lastKey('one'), realKey, '第一个驱动认领真实 key')
  assert.equal(lastKey('two'), realKey, '第二个驱动并入同一核心后 Context 同步真实 key')
  assert.deepEqual(calls, ['behavior:show'], '同页两个顶层驱动合并后只跑一次页面行为')
  assert.equal(getPageScope(oneTemp), getPageScope(realKey), '临时 key 作用域保留为同一作用域别名')
  assert.equal(getPageScope(twoTemp), getPageScope(realKey), '被并入的临时 key 作用域也指向合并后的作用域')
  view.unmount()
  await flush()
  await flush()
  assert.equal(getPageScope(realKey), OPEN_PAGE_SCOPE)
  assert.equal(getPageScope(oneTemp), OPEN_PAGE_SCOPE)
  assert.equal(getPageScope(twoTemp), OPEN_PAGE_SCOPE, '合并进来的临时 key 别名随页面卸载一并撤销')
})

test('隐藏页顶层 usePageLifecycle 加 KitPage 合并为同一核心，show 一次且 hook 选项生效', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  function HiddenPage() {
    usePageLifecycle({ onShow: () => calls.push('hook:show') })
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const pageA = makePage('pages/a/index')
  const pageB = makePage('pages/b/index')
  setStack([pageA, pageB])
  globalThis.__mptkDomPage = null
  const view = mount(h(HiddenPage))
  await flush()
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show'], '合并后只跑一次，且 hook 选项不会被 KitPage 吞掉')
  view.unmount()
  await flush()
  await flush()
})

test('隐藏页合并 show 延后微任务期间同拍 hide：hide 同样延后保证 show 先入队', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
      onHide() {
        calls.push('behavior:hide')
      },
    },
  })
  function HiddenPage() {
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const pageA = makePage('pages/a/index')
  const pageB = makePage('pages/b/index')
  setStack([pageA, pageB])
  globalThis.__mptkDomPage = null
  const view = mount(h(HiddenPage))
  await flush()
  // 同一次 tick 里先派发 useDidShow、紧接着派发 useDidHide——模拟运行时极端时序
  fireTaroHook('useDidShow')
  fireTaroHook('useDidHide')
  await flush()
  await flush()
  // show 必须先于 hide 入队执行；旧实现 hide 同步调用会先入队导致顺序颠倒
  assert.deepEqual(calls, ['behavior:show', 'behavior:hide'])
  view.unmount()
  await flush()
  await flush()
})

test('hook 卸载同拍挂载 KitPage：owner 立刻切回 kit-page，后续 show 正常驱动', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  let swap
  function HookHost() {
    usePageLifecycle({ onShow: () => calls.push('hook:show') })
    return null
  }
  function Page() {
    const [hookMode, setState] = React.useState(true)
    swap = setState
    return h('mptk-view', null, hookMode ? h(HookHost) : h(KitPage, null, h('mptk-view', null, 'A')))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show'])
  await React.act(async () => {
    swap(false)
  })
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show', 'behavior:show'])
  view.unmount()
  await flush()
  await flush()
})

test('hook 卸载后同拍立即 show：不执行已卸载 hook 回调', async () => {
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onShow() {
        calls.push('behavior:show')
      },
    },
  })
  let setShowHook
  function HookHost() {
    usePageLifecycle({ onShow: () => calls.push('hook:show') })
    return null
  }
  function Host() {
    const [showHook, setState] = React.useState(true)
    setShowHook = setState
    return showHook ? h(HookHost) : null
  }
  function Page() {
    return h(KitPage, null, h(Host), h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show'])
  React.act(() => {
    setShowHook(false)
  })
  // 不等 handover timer，同一拍立刻触发页面 show。
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['behavior:show', 'hook:show', 'behavior:show'], '交接窗口内不执行旧 hook 回调')
  view.unmount()
  await flush()
})

test('隐藏页晚挂子组件不立即补跑 onShow，重新显示只跑一次', async () => {
  const calls = []
  function Child() {
    useComponentLifecycle({ onShow: () => calls.push('child:show') })
    return null
  }
  function Page({ late }) {
    usePageLifecycle({})
    return h(KitPage, null, late ? h(Child) : null)
  }
  const view = mount(h(Page, { late: false }))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  fireTaroHook('useDidHide')
  await flush()
  assert.equal(getPageScope().isVisible(), false, 'hide 后页面作用域标记隐藏')
  view.rerender(h(Page, { late: true }))
  await flush()
  await flush()
  assert.deepEqual(calls, [], '隐藏页晚挂组件不补跑 onShow')
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['child:show'], '重新显示只触发一次')
  view.unmount()
  await flush()
})

test('可见页晚挂子组件补跑一次 onShow，后续显示再跑一次', async () => {
  const calls = []
  function Child() {
    useComponentLifecycle({ onShow: () => calls.push('child:show') })
    return null
  }
  function Page({ late }) {
    usePageLifecycle({})
    return h(KitPage, null, late ? h(Child) : null)
  }
  const view = mount(h(Page, { late: false }))
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
  assert.equal(getPageScope().isVisible(), true)
  view.rerender(h(Page, { late: true }))
  await flush()
  await flush()
  assert.deepEqual(calls, ['child:show'], '可见页晚挂组件补跑一次')
  fireTaroHook('useDidHide')
  await flush()
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['child:show', 'child:show'], '后续显示再触发一次')
  view.unmount()
  await flush()
})

// ── 问题 1：behaviors.onLoad patch 里值为 undefined 的键 → 从最终快照 delete ──

test('behaviors.onLoad 直接 delete 原始系统参数键，页面 onLoad 读到最终结果', async () => {
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad(ctx) {
        // scene/_inviter 是 Taro 系统参数，业务 behaviors 直接 delete 剔除
        delete ctx.params.scene
        delete ctx.params._inviter
        ctx.params.qrcode = 'QR_456'
      },
    },
  })
  let hostParams
  function Page() {
    const page = usePageLifecycle()
    page.onLoad = (ctx) => {
      hostParams = ctx.params
    }
    return h(KitPage, null, h('mptk-view', null, 'page'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 42, scene: 'qrcode', _inviter: 'u999' })
  fireTaroHook('useReady')
  await flush()
  await flush()
  assert.deepEqual(hostParams, { id: 42, qrcode: 'QR_456' }, 'scene/_inviter 被删除，其他正常')
  assert.equal('scene' in hostParams, false, 'scene 键已不存在')
  assert.equal('_inviter' in hostParams, false, '_inviter 键已不存在')
  view.unmount()
  await flush()
})

// ── 问题 3：usePageLifecycle handle 引用在多次 render 间保持稳定 ──

test('usePageLifecycle 返回值引用在多次 render 间保持稳定', async () => {
  let handle1
  let handle2
  let rerenderFn
  function Page() {
    const [tick, setTick] = React.useState(0)
    rerenderFn = () => setTick((t) => t + 1)
    const page = usePageLifecycle()
    if (tick === 0) handle1 = page
    if (tick === 1) handle2 = page
    return h(KitPage, null, h('mptk-view', null, tick))
  }
  const view = mount(h(Page))
  await flush()
  assert.notEqual(handle1, undefined, '首次 render 拿到 handle')
  // 触发一次重渲染
  React.act(() => rerenderFn())
  await flush()
  assert.notEqual(handle2, undefined, '二次 render 拿到 handle')
  assert.equal(handle1, handle2, '跨 render 引用同一个 handle 对象')
  view.unmount()
  await flush()
})

// ── 复核反馈：隐藏页合并属性赋值 / 重复 hook 属性赋值 / usePageParams 首帧 / __proto__ ──

test('隐藏页合并：属性赋值写法的 onShow 合并后仍触发一次', async () => {
  const calls = []
  function HiddenPage() {
    const page = usePageLifecycle()
    page.onShow = () => calls.push('attr:show')
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const pageA = makePage('pages/a/index')
  const pageB = makePage('pages/b/index')
  setStack([pageA, pageB])
  globalThis.__mptkDomPage = null
  const view = mount(h(HiddenPage))
  await flush()
  setStack([pageA])
  globalThis.__mptkDomPage = pageA
  fireTaroHook('useDidShow')
  await flush()
  await flush()
  assert.deepEqual(calls, ['attr:show'], '合并后属性赋值 onShow 仍触发一次')
  view.unmount()
  await flush()
  await flush()
})

test('同页多个 usePageLifecycle：非首个 hook 的属性赋值不生效', async () => {
  const calls = []
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => {
    warnings.push(args.join(' '))
  }
  try {
    function Dup() {
      const page = usePageLifecycle()
      page.onShow = () => calls.push('dup:attr:show')
      return h('mptk-view', null, 'dup')
    }
    function Page() {
      const page = usePageLifecycle()
      page.onShow = () => calls.push('page:attr:show')
      return h(KitPage, null, h(Dup))
    }
    const view = mount(h(Page))
    fireTaroHook('useLoad', {})
    fireTaroHook('useReady')
    fireTaroHook('useDidShow')
    await flush()
    await flush()
    assert.deepEqual(calls, ['page:attr:show'], '仅首个 hook 的属性赋值生效')
    assert.equal(
      warnings.filter((item) => item.includes('属性赋值不会生效')).length,
      1,
      '非 owner 属性赋值告警一次',
    )
    view.unmount()
    await flush()
  } finally {
    console.warn = originalWarn
  }
})

test('usePageParams：无 context 首帧不读上一页参数，页面 useLoad 后读本页修改后的快照', async () => {
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad(ctx) {
        ctx.params.qrcode = 'QR_789'
      },
    },
  })
  const prevPage = makePage('pages/b/index')
  const prevKey = pageKeyOf(prevPage)
  publishPageScope(
    {
      load: Promise.resolve(),
      ready: Promise.resolve(),
      firstShow: Promise.resolve(),
      readRoute: () => 'pages/b/index',
      readParams: () => ({ fromPrev: 'yes' }),
      hasShown: () => true,
      isVisible: () => false,
      isShowPending: () => false,
      subscribeShow: () => () => {},
      subscribeParams: () => () => {},
      stopped: () => false,
    },
    prevKey,
  )
  setStack([prevPage])
  let seen
  function Page() {
    seen = usePageParams()
    return h('mptk-view', null, 'plain')
  }
  const view = mount(h(Page))
  await flush()
  assert.deepEqual(seen, {}, '无 context 首帧不读上一页参数')

  const currentPage = makePage('pages/current/index')
  const currentKey = pageKeyOf(currentPage)
  setStack([prevPage, currentPage])
  const core = createPageLifecycle({}, currentKey)
  core.publish()
  core.load({ id: 7 })
  fireTaroHook('useLoad', { id: 7 })
  await flush()
  await flush()
  await flush()
  assert.deepEqual(seen, { id: 7, qrcode: 'QR_789' }, 'useLoad 纠正后读到本页合并后的参数')
  core.dispose()
  view.unmount()
  await flush()
})

test('behaviors.onLoad 直接写入危险键：不污染原型、不写入 __proto__/constructor/prototype', async () => {
  setBehaviorRegistry({
    behaviors: {
      scope: 'page',
      onLoad(ctx) {
        Object.assign(
          ctx.params,
          JSON.parse('{"__proto__":{"polluted":true},"constructor":{"x":1},"prototype":"bad","qrcode":"QR_789"}'),
        )
      },
    },
  })
  let hostParams
  function Page() {
    const page = usePageLifecycle()
    page.onLoad = (ctx) => {
      hostParams = ctx.params
    }
    return h(KitPage, null, h('mptk-view', null, 'page'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', { id: 9 })
  fireTaroHook('useReady')
  await flush()
  await flush()
  assert.equal(Object.getPrototypeOf(hostParams), Object.prototype, '原型未被 __proto__ 改掉')
  assert.equal(Object.hasOwn(hostParams, '__proto__'), false, '__proto__ 不写入参数键')
  assert.equal(Object.hasOwn(hostParams, 'constructor'), false, 'constructor 被跳过')
  assert.equal(Object.hasOwn(hostParams, 'prototype'), false, 'prototype 被跳过')
  assert.equal(hostParams.polluted, undefined, '没有原型污染残留')
  assert.deepEqual(hostParams, { id: 9, qrcode: 'QR_789' }, '正常字段照常写入')
  view.unmount()
  await flush()
})

// ---------- LoadingFollowCount 底部偏移：全局默认 + 页面级覆盖（真实 DOM） ----------

/** 先在当前页 scope 点亮计数，再挂载角标；showDelay=0 时两拍内角标必可见。 */
async function mountLoadingBadge(pageProps) {
  const scope = pageKeyOf(globalThis.__mptkDomPage)
  sharedLoadingSlot().show(scope)
  const view = mount(h(KitPage, pageProps ?? {}, h('mptk-view', null, 'page')))
  await flush()
  await flush()
  return view
}

function loadingBadges(container) {
  // 本 harness 用 mptk- 前缀自定义元素 + react-dom 18：className 会落到小写 classname 属性
  // （React 18 对自定义元素走逐属性 setAttribute），不能用 .class 选择器；~= 按完整 token 匹配，
  // 不会误中 mptk-fb-loading-follow__badge 等子类节点。真实小程序走 Taro 渲染器，类名不受影响。
  return [...container.querySelectorAll('[classname~="mptk-fb-loading-follow"]')]
}

function inlineStyle(el) {
  return el.getAttribute('style') ?? ''
}

test('等待角标偏移：默认 0 不写 inline bottom，位置完全沿用样式表基线', async () => {
  setKitConfig({ runtime: { loading: { defaultUi: true, showDelay: 0, hideDelay: 0 } } })
  const view = await mountLoadingBadge()
  const badges = loadingBadges(view.container)
  assert.equal(badges.length, 1, '前置：默认 UI 已挂载且角标可见')
  assert.equal(inlineStyle(badges[0]), '', '全局与页面都为 0 时不得新增任何 inline 定位声明')
  view.unmount()
  await flush()
})

test('等待角标偏移：仅全局 bottomOffset 时所有未显式传值的 KitPage 都叠加同一 rpx 偏移', async () => {
  setKitConfig({ runtime: { loading: { defaultUi: true, showDelay: 0, hideDelay: 0, bottomOffset: 120 } } })
  const scope = pageKeyOf(globalThis.__mptkDomPage)
  sharedLoadingSlot().show(scope)
  // 同一页两棵 KitPage 模拟两个页面实例：都不传 prop，必须一致吃到全局值。
  const view = mount(h(
    React.Fragment,
    null,
    h(KitPage, null, h('mptk-view', null, 'a')),
    h(KitPage, null, h('mptk-view', null, 'b')),
  ))
  await flush()
  await flush()
  const badges = loadingBadges(view.container)
  assert.equal(badges.length, 2)
  for (const badge of badges) {
    assert.match(
      inlineStyle(badge),
      /bottom:\s*calc\(var\(--mptk-space-4\) \+ 120rpx\)/,
      '120 是 750 稿口径，必须以 120rpx 进 calc 叠加在默认间距上，不能是固定 px',
    )
  }
  view.unmount()
  await flush()
})

test('等待角标偏移：页面级值只作用于当前 KitPage，未传的另一棵仍吃全局值', async () => {
  setKitConfig({ runtime: { loading: { defaultUi: true, showDelay: 0, hideDelay: 0, bottomOffset: 120 } } })
  const scope = pageKeyOf(globalThis.__mptkDomPage)
  sharedLoadingSlot().show(scope)
  const view = mount(h(
    React.Fragment,
    null,
    h(KitPage, { loadingBottomOffset: 200 }, h('mptk-view', null, 'with-prop')),
    h(KitPage, null, h('mptk-view', null, 'without-prop')),
  ))
  await flush()
  await flush()
  const badges = loadingBadges(view.container)
  assert.equal(badges.length, 2)
  assert.match(inlineStyle(badges[0]), /bottom:\s*calc\(var\(--mptk-space-4\) \+ 200rpx\)/)
  assert.doesNotMatch(inlineStyle(badges[0]), /120rpx/, '页面值必须替换（而非追加）全局偏移')
  assert.match(inlineStyle(badges[1]), /bottom:\s*calc\(var\(--mptk-space-4\) \+ 120rpx\)/)
  view.unmount()
  await flush()
})

test('等待角标偏移：页面显式传 0 覆盖全局偏移，回到样式表基线', async () => {
  setKitConfig({ runtime: { loading: { defaultUi: true, showDelay: 0, hideDelay: 0, bottomOffset: 120 } } })
  const view = await mountLoadingBadge({ loadingBottomOffset: 0 })
  const badges = loadingBadges(view.container)
  assert.equal(badges.length, 1)
  assert.equal(inlineStyle(badges[0]), '', '只有 undefined 算未传；显式 0 必须压过全局 120，不残留 calc')
  view.unmount()
  await flush()
})

test('等待角标偏移：页面级非法值（NaN / 负数）收口为零偏移，不产出无效 calc', async () => {
  setKitConfig({ runtime: { loading: { defaultUi: true, showDelay: 0, hideDelay: 0, bottomOffset: 120 } } })
  const scope = pageKeyOf(globalThis.__mptkDomPage)
  sharedLoadingSlot().show(scope)
  const view = mount(h(
    React.Fragment,
    null,
    h(KitPage, { loadingBottomOffset: Number.NaN }, h('mptk-view', null, 'nan')),
    h(KitPage, { loadingBottomOffset: -30 }, h('mptk-view', null, 'negative')),
  ))
  await flush()
  await flush()
  const badges = loadingBadges(view.container)
  assert.equal(badges.length, 2, '前置：两棵 KitPage 的角标都可见')
  for (const badge of badges) {
    assert.equal(inlineStyle(badge), '', '非法页面值按 0 处理，且不得回退去吃全局 120')
  }
  view.unmount()
  await flush()
})

test('等待角标偏移：defaultUi 关闭或非 KitPage 树都不渲染角标，偏移无消费者', async () => {
  setKitConfig({ runtime: { loading: { defaultUi: false, bottomOffset: 120 } } })
  const scope = pageKeyOf(globalThis.__mptkDomPage)
  sharedLoadingSlot().show(scope)

  const plain = mount(h('mptk-view', null, 'not-a-page'))
  await flush()
  assert.equal(loadingBadges(plain.container).length, 0, '非 KitPage 不挂内置角标，全局偏移不影响它')
  plain.unmount()

  const view = mount(h(KitPage, { loadingBottomOffset: 200 }, h('mptk-view', null, 'page')))
  await flush()
  await flush()
  assert.equal(loadingBadges(view.container).length, 0, 'defaultUi=false 时即使传了页面偏移也不渲染角标')
  view.unmount()
  await flush()
})

// ---------- 可见性门控 Hook 与页面加载 Hook ----------

async function loadPage() {
  fireTaroHook('useLoad', {})
  fireTaroHook('useReady')
  fireTaroHook('useDidShow')
  await flush()
}

test('PageScope.subscribeVisibility：show/hide 派发、同拍乱序、停止后停派发、OPEN_PAGE_SCOPE 恒可见', async () => {
  const core = createPageLifecycle({})
  const seen = []
  const off = core.scope.subscribeVisibility((visible) => seen.push(visible))
  core.load({})
  core.ready()
  core.show()
  await flush()
  assert.deepEqual(seen, [true], 'show 派发 true')

  core.hide()
  assert.deepEqual(seen, [true, false], 'hide 同步派发 false')
  core.show()
  core.hide()
  await flush()
  assert.deepEqual(seen, [true, false], '同拍 show→hide 的晚到 show 不把可见性翻回 true')
  core.show()
  await flush()
  assert.deepEqual(seen, [true, false, true], '下一次 show 恢复派发')

  core.stop()
  core.show()
  await flush()
  assert.equal(seen.length, 3, '停止后不再派发')
  off()
  assert.equal(OPEN_PAGE_SCOPE.subscribeVisibility(() => {})(), undefined, 'OPEN_PAGE_SCOPE 订阅返回 noop')
  assert.equal(OPEN_PAGE_SCOPE.isVisible(), true, 'OPEN_PAGE_SCOPE 恒可见')
})

test('usePageLoad：load 相位兑现后执行一次、启动门与卸载保护', async () => {
  let releaseInit
  const gate = new Promise((resolve) => { releaseInit = resolve })
  startStartup({ init: async () => { await gate } })
  const calls = []
  function Page() {
    usePageLifecycle({ onLoad: () => calls.push('onLoad') })
    usePageLoad(() => calls.push('usePageLoad'))
    return h(KitPage, null, h('mptk-view', null, 'A'))
  }
  const view = mount(h(Page))
  fireTaroHook('useLoad', {})
  await flush()
  assert.deepEqual(calls, [], '启动门未过不执行')
  releaseInit()
  await flush()
  assert.deepEqual(calls, ['onLoad', 'usePageLoad'], 'load 兑现后执行一次')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(calls, ['onLoad', 'usePageLoad'], 'show 不重复执行')
  view.unmount()
  await flush()

  let releaseSecond
  const secondGate = new Promise((resolve) => { releaseSecond = resolve })
  startStartup({ init: async () => { await secondGate } })
  const early = []
  function Early() {
    usePageLoad(() => early.push('early'))
    return h('mptk-view', null)
  }
  const pending = mount(h(Early))
  fireTaroHook('useLoad', {})
  pending.unmount()
  releaseSecond()
  await flush()
  assert.deepEqual(early, [], '卸载前 load 未兑现则跳过')
})

test('usePageLoad：StrictMode 与多实例共存，不占 usePageLifecycle 首个 hook 的 owner', async () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => { warnings.push(args.join(' ')) }
  try {
    const calls = []
    function Page() {
      usePageLifecycle({ onShow: () => calls.push('owner:show') })
      usePageLoad(() => calls.push('load:a'))
      usePageLoad(() => calls.push('load:b'))
      return h(KitPage, null, h('mptk-view', null, 'A'))
    }
    const strictView = mount(h(Page), { strict: true })
    await loadPage()
    assert.deepEqual(calls, ['load:a', 'load:b', 'owner:show'], 'StrictMode 下多实例各跑一次，owner 仍生效')
    assert.deepEqual(warnings, [], '不产生非 owner 或重复 hook 告警')
    strictView.unmount()
    await flush()

    calls.length = 0
    const plain = mount(h(Page))
    await loadPage()
    assert.deepEqual(calls, ['load:a', 'load:b', 'owner:show'], '非 StrictMode 下同样不抢 owner')
    plain.unmount()
    await flush()
  } finally {
    console.warn = originalWarn
  }
})

test('useVisibleEffect / useVisibleUpdateEffect：首次显示与首次不执行、隐藏 pending、show 补一次', async () => {
  const first = []
  const update = []
  function Page({ a = 1 }) {
    useVisibleEffect(() => first.push(`e:${a}`), [a])
    useVisibleUpdateEffect(() => update.push(`u:${a}`), [a])
    return h(KitPage, null, h('mptk-view', null, String(a)))
  }
  const view = mount(h(Page))
  await loadPage()
  assert.deepEqual(first, ['e:1'], 'useVisibleEffect 首次显示执行一次')
  assert.deepEqual(update, [], 'useVisibleUpdateEffect 首次不执行')

  view.rerender(h(Page, { a: 2 }))
  await flush()
  assert.deepEqual(first, ['e:1', 'e:2'], '可见时 deps 变化立即执行')
  assert.deepEqual(update, ['u:2'], 'useVisibleUpdateEffect 只处理 deps 变化')

  fireTaroHook('useDidHide')
  await flush()
  view.rerender(h(Page, { a: 3 }))
  await flush()
  view.rerender(h(Page, { a: 4 }))
  await flush()
  assert.deepEqual(first, ['e:1', 'e:2'], '隐藏时不执行')
  assert.deepEqual(update, ['u:2'], '隐藏时不执行')

  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(first, ['e:1', 'e:2', 'e:4'], 'show 补执行一次并合并中间触发')
  assert.deepEqual(update, ['u:2', 'u:4'], 'show 补执行一次并合并中间触发')
  view.unmount()
  await flush()
})

test('可见性门控调度器：单飞 + 尾随一次、失败保留 pending 不自动循环、enabled 语义', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const calls = []
  let shouldFail = false
  function Page({ a, enabled = true }) {
    useVisibleUpdateEffect(() => {
      calls.push(a)
      if (shouldFail) return Promise.reject(new Error('boom'))
      return a === 1 ? gate : undefined
    }, [a], { enabled })
    return h(KitPage, null, h('mptk-view', null, String(a)))
  }
  const errors = []
  const originalError = console.error
  console.error = (...args) => { errors.push(args.join(' ')) }
  try {
    const view = mount(h(Page, { a: 0 }))
    await loadPage()
    assert.deepEqual(calls, [], '首次不执行')

    view.rerender(h(Page, { a: 1 }))
    await flush()
    assert.deepEqual(calls, [1], '进入在飞')
    view.rerender(h(Page, { a: 2 }))
    await flush()
    assert.deepEqual(calls, [1], '在飞期间不并发')
    release()
    await flush()
    assert.deepEqual(calls, [1, 2], '当前结束后补一次尾随')

    shouldFail = true
    view.rerender(h(Page, { a: 3 }))
    await flush()
    assert.equal(errors.length, 1, '失败记日志')
    await flush()
    assert.deepEqual(calls, [1, 2, 3], '可见状态下失败不自动循环重试')

    view.rerender(h(Page, { a: 4, enabled: false }))
    await flush()
    assert.deepEqual(calls, [1, 2, 3], 'enabled=false 不执行、不记 pending')
    view.rerender(h(Page, { a: 4, enabled: true }))
    await flush()
    assert.deepEqual(calls, [1, 2, 3], 'false→true 不自动触发')
    shouldFail = false
    view.rerender(h(Page, { a: 5, enabled: true }))
    await flush()
    assert.deepEqual(calls, [1, 2, 3, 5], '依赖变化后恢复执行')
    view.unmount()
    await flush()
  } finally {
    console.error = originalError
  }
})

test('可见性门控：StrictMode 幂等、晚挂载、隐藏页按本页归属、停止后清理', async () => {
  const calls = []
  function Page({ a = 1 }) {
    useVisibleEffect(() => calls.push(`e:${a}`), [a])
    return h(KitPage, null, h('mptk-view', null, String(a)))
  }
  const strictView = mount(h(Page), { strict: true })
  await loadPage()
  assert.deepEqual(calls, ['e:1'], 'StrictMode 只跑一次')
  strictView.rerender(h(Page, { a: 2 }))
  await flush()
  assert.deepEqual(calls, ['e:1', 'e:2'], 'StrictMode 下 deps 变化正常执行')
  strictView.unmount()
  await flush()

  const late = []
  function Late({ id }) {
    useVisibleEffect(() => late.push(id), [])
    return h('mptk-view', null, id)
  }
  const page = mount(pageTree())
  await loadPage()
  const visibleChild = mount(h(Late, { id: 'visible' }))
  await flush()
  assert.deepEqual(late, ['visible'], '可见页晚挂载补首次执行')

  fireTaroHook('useDidHide')
  await flush()
  const pageKey = pageKeyOf(globalThis.__mptkDomPage)
  const hiddenChild = mount(h(PageKeyContext.Provider, { value: pageKey }, h(Late, { id: 'hidden' })))
  await flush()
  assert.deepEqual(late, ['visible'], '隐藏页挂载不执行')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(late, ['visible', 'hidden'], '回到前台后按本页 show 补执行')

  hiddenChild.unmount()
  visibleChild.unmount()
  page.unmount()
  await flush()

  const stopped = []
  function StopProbe({ a }) {
    useVisibleEffect(() => stopped.push(a), [a])
    return h('mptk-view', null)
  }
  function StopPage({ a }) {
    usePageLifecycle({})
    return h(KitPage, null, h(StopProbe, { a }))
  }
  const stopping = mount(h(StopPage, { a: 1 }))
  await loadPage()
  assert.deepEqual(stopped, [1], '前置：先执行一次')
  fireTaroHook('useUnload')
  stopping.rerender(h(StopPage, { a: 2 }))
  await flush()
  assert.deepEqual(stopped, [1], '页面卸载后 deps 变化不再执行')
  stopping.unmount()
  await flush()
})

test('初始 scope 带 key：隐藏页子组件不跟栈顶可见页，本页 show 后才执行', async () => {
  const pageA = globalThis.__mptkDomPage
  const pageB = makePage('pages/b/index')
  const keyA = pageKeyOf(pageA)
  const coreA = createPageLifecycle({})
  coreA.publish()
  coreA.load({})
  coreA.ready()
  coreA.show()
  await flush()
  coreA.hide()
  setStack([pageA, pageB])
  await flush()

  const calls = []
  function Child() {
    useVisibleEffect(() => calls.push('child'), [])
    return h('mptk-view', null)
  }
  const child = mount(h(PageKeyContext.Provider, { value: keyA }, h(Child)))
  await flush()
  assert.deepEqual(calls, [], '栈顶是可见 B 页时，A 页隐藏子组件不执行')

  coreA.show()
  await flush()
  assert.deepEqual(calls, ['child'], 'A 页 show 后执行')
  child.unmount()
  await flush()
})

test('乱序 show→hide：useOnPageShow 不触发、subscribeVisibility 不派发 true、hasShown 不变', async () => {
  const core = createPageLifecycle({})
  core.publish()
  const visibility = []
  const showEvents = []
  core.scope.subscribeVisibility((visible) => visibility.push(visible))
  core.scope.subscribeShow(() => showEvents.push('show'))
  core.load({})
  core.ready()

  function Probe() {
    useOnPageShow(() => showEvents.push('useOnPageShow'))
    return h('mptk-view', null)
  }
  const probe = mount(h(PageKeyContext.Provider, { value: pageKeyOf(globalThis.__mptkDomPage) }, h(Probe)))
  await flush()
  assert.deepEqual(showEvents, [], '前置：订阅与钩子已挂在隐藏页上')

  core.show()
  core.hide()
  await flush()
  assert.deepEqual(visibility, [], '不派发 visibility true')
  assert.deepEqual(showEvents, [], 'useOnPageShow 与 subscribeShow 均不触发')
  assert.equal(core.scope.hasShown(), false, 'hasShown 保持 false')
  assert.equal(core.scope.isVisible(), false)

  core.show()
  await flush()
  assert.deepEqual(visibility, [true], '后续正常 show 恢复派发')
  assert.deepEqual(showEvents, ['show', 'useOnPageShow'], '正常 show 派发订阅与首次补跑')
  probe.unmount()
  await flush()
})

test('VisibilityProvider：默认不变、嵌套 parent && visible、页面与组件隐藏分别 pending', async () => {
  const first = []
  const updates = []
  const seen = []
  function Child({ a = 1 }) {
    seen.push(useComponentVisible())
    useVisibleEffect(() => first.push(`e:${a}`), [a])
    useVisibleUpdateEffect(() => updates.push(`u:${a}`), [a])
    return h('mptk-view', null)
  }
  function Page({ a = 1, outer = true, inner = true }) {
    return h(
      KitPage,
      null,
      h(VisibilityProvider, { visible: outer }, h(VisibilityProvider, { visible: inner }, h(Child, { a }))),
    )
  }
  const view = mount(h(Page, { outer: false, inner: true }))
  await loadPage()
  assert.deepEqual(first, [], 'Provider 隐藏时首次不执行')
  assert.equal(seen[seen.length - 1], false, 'useComponentVisible 取祖先可见性')
  view.rerender(h(Page, { a: 2, outer: false, inner: true }))
  await flush()
  assert.deepEqual(updates, [], '隐藏期间 deps 变化不执行')
  view.rerender(h(Page, { a: 3, outer: true, inner: true }))
  await flush()
  assert.deepEqual(first, ['e:3'], '恢复可见后补执行一次并合并中间触发')
  assert.deepEqual(updates, ['u:3'], 'useVisibleUpdateEffect 同样补一次')
  assert.equal(seen[seen.length - 1], true)

  fireTaroHook('useDidHide')
  await flush()
  view.rerender(h(Page, { a: 4, outer: true, inner: true }))
  await flush()
  assert.deepEqual(first, ['e:3'], '页面隐藏 + Provider 可见仍 pending')
  fireTaroHook('useDidShow')
  await flush()
  assert.deepEqual(first, ['e:3', 'e:4'], '页面恢复可见补执行')

  view.rerender(h(Page, { a: 5, outer: true, inner: false }))
  await flush()
  assert.deepEqual(first, ['e:3', 'e:4'], 'Provider 隐藏 + 页面可见仍 pending')
  assert.equal(seen[seen.length - 1], false, '嵌套可见性为 parent && visible')
  view.rerender(h(Page, { a: 6, outer: true, inner: true }))
  await flush()
  assert.deepEqual(first, ['e:3', 'e:4', 'e:6'], '内层恢复可见补执行')
  view.unmount()
  await flush()
})

test('Popup 集成：退场仍挂载期间子组件不执行，关闭期间 deps 变化在重开后补执行', async () => {
  const calls = []
  function Probe({ a = 1 }) {
    useVisibleEffect(() => calls.push(`p:${a}`), [a])
    return h('mptk-view', null)
  }
  function Page({ open, a = 1 }) {
    return h(KitPage, null, h(Popup, { open, duration: 1000 }, h(Probe, { a })))
  }
  const view = mount(h(Page, { open: false }))
  await loadPage()
  assert.deepEqual(calls, [], '关闭时子组件不执行')
  view.rerender(h(Page, { open: true }))
  await flush()
  assert.deepEqual(calls, ['p:1'], '打开后执行')
  view.rerender(h(Page, { open: false, a: 2 }))
  await flush()
  assert.deepEqual(calls, ['p:1'], '退场动画期间仍挂载但不执行')
  view.rerender(h(Page, { open: true, a: 2 }))
  await flush()
  assert.deepEqual(calls, ['p:1', 'p:2'], '重新打开补执行')
  view.unmount()
  await flush()
})

test('Popup 遮罩首帧按 0→1 过渡：不跳过 --open 动画', async () => {
  function Page({ open }) {
    return h(KitPage, null, h(Popup, { open, duration: 300 }, h('mptk-view', null, 'panel')))
  }
  const view = mount(h(Page, { open: false }))
  await loadPage()
  const states = []
  const overlayClasses = () => {
    for (const el of view.container.querySelectorAll('[classname]')) {
      const classes = (el.getAttribute('classname') ?? '').split(/\s+/)
      if (classes.includes('mptk-overlay')) return classes
    }
    return null
  }
  const record = () => {
    const classes = overlayClasses()
    states.push(classes === null ? 'none' : classes.includes('mptk-overlay--open') ? 'open' : 'closed')
  }
  view.rerender(h(Page, { open: true }))
  record()
  for (let i = 0; i < 5; i += 1) {
    await flush()
    record()
  }
  assert.ok(states.includes('closed'), `遮罩存在先关闭后打开的过渡帧，实际 ${states.join(' → ')}`)
  assert.equal(states.at(-1), 'open', `遮罩最终必须处于 --open，实际 ${states.join(' → ')}`)
  view.unmount()
  await flush()
})

test('ImagePopup onExited：首挂不触发，开启后清空并关闭只补发一次', async () => {
  const calls = []
  function Page({ open, slides }) {
    return h(ImagePopup, { open, slides, onExited: () => calls.push('exited') })
  }
  const view = mount(h(Page, { open: false, slides: [] }))
  await flush()
  assert.equal(calls.length, 0, '首挂 open=false 不得触发 onExited')
  view.rerender(h(Page, { open: true, slides: [{ src: 'a.png' }] }))
  await flush()
  view.rerender(h(Page, { open: false, slides: [] }))
  await flush()
  assert.equal(calls.length, 1, '开启后清空并关闭应补发一次 onExited')
  view.rerender(h(Page, { open: false, slides: [] }))
  await flush()
  assert.equal(calls.length, 1, '重复渲染不得重复补发')
  view.unmount()
  await flush()
})

test('AbortSignal：hide 不 abort；卸载与页面停止 abort', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const signals = []
  function Probe() {
    useVisibleEffect(({ signal }) => {
      signals.push(signal)
      return gate
    }, [])
    return h('mptk-view', null)
  }
  function Page({ onHandle }) {
    onHandle(usePageLifecycle({}))
    return h(KitPage, null, h(Probe))
  }
  let handle
  const view = mount(h(Page, { onHandle: (value) => { handle = value } }))
  await loadPage()
  assert.equal(signals.length, 1, '前置：在途 effect 执行一次')
  fireTaroHook('useDidHide')
  await flush()
  assert.equal(signals[0].aborted, false, 'hide 不 abort 在途 effect')
  fireTaroHook('useDidShow')
  await flush()
  assert.equal(signals[0].aborted, false, '恢复可见也不 abort')
  handle.stop()
  assert.equal(signals[0].aborted, true, '页面停止 abort 在途 effect')
  view.unmount()
  await flush()

  const unmountSignals = []
  function UnmountPage() {
    useVisibleEffect(({ signal }) => {
      unmountSignals.push(signal)
      return gate
    }, [])
    return h('mptk-view', null)
  }
  const unmountView = mount(h(UnmountPage))
  await flush()
  assert.equal(unmountSignals.length, 1, '前置：组件 effect 执行一次')
  unmountView.unmount()
  assert.equal(unmountSignals[0].aborted, true, '组件卸载 abort 在途 effect')
  release()
  await flush()
})

test('abort 后 effect reject 不记错误、不置 pending、不再执行；真实错误行为不变', async () => {
  const errors = []
  const originalError = console.error
  console.error = (...args) => { errors.push(args.join(' ')) }
  try {
    const calls = []
    function Probe({ a = 1 }) {
      useVisibleEffect(({ signal }) => {
        calls.push(a)
        return new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
          })
        })
      }, [a])
      return h('mptk-view', null)
    }
    let handle
    function Page({ a = 1 }) {
      handle = usePageLifecycle({})
      return h(KitPage, null, h(Probe, { a }))
    }
    const view = mount(h(Page))
    await loadPage()
    assert.deepEqual(calls, [1], '前置：执行一次')
    handle.stop()
    await flush()
    assert.deepEqual(errors, [], 'abort 后 reject 不记错误')
    assert.deepEqual(calls, [1], 'abort 后不再执行')
    view.unmount()
    await flush()

    const failCalls = []
    function FailProbe({ a }) {
      useVisibleEffect(() => {
        failCalls.push(a)
        return Promise.reject(new Error('boom'))
      }, [a])
      return h('mptk-view', null)
    }
    const failView = mount(h(FailProbe, { a: 1 }))
    await flush()
    assert.deepEqual(failCalls, [1], '真实错误执行一次')
    assert.equal(errors.length, 1, '真实错误仍记日志')
    await flush()
    assert.deepEqual(failCalls, [1], '真实错误不自动循环重试')
    failView.unmount()
    await flush()
  } finally {
    console.error = originalError
  }
})

test('AbortController 缺失兜底：最小 RequestSignal 仍可监听，hide 不 abort、卸载 abort', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'AbortController')
  Object.defineProperty(globalThis, 'AbortController', { value: undefined, configurable: true, writable: true })
  try {
    const signals = []
    const abortedEvents = []
    function Probe() {
      useVisibleEffect(({ signal }) => {
        signals.push(signal)
        assert.equal(typeof signal.addEventListener, 'function', 'signal 有 addEventListener')
        assert.equal(typeof signal.removeEventListener, 'function', 'signal 有 removeEventListener')
        signal.addEventListener('abort', () => abortedEvents.push('abort'))
        return new Promise(() => {})
      }, [])
      return h('mptk-view', null)
    }
    function Page() {
      usePageLifecycle({})
      return h(KitPage, null, h(Probe))
    }
    const view = mount(h(Page))
    await loadPage()
    assert.equal(signals.length, 1, '前置：执行一次')
    assert.equal(signals[0].aborted, false)
    fireTaroHook('useDidHide')
    await flush()
    assert.equal(signals[0].aborted, false, 'hide 不 abort 兜底 signal')
    fireTaroHook('useDidShow')
    await flush()
    view.unmount()
    await flush()
    assert.equal(signals[0].aborted, true, '卸载 abort 兜底 signal')
    assert.deepEqual(abortedEvents, ['abort'], 'abort 监听触发一次')
  } finally {
    if (saved === undefined) delete globalThis.AbortController
    else Object.defineProperty(globalThis, 'AbortController', saved)
  }
})

test('Segmented autoScroll：首次无动画落位、舒适区不动、动态插入等重测就绪、resize 不拽回与受限容器跳过', async () => {
  const { Segmented } = await import('../dist/segmented/index.js')
  const { act } = React
  let layout = {
    trackLeft: 0,
    trackWidth: 800,
    viewWidth: 300,
    cells: [
      { left: 0, width: 100 },
      { left: 100, width: 100 },
      { left: 200, width: 100 },
      { left: 300, width: 100 },
      { left: 400, width: 100 },
      { left: 500, width: 100 },
      { left: 600, width: 100 },
      { left: 700, width: 100 },
    ],
    fail: false,
  }
  let queryCalls = 0
  globalThis.__mptkDomSelectorQuery = () => {
    const selectors = []
    const q = {
      select: (sel) => {
        selectors.push(sel)
        return { boundingClientRect: () => q }
      },
      exec: (cb) => {
        queryCalls += 1
        if (layout.fail) {
          cb(selectors.map(() => null))
          return
        }
        const results = selectors.map((sel) => {
          if (sel.endsWith('-track')) return { left: layout.trackLeft, top: 0, width: layout.trackWidth }
          if (sel.endsWith('-scroll')) return { width: layout.viewWidth }
          const m = /-i(\d+)$/.exec(sel)
          if (m) {
            const c = layout.cells[Number(m[1])]
            return c ? { left: layout.trackLeft + c.left, width: c.width } : null
          }
          return null
        })
        cb(results)
      },
    }
    return q
  }
  const waitTimer = () => act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 15))
  })

  try {
    const baseItems = Array.from({ length: 8 }, (_, i) => ({ value: `t${i}`, label: `项${i}` }))
    // 1. 首次挂载选中靠后项：默认无动画落位居中（t6: left=600, center=650 -> 500）
    const view = mount(h(Segmented, { items: baseItems, value: 't6', width: 'scroll' }))
    await waitTimer()
    const scrollEl = view.container.querySelector('mptk-scroll-view')
    assert.ok(scrollEl, 'scroll 档应渲染 ScrollView')
    assert.equal(scrollEl.getAttribute('scroll-left'), '500', '首次越界应居中落位到 500')
    assert.equal(scrollEl.getAttribute('scroll-with-animation'), 'false', '首次定位默认不带动画')
    assert.equal(scrollEl.getAttribute('scroll-into-view'), null, '不再输出 scrollIntoView')

    // 2. 切到已在舒适区内的项（t6 居中到 500 后，scrollLeft 仍在初始 ref=0 下，先切 t0；先测 t5 仍在舒适区?）
    //    由于测试桩未真实触发 onScroll，scrollLeftRef 仍为 0；此时切到 t1（left=100, right=200，在默认安全区 [45, 255] 内）
    await act(async () => {
      view.rerender(h(Segmented, { items: baseItems, value: 't1', width: 'scroll' }))
    })
    assert.equal(scrollEl.getAttribute('scroll-left'), '500', '舒适区内项不应触发滚动更新')

    // 3. 切到越界项 t4（left=400, center=450 -> 300），带动画滚动
    await act(async () => {
      view.rerender(h(Segmented, { items: baseItems, value: 't4', width: 'scroll' }))
    })
    assert.equal(scrollEl.getAttribute('scroll-left'), '300', '越界项应居中滚到 300')
    assert.equal(scrollEl.getAttribute('scroll-with-animation'), 'true', '切换时应带动画')

    // 4. 动态插入新项并同时选中：在重测完成前不得用旧几何滚
    const insertedItems = [
      baseItems[0],
      { value: 'new', label: '新插入项' },
      ...baseItems.slice(1),
    ]
    layout = {
      ...layout,
      trackWidth: 960,
      cells: [
        { left: 0, width: 100 },
        { left: 100, width: 160 },
        { left: 260, width: 100 },
        { left: 360, width: 100 },
        { left: 460, width: 100 },
        { left: 560, width: 100 },
        { left: 660, width: 100 },
        { left: 760, width: 100 },
        { left: 860, width: 100 },
      ],
    }
    await act(async () => {
      view.rerender(h(Segmented, { items: insertedItems, value: 'new', width: 'scroll' }))
    })
    // 重测尚未完成，应保持上一次 scroll-left
    assert.equal(scrollEl.getAttribute('scroll-left'), '300', '重测完成前不得使用旧几何提前滚动')
    await waitTimer()
    // new: left=100, width=160, center=180 -> clamp(180 - 150, 0, 660) = 30
    assert.equal(scrollEl.getAttribute('scroll-left'), '30', '动态插入重测就绪后应按新几何居中到 30')
    assert.equal(scrollEl.getAttribute('scroll-with-animation'), 'true', '动态插入选中应带动画')

    // 5. windowResize 重测不得把位置拽走
    const beforeResizeCalls = queryCalls
    await act(async () => {
      for (const listener of globalThis.__mptkDomResizeListeners ?? []) listener()
    })
    assert.ok(queryCalls > beforeResizeCalls, 'windowResize 应触发重测')
    assert.equal(scrollEl.getAttribute('scroll-left'), '30', 'windowResize 不应强行改写 scroll-left')

    // 6. autoScroll="none" 释放 scrollLeft 控制
    await act(async () => {
      view.rerender(h(Segmented, { items: insertedItems, value: 't7', width: 'scroll', autoScroll: 'none' }))
    })
    assert.equal(scrollEl.getAttribute('scroll-left'), null, 'autoScroll="none" 时不应再设 scrollLeft')
    view.unmount()

    // 7. 浮层等受限容器（boundingClientRect 全 null）安全跳过自动滚动
    layout = { ...layout, fail: true }
    const fallbackView = mount(h(Segmented, { items: baseItems, value: 't6', width: 'scroll' }))
    await waitTimer()
    const fallbackScroll = fallbackView.container.querySelector('mptk-scroll-view')
    assert.equal(fallbackScroll.getAttribute('scroll-left'), null, '量不到几何时应安全跳过滚动')
    fallbackView.unmount()

    // 8. equal 档段宽均分铺满整条轨道、没有横向滚动：不触发滚动测量与自动定位
    layout = { ...layout, fail: false, trackWidth: 800, viewWidth: 300 }
    const queryCallsBeforeEqual = queryCalls
    const equalView = mount(h(Segmented, { items: baseItems, value: 't6', width: 'equal' }))
    await waitTimer()
    const equalScroll = equalView.container.querySelector('mptk-scroll-view')
    assert.equal(equalScroll.getAttribute('scroll-left'), null, 'equal 不做自动滚动定位')
    assert.equal(queryCalls, queryCallsBeforeEqual, 'equal 不发起滚动相关几何测量')
    equalView.unmount()

    // 9. 隐藏态量到 0 宽几何不得置假初始化：显形重试成功后仍能正确居中落位
    layout = { ...layout, trackWidth: 0, viewWidth: 0, fail: false }
    const hiddenView = mount(h(Segmented, { items: baseItems, value: 't6', width: 'scroll' }))
    await waitTimer()
    assert.equal(hiddenView.container.querySelector('mptk-scroll-view').getAttribute('scroll-left'), null, '零几何不做定位')
    layout = { ...layout, trackWidth: 800, viewWidth: 300 }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120))
    })
    assert.equal(
      hiddenView.container.querySelector('mptk-scroll-view').getAttribute('scroll-left'),
      '500',
      '显形后重试成功仍按等分几何居中落位',
    )
    hiddenView.unmount()
  } finally {
    delete globalThis.__mptkDomSelectorQuery
    globalThis.__mptkDomResizeListeners = []
  }
})
