/**
 * 真实渲染自检：用 React SSR 把 dist 的组件渲染成节点树，断言「最终生效的节点」。
 *
 * 为什么需要这一层：`tests/*.test.mjs` 里大量断言停在「产物里有这段字符串」或「源码里有这行调用」，
 * 分支、条件、跨组件契约一变就可能失效而测试仍然全绿。边界提示（Card → CellGroup）与关闭按钮形态
 * （Popup → Button）都是跨组件契约，只有看渲染结果才算验到。
 *
 * Taro 运行时不能在 Node 里跑（@tarojs/runtime 依赖编译期常量 ENABLE_INNER_HTML），
 * 所以把 @tarojs/components 换成极薄的 View / Text / ScrollView 直通组件；
 * 组件本身仍是 dist 原样导入，不重新实现任何逻辑。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { preResolve } from './helpers/resolve.mjs'
import { makeComponentsStub } from './helpers/components-stub.mjs'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/server'])

/** 直通组件：丢掉交互专有属性，只留结构、class、id、style 与四个断言用属性。 */
const componentsStub = makeComponentsStub(PRE_RESOLVED.get('react'))

/** Taro 运行时桩：SSR 不跑 effect，量宽/事件 API 不会被调用；`useDidShow` 记录回调供断言，`getApp` 暴露测试注入的 app 配置。 */
const taroStub = `
const noop = () => {}
export const useDidShow = (fn) => { (globalThis.__mptkShowHooks ??= []).push(fn) }
export const useDidHide = noop
export const useLoad = (fn) => { (globalThis.__mptkLoadHooks ??= []).push(fn) }
export const useReady = (fn) => { (globalThis.__mptkReadyHooks ??= []).push(fn) }
export const useUnload = (fn) => { (globalThis.__mptkUnloadHooks ??= []).push(fn) }
export const useShareAppMessage = (cb) => { (globalThis.__mptkShareHooks ??= []).push(cb) }
export default {
  createSelectorQuery: () => ({ select: () => ({ boundingClientRect: () => {} }), exec: (cb) => cb([null]) }),
  getCurrentInstance: () => ({ page: { route: 'pages/test/index' } }),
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
    if (url === 'mptk-test:components') {
      return { format: 'module', shortCircuit: true, source: componentsStub }
    }
    if (url === 'mptk-test:taro') {
      return { format: 'module', shortCircuit: true, source: taroStub }
    }
    return next(url, context)
  },
})

const React = await import('react')
const server = await import('react-dom/server')
const renderToStaticMarkup = server.renderToStaticMarkup ?? server.default.renderToStaticMarkup
const h = React.createElement

const { Button } = await import('../dist/button/index.js')
const { Card, CardContent, CardHead } = await import('../dist/card/index.js')
const { CellGroup, Cell } = await import('../dist/cell/index.js')
const { Badge } = await import('../dist/badge/index.js')
const { Segmented } = await import('../dist/segmented/index.js')
const { Popup } = await import('../dist/popup/index.js')
const imagePopupEntry = await import('../dist/image-popup/index.js')
const { ImagePopup, ImagePopupHost } = imagePopupEntry
const { showImagePopup } = imagePopupEntry.default
const { ContentPopup } = await import('../dist/content-popup/index.js')
const { resolveImageSize, readImageNaturalSize } = await import('../dist/utils/image-size.js')
const { closeOffsetVars } = await import('../dist/popup/close-offset.js')
const dialogEntry = await import('../dist/dialog/index.js')
const { Dialog, DialogHost } = dialogEntry
const { alert, confirm } = dialogEntry.default
const toastEntry = await import('../dist/toast/index.js')
const { ToastHost } = toastEntry
const { setToastConfig } = toastEntry.default
const { toastState } = await import('../dist/toast/state.js')
const { hostMountScope, markHostMounted } = await import('../dist/utils/host-mounts.js')
const { decideGate } = await import('../dist/utils/gate-decide.js')
const { LayerLockContext } = await import('../dist/hooks/use-layer-lock.js')
const { PageKeyContext, ToastBottomOffsetContext, usePageKey } = await import('../dist/hooks/use-page-context.js')
const { safeAreaState } = await import('../dist/utils/safe-area.js')
const { sharedLoadingSlot } = await import('../dist/loading/state.js')
const { useLoadingState } = await import('../dist/loading/index.js')
const { setPageKeyProvider, setPageRouteProvider } = await import('../dist/utils/page-route.js')
const themeMod = await import('../dist/theme/index.js')
const { setThemeMode, themeState } = themeMod.default
const { resetKitForTests } = await import('../dist/testing/index.js')
const { createSingleton } = await import('../dist/utils/singleton.js')
const appEntry = await import('../dist/app/index.js')
const { createKitApp } = appEntry.default
const { withNavBar } = appEntry
const { getKitConfig, setKitConfig } = await import('../dist/config/kit-config.js')
const { getFaces } = await import('../dist/platform/configure.js')
const { configure, configureSafeArea } = (await import('../dist/platform/index.js')).default
const { KitPage, usePageShare, usePageLifecycle } = await import('../dist/kit-page/index.js')
const { getPageScope, OPEN_PAGE_SCOPE } = await import('../dist/kit-page/page-scope.js')
const { createPageLifecycle } = await import('../dist/kit-page/lifecycle-core.js')
const { registerPageShare, releaseShare } = await import('../dist/share/registry.js')
const { NavBar, resolveHomeTarget, resolveNavBarLeft, setNavBarHomePolicy } = await import('../dist/nav-bar/index.js')

/** 渲染成一行 HTML，方便按 class 切片。 */
function render(element) {
  return renderToStaticMarkup(element).replace(/\n/g, '')
}

/** CellGroup 渲染块里实际画出的组级线：线由组件画在 DOM 上，卡片内由 CSS 变量归零。 */
function groupBorders(html) {
  return html
    .split('<view class="mptk-cell-group ')
    .slice(1)
    .map((chunk) => ({
      top: chunk.includes('mptk-cell-group__border--top'),
      bottom: chunk.includes('mptk-cell-group__border--bottom'),
    }))
}

const countClass = (html, cls) => html.split(cls).length - 1

test('Card 与 CellGroup 组合：块间线由 Card 画，函数组件包装不再改变线归属', () => {
  const row = (t) => h(Cell, { title: t }, '内容')
  const single = render(h(Card, null, h(CellGroup, null, row('A'), row('B'))))
  assert.equal(countClass(single, 'mptk-card__divider'), 0, '单组没有块间线，卡片壳就是边界')
  assert.deepEqual(groupBorders(single), [{ top: true, bottom: true }])
  assert.equal(countClass(single, 'mptk-cell__divider'), 1, '两行之间一条行间线')

  const headAndGroup = render(h(Card, null,
    h(CardHead, null, '标题'),
    h(CellGroup, null, row('A')),
  ))
  assert.equal(countClass(headAndGroup, 'mptk-card__divider'), 1, '标题与组之间一条块间线')
  assert.doesNotMatch(headAndGroup, /mptk-card-head--divider/, 'CardHead 不画线')
  assert.doesNotMatch(headAndGroup, /mptk-card__content/, '组直接挂 body，不进普通内容层')

  const three = render(h(Card, null,
    h(CellGroup, { key: '1' }, row('A')),
    h(CellGroup, { key: '2' }, row('B')),
    h(CellGroup, { key: '3' }, row('C')),
  ))
  assert.equal(countClass(three, 'mptk-card__divider'), 2, '三组之间恰好两条块间线')

  const Rows = () => h(CellGroup, null, row('X'))
  const wrapped = render(h(Card, null, h(Rows)))
  assert.equal(countClass(wrapped, 'mptk-card__divider'), 0, '函数组件返回组仍是一块，不再靠静态穿透')

  const mapped = [1, 2, 3].map((n) => h(CardContent, { key: n }, `正文${n}`))
  assert.equal(countClass(render(h(Card, null, mapped)), 'mptk-card__divider'), 2, '数组里的块也按顶层顺序插线')

  const primitive = render(h(Card, null, '纯文本'))
  assert.match(primitive, /mptk-card__content/, '原始文本自动包成内容块')
})

test('独立 CellGroup：只画上下线，有标题也不再画分隔线', () => {
  const row = (t) => h(Cell, { title: t }, '内容')
  const flush = render(h('div', null, h(CellGroup, null, row('A'))))
  assert.deepEqual(groupBorders(flush), [{ top: true, bottom: true }])
  const titled = render(h('div', null, h(CellGroup, { title: '组' }, row('A'))))
  assert.deepEqual(groupBorders(titled), [{ top: true, bottom: true }])
  assert.match(titled, /mptk-cell-group__title/, '有标题时渲染标题块')
  assert.doesNotMatch(titled, /mptk-cell-group__title-divider/, '标题下不再画分隔线')
  assert.doesNotMatch(titled, /mptk-cell-group--inset|mptk-cell-group--frameless|mptk-cell-group--in-card/)

  // border 四档直接决定 DOM 里画不画组级线元素，且不影响行间线。
  for (const [border, expected] of [
    ['none', { top: false, bottom: false }],
    ['top', { top: true, bottom: false }],
    ['bottom', { top: false, bottom: true }],
    ['both', { top: true, bottom: true }],
  ]) {
    const html = render(h(CellGroup, { border }, row('A'), row('B')))
    assert.deepEqual(groupBorders(html), [expected], `border="${border}" 画出的组级线不对`)
    assert.equal(countClass(html, 'mptk-cell__divider'), 1, 'border 不影响行间线')
  }

  for (const title of ['', null]) {
    const empty = render(h('div', null, h(CellGroup, { title }, row('A'))))
    assert.doesNotMatch(empty, /mptk-cell-group__title["]/, `title=${String(title)} 不该渲染标题块`)
  }
  assert.equal(
    countClass(render(h('div', null, h(CellGroup, { dividerInset: false }, row('A'), row('B')))), 'mptk-cell__divider'),
    1,
    '行间线仍由组按相邻行插入',
  )
})

test('浮层不属于块序列：它作为 Card 的兄弟节点时不影响组线', () => {
  const closed = { open: false, onClose: () => {}, position: 'bottom' }
  const card = h(Card, null, h(CellGroup, null, h(Cell, { title: 'A' }, 'v')))
  const plain = render(card)
  const withPopup = render(h('div', null, card, h(Popup, closed, h('div', null, '面板内容'))))
  assert.equal(countClass(plain, 'mptk-cell__divider'), countClass(withPopup, 'mptk-cell__divider'))
  assert.equal(countClass(withPopup, 'mptk-card__divider'), 0, '浮层在 Card 外，不产生块间线')
  const asChild = render(h(Card, null, card.props.children, h(Popup, closed)))
  assert.equal(countClass(asChild, 'mptk-card__divider'), 1, '浮层作为顶层节点时就是一个块，契约是显式的，不靠 Card 猜')
})

test('Popup 首帧 presence：open=false 不挂载隐藏层，open=true 仍先关闭态再展开', () => {
  assert.equal(render(h(Popup, { open: false })), '', '关闭态声明式弹窗首帧不该渲染隐藏层')
  const entering = render(h(Popup, { open: true }, h('div', null, '内容')))
  assert.match(entering, /mptk-popup/, 'open=true 首帧挂载')
  assert.doesNotMatch(entering, /mptk-popup--open/, '默认 initialOpen=false 先落关闭态，留出进场起点')
  const immediate = render(h(Popup, { open: true, initialOpen: true }, h('div', null, '内容')))
  assert.match(immediate, /mptk-popup--open/, '显式 initialOpen=true 首帧即展开')
})

test('Popup 关闭按钮复用核心 Button：形状 / 描边 / 底色三轴落到真实 Button 类名', () => {
  const base = { open: true, onClose: () => {}, closeable: true, position: 'bottom' }

  /* 默认 circle + 描边 + 非实底 → soft（边）+ translucent class + pill 圆角。 */
  const soft = render(h(Popup, base, h('div', null, '内容')))
  assert.match(soft, /mptk-btn--soft/, '默认档有描边，落在 soft')
  assert.match(soft, /mptk-popup__close--translucent/, '默认底色就是非实底：不传 closeBackground 也要挂 translucent class')
  assert.doesNotMatch(soft, /mptk-popup__close--solid-bg/, '非实底档不能同时挂实底上下文类')
  assert.match(soft, /mptk-btn--radius-pill/, 'circle 形状走 pill 圆角')
  assert.match(soft, /mptk-popup__close--above-center/, '底部面板默认关闭按钮在面板外上中')
  assert.match(soft, /mptk-popup__close--on-overlay/, '外上中完全落在遮罩上，挂亮灰上下文类')
  const inside = render(h(Popup, { ...base, closePosition: 'top-left' }, h('div', null, '内容')))
  assert.doesNotMatch(inside, /mptk-popup__close--on-overlay/, '面板内的按钮不能吃遮罩上的亮灰，否则白面板上看不见')
  const half = render(h(Popup, { ...base, closePosition: 'edge-top-right' }, h('div', null, '内容')))
  assert.doesNotMatch(half, /mptk-popup__close--on-overlay/, '跨半档一半压着面板，不按全在遮罩上取色')

  /* 显式传 true 才走实底：translucent 必须消失、solid-bg 必须挂上，否则底色上下文取不到。 */
  const solid = render(h(Popup, { ...base, closeBackground: true }, h('div', null, '内容')))
  assert.doesNotMatch(solid, /mptk-popup__close--translucent/, 'closeBackground=true 是实底，不该带 translucent class')
  assert.match(solid, /mptk-popup__close--solid-bg/, '实底档挂 solid-bg，供遮罩上覆盖底色')
  assert.match(solid, /mptk-popup__close--on-overlay/, '实底档同样保留落点上下文类')
  const solidInside = render(h(Popup, { ...base, closeBackground: true, closePosition: 'top-left' }, h('div', null, '内容')))
  assert.match(solidInside, /mptk-popup__close--solid-bg/, '面板内实底档也挂 solid-bg')
  assert.doesNotMatch(solidInside, /mptk-popup__close--on-overlay/, '面板内实底档不吃遮罩上的深底')

  /* 关掉底色与描边、换圆角方 → solid + 半透明 class；叉色不受背景轴影响。 */
  const ghost = render(h(Popup, { ...base, closeShape: 'rounded', closeBorder: false, closeBackground: false }, h('div', null, '内容')))
  assert.match(ghost, /mptk-btn--solid/, '描边关 → solid，variant 只由描边轴决定')
  assert.match(ghost, /mptk-popup__close--translucent/, '背景「否」走非实底 class，不再是空底')
  assert.match(ghost, /mptk-btn--radius-sm/, 'rounded 形状走 sm 小方角（8px），不用看成正圆的 md、也不用在方块上过小的 xs')
  assert.doesNotMatch(ghost, /mptk-btn--ghost|mptk-btn--outline/, '背景「否」不能再派生 ghost / outline')

  /* 没开 closeable 就没有按钮；左右抽屉无论传什么都不渲染。 */
  assert.doesNotMatch(render(h(Popup, { ...base, closeable: false }, h('div', null, '内容'))), /mptk-popup__close/)
  for (const panel of ['left', 'right']) {
    assert.doesNotMatch(render(h(Popup, { ...base, position: panel }, h('div', null, '内容'))), /mptk-popup__close/, `${panel} 抽屉不支持关闭按钮`)
  }

  /* 贴顶档支持面板下方外置位置，默认落面板下方居中。 */
  const top = render(h(Popup, { ...base, position: 'top' }, h('div', null, '内容')))
  assert.match(top, /mptk-popup__close--below-center/, '贴顶档默认关闭按钮落在面板下方居中')
  assert.match(top, /mptk-popup__close--on-overlay/, '面板下方外置档也完全落在遮罩上')
  assert.match(top, /mptk-popup--close-outside/, '贴顶档下方按钮要放开面板裁剪')
  const topRight = render(h(Popup, { ...base, position: 'top', closePosition: 'below-right' }, h('div', null, '内容')))
  assert.match(topRight, /mptk-popup__close--below-right/, '贴顶档可切到面板下方靠右')

  /* 外置档要放开面板裁剪，否则按钮被 overflow 裁掉；默认外右上即外置档。 */
  assert.match(soft, /mptk-popup--close-outside/, '默认外右上按钮需要根节点放开裁剪')
  const outside = render(h(Popup, { ...base, closePosition: 'above-center' }, h('div', null, '内容')))
  assert.match(outside, /mptk-popup--close-outside/, '面板上方的按钮需要根节点放开裁剪')

  /* 裸壳档：面板 class 带 surface-none，浮层能力（遮罩 / 关闭按钮）仍在。
     首帧默认关闭态不渲染遮罩，这里传 initialOpen=true 直接验展开态节点。 */
  const bare = render(h(Popup, { ...base, surface: 'none', initialOpen: true }, h('div', null, '自画内容')))
  assert.match(bare, /mptk-popup--surface-none/, 'surface=none 要落裸壳 class')
  assert.match(bare, /mptk-popup__close--above-center/, '裸壳档关闭按钮仍渲染且落在默认外上中')
  assert.match(bare, /mptk-overlay/, '裸壳档遮罩仍在')
  assert.doesNotMatch(bare, /<scroll-view/, '面板内容不该套 scroll-view，高度由 children 撑开')
  const panel = render(h(Popup, base, h('div', null, 'x')))
  assert.doesNotMatch(panel, /mptk-popup--surface-none/, '默认档不能带裸壳 class')
  assert.doesNotMatch(panel, /<scroll-view/, '默认档内容也走 View 按内容撑高，滚动交给调用方')
})

test('ImagePopup 尺寸模型：宽/高/比例/原图/上界/滚动/不放大', () => {
  const ctx = { containerWidth: 240 }
  const r = (input) => resolveImageSize(input, ctx)
  // 定宽 + 比例 → 只锁宽走 widthFix，displayHeight 供视口定高；height 恒 null 由原生按比例撑
  assert.deepEqual(r({ width: 200, ratio: 0.75 }), {
    width: '200rpx', widthPx: 200, height: null, displayHeight: 267, mode: 'widthFix', scroll: false,
    needsNatural: false,
  }, '定宽 × 比例(宽/高) 只锁宽，显示高 267 供视口，不压盒子')
  // 定高 → heightFix，宽度自适应；显示宽由 height×ratio 得，供面板贴合（不是原图像素宽）
  assert.deepEqual(r({ height: 150 }), {
    width: 'auto', widthPx: null, height: 150, displayHeight: 150, mode: 'heightFix', scroll: false,
    needsNatural: true,
  }, '定高走 heightFix，比例未知首帧 widthPx=null')
  assert.equal(
    resolveImageSize({ height: 200 }, { containerWidth: 240, natural: { width: 100, height: 400 } }).widthPx,
    50, '定高 200 × 比例(100/400=0.25) → 显示宽 50，面板贴合的是显示宽而非原图宽 100',
  )
  // 原图比例（口径宽/高）
  assert.equal(r({ width: 240, naturalWidth: 750, naturalHeight: 1000 }).displayHeight, 320, '原图比例用宽/高，240 → 显示高 320')
  // width:auto 不放大：按 onLoad 真实宽
  assert.equal(resolveImageSize({ width: 'auto' }, { containerWidth: 240, natural: { width: 120, height: 80 } }).width, '120rpx', 'auto 走真实尺寸不放大')
  // 未给 width：默认取容器内容宽的确定设计宽，不再走 '100%' 拉满（面板贴合需要确定宽）
  const defaulted = r({})
  assert.equal(defaulted.width, '240rpx', '未给宽时默认取 containerWidth 的确定设计宽')
  assert.equal(defaulted.widthPx, 240, '默认宽有确定像素值，外层面板才能贴合')
  // 上界全档生效：maxWidth 是纯宽度上界，不依赖比例
  assert.equal(r({ width: 400, maxWidth: 300 }).widthPx, 300, 'maxWidth 无比例时也要生效')
  assert.equal(r({ height: 400, maxHeight: 200, ratio: 1 }).height, 200, '定高档 maxHeight 压高度')
  assert.equal(r({ height: 400, maxWidth: 100, ratio: 1 }).height, 100, '定高档 maxWidth 按比例反推最大高度')
  assert.equal(
    resolveImageSize({ width: 400, maxWidth: 300, fit: 'scroll' }, { containerWidth: 320 }).widthPx,
    300,
    'scroll 档 maxWidth 约束视口宽',
  )
  // '100%' 档比例已知时按内容区宽折算显示高，多图 Swiper 才能定高
  assert.equal(r({ width: '100%', ratio: 2 }).displayHeight, 120, "'100%' 按内容区宽折算显示高（240/2）")
  // auto 按原图宽，但不放大也不超内容区
  assert.equal(
    resolveImageSize({ width: 'auto' }, { containerWidth: 240, natural: { width: 800, height: 400 } }).widthPx,
    240,
    'auto 不放大也不超内容区，宽图不出面板',
  )
  // '100%'：宽度由容器决定、widthPx=null，保持 widthFix，不写死高度
  const pct = r({ width: '100%', fit: 'scroll' })
  assert.equal(pct.widthPx, null, "'100%' 无确定像素宽")
  assert.equal(pct.mode, 'widthFix', "'100%' 保持 widthFix")
  assert.equal(pct.height, null, "'100%' 不锁高")
  // 上界：scroll 档 maxHeight 只给视口、不写 Image；contain 档折算进 width
  const bounded = r({ width: 240, maxHeight: '320px', fit: 'scroll' })
  assert.equal(bounded.maxHeight, '320px', 'maxHeight 的 px 值只作滚动视口高')
  assert.equal(bounded.scroll, true, 'fit=scroll 打开 Y 滚动视口')
  assert.equal(bounded.height, null, 'scroll 档不锁图片高，长图不压扁')
  const capped = resolveImageSize({ width: 400, maxHeight: 200 }, { containerWidth: 240, natural: { width: 400, height: 200 } })
  assert.equal(capped.widthPx, 400, 'contain 的 maxHeight 折算进宽度上限：400 宽 2:1 图在 200 高内仍是 400 宽')
  const capped2 = resolveImageSize({ width: 400, maxHeight: 100 }, { containerWidth: 240, natural: { width: 400, height: 200 } })
  assert.equal(capped2.widthPx, 200, 'maxHeight 100 把 2:1 图的宽压到 200（仍 widthFix 不拉伸）')
  // 定宽无比例首帧 → widthFix + needsNatural，等 onLoad 回灌
  assert.deepEqual(
    (({ width, widthPx, height, mode, needsNatural }) => ({ width, widthPx, height, mode, needsNatural }))(r({ width: 240 })),
    { width: '240rpx', widthPx: 240, height: null, mode: 'widthFix', needsNatural: true },
    '定宽无比例首帧交 widthFix，等 onLoad 回灌',
  )
  // 定宽 + onLoad 回灌真实尺寸后算出显示高
  const loaded = resolveImageSize({ width: 240 }, { containerWidth: 240, natural: { width: 600, height: 300 } })
  assert.equal(loaded.displayHeight, 120, '回灌 2:1 真实比例后 240 宽 → 显示高 120')
  assert.equal(loaded.needsNatural, false, '回灌后不再是待定几何')

  // onLoad 回灌：NaN / Infinity / 0 都必须拒收，不得进入比例计算
  assert.equal(readImageNaturalSize({ detail: { width: Number.NaN, height: 100 } }), null, 'NaN 宽必须拒收')
  assert.equal(readImageNaturalSize({ detail: { width: '200', height: 'NaN' } }), null, 'NaN 高必须拒收')
  assert.equal(readImageNaturalSize({ detail: { width: Number.POSITIVE_INFINITY, height: 100 } }), null, 'Infinity 必须拒收')
  assert.deepEqual(readImageNaturalSize({ detail: { width: '600', height: '300' } }), { width: 600, height: 300 })
})

test('ImagePopup：单图直出、多图走 Swiper + 红点，两类按钮、长图只 Y 滚动', () => {
  const single = render(
    h(ImagePopup, {
      open: true,
      onClose: () => {},
      slides: [{ src: 'a.png', width: 240, ratio: 0.75 }],
    }),
  )
  assert.match(single, /mptk-popup--surface-none/, '图片弹窗底层是裸壳 Popup')
  assert.match(single, /mptk-popup__close--below-center/, '默认关闭按钮落在图片下方')
  assert.match(single, /mptk-image-popup__single/, '单图直出，不走 Swiper')
  assert.doesNotMatch(single, /<swiper/, '单图不该出 Swiper')
  assert.match(single, /mptk-image-popup__panel/, '面板 class 用于把宽度贴合图片')
  assert.doesNotMatch(single, /scaleToFill/, '任何档都不拉伸')

  // 未给 width：图片按面板默认宽 640rpx 显示，面板同步贴合 640rpx（不再 '100%' 拉满）
  const defaultedSlide = render(
    h(ImagePopup, { open: true, onClose: () => {}, slides: [{ src: 'a.png' }] }),
  )
  assert.match(defaultedSlide, /<image[^>]*style="[^"]*width:640rpx/, '未给宽的图片默认 640rpx')
  assert.match(defaultedSlide, /mptk-image-popup__panel[^>]*style="[^"]*width:640rpx/, '面板贴合默认图宽 640rpx')

  // 图片按钮未给宽：按原图尺寸（auto → 容器宽 400rpx 兜底），不再撑满按钮行把文字按钮挤走
  const autoButton = render(
    h(ImagePopup, {
      open: true,
      onClose: () => {},
      slides: [{ src: 'a.png', width: 640, actions: [{ src: 'btn.png' }] }],
    }),
  )
  assert.match(autoButton, /mptk-image-popup__action-image[^>]*width:400rpx/, '图片按钮默认按容器宽 400rpx 兜底，不撑满')

  // 比例未知的首帧先隐藏，等 onLoad 回灌 / onError 定论后再显示
  const pending = render(
    h(ImagePopup, { open: true, onClose: () => {}, slides: [{ src: 'a.png', height: 240 }] }),
  )
  assert.match(pending, /<image[^>]*style="[^"]*opacity:0/, '比例未知首帧先隐藏，避免跳变')

  // 空 slides 不渲染任何东西，也不抛
  assert.equal(render(h(ImagePopup, { open: true, onClose: () => {}, slides: [] })), '', '空 slides 静默不渲染')

  // 红点可关
  const noDots = render(
    h(ImagePopup, {
      open: true,
      onClose: () => {},
      showIndicators: false,
      slides: [{ src: 'a.png', width: 320 }, { src: 'b.png', width: 320 }],
    }),
  )
  assert.doesNotMatch(noDots, /indicator-dots/, 'showIndicators=false 不渲染原生红点')

  const withActions = render(
    h(ImagePopup, {
      open: true,
      onClose: () => {},
      slides: [{
        src: 'a.png',
        width: 240,
        ratio: 0.75,
        actionsAlign: 'right',
        actions: [
          { text: '查看详情', type: 'primary', variant: 'solid', size: 'lg' },
          { src: 'btn.png', height: 36 },
        ],
      }],
    }),
  )
  assert.match(withActions, /mptk-btn/, '文字按钮用现成 Button')
  assert.match(withActions, /查看详情/, '按钮文字落在 children')
  assert.match(withActions, /mptk-btn--lg/, '文字按钮 size 透传，消费端可配')
  assert.match(withActions, /justify-content:flex-end/, 'align=right 落到 flex-end')
  assert.match(withActions, /mptk-image-popup__action-image/, '图片按钮独立渲染')
  assert.match(withActions, /height:36rpx/, '图片按钮定高、宽按原图自适应')

  // 长图：scroll 档套 scroll-view，只开 scroll-y，视口高取 maxHeight，绝不 X 滚动。
  const longImage = render(
    h(ImagePopup, {
      open: true,
      onClose: () => {},
      slides: [{ src: 'long.png', width: '100%', maxHeight: 500, fit: 'scroll' }],
    }),
  )
  assert.match(longImage, /mptk-image-popup__scroll/, '长图套滚动视口')
  assert.match(longImage, /mptk-image-popup__scroll--hide-bar/, '长图滚动视口默认带隐藏滚动条类名')
  assert.match(longImage, /<scroll-view[^>]*scroll-y/, '滚动视口开 scroll-y')
  assert.match(longImage, /<scroll-view[^>]*enhanced/, '滚动视口默认开 enhanced')
  assert.match(longImage, /<scroll-view[^>]*show-scrollbar="false"/, '滚动视口默认隐藏滚动条')
  assert.doesNotMatch(longImage, /<scroll-view[^>]*\sscroll-x\b/, '绝不开放 X 轴滚动')
  assert.match(longImage, /height:500rpx/, '视口高取 maxHeight（750 稿 rpx）')
  // 回归：Image 只锁宽走 widthFix，绝不写死 height / max-height——否则长图被压成细条。
  assert.match(longImage, /mode="widthFix"/, '长图图片走 widthFix，按真实比例撑高')
  assert.doesNotMatch(longImage, /<image[^>]*style="[^"]*max-height/, 'Image 上不得写 max-height，长图不能被压扁')
  assert.doesNotMatch(longImage, /<image[^>]*style="[^"]*height:/, 'Image 上不得写固定 height，只在滚动视口定高')

  // 回归：显式传 showScrollbar={true} 时可打开滚动条且不挂隐藏类。
  const longImageWithBar = render(
    h(ImagePopup, {
      open: true,
      showScrollbar: true,
      onClose: () => {},
      slides: [{ src: 'long.png', width: '100%', maxHeight: 500, fit: 'scroll' }],
    }),
  )
  assert.doesNotMatch(longImageWithBar, /mptk-image-popup__scroll--hide-bar/, '显式开滚动条不挂隐藏类名')
  assert.match(longImageWithBar, /<scroll-view[^>]*show-scrollbar="true"/, '显式开滚动条透传 true')

  const multi = render(
    h(ImagePopup, {
      open: true,
      onClose: () => {},
      slides: [
        { src: 'a.png', width: 240, ratio: 0.75 },
        { src: 'b.png', width: 200, height: 400 },
        { src: 'long.png', width: '100%', maxHeight: 300, fit: 'scroll' },
      ],
    }),
  )
  assert.match(multi, /mptk-image-popup__slider/, '多图走 slider 容器')
  assert.match(multi, /<swiper/, '多图出 Swiper')
  assert.match(multi, /indicator-dots/, '多图保留微信原生红点')
  assert.equal((multi.match(/<swiper-item/g) ?? []).length, 3, '每张图一个 SwiperItem')
  assert.equal((multi.match(/mptk-image-popup__slide\b/g) ?? []).length, 3, '每屏一个居中容器')
  // Swiper 高度跟随当前页（第 1 屏 240/0.75=320），不取全局最大值——切到高图才变高、叉随之下移。
  assert.match(multi, /<swiper[^>]*style="height:320rpx"/, 'Swiper 高度等于当前页图片高度（750 稿 rpx）')
  assert.doesNotMatch(multi, /<swiper[^>]*style="height:400rpx"/, '不再取所有页最大高度')
  // 每图独立尺寸：定高图走 heightFix，宽度自适应、不锁死，而不是统一兜底宽。
  assert.match(multi, /width:auto;height:400rpx/, '定高图按自己的高度渲染（750 稿 rpx），宽交 heightFix 自适应')
  // 面板贴合当前图片宽：定宽 240 → 面板内联 width:240rpx，叉按面板右缘即贴图片右缘。
  assert.match(single, /mptk-image-popup__panel"\s+style="width:240rpx;max-width:100vw"/, '单图面板内联宽度贴合图片，不再左右留白')
  assert.match(multi, /mptk-image-popup__panel"\s+style="width:240rpx;max-width:100vw"/, '多图面板同样贴合当前页图片宽')

  // 单图索引钳制：slides 长度变化后越界的 current 必须被归零，否则组件 return null 打不开。
  const imageSrc = readFileSync(new URL('../src/image-popup/ImagePopup.tsx', import.meta.url), 'utf8')
  assert.match(
    imageSrc,
    /const index = slides\.length === 0 \? 0 : Math\.min\(Math\.max\(current, 0\), slides\.length - 1\)/,
    '索引必须无条件钳到 [0, slides.length-1]，多图滑到末页后切单图也要归零',
  )
})


test('ContentPopup 文字头把小图标、标题、副标题渲染成一体并带分割线', () => {
  const html = render(
    h(ContentPopup, { open: true, variant: 'title', title: 'T', subtitle: 'S', glyph: h('span', null, 'i'), actions: [{ text: 'OK' }], onClose: () => {} }),
    h('span', null, 'body'),
  )
  assert.match(html, /mptk-content-popup__header--title/)
  assert.match(html, /mptk-content-popup__lead-slot/)
  assert.match(html, /mptk-content-popup__lead-glyph/)
  assert.match(html, /mptk-content-popup__title-text/)
  assert.match(html, /class="mptk-content-popup__title"/)
  assert.match(html, /class="mptk-content-popup__subtitle"/)
  assert.match(html, /mptk-content-popup__header--title[^"]*mptk-content-popup__header--divided|mptk-content-popup__header--divided/, '分割线归 header 的 border-bottom，不再独立成节点')
  assert.doesNotMatch(html, /mptk-content-popup__divider/, '旧的独立 divider 节点已移除')
  assert.match(html, /mptk-popup__close--below-center/, '中部弹窗默认关闭叉在外下中')
  assert.match(html, /mptk-content-popup__actions/)
})

test('ContentPopup 纯标题与图片头、外伸徽标头的标题同一条居中标题行，默认无下划线', () => {
  const cases = [
    ['纯标题', { open: true, title: '同一个标题' }],
    ['图片头', { open: true, variant: 'image', image: { src: 'x.png' }, title: '同一个标题' }],
    ['外伸徽标头', {
      open: true, variant: 'badge', title: '同一个标题',
      badge: { content: { kind: 'glyph', node: h('span') } },
    }],
  ]
  for (const [label, props] of cases) {
    const html = render(h(ContentPopup, props))
    assert.match(html, /mptk-content-popup__headline/, `${label} 走同一条标题行`)
    assert.match(html, /<text class="mptk-content-popup__title">同一个标题<\/text>/, `${label} 标题同一字号档`)
    assert.doesNotMatch(html, /mptk-content-popup__header--divided/, `${label} 默认无下划线`)
    assert.doesNotMatch(html, /mptk-content-popup__title-text(?!--)/, `${label} 不再用图标文案块`)
  }
  // 带图标/备注的文字头保持原「图标 + 标题 + 副标题」结构。
  const inline = render(h(ContentPopup, { open: true, title: 'T', subtitle: 'S', glyph: h('span') }))
  assert.match(inline, /mptk-content-popup__title-text/, '图标+备注仍走内联文案块')
  assert.doesNotMatch(inline, /mptk-content-popup__headline/, '内联档不重复出独立标题行')
})

test('ContentPopup 底部弹窗默认关闭叉在外上中', () => {
  const html = render(h(ContentPopup, { open: true, position: 'bottom', variant: 'title', title: 'T', onClose: () => {} }))
  assert.match(html, /mptk-popup__close--above-center/)
  assert.doesNotMatch(html, /mptk-popup__close--top-right/)
  assert.doesNotMatch(html, /mptk-popup__close--above-right/)
})

test('ContentPopup 底部徽标头默认隐藏关闭叉，显式 closeable 可覆盖', () => {
  const badge = { content: { kind: 'icon', name: 'common.base:AIdamoxing' } }
  const cases = [
    { radius: 'circle', anchor: 'center' },
    { radius: 'md', anchor: 'left' },
    { radius: 'sm', anchor: 'right' },
    { radius: 999, anchor: 'right' },
  ]
  for (const { radius, anchor } of cases) {
    const props = {
      open: true, position: 'bottom', variant: 'badge', onClose: () => {},
      badge: { ...badge, radius, offset: { anchor } },
    }
    const html = render(h(ContentPopup, props))
    assert.doesNotMatch(html, /mptk-popup__close/, `底部徽标 ${String(radius)}/${anchor} 默认不显示关闭叉`)
    const forced = render(h(ContentPopup, { ...props, closeable: true }))
    assert.match(forced, /mptk-popup__close--above-center/, '显式 closeable=true 仍可显示')
  }
  const center = render(h(ContentPopup, {
    open: true, position: 'center', variant: 'badge', badge, onClose: () => {},
  }))
  assert.match(center, /mptk-popup__close--below-center/, '中部徽标头不受影响')
})

test('ContentPopup 图片头渲染原生 Image，默认无分割线，背景走内联', () => {
  const transparent = render(h(ContentPopup, {
    open: true, variant: 'image', image: { src: 'x.png' }, headerBackground: 'transparent', onClose: () => {},
  }))
  assert.match(transparent, /mptk-content-popup__panel--transparent-header/, 'transparent 字面量给面板打透明头标记')
  assert.match(transparent, /background-color:transparent/, 'header 自身底色为透明')
  const normal = render(h(ContentPopup, { open: true, variant: 'image', image: { src: 'x.png' }, onClose: () => {} }))
  assert.doesNotMatch(normal, /mptk-content-popup__panel--transparent-header/, '未指定时面板保持原底色')

  const html = render(h(ContentPopup, { open: true, variant: 'image', image: { src: 'x.png', width: 320 }, headerBackground: '#fff' }))
  assert.match(html, /mptk-content-popup__header--image/)
  assert.match(html, /<image/)
  assert.match(html, /mode="widthFix"/)
  assert.doesNotMatch(html, /mptk-content-popup__header--divided/, '图片头默认无分割线')
  assert.match(html, /background-color:#fff/)
})

test('图片头几何：默认铺满、超宽原样透传、对齐与四向偏移落到实际节点', () => {
  const base = { open: true, variant: 'image', onClose: () => {} }
  const full = render(h(ContentPopup, { ...base, image: { src: 'x.png' } }))
  assert.match(full, /class="mptk-content-popup__image"[^>]*style="width:100%/, '图片头默认铺满头部，不是写死 320px')
  assert.doesNotMatch(full, /class="mptk-content-popup__image"[^>]*width:320px/, '默认不再落容器确定宽')

  const wide = render(h(ContentPopup, {
    ...base,
    image: { src: 'x.png', width: 800, align: 'right', offset: { top: -80, left: 48 } },
  }))
  assert.match(wide, /class="mptk-content-popup__image"[^>]*width:800rpx/, '超宽原样透传，不被压回容器')
  assert.match(wide, /align-self:flex-end/, 'align=right 落到 flex 交叉轴')
  assert.match(wide, /top:-80rpx/, '负向上偏移=向外伸')
  assert.match(wide, /left:48rpx/, '正向左偏移=向内收')

})

test('图片头外伸首帧即终态：header 按种子宽算好高度，不等节点测量、不隐藏图片', () => {
  const base = { open: true, variant: 'image', onClose: () => {} }
  // 首帧无 boundingClientRect（SSR 就是量不到的场景）：1080×587 → 640×587/1080≈347.85，减 60 外伸 ≈287.85rpx。
  const image = { src: 'x.png', offset: { top: -60 }, naturalWidth: 1080, naturalHeight: 587 }
  const html = render(h(ContentPopup, { ...base, image }))
  const header = /class="mptk-content-popup__header[^"]*"[^>]*style="([^"]*)"/.exec(html)?.[1] ?? ''
  const height = Number(/height:([\d.]+)rpx/.exec(header)?.[1])
  assert.ok(Math.abs(height - (640 * 587 / 1080 - 60)) < 1, `首帧就用面板种子宽算出收窄高度，不是默认高度再回弹（实际 ${header}）`)
  const img = /class="mptk-content-popup__image"[^>]*style="([^"]*)"/.exec(html)?.[1] ?? ''
  assert.doesNotMatch(img, /opacity:0/, '比例已知的首帧不隐藏图片，测量只做无感替换')

  // 字符串 rpx 宽直接参与折算，首帧同样定高。
  const rpx = render(h(ContentPopup, { ...base, width: '640rpx', image }))
  const rpxHeader = /class="mptk-content-popup__header[^"]*"[^>]*style="([^"]*)"/.exec(rpx)?.[1] ?? ''
  assert.match(rpxHeader, /height:/, 'rpx 宽首帧照样定高')
})

test('关闭按钮偏移：四向值作为 CSS 变量落到真实按钮节点，定位仍由档位 CSS 计算', () => {
  const html = render(h(ContentPopup, {
    open: true, position: 'bottom', variant: 'title', title: 'T',
    closePosition: 'top-right', closeOffset: { top: -10, right: 12 }, onClose: () => {},
  }))
  assert.match(html, /--mptk-popup-close-shift-top:-10rpx/, '调用方数字按 750 稿写成 rpx CSS 变量')
  assert.match(html, /--mptk-popup-close-shift-right:12rpx/, '右向同理')
  assert.match(html, /--mptk-popup-close-shift-bottom:0px/, '未给的轴显式给 0px 零值')
  assert.doesNotMatch(html, /(?:top|right|bottom|left):calc\(var\(--mptk-popup-close-base-/, 'JS 不内联定位属性，定位只在 CSS 档位里')
  assert.match(html, /mptk-popup__close--top-right/, '原档位类不变')
  assert.ok(html.indexOf('mptk-popup__close') > html.indexOf('mptk-popup__body'), '按钮仍在内容之后，层级不被图片盖住')
  assert.deepEqual(closeOffsetVars(undefined), {
    '--mptk-popup-close-shift-top': '0px',
    '--mptk-popup-close-shift-right': '0px',
    '--mptk-popup-close-shift-bottom': '0px',
    '--mptk-popup-close-shift-left': '0px',
  }, '未给偏移时四个变量都是 0px，原档位位置一字不变')

  // center + 默认 below-center：四向变量由档位自己的 calc 消费，JS 不猜锚点。
  const shifted = render(h(ContentPopup, {
    open: true, position: 'center', variant: 'image', image: { src: 'a.png' },
    closeOffset: { top: -10, right: 12 }, onClose: () => {},
  }))
  assert.match(shifted, /mptk-popup__close--below-center/, '默认档位为下方居中')
  assert.match(shifted, /--mptk-popup-close-shift-top:-10rpx/, '偏移转 rpx 落到按钮节点')
  assert.match(shifted, /--mptk-popup-close-shift-right:12rpx/, '右向同理')
  assert.doesNotMatch(shifted, /(?:top|right|bottom|left):calc\(var\(--mptk-popup-close-base-/, '不在 JS 里算定位')

  const viaImage = render(h(ImagePopup, {
    open: true, slides: [{ src: 'a.png', width: 200 }], closeOffset: { bottom: 20 }, onClose: () => {},
  }))
  assert.match(viaImage, /--mptk-popup-close-shift-bottom:20rpx/, 'ImagePopup 同样透传底座偏移')

  const demoPage = readFileSync(join(root, 'demo/src/pages/popup/index.tsx'), 'utf8')
  assert.doesNotMatch(demoPage, /叉偏移|closeOffset=/, '演示站不再展示关闭叉偏移')
  assert.match(demoPage, />上延伸</, '新增上延伸入口')
  assert.match(demoPage, /imageGeom === 'rise'\s*\n?\s*\? \{ src: HEADER_RISE_UP, offset: \{ top: -60 \}, \.\.\.NATURAL\.riseUp \}/, '上延伸：默认头部背景 + 上伸 60rpx + 原始尺寸')
  assert.match(demoPage, /imageGeom === 'both'\s*\n?\s*\? \{ src: HEADER_RISE_BOTH, offset: \{ top: -60, bottom: -100 \}, \.\.\.NATURAL\.riseBoth \}/, '上下双伸：上 60rpx 下 100rpx + 原始尺寸')
  assert.match(demoPage, /popup-header-rise-up\.png/, '上延伸图片走仓库 raw 地址')
  assert.match(demoPage, /popup-header-rise-both\.png/, '上下双伸图片走仓库 raw 地址')
  for (const name of ['popup-header-rise-up.png', 'popup-header-rise-both.png']) {
    assert.ok(existsSync(join(root, 'assets/popup', name)), `${name} 必须落在 assets/popup`)
  }
})

test('ContentPopup 徽标对象：四形态、描边开关、有符号偏移与关闭位避让', () => {
  const base = {
    open: true,
    variant: 'badge',
    title: 'Hi',
    closePosition: 'top-right',
    onClose: () => {},
  }
  const glyph = render(h(ContentPopup, {
    ...base,
    badge: {
      size: 72,
      overlap: '40%',
      offset: { anchor: 'left', x: 20, y: -8 },
      border: { width: 3, color: '#fff' },
      content: { kind: 'glyph', node: h('span', null, 'b') },
    },
  }))
  assert.match(glyph, /mptk-content-popup__header--badge/)
  assert.match(glyph, /mptk-content-popup__badge\b/)
  assert.match(glyph, /mptk-content-popup__lead-glyph/)
  assert.match(glyph, /translateY\(-40%\)/)
  assert.match(glyph, /width:72rpx/)
  assert.match(glyph, /border-width:3rpx/)
  assert.match(glyph, /border-color:\s*#fff/)
  assert.match(glyph, /left:20rpx/, '靠左档有符号 x 生效')
  assert.match(glyph, /top:-8rpx/, '有符号 y 走 top，不拼进 translateY')
  assert.match(glyph, /mptk-popup__close--below-center/)
  assert.doesNotMatch(glyph, /mptk-popup__close--top-right/)
  assert.doesNotMatch(glyph, /translateY\(--/, '不能拼出 --8rpx 非法值')

  // 内置 icon：name 直接透给 Icon；size 数字按 750 稿转 rpx。
  const icon = render(h(ContentPopup, { ...base, badge: { content: { kind: 'icon', name: 'common.base:AIdamoxing', size: 28 } } }))
  assert.match(icon, /mptk-content-popup__lead-icon/, '内置 icon 形态')
  assert.match(icon, /font-size:\s*28rpx/, '图标尺寸可覆盖')

  // 第三方类名：两个类名一起落到 Text 的 class，不经过 Icon 的 name 解析。
  const iconClass = render(h(ContentPopup, { ...base, badge: { content: { kind: 'iconClass', className: 'fa fa-star', size: '20px' } } }))
  assert.match(iconClass, /mptk-content-popup__lead-iconclass fa fa-star/, '第三方两类名原样透传')
  assert.match(iconClass, /font-size:\s*20px/)

  // 图片：aspectFill + 可设宽高，空宽度时由 CSS 100% 撑满容器。
  const image = render(h(ContentPopup, { ...base, badge: { content: { kind: 'image', src: 'a.png', width: 40, height: 40 } } }))
  assert.match(image, /mptk-content-popup__lead-image/)
  assert.match(image, /<image/)
  assert.match(image, /aspectFill/)
  assert.match(image, /width:40rpx/)

  // 描边关闭 + 居中档自定义 x 用 calc 叠加百分比。
  const noBorder = render(h(ContentPopup, { ...base, badge: { border: false, offset: { x: '10%' }, content: { kind: 'glyph', node: h('span') } } }))
  assert.match(noBorder, /border-width:\s*0/)
  assert.match(noBorder, /left:\s*calc\(50% \+ 10%\)/)

  // 徽标外圈描边默认开（与 header 横向分割线是两回事）；默认 blue tone。
  const plain = render(h(ContentPopup, { ...base, badge: { content: { kind: 'glyph', node: h('span') } } }))
  assert.match(plain, /mptk-content-popup__badge--tone-blue/, '默认 blue 预设色')
  assert.match(plain, /border-width:\s*var\(--mptk-c-content-popup-badge-border-w\)/, '徽标外圈描边默认开')
  assert.doesNotMatch(plain, /mptk-content-popup__header--divided/, '徽标头默认没有 header 横向分割线')
  const green = render(h(ContentPopup, { ...base, badge: { tone: 'green', content: { kind: 'glyph', node: h('span') } } }))
  assert.match(green, /mptk-content-popup__badge--tone-green/, 'tone 可切色')
  const solid = render(h(ContentPopup, { ...base, badge: { background: '#fff', content: { kind: 'glyph', node: h('span') } } }))
  assert.match(solid, /background-color:\s*#fff/, '显式纯色生效')
  assert.match(solid, /background-image:\s*none/, '显式纯色盖掉 tone 预设渐变')
})

test('ContentPopup 头像选择与外伸徽标四角叠位插槽', () => {
  const base = { open: true, variant: 'badge', onClose: () => {} }
  const avatar = render(h(ContentPopup, {
    ...base,
    badge: {
      size: 132,
      content: {
        kind: 'image', src: 'a.png', width: 132, height: 132,
        chooseAvatar: true, onChooseAvatar: () => {}, onClick: () => {},
      },
    },
  }))
  assert.match(avatar, /<button class="mptk-content-popup__lead-avatar-btn"/, 'chooseAvatar 用原生 Button 包图片')
  assert.match(avatar, /<image/, '图片仍渲染')
  assert.match(avatar, /aspectFill/, '图片仍按 aspectFill 裁圆')
  assert.match(avatar, /width:132rpx/, '图片尺寸按 750 稿输出 rpx')
  assert.match(avatar, /height:132rpx/, '徽标高度按 750 稿输出 rpx')

  const plainImage = render(h(ContentPopup, {
    ...base,
    badge: { content: { kind: 'image', src: 'a.png' } },
  }))
  assert.doesNotMatch(plainImage, /mptk-content-popup__lead-avatar-btn/, '未开 chooseAvatar 不套 Button')

  const overlay = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span', null, 'avatar') },
      overlay: { node: h('i', null, 'dot') },
    },
  }))
  assert.match(overlay, /mptk-content-popup__badge-wrap/, '徽标定位挂外层 wrap')
  assert.match(overlay, /mptk-content-popup__badge-overlay--bottom-right/, '叠位默认右下')
  assert.doesNotMatch(overlay, /mptk-content-popup__badge-overlay--interactive/, '叠位默认不吃点击，不拦截头像')
  assert.match(overlay, /transform:\s*translate\(50%,\s*50%\)/, '图标中心默认落在角点（半挂出）')
  const badgeEnd = overlay.indexOf('</view>', overlay.indexOf('mptk-content-popup__badge '))
  assert.ok(badgeEnd > 0 && overlay.slice(badgeEnd).includes('<i>dot</i>'), '叠位节点在徽标外层，不被圆角裁切')

  const inward = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span') },
      overlay: { node: h('i', null, 'dot'), placement: 'top-left', offset: 8 },
    },
  }))
  assert.match(inward, /mptk-content-popup__badge-overlay--top-left/, '四角可选')
  assert.match(inward, /translate\(calc\(-50% \+ 8rpx\),\s*calc\(-50% \+ 8rpx\)\)/, '正 offset 向内收')

  const outward = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span') },
      overlay: { node: h('i', null, 'dot'), placement: 'bottom-right', offset: -6 },
    },
  }))
  assert.match(outward, /translate\(calc\(50% \+ 6rpx\),\s*calc\(50% \+ 6rpx\)\)/, '负 offset 向外挂')

  const axes = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span') },
      overlay: { node: h('i', null, 'dot'), offset: { x: 4, y: 10 } },
    },
  }))
  assert.match(axes, /translate\(calc\(50% - 4rpx\),\s*calc\(50% - 10rpx\)\)/, 'offset 支持 x/y 分轴')

  const signed = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span') },
      overlay: { node: h('i', null, 'dot'), offset: '+8px' },
    },
  }))
  assert.match(signed, /translate\(calc\(50% - 8px\),\s*calc\(50% - 8px\)\)/, '字符串前导 + 不拼出 - +8px')
  const negativeString = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span') },
      overlay: { node: h('i', null, 'dot'), offset: '-8px' },
    },
  }))
  assert.match(negativeString, /translate\(calc\(50% \+ 8px\),\s*calc\(50% \+ 8px\)\)/, '字符串负号向外挂')
  const signedAxes = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span') },
      overlay: { node: h('i', null, 'dot'), offset: { x: '+4px', y: '-10px' } },
    },
  }))
  assert.match(signedAxes, /translate\(calc\(50% - 4px\),\s*calc\(50% \+ 10px\)\)/, '分轴字符串正负号正确')

  const interactive = render(h(ContentPopup, {
    ...base,
    badge: {
      content: { kind: 'glyph', node: h('span') },
      overlay: { node: h('i', null, 'dot'), interactive: true },
    },
  }))
  assert.match(interactive, /mptk-content-popup__badge-overlay--interactive/, 'interactive 显式恢复叠位命中')

  const css = readFileSync(join(root, 'src/content-popup/style/index.scss'), 'utf8')
  assert.match(css, /\.mptk-content-popup__badge-overlay\s*\{[^}]*pointer-events:\s*none/, '叠位默认 pointer-events:none')
  assert.match(css, /\.mptk-content-popup__badge-overlay--interactive\s*\{[^}]*pointer-events:\s*auto/, 'interactive 恢复 auto')
  assert.match(css, /\.mptk-content-popup__lead-avatar-btn::after\s*\{[^}]*border:\s*none/, 'chooseAvatar 按钮清 ::after 默认边框')
})

test('ContentPopup headerImage 与 headerIcon 正交，iconColor 落到图标，两档标题同一类', () => {
  // 图片背景与纯色/渐变同层叠加；不裁切外伸图标，故给 header 而非 overflow:hidden。
  const withImage = render(h(ContentPopup, {
    open: true,
    title: 'T',
    headerBackground: '#fff',
    headerImage: { src: 'head.png', mode: 'contain', position: 'left', repeat: true },
  }))
  assert.match(withImage, /mptk-content-popup__header[^>]*background-color:\s*#fff/, '纯色背景仍在 header 层')
  assert.match(withImage, /mptk-content-popup__header[^>]*background-image:\s*url\(/, '图片背景与纯色同层')
  assert.match(withImage, /head\.png/, '图片地址落到 header')
  assert.match(withImage, /background-size:contain/, 'mode 落到 background-size')
  assert.match(withImage, /background-position:left/, 'position 可配')
  assert.match(withImage, /background-repeat:repeat/, 'repeat 可配')

  // title 档走与 badge 档同一份四形态渲染，iconColor 优先于 tone 字色，content.color 又优先于 iconColor。
  const colored = render(h(ContentPopup, {
    open: true,
    title: 'T',
    headerIcon: { kind: 'icon', name: 'common.base:AIdamoxing' },
    iconColor: '#f00',
  }))
  assert.match(colored, /mptk-content-popup__lead-icon/, 'title 档图标并入 __lead-* 类族')
  assert.match(colored, /color:\s*#f00/, 'iconColor 落到图标节点')
  assert.doesNotMatch(colored, /lead-slot--framed/, '通用 iconColor 只上色，不该自动加圆环')

  const own = render(h(ContentPopup, {
    open: true,
    title: 'T',
    headerIcon: { kind: 'icon', name: 'common.base:AIdamoxing', color: '#0f0' },
    iconColor: '#f00',
  }))
  assert.match(own, /color:\s*#0f0/, 'content.color 优先于 iconColor')
  assert.doesNotMatch(own, /color:\s*#f00/, '被覆盖的 iconColor 不残留')

  // title 档标题在图标右侧；image / badge 档标题走 header 外的独立 headline，字号字色同 __title。
  const titleHtml = render(h(ContentPopup, { open: true, title: '同一个标题' }))
  const badgeHtml = render(h(ContentPopup, {
    open: true,
    variant: 'badge',
    title: '同一个标题',
    subtitle: '顶层副标题',
    badge: { content: { kind: 'glyph', node: h('span') } },
  }))
  assert.match(titleHtml, /<text class="mptk-content-popup__title">同一个标题<\/text>/)
  assert.match(badgeHtml, /<text class="mptk-content-popup__title">同一个标题<\/text>/, '两档标题同一类，字号同档')
  assert.match(badgeHtml, /mptk-content-popup__headline/, '外伸档标题走独立标题行')
  assert.doesNotMatch(badgeHtml, /mptk-content-popup__title-text--raised/, '标题不再塞进图标文案块')
  assert.doesNotMatch(badgeHtml, /顶层副标题/, '外伸档不显示副标题')

  // 标题不跟徽标锚点走：靠左/靠右也出，且标题行排在 header 之后、content 之前。
  for (const anchor of ['left', 'right']) {
    const side = render(h(ContentPopup, {
      open: true,
      variant: 'badge',
      title: `${anchor}档标题`,
      badge: { content: { kind: 'glyph', node: h('span') }, offset: { anchor } },
    }))
    assert.match(side, new RegExp(`${anchor}档标题`), `${anchor} 档也出标题`)
    assert.ok(
      side.indexOf('mptk-content-popup__headline') > side.indexOf('mptk-content-popup__header--badge') &&
      side.indexOf('mptk-content-popup__headline') < side.indexOf('mptk-content-popup__content'),
      '标题行在 header 与内容之间',
    )
  }

  // 没有 title 就不渲染标题行；图片头有 title 时同样出。
  const noTitle = render(h(ContentPopup, {
    open: true, variant: 'badge', badge: { content: { kind: 'glyph', node: h('span') } },
  }))
  assert.doesNotMatch(noTitle, /mptk-content-popup__headline/, '没传 title 不出标题行')
  const imageHtml = render(h(ContentPopup, {
    open: true, variant: 'image', image: { src: 'x.png' }, title: '图片头标题',
  }))
  assert.match(imageHtml, /mptk-content-popup__headline/, '图片头也走同一标题行')
  assert.match(imageHtml, /<text class="mptk-content-popup__title">图片头标题<\/text>/)
  assert.ok(
    imageHtml.indexOf('mptk-content-popup__headline') > imageHtml.indexOf('mptk-content-popup__image'),
    '标题行排在图片之后',
  )
})

test('ContentPopup 徽标空内容不渲染空容器：只传 title 不再造空徽标', () => {
  const html = render(h(ContentPopup, { open: true, variant: 'badge', title: '只有标题' }))
  assert.doesNotMatch(html, /mptk-content-popup__header--badge/, '没有 content 连头部都不渲染')
  assert.doesNotMatch(html, /mptk-content-popup__badge(?![-\w])/, '没有 content 就不渲染徽标容器')
})

test('ContentPopup 背景渐变：默认 165deg、fadeFrom/fadeTo 把颜色收在分割线之前', () => {
  const grad = (value, extra = {}) =>
    render(h(ContentPopup, { open: true, title: 'T', ...extra, headerBackground: value }))
  const has = (html, pattern, why) => assert.match(html, pattern, why)

  has(grad({ from: '#a', to: '#b' }), /linear-gradient\(165deg,\s*#a,\s*#b\)/, '双色渐变默认 165deg（偏左起色）')
  has(grad({ from: '#a' }), /linear-gradient\(165deg,\s*#a,\s*var\(--mptk-surface-elevated\)\)/, 'to 缺省淡出到面板底色')
  has(grad({ from: '#a', direction: 45, to: '#b' }), /linear-gradient\(45deg,\s*#a,\s*#b\)/, '数字角度直接落成 deg')
  has(grad({ from: '#a', to: '#b', direction: 'to-bottom' }), /linear-gradient\(180deg,\s*#a,\s*#b\)/, '方位枚举仍照旧映射')

  // 只有 fadeFrom：起始色保持到 8% 才开始过渡，到末端（100%）才淡出到底色。
  has(grad({ from: '#a', fadeFrom: 8 }), /linear-gradient\(165deg,\s*#a 0%,\s*#a 8%,\s*var\(--mptk-surface-elevated\) 100%\)/, 'fadeFrom 单独用：终点在 100%')
  // fadeFrom + fadeTo：顶部 5% 纯色，到 70% 已淡出到底色，70%→线（100%）整段保持底色。
  has(grad({ from: '#a', fadeFrom: 5, fadeTo: 70 }), /linear-gradient\(165deg,\s*#a 0%,\s*#a 5%,\s*var\(--mptk-surface-elevated\) 70%\)/, 'fadeTo 让淡出在 70% 就结束，到线前收干净')
  has(grad({ from: '#a', fadeTo: 70 }), /linear-gradient\(165deg,\s*#a 0%,\s*#a 0%,\s*var\(--mptk-surface-elevated\) 70%\)/, '只给 fadeTo 则从 0% 就过渡')

  const twoTone = grad({ from: '#a', to: '#b', fadeFrom: 5, fadeTo: 70 })
  has(twoTone, /linear-gradient\(165deg,\s*#a,\s*#b\)/, '双色渐变忽略 fadeFrom/fadeTo')

  const panel = render(h(ContentPopup, { open: true, panelBackground: { from: '#a', to: '#b' } }))
  has(panel, /linear-gradient\(165deg,\s*#a,\s*#b\)/, '整面板渐变走同一套解析')
})

test('ContentPopup headerTone 按头部底色明暗反色是库内能力，消费方不写私有类名', () => {
  const onLight = render(h(ContentPopup, { open: true, title: 'T', headerTone: 'on-light' }))
  assert.match(onLight, /mptk-content-popup__header--on-light/, '浅底头生成 on-light 修饰类')
  const onDark = render(h(ContentPopup, { open: true, title: 'T', headerTone: 'on-dark' }))
  assert.match(onDark, /mptk-content-popup__header--on-dark/, '深底头生成 on-dark 修饰类')
  const normal = render(h(ContentPopup, { open: true, title: 'T' }))
  assert.doesNotMatch(normal, /mptk-content-popup__header--on-(light|dark)/, '默认 normal 不带反色类')

  const css = readFileSync(join(root, 'src/content-popup/style/index.scss'), 'utf8')
  assert.match(css, /\.mptk-content-popup__header--on-light\s*\{[^}]*--mptk-c-content-popup-head-ink:\s*var\(--mptk-c-content-popup-head-ink-on-light\)/, '浅底头切固定深字 token')
  assert.match(css, /\.mptk-content-popup__header--on-light\.mptk-content-popup__header--divided\s*\{[^}]*border-bottom-color:\s*var\(--mptk-c-content-popup-head-divider-on-light\)/, '浅底头切深线')
  assert.match(css, /\.mptk-content-popup__header--on-dark\s*\{[^}]*--mptk-c-content-popup-head-ink:\s*var\(--mptk-c-content-popup-head-ink-on-dark\)/, '深底头切固定白字 token')
  assert.match(css, /\.mptk-content-popup__header--on-dark\.mptk-content-popup__header--divided\s*\{[^}]*border-bottom-color:\s*var\(--mptk-c-content-popup-head-divider-on-dark\)/, '深底头切固定白线')

  const popupPage = readFileSync(join(root, 'demo/src/pages/popup/index.tsx'), 'utf8')
  assert.match(popupPage, /useThemeSnapshot/, '整体渐变按主题切明暗配色')
  assert.match(popupPage, /contentMode === 'head-light' \? 'on-light'/, '浅底头按底色给 on-light')
  assert.match(popupPage, /contentMode === 'head-dark' \? 'on-dark'/, '深底头按底色给 on-dark')
  assert.match(popupPage, /headerTone=\{headerTone\}/, '演示用语义化 prop')
  assert.doesNotMatch(popupPage, /demo-content-popup--deep-head/, '演示不再传私有类名')
  assert.doesNotMatch(popupPage, /headerDividerColor/, '线色由 headerTone 带出，不单独传')
  const appScss = readFileSync(join(root, 'demo/src/app.scss'), 'utf8')
  assert.doesNotMatch(appScss, /demo-content-popup--deep-head/, 'demo 不再写私有覆盖类')

  // 演示按钮拆成「头部渐变」与「整体渐变」两组 Cell，各两个按钮。
  assert.match(popupPage, /title="头部渐变"/, '有头部渐变 Cell')
  assert.match(popupPage, /title="整体渐变"/, '有整体渐变 Cell')
  assert.doesNotMatch(popupPage, /title="渐变背景"/, '旧的合并 Cell 已拆掉')
  const headCell = popupPage.slice(popupPage.indexOf('title="头部渐变"'), popupPage.indexOf('title="整体渐变"'))
  assert.equal((headCell.match(/>头部[浅深]</g) ?? []).length, 2, '头部渐变 Cell 只放浅/深两个按钮')
  const wholeCell = popupPage.slice(popupPage.indexOf('title="整体渐变"'), popupPage.indexOf('title="图片头"'))
  assert.match(wholeCell, />渐隐</, '整体渐变有渐隐')
  assert.match(wholeCell, />渐变</, '整体渐变有渐变')

  // 渐隐走 panelBackground（铺满整面板含头部），明暗各一支深蓝系色，不再限于 header。
  const palette = popupPage.slice(popupPage.indexOf('const panelBackground'), popupPage.indexOf('const headerTone'))
  assert.match(palette, /panel-fade[\s\S]*fadeFrom: 0, fadeTo: 45/, '渐隐自顶部即渐变、到 45% 已完全收净')
  assert.match(palette, /dark[\s\S]*rgba\(107, 138, 253, \.18\)/, '暗档渐隐用淡蓝，左上一点即收')
  assert.match(palette, /#1E3A8A[\s\S]*#0F172A/, '暗档整体渐变用深蓝系')
  assert.doesNotMatch(popupPage, /#FFF3E0|#FFCC80|#FFE8CC|3A2E1E/, '没有浅橙/屎黄旧配色')
  const headerBg = popupPage.slice(popupPage.indexOf('const headerBackground'), popupPage.indexOf('const panelBackground'))
  assert.match(headerBg, /imageGeom === 'transparent' \? 'transparent'/, '只有透明档由几何档决定头部透明')
  assert.doesNotMatch(headerBg, /imageGeom === '(rise|both|wide)'/, '上延伸/双伸/超宽档仍走默认头部底色')
  assert.doesNotMatch(headerBg, /fadeFrom/, '渐隐不再放在 headerBackground')
  assert.doesNotMatch(popupPage, /head-fade/, '不再有旧的 head-fade 模式名')
})

test('ContentPopup 分割线颜色可配，线下间距归 body 上间距恒给', () => {
  const lineColor = render(h(ContentPopup, { open: true, title: 'T', headerDividerColor: 'var(--mptk-danger)' }))
  assert.match(lineColor, /mptk-content-popup__header[^>]*style="[^"]*border-bottom-color:\s*var\(--mptk-danger\)/, '线色可覆盖')
  const noColor = render(h(ContentPopup, { open: true, title: 'T' }))
  assert.doesNotMatch(noColor, /mptk-content-popup__header[^>]*style="[^"]*border-bottom-color:/, '不传则不内联，走默认 token')

  for (const divider of [true, false]) {
    const html = render(h(ContentPopup, { open: true, title: 'T', headerDivider: divider }))
    assert.match(html, /mptk-content-popup__content--top-gap/, `headerDivider=${String(divider)} 时 body 上间距都要在`)
  }
})

test('ContentPopup 头部只有一层，背景与留白同层，字色走 token', () => {
  const html = render(h(ContentPopup, { open: true, variant: 'title', title: 'T', headerBackground: { from: '#a', to: '#b' } }))
  assert.equal((html.match(/mptk-content-popup__header(?!--)/g) ?? []).length, 1, '头部壳只能一层，别再套 __head')
  assert.doesNotMatch(html, /class="mptk-content-popup__head(?!er|line)[ "]/, '__head 外层应已删除')
  assert.match(html, /mptk-content-popup__header--title[^>]*background-image:/, '背景与 title 留白在同一层')
  assert.doesNotMatch(html, /mptk-content-popup__header[^>]*style="[^"]*padding-top:/, '文字头不该带徽标预留的 padding-top')

  // 徽标预留只属于 badge 档：传了 badge 的文字头也不能被误加顶部留白。
  const titleWithBadge = render(h(ContentPopup, { open: true, variant: 'title', title: 'T', badge: { size: 72, content: { kind: 'glyph', node: h('span') } } }))
  assert.doesNotMatch(titleWithBadge, /mptk-content-popup__header[^>]*style="[^"]*padding-top:/, 'badge 不该污染文字头')

  const badge = render(h(ContentPopup, { open: true, variant: 'badge', badge: { size: 72, overlap: '40%', content: { kind: 'glyph', node: h('span', null, 'b') } } }))
  assert.match(badge, /mptk-content-popup__header[^>]*style="[^"]*padding-top:/, '徽标档才保留预留高度')

  const css = readFileSync(join(root, 'src/content-popup/style/index.scss'), 'utf8')
  assert.match(css, /\.mptk-content-popup__title\s*\{[^}]*color:\s*var\(--mptk-c-content-popup-head-ink\)/, '主字色走 token')
  assert.match(css, /\.mptk-content-popup__subtitle\s*\{[^}]*color:\s*var\(--mptk-c-content-popup-head-ink-2\)/, '副字色走 token')
})

test('ContentPopup 按钮横纵两轴生效，槽位覆盖配置', () => {
  const column = render(h(ContentPopup, { open: true, actions: [{ text: 'A' }, { text: 'B' }], actionsLayout: 'column' }))
  assert.match(column, /mptk-content-popup__actions--column/)
  const row = render(h(ContentPopup, { open: true, actions: [{ text: 'A' }], actionsAlign: 'left' }))
  assert.match(row, /justify-content:flex-start/)
  const slots = render(h(ContentPopup, {
    open: true,
    variant: 'title',
    title: '配置标题',
    actions: [{ text: '配置按钮' }],
    header: h('span', null, '自定义头'),
    footer: h('span', null, '自定义脚'),
  }))
  assert.match(slots, /自定义头/)
  assert.doesNotMatch(slots, /class="mptk-content-popup__title"/)
  assert.match(slots, /自定义脚/)
  assert.doesNotMatch(slots, /配置按钮/)
})

test('ContentPopup footer 四档：stack 拉通、row 按比例、joined 竖线、上边线与槽位覆盖', () => {
  const stack = render(h(ContentPopup, {
    open: true,
    actions: [{ text: 'A' }, { text: 'B' }, { text: 'C' }],
    footerConfig: { layout: 'stack', divider: true, dividerColor: '#123456' },
  }))
  assert.match(stack, /mptk-content-popup__actions--stack/)
  assert.match(stack, /mptk-content-popup__actions--column/)
  assert.doesNotMatch(stack, /mptk-content-popup__action--divided/)
  assert.match(stack, /mptk-content-popup__foot--divided/)
  assert.match(stack, /border-top-color:\s*#123456/)
  assert.match(stack, /mptk-content-popup__content--divider-gap/)

  const row = render(h(ContentPopup, {
    open: true,
    actions: [{ text: '取消' }, { text: '确定' }],
    footerConfig: { layout: 'row', ratios: [1, 2] },
  }))
  assert.match(row, /mptk-content-popup__actions--row/)
  assert.match(row, /flex-grow:\s*1/)
  assert.match(row, /flex-grow:\s*2/)
  assert.doesNotMatch(row, /mptk-content-popup__foot--divided/)

  const joined = render(h(ContentPopup, {
    open: true,
    actions: [{ text: '复制', icon: 'common.base:fuzhi' }, { text: '删除' }],
    footerConfig: { layout: 'row', separation: 'joined' },
  }))
  assert.match(joined, /mptk-content-popup__actions--joined/)
  assert.match(joined, /mptk-content-popup__foot--divided/)
  // foot 必须真的挂 joined 类，否则 SCSS 的四边 padding:0 不生效，竖线上下仍留白。
  assert.match(joined, /mptk-content-popup__foot--joined/, 'joined 底栏必须挂 foot--joined，不能只靠 SCSS 规则')
  assert.doesNotMatch(row, /mptk-content-popup__foot--joined/, 'spaced 档不许挂 joined 类')
  // joined = 与面板融合的透明文字按钮栏：ghost 皮肤 + 格子类，第二项才带分隔线。
  assert.match(joined, /mptk-btn--ghost/)
  assert.match(joined, /mptk-content-popup__action-cell/)
  assert.equal((joined.match(/mptk-content-popup__action--divided/g) ?? []).length, 1)
  assert.doesNotMatch(joined, /border-radius/)
  assert.match(joined, /koc-i-common-base-fuzhi/)

  // 调用方显式 variant 优先：joined 档传 solid 不被强制改回 ghost。
  const solid = render(h(ContentPopup, {
    open: true,
    actions: [{ text: '确定', variant: 'solid' }],
    footerConfig: { layout: 'row', separation: 'joined' },
  }))
  assert.match(solid, /mptk-btn--solid/)
  assert.doesNotMatch(solid, /mptk-btn--ghost/)

  // 槽位覆盖：footer 存在时 footerConfig / actions 都不渲染。
  const slot = render(h(ContentPopup, {
    open: true,
    actions: [{ text: '配置按钮' }],
    footerConfig: { layout: 'joined' },
    footer: h('span', null, '自定义脚'),
  }))
  assert.match(slot, /自定义脚/)
  assert.doesNotMatch(slot, /mptk-content-popup__actions/)
  assert.doesNotMatch(slot, /配置按钮/)
})

test('ContentPopup 三档位置生效，左右越界回落到中部', () => {
  const top = render(h(ContentPopup, { open: true, position: 'top' }))
  assert.match(top, /mptk-popup__panel--top/)
  const left = render(h(ContentPopup, { open: true, position: 'left' }))
  assert.match(left, /mptk-popup__panel--center/)
  assert.doesNotMatch(left, /mptk-popup__panel--left/)
})

test('宽度与整框锁在渲染节点上生效，只有例外按钮保留可点', () => {
  const html = render(h(ContentPopup, {
    open: true,
    width: 280,
    locked: true,
    lockExceptions: ['cancel'],
    actions: [
      { text: '仍可点', lockKey: 'cancel' },
      { text: '被锁住', lockKey: 'confirm' },
    ],
  }))
  assert.match(html, /mptk-popup--blocked/)
  assert.match(html, /width:\s*280rpx/)
  const buttons = [...html.matchAll(/<view class="(mptk-btn[^"]*)"[^>]*><text[^>]*>([^<]*)<\/text>/g)]
    .map((match) => ({ className: match[1], text: match[2] }))
  const exempt = buttons.filter((button) => button.className.includes('mptk-btn--lock-exempt'))
  assert.equal(exempt.length, 1, '只有一个例外按钮恢复可点')
  assert.equal(exempt[0].text, '仍可点')
  assert.deepEqual(
    buttons.filter((button) => !button.className.includes('mptk-btn--lock-exempt')).map((button) => button.text),
    ['被锁住'],
  )
})

test('Button loading 语义正交：有 icon 顶替图标位，无 icon 整枚转圈，定宽也不改落点', () => {
  // 有图标：圈落在 mptk-btn__icon 槽位，文字保留，不套 spin-layer。
  const withIcon = render(h(Button, { loading: true, icon: 'common.base:home' }, '确定'))
  assert.match(withIcon, /mptk-btn__spinner mptk-btn__icon/)
  assert.doesNotMatch(withIcon, /mptk-btn--spin-circle/)
  assert.match(withIcon, />确定</, '有图标时文字保留')

  // 无图标：文字隐形占位、圈进铺满层（spinCircle），尺寸不动。
  const noIcon = render(h(Button, { loading: true }, '确定'))
  assert.match(noIcon, /mptk-btn--spin-circle/)
  assert.match(noIcon, /mptk-btn__spin-layer/)
  assert.match(noIcon, /mptk-btn__spinner(?! mptk-btn__icon)/)

  // 定宽按钮无图标仍走整枚转圈：不再因钉死宽度改成 inline 插文字前。
  const fixed = render(h(Button, { loading: true, width: 200 }, '确定'))
  assert.match(fixed, /mptk-btn--spin-circle/)
  assert.match(fixed, /width:\s*200rpx/, '定宽仍然生效，只是不再改变圈的落点')

  // 显式逃生口保留：loadingMode=inline 时圈插文字前、文字不隐藏。
  const inline = render(h(Button, { loading: true, loadingMode: 'inline' }, '确定'))
  assert.doesNotMatch(inline, /mptk-btn--spin-circle/)
  assert.match(inline, /mptk-btn__spinner mptk-btn__icon/)
  assert.match(inline, />确定</)
})

test('Button 色输入边界：已知变量映射语义色档、未知变量拒绝、具体色值派生', () => {
  const named = render(h(Button, { color: 'var(--mptk-success)' }, '确定'))
  assert.match(named, /mptk-btn--success/, '已知库变量必须映射到语义色档')
  assert.doesNotMatch(named, /mptk-btn--custom/, '已知变量不吃行内派生值')
  assert.doesNotMatch(named, /--mptk-btn-custom-bg-light/, '不应写出兜底自定义变量')
  assert.throws(
    () => render(h(Button, { color: 'var(--brand)' }, '确定')),
    /未登记的 CSS 变量色/,
    '未知变量必须显式拒绝',
  )

  const valid = render(h(Button, {
    color: '#3b5bdb',
    style: { '--mptk-btn-bg': 'red', '--mptk-btn-custom-bg-light': 'green', width: 120 },
  }, '确定'))
  assert.match(valid, /mptk-btn--custom/, '可解析的品牌色走自定义色档')
  assert.match(valid, /--mptk-btn-custom-bg-light:\s*#3b5bdb/, '内部派生值必须写进去')
  assert.doesNotMatch(valid, /--mptk-btn-bg:\s*red/, '宿主不能盖内部底变量，否则主题切换与对比度都失效')
  assert.match(valid, /width:\s*120px/, '布局样式照常生效')
})

test('createKitApp 自动注入生成配置；无插件环境保留已有手动配置', () => {
  resetKitForTests()
  setKitConfig({ runtime: { request: { timeout: 4321 } } })
  createKitApp(() => null)
  assert.equal(getKitConfig().runtime.request.timeout, 4321, '无插件环境不能把手动注入的配置冲掉')
  resetKitForTests()
})

test('createKitApp 指纹识别统一配置变化：request 默认值变更整体重配', () => {
  resetKitForTests()
  createKitApp(() => null)
  const firstFaces = getFaces()
  setKitConfig({ runtime: { request: { timeout: 4321 } } })
  createKitApp(() => null)
  assert.notEqual(getFaces(), firstFaces, '配置变更后必须整体重放配置')
  resetKitForTests()
})

test('createKitApp 指纹识别 onThemeChange 实现变化：主题副作用重绑', () => {
  resetKitForTests()
  let firstCalls = 0
  createKitApp(() => null, { theme: { mode: 'auto', onThemeChange: () => { firstCalls += 1 } } })
  const baseline = firstCalls
  themeState().setSystemDark(true)
  assert.equal(firstCalls, baseline + 1, '首次绑定已按当前明档回调一次，切暗还要再回调一次')

  let secondCalls = 0
  createKitApp(() => null, { theme: { mode: 'auto', onThemeChange: () => { secondCalls += 1 } } })
  themeState().setSystemDark(false)
  themeState().setSystemDark(true)
  assert.ok(secondCalls > 0, '换实现后主题副作用必须重绑')
  assert.equal(firstCalls, baseline + 1, '旧实现不能再被调用')
  resetKitForTests()
})

test('闸门禁用态与转圈态正交：被锁的按钮置灰但没有圈，转圈的按钮走加载观感', () => {
  const locked = { blocked: true, exceptions: ['exempt'] }
  const inside = (node) => h(LayerLockContext.Provider, { value: locked }, node)

  // 被闸门锁住：看得见不可点（--disabled），但绝不能转圈。
  const blocked = render(inside(h(Button, { lockKey: 'confirm' }, '确定')))
  assert.match(blocked, /mptk-btn--disabled/, '被锁的按钮要显出禁用态')
  assert.doesNotMatch(blocked, /mptk-btn__spinner/, '被锁不是转圈')

  // 白名单例外：既不灰也不转圈。
  const exempt = render(inside(h(Button, { lockKey: 'exempt' }, '仍可点')))
  assert.doesNotMatch(exempt, /mptk-btn--disabled|mptk-btn__spinner/, '例外按钮保持常态')

  // 正在跑的那个：只有它有圈；它同样属于「现在不能点」，走 --loading 的不可用观感，
  // 但不借用 --disabled —— 那是闸门锁的语义，不是「自己在跑」。
  const pending = render(inside(h(Button, { lockKey: 'confirm', loading: true }, '确定')))
  assert.match(pending, /mptk-btn__spinner/, '正在跑的按钮转圈')
  assert.match(pending, /mptk-btn--loading/, '加载中的按钮要标出不可用观感')
  assert.doesNotMatch(pending, /mptk-btn--disabled/, '转圈不许借用闸门锁的类')

  // 判定本身：locked 只表达「不可点」，不等于 loading。
  assert.deepEqual(decideGate(locked, 'confirm'), { blocked: true, exempt: false, locked: true })
  assert.equal(decideGate(locked, 'confirm').locked, true)
})

test('命令式对话框三形态共用 ContentPopup 视觉，默认无叉且宽度可配', async () => {
  resetKitForTests()
  markHostMounted('dialog')
  const pending = [
    confirm('横排', { layout: 'spaced' }),
    confirm('竖排', { layout: 'stack', position: 'bottom', width: 260 }),
    alert('竖线', { layout: 'joined' }),
  ]
  const html = render(h(DialogHost))
  for (const name of ['spaced', 'stack', 'joined']) {
    assert.match(html, new RegExp(`mptk-content-popup__actions--${name}`), `${name} 形态没渲染`)
  }
  assert.match(html, /mptk-popup__panel--bottom/)
  assert.match(html, /width:\s*260rpx/)
  assert.doesNotMatch(html, /mptk-popup__close/, '命令式对话框默认不该有关闭叉')
  resetKitForTests()
  await Promise.allSettled(pending)
})

test('固定类型的 inline 图标按语义色渲染，note 在标题下做副标题', async () => {
  resetKitForTests()
  markHostMounted('dialog')
  const pending = [
    alert('提示', { type: 'success', title: '标题', note: '标题下的小字' }),
    alert('纯文字', { title: '纯标题', note: '无图标也有小字' }),
    alert('自定义', { type: 'success', icon: 'common.base:home', title: '自定义图标' }),
  ]
  const html = render(h(DialogHost))
  assert.equal([...html.matchAll(/mptk-content-popup__lead-slot--framed/g)].length, 1, '只有固定图标套圆环，自定义 icon 不加圈')
  assert.match(html, /color:\s*var\(--mptk-c-dialog-type-fg-success\)/, 'inline 图标上语义色')
  assert.match(html, /mptk-content-popup__lead-slot--framed[^>]*style="[^"]*color:\s*var\(--mptk-c-dialog-type-fg-success\)/, '圆环取图标色')
  assert.match(html, /mptk-content-popup__subtitle[^>]*>[^<]*标题下的小字/, '备注小字走副标题节点')
  assert.match(html, /mptk-content-popup__subtitle[^>]*>[^<]*无图标也有小字/, '纯文字档的小字不能丢')
  resetKitForTests()
  await Promise.allSettled(pending)
})

test('声明式 Dialog 与命令式共用 ContentPopup 面板与底栏', () => {
  const html = render(h(Dialog, { open: true, title: '声明式', layout: 'joined' }))
  assert.match(html, /mptk-content-popup__panel/)
  assert.match(html, /mptk-content-popup__actions--joined/)
  assert.match(html, /声明式/)
  assert.doesNotMatch(html, /mptk-fb-dialog__panel|mptk-fb-dialog__action--confirm/, '旧自绘面板还在')
})

test('Taro 保留上一页页面树时，弹窗只由发起页的宿主认领', async () => {
  resetKitForTests()
  // 两个宿主分别挂在上一页与当前页，与 KitPage 传各自 pageKey 的真实调用一致。
  markHostMounted('dialog', 'key-stale')
  markHostMounted('dialog', 'key-current')
  setPageKeyProvider(() => 'key-current')
  const pending = confirm('归属于当前页')
  const renderHost = (key) => render(h(PageKeyContext.Provider, { value: key }, h(DialogHost)))
  assert.doesNotMatch(renderHost('key-stale'), /mptk-dialog__description/, '上一页宿主抢到了弹窗')
  assert.doesNotMatch(renderHost(null), /mptk-dialog__description/, '拿不到页面身份的宿主不该认领')
  assert.match(renderHost('key-current'), /mptk-dialog__description/, '当前页宿主没拿到弹窗')
  resetKitForTests()
  await Promise.allSettled([pending])

  // 手动挂载的全局宿主（context 未给值）只认领没有发起页身份的载荷。
  markHostMounted('dialog')
  setPageKeyProvider(() => '')
  const manual = alert('全局弹窗')
  assert.match(render(h(DialogHost)), /mptk-dialog__description/, '手动宿主没认领无页面身份的弹窗')
  resetKitForTests()
  await Promise.allSettled([manual])
  setPageKeyProvider(() => '')
})

test('全局主题更新后命令仍归属栈顶页，宿主不会串页', async () => {
  resetKitForTests()
  setThemeMode('dark')
  setPageKeyProvider(() => 'key-b')
  markHostMounted('dialog', 'key-a')
  markHostMounted('dialog', 'key-b')
  const pending = confirm('主题后确认')
  const renderHost = (key) => render(h(PageKeyContext.Provider, { value: key }, h(DialogHost)))
  assert.doesNotMatch(renderHost('key-a'), /mptk-dialog__description/, '旧页宿主抢到了主题后弹窗')
  assert.match(renderHost('key-b'), /mptk-dialog__description/, '栈顶页宿主没拿到弹窗')
  resetKitForTests()
  await Promise.allSettled([pending])
  setPageKeyProvider(() => '')
})

test('命令在发起时捕获页面身份，页面切换后不改写归属', async () => {
  resetKitForTests()
  let current = 'key-a'
  setPageKeyProvider(() => current)
  markHostMounted('dialog', 'key-a')
  markHostMounted('dialog', 'key-b')
  const first = confirm('A 页发起')
  current = 'key-b'
  const second = confirm('B 页发起')
  const renderHost = (key) => render(h(PageKeyContext.Provider, { value: key }, h(DialogHost)))
  assert.match(renderHost('key-a'), /A 页发起/, 'A 页弹窗没留在 A 页')
  assert.doesNotMatch(renderHost('key-a'), /B 页发起/, '页面切换改写了 A 页弹窗归属')
  assert.match(renderHost('key-b'), /B 页发起/, 'B 页弹窗没落在 B 页')
  resetKitForTests()
  await Promise.allSettled([first, second])
  setPageKeyProvider(() => '')
})

test('命令式图片弹窗由 ImagePopupHost 按页认领：单图 / 多图 / 两类按钮落到真实节点', async () => {
  resetKitForTests()
  setPageKeyProvider(() => 'key-current')
  markHostMounted('image-popup', 'key-current')
  const pending = [
    showImagePopup({
      slides: [{ src: 'single.png', width: 320, actions: [
        { text: '查看详情', type: 'primary' },
        { src: 'btn.png', height: 36 },
      ] }],
      closePosition: 'below-center',
    }),
    showImagePopup({ slides: [{ src: 'a.png' }, { src: 'b.png' }], showIndicators: true }),
  ]
  const renderHost = (key) => render(h(PageKeyContext.Provider, { value: key }, h(ImagePopupHost)))
  const stale = renderHost('key-stale')
  const html = renderHost('key-current')
  assert.doesNotMatch(stale, /mptk-image-popup__panel/, '上一页宿主不该认领图片弹窗')
  assert.equal(countClass(html, 'mptk-image-popup__single'), 1, '单图命令走单图档')
  assert.equal(countClass(html, 'mptk-image-popup__slider'), 1, '多图命令走 Swiper 档')
  assert.match(html, /查看详情/, '文字按钮落到节点')
  assert.match(html, /mptk-image-popup__action-image/, '图片按钮落到节点')
  assert.match(html, /indicator-dots/, '多图红点落到节点')
  assert.match(html, /mptk-popup__close/, '命令入口保留关闭叉')
  resetKitForTests()
  await Promise.allSettled(pending)
  setPageKeyProvider(() => '')
})

test('库不再提供 Loading 界面：状态层仍按页记句柄，渲染交给消费端', () => {
  assert.equal(existsSync(join(root, 'src/loading/LoadingHost.tsx')), false, 'LoadingHost 应已删除')
  resetKitForTests()
  const slot = sharedLoadingSlot()
  slot.show('page-a')
  assert.equal(slot.getScopeSnapshot('page-a').active, true, '状态层仍然按页记句柄')
  assert.equal(slot.getScopeSnapshot('page-b').active, false, '没发起的页不该被点亮')
  slot.clear()
  resetKitForTests()
})

test('useLoadingState 按所在页读 loading：子树内不传参只看本页，显式 null 回退全局', () => {
  resetKitForTests()
  const slot = sharedLoadingSlot()
  const Probe = (props) => {
    const { active, count } = useLoadingState(props.pageKey)
    return h('span', null, `${active ? 'on' : 'off'}:${count}`)
  }
  const bare = (pageKey) => render(h(Probe, { pageKey }))
  const inside = (key, pageKey) => render(h(PageKeyContext.Provider, { value: key }, h(Probe, { pageKey })))

  const onB = slot.show('page-b')
  // KitPage 子树外拿不到页身份：退回全局快照，B 页的等待也算作「有等待」。
  assert.match(bare(undefined), /<span>on:1<\/span>/, '无上下文应退回全局快照')
  assert.match(bare(null), /<span>on:1<\/span>/, '显式 null 应退回全局快照')
  // A 页的消费端不该看见 B 页发起的等待，这是本次隔离的核心。
  assert.match(inside('page-a', undefined), /<span>off:0<\/span>/, 'A 页不该被 B 页的等待点亮')
  assert.match(inside('page-a', 'page-b'), /<span>on:1<\/span>/, '显式 pageKey 应只读那一页')

  const onA = slot.show('page-a', 'submit')
  assert.match(inside('page-a', undefined), /<span>on:1<\/span>/, '本页只算本页那一份句柄')
  assert.match(bare(undefined), /<span>on:2<\/span>/, '全局快照仍汇总所有页')

  // 同页同 key 幂等：连点不叠计数，句柄也不是新的。
  assert.equal(slot.show('page-a', 'submit'), onA, '同页同 key 应返回同一个句柄')
  assert.match(inside('page-a', undefined), /<span>on:1<\/span>/, '幂等句柄不该把计数叠高')

  slot.hide(onA)
  slot.hide(onB)
  assert.match(bare(undefined), /<span>off:0<\/span>/, '句柄全部关闭后回到空闲')
  resetKitForTests()
})

test('KitPage 子节点拿到本页身份：组件内 useShare 按组件登记，useLoadingState 只看本页', () => {
  resetKitForTests()
  const Probe = () => h('span', null, String(usePageKey() ?? 'none'))
  const html = render(h(KitPage, null, h(Probe)))
  assert.match(html, /<span>mptk-page-\d+<\/span>/, 'KitPage 子树应位于 PageKeyContext.Provider 内')
  resetKitForTests()
})

test('宿主页面身份口径统一：null 不登记，undefined 兜底，string 分页', () => {
  assert.equal(hostMountScope(null), null, '拿不到页面身份时不能冒充兜底宿主')
  assert.equal(hostMountScope(undefined), '', '手动挂载的宿主登记空 scope')
  assert.equal(hostMountScope('page-a'), 'page-a')
  for (const file of ['toast/ToastHost.tsx', 'dialog/DialogHost.tsx', 'image-popup/ImagePopupHost.tsx']) {
    const source = readFileSync(join(root, 'src', file), 'utf8')
    assert.match(source, /hostMountScope\(pageKey\)/, `${file} 没走统一的页面身份口径`)
  }
})

test('闸门 Context 跨副本共享：主包 Popup 与分包控件读同一份 Context', () => {
  const marker = Symbol('marker')
  assert.equal(
    createSingleton('popup-lock-context', () => marker),
    LayerLockContext,
    'Context 没登记到跨副本单例：分包控件会读到未锁默认值，忙碌期锁不住',
  )
})

test('ToastHost 拿不到页面身份时不认领兜底 toast，只有无 Provider 的宿主认领', () => {
  resetKitForTests()
  const now = Date.now()
  toastState().lifecycle.open({
    description: '只属于兜底域',
    tone: 'info',
    closeButton: false,
    actionSize: 'xs',
    position: 'bottom',
    enableStacking: false,
    visibleToasts: 3,
    duration: 4000,
    createdAt: now,
    expiresAt: now + 4000,
  }, '')
  const asNull = render(h(PageKeyContext.Provider, { value: null }, h(ToastHost)))
  const asOther = render(h(PageKeyContext.Provider, { value: 'page-b' }, h(ToastHost)))
  const asLoose = render(h(ToastHost))
  assert.doesNotMatch(asNull, /只属于兜底域/, '拿不到身份的宿主不该认领兜底 toast')
  assert.doesNotMatch(asOther, /只属于兜底域/, '分页宿主不该认领兜底 toast')
  assert.match(asLoose, /只属于兜底域/, '无 Provider 的宿主才认领兜底 toast')
  resetKitForTests()
})

test('Toast visibleToasts 是每摞上限：三摞各 3 条、平铺不限', () => {
  resetKitForTests()
  setToastConfig({ enableStacking: true, visibleToasts: 3 })
  const now = Date.now()
  for (const position of ['top', 'center', 'bottom']) {
    for (let index = 0; index < 4; index += 1) {
      toastState().lifecycle.open({
        description: `${position}-${index}`,
        tone: 'info',
        closeButton: false,
        actionSize: 'xs',
        position,
        enableStacking: true,
        visibleToasts: 3,
        duration: 4000,
        createdAt: now + index,
        expiresAt: now + 4000 + index,
      }, '')
    }
  }
  const stacked = render(h(ToastHost))
  for (const position of ['top', 'center', 'bottom']) {
    const layer = stacked.split(`mptk-toast-layer mptk-toast-layer--${position}`)[1]?.split('mptk-toast-layer')[0] ?? ''
    const count = (layer.match(/class="mptk-toast mptk-toast--/g) ?? []).length
    assert.equal(count, 3, `${position} 摞应只显示 3 条，实际 ${count}`)
  }
  assert.equal((stacked.match(/class="mptk-toast mptk-toast--/g) ?? []).length, 9, '每摞 3 条时同屏最多 9 条')

  setToastConfig({ enableStacking: false, visibleToasts: 3 })
  const flat = render(h(ToastHost))
  assert.equal((flat.match(/class="mptk-toast mptk-toast--/g) ?? []).length, 12, '平铺态不受 visibleToasts 裁剪')
  resetKitForTests()
})

/** 取某位置 Toast 层开标签上的 style 原文（SSR 把 inline style 序列化进 style="..."）。 */
function layerStyle(html, position) {
  const marker = `mptk-toast-layer mptk-toast-layer--${position}`
  const start = html.indexOf(marker)
  assert.notEqual(start, -1, `缺少 ${position} 层`)
  const tagEnd = html.indexOf('>', start)
  const tag = html.slice(start, tagEnd)
  const matched = /style="([^"]*)"/.exec(tag)
  return matched ? matched[1] : ''
}

/** 直接往 toast 状态仓开一条指定位置的兜底 toast，绕过定时器与命令门面。 */
function openPositionToast(position, now = Date.now()) {
  toastState().lifecycle.open({
    description: `offset-${position}`,
    tone: 'info',
    closeButton: false,
    actionSize: 'xs',
    position,
    enableStacking: false,
    visibleToasts: 3,
    duration: 4000,
    createdAt: now,
    expiresAt: now + 4000,
  }, '')
}

test('Toast 底部偏移：全局 runtime.toast.bottomOffset 只抬 bottom 层，与 safe.bottom 取 max 不重复叠加', () => {
  resetKitForTests()
  safeAreaState().configure({ bottomInset: 34 })
  setKitConfig({ runtime: { toast: { bottomOffset: 160 } } })
  const now = Date.now()
  for (const position of ['top', 'center', 'bottom']) openPositionToast(position, now)
  const html = render(h(ToastHost))
  const windowWidth = 375
  const expectedBottom = Math.max(34, (160 * windowWidth) / 750) + 16
  assert.equal(layerStyle(html, 'bottom'), `padding-bottom:${String(expectedBottom)}px`)
  const topStyle = layerStyle(html, 'top')
  assert.match(topStyle, new RegExp(`padding-top:\\s*${String(safeAreaState().getSnapshot().top + 16)}px`))
  assert.doesNotMatch(topStyle, /calc|rpx/, '顶部层不能吃底部偏移')
  assert.equal(layerStyle(html, 'center'), '', 'center 层不写内联 padding')
  resetKitForTests()
})

test('Toast 底部偏移：页面 context 覆盖全局，显式 0 与非法值收口，零偏移保持旧 padding 原文', () => {
  resetKitForTests()
  setKitConfig({ runtime: { toast: { bottomOffset: 120 } } })
  openPositionToast('bottom')
  const windowWidth = 375
  const withContext = (value) => render(
    h(ToastBottomOffsetContext.Provider, { value }, h(ToastHost)),
  )
  const expected200 = Math.max(safeAreaState().getSnapshot().bottom, (200 * windowWidth) / 750) + 16
  assert.equal(layerStyle(withContext(200), 'bottom'), `padding-bottom:${String(expected200)}px`, '页面值必须覆盖全局 120')

  const defaultInset = safeAreaState().getSnapshot().bottom + 16
  assert.equal(layerStyle(withContext(0), 'bottom'), `padding-bottom:${String(defaultInset)}px`, '显式 0 压过全局')

  for (const invalid of [-40, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(layerStyle(withContext(invalid), 'bottom'), `padding-bottom:${String(defaultInset)}px`, `${String(invalid)} 必须按 0 收口`)
  }

  const expected120 = Math.max(safeAreaState().getSnapshot().bottom, (120 * windowWidth) / 750) + 16
  assert.equal(layerStyle(render(h(ToastHost)), 'bottom'), `padding-bottom:${String(expected120)}px`, '无 Provider（手动挂载）回落全局')
  resetKitForTests()

  // 复位后配置槽重建为默认表（bottomOffset = 0）：输出必须与旧版逐字一致，不能有无谓 calc。
  openPositionToast('bottom')
  assert.equal(layerStyle(render(h(ToastHost)), 'bottom'), `padding-bottom:${String(safeAreaState().getSnapshot().bottom + 16)}px`)
  resetKitForTests()
})

test('Toast 底部偏移：同屏两棵 Provider 子树各取各的偏移，互不串值', () => {
  resetKitForTests()
  openPositionToast('bottom')
  const windowWidth = 375
  const html = render(h(
    React.Fragment,
    null,
    h(ToastBottomOffsetContext.Provider, { value: 100 }, h(ToastHost)),
    h(ToastBottomOffsetContext.Provider, { value: 200 }, h(ToastHost)),
  ))
  const values = [...html.matchAll(/mptk-toast-layer--bottom"[^>]*?style="([^"]*)"/g)].map((match) => match[1])
  assert.equal(values.length, 2, '两棵 ToastHost 各画一个 bottom 层')
  const expected100 = Math.max(safeAreaState().getSnapshot().bottom, (100 * windowWidth) / 750) + 16
  const expected200 = Math.max(safeAreaState().getSnapshot().bottom, (200 * windowWidth) / 750) + 16
  assert.equal(values[0], `padding-bottom:${String(expected100)}px`)
  assert.equal(values[1], `padding-bottom:${String(expected200)}px`)
  resetKitForTests()
})

test('命令宿主都按页面身份登记挂载，命令侧才不会降级到空 scope', () => {
  assert.match(
    readFileSync(join(root, 'src/toast/ToastHost.tsx'), 'utf8'),
    /markHostMounted\('toast',\s*(pageKey|scope)/,
    'toast/ToastHost.tsx 的挂载登记没带页面身份：命令侧会误判本页没有宿主',
  )
  assert.match(
    readFileSync(join(root, 'src/overlay/use-overlay-lifecycle.ts'), 'utf8'),
    /markHostMounted\(kind,\s*scope/,
    'useScopedHostMount 的挂载登记没带页面身份',
  )
  for (const [file, kind] of [
    ['dialog/DialogHost.tsx', 'dialog'],
    ['image-popup/ImagePopupHost.tsx', 'image-popup'],
  ]) {
    const source = readFileSync(join(root, 'src', file), 'utf8')
    assert.match(
      source,
      new RegExp(`useScopedHostMount\\(\\{\\s*kind:\\s*'${kind}',\\s*scope`),
      `${file} 没通过 useScopedHostMount 按页面身份登记挂载`,
    )
  }
})

test('Badge 角标：封顶、红点优先、换色与无 children 独立展示都落到真实节点', () => {
  const child = h('span', null, '消息')
  const capped = render(h(Badge, { count: 120, max: 99 }, child))
  assert.match(capped, /class="mptk-badge"/)
  assert.match(capped, /class="mptk-badge__count"/)
  assert.match(capped, /99\+/, '超出 max 应显示封顶文案')
  assert.doesNotMatch(capped, />120</, '封顶后不应再渲染原数字')

  const plain = render(h(Badge, { count: 120 }, child))
  assert.match(plain, />120</, '不给 max 时原样显示')

  const dotted = render(h(Badge, { count: 5, dot: true, color: 'var(--mptk-business)' }, child))
  assert.match(dotted, /class="mptk-badge__dot"/, 'dot 优先于 count')
  assert.match(dotted, /background-color:var\(--mptk-business\)/, 'color 必须落到角标节点')
  assert.doesNotMatch(dotted, /mptk-badge__count/, '红点形态不该同时出数字胶囊')

  const standalone = render(h(Badge, { count: '99+' }))
  assert.match(standalone, /class="mptk-badge mptk-badge--standalone mptk-badge__count"/)
  assert.doesNotMatch(standalone, /<span>/, '独立展示不该留空壳结构')
  const standaloneDot = render(h(Badge, { dot: true }))
  assert.match(standaloneDot, /mptk-badge--standalone mptk-badge__dot/)
  assert.equal(render(h(Badge)), '', '没有任何可显示角标时不渲染节点')
})

test('Badge 红点尺寸：四档与 750 稿数字对压角和独立展示都生效，不传仍走默认 16px', () => {
  const child = h('span', null, '消息')
  const defaultDot = render(h(Badge, { dot: true }, child))
  assert.match(defaultDot, /class="mptk-badge__dot"/)
  assert.doesNotMatch(defaultDot, /style="[^"]*width:/, '不传 dotSize 时不写内联尺寸，继续吃 md 档默认 16px')

  for (const size of ['xs', 'sm', 'md', 'lg']) {
    const token = `width:var(--mptk-c-badge-dot-${size});height:var(--mptk-c-badge-dot-${size})`
    assert.ok(render(h(Badge, { dot: true, dotSize: size }, child)).includes(token), `压角红点 ${size} 档未落到节点`)
    assert.ok(render(h(Badge, { dot: true, dotSize: size })).includes(token), `独立红点 ${size} 档未落到节点`)
  }

  const numeric = render(h(Badge, { dot: true, dotSize: 14, color: 'var(--mptk-business)' }, child))
  assert.match(numeric, /width:14rpx;height:14rpx/, '750 稿数字经 cssLength 输出 rpx')
  assert.match(numeric, /background-color:var\(--mptk-business\)/, '尺寸与换色合并到同一 style')
  assert.match(render(h(Badge, { dot: true, dotSize: 14 })), /width:14rpx;height:14rpx/, '独立红点数字尺寸同样生效')

  const capsule = render(h(Badge, { count: 5, dotSize: 14 }, child))
  assert.doesNotMatch(capsule, /width:14rpx/, 'dotSize 只对红点生效，不污染数字胶囊')
})

test('KitPage 按整体装配 NavBar：默认关闭，开启后按注入真值排版且独立出口仍可用', () => {
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32 } })
  const body = () => h('view', { className: 'body-check' })

  const plain = render(h(KitPage, null, body()))
  assert.doesNotMatch(plain, /mptk-navbar/, '默认关闭时不该出现导航栏')
  const disabled = render(h(KitPage, { navBar: false }, body()))
  assert.doesNotMatch(disabled, /mptk-navbar/, '显式 false 不该出现导航栏')

  const withNav = render(h(KitPage, { navBar: { title: '页面标题', showBack: true } }, body()))
  assert.match(withNav, /mptk-navbar__title/, '配置后应渲染导航栏')
  assert.match(withNav, />页面标题</, '标题来自 navBar 配置')
  assert.match(withNav, /padding-top:20px/, '状态栏高度取自注入真值')
  assert.match(withNav, /height:52px/, '内容高 = 胶囊高 32 + 上下留白各 10')
  assert.ok(withNav.indexOf('mptk-navbar') < withNav.indexOf('body-check'), '导航栏排在滚动内容之前')

  const standalone = render(h(NavBar, {
    title: '独立标题', statusBarHeight: 8, menuButton: { top: 18, height: 36 },
  }))
  assert.match(standalone, />独立标题</, 'nav-bar 独立出口不受页面壳装配影响')
})

test('NavBar 自动左键：按栈深与两级首页策略决定返回 / 回首页 / 不渲染', (t) => {
  resetKitForTests()
  t.after(resetKitForTests)
  const pages = [{ route: 'pages/game/detail/index' }]
  let stackReads = 0
  configure({
    request: async () => ({ statusCode: 200, data: {} }),
    navigateTo: async () => {},
    redirectTo: async () => {},
    switchTab: async () => {},
    reLaunch: async () => {},
    navigateBack: async () => {},
    getPageStack: () => { stackReads += 1; return pages },
  })

  const props = { statusBarHeight: 20, menuButton: { top: 30, height: 32 } }
  const backGlyph = /koc-i-common-base-move-left/
  const leftSlot = /class="mptk-navbar__back"/

  setNavBarHomePolicy({ home: '/pages/index/index' })
  const home = render(h(NavBar, props))
  assert.match(home, /koc-i-common-base-home/, '栈深 1 且配了全局首页：出首页键')
  assert.doesNotMatch(home, backGlyph, '没有上一页时不该出返回箭头')

  pages.push({ route: 'pages/game/rank/index' })
  const back = render(h(NavBar, props))
  assert.match(back, backGlyph, '栈深 > 1 一律返回，不看首页策略')
  assert.doesNotMatch(back, /‹/, '默认返回图标不该再用文字字符')
  assert.doesNotMatch(back, /koc-i-common-base-home/, '有上一页时不该出首页键')

  pages.length = 1
  pages[0] = { route: 'pages/index/index' }
  assert.doesNotMatch(render(h(NavBar, props)), leftSlot, '本页就是解析出的首页：不渲染左键')

  pages[0] = { route: 'pages/game/detail/index' }
  assert.doesNotMatch(render(h(NavBar, { ...props, isRoot: () => true })), leftSlot, 'isRoot 返回 true：不渲染左键')
  let autoCalls = 0
  const pageProbe = {
    isRoot: () => { autoCalls += 1; return false },
    resolveHome: () => { autoCalls += 1; return '/pages/index/index' },
  }
  stackReads = 0
  assert.doesNotMatch(render(h(NavBar, { ...props, ...pageProbe, showBack: false })), leftSlot, 'showBack=false 压掉自动判断')
  assert.match(render(h(NavBar, { ...props, ...pageProbe, showBack: true })), backGlyph, 'showBack=true 强制返回')
  assert.equal(autoCalls, 0, '显式 showBack 不跑 isRoot / resolveHome')
  assert.equal(stackReads, 0, '显式 showBack 不读页面栈')

  const custom = render(h(NavBar, { ...props, showBack: true, backIcon: h('text', { className: 'custom-back' }, '返回') }))
  assert.match(custom, /class="custom-back"/, 'backIcon 覆盖默认图标')
  assert.doesNotMatch(custom, backGlyph, 'backIcon 覆盖后不再渲染默认图标')

  setNavBarHomePolicy({ home: '/pages/index/index', tabPages: ['pages/mine/index'] })
  pages[0] = { route: 'pages/mine/index' }
  assert.doesNotMatch(render(h(NavBar, props)), leftSlot, 'tabBar 页默认不出首页键')
  assert.match(
    render(h(NavBar, { ...props, isRoot: () => false })),
    /koc-i-common-base-home/,
    'isRoot 返回 false 压过 tabBar 默认',
  )

  assert.equal(
    resolveNavBarLeft({
      route: 'pages/a/index',
      stack: ['pages/a/index'],
      page: { isRoot: () => undefined },
      policy: { home: '/pages/index/index', isRoot: () => true },
    }).action,
    'none',
    '本页 isRoot 返回 undefined 时落到全局 isRoot',
  )

  let resolvedCalls = 0
  assert.equal(
    resolveNavBarLeft({
      route: 'pages/mine/index',
      stack: ['pages/mine/index'],
      page: { resolveHome: () => { resolvedCalls += 1; return '/pages/index/index' } },
      policy: { home: '/pages/index/index', tabPages: ['pages/mine/index'] },
    }).action,
    'none',
    'tabBar 页不渲染左键',
  )
  assert.equal(resolvedCalls, 0, 'tabBar 页不跑 resolveHome 回调')

  assert.equal(resolveNavBarLeft({ route: 'pages/a/index', stack: [], policy: { home: '/pages/index/index' } }).action, 'none', '栈读不到时不猜')
})

test('回首页目标解析：本页 → 全局 → 注册首页，目标等于自身就降级', () => {
  assert.equal(
    resolveHomeTarget('pages/game/detail/index', { home: '/pages/game/index' }, { home: '/pages/index/index' })?.path,
    'pages/game/index',
    '本页配置优先于全局',
  )
  assert.equal(
    resolveHomeTarget('pages/game/detail/index', { home: 'pages/game/detail/index' }, { home: '/pages/index/index' })?.path,
    'pages/index/index',
    '本页目标等于自身时降级到全局',
  )
  assert.equal(
    resolveHomeTarget('pages/other/index', undefined, { entryPage: '/pages/entry/index' })?.path,
    'pages/entry/index',
    '没有配置时回退注册首页',
  )
  assert.equal(
    resolveHomeTarget('pages/other/index', undefined, { home: 'pages/other/index', entryPage: 'pages/other/index' }),
    null,
    '整条链都指向自身时解析为空',
  )
  assert.deepEqual(
    resolveHomeTarget('pages/a/index', undefined, { home: { path: '/pages/home/index', params: { from: 'x' } } }),
    { path: 'pages/home/index', params: { from: 'x' } },
    '带参数的目标原样保留，库不解析',
  )
  assert.equal(
    resolveHomeTarget('/pages/a/index?x=1', undefined, { home: 'pages/a/index' }),
    null,
    '入参带斜杠与查询串也按同一路径比较，不会把自身当目标',
  )
  assert.equal(
    resolveHomeTarget('pages/game/detail/index', { resolveHome: () => '/pages/page/index' }, { home: '/pages/index/index' })?.path,
    'pages/page/index',
    '本页 resolveHome 优先于本页 home',
  )
  assert.equal(
    resolveHomeTarget('pages/game/detail/index', undefined, {
      resolveHome: (route) => (route === 'pages/game/detail/index' ? '/pages/game/index' : null),
    })?.path,
    'pages/game/index',
    '全局 resolveHome 按路由解析',
  )
  const originalWarn = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    assert.equal(
      resolveHomeTarget('pages/a/index', { resolveHome: () => { throw new Error('boom') } }, { home: '/pages/index/index' })?.path,
      'pages/index/index',
      'resolveHome 抛错只跳过这一级',
    )
    assert.equal(
      resolveHomeTarget('pages/a/index', undefined, { entryPage: () => { throw new Error('boom') } }),
      null,
      'entryPage 读不到时按无注册首页降级',
    )
  } finally {
    console.warn = originalWarn
  }
  assert.match(warnings.join('\n'), /首页解析回调抛错/, 'resolveHome 抛错有告警')
  assert.match(warnings.join('\n'), /entryPage 读取失败/, 'entryPage 抛错有告警')
  assert.equal(
    resolveNavBarLeft({
      route: '/pages/mine/index?x=1',
      stack: ['pages/mine/index'],
      policy: { home: '/pages/index/index', tabPages: ['/pages/mine/index'] },
    }).action,
    'none',
    'route 与 tabPages 都先归一化再比较',
  )
})

test('createKitApp 注入注册首页与 tabBar 清单：NavBar 不需要额外接线', () => {
  resetKitForTests()
  globalThis.__mptkTestApp = {
    config: {
      entryPagePath: 'pages/entry-path/index',
      pages: ['pages/entry/index'],
      tabBar: { list: [{ pagePath: 'pages/mine/index' }] },
    },
  }
  const pages = [{ route: 'pages/game/detail/index' }]
  configure({
    request: async () => ({ statusCode: 200, data: {} }),
    navigateTo: async () => {},
    redirectTo: async () => {},
    switchTab: async () => {},
    reLaunch: async () => {},
    navigateBack: async () => {},
    getPageStack: () => pages,
  })
  try {
    createKitApp(() => null, { navBar: withNavBar() })
    configure({ ...getFaces(), getPageStack: () => pages })
    const props = { statusBarHeight: 20, menuButton: { top: 30, height: 32 } }

    assert.equal(
      resolveNavBarLeft({ route: 'pages/game/detail/index', stack: ['pages/game/detail/index'] }).target?.path,
      'pages/entry-path/index',
      'entryPagePath 优先于 pages[0]',
    )
    delete globalThis.__mptkTestApp.config.entryPagePath
    globalThis.__mptkTestApp.config.pages[0] = 'pages/late/index'
    assert.equal(
      resolveNavBarLeft({ route: 'pages/game/detail/index', stack: ['pages/game/detail/index'] }).target?.path,
      'pages/late/index',
      'app 配置在调用时懒读，entryPagePath 缺失时回退 pages[0]',
    )
    assert.match(render(h(NavBar, props)), /koc-i-common-base-home/, '注册首页自动成为回首页目标')
    pages[0] = { route: 'pages/mine/index' }
    assert.doesNotMatch(render(h(NavBar, props)), /class="mptk-navbar__back"/, 'tabBar 清单自动生效')
  } finally {
    delete globalThis.__mptkTestApp
    resetKitForTests()
  }
})

/**
 * NavBar 带 hook（页面显示时重算左键），不能当纯函数直接调；
 * 借一次 SSR 渲染把返回的元素树捞出来，再手动触发 onClick。
 */
function navBarTree(props) {
  let tree = null
  function Probe() {
    tree = NavBar(props)
    return null
  }
  render(h(Probe))
  return tree
}

/** 从 NavBar 返回的元素树里找左侧按钮。 */
function findLeft(node) {
  if (node === null || typeof node !== 'object') return null
  if (node.props?.className === 'mptk-navbar__back') return node
  const children = node.props?.children
  for (const child of Array.isArray(children) ? children : [children]) {
    const hit = findLeft(child)
    if (hit !== null) return hit
  }
  return null
}

/** 按 className token 找元素树节点。 */
function findByToken(node, token) {
  if (node === null || typeof node !== 'object') return null
  const className = node.props?.className
  if (className !== undefined && String(className).split(/\s+/).includes(token)) return node
  const children = node.props?.children
  for (const child of Array.isArray(children) ? children : [children]) {
    const hit = findByToken(child, token)
    if (hit !== null) return hit
  }
  return null
}

/** router 的跳转是异步的且共用导航状态机：等一轮宏任务，避免下一次点击在 dispatching 阶段被丢弃。 */
function settleRoute() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

test('NavBar 默认动作：返回走 router.back，回首页走 router.reLaunch，onHome 收到载荷', async (t) => {
  resetKitForTests()
  t.after(resetKitForTests)
  const pages = [{ route: 'pages/index/index' }, { route: 'pages/game/detail/index' }]
  const calls = []
  configure({
    request: async () => ({ statusCode: 200, data: {} }),
    navigateTo: async () => {},
    redirectTo: async () => {},
    switchTab: async () => {},
    reLaunch: async (options) => { calls.push(['reLaunch', options.url]) },
    navigateBack: async (delta) => { calls.push(['back', delta]) },
    getPageStack: () => pages,
  })
  const props = { statusBarHeight: 20, menuButton: { top: 30, height: 32 } }
  globalThis.__mptkShowHooks = []
  t.after(() => { delete globalThis.__mptkShowHooks })
  navBarTree(props)
  assert.equal(globalThis.__mptkShowHooks.length, 1, 'NavBar 订阅页面显示，隐藏期间重渲染后回到本页会重算左键')
  // SSR 没有协调器，dispatch 是 no-op、观察不到重渲染；这里至少验证注册的回调能安全触发。
  assert.doesNotThrow(() => { globalThis.__mptkShowHooks[0]() }, '页面显示回调可安全触发')
  const warnings = []
  const originalWarn = console.warn
  t.after(() => { console.warn = originalWarn })
  console.warn = (...args) => warnings.push(args.join(' '))

  findLeft(navBarTree(props)).props.onClick()
  await settleRoute()
  assert.deepEqual(calls.pop(), ['back', 1], '栈深 > 1 且没给 onBack：默认走 router.back')

  findLeft(navBarTree({ ...props, onBack: () => { throw new Error('back-boom') } })).props.onClick()
  await settleRoute()
  assert.match(warnings.at(-1), /onBack 回调抛错/, 'onBack 同步抛错只告警')
  findLeft(navBarTree({ ...props, onBack: async () => { throw new Error('back-boom') } })).props.onClick()
  await settleRoute()
  assert.match(warnings.at(-1), /onBack 回调抛错/, 'onBack 异步 reject 只告警')

  pages.length = 1
  pages[0] = { route: 'pages/game/detail/index' }
  setNavBarHomePolicy({ home: '/pages/index/index' })

  findLeft(navBarTree(props)).props.onClick()
  await settleRoute()
  assert.deepEqual(calls.pop(), ['reLaunch', '/pages/index/index'], '没给 onHome：默认 reLaunch 到解析出的首页')

  findLeft(navBarTree({ ...props, onHome: (payload) => calls.push(['home', payload.target.path]) })).props.onClick()
  assert.deepEqual(calls.pop(), ['home', 'pages/index/index'], 'onHome 收到解析出的目标，库不再自己跳')

  findLeft(navBarTree({ ...props, onHome: () => { throw new Error('home-boom') } })).props.onClick()
  await settleRoute()
  assert.match(warnings.at(-1), /onHome 回调抛错/, 'onHome 同步抛错只告警')
  findLeft(navBarTree({ ...props, onHome: async () => { throw new Error('home-boom') } })).props.onClick()
  await settleRoute()
  assert.match(warnings.at(-1), /onHome 回调抛错/, 'onHome 异步 reject 只告警')
})

test('NavBar 双击回顶：双击触发 onBackToTop、按钮与自定义槽位不参与、可关闭、<300ms 与跨层共享计时', () => {
  resetKitForTests()
  configureSafeArea({ statusBarHeight: 20, menuButton: { top: 30, height: 32, left: 300, width: 87 } })
  const props = { statusBarHeight: 20, menuButton: { top: 30, height: 32, left: 300, width: 87 } }
  const realNow = Date.now
  let clock = 1000
  Date.now = () => clock
  try {
    const btt = []
    const tree = navBarTree({ ...props, title: 'T', onBackToTop: () => btt.push('tap') })
    const root = findByToken(tree, 'mptk-navbar')
    clock = 1000
    root.props.onClick()
    assert.equal(btt.length, 0, '单击不触发')
    clock = 1200
    root.props.onClick()
    assert.equal(btt.length, 1, '300ms 内双击触发回顶')
    clock = 1600
    root.props.onClick()
    clock = 1800
    root.props.onClick()
    assert.equal(btt.length, 2, '每次双击各触发一次')

    const off = findByToken(
      navBarTree({ ...props, title: 'T', enableBackToTop: false, onBackToTop: () => btt.push('off') }),
      'mptk-navbar',
    )
    clock = 3000
    off.props.onClick()
    clock = 3100
    off.props.onClick()
    assert.equal(btt.length, 2, 'enableBackToTop=false 关闭双击回顶')

    // 内置返回键：照常执行返回，并阻止冒泡 + 重置双击计时
    let backCalls = 0
    const backTree = navBarTree({
      ...props,
      showBack: true,
      onBack: () => { backCalls += 1 },
      onBackToTop: () => btt.push('back-root'),
    })
    const backRoot = findByToken(backTree, 'mptk-navbar')
    const backBtn = findLeft(backTree)
    clock = 4000
    backRoot.props.onClick()
    clock = 4050
    const backEvent = { stops: 0, stopPropagation() { this.stops += 1 } }
    backBtn.props.onClick(backEvent)
    assert.equal(backCalls, 1, '返回键照常执行 onBack')
    assert.equal(backEvent.stops, 1, '返回键点击阻止冒泡，不进入双击计时')
    clock = 4100
    backRoot.props.onClick()
    clock = 4200
    backRoot.props.onClick()
    assert.equal(btt.filter((item) => item === 'back-root').length, 1, '返回键点击重置计时，不拼成双击')

    // 自定义槽位：left / center / right 容器都不整块阻断，空白区域照常参与双击回顶
    const slotCalls = []
    const slotTree = navBarTree({
      ...props,
      title: 'T',
      left: h('div', { className: 'slot-left' }, 'L'),
      center: h('div', { className: 'slot-center' }, 'C'),
      right: h('div', { className: 'slot-right' }, 'R'),
      onBackToTop: () => slotCalls.push('slot-root'),
    })
    const slotRoot = findByToken(slotTree, 'mptk-navbar')
    const leftWrap = findByToken(slotTree, 'mptk-navbar__left')
    const centerWrap = findByToken(slotTree, 'mptk-navbar__center')
    const rightWrap = findByToken(slotTree, 'mptk-navbar__right')
    assert.equal(leftWrap.props.onClick, undefined, '自定义 left 槽位不整块阻断')
    assert.equal(centerWrap.props.onClick, undefined, '自定义 center 槽位不整块阻断')
    assert.equal(rightWrap.props.onClick, undefined, '自定义 right 槽位不整块阻断')
    clock = 5000
    slotRoot.props.onClick()
    clock = 5100
    slotRoot.props.onClick()
    assert.deepEqual(slotCalls, ['slot-root'], '槽位容器空白区双击可回顶')

    // center 槽（含 scrolledCenter）可双击回顶；槽内交互元素用 ctx.suppressBackToTopTap 排除
    let slotCtx = null
    const centerCalls = []
    const centerTree = navBarTree({
      ...props,
      title: 'T',
      variant: 'scrolled',
      scrolledCenter: (ctx) => {
        slotCtx = ctx
        return h('div', { className: 'slot-actions' }, 'A')
      },
      onBackToTop: () => centerCalls.push('center'),
    })
    const centerRoot = findByToken(centerTree, 'mptk-navbar')
    assert.equal(typeof slotCtx?.suppressBackToTopTap, 'function', '槽位上下文提供双击排除函数')
    assert.equal(findByToken(centerTree, 'mptk-navbar__center').props.onClick, undefined, 'scrolledCenter 不整块阻断')
    clock = 5220
    centerRoot.props.onClick()
    clock = 5230
    centerRoot.props.onClick()
    assert.deepEqual(centerCalls, ['center'], '自定义 center 槽双击可回顶')
    clock = 5300
    centerRoot.props.onClick()
    clock = 5350
    const ignoreEvent = { stops: 0, stopPropagation() { this.stops += 1 } }
    slotCtx.suppressBackToTopTap(ignoreEvent)
    assert.equal(ignoreEvent.stops, 1, '槽内交互元素可阻止冒泡')
    clock = 5400
    centerRoot.props.onClick()
    assert.deepEqual(centerCalls, ['center'], '排除函数清空计时后不拼成双击')
    clock = 5450
    centerRoot.props.onClick()
    assert.deepEqual(centerCalls, ['center', 'center'], '排除后重新双击仍可回顶')

    const defaultCenter = findByToken(navBarTree({ ...props, title: 'T', onBackToTop: () => {} }), 'mptk-navbar__center')
    assert.equal(defaultCenter.props.onClick, undefined, '默认标题区不吞双击')

    // 间隔恰为 300ms 不算双击（与 MotionPress / MotionScale 的 < 300 同口径）
    const boundaryCalls = []
    const boundaryRoot = findByToken(
      navBarTree({ ...props, title: 'T', onBackToTop: () => boundaryCalls.push('boundary') }),
      'mptk-navbar',
    )
    clock = 4500
    boundaryRoot.props.onClick()
    clock = 4800
    boundaryRoot.props.onClick()
    assert.equal(boundaryCalls.length, 0, '间隔恰 300ms 不算双击')

    // scrollFade 双层 NavBar 共用计时 ref：第一击落 base、第二击落 scrolled 也能识别双击
    const sharedCalls = []
    const sharedTapRef = { current: null }
    const baseTree = navBarTree({
      ...props,
      title: 'T',
      variant: 'base',
      backToTopTapRef: sharedTapRef,
      onBackToTop: () => sharedCalls.push('base'),
    })
    const scrolledTree = navBarTree({
      ...props,
      title: 'T',
      variant: 'scrolled',
      backToTopTapRef: sharedTapRef,
      onBackToTop: () => sharedCalls.push('scrolled'),
    })
    clock = 5500
    findByToken(baseTree, 'mptk-navbar').props.onClick()
    clock = 5600
    findByToken(scrolledTree, 'mptk-navbar').props.onClick()
    assert.deepEqual(sharedCalls, ['scrolled'], '共享计时 ref 跨 base / scrolled 两层识别双击')

    const warnings = []
    const originalWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      const boomRoot = findByToken(
        navBarTree({ ...props, title: 'T', onBackToTop: () => { throw new Error('boom') } }),
        'mptk-navbar',
      )
      clock = 6000
      boomRoot.props.onClick()
      clock = 6100
      boomRoot.props.onClick()
      assert.match(warnings.join('\n'), /onBackToTop 回调抛错/)
    } finally {
      console.warn = originalWarn
    }
  } finally {
    Date.now = realNow
  }
})

test('usePageShare：不包 KitPage 壳的函数页也能把本页分享登记接到平台回调', () => {
  resetKitForTests()
  setPageKeyProvider(() => 'pages/plain/index')
  globalThis.__mptkShareHooks = []
  function Plain() {
    usePageShare()
    return null
  }
  render(h(Plain))
  const callback = globalThis.__mptkShareHooks.at(-1)
  assert.equal(typeof callback, 'function', 'usePageShare 要注册平台分享回调')
  assert.equal(callback({ from: 'menu' }), undefined, '本页没登记分享时不产出内容')

  const registration = registerPageShare('pages/plain/index', () => ({ title: '独立页' }))
  assert.equal(callback({ from: 'menu' }).title, '独立页')

  const core = createPageLifecycle({})
  core.publish()
  assert.equal(callback({ from: 'menu' }).title, '独立页', '未停止时照常产出')
  core.stop()
  assert.equal(callback({ from: 'menu' }), undefined, '停止后不再产出分享内容')
  core.dispose()

  releaseShare(registration)
  assert.equal(callback({ from: 'menu' }), undefined)
})

test('usePageLifecycle：页面 hooks 接到三相位，卸载时撤销页面作用域', async () => {
  resetKitForTests()
  setPageKeyProvider(() => 'pages/live/index')
  setPageRouteProvider(() => 'pages/live/index')
  globalThis.__mptkLoadHooks = []
  globalThis.__mptkReadyHooks = []
  globalThis.__mptkShowHooks = []
  globalThis.__mptkUnloadHooks = []
  const order = []
  const routes = []
  let handle
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

  function Page() {
    handle = usePageLifecycle({
      onLoad: (ctx) => order.push(['load', ctx.route, ctx.params]),
      onReady: () => order.push('ready'),
      onShow: () => order.push('show'),
    })
    routes.push(handle.route)
    return null
  }

  render(h(Page))
  assert.notEqual(getPageScope(), OPEN_PAGE_SCOPE, '渲染后页面作用域已登记')
  assert.equal(routes.at(-1), '', 'onLoad 前不采信路由（首帧栈顶可能是上一页）')
  assert.equal(typeof globalThis.__mptkLoadHooks.at(-1), 'function', 'load 相位要接到 Taro 页面钩子')
  assert.equal(typeof globalThis.__mptkReadyHooks.at(-1), 'function', 'ready 相位要接到 Taro 页面钩子')

  globalThis.__mptkLoadHooks.at(-1)({ id: 7 })
  globalThis.__mptkReadyHooks.at(-1)()
  globalThis.__mptkShowHooks.at(-1)()
  await tick()
  await tick()
  assert.deepEqual(order, [['load', 'pages/live/index', { id: 7 }], 'ready', 'show'])
  assert.equal(handle.route, 'pages/live/index', 'onLoad 后返回的 route 是本页路由')

  globalThis.__mptkUnloadHooks.at(-1)()
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '卸载后撤销页面作用域')
  resetKitForTests()
})

test('Segmented：对象形态 indicator、fontSize、itemPadding/MinWidth、scroll+align 与 style 合并均落到真实节点', () => {
  const items = [
    { value: 'a', label: '推荐' },
    { value: 'b', label: '关注' },
  ]
  const plain = render(h(Segmented, { items, value: 'a', indicator: 'line' }))
  assert.ok(plain.includes('mptk-seg--line'), '简写 indicator="line" 保持兼容')
  assert.ok(plain.includes('mptk-seg--fit'), '默认 width 为 fit')
  assert.ok(plain.includes('mptk-seg__item--first'), '首段标记 --first')
  assert.ok(plain.includes('mptk-seg__item--last'), '尾段标记 --last')

  const customLine = render(
    h(Segmented, {
      items,
      value: 'a',
      size: 'xs',
      fontSize: '3xs',
      width: 'scroll',
      align: 'end',
      itemPadding: 12,
      itemMinWidth: 0,
      indicator: {
        type: 'line',
        width: 'text',
        height: 6,
        anchor: 'text',
        gap: 6,
        radius: 'pill',
      },
      style: { marginTop: '8rpx', '--mptk-control-on-light': '#000' },
    }),
  )
  assert.ok(customLine.includes('mptk-seg--scroll'), 'width="scroll" 落到类名')
  assert.ok(customLine.includes('mptk-seg--align-end'), 'align="end" 落到类名')
  assert.ok(customLine.includes('mptk-seg--line-text'), 'line.width="text" 落到类名')
  assert.ok(customLine.includes('mptk-seg--line-anchor-text'), 'line.anchor="text" 落到类名')
  assert.ok(customLine.includes('--mptk-seg-font-size:var(--mptk-font-3xs)'), 'fontSize 档位映射字号变量')
  assert.ok(customLine.includes('--mptk-seg-line-height:var(--mptk-line-3xs)'), 'fontSize 档位成对映射行高变量')
  assert.ok(customLine.includes('--mptk-seg-item-pad:12rpx'), 'itemPadding 转 rpx')
  assert.ok(customLine.includes('--mptk-seg-item-min:0px'), 'itemMinWidth=0 转 0px（Skyline 安全）')
  assert.ok(customLine.includes('--mptk-seg-line-h:6rpx'), 'line.height 转 rpx')
  assert.ok(customLine.includes('--mptk-seg-line-gap:6rpx'), 'line.gap 转 rpx')
  assert.ok(customLine.includes('--mptk-seg-line-radius:var(--mptk-radius-pill)'), 'line.radius="pill" 映射变量')
  assert.ok(customLine.includes('margin-top:8rpx'), 'style 常规布局属性保留')
  assert.ok(!customLine.includes('--mptk-control-on-light:#000'), 'style 不得覆写内部明暗配色变量')

  const fixedWidthLine = render(
    h(Segmented, {
      items,
      value: 'b',
      width: 'equal',
      indicator: { type: 'line', width: 32, inset: 8, anchor: 'track' },
    }),
  )
  assert.ok(fixedWidthLine.includes('mptk-seg--line-fixed'), '固定线宽落到类名')
  assert.ok(fixedWidthLine.includes('--mptk-seg-line-inset:8rpx'), 'line.inset 转 rpx')
  assert.ok(fixedWidthLine.includes('width:32rpx'), 'equal + 固定线宽首帧即走 sliding 并输出定宽')
  assert.ok(fixedWidthLine.includes('calc(75% - 16rpx)'), 'equal + 固定线宽首帧按段中心居中')

  const numericFont = render(
    h(Segmented, { items, value: 'a', fontSize: 20, indicator: { type: 'line', radius: 4 } }),
  )
  assert.ok(numericFont.includes('--mptk-seg-font-size:20rpx'), '数字 fontSize 转 rpx')
  assert.ok(numericFont.includes('--mptk-seg-line-height:28rpx'), '数字 fontSize 自动按 1.4 配套行高')
  assert.ok(numericFont.includes('--mptk-seg-line-radius:4rpx'), '数字 line.radius 转 rpx')

  const itemWidthLine = render(
    h(Segmented, { items, value: 'a', width: 'equal', indicator: { type: 'line', width: 'item' } }),
  )
  assert.ok(itemWidthLine.includes('mptk-seg--line-item'), 'line.width="item" 落到类名')
  assert.ok(itemWidthLine.includes('width:50%'), 'equal + item 线宽等于整段宽')

  const staticTextLine = render(
    h(Segmented, {
      items,
      value: 'a',
      width: 'scroll',
      indicator: { type: 'line', width: 'text', anchor: 'text' },
    }),
  )
  assert.match(
    staticTextLine,
    /mptk-seg__text[^>]*><view class="mptk-seg__self mptk-seg__self-line"/,
    'static 轨下 text 线应挂进 .mptk-seg__text 内',
  )
})
