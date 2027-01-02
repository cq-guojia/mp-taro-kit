/**
 * KitPage 内置滚动壳（<MotionScroll> 单轨）、下拉刷新状态机、二楼状态机与配置契约自检。
 * 用 jsdom + React 真挂载 dist 产物；自定义元素 mptk-motion-scroll 的事件从 DOM 节点 __reactProps$ 上取。
 */
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { installDom, setRenderer, mount, cleanupDom, flush, assertAbsent } from './helpers/dom.mjs'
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
    if (value === undefined) continue
    if (typeof value === 'function') {
      if (key.startsWith('on')) attrs[key] = value
      continue
    }
    if (value !== null && typeof value === 'object') continue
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
const register = (kind) => (fn) => {
  const ref = React.useRef(fn)
  ref.current = fn
  React.useLayoutEffect(() => {
    const callback = (...args) => ref.current(...args)
    callback.__mptkHook = kind
    ;(globalThis.__mptkScrollHooks ??= []).push(callback)
    return () => {
      const list = globalThis.__mptkScrollHooks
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
const { configureSafeArea } = await import('../dist/utils/safe-area.js')
const { getKitConfig, setKitConfig } = await import('../dist/config/kit-config.js')
const { KitPage, useKitPageScroll } = await import('../dist/kit-page/index.js')
const { hasDirectScrollView } = await import('../dist/kit-page/scroll-inject.js')
const {
  createPullDownRefreshController,
  clampPullDistance,
  resolvePullStatus,
} = await import('../dist/kit-page/pull-down-refresh.js')
const { setPullDownRefreshPolicy } = await import('../dist/kit-page/pull-down-policy.js')
const {
  normalizeRefresherStatus,
  resolveDefaultSecondFloorThreshold,
  resolveEffectiveMaxDistance,
  resolvePullProgress,
  resolveSecondFloorHeight,
  resolveSecondFloorHeightPx,
  resolveSecondFloorPreview,
  resolveSecondFloorPreviewStart,
  resolveSecondFloorPreviewHintEnd,
  resolveSecondFloorStatus,
  resolveSecondFloorGuideDelayMs,
  resolveSecondFloorGuidePeekOffsetPx,
  resolveSecondFloorGuideStepDuration,
} = await import('../dist/kit-page/second-floor.js')
const { validateConfig, renderRuntimeGenerated, resolveConfig } = await import('../scripts/lib/kit-config.mjs')
const { toCanonicalIR } = await import('../scripts/lib/kit-config-shape.mjs')
const {
  applyDisableScroll,
  collectNavigationStyles,
  applyNavigationStyleMeta,
} = await import(pathToFileURL(`${root}/scripts/plugin/index.cjs`).href)
const authorConfig = (await import(pathToFileURL(`${root}/kit.config.mjs`).href)).default
const defaults = resolveConfig(authorConfig)

function scrollViewProps() {
  return (globalThis.__mptkScrollProps ?? []).filter((entry) => entry.tag === 'mptk-scroll-view').map((entry) => entry.props)
}

function hasToken(className, token) {
  return String(className ?? '').split(/\s+/).includes(token)
}

function lastProps(match) {
  return (globalThis.__mptkScrollProps ?? []).filter(match).at(-1)?.props ?? {}
}

function viewPropsByClass(token) {
  return lastProps((entry) => entry.tag === 'mptk-view' && hasToken(entry.props.className, token))
}

function innerScrollProps() {
  return lastProps((entry) => entry.tag === 'mptk-scroll-view' && hasToken(entry.props.className, 'mptk-kit-second-floor__scroll'))
}

function reactPropsOf(node) {
  if (!node) return {}
  const key = Object.keys(node).find((name) => name.startsWith('__reactProps$'))
  return key ? node[key] : {}
}

const SCROLL_SHELL_SELECTOR = 'mptk-motion-scroll, mptk-motion-scroll-custom, mptk-motion-scroll-custom-fallback'

function motionOf(container) {
  return reactPropsOf(container.querySelector(SCROLL_SHELL_SELECTOR))
}

function fireMotion(entry, name, detail) {
  React.act(() => {
    const handler = motionOf(entry.container)[name]
    assert.equal(typeof handler, 'function', `MotionScroll 缺事件 ${name}`)
    handler({ detail })
  })
}

function moveTo(entry, value) {
  fireMotion(entry, 'onMove', { value, progress: value > 0 ? 1 : 0, delta: 0 })
}

function settle(entry, cancelled = false) {
  fireMotion(entry, 'onSettle', { value: 0, progress: 0, cancelled })
}

function fireThreshold(entry, threshold, direction) {
  fireMotion(entry, 'onThreshold', { threshold, direction, value: threshold })
}

function viewport(entry, height) {
  fireMotion(entry, 'onViewport', { width: 375, height })
}

function wait(ms) {
  return React.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

function previewPanelStyle(entry) {
  const panel = entry.container.querySelector('.mptk-kit-second-floor')
  if (!panel) return null
  return { opacity: panel.style.opacity, transform: panel.style.transform }
}

beforeEach(() => {
  installDom()
  resetKitForTests()
  globalThis.__mptkScrollProps = []
  globalThis.__mptkScrollHooks = []
  globalThis.__mptkResizeListeners = []
  globalThis.__mptkMeasureQueries = []
  globalThis.__mptkVibrateCalls = []
  globalThis.__mptkTestRenderer = undefined
  globalThis.__mptkHeaderHeight = undefined
  globalThis.__mptkScrollHeight = undefined
})

afterEach(async () => {
  await cleanupDom()
})

test('runtime.kitPage 默认值、校验、形状白名单与生成表同源', () => {
  const cfg = getKitConfig().runtime.kitPage
  assert.equal(cfg.scroll, false, '6.x 库默认关闭内置滚动，保持旧页面兼容')
  assert.equal(cfg.lowerThreshold, 50)
  assert.equal(cfg.showScrollbar, false, '全库滚动容器默认隐藏滚动条')
  assert.equal(cfg.safeAreaBottom, true)
  assert.equal(cfg.bounces, false, '默认禁止未配置刷新/二楼时下拉露底')
  assert.deepEqual(cfg.pullDownRefresh, {
    style: 'base',
    threshold: 76,
    maxDistance: 152,
    maxOverscroll: null,
    backgroundHeight: null,
    safeTop: 'auto',
    damping: 1,
    offsetY: 0,
    haptic: true,
    backdropBackground: null,
    background: null,
    waveColor: null,
    wave: { visible: true, height: 118 },
    ring: { size: 28, thickness: 2.6, color: 'var(--mptk-business)', startOffset: null, spinDuration: 750 },
    transition: { settleMs: 240, retractMs: 380 },
  })
  assert.deepEqual(cfg.secondFloor, {
    threshold: null,
    closeThreshold: 80,
    scrollEnabled: true,
    pinned: true,
    hideNavBar: false,
    haptic: false,
    damping: 1,
    panelRadius: 'var(--mptk-radius-lg)',
    panelCornerBackground: null,
    background: null,
    backdropBackground: null,
    waveColor: null,
    indicatorOffsetY: 26,
    indicatorColor: null,
    indicatorActiveColor: null,
    indicatorStartOffset: null,
    indicatorFadeRange: 40,
    switchRange: 0,
    closeButton: { iconSize: 28, bottom: null, text: null },
    preview: {
      start: '4%', hintEnd: '22%', minOpacity: 0, hintOpacity: 0.09,
      maxOpacity: 1, minScale: 1, maxScale: 1, guideOpacity: 0.6,
    },
    transition: { durationMs: 320, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)', waveFlattenMs: 340 },
    guide: { delayMs: 300, offset: '33%', duration: 2000, stopOnOpen: true },
  })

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
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.secondFloor.threshold', null)))
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.secondFloor.threshold', 150)))
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.threshold', 0)), /runtime\.kitPage\.secondFloor\.threshold/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.closeThreshold', -10)), /runtime\.kitPage\.secondFloor\.closeThreshold/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.pinned', 'yes')), /runtime\.kitPage\.secondFloor\.pinned/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.damping', 0)), /pullDownRefresh\.damping/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.wave.height', 0)), /pullDownRefresh\.wave\.height/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.preview.minScale', -1)), /secondFloor\.preview\.minScale/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.transition.durationMs', 0)), /secondFloor\.transition\.durationMs/)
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
  assert.equal(getKitConfig().runtime.kitPage.secondFloor.threshold, null, '部分覆盖不能抹掉二楼默认键')
  assert.equal(defaults.runtime.kitPage.scroll, false)
})

test('下拉刷新纯状态机：单一 triggered 闸门、防重入与成功/失败复位', async () => {
  assert.equal(clampPullDistance(120, 90), 90)
  assert.equal(clampPullDistance(-10, 90), 0)
  assert.equal(clampPullDistance(Number.NaN, 90), 0)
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

test('内置滚动壳：MotionScroll 唯一状态流、leading/overlay 插槽、触底/滚动/视口转发与稳定 overlay 容器', () => {
  let reached = 0
  const entry = mount(h(
    KitPage,
    {
      scroll: true,
      navBar: { title: '订单' },
      header: h('div', { id: 'fixed-header' }),
      onReachBottom: () => { reached += 1 },
      pullDownRefresh: {
        threshold: 45,
        maxDistance: 90,
        indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
        onRefresh: () => {},
      },
      overlay: h('div', { id: 'page-overlay' }),
    },
    h('div', { id: 'page-body' }, '内容'),
  ))

  assert.equal(entry.container.querySelectorAll('mptk-motion-scroll').length, 1, '内置滚动壳只有一个 MotionScroll')
  const motion = motionOf(entry.container)
  assert.equal(motion.scrollY, true)
  assert.equal(motion.bounces, false, '默认禁止露底')
  assert.equal(motion.showScrollbar, false, '默认隐藏滚动条')
  assert.equal(motion.lowerThreshold, 50)
  assert.equal(motion.overscrollTopMax, 383, '纯刷新默认 = 刷新停驻点 45 + max(337.5→338, 320)，不再锁死 maxDistance')
  assert.equal(motion.overscrollBottomMax, 0)
  assert.equal(motion.damping, 1)
  assert.deepEqual(motion.snapPoints, [0])
  assert.equal(motion.activeSnap, null, '常规态不强制停驻')
  assert.deepEqual(motion.thresholds, [45], '阈值按能力组装')
  assert.equal(motion.scrollToTopToken, null)
  assert.equal(motion.scrollDuration, 450)
  assert.equal(motion.disabled, false)
  for (const key of Object.keys(motion)) {
    assert.equal(/^refresher/i.test(key), false, `旧原生 refresher 属性未清干净：${key}`)
  }

  const wrapper = entry.container.querySelector('.mptk-kit-page__scroll')
  assert.equal(viewPropsByClass('mptk-kit-page__scroll').id?.startsWith('mptk-kit-scroll-'), true)
  assert.equal(wrapper?.style.backgroundColor ?? '', '', '底色统一由原生 backdrop 承载，滚动壳不再单独铺底')
  assert.equal(motion.backdropBackground, 'var(--mptk-surface-1)', '有导航栏默认露出区走语义导航栏底色')
  const shell = entry.container.querySelector('.mptk-page-shell--scroll')
  assert.ok(shell != null, '根容器带内置滚动标记类')
  const nav = entry.container.querySelector('mptk-view.mptk-navbar')
  const headerSlot = entry.container.querySelector('[slot="header"]')
  assert.ok(nav != null && headerSlot?.contains(nav) === true, '导航栏与固定头统一挂在 MotionScroll header 槽')
  assert.ok(headerSlot?.contains(entry.container.querySelector('#fixed-header')) === true, '自绘固定头在同一顶部固定区内')
  assert.ok((entry.container.querySelector('[slot="leading"]')) !== null, '指示器槽仍独立存在')
  assert.equal(motion.headerOffsetMode, 'none', '默认 fixed 模式顶部区不动')
  assert.equal(motion.headerHeight, 0, '未量测时顶部区高度为 0')
  assert.equal(motion.headerCollapsed, false)
  assert.equal(motion.snapEasing, 'cubic-bezier(0.22, 0.61, 0.36, 1)')
  assert.equal(entry.container.querySelector('#page-body') !== null, true)
  assert.equal(entry.container.querySelector('#page-overlay') !== null, true)
  assert.ok((entry.container.querySelector('.mptk-kit-page__overlay')) !== null, 'overlay 恒定分支存在')

  const content = entry.container.querySelector('.mptk-kit-page__content')
  assert.ok(content?.classList.contains('mptk-kit-page__content--safe-bottom'), '安全区走内容容器 padding，不另起 spacer')
  assert.equal(content?.closest('mptk-motion-scroll') !== null, true, '默认 children 包在 MotionScroll 内容槽内')

  const leadingSlot = entry.container.querySelector('[slot="leading"]')
  assert.ok(leadingSlot != null, '重启/二楼时挂 leading 槽')
  const refreshSlot = leadingSlot.querySelector('.mptk-kit-pull-refresh')
  assert.ok(refreshSlot != null)
  assert.equal(refreshSlot.style.height, '56px', '指示器槽高 = max(threshold, 56)')
  assert.equal(refreshSlot.querySelector('#ind')?.textContent, 'idle:0', '自定义指示器接管默认波浪')
  assert.equal((entry.container.querySelector('[slot="overlay"]')) === null, true, '未配置二楼时不挂 overlay 槽')

  fireMotion(entry, 'onReachbottom', { direction: 'bottom' })
  assert.equal(reached, 1, '触底回调没转发')

  fireMotion(entry, 'onScroll', { scrollTop: 400, scrollLeft: 0, scrollHeight: 1000, scrollWidth: 375 })
  assert.ok((entry.container.querySelector('.mptk-fab')) !== null, '滚动越过阈值显示回顶按钮')
  const backToTopProps = lastProps((item) => item.tag === 'mptk-view'
    && hasToken(item.props.className, 'mptk-btn')
    && typeof item.props.onClick === 'function')
  React.act(() => { backToTopProps.onClick() })
  assert.equal(motionOf(entry.container).scrollToTopToken, 1, '内置滚动回顶走 scrollToTopToken 而非查节点')

  viewport(entry, 640)
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '640px', 'onViewport 喂内容最小高度')

  moveTo(entry, 60)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:60')
  assert.equal((entry.container.querySelector('.mptk-wave__canvas')) === null, true, '不再渲染 Canvas')
  moveTo(entry, 30)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'pulling:30')
  moveTo(entry, 0)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0')

  entry.rerender(h(KitPage, {
    scroll: true,
    navBar: false,
    pullDownRefresh: { threshold: 45, onRefresh: () => {} },
  }, '内容'))
  assert.equal((entry.container.querySelector('mptk-view.mptk-navbar')) === null, true, 'navBar={false} 不渲染导航栏')
  assert.equal(entry.container.querySelectorAll('mptk-motion-scroll').length, 1, '无导航栏时滚动壳仍在')
  assert.ok((entry.container.querySelector('[slot="leading"] .mptk-kit-pull-refresh .mptk-wave')) !== null, '默认刷新样式内置弹性波浪')
})

