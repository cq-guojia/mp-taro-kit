/**
 * KitPage 内置滚动壳、下拉刷新状态机与配置契约自检。
 * 用 jsdom + React 真挂载 dist 产物，组件桩保留全部事件和 refresher 属性供断言与触发。
 */
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { installDom, setRenderer, mount, cleanupDom, flush } from './helpers/dom.mjs'
import { preResolve } from './helpers/resolve.mjs'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8')
const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client'])
const reactUrl = JSON.stringify(PRE_RESOLVED.get('react'))

const componentsStub = `
import { createElement } from ${reactUrl}
const make = (tag) => (props) => {
  const { children, ...rest } = props
  ;(globalThis.__mptkScrollProps ??= []).push({ tag, props: rest })
  const attrs = {}
  for (const [key, value] of Object.entries(rest)) {
    if (value === undefined || typeof value === 'function' || value !== null && typeof value === 'object') continue
    attrs['data-' + key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())] = String(value)
  }
  if (props.className !== undefined) attrs.class = props.className
  if (props.style !== undefined && typeof props.style === 'object') attrs.style = props.style
  return createElement(tag, attrs, children)
}
export const View = make('mptk-view')
export const Text = make('mptk-text')
// Taro 的 <Slot name="x"> 编译为 <view slot="x">；桩只认 Slot 的 name，不认 View 上手写 slot。
export const Slot = (props) => {
  const rendered = make('mptk-view')(props)
  return createElement(rendered.type, { ...rendered.props, slot: props.name }, rendered.props.children)
}
export const ScrollView = make('mptk-scroll-view')
export const Image = make('mptk-image')
export const Swiper = make('mptk-swiper')
export const SwiperItem = make('mptk-swiper-item')
export const Canvas = make('mptk-canvas')
`
const taroStub = `
import React from ${reactUrl}
const noop = () => {}
const register = () => (fn) => {
  const ref = React.useRef(fn)
  ref.current = fn
  React.useLayoutEffect(() => {
    const callback = (...args) => ref.current(...args)
    ;(globalThis.__mptkScrollHooks ??= []).push(callback)
    return () => {
      const list = globalThis.__mptkScrollHooks
      const index = list.indexOf(callback)
      if (index >= 0) list.splice(index, 1)
    }
  }, [])
}
export const useLoad = register()
export const useReady = register()
export const useDidShow = register()
export const useDidHide = register()
export const useUnload = register()
export const useShareAppMessage = register()
export default {
  getCurrentInstance: () => ({ page: globalThis.__mptkDomPage }),
  getCurrentPages: () => globalThis.__mptkDomStack ?? [],
  createSelectorQuery: () => {
    const selectors = []
    const q = {
      select: (selector) => { selectors.push(selector); return q },
      node: () => q,
      fields: () => q,
      boundingClientRect: () => q,
      exec: (cb) => {
        ;(globalThis.__mptkMeasureQueries ??= []).push(selectors)
        cb([
          { node: {}, height: globalThis.__mptkHeaderHeight },
          { node: {}, height: globalThis.__mptkScrollHeight },
        ])
      },
    }
    return q
  },
  getApp: () => globalThis.__mptkTestApp,
${TARO_COMMON_API}
  getRenderer: () => globalThis.__mptkTestRenderer ?? 'webview',
  vibrateShort: (opt) => { (globalThis.__mptkVibrateCalls ??= []).push(opt); return Promise.resolve() },
  onWindowResize: (cb) => { (globalThis.__mptkResizeListeners ??= []).push(cb) },
  offWindowResize: (cb) => {
    const list = globalThis.__mptkResizeListeners ?? []
    const index = list.indexOf(cb)
    if (index >= 0) list.splice(index, 1)
  },
}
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
const { ScrollView } = await import('@tarojs/components')
setRenderer({ React, createRoot, act: React.act })
const h = React.createElement

const { resetKitForTests } = await import('../dist/testing/index.js')
const { getKitConfig, setKitConfig } = await import('../dist/config/kit-config.js')
const { KitPage, useKitPageScroll } = await import('../dist/kit-page/index.js')
const { hasDirectScrollView } = await import('../dist/kit-page/scroll-inject.js')
const {
  createPullDownRefreshController,
  resolveRefresherDefaultStyle,
  clampPullDistance,
  resolvePullStatus,
} = await import('../dist/kit-page/pull-down-refresh.js')
const {
  normalizeRefresherStatus,
  resolveEffectiveMaxDistance,
  resolvePullProgress,
  resolveSecondFloorHeight,
  resolveSecondFloorStatus,
} = await import('../dist/kit-page/second-floor.js')
const { validateConfig, renderRuntimeGenerated, resolveConfig } = await import('../scripts/lib/kit-config.mjs')
const { toCanonicalIR } = await import('../scripts/lib/kit-config-shape.mjs')
const { applyDisableScroll } = await import(pathToFileURL(`${root}/scripts/plugin/index.cjs`).href)
const authorConfig = (await import(pathToFileURL(`${root}/kit.config.mjs`).href)).default
const defaults = resolveConfig(authorConfig)

function scrollViewProps() {
  return (globalThis.__mptkScrollProps ?? []).filter((entry) => entry.tag === 'mptk-scroll-view').map((entry) => entry.props)
}

beforeEach(() => {
  installDom()
  resetKitForTests()
  globalThis.__mptkScrollProps = []
  globalThis.__mptkScrollHooks = []
  globalThis.__mptkResizeListeners = []
  globalThis.__mptkMeasureQueries = []
  globalThis.__mptkTestRenderer = undefined
})

afterEach(async () => {
  await cleanupDom()
})

test('runtime.kitPage 默认值、校验、形状白名单与生成表同源', () => {
  const cfg = getKitConfig().runtime.kitPage
  assert.equal(cfg.scroll, false, '6.x 库默认关闭内置滚动，保持旧页面兼容')
  assert.equal(cfg.lowerThreshold, 50)
  assert.equal(cfg.showScrollbar, true)
  assert.equal(cfg.safeAreaBottom, true)
  assert.equal(cfg.bounces, false, '默认禁止未配置刷新/二楼时下拉露底')
  assert.deepEqual(cfg.pullDownRefresh, { style: 'base', threshold: 45, maxDistance: 90 })
  assert.deepEqual(cfg.secondFloor, { threshold: 150, closeThreshold: 80, scrollEnabled: true, pinned: true })

  const mutate = (path, value) => {
    const next = structuredClone(defaults)
    const keys = path.split('.')
    let node = next
    for (const key of keys.slice(0, -1)) node = node[key]
    node[keys[keys.length - 1]] = value
    return next
  }
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.scroll', true)))
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.bounces', true)))
  assert.throws(() => validateConfig(mutate('runtime.kitPage.scroll', 'yes')), /runtime\.kitPage\.scroll/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.bounces', 'no')), /runtime\.kitPage\.bounces/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.lowerThreshold', 0)), /runtime\.kitPage\.lowerThreshold/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.style', 'spin')), /runtime\.kitPage\.pullDownRefresh\.style/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.maxDistance', -1)), /runtime\.kitPage\.pullDownRefresh\.maxDistance/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.threshold', 0)), /runtime\.kitPage\.secondFloor\.threshold/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.closeThreshold', -10)), /runtime\.kitPage\.secondFloor\.closeThreshold/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.pinned', 'yes')), /runtime\.kitPage\.secondFloor\.pinned/)
  assert.throws(() => toCanonicalIR({ runtime: { kitPage: { scrol: true } } }), /未识别的键：runtime\.kitPage\.scrol/)
  assert.throws(() => toCanonicalIR({ runtime: { kitPage: { pullDownRefresh: { styl: 'base' } } } }), /未识别的键：runtime\.kitPage\.pullDownRefresh\.styl/)
  assert.throws(() => toCanonicalIR({ runtime: { kitPage: { secondFloor: { mode: 'full' } } } }), /未识别的键：runtime\.kitPage\.secondFloor\.mode/)
  assert.match(renderRuntimeGenerated(defaults), /kitPage: \{/)
  const rows = read('demo/src/kit-config.generated.ts')
  for (const key of ['runtime.kitPage.scroll', 'runtime.kitPage.bounces', 'runtime.kitPage.pullDownRefresh.style', 'runtime.kitPage.secondFloor.threshold', 'runtime.kitPage.safeAreaBottom']) {
    assert.ok(rows.includes(`"key": "${key}"`), `配置页清单缺 ${key}`)
  }
  assert.match(read('demo/kit.config.mjs'), /kitPage: \{ scroll: true, safeAreaBottom: false \}/, '演示站差异值没进宿主配置')
  setKitConfig({ runtime: { kitPage: { scroll: true, lowerThreshold: 120, bounces: true } } })
  assert.equal(getKitConfig().runtime.kitPage.scroll, true)
  assert.equal(getKitConfig().runtime.kitPage.lowerThreshold, 120)
  assert.equal(getKitConfig().runtime.kitPage.bounces, true)
  assert.equal(getKitConfig().runtime.kitPage.pullDownRefresh.style, 'base', '部分覆盖不能抹掉其它默认键')
  assert.equal(getKitConfig().runtime.kitPage.secondFloor.threshold, 150, '部分覆盖不能抹掉二楼默认键')
  assert.equal(defaults.runtime.kitPage.scroll, false)
})

test('下拉刷新纯状态机：单一 triggered 闸门、防重入、restore/abort 返回值与成功/失败复位', async () => {
  assert.equal(resolveRefresherDefaultStyle('base', false), 'none')
  assert.equal(resolveRefresherDefaultStyle('native-black', false), 'black')
  assert.equal(resolveRefresherDefaultStyle('native-white', false), 'white')
  assert.equal(resolveRefresherDefaultStyle('native-black', true), 'none', '自定义指示器必须关掉原生样式')
  assert.equal(clampPullDistance(120, 90), 90)
  assert.equal(resolvePullStatus(45, 45), 'ready')
  assert.equal(resolvePullStatus(44, 45), 'pulling')

  const changes = []
  let calls = 0
  let fail = false
  const machine = createPullDownRefreshController(
    () => {
      calls += 1
      return fail ? Promise.reject(new Error('业务失败')) : Promise.resolve()
    },
    (state) => changes.push(state),
  )
  assert.equal('pulling' in machine, false, '控制器不再承担 dy / status 状态')
  assert.equal('restore' in machine, false, '控制器不保留无状态变更的 restore')
  assert.equal('abort' in machine, false, '控制器不保留无状态变更的 abort')
  assert.equal(machine.isInFlight(), false)

  const first = machine.refresh()
  assert.deepEqual(machine.getState(), { triggered: true })
  assert.equal(machine.isInFlight(), true)
  void machine.refresh() // 刷新中重复触发不另起一轮
  assert.equal(calls, 1)
  assert.deepEqual(machine.getState(), { triggered: true })
  await first
  assert.equal(machine.isInFlight(), false)
  assert.deepEqual(machine.getState(), { triggered: false }, '成功必须复位')

  fail = true
  let rejected = false
  const second = machine.refresh()
  assert.equal(machine.getState().triggered, true)
  try {
    await second
  } catch {
    rejected = true
  }
  assert.equal(rejected, true, '业务错误不得被控制器吞掉')
  assert.deepEqual(machine.getState(), { triggered: false }, '失败也必须复位')
  assert.deepEqual(changes, [{ triggered: true }, { triggered: false }, { triggered: true }, { triggered: false }])
})

test('内置滚动壳：结构、有/无导航栏、触底转发、下拉刷新与稳定 overlay 容器', async () => {
  let reached = 0
  let resolveRefresh
  const tree = h(
    KitPage,
    {
      scroll: true,
      navBar: { title: '订单' },
      header: h('div', { id: 'fixed-header' }),
      onReachBottom: () => { reached += 1 },
      pullDownRefresh: { onRefresh: () => new Promise((resolve) => { resolveRefresh = resolve }) },
      overlay: h('div', { id: 'page-overlay' }),
    },
    h('div', { id: 'page-body' }, '内容'),
  )
  const entry = mount(tree)
  const sv = scrollViewProps()
  assert.equal(sv.length, 1, '内置滚动壳只有一个 ScrollView')
  const props = sv[0]
  assert.equal(props.scrollY, true)
  assert.equal(props.type, 'custom')
  assert.equal(props.enhanced, true)
  assert.equal(props.className, 'mptk-kit-page__scroll')
  assert.equal(props.lowerThreshold, 50)
  assert.equal(props.showScrollbar, true)
  assert.equal(props.id?.startsWith('mptk-kit-scroll-'), true)
  assert.equal(props.refresherEnabled, true)
  assert.equal(props.refresherDefaultStyle, 'none')
  assert.equal(props.refresherThreshold, 45)
  assert.equal(props.refresherTriggered, false)
  assert.equal(entry.container.querySelector('#fixed-header') !== null, true, '自绘固定头在滚动区上方')
  assert.equal(entry.container.querySelector('#page-body') !== null, true)
  assert.equal(entry.container.querySelector('#page-overlay') !== null, true)

  const shell = entry.container.querySelector('.mptk-page-shell--scroll')
  assert.ok(shell, '根容器带内置滚动标记类')
  const overlayHost = entry.container.querySelector('.mptk-kit-page__overlay')
  assert.ok(overlayHost, 'overlay 恒定分支存在')
  const content = entry.container.querySelector('.mptk-kit-page__content')
  assert.ok(content?.classList.contains('mptk-kit-page__content--safe-bottom'), '安全区走内容容器 padding，不另起 spacer')
  const nav = entry.container.querySelector('mptk-view.mptk-navbar')
  assert.ok(nav && shell.firstElementChild === nav, '导航栏在流内、位于滚动区前')
  const refreshSlot = entry.container.querySelector('[slot="refresher"]')
  assert.ok(refreshSlot?.classList.contains('mptk-kit-pull-refresh'))
  assert.ok(refreshSlot.querySelector('.mptk-wave'), '默认 refresh 样式内置弹性波浪')

  React.act(() => { props.onScrollToLower() })
  assert.equal(reached, 1, '触底回调没转发')

  React.act(() => { props.onRefresherStatusChange({ detail: { dy: 60 } }) })
  assert.ok(entry.container.querySelector('.mptk-wave__svg'), '过阈值后保持内置 SVG 贝塞尔波浪')
  assert.equal(entry.container.querySelector('.mptk-wave__canvas'), null, '不再渲染 Canvas')
  let refreshPromise
  entry.rerender(h(KitPage, {
    scroll: true,
    navBar: false,
    pullDownRefresh: {
      style: 'native-white',
      onRefresh: () => new Promise((resolve) => { resolveRefresh = resolve; refreshPromise = resolve }),
    },
  }, '内容'))
  const nextProps = scrollViewProps().at(-1)
  assert.equal(nextProps.refresherDefaultStyle, 'white', '原生白色样式映射到 refresher-default-style')
  assert.equal(entry.container.querySelector('mptk-view.mptk-navbar'), null, 'navBar={false} 不渲染导航栏')
  assert.equal(entry.container.querySelector('.mptk-kit-page__scroll') !== null, true, '无导航栏时滚动区仍在')

  React.act(() => { nextProps.onRefresherRefresh() })
  assert.equal(scrollViewProps().at(-1).refresherTriggered, true)
  resolveRefresh()
  await React.act(async () => { await Promise.resolve() })
  await flush()
  assert.equal(scrollViewProps().at(-1).refresherTriggered, false, 'refresh 结束后必须复位')
  assert.equal(typeof refreshPromise, 'function')
})

test('下拉刷新页面覆盖：自定义指示器、阈值与位置上限都落到 ScrollView', async () => {
  const entry = mount(h(KitPage, {
    scroll: { lowerThreshold: 80, showScrollbar: false, safeAreaBottom: false },
    pullDownRefresh: {
      style: 'base',
      threshold: 60,
      maxDistance: 100,
      indicator: (state) => h('span', { id: 'custom-indicator' }, `${state.status}:${state.dy}`),
      onRefresh: () => {},
    },
  }, '内容'))
  const props = scrollViewProps().at(-1)
  assert.equal(props.lowerThreshold, 80)
  assert.equal(props.showScrollbar, false)
  assert.equal(props.refresherThreshold, 60)
  assert.equal(props.refresherDefaultStyle, 'none')
  assert.equal(entry.container.querySelector('.mptk-kit-page__content--safe-bottom'), null, 'safeAreaBottom: false 不加底部 padding')
  React.act(() => { props.onRefresherPulling({ detail: { dy: 180 } }) })
  assert.equal(entry.container.querySelector('#custom-indicator')?.textContent, 'ready:100', '自定义指示器按 maxDistance 截断')
})

test('嵌套 ScrollView 拦截、scroll={false} 兼容与回顶只读回执', () => {
  const nested = [h('div', { key: 'a' }), h('div', { key: 'b', children: h(React.Fragment, null, 'x') })]
  assert.equal(hasDirectScrollView(nested, 'scroll-view'), false)
  assert.throws(
    () => mount(h(KitPage, { scroll: true }, h(ScrollView, null, '嵌套'))),
    /内置滚动已开启.*不要再放 ScrollView/,
  )
  assert.equal(scrollViewProps().length, 0)

  // scroll={false} 时保持旧路径：KitPage 自动认领第一个 ScrollView 并注入回顶回执。
  function Probe() {
    const onScroll = useKitPageScroll()
    return h('button', { onClick: () => onScroll(400) }, '回顶')
  }
  const entry = mount(h(KitPage, { scroll: false }, h(ScrollView, null, h(Probe))))
  const sv = scrollViewProps()
  assert.equal(sv.length, 1)
  assert.equal(sv[0].enhanced, true, '兼容路径仍注入 enhanced')
  assert.equal(typeof sv[0].onScroll, 'function')
  assert.equal(entry.container.querySelector('.mptk-page-shell--scroll'), null)
  React.act(() => { sv[0].onScroll({ detail: { scrollTop: 400 } }) })
  assert.ok(entry.container.querySelector('.mptk-fab'), '回顶按钮随滚动位置显隐')
})

test('插件在全局 Skyline 下补 disableScroll，允许页面显式关闭与整体关闭', () => {
  const asset = (json) => ({ type: 'asset', source: JSON.stringify(json) })
  const bundle = {
    'app.json': asset({ renderer: 'skyline', pages: ['pages/a/index'] }),
    'pages/a/index.json': asset({ navigationStyle: 'custom' }),
    'pages/b/index.json': asset({ disableScroll: false }),
    'pages/c/index.json': asset({ disableScroll: true }),
  }
  const appJson = JSON.parse(bundle['app.json'].source)
  assert.equal(applyDisableScroll(bundle, appJson), 1)
  assert.equal(JSON.parse(bundle['pages/a/index.json'].source).disableScroll, true)
  assert.equal(JSON.parse(bundle['pages/b/index.json'].source).disableScroll, false, '显式 false 保留')
  assert.equal(JSON.parse(bundle['pages/c/index.json'].source).disableScroll, true)

  const webview = { 'app.json': asset({ renderer: 'webview' }), 'pages/a/index.json': asset({}) }
  assert.equal(applyDisableScroll(webview, JSON.parse(webview['app.json'].source)), 0)
  assert.equal('disableScroll' in JSON.parse(webview['pages/a/index.json'].source), false)
})

test('内置滚动样式与插件产物契约', () => {
  const css = read('dist/kit-page/style/index.css')
  for (const cls of ['.mptk-page-shell--scroll', '.mptk-kit-page__scroll', '.mptk-kit-page__content', '.mptk-kit-page__content--safe-bottom', '.mptk-kit-page__overlay', '.mptk-kit-pull-refresh']) {
    assert.ok(css.includes(cls), `内置滚动样式缺 ${cls}`)
  }
  assert.equal(css.includes('.mptk-kit-page__safe-bottom'), false, '独立安全区 spacer 已删除')
  assert.match(css, /flex-basis:\s*var\(--mptk-s-zero\)/)
  assert.match(css, /height:\s*var\(--mptk-s-zero\)/)
  assert.match(css, /\.mptk-kit-page__content--safe-bottom\s*\{[^}]*padding-bottom:\s*env\(safe-area-inset-bottom\)/)
  assert.equal(existsSync(fileURLToPath(new URL('../demo/src/components/DemoShell.tsx', import.meta.url))), false, '私有 DemoShell 已删除')
  const demoCss = read('demo/dist/common.wxss')
  assert.match(demoCss, /mptk-page-shell--scroll/, '演示站产物缺内置滚动壳样式')
  const demoConfig = read('demo/dist/app.js')
  assert.match(demoConfig, /kitPage:\{scroll:!0/, '演示站产物没启用内置滚动')
  assert.match(read('scripts/plugin/index.cjs'), /applyDisableScroll/, '插件缺 disableScroll 自动注入')
})

async function captureWarn(fn) {
  const warnings = []
  const original = console.warn
  console.warn = (...args) => warnings.push(args.map(String).join(' '))
  try {
    await fn()
    await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  } finally {
    console.warn = original
  }
  return warnings
}

test('问题 1/2：Taro Slot 编译出原生 slot 属性，短内容用测量 px 兜底而非百分比高度', () => {
  assert.match(read('demo/dist/base.wxml'), /<view slot="\{\{i\.p\d+\}\}"/, 'WXML 模板缺 slot 属性')
  assert.match(read('demo/dist/common.js'), /name:"refresher"/, '产物缺 refresher slot 名')
  const kitSource = read('dist/kit-page/KitPage.js')
  assert.match(kitSource, /Slot/, 'KitPage 必须用 Taro Slot')
  assert.match(kitSource, /boundingClientRect\(\)/, '必须量滚动区实高')
  assert.doesNotMatch(read('dist/kit-page/style/index.css'), /min-height:\s*100%/, 'Skyline 不用子节点百分比高度')

  globalThis.__mptkScrollHeight = 640
  const entry = mount(h(KitPage, { scroll: true }, '短内容'))
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '640px')
  globalThis.__mptkScrollHeight = undefined
})

test('问题 3：onRefresh reject / 同步抛错被 KitPage 收口且状态复位', async () => {
  for (const onRefresh of [
    () => Promise.reject(new Error('异步失败')),
    () => { throw new Error('同步失败') },
  ]) {
    const warnings = await captureWarn(async () => {
      const entry = mount(h(KitPage, { scroll: true, pullDownRefresh: { onRefresh } }, '内容'))
      await React.act(async () => {
        scrollViewProps().at(-1).onRefresherRefresh()
        await Promise.resolve()
      })
      return entry
    })
    assert.ok(warnings.some((w) => w.includes('下拉刷新回调抛错')), '异常必须告警')
    assert.equal(scrollViewProps().at(-1).refresherTriggered, false, '失败也必须复位')
  }
})

test('问题 4：restore / abort 与在飞刷新并发不互踩状态', async () => {
  let calls = 0
  let resolveFirst
  const changes = []
  const machine = createPullDownRefreshController(
    () => {
      calls += 1
      return new Promise((resolve) => { resolveFirst = resolve })
    },
    (state) => changes.push(state),
  )
  const first = machine.refresh()
  assert.equal(machine.getState().triggered, true)
  assert.equal(machine.isInFlight(), true, '在飞时 restore / abort 不得清闸门')
  const second = machine.refresh()
  assert.equal(calls, 1, '在飞期间不能启动第二轮')
  resolveFirst()
  await first
  await second
  assert.equal(calls, 1)
  assert.deepEqual(machine.getState(), { triggered: false })
  assert.equal(changes.filter((state) => state.triggered).length, 1, '只应有一次在飞切换')
})

test('问题 5/9：原生样式不逐帧更新，指示器子树隔离 dy 且缺 dy 不回退', () => {
  let childRenders = 0
  function Child() {
    childRenders += 1
    return h('div', { id: 'child' }, '页面内容')
  }
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { style: 'native-black', onRefresh: () => {} },
  }, h(Child)))
  const nativeProps = scrollViewProps().at(-1)
  assert.equal(nativeProps.onRefresherPulling, undefined, '原生样式不订阅 dy 逐帧回调')
  assert.equal(nativeProps.onRefresherStatusChange, undefined)
  assert.equal(childRenders, 1)

  entry.rerender(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      style: 'base',
      indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
      onRefresh: () => {},
    },
  }, h(Child)))
  const before = childRenders
  const baseProps = scrollViewProps().at(-1)
  assert.equal(typeof baseProps.onRefresherPulling, 'function')
  for (let dy = 10; dy <= 60; dy += 10) {
    React.act(() => { baseProps.onRefresherStatusChange({ detail: { dy } }) })
  }
  assert.equal(childRenders, before, '逐帧下拉不得重渲染页面 children')
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:60')
  React.act(() => { baseProps.onRefresherStatusChange({ detail: {} }) })
  React.act(() => { baseProps.onRefresherPulling({ detail: { dy: Number.NaN } }) })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:60', '缺 dy 不得把状态打回 idle')
})

test('问题 6：applyDisableScroll 覆盖子包与深层页面路径', () => {
  const asset = (json) => ({ type: 'asset', source: JSON.stringify(json) })
  const bundle = {
    'app.json': asset({
      renderer: 'skyline',
      pages: ['pages/index', 'pages/deep/nested/index', 'pages/keep'],
      subPackages: [{ root: 'pkgA', pages: ['pages/detail/index'] }],
      subpackages: [{ root: '/pkgB/', pages: ['/pages/home'] }],
    }),
    'pages/index.json': asset({}),
    'pages/deep/nested/index.json': asset({}),
    'pages/keep.json': asset({ disableScroll: false }),
    'pkgA/pages/detail/index.json': asset({}),
    'pkgB/pages/home.json': asset({}),
    'app-origin.wxss': asset(''),
  }
  const appJson = JSON.parse(bundle['app.json'].source)
  assert.equal(applyDisableScroll(bundle, appJson), 4)
  for (const name of ['pages/index.json', 'pages/deep/nested/index.json', 'pkgA/pages/detail/index.json', 'pkgB/pages/home.json']) {
    assert.equal(JSON.parse(bundle[name].source).disableScroll, true, `${name} 未补 disableScroll`)
  }
  assert.equal(JSON.parse(bundle['pages/keep.json'].source).disableScroll, false, '显式 false 保留')
  assert.equal(JSON.parse(bundle['app-origin.wxss'].source), '', '非页面资产不得改动')
})

test('问题 7：scroll={false} 页面传 pullDownRefresh / onReachBottom 时开发期告警', async () => {
  const warnings = await captureWarn(() => {
    mount(h(
      KitPage,
      { scroll: false, onReachBottom: () => {}, pullDownRefresh: { onRefresh: () => {} } },
      h(ScrollView, null, '内容'),
    ))
  })
  assert.ok(warnings.some((w) => w.includes('scroll={false}') && w.includes('pullDownRefresh') && w.includes('onReachBottom')))
})

test('问题 8：maxDistance < threshold 时仍能进入 ready 并告警纠正上限', () => {
  assert.equal(resolvePullStatus(60, 45), 'ready')
  const warnings = []
  const original = console.warn
  console.warn = (...args) => warnings.push(args.map(String).join(' '))
  let entry
  try {
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: {
        threshold: 60,
        maxDistance: 40,
        indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
        onRefresh: () => {},
      },
    }, '内容'))
  } finally {
    console.warn = original
  }
  assert.ok(warnings.some((w) => w.includes('maxDistance') && w.includes('threshold')), '非法上限必须告警')
  React.act(() => { scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 80 } }) })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:60', '上限纠正为 threshold')
})

test('第三轮问题 1/4：安全区计入内容盒，窗口 resize 重算并清理监听', () => {
  globalThis.__mptkScrollHeight = 640
  const entry = mount(h(KitPage, { scroll: true }, '短内容'))
  const content = entry.container.querySelector('.mptk-kit-page__content')
  assert.equal(content?.style.minHeight, '640px')
  assert.ok(content?.classList.contains('mptk-kit-page__content--safe-bottom'), '默认启用安全区 padding')
  assert.equal(entry.container.querySelector('.mptk-kit-page__safe-bottom'), null, '不渲染独立 spacer')
  assert.equal(globalThis.__mptkResizeListeners.length, 1, '挂载注册 onWindowResize')

  globalThis.__mptkScrollHeight = 520
  React.act(() => { for (const cb of globalThis.__mptkResizeListeners) cb() })
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '520px')
  entry.unmount()
  assert.equal(globalThis.__mptkResizeListeners.length, 0, '卸载清理 onWindowResize')
  globalThis.__mptkScrollHeight = undefined
})

test('第三轮问题 3：刷新 settle 同批复位指示器，在飞 restore / abort 不跳变 dy', async () => {
  let settle
  let fail
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 45,
      maxDistance: 90,
      indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
      onRefresh: () => new Promise((resolve, reject) => { settle = resolve; fail = reject }),
    },
  }, '内容'))
  const props = scrollViewProps().at(-1)
  React.act(() => { props.onRefresherPulling({ detail: { dy: 80 } }) })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:80')
  React.act(() => { props.onRefresherRefresh() })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'refreshing:80')
  assert.equal(scrollViewProps().at(-1).refresherTriggered, true)
  React.act(() => { props.onRefresherRestore() })
  React.act(() => { props.onRefresherAbort() })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'refreshing:80', '在飞期间保持 dy 不跳变')

  await React.act(async () => { settle(); await Promise.resolve() })
  assert.equal(scrollViewProps().at(-1).refresherTriggered, false)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0', 'resolve 后同批复位，无旧 ready 帧')

  React.act(() => { scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 70 } }) })
  React.act(() => { scrollViewProps().at(-1).onRefresherRefresh() })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'refreshing:70')
  await captureWarn(async () => {
    await React.act(async () => { fail(new Error('刷新失败')); await Promise.resolve() })
  })
  assert.equal(scrollViewProps().at(-1).refresherTriggered, false)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0', 'reject 后同批复位')
})

test('第四轮问题 1：低于阈值松手 abort / restore 复位指示器，不卡在 pulling', () => {
  for (const eventName of ['onRefresherAbort', 'onRefresherRestore']) {
    const entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: {
        threshold: 45,
        indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
        onRefresh: () => {},
      },
    }, '内容'))
    const props = scrollViewProps().at(-1)
    React.act(() => { props.onRefresherPulling({ detail: { dy: 30 } }) })
    assert.equal(entry.container.querySelector('#ind')?.textContent, 'pulling:30')
    React.act(() => { props[eventName]() })
    assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0', `${eventName} 后指示器归零`)
    entry.unmount()
  }
})

test('第四轮问题 2：在飞重复 onRefresherRefresh 忽略，不把 dy 打回 threshold', async () => {
  let calls = 0
  let settle
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 45,
      maxDistance: 90,
      indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
      onRefresh: () => {
        calls += 1
        return new Promise((resolve) => { settle = resolve })
      },
    },
  }, '内容'))
  const props = scrollViewProps().at(-1)
  React.act(() => { props.onRefresherPulling({ detail: { dy: 80 } }) })
  React.act(() => { props.onRefresherRefresh() })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'refreshing:80')
  React.act(() => { props.onRefresherRefresh() })
  assert.equal(calls, 1, '重复触发不得重调 onRefresh')
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'refreshing:80', '重复触发不跳到 threshold')
  await React.act(async () => { settle(); await Promise.resolve() })
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0')
})

test('第四轮问题 3：页面级 NaN / 0 / 负数告警并回落合法默认值', () => {
  for (const bad of [Number.NaN, 0, -1]) {
    const warnings = []
    const original = console.warn
    console.warn = (...args) => warnings.push(args.map(String).join(' '))
    let entry
    try {
      entry = mount(h(KitPage, {
        scroll: { lowerThreshold: bad },
        pullDownRefresh: {
          threshold: bad,
          maxDistance: bad,
          indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
          onRefresh: () => {},
        },
      }, '内容'))
    } finally {
      console.warn = original
    }
    for (const label of ['scroll.lowerThreshold', 'pullDownRefresh.threshold', 'pullDownRefresh.maxDistance']) {
      assert.ok(warnings.some((w) => w.includes(label) && w.includes('有限正数')), `${label} 非法值必须告警`)
    }
    const props = scrollViewProps().at(-1)
    assert.equal(props.lowerThreshold, 50)
    assert.equal(props.refresherThreshold, 45)
    React.act(() => { props.onRefresherPulling({ detail: { dy: 80 } }) })
    assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:80')
    assert.doesNotMatch(entry.container.innerHTML, /NaN/, 'DOM 不得出现 NaN')
    entry.unmount()
  }
})

test('第四轮问题 4：内联 header 重渲染不重绑 resize 监听、不重复测量', () => {
  globalThis.__mptkScrollHeight = 640
  globalThis.__mptkHeaderHeight = 40
  const entry = mount(h(KitPage, { scroll: true, header: h('div', { id: 'h1' }, 'A') }, '内容'))
  assert.equal(globalThis.__mptkResizeListeners.length, 1)
  const queriesBefore = globalThis.__mptkMeasureQueries.length
  entry.rerender(h(KitPage, { scroll: true, header: h('div', { id: 'h2' }, 'B') }, '内容'))
  assert.equal(globalThis.__mptkResizeListeners.length, 1, '内联 header 不反复 off/on resize')
  assert.equal(globalThis.__mptkMeasureQueries.length, queriesBefore, '内联 header 身份变化不触发多余测量')

  globalThis.__mptkHeaderHeight = 80
  globalThis.__mptkScrollHeight = 600
  React.act(() => { for (const cb of globalThis.__mptkResizeListeners) cb() })
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '600px')
  entry.unmount()
  globalThis.__mptkHeaderHeight = undefined
  globalThis.__mptkScrollHeight = undefined
})

test('secondFloor 纯函数：枚举/字符串归一、状态机、进度、位移上限与高度解析', () => {
  assert.equal(normalizeRefresherStatus(0), 'idle')
  assert.equal(normalizeRefresherStatus(1), 'canRefresh')
  assert.equal(normalizeRefresherStatus(5), 'canTwoLevel')
  assert.equal(normalizeRefresherStatus(7), 'twoLeveling')
  assert.equal(normalizeRefresherStatus(8), 'twoLevelClosing')
  assert.equal(normalizeRefresherStatus('TwoLeveling'), 'twoLeveling')
  assert.equal(normalizeRefresherStatus('unknown'), null)
  assert.equal(normalizeRefresherStatus(99), null)

  assert.equal(resolveSecondFloorStatus({ dy: 0, threshold: 150, nativeStatus: null, triggered: false }), 'idle')
  assert.equal(resolveSecondFloorStatus({ dy: 60, threshold: 150, nativeStatus: null, triggered: false }), 'pulling')
  assert.equal(resolveSecondFloorStatus({ dy: 150, threshold: 150, nativeStatus: null, triggered: false }), 'ready')
  assert.equal(resolveSecondFloorStatus({ dy: 100, threshold: 150, nativeStatus: 'canTwoLevel', triggered: false }), 'ready')
  assert.equal(resolveSecondFloorStatus({ dy: 100, threshold: 150, nativeStatus: 'twoLevelOpening', triggered: false }), 'opening')
  assert.equal(resolveSecondFloorStatus({ dy: 0, threshold: 150, nativeStatus: 'twoLeveling', triggered: false }), 'open')
  assert.equal(resolveSecondFloorStatus({ dy: 0, threshold: 150, nativeStatus: null, triggered: true }), 'open')
  assert.equal(resolveSecondFloorStatus({ dy: 0, threshold: 150, nativeStatus: 'twoLevelClosing', triggered: true }), 'closing')

  assert.equal(resolvePullProgress(0, 150), 0)
  assert.equal(resolvePullProgress(75, 150), 0.5)
  assert.equal(resolvePullProgress(300, 150), 1)
  assert.equal(resolveEffectiveMaxDistance(90, false, 150), 90)
  assert.equal(resolveEffectiveMaxDistance(90, true, 150), 190)
  assert.equal(resolveSecondFloorHeight('full', 500, 680), '680px')
  assert.equal(resolveSecondFloorHeight('panel', 480, 680), '480rpx')
  assert.equal(resolveSecondFloorHeight('panel', '55vh', 680), '55vh')
  assert.equal(resolveSecondFloorHeight('panel', undefined, 680), '520rpx')
})

test('KitPage 四态矩阵：默认禁露底 / 显式 bounces / 仅二楼吞刷新 / 刷新+二楼双端适配与关闭把手', async () => {
  const outerScrollProps = () => (globalThis.__mptkScrollProps ?? [])
    .filter((e) => e.tag === 'mptk-scroll-view' && e.props.className === 'mptk-kit-page__scroll')
    .at(-1)?.props

  // 0) WebView 下传 secondFloor：关闭 Skyline 原生属性，走基础 refresher + 连动推拉轨道
  let wvOpened = 0
  let wvClosed = 0
  let wvRefreshed = 0
  globalThis.__mptkTestRenderer = 'webview'
  globalThis.__mptkScrollHeight = 640
  const wvEntry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 84,
      onRefresh: () => { wvRefreshed += 1 },
    },
    secondFloor: {
      threshold: 168,
      content: h('span', { id: 'wv-sf' }, '统一二楼'),
      onOpen: () => { wvOpened += 1 },
      onClose: () => { wvClosed += 1 },
    },
  }, '内容'))
  const wvProps = outerScrollProps()
  assert.equal(wvProps.refresherTwoLevelEnabled, false, 'WebView 关闭 Skyline 专属原生二楼属性')
  assert.equal(wvProps.refresherEnabled, true, 'WebView 复用基础原生 refresher 采集下拉手势')
  // 拉过刷新阈值但未达二楼阈值（95 < 168）松手：走刷新，不开二楼
  React.act(() => { wvProps.onRefresherPulling({ detail: { dy: 95 } }) })
  await React.act(async () => {
    outerScrollProps().onRefresherRefresh()
    await flush()
  })
  assert.equal(wvRefreshed, 1, '未达二楼阈值应正常刷新')
  assert.equal(wvOpened, 0, '未达二楼阈值不得误开二楼')
  // 拉过二楼阈值（180 >= 168）：展示紧凑版 jiantou-xia 箭头（36rpx），松手切入连动轨道二楼、不触发刷新
  React.act(() => { outerScrollProps().onRefresherPulling({ detail: { dy: 180 } }) })
  const arrowNode = wvEntry.container.querySelector('.koc-i-common-base-jiantou-xia.mptk-wave__arrow')
  assert.ok(arrowNode, '下拉过段展示 jiantou-xia 箭头图标')
  const arrowProps = (globalThis.__mptkScrollProps ?? [])
    .filter((e) => e.tag === 'mptk-text' && String(e.props.className ?? '').includes('mptk-wave__arrow'))
    .at(-1)?.props
  assert.equal(arrowProps?.style?.fontSize, '36rpx', '向下箭头缩小为 36rpx，Loading 圆环保持 28px 不变')
  // 验证松手回弹帧保护：手指在屏达标后松手，即使原生回弹推了 dy: 84 仍准确进入二楼
  const trackProps = () => (globalThis.__mptkScrollProps ?? [])
    .filter((e) => String(e.props.className ?? '').includes('mptk-kit-page__floor-track'))
    .at(-1)?.props
  React.act(() => {
    trackProps().onTouchStart()
    outerScrollProps().onRefresherPulling({ detail: { dy: 175 } })
    trackProps().onTouchEnd()
    outerScrollProps().onRefresherPulling({ detail: { dy: 84 } })
    outerScrollProps().onRefresherRefresh()
  })
  assert.equal(wvRefreshed, 1, '进入二楼不得误触发刷新')
  assert.equal(wvOpened, 1, '拉过阈值松手应触发 onOpen')
  assert.equal(outerScrollProps()?.refresherTriggered, true, '触发短脉冲通知原生 refresher 收起顶部留空')
  await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
  assert.equal(outerScrollProps()?.refresherTriggered, false, '短脉冲结束后自动复位为 false')
  assert.ok(wvEntry.container.querySelector('.mptk-kit-page__stage .mptk-kit-page__floor-track--enter'), '轨道切换为连动推下过渡态')
  assert.equal(wvEntry.container.querySelector('.mptk-kit-page__floor-track')?.style.transform, 'translateY(640px)', '一楼与二楼沿同一轨道同步下推 640px')
  assert.equal(wvEntry.container.querySelector('.mptk-kit-second-floor--stage #wv-sf')?.textContent, '统一二楼')
  // 内层 ScrollView 禁弹性 + type="custom"，并校验「先滚内容、到底再上滑关闭」手势
  const innerScrollProps = (globalThis.__mptkScrollProps ?? []).filter((e) => e.tag === 'mptk-scroll-view' && String(e.props.className ?? '').includes('mptk-kit-second-floor__scroll')).at(-1)?.props
  assert.equal(innerScrollProps?.bounces, false, '二楼内层禁弹性防止下拉露背景')
  assert.equal(innerScrollProps?.type, 'custom', '二楼内层 ScrollView 兼容 Skyline custom 模式')
  const sfPanelProps = (globalThis.__mptkScrollProps ?? []).filter((e) => String(e.props.className ?? '').includes('mptk-kit-second-floor--stage')).at(-1)?.props
  // 1) 上滑距离未达 closeThreshold（40 < 80）不关二楼
  React.act(() => {
    sfPanelProps.onTouchStart({ touches: [{ clientY: 300 }] })
    sfPanelProps.onTouchEnd({ changedTouches: [{ clientY: 260 }] })
  })
  assert.equal(wvClosed, 0, '上滑不足阈值不关闭二楼')
  // 2) 内容发生了滚动（长内容尚未到底）时不关二楼
  React.act(() => {
    sfPanelProps.onTouchStart({ touches: [{ clientY: 300 }] })
    innerScrollProps.onScroll({ detail: { scrollTop: 60 } })
    sfPanelProps.onTouchEnd({ changedTouches: [{ clientY: 180 }] })
  })
  assert.equal(wvClosed, 0, '二楼内层仍在滚动时优先滚动内容、不关闭二楼')
  // 3) 短内容或已到底（本次手势未发生滚动）且上滑 >= 80px 时一楼紧接二楼一体收回
  React.act(() => {
    sfPanelProps.onTouchStart({ touches: [{ clientY: 300 }] })
    sfPanelProps.onTouchEnd({ changedTouches: [{ clientY: 200 }] })
  })
  assert.equal(wvClosed, 1, '到底或短内容上滑超过阈值应关闭二楼并触发 onClose')
  assert.ok(wvEntry.container.querySelector('.mptk-kit-page__floor-track--exit'), '关闭时轨道播放一体上滑收回过渡')
  assert.equal(wvEntry.container.querySelector('.mptk-kit-page__floor-track')?.style.transform, 'translateY(0px)', '关闭时一楼与二楼连动回到 0px')
  assert.ok(wvEntry.container.querySelector('.mptk-kit-second-floor__handle--closing'), '关闭动画期间透明隐藏底部把手且保持布局高度不跳动')
  assert.equal(wvEntry.container.querySelector('.mptk-wave__svg'), null, '关闭动画期间不显示波浪')
  assert.equal(wvEntry.container.querySelector('.mptk-wave')?.style.opacity, '0', '关闭动画期间隐藏波浪容器')
  await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 460)) })
  assert.equal(wvEntry.container.querySelector('.mptk-kit-second-floor'), null, '收回动画结束后卸载二楼面板')
  assert.equal(wvEntry.container.querySelector('.mptk-kit-page__floor-track')?.style.transform, '', '空闲态清除轨道内联 transform')
  wvEntry.unmount()
  globalThis.__mptkScrollHeight = undefined

  // 以下四态运行在 Skyline 渲染器（官方 refresherTwoLevelEnabled 原生刚体推拉 + 共享 UI/指示器）
  globalThis.__mptkTestRenderer = 'skyline'

  // 1) 默认禁露底
  let entry = mount(h(KitPage, { scroll: true }, '内容'))
  let props = outerScrollProps()
  assert.equal(props.bounces, false)
  assert.equal(props.refresherEnabled, false)
  assert.equal(props.refresherTwoLevelEnabled, false)
  entry.unmount()

  // 2) 显式允许露底
  entry = mount(h(KitPage, { scroll: { bounces: true } }, '内容'))
  props = outerScrollProps()
  assert.equal(props.bounces, true)
  assert.equal(props.refresherEnabled, false)
  entry.unmount()

  // 3) 仅二楼（局部 panel 模式）：Skyline 保留原生双阈值识别，但展开走连动轨道局部推拉（一楼保留在下方）
  let opened = 0
  let closed = 0
  entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'panel',
      height: 460,
      threshold: 140,
      content: (s) => h('span', { id: 'sf-state' }, `${s.status}`),
      onOpen: () => { opened += 1 },
      onClose: () => { closed += 1 },
    },
  }, '内容'))
  props = outerScrollProps()
  assert.equal(props.refresherEnabled, true)
  assert.equal(props.refresherTwoLevelEnabled, true, 'Skyline panel 仍开启原生二楼属性以获取未钳位 dy 与 canTwoLevel')
  assert.equal(props.refresherTwoLevelThreshold, 140)
  assert.equal(props.refresherDefaultStyle, 'none')
  React.act(() => { props.onRefresherRefresh() })
  assert.equal(entry.container.querySelector('.mptk-wave__ring--spin'), null, '仅二楼不得点亮刷新圆环')
  await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
  assert.equal(outerScrollProps().refresherTriggered, false, '仅二楼脉冲收口后自动复位为 false')
  React.act(() => { outerScrollProps().onRefresherStatusChange({ detail: { status: 7, dy: 160 } }) })
  assert.equal(opened, 1)
  assert.equal(outerScrollProps().refresherTwoLevelTriggered, false, 'panel 模式不走原生全屏二楼展开，避免把一楼顶出屏外')
  await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)) })
  assert.ok(entry.container.querySelector('.mptk-kit-second-floor--stage.mptk-kit-second-floor--panel'), 'Skyline 局部二楼走连动轨道 panel 形态')
  const panelTrackProps = (globalThis.__mptkScrollProps ?? [])
    .filter((e) => String(e.props.className ?? '').includes('mptk-kit-page__floor-track'))
    .at(-1)?.props
  assert.equal(panelTrackProps?.style?.transform, 'translateY(460rpx)', '局部二楼只下推 460rpx，一楼保留在下方')
  assert.equal(entry.container.querySelector('#sf-state')?.textContent, 'open')
  const handle = entry.container.querySelector('.mptk-kit-second-floor__handle')
  assert.ok(handle, '二楼展开后应显示底部关闭把手')
  const handleProps = (globalThis.__mptkScrollProps ?? []).filter((e) => String(e.props.className ?? '').includes('mptk-kit-second-floor__handle')).at(-1)?.props
  assert.equal(typeof handleProps?.onClick, 'function', '关闭把手应绑定 onClick')
  React.act(() => { handleProps.onClick() })
  assert.equal(closed, 1)
  assert.equal(outerScrollProps().refresherTriggered, false, 'Skyline 局部二楼关闭时不得触发 refresherTriggered=true 闪出 loading')
  entry.unmount()

  // 4) 刷新 + 二楼组合（Skyline）：canRefresh 满圆 + canTwoLevel 直切箭头 + 原生展开/关闭不露波浪把手 + 二次下拉正常
  const { resolveTwoLevelStage } = await import('../dist/kit-page/second-floor.js')
  const before = resolveTwoLevelStage({ dy: 167, refreshThreshold: 84, twoLevelThreshold: 168 })
  assert.equal(before.ringOpacity, 1, '未过临界点保持 100% 刷新圆环')
  assert.equal(before.triangleOpacity, 0, '未过临界点不出现二楼图标')
  assert.equal(before.twoLevelReady, false)
  const atThreshold = resolveTwoLevelStage({ dy: 168, refreshThreshold: 84, twoLevelThreshold: 168 })
  assert.equal(atThreshold.ringOpacity, 0, '到达临界点立即切走刷新圆环')
  assert.equal(atThreshold.triangleOpacity, 1, '到达临界点立即显示 100% 二楼图标')
  assert.equal(atThreshold.twoLevelReady, true)
  const byNativeStatus = resolveTwoLevelStage({ dy: 82, refreshThreshold: 84, twoLevelThreshold: 168, nativeStatus: 'canTwoLevel' })
  assert.equal(byNativeStatus.triangleOpacity, 1, 'Skyline dy 钳位时凭原生 canTwoLevel 状态立即切箭头')
  assert.equal(byNativeStatus.twoLevelReady, true)

  let refreshCalls = 0
  let closeHandle
  globalThis.__mptkScrollHeight = 640
  entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 84,
      onRefresh: () => { refreshCalls += 1 },
    },
    secondFloor: {
      threshold: 168,
      content: h('span', { id: 'sf-body' }, '二楼'),
      onOpen: (ctx) => { closeHandle = ctx.close },
    },
  }, '内容'))
  props = outerScrollProps()
  // Skyline dy 渐近停在 78 但原生报 status=1(canRefresh)：圆环必须画满 360°（rightDeg=0）
  React.act(() => { props.onRefresherStatusChange({ detail: { dy: 78, status: 1 } }) })
  const rightClipProps = (globalThis.__mptkScrollProps ?? [])
    .filter((e) => String(e.props.className ?? '').includes('mptk-wave__ring-clip--right'))
    .at(-1)?.props
  assert.equal(rightClipProps?.style?.transform, 'rotate(0deg)', 'canRefresh 时圆环必须画满 360° 不缺口')
  // 确认外层 scale 容器与内层 spin 旋转容器已解耦（不混写 transform）
  const ringScale = entry.container.querySelector('.mptk-wave__ring-scale')
  assert.ok(ringScale, '外层独立承担 scale 变换')
  // Skyline dy 停在 82 但原生报 status=5(canTwoLevel)：立即切出 36rpx 向下箭头
  React.act(() => { outerScrollProps().onRefresherStatusChange({ detail: { dy: 82, status: 5 } }) })
  assert.ok(entry.container.querySelector('.koc-i-common-base-jiantou-xia.mptk-wave__arrow'), 'Skyline canTwoLevel 立即切换 jiantou-xia 箭头')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor'), null, '下拉阶段不挂载二楼面板')
  React.act(() => { outerScrollProps().onRefresherStatusChange({ detail: { status: 7 } }) })
  assert.equal(refreshCalls, 0, '直接进入二楼不应误触发刷新')
  assert.equal(typeof closeHandle, 'function')
  assert.equal(entry.container.querySelector('.mptk-kit-pull-refresh')?.style.height, '640px', 'full 模式用实测像素高度')
  assert.equal(outerScrollProps().bounces, false, '二楼展开时锁定外层弹性')
  assert.ok(entry.container.querySelector('.mptk-kit-second-floor--native'), '展开后渲染完整二楼内容')
  assert.ok(entry.container.querySelector('.mptk-kit-second-floor__close-btn .mptk-close-glyph'), '二楼底部渲染 CloseGlyph 关闭小叉')
  assert.equal(entry.container.querySelector('.mptk-wave')?.style.opacity, '0', '二楼展开期间隐藏波浪与箭头')
  React.act(() => { closeHandle() })
  assert.equal(outerScrollProps().refresherTwoLevelTriggered, false)
  assert.ok(entry.container.querySelector('.mptk-kit-second-floor--native'), 'Skyline 关闭动画期间保持二楼卡片挂载不露白块')
  assert.ok(entry.container.querySelector('.mptk-kit-second-floor__handle--closing'), 'Skyline 关闭动画期间透明隐藏底部关闭把手')
  assert.equal(entry.container.querySelector('.mptk-wave__svg'), null, 'Skyline 关闭动画期间不显示波浪')
  assert.equal(entry.container.querySelector('.mptk-wave')?.style.opacity, '0', 'Skyline 关闭动画期间隐藏波浪容器')
  await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 360)) })
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor--native'), null, 'Skyline 收起动画结束后卸载二楼卡片')
  assert.equal(entry.container.querySelector('.mptk-wave')?.style.opacity, '1', '关闭二楼结束后显式复位 opacity: 1')
  assert.equal(entry.container.querySelector('.mptk-wave')?.style.transform, 'translateY(0px)', '关闭二楼结束后显式复位 transform')
  React.act(() => { outerScrollProps().onRefresherPulling({ detail: { dy: 60 } }) })
  assert.ok(entry.container.querySelector('.mptk-wave__bleed'), '二次下拉时波浪背景层正常激活')
  assert.ok(entry.container.querySelector('.mptk-wave__svg'), '二次下拉时波浪曲线正常显示')
  assert.equal(entry.container.querySelector('.mptk-wave')?.style.opacity, '1', '二次下拉时波浪保持可见')
  entry.unmount()
  globalThis.__mptkScrollHeight = undefined
})

test('内置弹性波浪 + 全局策略 + 单项覆盖 + 生命周期 onRefresh', async () => {
  const { setPullDownRefreshPolicy, resolvePullDownRingColor } = await import('../dist/kit-page/pull-down-policy.js')
  const { usePageLifecycle } = await import('../dist/kit-page/index.js')

  assert.equal(resolvePullDownRingColor(), 'var(--mptk-business)')
  assert.equal(resolvePullDownRingColor('brand'), 'var(--mptk-business)')
  assert.equal(resolvePullDownRingColor('green'), 'var(--mptk-control-green)')
  assert.equal(resolvePullDownRingColor('#ff4d4f'), '#ff4d4f')

  setPullDownRefreshPolicy({
    threshold: 64,
    offsetY: 6,
    ring: { size: 30, thickness: 3, color: 'orange' },
  })

  let lifecycleRefreshCalls = 0
  function DemoPage() {
    usePageLifecycle({
      onRefresh: async () => {
        lifecycleRefreshCalls += 1
      },
    })
    return h(KitPage, { scroll: true, pullDownRefresh: true }, '内容')
  }

  const entry = mount(h(DemoPage))
  const props = scrollViewProps().at(-1)
  assert.equal(props.refresherEnabled, true)
  assert.equal(props.refresherThreshold, 64)
  assert.equal(props.refresherDefaultStyle, 'none')

  // 安全底边距内（restHeight=64, size=30 => bottomClearance=17）不挂圆环
  React.act(() => { props.onRefresherPulling({ detail: { dy: 12 } }) })
  assert.ok(entry.container.querySelector('.mptk-wave__bleed'))
  assert.ok(entry.container.querySelector('.mptk-wave__svg'))
  assert.equal(entry.container.querySelector('.mptk-wave__ring'), null)

  // 到阈值挂纯 CSS 双半圆圆环（无 Canvas）
  React.act(() => { scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 64 } }) })
  assert.ok(entry.container.querySelector('.mptk-wave__ring'))
  assert.equal(entry.container.querySelector('.mptk-wave__canvas'), null)

  // 刷新走生命周期 onRefresh，无需在 KitPage 上显式传 onRefresh
  await React.act(async () => {
    scrollViewProps().at(-1).onRefresherRefresh()
    await flush()
  })
  assert.equal(lifecycleRefreshCalls, 1)
  entry.unmount()

  // 单页只覆盖 background 横向渐变，其余继续吃全局 pulling / loading / offsetY
  setPullDownRefreshPolicy({
    threshold: 64,
    offsetY: 6,
    pulling: h('span', { id: 'global-pulling' }, 'pull'),
  })
  const entry2 = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      background: {
        type: 'linear',
        direction: 'horizontal',
        stops: [{ offset: 0, color: '#2b5876' }, { offset: 1, color: '#4e4376' }],
      },
    },
  }, '内容'))
  React.act(() => { scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 64 } }) })
  const bleed = entry2.container.querySelector('.mptk-wave__bleed')
  assert.match(bleed?.style.backgroundImage ?? '', /linear-gradient\(90deg/)
  assert.ok(entry2.container.querySelector('#global-pulling'), '单页覆写 background 后仍继承全局 pulling 槽位')
  assert.equal(entry2.container.querySelector('.mptk-wave__slot')?.style.bottom, '-6px')
  entry2.unmount()

  // content 槽位可完全接管下拉/刷新节点
  const entry3 = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      content: (s) => h('span', { id: 'custom-slot' }, `${s.status}:${Math.round(s.progress * 100)}`),
    },
  }, '内容'))
  React.act(() => { scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 64 } }) })
  assert.equal(entry3.container.querySelector('#custom-slot')?.textContent, 'ready:100')
  entry3.unmount()

  // 刷新结束后回缩窗口（380ms）保持平底 + 保留转圈一体上滑，不被第 0ms 的 onRefresherRestore / idle 打回波浪；
  // 同时验证刷新在飞期间屏蔽 Skyline 假循环（status=3 -> 0 -> pulling 152.6 -> status=2 dy=166）。
  let finishRefresh
  const entry4 = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 84,
      onRefresh: () => new Promise((resolve) => { finishRefresh = resolve }),
    },
  }, '内容'))
  React.act(() => { scrollViewProps().at(-1).onRefresherStatusChange({ detail: { dy: 82, status: 1 } }) })
  React.act(() => { scrollViewProps().at(-1).onRefresherStatusChange({ detail: { dy: 166, status: 2 } }) })
  React.act(() => { scrollViewProps().at(-1).onRefresherRefresh() })
  assert.ok(entry4.container.querySelector('.mptk-wave__svg--spring'), '刷新中播放压平关键帧')
  assert.ok(entry4.container.querySelector('.mptk-wave__bleed--spring'), '刷新中背景同步压平')
  // 模拟 Skyline 在飞假序列：不得打断 refreshing 或污染 lastPullDyRef
  React.act(() => {
    scrollViewProps().at(-1).onRefresherStatusChange({ detail: { dy: 76, status: 3 } })
    scrollViewProps().at(-1).onRefresherRestore()
    scrollViewProps().at(-1).onRefresherStatusChange({ detail: { dy: 76, status: 0 } })
    scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 152.6 } })
  })
  assert.ok(entry4.container.querySelector('.mptk-wave__svg--spring'), '在飞假序列不得打断压平态')
  await React.act(async () => { finishRefresh(); await Promise.resolve() })
  assert.ok(entry4.container.querySelector('.mptk-wave__svg--flat'), '刷新结束回缩期间保持平底')
  assert.ok(entry4.container.querySelector('.mptk-wave__bleed--flat'), '刷新结束回缩期间背景保持平底')
  assert.equal(entry4.container.querySelector('.mptk-kit-pull-refresh--active'), null, '平底回缩期恢复 overflow: hidden 防白条溢出')
  assert.ok(entry4.container.querySelector('.mptk-wave__ring--spin'), '回缩期间保留圆环随白底与页面一起上滑收回')
  // 模拟 Skyline 真机真实时序：先在第 0ms 推 restore + status:0(idle)，随后继续推递减 dy
  React.act(() => {
    scrollViewProps().at(-1).onRefresherRestore()
    scrollViewProps().at(-1).onRefresherStatusChange({ detail: { status: 0 } })
    scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 64 } })
    scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 32 } })
  })
  assert.ok(entry4.container.querySelector('.mptk-wave__svg--flat'), 'Skyline 早到 restore/idle 后的递减 dy 仍须锁死平底，不得弹回波浪')
  assert.ok(entry4.container.querySelector('.mptk-wave__ring--spin'), '回缩全程圆环跟随平底一起收回')
  await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 420)) })
  assert.equal(entry4.container.querySelector('.mptk-wave__svg--flat'), null, '回缩窗口结束后解除平底锁定')
  React.act(() => { scrollViewProps().at(-1).onRefresherPulling({ detail: { dy: 60 } }) })
  assert.ok(entry4.container.querySelector('.mptk-wave__svg'), '下次下拉正常渲染波浪')
  assert.equal(entry4.container.querySelector('.mptk-wave__svg--flat'), null, '下次下拉不再锁定平底')
  entry4.unmount()

  setPullDownRefreshPolicy()
})

test('resolveRendererInfo：统一运行时真源优先级（page > stack > taro skyline > skylineInfo > config > fallback）', async () => {
  const { resolveRendererInfo } = await import('../dist/kit-page/index.js')
  const { setAppConfigProvider } = await import('../dist/utils/app-config.js')
  const prevPage = globalThis.__mptkDomPage
  const prevStack = globalThis.__mptkDomStack
  const prevRenderer = globalThis.__mptkTestRenderer
  const prevWx = globalThis.wx
  try {
    setAppConfigProvider(() => ({ renderer: 'skyline' }))
    globalThis.__mptkDomPage = {}
    globalThis.__mptkDomStack = []
    globalThis.__mptkTestRenderer = 'webview'

    // 1) wx.getSkylineInfoSync 明确不支持（如 Switch Render 强切 webview）时不得误判为 skyline
    globalThis.wx = {
      getSkylineInfoSync: () => ({ isSupported: false, reason: 'SwitchRender option set to webview' }),
    }
    const infoFallback = resolveRendererInfo()
    assert.deepEqual(infoFallback, {
      renderer: 'webview',
      source: 'skyline-info',
      reason: 'SwitchRender option set to webview',
    })

    // 2) Taro.getRenderer() 显式返回 skyline 优先于 skylineInfo
    globalThis.__mptkTestRenderer = 'skyline'
    assert.deepEqual(resolveRendererInfo(), { renderer: 'skyline', source: 'taro' })

    // 3) 栈顶页面显式 renderer 优先于 Taro.getRenderer()
    globalThis.__mptkDomStack = [{ renderer: 'webview' }]
    assert.deepEqual(resolveRendererInfo(), {
      renderer: 'webview',
      source: 'stack',
      reason: 'SwitchRender option set to webview',
    })

    // 4) 当前页面实例显式 renderer 最高优先级
    globalThis.__mptkDomPage = { renderer: 'skyline' }
    assert.deepEqual(resolveRendererInfo(), { renderer: 'skyline', source: 'page' })

    // 5) 无任何运行时字段且无 getSkylineInfoSync 时回落 app 配置
    globalThis.__mptkDomPage = {}
    globalThis.__mptkDomStack = []
    globalThis.__mptkTestRenderer = 'webview'
    globalThis.wx = undefined
    assert.deepEqual(resolveRendererInfo(), { renderer: 'skyline', source: 'config' })

    // 6) 连 app 配置也缺失时安全回落 webview
    setAppConfigProvider(() => null)
    assert.deepEqual(resolveRendererInfo(), { renderer: 'webview', source: 'fallback' })
  } finally {
    setAppConfigProvider(() => null)
    globalThis.__mptkDomPage = prevPage
    globalThis.__mptkDomStack = prevStack
    globalThis.__mptkTestRenderer = prevRenderer
    globalThis.wx = prevWx
  }
})

test('KitPage 二楼支持右下角悬浮关闭按钮显隐、panel 紧凑底距、content.close() 与跨阈值轻震动', async () => {
  globalThis.__mptkScrollProps = []
  globalThis.__mptkVibrateCalls = []
  globalThis.__mptkTestRenderer = 'webview'
  let closeFromContent = null
  let closedCount = 0

  const root = await mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'panel',
      threshold: 140,
      showCloseButton: false,
      haptic: true,
      content: (state) => {
        closeFromContent = state.close
        return h('mptk-view', { className: 'custom-2f' }, '二楼')
      },
      onClose: () => { closedCount += 1 },
    },
  }, h('mptk-view', null, '一楼')))

  const stage = (globalThis.__mptkScrollProps ?? []).find((e) => e.tag === 'mptk-view' && e.props.className?.includes('mptk-kit-page__floor-track'))
  const scroll = scrollViewProps().at(-1)
  await React.act(async () => {
    stage?.props.onTouchStart?.({})
    scroll.onRefresherPulling?.({ detail: { dy: 120, status: 1 } })
    scroll.onRefresherPulling?.({ detail: { dy: 145, status: 5 } })
    scroll.onRefresherPulling?.({ detail: { dy: 160, status: 5 } })
    await flush()
  })
  // 跨过阈值只触发一次轻震动
  assert.deepEqual(globalThis.__mptkVibrateCalls, [{ type: 'light' }])

  // 触发打开后，showCloseButton: false 不渲染底座按钮，但 content(state).close() 可主动关闭
  await React.act(async () => {
    scroll.onRefresherRefresh?.()
    await flush()
  })
  assert.equal(document.querySelector('.mptk-kit-second-floor__handle'), null)
  assert.equal(typeof closeFromContent, 'function')
  await React.act(async () => {
    closeFromContent()
    await flush()
  })
  assert.equal(closedCount, 1)
  await React.act(async () => { root.unmount() })

  // 默认 showCloseButton: true 且 panel 模式带 --panel 紧凑底距类；默认 haptic 为 false 不震动
  globalThis.__mptkScrollProps = []
  globalThis.__mptkVibrateCalls = []
  const root2 = await mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'panel',
      threshold: 140,
      content: h('mptk-view', null, '二楼'),
    },
  }, h('mptk-view', null, '一楼')))
  const stage2 = (globalThis.__mptkScrollProps ?? []).find((e) => e.tag === 'mptk-view' && e.props.className?.includes('mptk-kit-page__floor-track'))
  const scroll2 = scrollViewProps().at(-1)
  await React.act(async () => {
    stage2?.props.onTouchStart?.({})
    scroll2.onRefresherPulling?.({ detail: { dy: 150, status: 5 } })
    scroll2.onRefresherRefresh?.()
    await flush()
  })
  assert.equal(globalThis.__mptkVibrateCalls.length, 0)
  assert.ok(document.querySelector('.mptk-kit-second-floor__handle--panel'))
  await React.act(async () => { root2.unmount() })
})

test('KitPage Skyline full 二楼也包内层禁弹性 ScrollView，支持内容超长自滚', async () => {
  globalThis.__mptkScrollProps = []
  globalThis.__mptkTestRenderer = 'skyline'
  globalThis.__mptkScrollHeight = 700
  const root = await mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'full',
      threshold: 140,
      content: h('mptk-view', { className: 'full-2f' }, '二楼长内容'),
    },
  }, h('mptk-view', null, '一楼')))
  const scroll = scrollViewProps().at(-1)
  await React.act(async () => {
    scroll.onRefresherStatusChange?.({ detail: { status: 6, dy: 150 } })
    await flush()
  })
  const innerScroll = scrollViewProps().find((p) => String(p.className ?? '').includes('mptk-kit-second-floor__scroll'))
  assert.ok(innerScroll)
  assert.equal(innerScroll.bounces, false)
  assert.ok(document.querySelector('.mptk-kit-second-floor__handle'))
  assert.equal(document.querySelector('.mptk-kit-second-floor__handle--panel'), null)
  await React.act(async () => { root.unmount() })
})

test('KitPage Skyline/WebView 手指未松手时正放反放对称还原（箭头回圆、圆弧逆向回缩、震动复位）', async () => {
  // 1) Skyline 钳位 dy 场景：canRefresh(dy=78) → canTwoLevel(dy=82) → 回拉 80(回圆) → 回拉 56(半圆弧) → 回拉 20(收隐)
  globalThis.__mptkScrollProps = []
  globalThis.__mptkVibrateCalls = []
  globalThis.__mptkTestRenderer = 'skyline'
  const root = await mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { threshold: 84, onRefresh: () => {} },
    secondFloor: { threshold: 140, haptic: true, content: h('mptk-view', null, '二楼') },
  }, h('mptk-view', null, '一楼')))
  const stage = (globalThis.__mptkScrollProps ?? []).find((e) => e.tag === 'mptk-view' && e.props.className?.includes('mptk-kit-page__floor-track'))
  const scroll = scrollViewProps().at(-1)
  const rightClipDeg = () => (globalThis.__mptkScrollProps ?? [])
    .filter((e) => String(e.props.className ?? '').includes('mptk-wave__ring-clip--right'))
    .at(-1)?.props?.style?.transform

  await React.act(async () => {
    stage?.props.onTouchStart?.({})
    scroll.onRefresherStatusChange?.({ detail: { dy: 78, status: 1 } })
    await flush()
  })
  assert.equal(rightClipDeg(), 'rotate(0deg)', 'Skyline canRefresh 满圆')

  await React.act(async () => {
    scroll.onRefresherStatusChange?.({ detail: { dy: 82, status: 5 } })
    await flush()
  })
  assert.ok(document.querySelector('.mptk-wave__arrow'), 'canTwoLevel 切出箭头')
  assert.equal(globalThis.__mptkVibrateCalls.length, 1, '首次过二楼阈值轻震 1 次')

  await React.act(async () => {
    scroll.onRefresherPulling?.({ detail: { dy: 80 } })
    await flush()
  })
  assert.equal(document.querySelector('.mptk-wave__arrow'), null, '回拉过锚点立即从箭头退回圆环')
  assert.ok(document.querySelector('.mptk-wave__ring'), '箭头退回后显示圆环')

  await React.act(async () => {
    scroll.onRefresherPulling?.({ detail: { dy: 56 } })
    await flush()
  })
  assert.equal(rightClipDeg(), 'rotate(180deg)', '回拉到 dy=56 时圆环按几何比例回缩到半圆（不再锁死满圆）')

  await React.act(async () => {
    scroll.onRefresherPulling?.({ detail: { dy: 20 } })
    await flush()
  })
  assert.equal(document.querySelector('.mptk-wave__ring'), null, '低于 bottomClearance 后平滑收隐')
  await React.act(async () => { root.unmount() })

  // 2) WebView 线性 dy 场景：140 出箭头震 1 次 → 139 立即退回满圆 → 再拉到 140 再震 1 次
  globalThis.__mptkScrollProps = []
  globalThis.__mptkVibrateCalls = []
  globalThis.__mptkTestRenderer = 'webview'
  const root2 = await mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { threshold: 84, onRefresh: () => {} },
    secondFloor: { threshold: 140, haptic: true, content: h('mptk-view', null, '二楼') },
  }, h('mptk-view', null, '一楼')))
  const stage2 = (globalThis.__mptkScrollProps ?? []).find((e) => e.tag === 'mptk-view' && e.props.className?.includes('mptk-kit-page__floor-track'))
  const scroll2 = scrollViewProps().at(-1)
  await React.act(async () => {
    stage2?.props.onTouchStart?.({})
    scroll2.onRefresherStatusChange?.({ detail: { dy: 140, status: 5 } })
    await flush()
  })
  assert.ok(document.querySelector('.mptk-wave__arrow'))
  assert.equal(globalThis.__mptkVibrateCalls.length, 1)
  await React.act(async () => {
    scroll2.onRefresherPulling?.({ detail: { dy: 139 } })
    await flush()
  })
  assert.equal(document.querySelector('.mptk-wave__arrow'), null, 'WebView 回拉 1px 到 139 立即退回圆环')
  await React.act(async () => {
    scroll2.onRefresherPulling?.({ detail: { dy: 140 } })
    await flush()
  })
  assert.ok(document.querySelector('.mptk-wave__arrow'))
  assert.equal(globalThis.__mptkVibrateCalls.length, 2, '退回后再次跨过阈值应再次轻震')
  await React.act(async () => { root2.unmount() })
})
