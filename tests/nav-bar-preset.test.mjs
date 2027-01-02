/**
 * 导航栏命名预设档案与滚动渐显配置自检：
 * - 档案注册 / extends 继承 / 循环引用保护 / 对象字段级合并 / 回调替换覆盖；
 * - open 槽位渲染与 availableWidth 计算；
 * - NavBarPresetMap 类型探针（未声明时任意 string，declare module 后有补全且非法名报错）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preResolve } from './helpers/resolve.mjs'
import { makeComponentsStub } from './helpers/components-stub.mjs'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'
import { typeDiagnostics } from './helpers/typecheck.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/server'])
const componentsStub = makeComponentsStub(PRE_RESOLVED.get('react'))
const taroStub = `
const noop = () => {}
export const useDidShow = noop
export const useDidHide = noop
export default {
  createSelectorQuery: () => ({ select: () => ({ boundingClientRect: () => {} }), exec: (cb) => cb([null]) }),
  getCurrentInstance: () => ({ page: { route: 'pages/test/index' } }),
  getApp: () => undefined,
${TARO_COMMON_API}}
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/components') return { url: 'mptk-nav-preset:components', shortCircuit: true }
    if (specifier === '@tarojs/taro') return { url: 'mptk-nav-preset:taro', shortCircuit: true }
    if (PRE_RESOLVED.has(specifier)) return { url: PRE_RESOLVED.get(specifier), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk-nav-preset:components') return { format: 'module', shortCircuit: true, source: componentsStub }
    if (url === 'mptk-nav-preset:taro') return { format: 'module', shortCircuit: true, source: taroStub }
    return next(url, context)
  },
})

const React = await import('react')
const server = await import('react-dom/server')
const render = server.renderToStaticMarkup ?? server.default.renderToStaticMarkup
const h = React.createElement

const {
  NAV_BAR_SCROLL_FADE_DEFAULTS,
  NavBar,
  getNavBarPresets,
  resolveNavBarExtraHeight,
  resolveNavBarProps,
  setNavBarPresets,
} = await import('../dist/nav-bar/index.js')
const { configureSafeArea } = await import('../dist/utils/safe-area.js')
const { resetKitForTests } = await import('../dist/testing/index.js')

const baseProps = () => ({
  statusBarHeight: 20,
  menuButton: { top: 30, height: 32, left: 300, width: 87 },
})

test('NavBar 档案：注册 / 获取 / extends 继承 / 字段级合并 / 回调替换覆盖', () => {
  resetKitForTests()
  assert.deepEqual(getNavBarPresets(), {})
  let aCalls = 0
  let bCalls = 0
  let fadeCalls = 0
  let pageFadeCalls = 0
  const presetA = {
    immersed: true,
    title: 'A',
    align: 'left',
    scrollFade: { start: 10, end: 100, mode: 'overlay', background: '#111', borderBottom: true },
    onBack: () => { aCalls += 1 },
    onScrollStateChange: () => { fadeCalls += 1 },
  }
  const presetB = {
    extends: 'base',
    title: 'B',
    scrollFade: { end: 200, mode: 'crossfade' },
    onBack: () => { bCalls += 1 },
  }
  setNavBarPresets({ base: presetA, child: presetB })
  assert.equal(getNavBarPresets().base, presetA, '注册表按引用保存')

  const resolved = resolveNavBarProps({ ...baseProps(), preset: 'child', scrollFade: { start: 20 }, onScrollStateChange: () => { pageFadeCalls += 1 } }, getNavBarPresets())
  assert.equal(resolved.title, 'B', '继承链后层覆盖标题')
  assert.equal(resolved.align, 'left', '未覆盖字段沿链继承')
  assert.equal(resolved.immersed, true)
  assert.equal(resolved.scrollFade.mode, 'crossfade', 'scrollFade 对象字段级合并保留前层 mode')
  assert.equal(resolved.scrollFade.end, 200)
  assert.equal(resolved.scrollFade.start, 20, '页面覆盖只改 start')
  assert.equal(resolved.scrollFade.background, '#111')
  assert.equal(resolved.scrollFade.borderBottom, true)
  assert.equal(resolved.scrollFade.onStateChange, undefined, '嵌套 onStateChange 收敛到顶层，不双执行')
  resolved.onBack()
  resolved.onScrollStateChange(true)
  assert.equal(aCalls, 0)
  assert.equal(bCalls, 1, '同名回调页面/子档案直接替换前层')
  assert.equal(fadeCalls, 0)
  assert.equal(pageFadeCalls, 1)
  assert.equal('preset' in resolved, false, '解析产物不再携带 preset')

  const fromNested = resolveNavBarProps({
    ...baseProps(),
    preset: 'base',
    scrollFade: { onStateChange: () => { pageFadeCalls += 1 } },
  }, getNavBarPresets())
  fromNested.onScrollStateChange(true)
  assert.equal(pageFadeCalls, 2, 'scrollFade.onStateChange 与 onScrollStateChange 统一收敛')
  assert.equal(fadeCalls, 0)
})

test('NavBar 档案：回顶开关 / 回调沿 extends 链路字段级合并与页面覆盖', () => {
  resetKitForTests()
  const presetCb = () => {}
  const pageCb = () => {}
  setNavBarPresets({
    baseBtt: { enableBackToTop: false, onBackToTop: presetCb },
    childBtt: { extends: 'baseBtt' },
  })
  const inherited = resolveNavBarProps({ ...baseProps(), preset: 'childBtt' }, getNavBarPresets())
  assert.equal(inherited.enableBackToTop, false, '开关沿链继承')
  assert.equal(inherited.onBackToTop, presetCb, '回调沿链继承')
  const overridden = resolveNavBarProps(
    { ...baseProps(), preset: 'childBtt', enableBackToTop: true, onBackToTop: pageCb },
    getNavBarPresets(),
  )
  assert.equal(overridden.enableBackToTop, true, '页面覆盖开关')
  assert.equal(overridden.onBackToTop, pageCb, '页面回调替换档案回调')
  resetKitForTests()
})

test('NavBar 档案：false 关闭、true 重置默认、未注册名降级、循环引用告警不挂死', () => {
  resetKitForTests()
  const originalWarn = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    setNavBarPresets({
      custom: { scrollFade: { start: 5, end: 90, mode: 'crossfade', background: '#abc' } },
      a: { extends: 'b', title: 'A' },
      b: { extends: 'a', title: 'B', immersed: true },
    })
    const off = resolveNavBarProps({ ...baseProps(), preset: 'custom', scrollFade: false }, getNavBarPresets())
    assert.equal(off.scrollFade, false, '页面 scrollFade:false 关闭档案渐显')

    const reset = resolveNavBarProps({ ...baseProps(), preset: 'custom', scrollFade: true }, getNavBarPresets())
    assert.deepEqual(reset.scrollFade, NAV_BAR_SCROLL_FADE_DEFAULTS, 'true 走默认（80/280/overlay）')

    const missing = resolveNavBarProps({ ...baseProps(), preset: 'nope', title: '直出' }, getNavBarPresets())
    assert.equal(missing.title, '直出', '未注册名降级到页面直出 props')
    assert.equal('preset' in missing, false)

    const cycle = resolveNavBarProps({ ...baseProps(), preset: 'a' }, getNavBarPresets())
    assert.equal(cycle.title, 'A', '循环引用保护下仍按链顺序合并且不挂死')
    assert.equal(cycle.immersed, true, '父档案字段可用')
    assert.match(warnings.join('\n'), /未注册的导航栏档案/, '未注册名要告警')
    assert.match(warnings.join('\n'), /循环引用/, '循环引用要告警')
  } finally {
    console.warn = originalWarn
  }
})

test('NavBar 开放槽位：left/center/right 渲染函数收到上下文与 availableWidth；左槽覆盖自动返回', () => {
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32, left: 300, width: 87 } })
  const probe = (ctx) => h('text', { className: 'slot-probe' }, `${ctx.availableWidth}|${ctx.statusBarHeight}|${ctx.navbarHeight}|${ctx.totalHeight}|${ctx.scrolled}|${ctx.leftAction}`)
  const html = render(h(NavBar, {
    ...baseProps(),
    showBack: true,
    title: '被槽位替换',
    left: probe,
    center: probe,
    right: probe,
  }))
  assert.match(html, /class="slot-probe">300\|20\|52\|72\|false\|back</, 'menuButton.left 决定 availableWidth')
  assert.doesNotMatch(html, /mptk-navbar__back/, '自定义 left 覆盖自动返回键')
  assert.doesNotMatch(html, />被槽位替换</, '自定义 center 覆盖默认标题')

  const fallback = render(h(NavBar, {
    statusBarHeight: 20,
    menuButton: { top: 30, height: 32 },
    left: (ctx) => h('text', null, `w${ctx.availableWidth}`),
  }))
  assert.match(fallback, />w271</, '缺 menuButton.left 时按 windowWidth - 104 兜底')

  const scrolledHtml = render(h(NavBar, {
    ...baseProps(),
    variant: 'scrolled',
    left: (ctx) => h('text', { className: 'base-slot' }, `b${ctx.scrolled}`),
    scrolledLeft: (ctx) => h('text', { className: 'scrolled-slot' }, `s${ctx.scrolled}`),
    scrolledRight: (ctx) => h('text', { className: 'right-slot' }, `r${ctx.availableWidth}`),
  }))
  assert.match(scrolledHtml, /class="scrolled-slot">strue</, 'scrolled 层用 scrolledLeft 且上下文 scrolled=true')
  assert.doesNotMatch(scrolledHtml, /class="base-slot"/, 'scrolled 层不回退 base 槽位')
  assert.match(scrolledHtml, /class="right-slot">r300</)
  assert.doesNotMatch(scrolledHtml, /mptk-navbar--transparent/, 'scrolled 层不带透明类（不透明实底）')

  const transparent = render(h(NavBar, { ...baseProps(), variant: 'base', title: 'T' }))
  assert.match(transparent, /mptk-navbar--transparent/, 'base 层为透明初始态')

  const originalWarn = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    const broken = render(h(NavBar, {
      ...baseProps(),
      left: () => { throw new Error('boom') },
      title: '仍可渲染',
    }))
    assert.match(broken, />仍可渲染</, '槽位渲染函数抛错只告警，不崩导航栏')
    assert.match(warnings.join('\n'), /槽位渲染函数抛错/)
  } finally {
    console.warn = originalWarn
  }
})

test('NavBar extraHeight：内容区向下加高、内置元素锁胶囊行、自定义槽位占满整高、非法值兜底与档案合并', () => {
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32, left: 300, width: 87 } })

  // 档案继承 + 页面覆盖（resolveNavBarProps 对普通字段按层覆盖）
  setNavBarPresets({ tall: { extraHeight: 16 } })
  assert.equal(resolveNavBarProps({ ...baseProps(), preset: 'tall' }, getNavBarPresets()).extraHeight, 16, '档案 extraHeight 沿链继承')
  assert.equal(resolveNavBarProps({ ...baseProps(), preset: 'tall', extraHeight: 24 }, getNavBarPresets()).extraHeight, 24, '页面覆盖档案 extraHeight')
  resetKitForTests()

  // 归一化单一真源：未传 0、有限正数原值、负数 / 非有限数告警回落 0
  const originalWarn = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    assert.equal(resolveNavBarExtraHeight(undefined), 0)
    assert.equal(resolveNavBarExtraHeight(12.5), 12.5)
    assert.equal(resolveNavBarExtraHeight(0), 0)
    assert.equal(resolveNavBarExtraHeight(-5), 0)
    assert.equal(resolveNavBarExtraHeight(Number.NaN), 0)
    assert.equal(resolveNavBarExtraHeight(Number.POSITIVE_INFINITY), 0)
    assert.match(warnings.join('\n'), /extraHeight/, '非法值要告警')
  } finally {
    console.warn = originalWarn
  }

  // 加高渲染：内容区总高、槽位上下文、内置返回键与默认标题锁胶囊行、自定义槽位占满
  const probe = (ctx) => h('text', { className: 'slot-probe' }, `${ctx.navbarHeight}|${ctx.totalHeight}`)
  const expanded = render(h(NavBar, {
    ...baseProps(),
    showBack: true,
    title: '标题',
    extraHeight: 16,
    center: probe,
  }))
  assert.match(expanded, /class="mptk-navbar__content" style="height:68px"/, '内容区高度 = 胶囊行 52 + extraHeight 16')
  assert.match(expanded, /class="slot-probe">68\|88</, '槽位上下文透传加高后的 navbarHeight / totalHeight')
  assert.match(expanded, /class="mptk-navbar__back" style="height:52px;bottom:auto;align-self:flex-start"/, '内置返回键锁定胶囊行不随加高下沉')
  assert.match(expanded, /class="mptk-navbar__center"[^>]*align-self:stretch/, '自定义 center 占满加高后的整高，不锁胶囊行')

  const builtinCenter = render(h(NavBar, { ...baseProps(), showBack: true, title: '标题', extraHeight: 16 }))
  assert.match(builtinCenter, /class="mptk-navbar__center"[^>]*height:52px/, '默认标题锁定胶囊行')

  const withLeft = render(h(NavBar, { ...baseProps(), align: 'left', extraHeight: 16, left: probe }))
  assert.match(withLeft, /class="mptk-navbar__left" style="align-self:stretch"/, '自定义 left 槽占满加高后的内容区')

  // 未加高：无任何内联对齐样式，像素零变化
  const plain = render(h(NavBar, { ...baseProps(), showBack: true, title: '标题' }))
  assert.match(plain, /class="mptk-navbar__content" style="height:52px"/, '缺省 extraHeight 保持胶囊行高度')
  assert.doesNotMatch(plain, /align-self/, '未加高不注入内联对齐样式')

  const negative = render(h(NavBar, { ...baseProps(), title: '标题', extraHeight: -5 }))
  assert.match(negative, /class="mptk-navbar__content" style="height:52px"/, '负数 extraHeight 按 0 兜底')
})

test('NavBar 标题节点与槽位边界：图片标题不包 Text、left:null 干净隐藏、center:null 清除档案 center、胶囊避让与省略号', () => {
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32, left: 300, width: 87 } })

  const logo = render(h(NavBar, { ...baseProps(), title: h('div', { className: 'nav-logo' }, 'Logo') }))
  assert.match(logo, /class="nav-logo">Logo</)
  assert.doesNotMatch(logo, /class="mptk-navbar__title"[^>]*><div class="nav-logo"/, '非文本标题不得被包进原生 Text')

  const textTitle = render(h(NavBar, { ...baseProps(), title: '文字标题' }))
  assert.match(textTitle, /<text class="mptk-navbar__title" overflow="ellipsis" max-lines="1">文字标题<\/text>/, '文本标题透传 Skyline 单行省略属性')

  const hiddenLeft = render(h(NavBar, { ...baseProps(), left: null, title: 'T' }))
  assert.doesNotMatch(hiddenLeft, /mptk-navbar__left/, 'left:null 不渲染空左槽容器')
  assert.doesNotMatch(hiddenLeft, /mptk-navbar__back/, 'left:null 也不回退自动返回键')

  setNavBarPresets({
    'with-center': {
      center: () => h('text', { className: 'preset-center' }, '档案中心'),
      title: '档案标题',
    },
  })
  const cleared = render(h(NavBar, { ...baseProps(), preset: 'with-center', center: null, title: '页面标题' }))
  assert.doesNotMatch(cleared, /class="preset-center"/, 'center:null 清除档案 center')
  assert.match(cleared, />页面标题</, '清除后回退默认 title')
  resetKitForTests()

  const alignCenter = render(h(NavBar, { ...baseProps(), align: 'center', title: '很长很长的标题'.repeat(6) }))
  assert.match(alignCenter, /margin-left:75px;margin-right:75px/, '居中标题左右按胶囊安全区留白且不盖住返回键')
  assert.doesNotMatch(alignCenter, /padding-left:75px/, '居中容器不用 padding 铺到返回键区域，避免 Skyline 命中被吞')

  const overlayCenterNull = render(h(NavBar, {
    ...baseProps(),
    variant: 'scrolled',
    scrollFade: true,
    center: null,
    title: '恢复默认标题',
  }))
  assert.match(overlayCenterNull, />恢复默认标题</, 'overlay scrolled 在 center:null 时仍应回退渲染默认 title')
  const alignLeft = render(h(NavBar, { ...baseProps(), align: 'left', title: '靠左标题' }))
  assert.match(alignLeft, /padding-right:75px/, '靠左且无 right 槽时仍保留胶囊右边距')
  const widthFallback = render(h(NavBar, {
    statusBarHeight: 20,
    menuButton: { top: 30, height: 32, width: 87 },
    align: 'left',
    title: '兜底',
  }))
  assert.match(widthFallback, /padding-right:103px/, '缺 windowWidth 时结合 capsule width 兜底避让')

  const scss = readFileSync(resolve(root, 'src/nav-bar/style/index.scss'), 'utf8')
  assert.match(scss, /\.mptk-navbar__title\s*\{[^}]*flex-shrink:\s*var\(--mptk-s-flex-shrink\)/, '长标题允许在 flex 容器内收缩')
  assert.match(scss, /\.mptk-navbar__title\s*\{[^}]*min-width:\s*var\(--mptk-s-zero\)/, '长标题 min-width: 0')
  assert.match(scss, /\.mptk-navbar__title\s*\{[^}]*max-width:\s*var\(--mptk-s-full\)/, '长标题 max-width: 100%')
  assert.match(scss, /\.mptk-navbar__title\s*\{[^}]*text-overflow:\s*ellipsis/, '长标题省略号')
  assert.match(scss, /\.mptk-navbar__title\s*\{[^}]*white-space:\s*nowrap/)
  assert.match(scss, /\.mptk-navbar--align-center \.mptk-navbar__center\s*\{[^}]*padding-right:\s*var\(--mptk-space-2\)/, '居中标题与胶囊留呼吸间距')
  assert.match(scss, /\.mptk-navbar--align-left \.mptk-navbar__title,\s*\.mptk-navbar--align-right \.mptk-navbar__title\s*\{[^}]*margin-right:\s*var\(--mptk-space-2\)/, '左右对齐标题与胶囊留呼吸间距')
  assert.match(scss, /\.mptk-navbar__icon\s*\{[^}]*flex-shrink:\s*var\(--mptk-s-flex-none\)/, '标题前图标不被长标题压缩')
  assert.match(scss, /\.mptk-navbar--align-right \.mptk-navbar__back\s*\{[^}]*position:\s*static/, 'align-right 返回键回正常流')
  assert.match(scss, /\.mptk-navbar__back\s*\{[^}]*z-index:\s*1/, '返回键层级高于居中容器，保证可点击')
})

test('NavBarPresetMap 类型探针：未声明时可传任意 string，declare module 后有补全且非法名报错', () => {
  const entry = JSON.stringify(resolve(root, 'dist/nav-bar/index.d.ts'))
  const probe = resolve(root, 'src/__probe-nav-preset.ts')
  const untyped = typeDiagnostics(probe, `import type { NavBarPresetName } from ${entry};
const a: NavBarPresetName = 'anything';
const b: string = a;
export { b };
`)
  assert.deepEqual(untyped, [], '未声明 NavBarPresetMap 时名称退化为 string')

  const declared = typeDiagnostics(probe, `declare module ${entry} {
  interface NavBarPresetMap {
    'immersed-fade': true;
    'home-switch': true;
  }
}
import type { NavBarPresetName } from ${entry};
const ok: NavBarPresetName = 'immersed-fade';
export { ok };
`)
  assert.deepEqual(declared, [], '声明后在合法档案名上零诊断')

  const wrong = typeDiagnostics(probe, `
declare module ${entry} {
  interface NavBarPresetMap { 'immersed-fade': true }
}
import type { NavBarPresetName } from ${entry};
const bad: NavBarPresetName = 'not-declared';
export { bad };
`)
  assert.ok(wrong.length > 0, '声明后非法档案名必须报 TS 错误')

  const nonString = typeDiagnostics(probe, `import type { NavBarPresetName } from ${entry};
const bad: NavBarPresetName = 42;
export { bad };
`)
  assert.ok(nonString.length > 0, 'NavBarPresetName 不是 any（数字必须报错）')
})
