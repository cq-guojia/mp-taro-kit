/**
 * 滚动容器 custom 模式与跨引擎布局原语回归：
 * 环境/基础库门禁、motion-scroll 原语结构、GridView / ListView 双通道渲染、类型声明零诊断。
 */
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { installDom, setRenderer, mount, cleanupDom } from './helpers/dom.mjs'
import { preResolve } from './helpers/resolve.mjs'
import { typeDiagnostics } from './helpers/typecheck.mjs'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relative) => readFileSync(join(root, relative), 'utf8')
const nativeRoot = join(root, 'scripts/plugin/native')

const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client'])
const reactUrl = JSON.stringify(PRE_RESOLVED.get('react'))

const componentsStub = `
import { createElement } from ${reactUrl}
const make = (tag) => (props) => {
  const { children, className, style, ...rest } = props
  const attrs = {}
  if (className !== undefined) attrs.class = className
  if (typeof style === 'string') attrs.style = style
  else if (style !== undefined && style !== null) attrs.style = style
  for (const [key, value] of Object.entries(rest)) {
    if (value === undefined || value === null || typeof value === 'function') continue
    const name = 'data-' + key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    attrs[name] = typeof value === 'object' ? JSON.stringify(value) : String(value)
  }
  return createElement(tag, attrs, children)
}
export const View = make('mptk-view')
export const GridView = make('mptk-grid-view-native')
export const ListView = make('mptk-list-view-native')
export const Slot = make('mptk-slot')
`
const taroStub = `
export default {
  getCurrentInstance: () => ({ page: globalThis.__mptkLayoutPage }),
  getCurrentPages: () => [],
  getRenderer: () => globalThis.__mptkLayoutRenderer ?? 'webview',
  getApp: () => globalThis.__mptkLayoutApp,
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
    if (url.endsWith('.css') || url.endsWith('.scss')) return { format: 'module', shortCircuit: true, source: 'export {}' }
    return next(url, context)
  },
})

installDom()
const React = await import('react')
const { createRoot } = await import('react-dom/client')
setRenderer({ React, createRoot, act: React.act })
const h = React.createElement

const { isWeappEnv, baseLibAtLeast, readBaseLibVersion } = await import('../dist/utils/env.js')
const { resolveGridEngine, resolveListEngine } = await import('../dist/utils/layout-engine.js')
const { configureSafeArea } = await import('../dist/utils/safe-area.js')
const { configureCssLength, resetCssLengthForTests } = await import('../dist/utils/css-length.js')
const { GridView } = await import('../dist/grid-view/index.js')
const { ListView } = await import('../dist/list-view/index.js')
const { ScrollSection } = await import('../dist/scroll-section/index.js')

function setEnv({ env, renderer, sdkVersion }) {
  process.env.TARO_ENV = env
  globalThis.__mptkLayoutPage = renderer === undefined ? undefined : { renderer }
  if (sdkVersion === undefined) delete globalThis.wx
  else {
    globalThis.wx = {
      getAppBaseInfo: () => ({ SDKVersion: sdkVersion }),
      getSystemInfoSync: () => ({ SDKVersion: sdkVersion }),
    }
  }
}

beforeEach(() => {
  installDom()
  configureSafeArea({ bottomInset: 0 })
  configureCssLength({ pxTransform: (value) => `${value / 2}px`, windowWidth: 375 })
})

afterEach(async () => {
  delete process.env.TARO_ENV
  delete globalThis.wx
  delete globalThis.__mptkLayoutPage
  resetCssLengthForTests()
  await cleanupDom()
})

test('环境与基础库门禁：H5 / weapp 双端与 2.30.4 / 3.0.0 版本边界', () => {
  setEnv({ env: 'h5', renderer: 'skyline', sdkVersion: '3.9.0' })
  assert.equal(isWeappEnv(), false)
  assert.equal(resolveGridEngine('native'), 'css', 'H5 绝不渲染原生 GridView')
  assert.equal(resolveListEngine(), 'css', 'H5 绝不渲染原生 ListView')

  setEnv({ env: 'weapp', renderer: 'skyline', sdkVersion: '2.20.0' })
  assert.equal(isWeappEnv(), true)
  assert.equal(resolveGridEngine('native'), 'native', 'Skyline 不依赖基础库兼容门禁')
  assert.equal(resolveListEngine(), 'native')
  assert.equal(resolveGridEngine('css'), 'css', 'fallback=css 强制降级')

  setEnv({ env: 'weapp', renderer: 'webview', sdkVersion: '2.30.3' })
  assert.equal(resolveGridEngine('native'), 'css', '< 2.30.4 无官方兼容实现')
  assert.equal(resolveListEngine(), 'css')
  setEnv({ env: 'weapp', renderer: 'webview', sdkVersion: '2.30.4' })
  assert.equal(resolveGridEngine('native'), 'css', '2.30.4~2.99 的 padding 不完善，统一 CSS 兜底')
  setEnv({ env: 'weapp', renderer: 'webview', sdkVersion: '2.99.99' })
  assert.equal(resolveGridEngine('native'), 'css')
  setEnv({ env: 'weapp', renderer: 'webview', sdkVersion: '3.0.0' })
  assert.equal(resolveGridEngine('native'), 'native', '3.0.0+ WebView 兼容实现完整支持 padding')

  assert.equal(baseLibAtLeast('3.0.0'), true)
  assert.equal(baseLibAtLeast('3.0.1'), false)
  setEnv({ env: 'weapp', renderer: 'webview' })
  assert.equal(readBaseLibVersion(), '')
  assert.equal(baseLibAtLeast('2.30.4'), false, '版本缺失按不满足处理')
})

test('motion-scroll 原生结构：三外壳首帧定型、custom 直挂 slot 且位移层外移并整层穿透', () => {
  const manifest = require(join(nativeRoot, 'manifest.cjs'))
  const shells = ['motion-scroll', 'motion-scroll-custom', 'motion-scroll-custom-fallback']
  for (const name of shells) {
    const scroll = manifest.COMPONENTS.find((item) => item.name === name)
    assert.ok(scroll.props.includes('scroll-mode'), `${name} manifest 缺 scroll-mode`)
    assert.match(read(`scripts/plugin/native/components/${name}/index.js`), /motion-scroll-definition\.js/)
  }

  const flowWxml = read('scripts/plugin/native/components/motion-scroll/index.wxml')
  assert.doesNotMatch(flowWxml, /mptk-surface-track/, 'flow 壳不位移 track')
  assert.match(flowWxml, /wx:if="\{\{_worklet\}\}"/)
  assert.match(flowWxml, /<scroll-view wx:else/)

  for (const name of ['motion-scroll-custom', 'motion-scroll-custom-fallback']) {
    const wxml = read(`scripts/plugin/native/components/${name}/index.wxml`)
    assert.doesNotMatch(wxml, /wx:if|wx:elif|wx:else/, `${name} 不得有挂载期分支切换`)
    assert.match(wxml, /<scroll-view[^>]*>\s*<slot \/>\s*<\/scroll-view>/, `${name} scroll-view 内必须零中间 view`)
    assert.match(wxml, /id="mptk-surface-track"[^>]*backdropInteractive \? 'mptk-motion-scroll__passive'[^>]*>[\s\S]*?<slot name="leading" \/>[\s\S]*?<scroll-view/, `${name} track 必须整层穿透并包裹 leading 与 scroll-view`)
    assert.match(wxml, /<\/view>\s*<view id="mptk-header"/, `${name} track 必须在 header 前闭合`)
    assert.match(wxml, /type="custom" enhanced/)
    assert.doesNotMatch(wxml, /mptk-motion-scroll__content|mptk-motion-scroll__leading--custom/, `${name} 不得包内容层或空类名`)
    const wxss = read('scripts/plugin/native/shared/motion-scroll.wxss')
    assert.match(wxss, /\.mptk-motion-scroll__track\s*\{[^}]*box-sizing:\s*border-box/)
    assert.match(wxss, /\.mptk-motion-scroll__viewport--custom\s*\{[^}]*background-color:\s*var\(--mptk-surface-base\)/)
    assert.match(read(`scripts/plugin/native/components/${name}/index.wxss`), /@import\s+"\.\.\/\.\.\/shared\/motion-scroll\.wxss";/, `${name} wxss 必须引用共享产物，不得内联拷贝`)
  }

  const customWorklet = read('scripts/plugin/native/components/motion-scroll-custom/index.wxml')
  assert.ok(customWorklet.indexOf('id="mptk-surface-track"') < customWorklet.indexOf('native-view="scroll-view"'), 'track 必须在手势 handler 外层，不得插在 handler 与 scroll-view 之间')
  assert.match(customWorklet, /native-view="scroll-view"[^>]*>\s*<scroll-view\b/, 'native-view="scroll-view" 手势的直接子节点必须是 scroll-view')
  assert.doesNotMatch(read('scripts/plugin/native/components/motion-scroll-custom-fallback/index.wxml'), /vertical-drag-gesture-handler/)

  const js = read('scripts/plugin/native/shared/motion-scroll-definition.js')
  assert.match(js, /scrollMode:\s*\{\s*type:\s*String,\s*value:\s*'flow'/)
  assert.match(js, /_scrollMode === 'custom' \? '#mptk-surface-track' : '#mptk-surface'/)
  assert.match(js, /scrollMode 挂载期不可变/)
})

function loadNativeScroll({ worklet, scrollMode = 'flow', renderer = worklet ? 'skyline' : 'webview', query } = {}) {
  const shell = scrollMode === 'custom'
    ? (worklet ? 'motion-scroll-custom' : 'motion-scroll-custom-fallback')
    : 'motion-scroll'
  const file = join(nativeRoot, 'components', shell, 'index.js')
  delete require.cache[require.resolve(file)]
  let definition
  const previousWx = globalThis.wx
  const previousComponent = globalThis.Component
  if (worklet) {
    globalThis.wx = {
      worklet: { shared: (value) => ({ value }), runOnJS: (cb) => (...args) => cb(...args), timing: (v) => v, Easing: {} },
      getSkylineInfoSync: () => ({ isSupported: true }),
      nextTick: (fn) => fn(),
    }
  } else {
    globalThis.wx = undefined
  }
  globalThis.Component = (def) => { definition = def }
  try {
    require(file)
  } finally {
    globalThis.Component = previousComponent
  }
  const events = []
  const bound = []
  const instance = {
    renderer,
    data: {
      ...(definition.data || {}),
      ...Object.fromEntries(Object.entries(definition.properties).map(([key, prop]) => [key, prop.value])),
      scrollMode,
    },
    setData(patch, callback) { Object.assign(this.data, patch); if (typeof callback === 'function') callback() },
    triggerEvent(name, detail) { events.push({ name, detail }) },
    applyAnimatedStyle(selector) { bound.push(selector) },
    createSelectorQuery() {
      if (query) return query()
      const results = []
      const q = {
        select: () => ({
          boundingClientRect: (cb) => {
            const rect = { width: 375, height: 667 }
            results.push(rect)
            if (typeof cb === 'function') cb(rect)
            return q
          },
          exec: (cb) => { if (typeof cb === 'function') cb(results) },
        }),
        exec: (cb) => { if (typeof cb === 'function') cb(results) },
      }
      return q
    },
    ...definition.methods,
  }
  try {
    for (const fn of Object.values(definition.lifetimes)) fn.call(instance)
  } finally {
    globalThis.wx = previousWx
  }
  return { definition, instance, events, bound }
}

test('motion-scroll custom 模式：位移目标切 track、headerOverlay 留白与 leadingTop 归零、挂载期不可变告警', () => {
  const flow = loadNativeScroll({ worklet: true, scrollMode: 'flow' })
  assert.equal(flow.bound[0], '#mptk-surface', 'flow 模式维持原位移目标')

  const custom = loadNativeScroll({ worklet: true, scrollMode: 'custom' })
  assert.equal(custom.instance.data._scrollMode, 'custom')
  assert.equal(custom.bound[0], '#mptk-surface-track', 'custom 模式位移目标外移到 track')

  custom.instance.data.headerHeight = 64
  custom.instance.data.headerOverlay = false
  custom.instance._syncConfig()
  assert.equal(custom.instance.data._leadingStyle, 'top: 0px;', 'custom 下 leadingTop 必须归零，避免 2 × headerHeight')
  assert.equal(custom.instance.data._contentStyle, '')
  assert.equal(custom.instance.data._trackStyle, 'padding-top: 64px;', '顶部留白写在 track padding-top 缩减滚区')

  custom.instance.data.headerOverlay = true
  custom.instance._syncConfig()
  assert.equal(custom.instance.data._trackStyle, '', 'headerOverlay 时不留顶部内边距')

  const warnings = []
  const original = console.warn
  console.warn = (...args) => warnings.push(args.map(String).join(' '))
  try {
    const webviewCustom = loadNativeScroll({ worklet: false, scrollMode: 'custom' })
    webviewCustom.definition.observers.scrollMode.call(webviewCustom.instance, 'flow')
    assert.equal(webviewCustom.instance.data._scrollMode, 'custom', '运行期切换不得改分支')
    assert.ok(warnings.some((item) => item.includes('挂载期不可变')), '运行期切换必须告警')
  } finally {
    console.warn = original
  }
})

test('onViewport 载荷拆分 height 与 stageHeight（单次批量查询）', () => {
  const rects = {
    '#mptk-scroll-view': { width: 375, height: 600 },
    '.mptk-motion-scroll': { width: 375, height: 700 },
  }
  let execCount = 0
  const query = () => {
    const selectors = []
    const q = {
      select(selector) { selectors.push(selector); return q },
      boundingClientRect() { return q },
      exec(cb) {
        execCount += 1
        cb(selectors.map((selector) => rects[selector]))
      },
    }
    return q
  }
  const { events } = loadNativeScroll({ worklet: false, scrollMode: 'custom', query })
  const viewport = events.find((item) => item.name === 'viewport')
  assert.equal(execCount, 1, '滚区与舞台高度应合并为单次 createSelectorQuery exec')
  assert.deepEqual(viewport?.detail, { width: 375, height: 600, stageHeight: 700 })
})

test('GridView 双通道：原生属性按设备 px 折算并叠加安全区；CSS 分支贪心分栏与空态', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const props = {
    items,
    keyExtractor: (item) => item.id,
    renderItem: (item) => h('span', null, item.id),
    crossAxisCount: 2,
    mainAxisGap: 20,
    crossAxisGap: 10,
    padding: [10, 20, 30, 40],
    safeAreaBottom: true,
  }

  configureSafeArea({ bottomInset: 34 })
  setEnv({ env: 'weapp', renderer: 'skyline', sdkVersion: '3.4.0' })
  const native = mount(h(GridView, { ...props, type: 'masonry' }))
  const nativeNode = native.container.querySelector('mptk-grid-view-native')
  assert.ok(nativeNode, 'Skyline weapp 应渲染原生 grid-view')
  assert.equal(nativeNode.getAttribute('data-type'), 'masonry')
  assert.equal(nativeNode.getAttribute('data-cross-axis-count'), '2')
  assert.equal(nativeNode.getAttribute('data-main-axis-gap'), '10', '20 稿 → 10px')
  assert.equal(nativeNode.getAttribute('data-cross-axis-gap'), '5', '10 稿 → 5px')
  assert.equal(nativeNode.getAttribute('data-padding'), '[5,10,49,20]', '30 稿 → 15px + 34px 安全区')
  assert.equal(nativeNode.querySelectorAll('.mptk-grid-view__item').length, 3)
  native.unmount()

  setEnv({ env: 'h5', renderer: 'skyline', sdkVersion: '3.9.0' })
  const cssMasonry = mount(h(GridView, {
    ...props,
    type: 'masonry',
    estimateItemHeight: (item) => ({ a: 100, b: 50, c: 60 })[item.id],
  }))
  assert.equal(cssMasonry.container.querySelector('mptk-grid-view-native'), null, 'H5 不得渲染原生 grid-view')
  const columns = cssMasonry.container.querySelectorAll('.mptk-grid-view__column')
  assert.equal(columns.length, 2)
  assert.deepEqual([...columns[0].querySelectorAll('.mptk-grid-view__item')].map((n) => n.textContent), ['a'])
  assert.deepEqual([...columns[1].querySelectorAll('.mptk-grid-view__item')].map((n) => n.textContent), ['b', 'c'], '贪心最矮列：b 50 + c 60 落在第 2 列')
  assert.doesNotMatch(cssMasonry.container.querySelector('.mptk-grid-view--masonry').getAttribute('style') ?? '', /column-gap/, 'CSS 瀑布流不用 flex column-gap')
  assert.match(columns[1].getAttribute('style') ?? '', /margin-left:\s*5px/, '列间距走 margin-left 兼容老 WebView（10 稿 → 5px）')
  assert.match(columns[1].querySelectorAll('.mptk-grid-view__item')[1].getAttribute('style') ?? '', /margin-top:\s*10px/, '项间距走 margin-top 兼容老 WebView（20 稿 → 10px）')
  cssMasonry.unmount()

  const roundRobin = mount(h(GridView, {
    ...props,
    type: 'masonry',
    fallback: 'css',
    safeAreaBottom: false,
  }))
  const rrColumns = roundRobin.container.querySelectorAll('.mptk-grid-view__column')
  assert.deepEqual([...rrColumns[0].querySelectorAll('.mptk-grid-view__item')].map((n) => n.textContent), ['a', 'c'], '无估算按序轮询分栏')
  roundRobin.unmount()

  const aligned = mount(h(GridView, { ...props, type: 'aligned', crossAxisCount: 3, fallback: 'css', safeAreaBottom: false }))
  const alignedRoot = aligned.container.querySelector('.mptk-grid-view--aligned')
  assert.ok(alignedRoot?.className.includes('mptk-grid-view--css'))
  assert.match(alignedRoot.getAttribute('style'), /display:\s*flex;\s*flex-direction:\s*column/)
  const alignedRow = alignedRoot.querySelector('.mptk-grid-view__row')
  assert.ok(alignedRow, 'aligned 档应按行包裹避免 flex-wrap 亚像素折行')
  assert.match(alignedRow.getAttribute('style'), /flex-direction:\s*row/)
  assert.doesNotMatch(alignedRoot.innerHTML, /0\.01px/, '不得残留 0.01px 亚像素补丁')
  aligned.unmount()

  const empty = mount(h(GridView, { ...props, items: [] }))
  assert.equal(empty.container.innerHTML, '', '空数组不渲染空 grid-view')
  empty.unmount()
})

test('ListView 双通道与 ScrollSection 容器', () => {
  const props = {
    items: [{ id: 1 }, { id: 2 }],
    keyExtractor: (item) => item.id,
    renderItem: (item) => h('span', null, String(item.id)),
    padding: [10, 20, 30, 40],
    safeAreaBottom: true,
  }
  configureSafeArea({ bottomInset: 34 })

  setEnv({ env: 'weapp', renderer: 'skyline', sdkVersion: '3.4.0' })
  const native = mount(h(ListView, props))
  const nativeNode = native.container.querySelector('mptk-list-view-native')
  assert.ok(nativeNode, 'Skyline weapp 应渲染原生 list-view')
  assert.equal(nativeNode.getAttribute('data-padding'), '[5,10,49,20]')
  assert.equal(nativeNode.querySelectorAll('.mptk-list-view__item').length, 2)
  native.unmount()

  setEnv({ env: 'weapp', renderer: 'webview', sdkVersion: '3.4.0' })
  const webview = mount(h(ListView, props))
  assert.equal(webview.container.querySelector('mptk-list-view-native'), null, 'WebView 不渲染原生 list-view')
  const cssRoot = webview.container.querySelector('.mptk-list-view--css')
  assert.ok(cssRoot)
  assert.match(cssRoot.getAttribute('style'), /calc\(49px\)/, 'CSS 安全区叠加：15px + 34px 折入底部内边距')
  assert.equal(cssRoot.querySelectorAll('.mptk-list-view__item').length, 2)
  webview.unmount()

  const empty = mount(h(ListView, { ...props, items: [] }))
  assert.equal(empty.container.innerHTML, '')
  empty.unmount()

  const section = mount(h(ScrollSection, { className: 'index-top' }, 'top'))
  const sectionNode = section.container.querySelector('.mptk-scroll-section.index-top')
  assert.ok(sectionNode, 'ScrollSection 输出单块容器')
  assert.equal(sectionNode.textContent, 'top')
  section.unmount()
})

test('三个新出口的 .d.ts 在宿主真类型环境下零诊断', () => {
  const probes = [
    ['src/__probe-scroll-layout.tsx', `import { ScrollSection } from ${JSON.stringify(join(root, 'dist/scroll-section/index'))};
