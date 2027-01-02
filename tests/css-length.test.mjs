/**
 * 内联尺寸单位统一契约自检：
 * - 对外数字尺寸统一 750 稿口径，小程序默认输出 rpx；
 * - 注入 Taro.pxTransform 后多端按转换器口径输出（如 H5 rem、designWidth 375 等）；
 * - 字符串 CSS 长度（rpx / % / vh / var / em / px）原样透传；
 * - 设计稿值与测量/安全区逻辑 px 混算不串单位；
 * - resetKitForTests 必须清掉注入状态，避免测试间泄漏。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { preResolve } from './helpers/resolve.mjs'
import { makeComponentsStub } from './helpers/components-stub.mjs'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'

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
    if (specifier === '@tarojs/components') return { url: 'mptk-css-length:components', shortCircuit: true }
    if (specifier === '@tarojs/taro') return { url: 'mptk-css-length:taro', shortCircuit: true }
    if (PRE_RESOLVED.has(specifier)) return { url: PRE_RESOLVED.get(specifier), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk-css-length:components') return { format: 'module', shortCircuit: true, source: componentsStub }
    if (url === 'mptk-css-length:taro') return { format: 'module', shortCircuit: true, source: taroStub }
    return next(url, context)
  },
})

const React = await import('react')
const server = await import('react-dom/server')
const render = server.renderToStaticMarkup ?? server.default.renderToStaticMarkup
const h = React.createElement

const {
  configureCssLength,
  cssLength,
  designLengthValue,
  designToPx,
  formatLengthNumber,
  getPxPerRpx,
  pxString,
  pxToDesign,
  resolveLengthPx,
  setCssLengthResizeDispose,
} = await import('../dist/utils/css-length.js')
const { resolveImageHeaderHeight } = await import('../dist/utils/edge-offset.js')
const { configureSafeArea } = await import('../dist/utils/safe-area.js')
const { resetKitForTests } = await import('../dist/testing/index.js')
const { ContentPopup } = await import('../dist/content-popup/index.js')
const { Popup } = await import('../dist/popup/index.js')
const { Loader, Spinner } = await import('../dist/loading/index.js')
const { CloseGlyph } = await import('../dist/close-glyph/index.js')
const { Icon } = await import('../dist/icon/index.js')
const { NavBar } = await import('../dist/nav-bar/index.js')
const { Drawer } = await import('../dist/drawer/index.js')

test('cssLength：数字按 750 稿转 rpx，字符串原样透传，非法数值返回 undefined', () => {
  resetKitForTests()
  assert.equal(cssLength(132), '132rpx')
  assert.equal(cssLength(0), '0rpx')
  assert.equal(cssLength(-16), '-16rpx')
  assert.equal(cssLength(25.5999999), '25.6rpx')
  assert.equal(cssLength(-0), '0rpx')
  assert.equal(cssLength(undefined), undefined)
  assert.equal(cssLength(Number.NaN), undefined)
  assert.equal(cssLength(Number.POSITIVE_INFINITY), undefined)
  assert.equal(formatLengthNumber(-0), '0')

  for (const raw of ['132rpx', '50%', 'var(--mptk-space-4)', '1em', '20px', '80vh']) {
    assert.equal(cssLength(raw), raw, `字符串长度必须原样透传：${raw}`)
  }
})

test('configureCssLength：注入 pxTransform / windowWidth 生效，resetKitForTests 完整复位', () => {
  resetKitForTests()
  // 模拟 H5 端 Taro.pxTransform 输出 rem
  configureCssLength({
    pxTransform: (size) => `${(size / 40).toFixed(4)}rem`,
    windowWidth: 414,
  })
  assert.equal(cssLength(132), '3.3000rem')
  assert.equal(cssLength('132rpx'), '132rpx', '字符串仍原样透传，不经过 pxTransform')
  assert.ok(Math.abs(getPxPerRpx() - 414 / 750) < 1e-6)
  assert.ok(Math.abs(designToPx(750) - 414) < 1e-6)
  assert.ok(Math.abs(pxToDesign(414) - 750) < 1e-6)
  assert.equal(pxString(44.126), '44.13px')

  resetKitForTests()
  assert.equal(cssLength(132), '132rpx', '复位后回到默认 750 稿 rpx')
  assert.equal(getPxPerRpx(), 0.5, '复位后回到 375/750=0.5 基准')
})

test('designLengthValue / resolveLengthPx：设计稿与逻辑 px 互转口径准确', () => {
  resetKitForTests()
  assert.equal(designLengthValue(132), 132)
  assert.equal(designLengthValue('132rpx'), 132)
  assert.equal(designLengthValue('66px'), 132)
  assert.equal(designLengthValue('-20rpx'), -20)
  assert.equal(designLengthValue('40%'), null)
  assert.equal(designLengthValue('var(--x)'), null)
  assert.equal(designLengthValue(Number.NaN), null)

  assert.equal(resolveLengthPx(132), 66)
  assert.equal(resolveLengthPx('132rpx'), 66)
  assert.equal(resolveLengthPx('66px'), 66)
  assert.equal(resolveLengthPx('40%'), null)
})

test('resolveImageHeaderHeight：design 与 px 双口径不混算', () => {
  resetKitForTests()
  // 默认 design 口径：640rpx 宽、ratio=2 → H=320rpx；top=-60, bottom=-40 → 220rpx
  assert.equal(resolveImageHeaderHeight({ top: -60, bottom: -40 }, 640, 2), '220rpx')
  assert.equal(resolveImageHeaderHeight({ top: -60, bottom: -40 }, 640, 2, { widthUnit: 'design' }), '220rpx')

  // 测量真值 px 口径（375 屏，1rpx=0.5px）：300px 宽、ratio=3 → H=100px；top=-60rpx(-30px), bottom=-40rpx(-20px) → 50px
  assert.equal(resolveImageHeaderHeight({ top: -60, bottom: -40 }, 300, 3, { widthUnit: 'px' }), '50px')
  assert.equal(resolveImageHeaderHeight({ top: '-60rpx', bottom: '-20px' }, 300, 3, { widthUnit: 'px' }), '50px')
  assert.equal(resolveImageHeaderHeight({ top: -500 }, 300, 3, { widthUnit: 'px' }), '0px')

  // 414 屏下 1rpx = 414/750 = 0.552px：top=-100rpx → -55.2px，H=100px → 44.8px
  configureCssLength({ windowWidth: 414 })
  assert.equal(resolveImageHeaderHeight({ top: -100 }, 300, 3, { widthUnit: 'px' }), '44.8px')
  resetKitForTests()
})

test('ContentPopup：badge.size=132 与相关偏移/描边/圆角/badgeReserve 全部输出 rpx', () => {
  resetKitForTests()
  const html = render(h(ContentPopup, {
    open: true,
    variant: 'badge',
    width: 600,
    badge: {
      size: 132,
      radius: 24,
      overlap: 40,
      offset: { anchor: 'left', x: 20, y: -8 },
      border: { width: 4 },
      overlay: { node: h('i', null, '!'), offset: { x: 6, y: -10 } },
      content: { kind: 'image', src: 'avatar.png', width: 132, height: 132 },
    },
  }))
  assert.match(html, /width:600rpx/, '面板宽度输出 rpx')
  assert.match(html, /width:132rpx/, '徽标/图片宽度输出 132rpx')
  assert.match(html, /height:132rpx/, '徽标/图片高度输出 132rpx')
  assert.match(html, /border-radius:24rpx/, '徽标数字圆角输出 rpx')
  assert.match(html, /border-width:4rpx/, '徽标描边宽度输出 rpx')
  assert.match(html, /translateY\(-40rpx\)/, 'overlap 数字输出 rpx')
  assert.match(html, /left:20rpx/, 'offset.x 数字输出 rpx')
  assert.match(html, /top:-8rpx/, 'offset.y 数字输出 rpx')
  assert.match(html, /translate\(calc\(50% - 6rpx\), calc\(50% \+ 10rpx\)\)/, 'overlay offset 输出 rpx')
  // badgeReserve = 132 - 40 + (-8) = 84rpx
  assert.match(html, /padding-top:84rpx/, 'badgeReserve 按 750 稿精确输出 84rpx')

  // rpx 字符串 overlap 也能精确参与 badgeReserve（修复旧版只认 px 退回 50% 的缺陷）
  const strOverlap = render(h(ContentPopup, {
    open: true,
    variant: 'badge',
    badge: {
      size: '132rpx',
      overlap: '32rpx',
      offset: { y: '-10rpx' },
      content: { kind: 'glyph', node: h('span', null, 'g') },
    },
  }))
  assert.match(strOverlap, /padding-top:90rpx/, '字符串 rpx 也能精确计算 badgeReserve（132-32-10=90rpx）')
})

test('Popup contentPadding 与安全区混算：按逻辑 px 比较，胜出方保留自身单位', () => {
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 44, menuButton: { top: 48, height: 32 }, bottomInset: 34 })

  // contentPadding.top=40rpx（20px）< 安全区 top=84px → 安全区胜出，输出 84px
  const safeWins = render(h(Popup, {
    open: true, position: 'top', insetTop: 'nav-bar', contentPadding: { top: 40, left: 24 },
  }))
  assert.match(safeWins, /padding-top:84px/, '安全区真值更大时保持逻辑 px')
  assert.match(safeWins, /padding-left:24rpx/, '无安全区边按 750 稿输出 rpx')

  // contentPadding.bottom=100rpx（50px）> bottomInset=34px → contentPadding 胜出，输出 100rpx
  const padWins = render(h(Popup, {
    open: true, position: 'bottom', contentPadding: { bottom: 100 },
  }))
  assert.match(padWins, /padding-bottom:100rpx/, '设计稿内边距更大时输出 rpx')
  resetKitForTests()
})

test('Loader / Spinner / CloseGlyph / Icon 对外数字尺寸统一输出 rpx，原生安全区保持逻辑 px', () => {
  resetKitForTests()
  const loaderHtml = render(h(Loader, { variant: 'blocks', size: 'md' }))
  assert.match(loaderHtml, /height:48rpx;width:48rpx/, 'Loader md 为 48rpx（视觉 24pt）')

  const spinnerHtml = render(h(Spinner))
  assert.match(spinnerHtml, /width:48rpx;height:48rpx/, 'Spinner 默认 48rpx')

  const glyphHtml = render(h(CloseGlyph, { size: 25.6 }))
  assert.match(glyphHtml, /width:25\.6rpx;height:25\.6rpx/, 'CloseGlyph 数字输出 rpx')

  const iconHtml = render(h(Icon, { name: 'common.base:home', size: 32 }))
  assert.match(iconHtml, /font-size:32rpx/, 'Icon 数字输出 rpx')

  // B 类：原生安全区 / 导航栏真值必须保持逻辑 px，不转 rpx
  configureSafeArea({ statusBarHeight: 44, menuButton: { top: 48, height: 32 }, bottomInset: 34 })
  const navHtml = render(h(NavBar, { title: 'Hi', statusBarHeight: 44, menuButton: { top: 48, height: 32 } }))
  assert.match(navHtml, /padding-top:44px/, 'NavBar 状态栏高保持逻辑 px')
  assert.match(navHtml, /height:40px/, 'NavBar 内容高保持逻辑 px')

  const drawerHtml = render(h(Drawer, { open: true }))
  assert.match(drawerHtml, /padding-top:84px/, 'Drawer 顶部安全区保持逻辑 px')
  assert.match(drawerHtml, /padding-bottom:34px/, 'Drawer 底部安全区保持逻辑 px')
  resetKitForTests()
})

test('setCssLengthResizeDispose：重注册先退旧、resetKitForTests 自动退订', () => {
  resetKitForTests()
  const calls = []
  setCssLengthResizeDispose(() => { calls.push('first') })
  setCssLengthResizeDispose(() => { calls.push('second') })
  assert.deepEqual(calls, ['first'], '重注册时应先退订旧监听')
  resetKitForTests()
  assert.deepEqual(calls, ['first', 'second'], 'resetKitForTests 必须执行当前退订句柄')
})

test('configureSafeArea：menuButton 可选透传 left / width，未传时保持 { top, height }', async () => {
  const { getSafeAreaSnapshot } = await import('../dist/utils/safe-area.js')
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 44, menuButton: { top: 48, height: 32 } })
  assert.deepEqual(getSafeAreaSnapshot().menuButton, { top: 48, height: 32 })

  configureSafeArea({ statusBarHeight: 44, menuButton: { top: 48, height: 32, left: 280, width: 87 } })
  assert.deepEqual(getSafeAreaSnapshot().menuButton, { top: 48, height: 32, left: 280, width: 87 })

  configureSafeArea({ statusBarHeight: 44, menuButton: { top: 48, height: 32, left: Number.NaN, width: Number.POSITIVE_INFINITY } })
  assert.deepEqual(getSafeAreaSnapshot().menuButton, { top: 48, height: 32 })
  resetKitForTests()
})

test('configureSafeArea：同值重配不通知，单个监听器抛错不影响其余监听器', async () => {
  const { safeAreaState } = await import('../dist/utils/safe-area.js')
  resetKitForTests()
  const store = safeAreaState()
  const calls = []
  const originalWarn = console.warn
  console.warn = () => {}
  const offThrowing = store.subscribe(() => {
    calls.push('throwing')
    throw new Error('listener boom')
  })
  const offHealthy = store.subscribe(() => calls.push('healthy'))
  try {
    const faces = { statusBarHeight: 44, menuButton: { top: 48, height: 32 }, bottomInset: 20 }
    configureSafeArea(faces)
    assert.deepEqual(calls, ['throwing', 'healthy'], '异常监听器不得阻断后续监听器')
    configureSafeArea({ ...faces })
    assert.deepEqual(calls, ['throwing', 'healthy'], '同值重配不得重复通知')
    configureSafeArea({ ...faces, bottomInset: 24 })
    assert.deepEqual(calls, ['throwing', 'healthy', 'throwing', 'healthy'], '真实变化才通知')
  } finally {
    offThrowing()
    offHealthy()
    console.warn = originalWarn
    resetKitForTests()
  }
})