test('页面覆盖落到 MotionScroll：阈值、上限与自定义指示器截断', () => {
  const entry = mount(h(KitPage, {
    scroll: { lowerThreshold: 80, showScrollbar: true, safeAreaBottom: false },
    pullDownRefresh: {
      threshold: 60,
      maxDistance: 100,
      indicator: (state) => h('span', { id: 'custom-indicator' }, `${state.status}:${state.dy}`),
      onRefresh: () => {},
    },
  }, '内容'))
  const motion = motionOf(entry.container)
  assert.equal(motion.lowerThreshold, 80)
  assert.equal(motion.showScrollbar, true, '显式传 true 可打开滚动条')
  assert.equal(motion.overscrollTopMax, 398, '纯刷新默认 = 刷新停驻点 60 + max(338, 320)，不再锁死 maxDistance')
  assert.deepEqual(motion.thresholds, [60])
  assert.equal((entry.container.querySelector('.mptk-kit-page__content--safe-bottom')) === null, true, 'safeAreaBottom: false 不加底部 padding')
  moveTo(entry, 180)
  assert.equal(entry.container.querySelector('#custom-indicator')?.textContent, 'ready:100', '自定义指示器按 maxDistance 截断')
  moveTo(entry, Number.NaN)
  assert.equal(entry.container.querySelector('#custom-indicator')?.textContent, 'idle:0', '非法数值回落 0')
  moveTo(entry, -20)
  assert.equal(entry.container.querySelector('#custom-indicator')?.textContent, 'idle:0', '负值回落 0')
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
  assert.equal(sv[0].showScrollbar, false, '兼容路径默认注入 showScrollbar=false')
  assert.equal(sv[0].enableBackToTop, true, '原生导航栏页兼容路径注入 enable-back-to-top')
  assert.equal(typeof sv[0].onScroll, 'function')
  assert.equal((entry.container.querySelector('.mptk-page-shell--scroll')) === null, true)
  React.act(() => { sv[0].onScroll({ detail: { scrollTop: 400 } }) })
  assert.ok((entry.container.querySelector('.mptk-fab')) !== null, '回顶按钮随滚动位置显隐')

  // 兼容路径尊重消费方显式传入的 showScrollbar={true}。
  globalThis.__mptkScrollProps = []
  mount(h(KitPage, { scroll: false }, h(ScrollView, { showScrollbar: true }, h(Probe))))
  assert.equal(scrollViewProps()[0].showScrollbar, true, '显式传 showScrollbar=true 不被默认值覆盖')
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

test('内置滚动样式、二楼过渡与演示站产物契约', () => {
  const css = read('dist/kit-page/style/index.css')
  for (const cls of [
    '.mptk-page-shell--scroll',
    '.mptk-kit-page__scroll',
    '.mptk-kit-page__content',
    '.mptk-kit-page__content--safe-bottom',
    '.mptk-kit-page__overlay',
    '.mptk-kit-pull-refresh',
    '.mptk-kit-second-floor',
    '.mptk-kit-second-floor--preview',
    '.mptk-kit-second-floor--open',
    '.mptk-kit-second-floor--closing',
    '.mptk-kit-second-floor--settling',
    '.mptk-kit-page__floor-shield',
    '.mptk-kit-second-floor__handle',
    '.mptk-kit-second-floor__handle--panel',
    '.mptk-kit-second-floor__close-btn',
    '.mptk-kit-second-floor__close-text',
  ]) {
    assert.ok(css.includes(cls), `内置滚动样式缺 ${cls}`)
  }
  assert.equal(css.includes('.mptk-kit-page__safe-bottom'), false, '独立安全区 spacer 已删除')
  assert.equal(css.includes('mptk-kit-page__floor-track'), false, '旧轨道舞台样式已删除')
  assert.equal(css.includes('mptk-kit-pull-refresh--expanded'), false, '旧展开态样式已删除')
  assert.match(css, /flex-basis:\s*var\(--mptk-s-zero\)/)
  assert.match(css, /height:\s*var\(--mptk-s-zero\)/)
  assert.match(css, /\.mptk-kit-page__content--safe-bottom\s*\{[^}]*padding-bottom:\s*env\(safe-area-inset-bottom\)/)
  assert.match(css, /\.mptk-kit-pull-refresh\s*\{[^}]*position:\s*absolute/)
  assert.match(css, /\.mptk-kit-page__floor-shield\s*\{[^}]*pointer-events:\s*auto/)
  assert.match(css, /\.mptk-kit-second-floor\s*\{[^}]*position:\s*relative[^}]*transform-origin:\s*center top/)
  assert.match(css, /\.mptk-kit-second-floor-backdrop\s*\{[^}]*position:\s*static/, 'slot 包装层不得建立定位上下文或写死高度')
  assert.ok(css.includes('.mptk-kit-page__top-area'), '顶部固定区样式存在')
  assert.match(css, /\.mptk-kit-second-floor__preview-stage\s*\{[^}]*align-items:\s*flex-start/, '预览承载台顶对齐导航栏下方，下边交由反转波浪裁切')
  assert.match(css, /\.mptk-kit-second-floor__preview-stage--open\s*\{[^}]*transition-duration:\s*320ms[^}]*transition-property:\s*height, top[^}]*cubic-bezier\(0\.22, 0\.61, 0\.36, 1\)/)
  assert.match(css, /\.mptk-kit-second-floor__preview-stage--closing,\s*\.mptk-kit-second-floor__preview-stage--settling\s*\{[^}]*transition-duration:\s*320ms[^}]*transition-property:\s*height, top[^}]*cubic-bezier\(0\.22, 0\.61, 0\.36, 1\)/, '关闭同样带 height/top 对称倒带过渡')
  assert.match(css, /\.mptk-kit-second-floor--preview\s*\{[^}]*transform-origin:\s*center top[^}]*transition:\s*none/)
  assert.match(css, /\.mptk-kit-second-floor--open\s*\{[^}]*background-color:\s*var\(--mptk-surface-3\)[^}]*transition-duration:\s*320ms/)
  assert.match(css, /\.mptk-kit-second-floor--closing\s*\{[^}]*background-color:\s*var\(--mptk-surface-3\)[^}]*transform-origin:\s*center top/)
  assert.match(css, /\.mptk-kit-second-floor--closing,\s*\.mptk-kit-second-floor--settling\s*\{[^}]*transition-duration:\s*320ms/)
  assert.match(css, /\.mptk-kit-second-floor__handle\s*\{[^}]*left:\s*var\(--mptk-s-half\)/)
  assert.match(css, /\.mptk-kit-second-floor__handle\s*\{[^}]*transform:\s*translateX\(var\(--mptk-s-half-neg\)\)/)
  assert.match(css, /\.mptk-kit-second-floor__handle--panel\s*\{[^}]*bottom:\s*var\(--mptk-space-3\)/)
  assert.match(css, /\.mptk-kit-second-floor__close-text\s*\{[^}]*font-size:\s*var\(--mptk-font-2xs\)[^}]*line-height:\s*var\(--mptk-line-2xs\)/, '关闭提示文字用小一号 2xs 字号')
  assert.equal(existsSync(fileURLToPath(new URL('../demo/src/components/DemoShell.tsx', import.meta.url))), false, '私有 DemoShell 已删除')

  const demoCss = read('demo/dist/common.wxss')
  assert.match(demoCss, /mptk-page-shell--scroll/, '演示站产物缺内置滚动壳样式')
  assert.match(demoCss, /mptk-kit-second-floor--preview/, '演示站产物缺二楼预览过渡样式')
  const demoConfig = read('demo/dist/app.js')
  assert.match(demoConfig, /kitPage:\{scroll:!0/, '演示站产物没启用内置滚动')
  assert.match(read('scripts/plugin/index.cjs'), /applyDisableScroll/, '插件缺 disableScroll 自动注入')

  const appJson = JSON.parse(read('demo/dist/app.json'))
  const scrollShells = ['motion-scroll', 'motion-scroll-custom', 'motion-scroll-custom-fallback']
  assert.deepEqual(appJson.usingComponents, Object.fromEntries(scrollShells.map((name) => [
    `mptk-${name}`, `/mptk-native/${name}/index`,
  ])), '只注册 MotionScroll 按需 emit 的三个首帧定型外壳')
  for (const name of scrollShells) {
    for (const file of ['index.js', 'index.json', 'index.wxml', 'index.wxss']) {
      assert.equal(existsSync(`${root}/demo/dist/mptk-native/${name}/${file}`), true, `演示站缺 ${name}/${file}`)
    }
  }
  assert.equal(existsSync(`${root}/demo/dist/mptk-native/shared/motion-core.js`), true, '演示站缺 shared/motion-core.js')
  assert.equal(existsSync(`${root}/demo/dist/mptk-native/shared/motion-scroll-definition.js`), true, '演示站缺 shared/motion-scroll-definition.js')
  const emittedScrollJs = read('demo/dist/mptk-native/motion-scroll/index.js')
  assert.match(emittedScrollJs, /require\('\.\.\/shared\/motion-scroll-definition\.js'\)/, 'emit 后外壳 require 必须指向 mptk-native/shared/motion-scroll-definition.js')
  assert.doesNotMatch(emittedScrollJs, /\.\.\/\.\.\/shared\//, 'emit 后不得保留源目录的 ../../ 相对层级')
  const emittedDefinition = read('demo/dist/mptk-native/shared/motion-scroll-definition.js')
  assert.match(emittedDefinition, /require\('\.\/motion-core\.js'\)/, '共享定义 require 必须指向同目录 motion-core.js')
  assert.match(emittedDefinition, /core\.detectWorklet\(typeof wx !== 'undefined' \? wx : undefined, this\.renderer\)/)
  assert.match(emittedDefinition, /shouldScrollResponseWorklet/)
  for (const name of ['motion-track', 'motion-scale', 'motion-press']) {
    assert.equal(existsSync(`${root}/demo/dist/mptk-native/${name}`), false, `未引用原语 ${name} 不得 emit`)
  }
  assert.match(read('demo/dist/base.wxml'), /backdrop-interactive="\{\{i\.backdropInteractive\}\}"/)
  assert.match(read('demo/dist/base.wxml'), /backdrop-background="\{\{i\.backdropBackground\}\}"/)
  const demoJs = read('demo/dist/common.js')
  assert.match(demoJs, /name:"backdrop"/, '产物缺 backdrop slot 名')
  assert.match(demoJs, /name:"leading"/, '产物缺 leading slot 名')
  assert.match(demoJs, /name:"overlay"/, '产物缺 overlay slot 名')
  assert.doesNotMatch(demoJs, /name:"refresher"/, '产物不得再有 refresher slot')

  const nativeWxml = read('scripts/plugin/native/components/motion-scroll/index.wxml')
  assert.match(nativeWxml, /<view class="mptk-motion-scroll__backdrop" style="\{\{_backdropStyle\}\}"><slot name="backdrop" \/><\/view>/)
  assert.match(read('demo/dist/mptk-native/motion-scroll/index.wxml'), /_backdropStyle/)
  assert.ok(nativeWxml.indexOf('name="backdrop"') < nativeWxml.indexOf('<scroll-view'), 'backdrop 必须在滚动视口之前')
  assert.match(nativeWxml, /<slot name="leading" \/>/)
  assert.match(nativeWxml, /<slot name="overlay" \/>/)
  const nativeWxss = read('scripts/plugin/native/components/motion-scroll/index.wxss')
  const zIndexOf = (selector) => Number(/z-index:\s*(\d+)/.exec(new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`).exec(nativeWxss)?.[1] ?? '')?.[1])
  assert.ok(zIndexOf('mptk-motion-scroll__backdrop') < zIndexOf('mptk-motion-scroll__gesture'))
  assert.ok(zIndexOf('mptk-motion-scroll__gesture') < zIndexOf('mptk-motion-scroll__overlay'))
  assert.match(nativeWxss, /\.mptk-motion-scroll__passive\s*\{[^}]*pointer-events:\s*none/)
  assert.match(nativeWxss, /\.mptk-motion-scroll__leading\s*\{[^}]*height:\s*0/)
  assert.match(nativeWxss, /\.mptk-motion-scroll__overlay\s*\{[^}]*position:\s*absolute/)
  const nativeJs = read('scripts/plugin/native/shared/motion-scroll-definition.js')
  assert.match(nativeJs, /_snapTo/, 'MotionScroll 原语缺显式停驻通路')
  for (const name of ['motion-scroll', 'motion-scroll-custom', 'motion-scroll-custom-fallback']) {
    for (const file of ['index.js', 'index.wxml', 'index.wxss', 'index.json']) {
      const text = read(`scripts/plugin/native/components/${name}/${file}`)
      assert.doesNotMatch(text, /pullDown|secondFloor|twoLevel/i, `${name}/${file} 不得混入业务词`)
    }
  }
  assert.doesNotMatch(nativeJs, /pullDown|secondFloor|twoLevel/i)
  assert.doesNotMatch(read('scripts/plugin/native/shared/motion-core.js'), /pullDown|secondFloor|twoLevel/i)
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

test('问题 1/2：Slot 产物、MotionScroll 接线与短内容测量 px 兜底', () => {
  assert.match(read('demo/dist/base.wxml'), /<view slot="\{\{i\.p\d+\}\}"/, 'WXML 模板缺 slot 属性')
  const kitSource = read('src/kit-page/KitPage.tsx')
  assert.match(kitSource, /<MotionScroll/)
  assert.match(kitSource, /onViewport=/)
  assert.doesNotMatch(kitSource, /refresherEnabled|refresherTwoLevel|refresherTriggered|refresherDefaultStyle|nativeTwoLevel|stageTwoLevel|skylineTwoLevelAttr|dismissNativeRefresher|refresherDismissing|dismissTimerRef|canRefreshAnchorDy|canTwoLevelAnchorDy/, '旧原生 refresher 双分支必须删净')
  assert.doesNotMatch(read('dist/kit-page/KitPage.js'), /refresherEnabled|refresherTwoLevelEnabled|refresherDefaultStyle|refresherTriggered|nativeTwoLevel|skylineTwoLevelAttr/)
  assert.doesNotMatch(read('dist/kit-page/pull-down-refresh.js'), /resolveRefresherDefaultStyle/, '旧原生样式映射已删除')
  assert.doesNotMatch(read('dist/kit-page/style/index.css'), /min-height:\s*100%/, 'Skyline 不用子节点百分比高度')

  const entry = mount(h(KitPage, { scroll: true }, '短内容'))
  viewport(entry, 640)
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '640px')
})

test('问题 3：onRefresh reject / 同步抛错被 KitPage 收口且状态复位', async () => {
  for (const onRefresh of [
    () => Promise.reject(new Error('异步失败')),
    () => { throw new Error('同步失败') },
  ]) {
    let entry
    const warnings = await captureWarn(async () => {
      entry = mount(h(KitPage, {
        scroll: true,
        pullDownRefresh: { threshold: 45, onRefresh },
      }, '内容'))
      moveTo(entry, 60)
      await React.act(async () => {
        motionOf(entry.container).onSettle({ detail: { value: 60, progress: 1, cancelled: false } })
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    })
    assert.ok(warnings.some((item) => item.includes('下拉刷新回调抛错')), '异常必须告警')
    assert.equal(motionOf(entry.container).activeSnap, 0, '失败后进入回缩，不再停驻在 threshold')
    assert.ok((entry.container.querySelector('.mptk-wave__svg--flat')) !== null, '失败后进入平底回缩')
    entry.unmount()
  }
})

test('问题 4：控制器在飞并发不互踩状态', async () => {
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
  assert.equal(machine.isInFlight(), true, '在飞时不得提前清闸门')
  const second = machine.refresh()
  assert.equal(calls, 1, '在飞期间不能启动第二轮')
  resolveFirst()
  await first
  await second
  assert.equal(calls, 1)
  assert.deepEqual(machine.getState(), { triggered: false })
  assert.equal(changes.filter((state) => state.triggered).length, 1, '只应有一次在飞切换')
})

test('问题 5/9：dy 帧只喂局部子树，不重渲染页面 children；非法帧回落 0', () => {
  let childRenders = 0
  function Child() {
    childRenders += 1
    return h('div', { id: 'child' }, '页面内容')
  }
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 45,
      indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
      onRefresh: () => {},
    },
    secondFloor: {
      threshold: 150,
      content: (state) => h('span', { id: 'sf-state' }, `${state.status}:${state.dy}`),
    },
  }, h(Child)))
  assert.equal(childRenders, 1)
  for (let dy = 10; dy <= 140; dy += 10) moveTo(entry, dy)
  assert.equal(childRenders, 1, '逐帧下拉不得重渲染页面 children')
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:140')
  assert.equal(entry.container.querySelector('#sf-state')?.textContent, 'pulling:140')
  const before = childRenders
  moveTo(entry, Number.NaN)
  assert.equal(childRenders, before, '非法帧同样不得触发整页重渲染')
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0', '缺 / 非法 dy 回落 0')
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

test('问题 7：scroll={false} 页面传 pullDownRefresh / secondFloor / onReachBottom 时开发期告警', async () => {
  const warnings = await captureWarn(() => {
    mount(h(
      KitPage,
      { scroll: false, onReachBottom: () => {}, pullDownRefresh: { onRefresh: () => {} }, secondFloor: { threshold: 150 } },
      h(ScrollView, null, '内容'),
    ))
  })
  assert.ok(warnings.some((item) => item.includes('scroll={false}')
    && item.includes('pullDownRefresh')
    && item.includes('secondFloor')
    && item.includes('onReachBottom')))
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
  assert.ok(warnings.some((item) => item.includes('maxDistance') && item.includes('threshold')), '非法上限必须告警')
  assert.equal(motionOf(entry.container).overscrollTopMax, 398, '物理上限按刷新停驻点 + max(45% 视口高, 320) 推导，不被 maxDistance 锁死')
  moveTo(entry, 80)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'ready:60', '指示器位移仍按纠正后的 threshold 截断')
})

test('第三轮问题 1/4：安全区计入内容盒，窗口 resize 重算并清理监听', () => {
  globalThis.__mptkScrollHeight = 640
  const entry = mount(h(KitPage, { scroll: true }, '短内容'))
  viewport(entry, 640)
  const content = entry.container.querySelector('.mptk-kit-page__content')
  assert.equal(content?.style.minHeight, '640px')
  assert.ok(content?.classList.contains('mptk-kit-page__content--safe-bottom'), '默认启用安全区 padding')
  assert.equal((entry.container.querySelector('.mptk-kit-page__safe-bottom')) === null, true, '不渲染独立 spacer')
  assert.equal(globalThis.__mptkResizeListeners.length, 1, '挂载注册 onWindowResize')

  globalThis.__mptkScrollHeight = 520
  React.act(() => { for (const cb of globalThis.__mptkResizeListeners) cb() })
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '520px')
  entry.unmount()
  assert.equal(globalThis.__mptkResizeListeners.length, 0, '卸载清理 onWindowResize')
})

test('刷新停驻与回缩：activeSnap 停在 threshold、锁手势、回缩期平底、新下拉解除回缩', async () => {
  let finishRefresh
  let refreshCalls = 0
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 45,
      maxDistance: 90,
      onRefresh: () => {
        refreshCalls += 1
        return new Promise((resolve) => { finishRefresh = resolve })
      },
    },
  }, '内容'))
  assert.equal(motionOf(entry.container).activeSnap, null)
  moveTo(entry, 80)
  assert.ok((entry.container.querySelector('.mptk-wave__svg')) !== null)
  assert.equal((entry.container.querySelector('.mptk-wave__ring--spin')) === null, true, '未刷新手势不转圈')
  settle(entry)
  assert.equal(refreshCalls, 1)
  assert.ok((entry.container.querySelector('.mptk-wave__ring--spin')) !== null, '刷新中转圈')
  assert.ok((entry.container.querySelector('.mptk-wave__svg--spring')) !== null, '刷新中波浪压平')
  let motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, 45, '刷新停驻在 refreshThreshold')
  assert.equal(motion.disabled, true, '刷新期锁手势')
  assert.equal(motion.bounces, false)
  settle(entry)
  assert.equal(refreshCalls, 1, '在飞重复 settle 不得重调 onRefresh')

  await React.act(async () => { finishRefresh(); await Promise.resolve(); await Promise.resolve() })
  motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, 0, '刷新结束回缩到 0')
  assert.equal(motion.disabled, true, '回缩窗口保持锁定')
  assert.ok((entry.container.querySelector('.mptk-kit-pull-refresh--active')) !== null, '回缩期指示器槽保持激活')
  assert.ok((entry.container.querySelector('.mptk-wave__svg--flat')) !== null, '回缩期波浪保持平底')
  assert.equal(entry.container.querySelector('.mptk-wave__bleed'), null, '不再渲染 1600px bleed 双层画布')
  assert.ok((entry.container.querySelector('.mptk-wave__ring--spin')) !== null, '回缩期保留转圈圆环随轨道收回')

  moveTo(entry, 20)
  motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, null, '新下拉解除回缩停驻')
  assert.equal(motion.disabled, false)
  assert.ok((entry.container.querySelector('.mptk-wave__svg')) !== null, '新下拉恢复波浪')
  assert.equal((entry.container.querySelector('.mptk-wave__svg--flat')) === null, true)
  assert.equal((entry.container.querySelector('.mptk-wave__ring--spin')) === null, true, '新下拉不再是刷新转圈态')
})

test('刷新回缩窗口自然结束：解除停驻与平底，不影响后续下拉', async () => {
  let finishRefresh
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 45,
      onRefresh: () => new Promise((resolve) => { finishRefresh = resolve }),
    },
  }, '内容'))
  moveTo(entry, 60)
  settle(entry)
  await React.act(async () => { finishRefresh(); await Promise.resolve(); await Promise.resolve() })
  assert.equal(motionOf(entry.container).activeSnap, 0)
  await wait(420)
  const motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, null, '回缩窗口结束后解除停驻')
  assert.equal(motion.disabled, false)
  assert.equal((entry.container.querySelector('.mptk-wave__svg--flat')) === null, true, '回缩窗口结束后解除平底锁定')
  moveTo(entry, 40)
  assert.ok((entry.container.querySelector('.mptk-wave__svg')) !== null, '下次下拉正常渲染波浪')
})

test('低于阈值松手与取消态：不触发刷新 / 二楼，240ms 后归零', async () => {
  let refreshCalls = 0
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 45,
      indicator: (state) => h('span', { id: 'ind' }, `${state.status}:${state.dy}`),
      onRefresh: () => { refreshCalls += 1 },
    },
  }, '内容'))
  moveTo(entry, 30)
  settle(entry)
  assert.equal(refreshCalls, 0, '未达阈值不得触发刷新')
  assert.equal(motionOf(entry.container).activeSnap, null, '未达阈值不锁定')
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'pulling:30')
  await wait(270)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0', '结算动画结束后归零')

  moveTo(entry, 80)
  settle(entry, true)
  assert.equal(refreshCalls, 0, '取消态视作 0，不触发刷新')
  assert.equal(motionOf(entry.container).activeSnap, null)
  await wait(270)
  assert.equal(entry.container.querySelector('#ind')?.textContent, 'idle:0', '取消态同样归零')

  let opened = 0
  const sf = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: h('span', { id: 'sf' }, '二楼'),
      onOpen: () => { opened += 1 },
    },
  }, '内容'))
  moveTo(sf, 140)
  assert.equal(opened, 0)
  assert.equal((sf.container.querySelector('.mptk-wave__ring--spin')) === null, true, '仅二楼未达阈值不点亮 Spinner')
  settle(sf)
  assert.equal(opened, 0, '二楼模式未达阈值松手不进入二楼')
  const panel = sf.container.querySelector('.mptk-kit-second-floor')
  assert.ok(panel?.classList.contains('mptk-kit-second-floor--settling'), '未达阈值进入 settling 过渡')
  const sfStage = sf.container.querySelector('.mptk-kit-second-floor__preview-stage')
  assert.ok(sfStage?.classList.contains('mptk-kit-second-floor__preview-stage--settling'), '承载台同步进入 settling 高度过渡')
  assert.equal(sfStage?.style.height, '0px', '承载台高度平滑倒放回 0')
  await wait(270)
  assert.equal((sf.container.querySelector('.mptk-kit-second-floor')) === null, true, 'settling 结束后卸载预览层')
})

test('问题 10：阈值 / 上限 NaN、0、负数告警并回落合法默认值', () => {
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
        secondFloor: { threshold: bad },
      }, '内容'))
    } finally {
      console.warn = original
    }
    for (const label of ['scroll.lowerThreshold', 'pullDownRefresh.threshold', 'pullDownRefresh.maxDistance', 'secondFloor.threshold']) {
      assert.ok(warnings.some((item) => item.includes(label) && item.includes('有限正数')), `${label} 非法值必须告警`)
    }
    const motion = motionOf(entry.container)
    assert.equal(motion.lowerThreshold, 50)
    assert.deepEqual(motion.thresholds, [76, 203])
    assert.equal(motion.overscrollTopMax, 750, 'full 二楼允许一直拉满整屏视口高度 750')
    moveTo(entry, 80)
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
  assert.equal(motionOf(entry.container).headerHeight, 80, '顶部固定区实测高度喂给 MotionScroll')
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '520px', '内容最小高度扣掉顶部固定区，避免 padding-top 撑出伪滚动高度')
  entry.unmount()
})

test('secondFloor 纯函数：状态机、进度、位移上限、高度解析与预览插值', () => {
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
  assert.equal(resolveEffectiveMaxDistance(90, true, 240, 750), 345, 'H=750 时上限按 threshold + 14% 屏高余量')
  assert.equal(resolveEffectiveMaxDistance(90, true, 500, 750), 605, '长阈值时同步放大余量')
  assert.equal(resolveDefaultSecondFloorThreshold(84, 750), 203, 'H=750 full 默认二楼阈值 27% 屏高')
  assert.equal(resolveDefaultSecondFloorThreshold(84, 880), 238, '大屏无导航栏 27% 屏高')
  assert.equal(resolveDefaultSecondFloorThreshold(84, 560), 151, '矮屏有 header 统一 27% 屏高')
  assert.equal(resolveDefaultSecondFloorThreshold(84, 750, { mode: 'panel', panelHeightPx: 260 }), 203, '高 panel 统一走整屏 27%')
  assert.equal(resolveDefaultSecondFloorThreshold(84, 750, { mode: 'panel', panelHeightPx: 160 }), 160, '极短 panel 拉完面板即立刻变箭头')
  assert.equal(resolveDefaultSecondFloorThreshold(84, 750, { mode: 'panel', panelHeightPx: 420 }), 203, '高 panel 统一走整屏 27%')
  assert.equal(resolveSecondFloorPreviewStart(84, 240, 750), 30, 'H=750 预览起点提前至安全区 4%')
  assert.equal(resolveSecondFloorPreviewStart(84, 140, 750), 30, '显式短阈值同样从 4% 起步')
  assert.equal(resolveSecondFloorPreviewStart(84, 100, 750), 30, '极短阈值同样从 4% 起步')
  assert.equal(resolveSecondFloorHeight('full', 500, 680), '680px')
  assert.equal(resolveSecondFloorHeight('panel', 480, 680), '480rpx')
  assert.equal(resolveSecondFloorHeight('panel', '60%', 700), '420px', 'panel 百分比高度按实测视口转确定 px')
  assert.equal(resolveSecondFloorHeight('panel', '55vh', 680), '55vh')
  assert.equal(resolveSecondFloorHeight('panel', undefined, 680), '520rpx')
  assert.equal(resolveSecondFloorHeightPx('full', undefined, 680), 680)
  assert.equal(resolveSecondFloorHeightPx('panel', 460, 680), 230, '460rpx 按 750 稿折算 230px')
  assert.equal(resolveSecondFloorHeightPx('panel', '60%', 700), 420)
  assert.equal(resolveSecondFloorHeightPx('panel', '55vh', 680), 0, '无法静态折算时回 0')

  for (const vh of [560, 750, 880]) {
    const fullTh = resolveDefaultSecondFloorThreshold(84, vh)
    const fullStart = resolveSecondFloorPreviewStart(84, fullTh, vh)
    const fullMax = resolveEffectiveMaxDistance(90, true, fullTh, vh)
    assert.ok(fullStart >= 0 && fullStart < fullTh && fullTh < fullMax, `full vh=${vh} 区间严格递增`)
    for (const panelH of [160, 260, 420]) {
      const pTh = resolveDefaultSecondFloorThreshold(84, vh, { mode: 'panel', panelHeightPx: panelH })
      const pStart = resolveSecondFloorPreviewStart(84, pTh, vh)
      const pMax = resolveEffectiveMaxDistance(90, true, pTh, vh)
      assert.ok(pStart >= 0 && pStart < pTh && pTh < pMax, `panel vh=${vh} panelH=${panelH} 区间严格递增`)
    }
  }

  assert.deepEqual(resolveSecondFloorPreview(0, 210, 350), { progress: 0, opacity: 0, scale: 1 })
  assert.deepEqual(resolveSecondFloorPreview(210, 210, 350), { progress: 0, opacity: 0, scale: 1 })
  const early = resolveSecondFloorPreview(238, 210, 350)
  assert.equal(Number(early.progress.toFixed(2)), 0.2)
  assert.equal(early.opacity, 0.7143, '单段模式 20% 行程迅速升至约 71%')
  const mid = resolveSecondFloorPreview(280, 210, 350)
  assert.equal(mid.progress, 0.5)
  assert.equal(mid.opacity, 0.9091, '50% 行程透明度约 91%')
  assert.equal(mid.scale, 1)
  assert.equal(resolveSecondFloorPreview(280, 210, 350, undefined, { minScale: 0.74 }).scale, 0.805, '显式 minScale=0.74 时保留缓入放大')
  const late = resolveSecondFloorPreview(322, 210, 350)
  assert.equal(Number(late.progress.toFixed(2)), 0.8)
  assert.equal(late.opacity, 0.9756, '80% 行程柔和收尾至约 98%')
  assert.deepEqual(resolveSecondFloorPreview(350, 210, 350), { progress: 1, opacity: 1, scale: 1 })
  assert.deepEqual(resolveSecondFloorPreview(500, 210, 350), { progress: 1, opacity: 1, scale: 1 })
  // 两段模式：4%(30) → 22%(165) 极慢暗示 0% → 9%，默认缩放保持 100%；显式 minScale=0.74 时从 74% 起步放大。
  assert.equal(resolveSecondFloorPreview(30, 30, 750, 165).opacity, 0)
  assert.deepEqual(resolveSecondFloorPreview(97.5, 30, 750, 165), { progress: 0.0938, opacity: 0.045, scale: 1 })
  assert.equal(resolveSecondFloorPreview(165, 30, 750, 165).opacity, 0.09, '22% 转折点恰好 9%')
  assert.equal(resolveSecondFloorPreview(165, 30, 750, 165).scale, 1)
  assert.equal(resolveSecondFloorPreview(282, 30, 750, 165).opacity, 0.74, '过 22% 后主显段 20% 迅速升至 74%')
  assert.equal(resolveSecondFloorPreview(282, 30, 750, 165, { minScale: 0.74 }).scale, 0.7504)
  assert.deepEqual(resolveSecondFloorPreview(750, 30, 750, 165), { progress: 1, opacity: 1, scale: 1 })
  const forward = [210, 245, 280, 315, 350].map((dy) => resolveSecondFloorPreview(dy, 210, 350))
  const reverse = [350, 315, 280, 245, 210].map((dy) => resolveSecondFloorPreview(dy, 210, 350))
  assert.deepEqual(reverse, [...forward].reverse(), '正放反放逐帧严格对称')
  assert.equal(resolveSecondFloorPreview(100, 150, 150).progress, 0, '零区间未达阈值不预览')
  assert.equal(resolveSecondFloorPreview(150, 150, 150).progress, 1, '零区间到达阈值即满进度')
})

test('能力组装矩阵：默认禁露底 / 显式 bounces / 仅刷新 / 仅二楼 / 刷新+二楼', () => {
  // 1) 默认禁露底
  let entry = mount(h(KitPage, { scroll: true }, '内容'))
  let motion = motionOf(entry.container)
  assert.equal(motion.bounces, false)
  assert.equal(motion.overscrollTopMax, 0)
  assert.deepEqual(motion.thresholds, [])
  assert.equal((entry.container.querySelector('[slot="leading"]')) === null, true)
  assert.equal((entry.container.querySelector('[slot="overlay"]')) === null, true)
  assert.equal(entry.container.querySelector('.mptk-kit-page__scroll')?.style.backgroundColor, '', '无刷新/二楼不铺底色')
  entry.unmount()

  // 2) 显式允许露底
  entry = mount(h(KitPage, { scroll: { bounces: true } }, '内容'))
  motion = motionOf(entry.container)
  assert.equal(motion.bounces, true)
  assert.equal(motion.overscrollTopMax, 0)
  entry.unmount()

  // 3) 仅二楼：上限按 H 留足行程，backdrop 槽挂二楼，满宽同色底板零跳变
  entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: { mode: 'panel', height: 460, threshold: 140, content: h('span', null, '二楼') },
  }, '内容'))
  motion = motionOf(entry.container)
  assert.equal(motion.bounces, false)
  assert.equal(motion.overscrollTopMax, 245, 'panel 显式 threshold=140 时上限为 140 + 14% 屏高余量')
  assert.deepEqual(motion.thresholds, [140])
  assert.equal(motion.backdropInteractive, false)
  assert.equal(motion.backdropBackground, 'var(--mptk-surface-base)', '无导航栏时原生 backdrop 走语义页面底色 token')
  assert.equal(entry.container.querySelector('.mptk-kit-page__scroll')?.style.backgroundColor, '', '二楼模式外层不铺底盖住 backdrop')
  assert.ok((entry.container.querySelector('[slot="leading"] .mptk-kit-pull-refresh')) !== null)
  assert.ok((entry.container.querySelector('[slot="backdrop"]')) !== null, '二楼层挂在 backdrop 槽')
  const backdrop = entry.container.querySelector('.mptk-kit-second-floor-backdrop')
  assert.equal(backdrop?.style.backgroundColor, '', 'slot 包装层透明，底色由原生 backdrop 承载')
  assert.equal((entry.container.querySelector('.mptk-wave__bleed')) === null, true, '二楼模式全程不渲染 bleed，杜绝阈值跳色')
  moveTo(entry, 45)
  assert.equal((entry.container.querySelector('.mptk-wave__bleed')) === null, true, '低 dy 同样无 bleed 跳变')
  moveTo(entry, 130)
  assert.ok((entry.container.querySelector('[slot="backdrop"] .mptk-kit-second-floor')) !== null, '二楼预览层挂在 backdrop 槽')
  const stage = entry.container.querySelector('.mptk-kit-second-floor__preview-stage')
  assert.equal(stage?.style.height, '130px', '预览层直接延伸至 dy，由反转波浪遮罩自然裁切')
  assert.equal(viewPropsByClass('mptk-kit-second-floor--preview').style.opacity, 0.0667, 'panel 暗示段 4%→22% 极慢渐显')
  assert.equal(viewPropsByClass('mptk-kit-second-floor--preview').style.transform, 'scale(1)')
  entry.unmount()

  // 4) 刷新 + 二楼：两段阈值按能力依次组装，上限取两者更大值
  entry = mount(h(KitPage, {
    scroll: { bounces: true },
    pullDownRefresh: { threshold: 84, maxDistance: 100, onRefresh: () => {} },
    secondFloor: { threshold: 140, content: h('span', null, '二楼') },
  }, '内容'))
  motion = motionOf(entry.container)
  assert.equal(motion.bounces, true, '空闲态尊重显式 bounces')
  assert.deepEqual(motion.thresholds, [84, 140], '刷新阈值在前、二楼阈值在后')
  assert.equal(motion.overscrollTopMax, 750, 'full 模式允许一直拉满整屏视口高度 750')
  entry.unmount()
})

test('二楼 full：预览半透明微缩、松手展开停驻、波浪滑出后复位与关闭', async () => {
  let opened = 0
  let closed = 0
  let closeFromOpen = null
  let captured = null
  const entry = mount(h(KitPage, {
    scroll: { bounces: true },
    secondFloor: {
      mode: 'full',
      threshold: 140,
      content: (state) => {
        captured = state
        return h('span', { id: 'sf-content' }, state.status)
      },
      onOpen: (ctx) => {
        opened += 1
        closeFromOpen = ctx.close
      },
      onClose: () => { closed += 1 },
    },
  }, '一楼内容'))
  viewport(entry, 640)
  let motion = motionOf(entry.container)
  assert.equal(motion.overscrollTopMax, 640, 'H=640 full 模式允许拉满整屏 640')
  assert.deepEqual(motion.thresholds, [140])
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor')) === null, true)

  moveTo(entry, 130)
  let panel = entry.container.querySelector('.mptk-kit-second-floor')
  assert.ok(panel?.classList.contains('mptk-kit-second-floor--preview'), '过 previewStart 进入预览态')
  assert.ok(panel?.classList.contains('mptk-kit-second-floor--full'))
  assert.equal(panel.style.pointerEvents, 'none', '预览态不拦截点击')
  assert.equal(panel.style.opacity, '0.0814', 'full 暗示段 4%→22% 极慢渐显至 9% 以内')
  assert.equal(panel.style.transform, 'scale(1)', '默认缩放保持 100%')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.height, '130px')
  assert.equal(captured?.status, 'pulling')
  assert.equal(captured?.dy, 130)
  assert.equal(Math.abs(captured.progress - 130 / 640) < 1e-9, true)
  assert.equal(typeof captured.close, 'function')

  moveTo(entry, 140)
  panel = entry.container.querySelector('.mptk-kit-second-floor')
  assert.equal(captured?.status, 'ready', '过 threshold 即进入可进二楼 ready')
  assert.equal(Math.abs(captured.progress - 140 / 640) < 1e-9, true, '进度按整屏高 640 计算，未满整屏不得 100%')
  assert.ok(Number(panel.style.opacity) < 1 && panel.style.transform === 'scale(1)')

  moveTo(entry, 640)
  panel = entry.container.querySelector('.mptk-kit-second-floor')
  assert.equal(panel.style.opacity, '1', '整屏展开才封顶透明度 1')
  assert.equal(panel.style.transform, 'scale(1)', '整屏展开满宽 100% 零白边')
  assert.equal(captured?.progress, 1, '整屏高度 640 才到 100%')
  assert.equal(captured?.status, 'ready')
  assert.equal((entry.container.querySelector('.mptk-kit-page__floor-shield')) === null, true, 'full 模式无遮罩')

  settle(entry)
  await flush()
  assert.equal(opened, 1, '松手达阈值进入二楼')
  assert.equal(typeof closeFromOpen, 'function')
  motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, 640, '展开停驻在实测视口高度')
  assert.equal(motion.snapDuration, 320, '展开滑开时长与承载台/progress 过渡同步 320ms')
  assert.equal(motion.snapEasing, 'cubic-bezier(0.22, 0.61, 0.36, 1)', '开合与顶栏收起共用同一缓动')
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor__preview-stage--open')) !== null, '同一承载台节点连续滑开，不卸载重挂')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.height, '640px')
  assert.equal(motion.disabled, true)
  assert.equal(motion.bounces, false, '二楼展开锁定外层弹性')
  assert.equal(motion.backdropInteractive, true, '展开态放行底层二楼交互')
  panel = entry.container.querySelector('.mptk-kit-second-floor')
  assert.ok(panel?.classList.contains('mptk-kit-second-floor--open'))
  assert.equal(panel.style.opacity, '1')
  assert.equal(panel.style.transform, 'scale(1)')
  assert.equal(panel.style.pointerEvents, 'auto')
  assert.equal(viewPropsByClass('mptk-kit-second-floor').style?.height ?? viewPropsByClass('mptk-kit-second-floor').style?.height, '640px')
  assert.equal(captured?.status, 'open')
  assert.equal(captured?.dy, 140)
  assert.equal(captured?.progress, 1)
  assert.equal(entry.container.querySelector('#sf-content')?.textContent, 'open')

  const inner = innerScrollProps()
  assert.equal(inner.bounces, false, '二楼内层禁弹性防止下拉露背景')
  assert.equal(inner.type, 'custom', '二楼内层 ScrollView 兼容 Skyline custom 模式')
  assert.equal(inner.scrollY, true)
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor__close-btn .mptk-close-glyph')) !== null, '底部渲染 CloseGlyph 关闭小叉')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__close-text')?.textContent, '点击或上滑返回')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__handle')?.classList.contains('mptk-kit-second-floor__handle--panel'), false)

  // 先保持波浪原弧形随轨道滑到目标位置，到达后再启动压平收没动画，且箭头立即渐隐不再重合关闭按钮。
  assert.equal((entry.container.querySelector('.mptk-wave__svg--flatten')) === null, true, '滑动途中波浪保持弧形不提前压平')
  assert.ok((entry.container.querySelector('.mptk-wave__arrow--fade-out')) !== null, '展开瞬间向下箭头立即渐隐')
  await wait(390)
  assert.ok((entry.container.querySelector('.mptk-wave__svg--flatten')) !== null, '到达目标位置后再启动波浪压平收没动画')
  await wait(370)
  assert.equal((entry.container.querySelector('.mptk-wave__svg')) === null, true, '压平动画结束后再复位隐藏波浪')
  assert.equal((entry.container.querySelector('.mptk-wave__arrow')) === null, true)
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor--open')) !== null, '复位波浪不影响二楼展开态')

  const handle = viewPropsByClass('mptk-kit-second-floor__handle')
  assert.equal(typeof handle.onClick, 'function')
  React.act(() => { handle.onClick() })
  assert.equal(closed, 1)
  motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, 0, '关闭停驻回 0')
  assert.equal(motion.disabled, true)
  assert.equal(motion.bounces, false)
  panel = entry.container.querySelector('.mptk-kit-second-floor')
  assert.ok(panel?.classList.contains('mptk-kit-second-floor--closing'))
  assert.equal(panel.style.opacity, '0')
  assert.equal(panel.style.transform, 'scale(1)')
  const closingHandle = viewPropsByClass('mptk-kit-second-floor__handle')
  assert.ok(hasToken(closingHandle.className, 'mptk-kit-second-floor__handle--closing'))
  assert.equal(closingHandle.onClick, undefined, '关闭动画期把手不可再点')
  assert.equal((entry.container.querySelector('.mptk-wave__svg')) === null, true)

  await wait(340)
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor')) === null, true, '收起动画结束后卸载二楼面板')
  motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, null)
  assert.equal(motion.disabled, false)
  assert.equal(motion.bounces, true, '关闭后恢复显式 bounces')
})

test('二楼 panel：showCloseButton=false + content.close、遮罩关闭、自定义 closeText / 上滑关闭', async () => {
  let captured = null
  let closeFromContent = null
  let closed = 0
  const entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'panel',
      height: 460,
      threshold: 140,
      showCloseButton: false,
      content: (state) => {
        captured = state
        closeFromContent = state.close
        return h('span', { id: 'sf' }, state.status)
      },
      onClose: () => { closed += 1 },
    },
  }, '一楼'))
  moveTo(entry, 140)
  settle(entry)
  await flush()
  const motion = motionOf(entry.container)
  assert.equal(motion.activeSnap, 230, 'panel 高度 460rpx 折算 230px 停驻')
  assert.equal(motion.disabled, true)
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor--panel')) !== null)
  assert.equal(viewPropsByClass('mptk-kit-second-floor').style.height, '460rpx')
  const shield = entry.container.querySelector('.mptk-kit-page__floor-shield')
  assert.ok(shield != null, 'panel 展开渲染遮罩')
  assert.equal(shield.style.top, '230px', 'panel 遮罩只覆盖面板下方的一楼区域')
  assert.equal(entry.container.querySelector('.mptk-kit-page__stage')?.contains(shield), true, '遮罩直挂 stage 内，层级高于 MotionScroll 内部槽')
  assert.equal(entry.container.querySelector('[slot="backdrop"]')?.contains(shield), false, '遮罩不再依赖 slot 层 pointer-events')
  assert.equal(motion.backdropInteractive, true)
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor__handle')) === null, true, 'showCloseButton: false 不渲染底座把手')
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor__panel-corners')) === null, true, '波浪尚未开始压平时不提前显示底部圆角垫底')
  assert.equal(captured?.status, 'open')
  assert.equal(typeof closeFromContent, 'function')

  await wait(390)
  const panelCorners = entry.container.querySelector('.mptk-kit-second-floor__panel-corners')
  assert.ok(panelCorners !== null, '波浪开始压平收没时同步显示底部圆角垫底')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.contains(panelCorners), true, '圆角垫底随承载台定位，fixed 下也贴着面板底边')
  await wait(370)
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor__panel-corners')) !== null, '波浪压平隐藏后，展开态全程保留底部圆角垫底')

  React.act(() => { closeFromContent() })
  assert.equal(closed, 1)
  assert.equal((entry.container.querySelector('.mptk-kit-page__floor-shield')) === null, true, '关闭期不留遮罩')
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor--closing')) !== null)
  await wait(340)
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor')) === null, true)

  // 第二次挂载：默认把手 + 自定义 closeText / closeThreshold / 禁滚 + 上滑关闭优先让位内层滚动
  let closed2 = 0
  const entry2 = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'panel',
      threshold: 140,
      closeThreshold: 120,
      scrollEnabled: false,
      closeText: '上滑返回一楼',
      content: h('span', { id: 'sf2' }, '二楼'),
      onClose: () => { closed2 += 1 },
    },
  }, '一楼'))
  moveTo(entry2, 140)
  settle(entry2)
  await flush()
  const panelProps = viewPropsByClass('mptk-kit-second-floor')
  assert.equal(entry2.container.querySelector('.mptk-kit-second-floor__close-text')?.textContent, '上滑返回一楼')
  assert.ok((entry2.container.querySelector('.mptk-kit-second-floor__handle--panel')) !== null, 'panel 把手带紧凑底距类')
  const inner = innerScrollProps()
  assert.equal(inner.scrollY, false, 'scrollEnabled: false 关闭二楼内滚')
  assert.equal(inner.bounces, false)

  // 1) 手势期间内层发生滚动：优先滚动内容，不关闭二楼
  React.act(() => {
    panelProps.onTouchStart({ touches: [{ clientY: 300 }] })
    inner.onScroll({ detail: { scrollTop: 60 } })
    panelProps.onTouchEnd({ changedTouches: [{ clientY: 100 }] })
  })
  assert.equal(closed2, 0, '内容滚动时上滑不关闭二楼')
  // 2) 未达自定义 closeThreshold（100 < 120）
  React.act(() => {
    panelProps.onTouchStart({ touches: [{ clientY: 300 }] })
    panelProps.onTouchEnd({ changedTouches: [{ clientY: 200 }] })
  })
  assert.equal(closed2, 0, '上滑不足阈值不关闭二楼')
  // 3) 达阈值（130 >= 120）且本次手势未滚动 → 关闭
  React.act(() => {
    panelProps.onTouchStart({ touches: [{ clientY: 300 }] })
    panelProps.onTouchEnd({ changedTouches: [{ clientY: 170 }] })
  })
  assert.equal(closed2, 1, '达阈值上滑关闭并触发 onClose')
  await wait(340)
  assert.equal((entry2.container.querySelector('.mptk-kit-second-floor')) === null, true)
})

test('二楼上滑关闭：内层滚动区上滑、局部模式一楼遮罩上滑都能关闭，小位移不误触', async () => {
  // 1) 内层滚动区上滑（Skyline 下 ScrollView 不冒泡，单独挂的触摸处理）。
  let closedScroll = 0
  const scrollEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'full',
      threshold: 140,
      content: '二楼',
      onClose: () => { closedScroll += 1 },
    },
  }, '一楼'))
  moveTo(scrollEntry, 140)
  settle(scrollEntry)
  await flush()
  const inner = innerScrollProps()
  assert.equal(typeof inner.onTouchStart, 'function', '内层滚动区自己接上滑手势')
  assert.equal(typeof inner.onTouchEnd, 'function')
  React.act(() => {
    inner.onTouchStart({ touches: [{ clientY: 300 }] })
    inner.onTouchEnd({ changedTouches: [{ clientY: 240 }] })
  })
  assert.equal(closedScroll, 0, '上滑不足阈值不关闭')
  React.act(() => {
    inner.onTouchStart({ touches: [{ clientY: 300 }] })
    inner.onTouchEnd({ changedTouches: [{ clientY: 180 }] })
  })
  assert.equal(closedScroll, 1, '内层滚动区上滑达阈值关闭二楼')
  await wait(340)
  scrollEntry.unmount()

  // 2) 局部 panel 一楼遮罩区域上滑关闭。
  let closedShield = 0
  const shieldEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      mode: 'panel',
      height: '260px',
      threshold: 140,
      content: '二楼',
      onClose: () => { closedShield += 1 },
    },
  }, '一楼'))
  viewport(shieldEntry, 640)
  moveTo(shieldEntry, 140)
  settle(shieldEntry)
  await flush()
  const shieldProps = viewPropsByClass('mptk-kit-page__floor-shield')
  assert.equal(typeof shieldProps.onTouchStart, 'function', '一楼遮罩接上滑手势')
  React.act(() => {
    shieldProps.onTouchStart({ touches: [{ clientY: 500 }] })
    shieldProps.onTouchEnd({ changedTouches: [{ clientY: 360 }] })
  })
  assert.equal(closedShield, 1, '一楼位置（遮罩）上滑达阈值关闭二楼')
  await wait(340)
  shieldEntry.unmount()
})

test('轻震动反馈：刷新满圆默认 true 与二楼阈值独立哨兵，下行复位，关闭按钮永不震动', () => {
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { threshold: 45, onRefresh: () => {} },
    secondFloor: { threshold: 140, haptic: true, content: h('span', null, '二楼') },
  }, '内容'))
  fireThreshold(entry, 45, 'up')
  assert.deepEqual(globalThis.__mptkVibrateCalls, [{ type: 'light' }], '刷新满圆默认轻震一次')
  fireThreshold(entry, 45, 'up')
  assert.equal(globalThis.__mptkVibrateCalls.length, 1, '刷新同边上行不重复震动')
  fireThreshold(entry, 45, 'down')
  fireThreshold(entry, 45, 'up')
  assert.equal(globalThis.__mptkVibrateCalls.length, 2, '刷新下行复位后再次上行重新震动')
  fireThreshold(entry, 140, 'up')
  assert.equal(globalThis.__mptkVibrateCalls.length, 3, '二楼阈值独立哨兵再震一次')
  fireThreshold(entry, 140, 'up')
  assert.equal(globalThis.__mptkVibrateCalls.length, 3)
  fireThreshold(entry, 140, 'down')
  fireThreshold(entry, 140, 'up')
  assert.equal(globalThis.__mptkVibrateCalls.length, 4, '二楼下行复位后再次上行重新震动')
  entry.unmount()

  globalThis.__mptkVibrateCalls = []
  const disabled = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { threshold: 45, haptic: false, onRefresh: () => {} },
    secondFloor: { threshold: 140, content: h('span', null, '二楼') },
  }, '内容'))
  fireThreshold(disabled, 45, 'up')
  fireThreshold(disabled, 140, 'up')
  assert.equal(globalThis.__mptkVibrateCalls.length, 0, 'pullDownRefresh.haptic=false 且 secondFloor.haptic 默认 false 均不震')
  disabled.unmount()

  setPullDownRefreshPolicy?.({ haptic: false })
  globalThis.__mptkVibrateCalls = []
  const globalOff = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { threshold: 45, onRefresh: () => {} },
  }, '内容'))
  fireThreshold(globalOff, 45, 'up')
  assert.equal(globalThis.__mptkVibrateCalls.length, 0, '全局 withPullDownRefresh({ haptic: false }) 生效')
  globalOff.unmount()
  setPullDownRefreshPolicy?.()
})

test('E-1/E-2 满宽同色底板与刷新态屏蔽：零左右白边、不漏灰方块、渐变/暗黑同色', async () => {
  let finishRefresh
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 84,
      background: { type: 'linear', direction: 'horizontal', stops: [{ offset: 0, color: '#112233' }, { offset: 1, color: '#445566' }] },
      onRefresh: () => new Promise((resolve) => { finishRefresh = resolve }),
    },
    secondFloor: { threshold: 350, content: h('span', null, '二楼') },
  }, '内容'))
  viewport(entry, 750)
  assert.equal(motionOf(entry.container).backdropBackground, 'linear-gradient(90deg, #112233 0%, #445566 100%)', '原生 backdrop 直接吃波浪自定义渐变')
  assert.equal((entry.container.querySelector('.mptk-wave__bleed')) === null, true, '二楼模式全程不渲染 bleed')
  moveTo(entry, 260)
  const backdrop = entry.container.querySelector('.mptk-kit-second-floor-backdrop')
  assert.equal(backdrop?.style.backgroundImage, '', 'slot 包装层不再承载底色')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor--preview')?.style.opacity, '0.6903', '过 22% 转折点后从 9% 顺滑快显')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.height, '260px', '预览层直接延伸至 dy')

  settle(entry)
  await flush()
  assert.equal(motionOf(entry.container).activeSnap, 84, '先回到刷新阈值位置')
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor--settling')) !== null, '松手后二楼预览先平滑倒放收回')
  assert.ok((entry.container.querySelector('.mptk-kit-second-floor__preview-stage--settling')) !== null, '承载台同步平滑收回')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.height, '84px')
  assert.equal((entry.container.querySelector('.mptk-wave__ring--spin')) === null, true, '倒放收回完成前不提前转圈')
  await wait(270)
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor')) === null, true, '倒放收回后刷新转圈期间彻底屏蔽二楼')
  assert.ok((entry.container.querySelector('.mptk-wave__ring--spin')) !== null, '收回结束后开始转圈刷新')
  await React.act(async () => { finishRefresh(); await Promise.resolve(); await Promise.resolve() })
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor')) === null, true, '刷新结束回缩期间继续屏蔽二楼')

  await wait(420)
  entry.unmount()

  const darkEntry = mount(h(KitPage, {
    scroll: true,
    navBar: { title: '标题' },
    secondFloor: { threshold: 350, content: h('span', null, '二楼') },
  }, '内容'))
  assert.equal(motionOf(darkEntry.container).backdropBackground, 'var(--mptk-surface-1)', '有导航栏时原生 backdrop 走语义导航栏底色 token')
  darkEntry.unmount()

  const { resolveWaveBackgroundCss } = await import('../dist/kit-page/ElasticWaveIndicator.js')
  assert.equal(resolveWaveBackgroundCss(undefined, true, true), 'var(--mptk-surface-1)', '有导航栏回落语义 token')
  assert.equal(resolveWaveBackgroundCss(undefined, false, true), 'var(--mptk-surface-base)', '无导航栏回落语义 token')
  assert.equal(resolveWaveBackgroundCss('#123456', false, false), '#123456', '自定义纯色背景直通原生 backdrop')
  assert.equal(resolveWaveBackgroundCss({ type: 'linear', direction: 'vertical', stops: [{ offset: 0, color: '#111111' }, { offset: 1, color: '#222222' }] }, true, false), 'linear-gradient(180deg, #111111 0%, #222222 100%)', '垂直渐变生成真正的 180deg 线性渐变')
})

test('F-2/F-3 预览几何：波浪平肩线严丝合缝 + 默认满宽不缩放 + 确定 px 面板高度', () => {
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { threshold: 84, onRefresh: () => {} },
    secondFloor: { threshold: 350, content: h('span', null, '二楼') },
  }, '内容'))
  viewport(entry, 750)
  moveTo(entry, 280)
  const stage = entry.container.querySelector('.mptk-kit-second-floor__preview-stage')
  assert.equal(stage?.style.height, '280px', 'dy=280 时预览层延伸至 dy，由反转波浪遮罩裁切')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor--preview')?.style.transform, 'scale(1)', '默认 minScale=1 拉开即满宽不缩放')
  const invertedWave = entry.container.querySelector('.mptk-wave__svg--inverted')
  assert.ok(invertedWave !== null, '二楼下拉态使用反转波浪遮罩，一楼底色向上拱起盖二楼')
  assert.match(invertedWave.style.backgroundImage, /viewBox='0 0 1000 120'.*fill='%23f2f3f5'.*L1000,112 L0,112 Z/, '反转波浪注入一楼同色实色 SVG，规避 mask-image 顶边渗线')
  assert.equal((entry.container.querySelector('.mptk-wave__backing')) === null, true, '反转遮罩无需额外垫底条')
  moveTo(entry, 350)
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.height, '350px')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor--preview')?.style.transform, 'scale(1)', '默认 minScale=1 全程保持满宽')
  moveTo(entry, 750)
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor--preview')?.style.transform, 'scale(1)')
  entry.unmount()

  assert.match(read('src/kit-page/ElasticWaveIndicator.tsx'), /function buildInvertedWaveBg\(color: string\)[\s\S]*?viewBox='0 0 1000 120'[\s\S]*?fill='\$\{encoded\}'[\s\S]*?L1000,112 L0,112 Z/, '反转波浪由实色 SVG 注入，不再依赖 mask-image + background-color')
  const pageScss = read('src/kit-page/style/page-scroll.scss')
  assert.match(pageScss, /\.mptk-wave__svg--inverted\s*\{[^}]*background-color:\s*transparent[^}]*bottom:\s*-10px[^}]*height:\s*144px/)
  assert.doesNotMatch(pageScss, /\.mptk-wave__bleed/, '不再保留 1600px bleed 双层画布')
  assert.doesNotMatch(pageScss, /mask-image:/, '不再依赖 mask-image 波浪')
  assert.doesNotMatch(read('demo/src/pages/kit-page/index.tsx'), /threshold:\s*140/, '演示页不再硬编码 140 阈值')

  const full = mount(h(KitPage, {
    scroll: true,
    secondFloor: { mode: 'full', threshold: 350, content: h('span', null, '二楼') },
  }, '内容'))
  viewport(full, 640)
  moveTo(full, 280)
  const panel = viewPropsByClass('mptk-kit-second-floor--preview')
  assert.equal(panel.style?.height ?? full.container.querySelector('.mptk-kit-second-floor')?.style.height, '640px', 'full 模式预览态拿到确定 px 高度，不靠 100% 塌高')
  full.unmount()
})

test('正反对称：下拉与回拉的圆环 / 箭头 / 二楼预览快照逐帧一致', () => {
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: { threshold: 84, onRefresh: () => {} },
    secondFloor: { threshold: 140, content: h('span', null, '二楼') },
  }, '内容'))

  const snapshot = () => {
    const ring = entry.container.querySelector('.mptk-wave__ring')
    const arrow = entry.container.querySelector('.mptk-wave__arrow')
    const right = entry.container.querySelector('.mptk-wave__ring-clip--right')
    const left = entry.container.querySelector('.mptk-wave__ring-clip--left')
    return {
      ring: ring !== null,
      arrow: arrow !== null,
      right: right?.style.transform ?? null,
      left: left?.style.transform ?? null,
      panel: previewPanelStyle(entry),
    }
  }

  const points = [0, 20, 56, 84, 100, 120, 139, 140]
  const forward = new Map()
  forward.set(0, snapshot())
  for (const dy of points.slice(1)) {
    moveTo(entry, dy)
    forward.set(dy, snapshot())
  }
  assert.deepEqual(forward.get(0), { ring: false, arrow: false, right: null, left: null, panel: null })
  assert.deepEqual(forward.get(20), { ring: false, arrow: false, right: null, left: null, panel: null }, '低于底距不画圆环与箭头')
  assert.equal(forward.get(56).ring, true)
  assert.equal(forward.get(56).right, 'rotate(180deg)', 'dy=56 圆环按几何比例画半圆')
  assert.equal(forward.get(56).left, 'rotate(0deg)')
  assert.equal(forward.get(56).arrow, false)
  assert.equal(forward.get(56).panel.opacity, '0.0173', '过 4% 安全区即开始极慢暗示渐显')
  assert.equal(forward.get(56).panel.transform, 'scale(1)')
  assert.equal(forward.get(84).right, 'rotate(0deg)', '满圆 360°')
  assert.equal(forward.get(84).arrow, false)
  assert.equal(forward.get(84).panel.opacity, '0.036')
  assert.equal(forward.get(100).panel.opacity, '0.0467')
  assert.equal(forward.get(120).panel.opacity, '0.06')
  assert.equal(forward.get(139).ring, true)
  assert.equal(forward.get(139).right, 'rotate(0deg)')
  assert.equal(forward.get(139).arrow, false, '未达二楼阈值保持满圆')
  assert.equal(forward.get(139).panel.opacity, '0.0727')
  assert.equal(forward.get(139).panel.transform, 'scale(1)')
  assert.equal(forward.get(140).ring, false, '达二楼阈值直切箭头、圆环立即退场')
  assert.equal(forward.get(140).arrow, true)
  assert.equal(forward.get(140).right, null)
  assert.equal(forward.get(140).panel.opacity, '0.0733')
  assert.equal(forward.get(140).panel.transform, 'scale(1)')
  const arrowNode = entry.container.querySelector('.mptk-wave__arrow')
  assert.equal(arrowNode?.querySelectorAll('.mptk-kit-second-floor__guide-chevron').length, 2, '手动下拉与引导共用细双下尖角')

  const reverse = []
  moveTo(entry, 139)
  assert.equal(snapshot().ring, true, '回拉 1px 立即从箭头切回满圆')
  assert.equal(snapshot().arrow, false)
  reverse.push([139, snapshot()])
  for (const dy of [120, 100, 84, 56, 20, 0]) {
    moveTo(entry, dy)
    reverse.push([dy, snapshot()])
  }
  for (const [dy, state] of reverse) {
    assert.deepEqual(state, forward.get(dy), `dy=${dy} 回拉快照必须与下拉完全对称`)
  }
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
  assert.deepEqual(motionOf(entry.container).thresholds, [64])
  assert.equal(entry.container.querySelector('.mptk-kit-pull-refresh')?.style.height, '64px')

  // 安全底边距内（restHeight=64, size=30 => bottomClearance=17）不挂圆环
  moveTo(entry, 12)
  assert.equal(entry.container.querySelector('.mptk-wave__bleed'), null, '不再渲染 1600px bleed 双层画布')
  assert.equal(motionOf(entry.container).backdropBackground, 'var(--mptk-surface-base)', '默认露出区走语义页面底色 token')
  assert.ok((entry.container.querySelector('.mptk-wave__svg')) !== null)
  assert.equal((entry.container.querySelector('.mptk-wave__backing')) === null, true, '纯刷新不渲染二楼专用波浪垫底')
  assert.equal((entry.container.querySelector('.mptk-wave__ring')) === null, true)

  // 到阈值挂纯 CSS 双半圆圆环（无 Canvas）
  moveTo(entry, 64)
  assert.ok((entry.container.querySelector('.mptk-wave__ring')) !== null)
  assert.equal((entry.container.querySelector('.mptk-wave__canvas')) === null, true)

  // 刷新走生命周期 onRefresh，无需在 KitPage 上显式传 onRefresh
  await React.act(async () => {
    motionOf(entry.container).onSettle({ detail: { value: 64, progress: 1, cancelled: false } })
    await flush()
  })
  assert.equal(lifecycleRefreshCalls, 1)
  entry.unmount()

  // 单页只覆盖 background 横向渐变，其余继续吃全局 pulling / offsetY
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
  moveTo(entry2, 64)
  assert.match(motionOf(entry2.container).backdropBackground, /^linear-gradient\(90deg, #2b5876 0%, #4e4376 100%\)$/)
  assert.equal(motionOf(entry2.container).backdropBackgroundSize, '100% 100%', '横向渐变铺满露出区')
  assert.match(entry2.container.querySelector('.mptk-wave__svg--inverted')?.style.backgroundImage ?? '', /%23f2f3f5/, '横向渐变不取末色作唇边，回落语义页面底色')
  assert.ok((entry2.container.querySelector('#global-pulling')) !== null, '单页覆写 background 后仍继承全局 pulling 槽位')
  assert.equal(entry2.container.querySelector('.mptk-wave__slot')?.style.bottom, '-6px')
  entry2.unmount()

  // content 槽位可完全接管下拉/刷新节点
  const entry3 = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      content: (s) => h('span', { id: 'custom-slot' }, `${s.status}:${Math.round(s.progress * 100)}`),
    },
  }, '内容'))
  moveTo(entry3, 64)
  assert.equal(entry3.container.querySelector('#custom-slot')?.textContent, 'ready:100')
  entry3.unmount()

  // 刷新结束回缩窗口（380ms）保持平底 + 保留转圈一体上滑收回，不被第 0ms 复位打回波浪
  let finishRefresh
  const entry4 = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 84,
      onRefresh: () => new Promise((resolve) => { finishRefresh = resolve }),
    },
  }, '内容'))
  moveTo(entry4, 84)
  settle(entry4)
  assert.ok((entry4.container.querySelector('.mptk-wave__svg--spring')) !== null, '刷新中播放压平关键帧')
  assert.equal(entry4.container.querySelector('.mptk-wave__bleed'), null, '刷新中不再渲染 bleed')
  await React.act(async () => { finishRefresh(); await Promise.resolve(); await Promise.resolve() })
  assert.ok((entry4.container.querySelector('.mptk-wave__svg--flat')) !== null, '刷新结束回缩期间保持平底')
  assert.ok((entry4.container.querySelector('.mptk-kit-pull-refresh--active')) !== null, '回缩期指示器槽保持激活')
  assert.ok((entry4.container.querySelector('.mptk-wave__ring--spin')) !== null, '回缩期间保留圆环随色块与页面一起上滑收回')
  await wait(420)
  assert.equal((entry4.container.querySelector('.mptk-wave__svg--flat')) === null, true, '回缩窗口结束后解除平底锁定')
  moveTo(entry4, 60)
  assert.ok((entry4.container.querySelector('.mptk-wave__svg')) !== null, '下次下拉正常渲染波浪')
  assert.equal((entry4.container.querySelector('.mptk-wave__svg--flat')) === null, true, '下次下拉不再锁定平底')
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

test('secondFloor.hideNavBar 开关：默认 false 不收起、仅刷新生效、无顶部区等价', async () => {
  globalThis.__mptkHeaderHeight = 80
  globalThis.__mptkScrollHeight = 640
  const navBar = { title: '首页' }
  const secondFloor = { threshold: 140, content: (state) => h('span', { id: 'sf' }, state.status) }

  // 1) 默认 fixed：顶部区不动，preview-stage 从顶部区下沿拉出。
  let entry = mount(h(KitPage, {
    scroll: true, navBar, header: h('div', { id: 'fixed-h' }), secondFloor,
  }, '内容'))
  viewport(entry, 640)
  assert.equal(motionOf(entry.container).headerOffsetMode, 'none')
  assert.equal(motionOf(entry.container).headerHeight, 80)
  assert.equal(motionOf(entry.container).headerCollapsed, false)
  assert.equal(motionOf(entry.container).backdropBackground, 'var(--mptk-surface-1)', 'fixed 下拉上方有导航栏，波浪取导航栏底色')
  moveTo(entry, 40)
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.top, '80px')
  entry.unmount()

  // 2) 仅 pullDownRefresh（无 secondFloor）：普通刷新不收起顶部区，waves 取导航栏底色。
  entry = mount(h(KitPage, {
    scroll: true,
    navBar,
    pullDownRefresh: { threshold: 45, onRefresh: () => {} },
  }, '内容'))
  assert.equal(motionOf(entry.container).headerOffsetMode, 'none')
  moveTo(entry, 45)
  settle(entry)
  await flush()
  assert.equal(motionOf(entry.container).headerCollapsed, false)
  assert.equal(motionOf(entry.container).backdropBackground, 'var(--mptk-surface-1)', '下拉阶段上方有导航栏，露出区取导航栏底色')
  assert.match(entry.container.querySelector('.mptk-wave__svg--inverted')?.style.backgroundImage ?? '', /%23f2f3f5/, '波浪唇边色回落语义页面底色')
  entry.unmount()

  // 2b) secondFloor.hideNavBar + 仅触发普通刷新：未进二楼绝不收起顶部区。
  entry = mount(h(KitPage, {
    scroll: true,
    navBar,
    pullDownRefresh: { threshold: 45, onRefresh: () => {} },
    secondFloor: { threshold: 140, hideNavBar: true, content: '二楼' },
  }, '内容'))
  assert.equal(motionOf(entry.container).headerOffsetMode, 'collapse')
  moveTo(entry, 45)
  settle(entry)
  await flush()
  await wait(300)
  assert.equal(motionOf(entry.container).headerCollapsed, false, '未达二楼线松手刷新时顶部区绝不收起')
  entry.unmount()

  // 3) 无顶部固定区时两种模式等价，零额外开销。
  globalThis.__mptkHeaderHeight = undefined
  entry = mount(h(KitPage, { scroll: true, secondFloor: { hideNavBar: true, content: '二楼' } }, '内容'))
  assert.equal(motionOf(entry.container).headerOffsetMode, 'none')
  assert.equal(motionOf(entry.container).headerHeight, 0)
  assert.equal((entry.container.querySelector('[slot="header"]')) === null, true)
  entry.unmount()
})

test('二楼 full 高度按模式适配：fixed 扣顶部区、collapse 占满整屏，关闭按钮不越界', () => {
  globalThis.__mptkHeaderHeight = 80
  globalThis.__mptkScrollHeight = 640
  // fixed + 顶部区：展开高度 = 视口 640 − 顶部区 80 = 560，顶边 80，底边恰好落在屏幕底沿。
  const fixedEntry = mount(h(KitPage, {
    scroll: true,
    navBar: { title: '首页' },
    secondFloor: { mode: 'full', threshold: 140, content: '二楼' },
  }, '一楼'))
  viewport(fixedEntry, 640)
  moveTo(fixedEntry, 140)
  settle(fixedEntry)
  assert.equal(motionOf(fixedEntry.container).activeSnap, 560)
  const fixedStage = fixedEntry.container.querySelector('.mptk-kit-second-floor__preview-stage')
  assert.equal(fixedStage?.style.top, '80px')
  assert.equal(fixedStage?.style.height, '560px', '承载台高度扣除顶部区')
  assert.equal(viewPropsByClass('mptk-kit-second-floor').style.height, '560px', '二楼面板与内滚区同高，关闭按钮底边在屏内')
  assert.ok((fixedEntry.container.querySelector('.mptk-kit-second-floor__handle')) !== null, 'fixed 展开保留关闭按钮')
  assert.ok((innerScrollProps().className.includes('mptk-kit-second-floor__scroll')), '内层滚动区随面板高度适配')
  fixedEntry.unmount()

  // collapse + 顶部区：顶边收到 0，高度 = 整屏 640。
  const collapseEntry = mount(h(KitPage, {
    scroll: true,
    navBar: { title: '首页' },
    secondFloor: { mode: 'full', threshold: 140, hideNavBar: true, content: '二楼' },
  }, '一楼'))
  viewport(collapseEntry, 640)
  moveTo(collapseEntry, 140)
  settle(collapseEntry)
  assert.equal(motionOf(collapseEntry.container).activeSnap, 560)
  assert.equal(collapseEntry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.top, '', '顶边收到 y=0')
  assert.equal(collapseEntry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.height, '640px')
  assert.equal(viewPropsByClass('mptk-kit-second-floor').style.height, '640px')
  collapseEntry.unmount()
})

test('secondFloor.hideNavBar: true 进二楼整条收起顶部区、背景过渡 y=0，关闭原样倒带', async () => {
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32 } })
  globalThis.__mptkHeaderHeight = 80
  globalThis.__mptkScrollHeight = 640
  let captured = null
  let closeFromOpen = null
  const entry = mount(h(KitPage, {
    scroll: true,
    navBar: { title: '首页' },
    header: h('div', { id: 'h' }),
    secondFloor: {
      mode: 'full',
      threshold: 140,
      hideNavBar: true,
      content: (state) => { captured = state; return h('span', null, '二楼') },
      onOpen: (ctx) => { closeFromOpen = ctx.close },
    },
  }, '一楼'))
  viewport(entry, 640)
  assert.equal(motionOf(entry.container).headerOffsetMode, 'collapse')
  assert.equal(motionOf(entry.container).headerHeight, 80)
  assert.equal(motionOf(entry.container).headerCollapsed, false)
  assert.equal(motionOf(entry.container).backdropBackground, 'var(--mptk-surface-1)', 'collapse 下拉阶段上方仍有导航栏')

  moveTo(entry, 40)
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.top, '80px', '下拉阶段同 fixed，从顶部区下沿拉出')
  assert.equal(captured.navBarCollapsed, false)
  assert.equal(captured.statusBarHeight, 20)
  assert.deepEqual(captured.menuButton, { top: 30, height: 32 })

  moveTo(entry, 140)
  settle(entry)
  assert.equal(motionOf(entry.container).headerCollapsed, true, '展开二楼时顶部区整条收起')
  assert.equal(motionOf(entry.container).activeSnap, 560, '一楼从顶部区下沿滑出屏幕底沿')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.top, '', '二楼顶边过渡到 y=0')
  assert.equal(viewPropsByClass('mptk-kit-second-floor').style.height, '640px', 'collapse 展开占满整屏')
  assert.equal(captured.navBarCollapsed, true)
  assert.equal(captured.hideNavBar, true)
  assert.equal(captured.topAreaHeight, 80)

  React.act(() => { closeFromOpen() })
  assert.equal(motionOf(entry.container).headerCollapsed, false, '关闭时顶部区同步下滑复原')
  assert.equal(motionOf(entry.container).activeSnap, 0)
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.top, '80px', '关闭时承载台顶边原样倒带回顶部区下沿')
  assert.equal(viewPropsByClass('mptk-kit-second-floor__preview-stage--closing').className.includes('mptk-kit-second-floor__preview-stage--closing'), true)
  await wait(340)
  entry.unmount()

  // panel 模式 collapse 与 fixed 的让位高度和遮罩起点。
  const panelCollapse = mount(h(KitPage, {
    scroll: true,
    navBar: { title: '首页' },
    secondFloor: { mode: 'panel', height: '260px', threshold: 140, hideNavBar: true, content: '二楼' },
  }, '一楼'))
  viewport(panelCollapse, 640)
  moveTo(panelCollapse, 140)
  settle(panelCollapse)
  assert.equal(motionOf(panelCollapse.container).activeSnap, 180, 'panel collapse 一楼顶边对齐面板底边')
  assert.equal(panelCollapse.container.querySelector('.mptk-kit-page__floor-shield')?.style.top, '260px')
  assert.equal(panelCollapse.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.top, '')
  panelCollapse.unmount()

  let panelClosed = 0
  const panelFixed = mount(h(KitPage, {
    scroll: true,
    navBar: { title: '首页' },
    secondFloor: {
      mode: 'panel',
      height: '260px',
      threshold: 140,
      content: '二楼',
      onClose: () => { panelClosed += 1 },
    },
  }, '一楼'))
  viewport(panelFixed, 640)
  moveTo(panelFixed, 140)
  settle(panelFixed)
  assert.equal(motionOf(panelFixed.container).activeSnap, 260, 'panel fixed 面板位于顶部区下方')
  const shield = panelFixed.container.querySelector('.mptk-kit-page__floor-shield')
  assert.equal(shield?.style.top, '340px', '遮罩从顶部区下沿 + 面板高度起')
  assert.equal(shield?.style.height, '300px', '遮罩给确定 px 高度盖满面板下方到屏幕底边')
  assert.equal(panelFixed.container.querySelector('.mptk-kit-second-floor__preview-stage')?.style.top, '80px')
  React.act(() => { viewPropsByClass('mptk-kit-page__floor-shield').onClick() })
  assert.equal(panelClosed, 1, '点击面板下方遮罩关闭二楼回到一楼')
  assert.equal(motionOf(panelFixed.container).activeSnap, 0)
  assert.equal((panelFixed.container.querySelector('.mptk-kit-page__floor-shield')) === null, true)
  await wait(340)
  assert.equal((panelFixed.container.querySelector('.mptk-kit-second-floor')) === null, true)
  panelFixed.unmount()
})

function createGuideHandle(overrides = {}) {
  return {
    check: overrides.check ?? (async () => ({ allowed: true, reason: null, record: {} })),
    markShown: overrides.markShown ?? (async () => ({})),
    markCompleted: overrides.markCompleted ?? (async () => ({})),
    markDismissed: overrides.markDismissed ?? (async () => ({})),
    getRecord: overrides.getRecord ?? (async () => null),
    reset: overrides.reset ?? (async () => {}),
  }
}

function fireHideHooks() {
  React.act(() => {
    for (const callback of [...(globalThis.__mptkScrollHooks ?? [])]) {
      if (callback.__mptkHook === 'useDidHide') callback()
    }
  })
}

function fireShowHooks() {
  React.act(() => {
    for (const callback of [...(globalThis.__mptkScrollHooks ?? [])]) {
      if (callback.__mptkHook === 'useDidShow') callback()
    }
  })
}

test('secondFloor.guide 纯函数：默认值 1/3 屏高 / 300ms / 2000ms、非法回退、百分比按视口高度解析', () => {
  assert.equal(resolveSecondFloorGuideDelayMs(undefined), 300)
  assert.equal(resolveSecondFloorGuideDelayMs(0), 0)
  assert.equal(resolveSecondFloorGuideDelayMs(120), 120)
  assert.equal(resolveSecondFloorGuideDelayMs(Number.NaN), 300)
  assert.equal(resolveSecondFloorGuideDelayMs(-1), 300)
  assert.equal(resolveSecondFloorGuideDelayMs(Number.POSITIVE_INFINITY), 300)

  assert.equal(resolveSecondFloorGuideStepDuration(undefined), 2000)
  assert.equal(resolveSecondFloorGuideStepDuration(0), 0)
  assert.equal(resolveSecondFloorGuideStepDuration(50), 50)
  assert.equal(resolveSecondFloorGuideStepDuration(Number.NaN), 2000)
  assert.equal(resolveSecondFloorGuideStepDuration(-5), 2000)

  assert.equal(resolveSecondFloorGuidePeekOffsetPx(undefined, 640), 211)
  assert.equal(resolveSecondFloorGuidePeekOffsetPx(undefined, 750), 248)
  assert.equal(resolveSecondFloorGuidePeekOffsetPx(88, 640), 88)
  assert.equal(resolveSecondFloorGuidePeekOffsetPx('88px', 640), 88)
  assert.equal(resolveSecondFloorGuidePeekOffsetPx('18%', 640), 115)
  assert.equal(resolveSecondFloorGuidePeekOffsetPx('20%', 750), 150)
  assert.equal(resolveSecondFloorGuidePeekOffsetPx('bad', 640), 211)
  assert.equal(resolveSecondFloorGuidePeekOffsetPx(Number.NaN, 640), 211)
})

test('secondFloor.guide 默认 undefined：零渲染、零频控读写', async () => {
  const entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: { threshold: 120, content: '二楼' },
  }, '一楼'))
  await wait(40)
  assertAbsent(entry.container, '.mptk-kit-second-floor')
  assertAbsent(entry.container, '.mptk-kit-second-floor__guide-indicator')
  assertAbsent(entry.container, '.mptk-kit-page__guide-hint')
  assert.equal(motionOf(entry.container).activeSnap, null)
  entry.unmount()
})

test('secondFloor.guide 严格时序与水滴预览：延迟 → check → 首步 markShown → 完整视觉 → 320ms 收回', async () => {
  const calls = []
  const handle = createGuideHandle({
    check: async () => { calls.push('check'); return { allowed: true, reason: null, record: {} } },
    markShown: async () => { calls.push('markShown'); return {} },
  })
  let opened = 0
  let interrupted = 0
  const entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      onOpen: () => { opened += 1 },
      guide: {
        handle,
        delayMs: 20,
        duration: 30,
        onInterrupt: () => { interrupted += 1 },
      },
    },
  }, '一楼'))
  assert.deepEqual(calls, [], 'delay 未到不调频控 check')
  assertAbsent(entry.container, '.mptk-kit-second-floor')
  await wait(30)
  assert.deepEqual(calls, ['check', 'markShown'], 'delay 后 check，真正开始露出时 markShown')
  assert.equal(motionOf(entry.container).activeSnap, Math.round((750 * 33) / 100), '默认 offset 1/3 屏高复用 activeSnap')
  const stage = entry.container.querySelector('.mptk-kit-second-floor__preview-stage')
  assert.ok(stage !== null, 'peek 渲染二楼预览层')
  assert.equal(stage.className.includes('--guide-peek'), false, '不再使用独立伪遮罩类')
  assert.ok(entry.container.querySelector('.mptk-wave__svg--inverted') !== null, '直接复用真实反转波浪与一楼同色底')
  const panel = entry.container.querySelector('.mptk-kit-second-floor')
  assert.equal(panel.style.opacity, '0.6', '引导 peek 锁定不透明度 0.6')
  assert.equal(panel.style.transform, 'scale(1)', '引导 peek 锁定 transform scale(1)')
  assertAbsent(entry.container, '.mptk-kit-second-floor__handle', '不显示关闭按钮')
  const indicator = entry.container.querySelector('.mptk-wave__slot .mptk-kit-second-floor__guide-indicator')
  assert.ok(indicator !== null, '波腹槽内渲染小灰标')
  assert.equal(indicator.querySelectorAll('.mptk-kit-second-floor__guide-chevron').length, 2, '默认细双下尖角')
  assert.equal(opened, 0, 'peek 不触发 onOpen')
  assert.equal(interrupted, 0)
  await wait(40)
  assert.equal(motionOf(entry.container).activeSnap, 0, 'duration 到期后 activeSnap 归 0 播放收回')
  assert.ok(entry.container.querySelector('.mptk-kit-second-floor') !== null, '收回 320ms 期间仍保持预览')
  await wait(340)
  assert.equal(motionOf(entry.container).activeSnap, null)
  assertAbsent(entry.container, '.mptk-kit-second-floor', '收回完成卸载预览层')
  assertAbsent(entry.container, '.mptk-kit-second-floor__guide-indicator')
  assert.equal(calls.filter((name) => name === 'markShown').length, 1, 'markShown 只调一次')
  assert.equal(interrupted, 0)
  entry.unmount()
})

test('secondFloor.guide 频控不允许：静默不播放、不 markShown', async () => {
  const calls = []
  const handle = createGuideHandle({
    check: async () => { calls.push('check'); return { allowed: false, reason: 'max-count', record: {} } },
    markShown: async () => { calls.push('markShown'); return {} },
  })
  const entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: { handle, delayMs: 0, duration: 100 },
    },
  }, '一楼'))
  await wait(30)
  assert.deepEqual(calls, ['check'])
  assert.equal(motionOf(entry.container).activeSnap, null)
  assertAbsent(entry.container, '.mptk-kit-second-floor')
  entry.unmount()
})

test('secondFloor.guide 点按不误废延迟引导；滚动 / 短下拉平滑收回 snap=0，额外下拉 ≥8px 交还控制权', async () => {
  const delayCalls = []
  const tapEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle({
          check: async () => { delayCalls.push('check'); return { allowed: true, reason: null, record: {} } },
        }),
        delayMs: 30,
        duration: 500,
      },
    },
  }, '一楼'))
  const shellProps = reactPropsOf(tapEntry.container.querySelector('.mptk-page-shell'))
  assert.equal(shellProps.onTouchStart, undefined, '页面壳不再挂外层触摸监听避免误伤按钮')
  React.act(() => {
    const shellNode = tapEntry.container.querySelector('.mptk-page-shell')
    const touchEvent = shellNode.ownerDocument.createEvent('Event')
    touchEvent.initEvent('touchstart', true, false)
    shellNode.dispatchEvent(touchEvent)
  })
  await wait(50)
  assert.deepEqual(delayCalls, ['check'], '轻点普通触摸不取消 delay 阶段引导')
  assert.equal(motionOf(tapEntry.container).activeSnap, Math.round((750 * 33) / 100))
  tapEntry.unmount()

  const scrollInterrupts = []
  const scrollEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle(),
        delayMs: 0,
        offset: 120,
        duration: 500,
        onInterrupt: (reason) => { scrollInterrupts.push(reason) },
      },
    },
  }, '一楼'))
  await wait(20)
  assert.equal(motionOf(scrollEntry.container).activeSnap, 120)
  fireMotion(scrollEntry, 'onScroll', { scrollTop: 12 })
  assert.equal(motionOf(scrollEntry.container).activeSnap, 0, '滚动打断平滑收回：snap 归 0 不闪空')
  assert.ok(scrollEntry.container.querySelector('.mptk-kit-second-floor') !== null, '320ms 收回期保持预览与内容')
  assert.ok(scrollEntry.container.querySelector('.mptk-kit-second-floor__guide-indicator') !== null, '收回期保留 peekHeight 与引导视觉，不闪空')
  assert.deepEqual(scrollInterrupts, ['scroll'])
  await wait(340)
  assert.equal(motionOf(scrollEntry.container).activeSnap, null, '收回结束后归 idle')
  assertAbsent(scrollEntry.container, '.mptk-kit-second-floor')
  scrollEntry.unmount()

  const pullInterrupts = []
  const pullEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle(),
        delayMs: 0,
        offset: 120,
        duration: 500,
        onInterrupt: (reason) => { pullInterrupts.push(reason) },
      },
    },
  }, '一楼'))
  await wait(20)
  assert.equal(motionOf(pullEntry.container).activeSnap, 120)
  moveTo(pullEntry, 30)
  assert.equal(motionOf(pullEntry.container).activeSnap, 120, '额外下拉未超 8px slop 不交还控制权')
  assert.deepEqual(pullInterrupts, [])
  settle(pullEntry)
  assert.equal(motionOf(pullEntry.container).activeSnap, 0, '松手未继续下拉走 dismiss 平滑收回')
  assert.deepEqual(pullInterrupts, ['touch'])
  await wait(340)
  assert.equal(motionOf(pullEntry.container).activeSnap, null)
  assertAbsent(pullEntry.container, '.mptk-kit-second-floor')
  pullEntry.unmount()

  const handoffInterrupts = []
  const handoffEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle(),
        delayMs: 0,
        offset: 120,
        duration: 500,
        onInterrupt: (reason) => { handoffInterrupts.push(reason) },
      },
    },
  }, '一楼'))
  await wait(20)
  moveTo(handoffEntry, 128)
  assert.equal(motionOf(handoffEntry.container).activeSnap, null, '额外下拉 ≥8px 立即 releaseForPull 交还 snap=null')
  assert.deepEqual(handoffInterrupts, ['touch'])
  handoffEntry.unmount()
})

test('secondFloor.guide 收回期间用户主动下拉：额外下拉 ≥8px 清掉收回定时器并归 null，不抢手指', async () => {
  const interrupts = []
  const entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle(),
        delayMs: 0,
        offset: 120,
        duration: 30,
        onInterrupt: (reason) => { interrupts.push(reason) },
      },
    },
  }, '一楼'))
  await wait(20)
  assert.equal(motionOf(entry.container).activeSnap, 120)
  await wait(40)
  assert.equal(motionOf(entry.container).activeSnap, 0, '到期进入 320ms 收回阶段')
  moveTo(entry, 48)
  assert.equal(motionOf(entry.container).activeSnap, 0, '未超收回手势 8px slop 不抢收回')
  moveTo(entry, 56)
  assert.equal(motionOf(entry.container).activeSnap, null, '额外下拉 ≥8px 清掉收回并让出 activeSnap')
  assert.deepEqual(interrupts, ['touch'])
  await wait(340)
  assert.equal(motionOf(entry.container).activeSnap, null, '旧收回定时器已清理不再抢回控制权')
  assert.equal(interrupts.length, 1)
  entry.unmount()
})

test('secondFloor.guide 页面隐藏与卸载：hide 回调 hide，delay 期隐藏不计次且 show 可重播，unmount 不回调', async () => {
  const hideCalls = []
  const hideInterrupts = []
  const hideEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle({
          check: async () => { hideCalls.push('check'); return { allowed: true, reason: null, record: {} } },
        }),
        delayMs: 20,
        duration: 500,
        onInterrupt: (reason) => { hideInterrupts.push(reason) },
      },
    },
  }, '一楼'))
  await wait(5)
  fireHideHooks()
  await wait(40)
  assert.deepEqual(hideCalls, [], 'delay 期隐藏放弃且不访问频控不计次')
  assert.deepEqual(hideInterrupts, [], 'delay 期放弃不回调 onInterrupt')
  fireShowHooks()
  await wait(40)
  assert.deepEqual(hideCalls, ['check'], '重新显示后可再次进入频控与播放')
  assert.equal(motionOf(hideEntry.container).activeSnap, 248)
  fireHideHooks()
  assert.equal(motionOf(hideEntry.container).activeSnap, null)
  assert.deepEqual(hideInterrupts, ['hide'])
  hideEntry.unmount()

  const unmountInterrupts = []
  const unmountEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle(),
        delayMs: 0,
        duration: 500,
        onInterrupt: (reason) => { unmountInterrupts.push(reason) },
      },
    },
  }, '一楼'))
  await wait(20)
  assert.equal(motionOf(unmountEntry.container).activeSnap, 248)
  unmountEntry.unmount()
  assert.deepEqual(unmountInterrupts, [], 'unmount 清理 timer 且不回调 onInterrupt')
})

test('secondFloor.guide stopOnOpen：延迟未播也 markCompleted；stopOnOpen=false 不 markCompleted', async () => {
  const completed = []
  const interrupts = []
  const delayOpenEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 120,
      content: '二楼',
      guide: {
        handle: createGuideHandle({
          markCompleted: async () => { completed.push('completed'); return {} },
        }),
        delayMs: 500,
        onInterrupt: (reason) => { interrupts.push(reason) },
      },
    },
  }, '一楼'))
  moveTo(delayOpenEntry, 130)
  settle(delayOpenEntry)
  await wait(20)
  assert.deepEqual(completed, ['completed'], '延迟期用户自己拉进二楼也 markCompleted')
  assert.deepEqual(interrupts, [], 'stopOnOpen 默认 true 取消引导不回调 onInterrupt')
  delayOpenEntry.unmount()

  let secondCompleted = 0
  const secondInterrupts = []
  const secondEntry = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 120,
      content: '二楼',
      guide: {
        handle: createGuideHandle({
          markCompleted: async () => { secondCompleted += 1; return {} },
        }),
        delayMs: 0,
        duration: 500,
        stopOnOpen: false,
        onInterrupt: (reason) => { secondInterrupts.push(reason) },
      },
    },
  }, '一楼'))
  await wait(20)
  assert.equal(motionOf(secondEntry.container).activeSnap, 248)
  moveTo(secondEntry, 300)
  settle(secondEntry)
  await wait(20)
  assert.equal(secondCompleted, 0, 'stopOnOpen=false 不 markCompleted')
  assert.deepEqual(secondInterrupts, ['open'], 'stopOnOpen=false 真正拉进二楼按 open 中断回调')
  secondEntry.unmount()
})

test('secondFloor.guide 指示器变体与波浪复用：indicator=false / 自定义节点 / 手动下拉复用双尖角', async () => {
  const noIndicator = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: { handle: createGuideHandle(), delayMs: 0, duration: 500, indicator: false },
    },
  }, '一楼'))
  await wait(20)
  assert.equal(motionOf(noIndicator.container).activeSnap, Math.round((750 * 33) / 100))
  assert.ok(noIndicator.container.querySelector('.mptk-wave__svg--inverted') !== null, '隐藏指示器时仍保留真实反转波浪')
  assertAbsent(noIndicator.container, '.mptk-kit-second-floor__guide-indicator', 'indicator=false 不渲染默认尖角')
  noIndicator.unmount()

  const custom = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: createGuideHandle(),
        delayMs: 0,
        duration: 500,
        indicator: h('span', { id: 'custom-guide-indicator' }, '自定指示'),
      },
    },
  }, '一楼'))
  await wait(20)
  const indicator = custom.container.querySelector('.mptk-wave__slot .mptk-kit-second-floor__guide-indicator')
  assert.ok(Boolean(indicator?.querySelector('#custom-guide-indicator')), '自定义 indicator 节点替换默认尖角')
  assert.equal(indicator?.querySelectorAll('.mptk-kit-second-floor__guide-chevron').length, 0, '不叠加默认双尖角')
  assert.ok(custom.container.querySelector('.mptk-wave__svg--inverted') !== null)
  custom.unmount()

  const manual = mount(h(KitPage, {
    scroll: true,
    secondFloor: { threshold: 150, content: '二楼' },
  }, '一楼'))
  moveTo(manual, 90)
  const manualStage = manual.container.querySelector('.mptk-kit-second-floor__preview-stage')
  assert.ok(manualStage, '手动下拉仍渲染既有预览层')
  const manualIndicator = manual.container.querySelector('.mptk-kit-second-floor__guide-indicator')
  assert.equal(manualIndicator?.querySelectorAll('.mptk-kit-second-floor__guide-chevron').length, 2, '手动下拉与引导共用细双下尖角，不串引导自定义节点')
  assertAbsent(manual.container, '#custom-guide-indicator', '手动跟手预览不串引导自定义节点')
  assert.equal(motionOf(manual.container).activeSnap, null)
  manual.unmount()
})

test('secondFloor.guide 空 id 无 handle：console.warn 并静默跳过，不抛错阻断渲染', async () => {
  const originalWarn = console.warn
  const warnings = []
  console.warn = (...args) => { warnings.push(args.map(String).join(' ')) }
  try {
    let entry
    assert.doesNotThrow(() => {
      entry = mount(h(KitPage, {
        scroll: true,
        secondFloor: {
          threshold: 150,
          content: '二楼',
          guide: { id: '', delayMs: 0, duration: 100 },
        },
      }, '一楼渲染保持'))
    })
    assert.ok(entry.container.textContent.includes('一楼渲染保持'))
    await wait(30)
    assertAbsent(entry.container, '.mptk-kit-second-floor')
    assert.equal(motionOf(entry.container).activeSnap, null)
    assert.ok(warnings.some((line) => /secondFloor\.guide/.test(line) && /id/.test(line) && /handle/.test(line)))
    entry.unmount()
  } finally {
    console.warn = originalWarn
  }
})

test('secondFloor.guide 频控集成：内联 id/rule/store 与 hooks，完成即止后重进被拦；scope=always 可重播', async () => {
  const data = new Map()
  const store = {
    get: (key) => data.get(key) ?? null,
    set: (key, record) => { data.set(key, record) },
    remove: (key) => { data.delete(key) },
  }
  const events = []
  const createPage = (entryCount) => h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 120,
      content: '二楼',
      guide: {
        id: 'guide-int-v2',
        rule: { maxCount: 1 },
        store,
        delayMs: 0,
        duration: 80,
        shouldShow: () => { events.push('shouldShow'); return true },
        onShown: () => { events.push(`onShown:${entryCount}`) },
        onComplete: () => { events.push(`onComplete:${entryCount}`) },
        onSkip: (info) => { events.push(`onSkip:${entryCount}:${info?.reason ?? ''}`) },
      },
    },
  }, '一楼')
  const first = mount(createPage(1))
  await wait(20)
  assert.equal(motionOf(first.container).activeSnap, 248)
  assert.deepEqual(events, ['shouldShow', 'onShown:1'])
  moveTo(first, 300)
  settle(first)
  await wait(10)
  assert.ok(events.includes('onComplete:1'), '超过引导起始位移 + 40px 且过二楼阈值拉进二楼触发 onComplete')
  first.unmount()

  const second = mount(createPage(2))
  await wait(30)
  assert.equal(motionOf(second.container).activeSnap, null, 'maxCount 用尽不再播放')
  assert.equal(events.filter((name) => name.startsWith('onShown:')).length, 1)
  assert.ok(events.some((name) => name.startsWith('onSkip:2')))
  second.unmount()

  const alwaysChecks = []
  const alwaysHandle = createGuideHandle({
    check: async () => { alwaysChecks.push('check'); return { allowed: true, reason: null, record: {} } },
    markShown: async () => { alwaysChecks.push('markShown'); return {} },
  })
  const always = mount(h(KitPage, {
    scroll: true,
    secondFloor: {
      threshold: 150,
      content: '二楼',
      guide: {
        handle: alwaysHandle,
        delayMs: 0,
        duration: 30,
      },
    },
  }, '一楼'))
  await wait(20)
  assert.equal(motionOf(always.container).activeSnap, 248)
  fireShowHooks()
  await wait(10)
  assert.deepEqual(alwaysChecks, ['check', 'markShown'], '首帧挂载周期内 show 不重复 arm')
  await wait(360)
  assert.equal(motionOf(always.container).activeSnap, null)
  fireShowHooks()
  await wait(20)
  assert.equal(motionOf(always.container).activeSnap, 248, '周期结束后再次进入页面重新 arm 播放')
  assert.deepEqual(alwaysChecks, ['check', 'markShown', 'check', 'markShown'])
  always.unmount()
})

test('secondFloor.guide peek 透明热区：导航栏不被屏蔽，点击 / 下滑 ≥30px 展开二楼，上滑 ≥30px 平滑收回', async () => {
  assert.doesNotMatch(
    read('scripts/plugin/native/components/motion-scroll/index.wxml'),
    /id="mptk-header"[^>]*mptk-motion-scroll__passive/,
    '导航栏不再挂 passive 屏蔽点击',
  )
  globalThis.__mptkHeaderHeight = 80
  const createEntry = (onOpen, onInterrupt) => mount(h(KitPage, {
    scroll: true,
    navBar: { title: '标题' },
    secondFloor: {
      threshold: 150,
      content: '二楼',
      onOpen,
      guide: { handle: createGuideHandle(), delayMs: 0, duration: 500, onInterrupt },
    },
  }, '一楼'))

  const interrupts = []
  const entry = createEntry(() => {}, (reason) => { interrupts.push(reason) })
  await wait(20)
  const shield = entry.container.querySelector('.mptk-kit-page__floor-shield')
  assert.ok(shield !== null, 'peek 期挂透明热区承接二楼露出区的点击与滑动')
  assert.equal(shield.style.top, '80px', '热区顶边贴顶部区下沿')
  assert.equal(shield.style.height, '248px', '热区高度等于引导 peek 高度')
  const shieldProps = reactPropsOf(shield)
  assert.equal(typeof shieldProps.onClick, 'function')
  React.act(() => { shieldProps.onTouchStart({ touches: [{ clientY: 140 }] }) })
  React.act(() => { shieldProps.onTouchEnd({ changedTouches: [{ clientY: 100 }] }) })
  assert.equal(motionOf(entry.container).activeSnap, 0, '上滑 ≥30px 走 dismiss 平滑收回，snap 归 0')
  assert.deepEqual(interrupts, ['touch'], '上滑收回回调 touch 中断')
  assert.ok(entry.container.querySelector('.mptk-kit-second-floor') !== null, '收回期间保持预览与内容不闪空')
  await wait(340)
  assert.equal(motionOf(entry.container).activeSnap, null)
  assertAbsent(entry.container, '.mptk-kit-page__floor-shield', '收回结束后撤掉热区')
  entry.unmount()

  const clicked = []
  const clickEntry = createEntry(() => { clicked.push('open') }, () => {})
  await wait(20)
  React.act(() => { reactPropsOf(clickEntry.container.querySelector('.mptk-kit-page__floor-shield')).onClick() })
  assert.deepEqual(clicked, ['open'], '点击热区直接展开二楼')
  clickEntry.unmount()

  const swiped = []
  const swipeEntry = createEntry(() => { swiped.push('open') }, () => {})
  await wait(20)
  const swipeProps = reactPropsOf(swipeEntry.container.querySelector('.mptk-kit-page__floor-shield'))
  React.act(() => { swipeProps.onTouchStart({ touches: [{ clientY: 100 }] }) })
  React.act(() => { swipeProps.onTouchEnd({ changedTouches: [{ clientY: 140 }] }) })
  assert.deepEqual(swiped, ['open'], '下滑 ≥30px 直接展开二楼')
  swipeEntry.unmount()
})

test('三层覆盖：页面 > 应用级策略 > runtime，嵌套逐键合并与全量槽位解析', async () => {
  const {
    mergePullDownRefreshPolicy,
    resolveBackgroundCss,
    resolveThemedColor,
  } = await import('../dist/kit-page/pull-down-policy.js')
  const {
    mergeSecondFloorPolicy,
    mergeSecondFloorGuideOptions,
    resolveSecondFloorCloseButton,
    resolveSecondFloorPanelRadius,
    resolveSecondFloorPreviewConfig,
    isZeroSecondFloorRadius,
  } = await import('../dist/kit-page/second-floor-policy.js')
  const { resolveTwoLevelStage } = await import('../dist/kit-page/second-floor.js')

  const pull = mergePullDownRefreshPolicy(
    { wave: { height: 120 }, transition: { retractMs: 400 }, ring: { color: 'page' } },
    { threshold: 160, wave: { visible: false }, ring: { color: 'global', size: 32 }, transition: { settleMs: 180 } },
    {
      threshold: 150,
      damping: 1.2,
      wave: { visible: true, height: 100 },
      ring: { size: 28, thickness: 3, color: 'runtime', startOffset: 12, spinDuration: 600 },
      transition: { settleMs: 240, retractMs: 380 },
    },
  )
  assert.equal(pull.threshold, 160)
  assert.equal(pull.damping, 1.2)
  assert.deepEqual(pull.wave, { visible: false, height: 120 })
  assert.deepEqual(pull.ring, { size: 32, thickness: 3, color: 'page', startOffset: 12, spinDuration: 600 })
  assert.deepEqual(pull.transition, { settleMs: 180, retractMs: 400 })

  const floor = mergeSecondFloorPolicy(
    { preview: { minScale: 1, start: 20 }, closeButton: { text: '页面', iconSize: 30 } },
    {
      threshold: 170,
      preview: { start: 30, hintOpacity: 0.2 },
      closeButton: { iconSize: 32, bottom: 10 },
      guide: { delayMs: 200 },
    },
    {
      threshold: 150,
      preview: { start: 24, hintEnd: '20%', minOpacity: 0.05, maxOpacity: 0.9 },
      closeButton: { iconSize: 28, bottom: null, text: '运行' },
      transition: { durationMs: 300 },
      guide: { delayMs: 300, offset: '30%' },
    },
  )
  assert.equal(floor.threshold, 170)
  assert.deepEqual(floor.preview, {
    start: 20, hintEnd: '20%', minOpacity: 0.05, hintOpacity: 0.2,
    maxOpacity: 0.9, minScale: 1,
  })
  assert.deepEqual(floor.closeButton, { iconSize: 30, bottom: 10, text: '页面' })
  assert.deepEqual(floor.transition, { durationMs: 300 })

  const resolvedPreview = resolveSecondFloorPreviewConfig(
    { start: '10%', hintEnd: 50, minOpacity: 0.1, hintOpacity: 0.2, maxOpacity: 0.8, minScale: 1, maxScale: 1, guideOpacity: 0.4 },
    800,
    200,
  )
  assert.deepEqual(resolvedPreview, {
    previewStart: 80, hintEnd: 50, minOpacity: 0.1, hintOpacity: 0.2,
    maxOpacity: 0.8, minScale: 1, maxScale: 1, guideOpacity: 0.4,
  })
  assert.equal(resolveSecondFloorPreviewStart(84, 200, 750, 50), 50, '显式起点 px 优先')
  assert.equal(resolveSecondFloorPreviewStart(84, 200, 750, '10%'), 75, '显式起点百分比按视口折算')
  assert.equal(resolveSecondFloorPreviewHintEnd(750, '30%'), 225)
  const wide = resolveSecondFloorPreview(200, 50, 200, 120, { minScale: 1, maxScale: 1 })
  assert.equal(wide.scale, 1, 'minScale=1 时缩放恒为 1（拉开即满宽）')
  assert.equal(wide.opacity, 1)

  assert.equal(resolveSecondFloorPanelRadius(0), '0rpx')
  assert.equal(isZeroSecondFloorRadius('0rpx'), true)
  assert.equal(isZeroSecondFloorRadius('0'), true)
  assert.equal(isZeroSecondFloorRadius('0px'), true)
  assert.equal(isZeroSecondFloorRadius('12rpx'), false)

  const close = resolveSecondFloorCloseButton({
    closeButton: true,
    showCloseButton: false,
    closeText: '顶层',
    runtime: { iconSize: 30, bottom: null, text: '运行' },
  })
  assert.equal(close.enabled, true)
  assert.equal(close.iconSize, 30)
  assert.equal(close.text, '顶层')
  assert.equal(resolveSecondFloorCloseButton({ closeButton: false }).enabled, false)
  const closeObject = resolveSecondFloorCloseButton({
    closeButton: { iconSize: 36, text: '自定义' },
    showCloseButton: false,
  })
  assert.equal(closeObject.enabled, false)
  assert.equal(closeObject.iconSize, 36)
  assert.equal(closeObject.text, '自定义')

  const guide = mergeSecondFloorGuideOptions(
    { id: 'p', delayMs: 500, rule: { scope: 'always' } },
    { delayMs: 200, offset: '40%', duration: 1500 },
    { delayMs: 300, offset: '33%', duration: 2000, stopOnOpen: true, rule: { count: 3 } },
  )
  assert.equal(guide.id, 'p')
  assert.equal(guide.delayMs, 500)
  assert.equal(guide.offset, '40%')
  assert.equal(guide.stopOnOpen, true)
  assert.deepEqual(guide.rule, { scope: 'always', count: 3 })

  const stage = resolveTwoLevelStage({ dy: 110, refreshThreshold: 80, twoLevelThreshold: 120, switchRange: 40 })
  assert.equal(stage.twoLevelReady, false)
  assert.equal(stage.ringOpacity, 0.25, 'switchRange 内圆环随 dy 渐隐')
  assert.equal(stage.triangleOpacity, 0.75, 'switchRange 内箭头同步渐显')
  assert.equal(stage.ringScale, 0.85)
  assert.equal(stage.triangleScale, 0.95)

  assert.equal(resolveThemedColor({ light: '#111', dark: '#222' }, true, '#fff'), '#222')
  assert.equal(resolveThemedColor(undefined, false, '#fff'), '#fff')
  assert.equal(resolveBackgroundCss({ light: '#111', dark: '#222' }, false, '#fff'), '#111')
  assert.equal(
    resolveBackgroundCss('linear-gradient(180deg, #111 0%, #222 100%)', false, '#fff'),
    'linear-gradient(180deg, #111 0%, #222 100%)',
  )
})

test('刷新全量槽位：wave 高度变量 / 隐藏形状、环形 startOffset 与 spinDuration、onStateChange 仅相位切换', async () => {
  const statuses = []
  let finishRefresh
  const entry = mount(h(KitPage, {
    scroll: true,
    pullDownRefresh: {
      threshold: 80,
      wave: { visible: false, height: 96 },
      ring: { startOffset: 10, spinDuration: 600 },
      onRefresh: () => new Promise((resolve) => { finishRefresh = resolve }),
      onStateChange: (state) => statuses.push(state.status),
    },
  }, '内容'))
  const root = entry.container.querySelector('.mptk-wave')
  assert.equal(root?.style.getPropertyValue('--mptk-wave-h'), '96rpx')
  assert.equal(root?.style.getPropertyValue('--mptk-wave-shift'), '', '已移除 bleed 位移变量')

  moveTo(entry, 5)
  assert.equal(entry.container.querySelector('.mptk-wave__ring') === null, true, 'dy 未过 ring.startOffset 不画环')
  moveTo(entry, 30)
  assert.equal((entry.container.querySelector('.mptk-wave__bleed')) === null, true, 'wave.visible=false 不渲染波浪形状')
  assert.ok((entry.container.querySelector('.mptk-wave__ring')) !== null, '过 startOffset 后画环')
  assert.deepEqual(statuses, ['pulling'])
  moveTo(entry, 40)
  assert.deepEqual(statuses, ['pulling'], '同相位 dy 变化不重复回调')
  moveTo(entry, 80)
  assert.deepEqual(statuses, ['pulling', 'ready'])

  settle(entry)
  await flush()
  assert.deepEqual(statuses, ['pulling', 'ready', 'refreshing'])
  assert.equal(entry.container.querySelector('.mptk-wave__ring--spin')?.style.animationDuration, '600ms')

  await React.act(async () => {
    finishRefresh()
    await Promise.resolve()
    await Promise.resolve()
  })
  entry.unmount()
})

test('二楼全量槽位：panelRadius=0 跳过补底、preview minScale=1、自定义关闭按钮、transition 与 onStateChange', async () => {
  const statuses = []
  const entry = mount(h(KitPage, {
    scroll: { bounces: true },
    secondFloor: {
      mode: 'panel',
      height: 460,
      threshold: 140,
      panelRadius: 0,
      preview: { minScale: 1, maxScale: 1 },
      closeButton: {
        render: (close) => h('span', { id: 'custom-close', onClick: close }, 'X'),
        iconSize: 34,
        text: '返回',
      },
      transition: { durationMs: 20, waveFlattenMs: 10 },
      onStateChange: (state) => statuses.push(state.status),
    },
  }, '内容'))
  moveTo(entry, 100)
  assert.equal(viewPropsByClass('mptk-kit-second-floor--preview').style.transform, 'scale(1)')
  assert.deepEqual(statuses, ['pulling'])
  moveTo(entry, 120)
  assert.deepEqual(statuses, ['pulling'])
  moveTo(entry, 140)
  assert.deepEqual(statuses, ['pulling', 'ready'])

  settle(entry)
  await flush()
  assert.deepEqual(statuses, ['pulling', 'ready', 'open'])
  const panelStyle = viewPropsByClass('mptk-kit-second-floor').style
  assert.equal(panelStyle.borderBottomLeftRadius, '0rpx', 'number 圆角按 750 稿 rpx')
  assert.equal(panelStyle.borderBottomRightRadius, '0rpx')
  await wait(30)
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__panel-corners') === null, true, '圆角为 0 跳过补底遮挡条')
  assert.ok((entry.container.querySelector('#custom-close')) !== null, '自定义关闭按钮接管内容')
  assert.equal((entry.container.querySelector('.mptk-kit-second-floor__close-text')) === null, true, '自定义 render 不再叠默认文案')

  React.act(() => { reactPropsOf(entry.container.querySelector('#custom-close')).onClick() })
  assert.equal(statuses.at(-1), 'closing')
  await wait(80)
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor') === null, true)
  entry.unmount()
})

test('返修：indicator=false 隐藏默认双下尖角、纯二楼 damping 不被刷新默认遮蔽', async () => {
  const entry = mount(h(KitPage, {
    scroll: true,
    secondFloor: { mode: 'full', threshold: 120, indicator: false, content: h('span', null, '二楼') },
  }, '内容'))
  moveTo(entry, 120)
  assert.equal(entry.container.querySelector('.mptk-wave__arrow') === null, true, 'indicator=false 不渲染默认双下尖角')
  assert.equal(entry.container.querySelector('.mptk-kit-second-floor__guide-chevron') === null, true)
  entry.unmount()

  const { setSecondFloorPolicy } = await import('../dist/kit-page/second-floor-policy.js')
  setKitConfig({ runtime: { kitPage: { secondFloor: { damping: 1.6 } } } })
  const pureFloor = mount(h(KitPage, {
    scroll: true,
    secondFloor: { mode: 'full', threshold: 120, content: h('span', null, '二楼') },
  }, '内容'))
  assert.equal(motionOf(pureFloor.container).damping, 1.6, '纯二楼页面吃 runtime.kitPage.secondFloor.damping，不回落 pullDownRefresh.damping=1')
  pureFloor.unmount()

  setSecondFloorPolicy({ damping: 1.3 })
  const policyFloor = mount(h(KitPage, {
    scroll: true,
    secondFloor: { mode: 'full', threshold: 120, content: h('span', null, '二楼') },
  }, '内容'))
  assert.equal(motionOf(policyFloor.container).damping, 1.3, 'withSecondFloor({ damping }) 生效且优先于运行时默认')
  policyFloor.unmount()

  const pageFloor = mount(h(KitPage, {
    scroll: true,
    secondFloor: { mode: 'full', threshold: 120, damping: 0.8, content: h('span', null, '二楼') },
  }, '内容'))
  assert.equal(motionOf(pageFloor.container).damping, 0.8, '页面级 damping 优先于应用级策略与运行时默认')
  pageFloor.unmount()
  setSecondFloorPolicy()
})

test('返修：closeButton 布尔与对象字段分层合并、guide.handle 剔除 rule/id/store', async () => {
  const {
    mergeSecondFloorPolicy,
    resolveSecondFloorCloseButton,
    mergeSecondFloorGuideOptions,
  } = await import('../dist/kit-page/second-floor-policy.js')
  const runtime = { closeButton: { iconSize: 28, bottom: null, text: null } }

  const reopen = mergeSecondFloorPolicy({ showCloseButton: true }, { closeButton: false }, runtime)
  assert.equal(
    resolveSecondFloorCloseButton({
      showCloseButton: reopen.showCloseButton,
      closeButton: reopen.closeButton,
    }).enabled,
    true,
    '全站 closeButton=false 时单页 showCloseButton=true 可重新开启',
  )
  const reopenFromRuntime = mergeSecondFloorPolicy({ showCloseButton: true }, null, { closeButton: false })
  assert.equal(
    resolveSecondFloorCloseButton({
      showCloseButton: reopenFromRuntime.showCloseButton,
      closeButton: reopenFromRuntime.closeButton,
    }).enabled,
    true,
    'runtime closeButton=false 时单页 showCloseButton=true 可重新开启',
  )

  const render = () => null
  const keep = mergeSecondFloorPolicy(
    { closeButton: true },
    { closeButton: { render, iconSize: 32, text: '收起', bottom: 12 } },
    runtime,
  )
  const kept = resolveSecondFloorCloseButton({
    showCloseButton: keep.showCloseButton,
    closeButton: keep.closeButton,
  })
  assert.equal(kept.enabled, true)
  assert.strictEqual(kept.render, render, '单页 closeButton=true 不丢弃全站对象字段')
  assert.equal(kept.iconSize, 32)
  assert.equal(kept.text, '收起')
  assert.equal(kept.bottom, '12rpx')

  const off = mergeSecondFloorPolicy({ showCloseButton: false }, null, runtime)
  assert.equal(
    resolveSecondFloorCloseButton({
      showCloseButton: off.showCloseButton,
      closeButton: off.closeButton,
    }).enabled,
    false,
    '单页 showCloseButton=false 可关闭运行时默认对象',
  )

  const pageHandle = { key: 'h' }
  const mergedGuide = mergeSecondFloorGuideOptions(
    { handle: pageHandle, delayMs: 100 },
    { rule: { maxCount: 2 }, offset: '40%' },
    { rule: { count: 3 }, delayMs: 300, store: { get: () => null } },
  )
  assert.strictEqual(mergedGuide.handle, pageHandle)
  assert.equal(mergedGuide.delayMs, 100)
  assert.equal(mergedGuide.offset, '40%')
  assert.equal(mergedGuide.rule, undefined, 'handle 形态不得混入 rule')
  assert.equal(mergedGuide.id, undefined)
  assert.equal(mergedGuide.store, undefined)
})

test('KitPage 滚动渐显：immersed 不写内容顶距、分层槽位与阈值事件透传，header 仍独立挂 NavBar 下方', () => {
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32, left: 300, width: 87 } })
  const states = []
  const entry = mount(h(
    KitPage,
    {
      scroll: true,
      navBar: {
        title: '星巴克用星说',
        immersed: true,
        scrollFade: { start: 80, end: 280, mode: 'overlay', background: '#123456', borderBottom: true },
        onScrollStateChange: (scrolled) => { states.push(scrolled) },
      },
      header: h('div', { id: 'fixed-header' }, '固定头'),
    },
    h('div', { id: 'body' }, '内容'),
  ))
  const motion = motionOf(entry.container)
  assert.equal(motion.headerOverlay, true, 'scrollFade 默认开启 headerOverlay（内容从 y=0 排布）')
  assert.equal(motion.headerFadeEnabled, true)
  assert.equal(motion.headerFadeStart, 40, '750 稿 80 在默认 375 屏宽折算为 40px')
  assert.equal(motion.headerFadeEnd, 140, '750 稿 280 在默认 375 屏宽折算为 140px')
  assert.equal(motion.headerFadeMode, 'overlay')
  assert.equal(motion.headerBgColor, '#123456')
  assert.equal(motion.headerBorderColor, 'var(--mptk-border)', '默认分割线走主题 CSS 变量')
  assert.equal(motion.headerHeight, 72, '无 header 量测前顶部区高度按 NavBar 真值 20 + 32 + 10*2 计')

  const baseSlot = entry.container.querySelector('[slot="header-base"]')
  const scrolledSlot = entry.container.querySelector('[slot="header-scrolled"]')
  assert.ok(baseSlot?.querySelector('.mptk-navbar--transparent') != null, 'base 层挂透明导航栏')
  const scrolledNav = scrolledSlot?.querySelector('.mptk-navbar')
  assert.ok(scrolledNav?.classList.contains('mptk-navbar--transparent') === true, '托管背景：scrolled 层也透明，不盖死自定义背景')
  assert.equal(scrolledNav?.classList.contains('mptk-navbar--border'), false, '托管背景：NavBar 不叠画第二根底线')
  assert.equal(baseSlot?.textContent?.includes('星巴克用星说'), false, 'overlay 首屏 base 层默认不显标题')
  assert.equal(scrolledSlot?.textContent?.includes('星巴克用星说'), true, 'scrolled 层承接渐显标题')
  const headerSlot = entry.container.querySelector('[slot="header"]')
  assert.ok(headerSlot != null, '页面 header 仍走独立 header 槽')
  assert.ok(headerSlot.contains(entry.container.querySelector('#fixed-header')) === true, 'header 不被放进 header-base 淡出层')
  const fixedHeader = entry.container.querySelector('#fixed-header')
  assert.equal(baseSlot?.contains(fixedHeader), false, 'header 不在 base 层')

  viewport(entry, 640)
  assert.equal(
    entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight,
    '640px',
    'overlay 态内容最小高度占满视口，不扣顶部区',
  )

  fireMotion(entry, 'onHeaderstatechange', { scrolled: true })
  fireMotion(entry, 'onHeaderstatechange', { scrolled: false })
  assert.deepEqual(states, [true, false], 'onHeaderstatechange 边沿触发 onScrollStateChange')

  // scrollFade 透明穿透原生壳的 onHeadertap 与 NavBar 共享双击计时 ref：
  // 连续两次 headertap 或 headertap + NavBar onClick 在 <300ms 内均可触发回顶。
  const prevNow = Date.now
  let clock = 9000
  Date.now = () => clock
  try {
    assert.equal(motionOf(entry.container).scrollToTopToken, null)
    fireMotion(entry, 'onHeadertap', { layer: 'scrolled' })
    clock = 9120
    fireMotion(entry, 'onHeadertap', { layer: 'scrolled' })
    assert.equal(motionOf(entry.container).scrollToTopToken, 1, '两次原生 headertap 触发回顶')

    const navNode = scrolledSlot?.querySelector('.mptk-navbar')
    assert.ok(navNode !== null, 'scrolled 层挂有 NavBar')
    clock = 9600
    fireMotion(entry, 'onHeadertap', { layer: 'scrolled' })
    clock = 9700
    React.act(() => { reactPropsOf(navNode).onClick?.() })
    assert.equal(motionOf(entry.container).scrollToTopToken, 2, 'headertap 与 NavBar 点击共享同一计时 ref')
  } finally {
    Date.now = prevNow
  }
})

test('KitPage 滚动渐显：单位折算 / 百分比随视口、倒置与非法值保护、暗色背景与 scroll=false 告警', () => {
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32 } })
  const originalWarn = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    const pxEntry = mount(h(KitPage, {
      scroll: true,
      navBar: {
        title: 'T',
        scrollFade: { start: '40px', end: '160rpx', mode: 'crossfade', background: { light: '#fafafa', dark: '#101010' } },
      },
    }, '内容'))
    const pxMotion = motionOf(pxEntry.container)
    assert.equal(pxMotion.headerFadeStart, 40, "'40px' 按设备逻辑 px 直出")
    assert.equal(pxMotion.headerFadeEnd, 80, "'160rpx' 折算逻辑 px")
    assert.equal(pxMotion.headerFadeMode, 'crossfade')
    assert.equal(pxMotion.headerBgColor, '#fafafa', '明暗双色按当前主题取亮色')
    assert.equal(pxMotion.headerBorderColor, '', '未开 borderBottom 不传分割线色')

    const percentEntry = mount(h(KitPage, {
      scroll: true,
      navBar: { title: 'P', scrollFade: { start: '10%', end: '20%' } },
    }, '内容'))
    viewport(percentEntry, 640)
    const percentMotion = motionOf(percentEntry.container)
    assert.equal(percentMotion.headerFadeStart, 64, '百分比按视口高 640 * 10% 折算')
    assert.equal(percentMotion.headerFadeEnd, 128, '百分比按视口高 640 * 20% 折算')

    const badEntry = mount(h(KitPage, {
      scroll: true,
      navBar: { title: 'B', scrollFade: { start: 'abc', end: 20 } },
    }, '内容'))
    const badMotion = motionOf(badEntry.container)
    assert.equal(badMotion.headerFadeStart, 40, '非法 start 回落默认 750 稿 80 → 40px')
    assert.equal(badMotion.headerFadeEnd, 41, 'end < start + 1 纠正为 start + 1')
    assert.match(warnings.join('\n'), /scrollFade\.start 长度非法/)
    assert.match(warnings.join('\n'), /scrollFade\.end .*必须大于 start/)

    const staticEntry = mount(h(KitPage, {
      scroll: false,
      navBar: { title: 'S', immersed: true, scrollFade: true },
    }, '内容'))
    assert.equal(staticEntry.container.querySelectorAll('mptk-motion-scroll').length, 0, 'scroll={false} 不挂 MotionScroll')
    assert.match(warnings.join('\n'), /scroll=\{false\} 时 navBar 的 immersed \/ scrollFade 不会生效/)
  } finally {
    console.warn = originalWarn
  }
})

test('KitPage 导航栏档案：页面局部覆盖起止阈值、槽位与回调，未覆盖字段继承档案', async () => {
  const { setNavBarPresets } = await import('../dist/nav-bar/preset.js')
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32 } })
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32 } })
  const presetStates = []
  setNavBarPresets({
    'home-switch': {
      immersed: true,
      scrollFade: { start: 120, end: 320, mode: 'crossfade', background: '#f7f7f7' },
      left: (ctx) => h('text', { className: 'promo-pill' }, `promo:${ctx.availableWidth}`),
      scrolledLeft: () => h('text', { className: 'quick-tabs' }, '到店取餐'),
      onScrollStateChange: (s) => presetStates.push(s),
    },
  })
  const pageStates = []
  const entry = mount(h(KitPage, {
    scroll: true,
    navBar: {
      preset: 'home-switch',
      scrollFade: { end: 360 },
      onScrollStateChange: (s) => pageStates.push(s),
    },
  }, '内容'))
  const motion = motionOf(entry.container)
  assert.equal(motion.headerFadeStart, 60, '档案 start 120 保留（750 稿 → 60px）')
  assert.equal(motion.headerFadeEnd, 180, '页面只覆盖 end=360（→ 180px）')
  assert.equal(motion.headerFadeMode, 'crossfade', '档案 mode 保留')
  assert.equal(motion.headerBgColor, '#f7f7f7', '档案 background 保留')
  assert.ok(entry.container.querySelector('[slot="header-base"] .promo-pill') != null, '档案 left 槽位生效')
  assert.ok(entry.container.querySelector('[slot="header-scrolled"] .quick-tabs') != null, '档案 scrolledLeft 槽位生效')
  fireMotion(entry, 'onHeaderstatechange', { scrolled: true })
  assert.deepEqual(pageStates, [true], '页面回调替换档案回调')
  assert.deepEqual(presetStates, [], '档案回调不隐式双执行')
  resetKitForTests()
})

test('KitPage 滚动渐显暗色主题：background 明暗双色取暗色，未传 background 回落 surface-1 暗色', async () => {
  const theme = (await import('../dist/theme/index.js')).default
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32 } })
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32 } })
  theme.setThemeMode('dark')
  try {
    const explicit = mount(h(KitPage, {
      scroll: true,
      navBar: { title: 'D', scrollFade: { background: { light: '#fafafa', dark: '#101010' }, borderBottom: true } },
    }, '内容'))
    const motion = motionOf(explicit.container)
    assert.equal(motion.headerBgColor, '#101010', '明暗双色暗色取 dark 值')
    assert.equal(motion.headerBorderColor, 'var(--mptk-border)', '分割线统一走主题 CSS 变量')

    const fallback = mount(h(KitPage, {
      scroll: true,
      navBar: { title: 'D2', scrollFade: true },
    }, '内容'))
    assert.equal(motionOf(fallback.container).headerBgColor, 'var(--mptk-surface-1)', '未传 background 走主题 CSS 变量，不硬编码明暗色')
  } finally {
    resetKitForTests()
  }
})

test('KitPage 滚动渐显 + header 槽：分层容器与 header 分离，默认色走主题变量，managed 背景不被覆盖', () => {
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32, left: 300, width: 87 } })
  const entry = mount(h(KitPage, {
    scroll: true,
    navBar: { title: '页面标题', immersed: true, scrollFade: { borderBottom: true } },
    header: h('div', { id: 'fixed-header' }, '固定头'),
  }, h('div', { id: 'body' }, '内容')))
  const motion = motionOf(entry.container)
  assert.equal(motion.headerBgColor, 'var(--mptk-surface-1)', '默认背景走 CSS 变量')
  assert.equal(motion.headerBorderColor, 'var(--mptk-border)', '默认底线走 CSS 变量')
  assert.equal(motion.headerOverlay, true)

  const baseNav = entry.container.querySelector('[slot="header-base"] .mptk-navbar')
  const scrolledNav = entry.container.querySelector('[slot="header-scrolled"] .mptk-navbar')
  assert.ok(baseNav?.classList.contains('mptk-navbar--transparent'))
  assert.ok(scrolledNav?.classList.contains('mptk-navbar--transparent'))
  assert.equal(scrolledNav?.classList.contains('mptk-navbar--border'), false)
  const headerSlot = entry.container.querySelector('[slot="header"]')
  assert.ok(headerSlot?.contains(entry.container.querySelector('#fixed-header')) === true)
  assert.equal(baseNav?.textContent?.includes('页面标题'), false, 'overlay base 不显默认标题')
  assert.equal(scrolledNav?.textContent?.includes('页面标题'), true, 'overlay scrolled 显标题')

  // 原生模板：fade-box 只包导航栏高度，header 槽在其下方文档流；wxss 默认背景走主题变量。
  const wxml = read('scripts/plugin/native/components/motion-scroll/index.wxml')
  assert.match(wxml, /class="mptk-motion-scroll__header-fade-box"[\s\S]*id="mptk-header-bg"[\s\S]*id="mptk-header-base"[\s\S]*id="mptk-header-scrolled"[\s\S]*<\/view>[\s\S]*<slot name="header" \/>/)
  const wxss = read('scripts/plugin/native/components/motion-scroll/index.wxss')
  assert.match(wxss, /\.mptk-motion-scroll__header-fade-box\s*\{[^}]*position:\s*relative/)
  assert.match(wxss, /\.mptk-motion-scroll__header-bg\s*\{[^}]*background-color:\s*var\(--mptk-surface-1\)/)
})

test('插件导航样式元数据：页面覆盖 app.json#window，写入 app.js 全局只读映射', () => {
  const asset = (json) => ({ type: 'asset', source: JSON.stringify(json) })
  const bundle = {
    'app.json': asset({
      window: { navigationStyle: 'custom' },
      pages: ['pages/a/index', 'pages/b/index', 'sub/c/index'],
      subPackages: [{ root: 'sub', pages: ['c/index'] }],
    }),
    'pages/a/index.json': asset({}),
    'pages/b/index.json': asset({ navigationStyle: 'default' }),
    'sub/c/index.json': asset({}),
    'app.js': { type: 'chunk', code: 'App({})' },
  }
  const appJson = JSON.parse(bundle['app.json'].source)
  assert.deepEqual(collectNavigationStyles(bundle, appJson), {
    'pages/a/index': 'custom',
    'pages/b/index': 'default',
    'sub/c/index': 'custom',
  }, '页面自身 navigationStyle 优先，未写的继承 window')
  const styles = applyNavigationStyleMeta(bundle, appJson)
  assert.equal(styles['pages/b/index'], 'default')
  assert.match(bundle['app.js'].code, /^globalThis\.__MPTK_PAGE_NAVIGATION_STYLES__=\{"pages\/a\/index":"custom","pages\/b\/index":"default","sub\/c\/index":"custom"\};/)
  applyNavigationStyleMeta(bundle, appJson)
  assert.equal((bundle['app.js'].code.match(/__MPTK_PAGE_NAVIGATION_STYLES__/g) ?? []).length, 1, '重复注入幂等')

  const noApp = { 'app.json': asset({ pages: ['pages/a/index'] }), 'pages/a/index.json': asset({}) }
  assert.deepEqual(collectNavigationStyles(noApp, JSON.parse(noApp['app.json'].source)), { 'pages/a/index': 'default' })
  assert.equal(applyNavigationStyleMeta(noApp, JSON.parse(noApp['app.json'].source))['pages/a/index'], 'default')
})

test('下拉几何 leadingSafeTop：custom 状态栏起点、default 归零、headerOverlay 取顶部区', async () => {
  const { setPageRouteProvider } = await import('../dist/utils/page-route.js')
  const { resolvePullBackdrop, resolveGradientEndColor, SURFACE_TOKEN_COLORS } = await import('../dist/kit-page/pull-down-policy.js')
  const meta = {
    'pages/custom/index': 'custom',
    'pages/default/index': 'default',
    'pages/overlay/index': 'custom',
  }
  const prevMeta = globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
  globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = meta
  configureSafeArea({ statusBarHeight: 59, menuButton: { top: 63, height: 32, left: 300, width: 87 } })
  try {
    // 1) 无导航栏 + custom：状态栏高度成为安全起点，局部坐标零位移不显环
    setPageRouteProvider(() => 'pages/custom/index')
    const captured = []
    let entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: {
        threshold: 80,
        indicator: (state) => {
          captured.push(state)
          return h('span', { id: 'geo-ind' }, `${state.status}:${state.dy}`)
        },
        onRefresh: () => new Promise(() => {}),
      },
    }, '内容'))
    let motion = motionOf(entry.container)
    assert.deepEqual(motion.thresholds, [139], 'effectiveRefreshSnap = leadingSafeTop 59 + threshold 80')
    moveTo(entry, 59)
    assert.equal(entry.container.querySelector('#geo-ind')?.textContent, 'idle:0', '状态栏内 localDy=0')
    const state = captured.at(-1)
    assert.equal(state.dy, 0)
    assert.equal(state.rawDy, 59)
    assert.equal(state.insetTop, 59)
    assert.equal(entry.container.querySelector('.mptk-wave__ring'), null, '状态栏内不显现圆环')
    entry.unmount()

    // 1b) 无导航栏 + custom（默认波浪指示器）：只避让状态栏，停驻高度/相对位置与有导航栏时一致
    const geoStates = []
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: {
        threshold: 80,
        onRefresh: () => new Promise(() => {}),
        onStateChange: (s) => { geoStates.push(s.status) },
      },
    }, '内容'))
    motion = motionOf(entry.container)
    assert.deepEqual(motion.thresholds, [139], 'triggerSnap = 59 + threshold 80（触发距离不随避让漂移）')
    assert.equal(motion.softMax, 139, '软上限 = 触发点')
    moveTo(entry, 10)
    assert.ok(entry.container.querySelector('.mptk-kit-pull-refresh--active') !== null, 'rawDy=10 时外层激活态已就绪')
    assert.ok(entry.container.querySelector('.mptk-wave__svg--inverted') !== null, 'rawDy=10 时波浪外形已随内容存在，不闪现')
    assert.equal(entry.container.querySelector('.mptk-wave__ring'), null, 'rawDy=10 在状态栏内不显现圆环')
    moveTo(entry, 59)
    assert.ok(entry.container.querySelector('.mptk-wave__svg--inverted') !== null, 'rawDy=59 波浪连续存在')
    assert.equal(entry.container.querySelector('.mptk-wave__ring'), null, 'rawDy=59 仍不显现圆环')
    moveTo(entry, 85)
    assert.equal(entry.container.querySelector('.mptk-wave__ring'), null, 'dy=ringStartOffset 时尚未画环')
    moveTo(entry, 86)
    assert.ok(entry.container.querySelector('.mptk-wave__ring') !== null, '越过状态栏 + 呼吸距后圆环即开始绘制')
    moveTo(entry, 100)
    assert.equal(
      entry.container.querySelector('.mptk-wave__ring-clip--right')?.style.transform,
      'rotate(180deg)',
      'dy=41 未提前画满 360°',
    )
    assert.ok(!geoStates.includes('ready'), 'dy=41 < threshold 80 未提前切 ready')
    moveTo(entry, 139)
    assert.ok(entry.container.querySelector('.mptk-wave__ring') !== null, '让出状态栏后圆环显现')
    assert.equal(geoStates.at(-1), 'ready', '达触发阈值才切 ready')
    settle(entry)
    await flush()
    motion = motionOf(entry.container)
    assert.equal(motion.activeSnap, 139, '刷新停驻点 = 59 + threshold 80（与有导航栏同一停驻高度）')
    entry.unmount()

    // 2) navigationStyle: default：不误加状态栏偏移
    setPageRouteProvider(() => 'pages/default/index')
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 80, onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    motion = motionOf(entry.container)
    assert.deepEqual(motion.thresholds, [80], 'default 导航栏 leadingSafeTop = 0')
    moveTo(entry, 80)
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 80)
    entry.unmount()

    // 3) headerOverlay 但首屏透明层无可见导航栏：仍按 custom 无栏页走 safeTop（状态栏 20），不让出导航栏高度
    setPageRouteProvider(() => 'pages/overlay/index')
    configureSafeArea({ statusBarHeight: 20, menuButton: { top: 24, height: 32 } })
    entry = mount(h(KitPage, {
      scroll: true,
      navBar: { title: '沉浸页', immersed: true, scrollFade: true },
      pullDownRefresh: { threshold: 80, onRefresh: () => {} },
    }, '内容'))
    assert.equal(motionOf(entry.container).headerOverlay, true, 'scrollFade 仍保持内容从 y=0 排布的布局口径')
    assert.deepEqual(motionOf(entry.container).thresholds, [100], '首屏 base 无可见导航栏：只避让状态栏 20 + threshold 80')
    entry.unmount()

    // 3b) 首屏 base 有可见标题（crossfade）：仍让出整个顶部区（状态栏 20 + 导航栏 40 = 60）
    entry = mount(h(KitPage, {
      scroll: true,
      navBar: { title: '可见页', immersed: true, scrollFade: { mode: 'crossfade' } },
      pullDownRefresh: { threshold: 80, onRefresh: () => {} },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [140], 'base 层可见内容时 leadingInset = topAreaHeight(60)')
    entry.unmount()

    // 4) 无导航栏 + custom + 二楼：下拉让出状态栏、阈值保底 gap、full 展开仍真全屏且透传刘海信息
    setPageRouteProvider(() => 'pages/custom/index')
    configureSafeArea({ statusBarHeight: 59, menuButton: { top: 63, height: 32, left: 300, width: 87 } })
    let sfState = null
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 45, onRefresh: () => {} },
      secondFloor: {
        mode: 'full',
        threshold: 60,
        content: (s) => {
          sfState = s
          return h('span', { id: 'sf' }, s.status)
        },
      },
    }, '内容'))
    viewport(entry, 640)
    motion = motionOf(entry.container)
    assert.deepEqual(motion.thresholds, [104, 152], 'refresh 59+45=104；二楼 ≥ 104+48=152')
    assert.ok(152 >= 104 + 48, '二楼阈值保留 minGap')
    assert.equal(motion.softMax, 152, '二楼软上限取二楼阈值')
    moveTo(entry, 59)
    assert.equal(entry.container.querySelector('.mptk-wave__ring'), null, '状态栏内不显环')
    assert.equal(entry.container.querySelector('.mptk-kit-second-floor--preview')?.style.opacity ?? '0', '0', '预览不早于状态栏起算')
    moveTo(entry, 152)
    settle(entry)
    await flush()
    const stage = entry.container.querySelector('.mptk-kit-second-floor__preview-stage')
    assert.equal(viewPropsByClass('mptk-kit-second-floor').style.height, '640px', 'full 展开高度等于视口高度')
    assert.equal(stage?.style.top ?? '', '', 'full 展开 top = 0')
    assert.equal(sfState?.statusBarHeight, 59, '透传状态栏高度')
    assert.deepEqual(sfState?.menuButton, { top: 63, height: 32, left: 300, width: 87 }, '透传胶囊按钮位置')
    entry.unmount()

    // 5) 背景/渐变解析：纵向渐变末色作唇边、size 对齐停驻点、末色兜底、均未传不撞色
    const baseLight = SURFACE_TOKEN_COLORS.light['--mptk-surface-base']
    assert.equal(resolvePullBackdrop({ hasNavBar: false, dark: false, gradientHeight: 84 }).background, 'var(--mptk-surface-base)')
    assert.equal(resolvePullBackdrop({ hasNavBar: false, dark: false, gradientHeight: 84 }).waveColor, baseLight, '均未传时露出区与唇边同源')
    assert.equal(resolvePullBackdrop({ hasNavBar: true, dark: false, gradientHeight: 84 }).background, 'var(--mptk-surface-1)')
    assert.equal(resolvePullBackdrop({ hasNavBar: true, dark: false, gradientHeight: 84 }).waveColor, baseLight)
    const vertical = { type: 'linear', direction: 'vertical', stops: [{ offset: 0, color: '#111111' }, { offset: 1, color: '#222222' }] }
    assert.equal(resolveGradientEndColor(vertical, false), '#222222')
    assert.equal(resolveGradientEndColor('linear-gradient(180deg, #111111 0%, #222222 100%)', false), '#222222')
    const verticalResolved = resolvePullBackdrop({
      background: vertical,
      hasNavBar: false,
      dark: false,
      gradientHeight: 139,
    })
    assert.equal(verticalResolved.background, 'linear-gradient(180deg, #111111 0%, #222222 100%)')
    assert.equal(verticalResolved.backgroundSize, '100% 139px')
    assert.equal(verticalResolved.fallbackColor, '#222222', '纵向渐变末色仅作超拉区兜底')
    assert.equal(verticalResolved.waveColor, baseLight, '只传 background 时波浪唇边保持语义页面底色，不再取渐变末色')
    assert.equal(
      resolvePullBackdrop({ background: vertical, dark: true, hasNavBar: false, gradientHeight: 84 }).waveColor,
      SURFACE_TOKEN_COLORS.dark['--mptk-surface-base'],
      '暗色下唇边仍回落暗色页面底色',
    )
    const decoupled = resolvePullBackdrop({
      background: vertical,
      waveColor: '#F6C96F',
      hasNavBar: false,
      dark: false,
      gradientHeight: 84,
    })
    assert.equal(decoupled.background, 'linear-gradient(180deg, #111111 0%, #222222 100%)', '露出区用 background')
    assert.equal(decoupled.waveColor, '#F6C96F', '显式 waveColor 独立控制波浪唇边')
    assert.equal(
      resolvePullBackdrop({ background: vertical, waveColor: '#F6C96F', dark: false, hasNavBar: false, gradientHeight: 84 }).waveColor,
      '#F6C96F',
      '显式 waveColor 优先级最高',
    )

    // 6) 页面实挂：纵向渐变只挂 backdrop 一次，size/兜底同源；maxOverscroll 可显式覆盖
    setPageRouteProvider(() => 'pages/custom/index')
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: {
        threshold: 80,
        background: vertical,
        maxOverscroll: 400,
        onRefresh: () => {},
      },
    }, '内容'))
    motion = motionOf(entry.container)
    assert.equal(motion.backdropBackground, 'linear-gradient(180deg, #111111 0%, #222222 100%)')
    assert.equal(motion.backdropBackgroundSize, '100% 139px', '渐变高度对齐 effectiveRefreshSnap')
    assert.equal(motion.backdropFallbackColor, '#222222', '超拉区域用末色兜底')
    assert.equal(motion.softMax, 139)
    assert.equal(motion.overscrollTopMax, 400, '显式 maxOverscroll 覆盖自动推导')
    moveTo(entry, 79)
    assert.equal(entry.container.querySelector('.mptk-wave__bleed'), null, '不再渲染 bleed 双层画布')
    assert.match(
      entry.container.querySelector('.mptk-wave__svg--inverted')?.style.backgroundImage ?? '',
      /%23f2f3f5/,
      '波浪唇边回落语义页面底色，不取渐变末色',
    )
    assert.doesNotMatch(
      entry.container.querySelector('.mptk-wave__svg--inverted')?.style.backgroundImage ?? '',
      /linear-gradient/,
      '波浪层不再重复绘制渐变',
    )
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 80, background: vertical, backgroundHeight: 200, onRefresh: () => {} },
    }, '内容'))
    motion = motionOf(entry.container)
    assert.equal(motion.backdropBackgroundSize, '100% 200px', '显式 backgroundHeight 覆盖渐变对齐高度')
    entry.unmount()
  } finally {
    globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = prevMeta
    if (prevMeta === undefined) delete globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
    setPageRouteProvider(() => '')
  }
})

test('下拉几何 safeTop：auto 只避让状态栏不改停驻高度、status-bar 同 auto、none 贴顶、number 显式、非法回落', async () => {
  const { setPageRouteProvider } = await import('../dist/utils/page-route.js')
  const { resolvePullLeadingGeometry } = await import('../dist/kit-page/pull-down-policy.js')
  const prevMeta = globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
  globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = { 'pages/custom/index': 'custom' }
  configureSafeArea({ statusBarHeight: 59, menuButton: { top: 63, height: 32 } })
  const baseInput = {
    headerOverlay: false,
    isCustomNavigation: true,
    topAreaHeight: 0,
    statusBarHeight: 59,
    refreshThreshold: 80,
  }
  try {
    // 纯函数各模式：safeTop 只改顶部避让起点，停驻高度始终 max(threshold, 56)
    assert.deepEqual(resolvePullLeadingGeometry(baseInput), {
      occludedTop: 0,
      safeTopInset: 59,
      leadingInset: 59,
      triggerThreshold: 80,
      refreshRestHeight: 80,
      refreshSnap: 139,
      triggerSnap: 139,
    }, 'auto（默认）：只避让状态栏，停驻高度 = threshold')
    for (const extra of [{ ringSize: 36 }, { hasCustomIndicator: true }, { safeTop: 'status-bar' }, { safeTop: 'auto' }]) {
      const result = resolvePullLeadingGeometry({ ...baseInput, ...extra })
      assert.equal(result.refreshRestHeight, 80, `停驻高度不受 ${JSON.stringify(extra)} 影响`)
      assert.equal(result.refreshSnap, 139, `停驻点不受 ${JSON.stringify(extra)} 影响`)
    }
    const noneMode = resolvePullLeadingGeometry({ ...baseInput, safeTop: 'none' })
    assert.deepEqual(
      { safeTopInset: noneMode.safeTopInset, refreshSnap: noneMode.refreshSnap, triggerSnap: noneMode.triggerSnap },
      { safeTopInset: 0, refreshSnap: 80, triggerSnap: 80 },
      'none：不避让，触发/停驻 = threshold',
    )
    const numberMode = resolvePullLeadingGeometry({ ...baseInput, safeTop: 24 })
    assert.deepEqual(
      { safeTopInset: numberMode.safeTopInset, refreshSnap: numberMode.refreshSnap, triggerSnap: numberMode.triggerSnap },
      { safeTopInset: 24, refreshSnap: 104, triggerSnap: 104 },
      'number：显式避让高度，停驻高度不变',
    )
    for (const bad of [-10, Number.NaN, 'bad']) {
      const fallback = resolvePullLeadingGeometry({ ...baseInput, safeTop: bad })
      assert.equal(fallback.safeTopInset, 59, `非法 safeTop ${String(bad)} 告警回落 auto`)
      assert.equal(fallback.refreshRestHeight, 80, '非法值回落不改停驻高度')
    }
    // threshold 小于 56 时默认圆环取 max(threshold, ringSize) 避免探出状态栏；自定义指示器保持兜底 56；有/无栏公式一致。
    const compact45 = resolvePullLeadingGeometry({ ...baseInput, refreshThreshold: 45 })
    assert.deepEqual(
      { rest: compact45.refreshRestHeight, trigger: compact45.triggerThreshold, snap: compact45.refreshSnap },
      { rest: 45, trigger: 45, snap: 104 },
      'threshold 45 + 默认圆环：停驻与触发均为 45，不向上探出状态栏',
    )
    const compact45NavBar = resolvePullLeadingGeometry({ ...baseInput, isCustomNavigation: false, refreshThreshold: 45 })
    assert.equal(compact45NavBar.refreshRestHeight, compact45.refreshRestHeight, '有/无导航栏 restHeight 严格一致')
    const compact45Custom = resolvePullLeadingGeometry({ ...baseInput, refreshThreshold: 45, hasCustomIndicator: true })
    assert.deepEqual(
      { rest: compact45Custom.refreshRestHeight, trigger: compact45Custom.triggerThreshold, snap: compact45Custom.refreshSnap },
      { rest: 56, trigger: 45, snap: 104 },
      'threshold 45 + 自定义指示器：槽高保留 56px 兜底，触发与停驻保持 45（不抬升自定义阈值）',
    )
    const tinyThreshold = resolvePullLeadingGeometry({ ...baseInput, refreshThreshold: 20 })
    assert.deepEqual(
      { rest: tinyThreshold.refreshRestHeight, trigger: tinyThreshold.triggerThreshold, snap: tinyThreshold.refreshSnap },
      { rest: 28, trigger: 28, snap: 87 },
      'threshold 20 + 默认圆环 28：抬升至 ringSize 28，不压扁圆环且不探出状态栏',
    )
    // 二楼保底换算到 max(triggerSnap, refreshSnap) + 48
    const withSf = resolvePullLeadingGeometry({ ...baseInput, refreshThreshold: 45, hasSecondFloor: true, secondFloorThreshold: 60 })
    assert.equal(withSf.effectiveSecondFloorThreshold, 152, '二楼阈值 >= max(104, 104) + 48')
    assert.equal(withSf.secondFloorIndicatorThreshold, 93, '二楼指示器局部阈值扣除避让')
    // headerOverlay 不受 safeTop 误伤
    const overlay = resolvePullLeadingGeometry({ ...baseInput, headerOverlay: true, topAreaHeight: 60, safeTop: 'none' })
    assert.equal(overlay.leadingInset, 60, 'headerOverlay：让出整个顶部区，safeTop none 不生效')

    // 挂载级：status-bar 保持 7.1.10 停驻；none 贴顶；auto + 放大圆环跟随
    setPageRouteProvider(() => 'pages/custom/index')
    let entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 80, safeTop: 'status-bar', onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [139])
    moveTo(entry, 139)
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 139, 'status-bar：停驻 = 状态栏 + threshold')
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 45, safeTop: 'none', onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [45], 'none：触发点 = threshold')
    moveTo(entry, 45)
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 45, 'none：停驻 = threshold（紧凑贴顶）')
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 80, ring: { size: 36 }, onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    moveTo(entry, 139)
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 139, 'auto + ring 36：停驻仍 = 59 + threshold 80')
    entry.unmount()

    const tinyStatuses = []
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: {
        threshold: 20,
        ring: { size: 28 },
        onRefresh: () => new Promise(() => {}),
        onStateChange: (s) => { tinyStatuses.push(s.status) },
      },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [87], 'threshold 20 + ring 28：触发点抬升至 59 + 28')
    moveTo(entry, 59)
    assert.equal(entry.container.querySelector('.mptk-wave__ring'), null, '状态栏内不显环')
    assert.ok(!tinyStatuses.includes('ready'), '未达 28 不切 ready')
    moveTo(entry, 87)
    assert.equal(tinyStatuses.at(-1), 'ready', 'localDy=28 达触发阈值 ready')
    assert.ok(entry.container.querySelector('.mptk-wave__ring') !== null, '达触发阈值圆环显现')
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 87, '停驻点 = 59 + ringSize 28（与触发一致、不压扁圆环）')
    entry.unmount()
  } finally {
    globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = prevMeta
    if (prevMeta === undefined) delete globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
    configureSafeArea({ statusBarHeight: 0, menuButton: { top: 0, height: 0 } })
    setPageRouteProvider(() => '')
  }
})


test('下拉几何首屏无可见导航栏：scrollFade/预设 extraHeight 不按导航栏让位，safeTop 全模式生效', async () => {
  const { setPageRouteProvider } = await import('../dist/utils/page-route.js')
  const { setNavBarPresets } = await import('../dist/nav-bar/preset.js')
  const prevMeta = globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
  globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = { 'pages/main/index': 'custom' }
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 24, height: 32 } })
  setNavBarPresets({
    fade: { immersed: true, scrollFade: { start: 80, end: 280 } },
    'index-actions': {
      extends: 'fade',
      extraHeight: 12,
      scrolledCenter: (ctx) => h('span', { className: 'nav-actions' }, ctx.scrolled ? 'actions' : ''),
    },
  })
  try {
    setPageRouteProvider(() => 'pages/main/index')
    let entry = mount(h(KitPage, {
      scroll: true,
      navBar: { preset: 'index-actions' },
      pullDownRefresh: { threshold: 80, onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    assert.equal(motionOf(entry.container).headerOverlay, true, 'scrollFade 布局仍从 y=0 排布')
    assert.deepEqual(motionOf(entry.container).thresholds, [100], 'auto：只避让状态栏 20 + threshold 80，不计导航栏与 extraHeight')
    moveTo(entry, 100)
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 100, '默认：停驻 = 状态栏 20 + threshold 80（高度不变）')
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      navBar: { preset: 'index-actions' },
      pullDownRefresh: { threshold: 80, safeTop: 'status-bar', onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [100], 'status-bar：触发 = 状态栏 20 + threshold 80')
    moveTo(entry, 100)
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 100, 'status-bar：停驻 = 状态栏 20 + threshold 80')
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      navBar: { preset: 'index-actions' },
      pullDownRefresh: { threshold: 80, safeTop: 'none', onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [80], 'none：不避让')
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      navBar: { preset: 'index-actions' },
      pullDownRefresh: { threshold: 80, safeTop: 30, onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [110], 'number：显式避让 30 + threshold 80')
    moveTo(entry, 110)
    settle(entry)
    await flush()
    assert.equal(motionOf(entry.container).activeSnap, 110, 'number：停驻 = 30 + threshold 80（高度不变）')
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      navBar: { preset: 'index-actions', center: '首屏可见标题' },
      pullDownRefresh: { threshold: 80, onRefresh: () => new Promise(() => {}) },
    }, '内容'))
    assert.deepEqual(
      motionOf(entry.container).thresholds,
      [152],
      '首屏 base 有可见 center 槽位：仍让出 topAreaHeight（状态 20 + 导航 40 + extraHeight 12 = 72）',
    )
    entry.unmount()
  } finally {
    setNavBarPresets()
    globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = prevMeta
    if (prevMeta === undefined) delete globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
    configureSafeArea({ statusBarHeight: 0, menuButton: { top: 0, height: 0 } })
    setPageRouteProvider(() => '')
  }
})

test('parseCssGradient 角度严格解析：近似角不误判为横向或纵向', async () => {
  const { parseCssGradient, resolvePullBackdrop } = await import('../dist/kit-page/pull-down-policy.js')
  assert.equal(parseCssGradient('linear-gradient(190deg, #111, #222)', false)?.vertical, false)
  assert.equal(parseCssGradient('linear-gradient(290deg, #111, #222)', false)?.vertical, false)
  assert.equal(parseCssGradient('linear-gradient(390deg, #111, #222)', false)?.vertical, false)
  assert.equal(parseCssGradient('linear-gradient(45deg, #111, #222)', false)?.vertical, false)
  assert.equal(parseCssGradient('linear-gradient(90deg, #111, #222)', false)?.vertical, false)
  assert.equal(parseCssGradient('linear-gradient(180deg, #111, #222)', false)?.vertical, true)
  assert.equal(parseCssGradient('linear-gradient(0deg, #111, #222)', false)?.vertical, true)
  assert.equal(parseCssGradient('linear-gradient(-180deg, #111, #222)', false)?.vertical, true)
  assert.equal(parseCssGradient('linear-gradient(to bottom, #111, #222)', false)?.vertical, true)
  assert.equal(parseCssGradient('linear-gradient(to top, #111, #222)', false)?.vertical, true)
  assert.equal(parseCssGradient('linear-gradient(to right, #111, #222)', false)?.vertical, false)
  assert.equal(parseCssGradient('linear-gradient(0.5turn, #111, #222)', false)?.vertical, true)
  assert.equal(parseCssGradient('linear-gradient(0.25turn, #111, #222)', false)?.vertical, false)
  assert.equal(parseCssGradient('linear-gradient(#111, #222)', false)?.vertical, true)

  const resolved = resolvePullBackdrop({
    background: 'linear-gradient(190deg, #111111 0%, #222222 100%)',
    hasNavBar: false,
    dark: false,
    gradientHeight: 84,
  })
  assert.equal(resolved.backgroundSize, '100% 100%', '非正交角不按纵向渐变拉伸')
  assert.equal(resolved.fallbackColor, '')
  assert.equal(resolved.waveColor, '#f2f3f5', '非纵向渐变唇边回落页面底色')
})

test('二期 A：默认物理上限余量与 maxDistance 彻底解耦，软上限斜率更轻', async () => {
  const { setPageRouteProvider } = await import('../dist/utils/page-route.js')
  const { softClamp } = await import('../dist/utils/motion.js')
  const prevMeta = globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
  globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = { 'pages/custom/index': 'custom' }
  configureSafeArea({ statusBarHeight: 47, menuButton: { top: 51, height: 32 } })
  try {
    setPageRouteProvider(() => 'pages/custom/index')
    const mountWithMax = (maxDistance) => mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 45, maxDistance, onRefresh: () => {} },
    }, '内容'))
    const small = mountWithMax(90)
    const large = mountWithMax(420)
    assert.equal(motionOf(small.container).softMax, 92, 'leadingSafeTop 47 + threshold 45 = 92')
    assert.equal(motionOf(small.container).overscrollTopMax, 430, '默认 = 92 + max(round(750 × 0.45)=338, 320)')
    assert.equal(motionOf(large.container).overscrollTopMax, 430, '改变 maxDistance 不改变默认物理上限')
    small.unmount()
    large.unmount()

    const newSlope = softClamp(271, 0, 430, 92) - softClamp(270, 0, 430, 92)
    const oldSlope = softClamp(271, 0, 270, 92) - softClamp(270, 0, 270, 92)
    assert.ok(newSlope > 0.35, `新余量下 270px 处每 px 位移约 ${newSlope.toFixed(3)}，手感轻于旧版`)
    assert.ok(newSlope > oldSlope * 1.5, '新余量斜率显著高于旧版 32% 视口余量')
  } finally {
    globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = prevMeta
    if (prevMeta === undefined) delete globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
    setPageRouteProvider(() => '')
  }
})

test('二期 B：background / waveColor / panelCornerBackground 正交解耦', async () => {
  const { resolvePullBackdrop } = await import('../dist/kit-page/pull-down-policy.js')
  const { setPageRouteProvider } = await import('../dist/utils/page-route.js')
  const prevMeta = globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
  globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = { 'pages/custom/index': 'custom', 'pages/default/index': 'default' }
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 24, height: 32 } })
  const lipOf = (entry) => entry.container.querySelector('.mptk-wave__svg--inverted')?.style.backgroundImage ?? ''
  try {
    setPageRouteProvider(() => 'pages/custom/index')

    // 1) 仅 waveColor：露出区底板回落导航栏 / 页面默认色，唇边用显式值
    const onlyWaveNav = resolvePullBackdrop({ waveColor: '#F6C96F', hasNavBar: true, dark: false, gradientHeight: 84 })
    assert.equal(onlyWaveNav.background, 'var(--mptk-surface-1)')
    assert.equal(onlyWaveNav.waveColor, '#F6C96F')
    const onlyWavePlain = resolvePullBackdrop({ waveColor: '#F6C96F', hasNavBar: false, dark: false, gradientHeight: 84 })
    assert.equal(onlyWavePlain.background, 'var(--mptk-surface-base)')
    assert.equal(onlyWavePlain.waveColor, '#F6C96F')

    let entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 45, waveColor: '#F6C96F', onRefresh: () => {} },
    }, '内容'))
    assert.equal(motionOf(entry.container).backdropBackground, 'var(--mptk-surface-base)', '无导航栏默认底板')
    moveTo(entry, 60)
    assert.match(lipOf(entry), /%23F6C96F/, '仅传 waveColor 时唇边即显式色')
    entry.unmount()

    entry = mount(h(KitPage, {
      scroll: true,
      navBar: { title: '订单' },
      pullDownRefresh: { threshold: 45, waveColor: '#F6C96F', onRefresh: () => {} },
    }, '内容'))
    assert.equal(motionOf(entry.container).backdropBackground, 'var(--mptk-surface-1)', '有导航栏默认底板')
    moveTo(entry, 60)
    assert.match(lipOf(entry), /%23F6C96F/)
    entry.unmount()

    // 2) 仅传 background（纵向渐变）：唇边保持语义页面底色，不被渐变末色覆盖
    const vertical = { type: 'linear', direction: 'vertical', stops: [{ offset: 0, color: '#111111' }, { offset: 1, color: '#222222' }] }
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 45, background: vertical, onRefresh: () => {} },
    }, '内容'))
    moveTo(entry, 60)
    assert.match(lipOf(entry), /%23f2f3f5/, '唇边保持页面底色，不取纵向渐变末色')
    assert.doesNotMatch(lipOf(entry), /%23222222/)
    entry.unmount()

    // 3) background 与 waveColor 同时传：互不干扰
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 45, background: '#112233', waveColor: '#F6C96F', onRefresh: () => {} },
    }, '内容'))
    assert.equal(motionOf(entry.container).backdropBackground, '#112233')
    moveTo(entry, 60)
    assert.match(lipOf(entry), /%23F6C96F/)
    entry.unmount()

    // 4) 仅传 backdropBackground（纯刷新）：不再劫持底板与唇边
    entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 45, backdropBackground: '#abcdef', onRefresh: () => {} },
    }, '内容'))
    assert.equal(motionOf(entry.container).backdropBackground, 'var(--mptk-surface-base)', '纯刷新底板不被 backdropBackground 劫持')
    moveTo(entry, 60)
    assert.match(lipOf(entry), /%23f2f3f5/, '纯刷新唇边不被 backdropBackground 劫持')
    assert.doesNotMatch(lipOf(entry), /%23abcdef/)
    entry.unmount()

    // 5) panel 二楼：waveColor 同步给下两角补底圆角，显式 panelCornerBackground 优先
    const panelEntry = mount(h(KitPage, {
      scroll: true,
      secondFloor: {
        mode: 'panel',
        height: 460,
        threshold: 140,
        waveColor: '#F6C96F',
        content: h('span', { id: 'sf-panel' }, '二楼'),
      },
    }, '一楼'))
    moveTo(panelEntry, 140)
    settle(panelEntry)
    await flush()
    await wait(390)
    const corners = panelEntry.container.querySelector('.mptk-kit-second-floor__panel-corners')
    assert.ok(corners !== null, 'panel 展开后渲染底部圆角补底')
    assert.equal(reactPropsOf(corners).style.backgroundColor, '#F6C96F', '未传 panelCornerBackground 时回落 waveColor')
    panelEntry.unmount()

    const explicitEntry = mount(h(KitPage, {
      scroll: true,
      secondFloor: {
        mode: 'panel',
        height: 460,
        threshold: 140,
        waveColor: '#F6C96F',
        panelCornerBackground: '#123456',
        content: h('span', { id: 'sf-panel-2' }, '二楼'),
      },
    }, '一楼'))
    moveTo(explicitEntry, 140)
    settle(explicitEntry)
    await flush()
    await wait(390)
    const explicitCorners = explicitEntry.container.querySelector('.mptk-kit-second-floor__panel-corners')
    assert.equal(reactPropsOf(explicitCorners).style.backgroundColor, '#123456', '显式 panelCornerBackground 优先于 waveColor')
    explicitEntry.unmount()
  } finally {
    globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = prevMeta
    if (prevMeta === undefined) delete globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
    setPageRouteProvider(() => '')
  }
})

test('KitPage 路由快照：隐藏页重渲染不随栈顶路由串页', async () => {
  const { setPageRouteProvider } = await import('../dist/utils/page-route.js')
  const prevMeta = globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
  globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = {
    'pages/custom/index': 'custom',
    'pages/default/index': 'default',
  }
  configureSafeArea({ statusBarHeight: 59, menuButton: { top: 63, height: 32 } })
  try {
    setPageRouteProvider(() => 'pages/custom/index')
    const entry = mount(h(KitPage, {
      scroll: true,
      pullDownRefresh: { threshold: 80, onRefresh: () => {} },
    }, '内容'))
    assert.deepEqual(motionOf(entry.container).thresholds, [139], '首帧按页面 A（custom）算几何')
    setPageRouteProvider(() => 'pages/default/index')
    viewport(entry, 640)
    assert.deepEqual(motionOf(entry.container).thresholds, [139], 'A 重渲染仍锁定 A 的导航样式，不读栈顶 B')
    entry.unmount()
  } finally {
    globalThis.__MPTK_PAGE_NAVIGATION_STYLES__ = prevMeta
    if (prevMeta === undefined) delete globalThis.__MPTK_PAGE_NAVIGATION_STYLES__
    setPageRouteProvider(() => '')
  }
})

test('scroll.mode=custom：不渲染内容包裹层、MotionScroll 接 custom、安全区告警与 harness 兼容', async () => {
  const flow = mount(h(KitPage, { scroll: true }, '普通内容'))
  assert.equal(motionOf(flow.container).scrollMode, 'flow', '默认 flow 保持原滚动模式')
  assert.ok(flow.container.querySelector('.mptk-kit-page__content'), 'flow 仍渲染内容包裹层')
  flow.unmount()

  const warnings = []
  const original = console.warn
  console.warn = (...args) => warnings.push(args.map(String).join(' '))
  let custom
  try {
    custom = mount(h(KitPage, { scroll: { mode: 'custom' } }, h('div', { className: 'custom-child' }, '内容')))
  } finally {
    console.warn = original
  }
  assert.equal(motionOf(custom.container).scrollMode, 'custom')
  assert.equal(custom.container.querySelector('.mptk-kit-page__content'), null, 'custom 不再包内容层')
  assert.ok(custom.container.querySelector('.custom-child'), 'children 直接进滚动区')
  assert.equal(typeof reactPropsOf(custom.container.querySelector('.mptk-kit-page__scroll')).onClick, 'function', '收起二楼引导的点击接管挂到滚动外壳')
  assert.equal(warnings.some((item) => item.includes('safeAreaBottom 不生效')), false, '未显式传 safeAreaBottom 不刷屏')
  custom.unmount()

  let warned
  const secondWarnings = []
  console.warn = (...args) => secondWarnings.push(args.map(String).join(' '))
  try {
    warned = mount(h(KitPage, { scroll: { mode: 'custom', safeAreaBottom: true } }, '内容'))
  } finally {
    console.warn = original
  }
  assert.ok(secondWarnings.some((item) => item.includes('safeAreaBottom 不生效')), '显式 safeAreaBottom 必须开发期告警')
  assert.equal(warned.container.querySelector('.mptk-kit-page__content--safe-bottom'), null)
  warned.unmount()
})

test('onViewport 消费 stageHeight 作为舞台高度，height 仅作兜底', () => {
  const entry = mount(h(KitPage, { scroll: true }, '内容'))
  fireMotion(entry, 'onViewport', { width: 375, height: 600, stageHeight: 700 })
  assert.equal(entry.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '700px')
  entry.unmount()

  const legacy = mount(h(KitPage, { scroll: true }, '内容'))
  viewport(legacy, 640)
  assert.equal(legacy.container.querySelector('.mptk-kit-page__content')?.style.minHeight, '640px', '缺 stageHeight 回落 height')
  legacy.unmount()
})

test('hasDirectScrollView 穿透 React.Fragment 并保留直接子节点判定', () => {
  assert.equal(hasDirectScrollView(h(React.Fragment, null, h(ScrollView, null, 'x')), ScrollView), true)
  assert.equal(hasDirectScrollView(h(React.Fragment, null, h('div', null, 'x')), ScrollView), false)
  assert.equal(hasDirectScrollView(h('div', null, h(ScrollView, null, 'x')), ScrollView), false)
})

test('KitPage 导航栏双击回顶：自定义导航栏走双击手势、原生导航栏挂 enable-back-to-top、可关闭', () => {
  const entry = mount(h(KitPage, { scroll: true, navBar: { title: 'T', showBack: false } }, '内容'))
  const navTap = reactPropsOf(entry.container.querySelector('mptk-view.mptk-navbar')).onClick
  assert.equal(typeof navTap, 'function', '自定义导航栏根节点挂了双击回顶')
  React.act(() => { navTap() })
  React.act(() => { navTap() })
  assert.equal(motionOf(entry.container).scrollToTopToken, 1, '双击导航栏触发内置滚动回顶')
  assert.equal(motionOf(entry.container).enableBackToTop, false, '自定义导航栏不叠挂原生 enable-back-to-top')
  entry.unmount()

  const presetOff = mount(h(KitPage, {
    scroll: true,
    navBar: { title: 'T', showBack: false, enableBackToTop: false },
  }, '内容'))
  const presetTap = reactPropsOf(presetOff.container.querySelector('mptk-view.mptk-navbar')).onClick
  React.act(() => { presetTap() })
  React.act(() => { presetTap() })
  assert.equal(motionOf(presetOff.container).scrollToTopToken, null, 'navBar.enableBackToTop=false 关闭双击回顶')
  presetOff.unmount()

  const pageOff = mount(h(KitPage, {
    scroll: true,
    enableBackToTop: false,
    navBar: { title: 'T', showBack: false },
  }, '内容'))
  const pageOffTap = reactPropsOf(pageOff.container.querySelector('mptk-view.mptk-navbar')).onClick
  React.act(() => { pageOffTap() })
  React.act(() => { pageOffTap() })
  assert.equal(motionOf(pageOff.container).scrollToTopToken, null, 'KitPage enableBackToTop=false 关掉自定义导航栏双击')
  pageOff.unmount()

  const native = mount(h(KitPage, { scroll: true }, '内容'))
  assert.equal(motionOf(native.container).enableBackToTop, true, '原生导航栏页开启 scroll-view enable-back-to-top')
  native.unmount()

  const nativeOff = mount(h(KitPage, { scroll: true, enableBackToTop: false }, '内容'))
  assert.equal(motionOf(nativeOff.container).enableBackToTop, false, '原生导航栏页也可手动关闭')
  nativeOff.unmount()

  const legacyOff = mount(h(KitPage, { scroll: false, enableBackToTop: false }, h(ScrollView, null, '内容')))
  assert.equal(scrollViewProps().at(-1).enableBackToTop, undefined, '兼容路径关闭时不注入 enable-back-to-top')
  legacyOff.unmount()
})