import { GridView, type GridViewProps, type GridViewType, type GridViewFallback, type GridViewPadding } from ${JSON.stringify(join(root, 'dist/grid-view/index'))};
import { ListView, type ListViewProps, type ListViewPadding } from ${JSON.stringify(join(root, 'dist/list-view/index'))};
type Item = { id: string; title: string };
const type: GridViewType = 'masonry';
const fallback: GridViewFallback = 'native';
const padding: GridViewPadding = [20, 20, 140, 20];
const listPadding: ListViewPadding = [16, 24, 32, 24];
const gridProps: GridViewProps<Item> = {
  type, fallback, padding,
  items: [{ id: '1', title: 't' }],
  keyExtractor: (item) => item.id,
  renderItem: (item) => <ScrollSection>{item.title}</ScrollSection>,
  crossAxisCount: 2, mainAxisGap: 20, crossAxisGap: 20, safeAreaBottom: true,
  estimateItemHeight: (item) => item.title.length * 20,
};
const listProps: ListViewProps<Item> = {
  padding: listPadding,
  items: [{ id: '1', title: 't' }],
  keyExtractor: (item) => item.id,
  renderItem: (item) => <ScrollSection>{item.title}</ScrollSection>,
  safeAreaBottom: true,
};
export const grid = <GridView {...gridProps} />;
export const list = <ListView {...listProps} />;
`],
  ]
  for (const [relative, source] of probes) {
    assert.deepEqual(typeDiagnostics(resolve(root, relative), source), [], `${relative} 类型探针有诊断`)
  }
})
