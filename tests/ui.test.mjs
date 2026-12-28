import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from '@typescript/typescript6'
import { SOURCES } from '../scripts/icons.sources.mjs'
import { exportPathOf, pathOf } from '../scripts/lib/icons-pack.mjs'
import {
  showToast,
  hideToast,
  closeToast,
  setToastExpansion,
  releaseToastExpansion,
  getToastExpansion,
  subscribeToastExpansion,
  setToastConfig,
  getToastConfig,
  retargetToasts,
} from '../dist/toast/commands.js'
import { toastState } from '../dist/toast/state.js'
import { beginLoading, withLoading } from '../dist/loading/commands.js'
import { sharedLoadingSlot } from '../dist/loading/state.js'
import { alert, confirm } from '../dist/dialog/commands.js'
import { showImagePopup, hideImagePopup } from '../dist/image-popup/commands.js'
import { imagePopupState } from '../dist/image-popup/state.js'
import { overlayState } from '../dist/overlay/state.js'
import { markHostMounted, isHostMounted } from '../dist/utils/host-mounts.js'
import { resetKitForTests } from '../dist/testing/index.js'
import { setPageKeyProvider } from '../dist/utils/page-route.js'
import { setKitConfig } from '../dist/config/kit-config.js'
import { DEFAULT_KIT_CONFIG } from '../dist/config/kit-config.generated.js'
import * as cellState from '../dist/cell/state.js'
import { resolveCssVars, catalogModuleStub } from './helpers/kit-config.mjs'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function read(relative) {
  return readFileSync(new URL(relative, import.meta.url), 'utf8')
}

function exists(relative) {
  return existsSync(new URL(relative, import.meta.url))
}

test('图标基础类不写死 font-size：全部对外包的生成物与发布产物都遵守', () => {
  for (const pack of SOURCES.filter((item) => item.visibility === 'public')) {
    for (const relative of [
      `../${pathOf(pack)}/style/index.scss`,
      `../dist/${exportPathOf(pack)}/style/index.css`,
    ]) {
      const css = read(relative)
      const rule = css.match(/\.[\w-]+\s*\{[^}]*font-family:[^}]*!important[^}]*\}/)
      assert.ok(rule, `${relative} 找不到图标基础类规则`)
      assert.doesNotMatch(rule[0], /font-size/, `${relative} 基础类不应写死 font-size`)
      assert.doesNotMatch(css, /font-smoothing/, `${relative} 不许带 Skyline 不支持的 font-smoothing`)
    }
  }
  assert.match(read('../scripts/lib/icons-css.mjs'), /stripBaseFontSize/, '生成器必须剥离平台产物的基础类字号')
  assert.match(read('../scripts/lib/icons-css.mjs'), /stripFontSmoothing/, '生成器必须剥离平台产物的 font-smoothing')
})

test('图标生成物用双冒号伪元素：Skyline 不再提示 :before/:after', () => {
  for (const pack of SOURCES) {
    const files = [`../${pathOf(pack)}/style/index.scss`]
    if (pack.visibility === 'public') files.push(`../dist/${exportPathOf(pack)}/style/index.css`)
    for (const relative of files) {
      const css = read(relative)
      assert.doesNotMatch(css, /(?<!:):(before|after)\b/, `${relative} 不许留单冒号伪元素`)
      assert.match(css, /::before/, `${relative} 应有双冒号字形类`)
    }
  }
  assert.match(read('../scripts/lib/icons-css.mjs'), /normalizePseudoSelectors/, '生成器必须规范化伪元素写法')
})

test('图标库按命名空间分包：public 三件套齐全，demo 不进发布产物，聚合出口只转发字体', () => {
  for (const pack of SOURCES) {
    const dir = pathOf(pack)
    assert.ok(exists(`../${dir}/style/index.scss`), `${pack.id} 缺样式生成物`)
    assert.ok(exists(`../${dir}/names.ts`), `${pack.id} 缺类名清单`)
    if (pack.visibility === 'public') {
      assert.ok(exists(`../dist/${exportPathOf(pack)}/names.js`), `${pack.id} 缺 dist 类名清单`)
      assert.ok(exists(`../dist/${exportPathOf(pack)}/style/index.css`), `${pack.id} 缺 dist 样式`)
    } else {
      assert.ok(!exists(`../dist/${exportPathOf(pack)}`), `${pack.id} 不应进发布产物`)
    }
    assert.ok(!exists(`../${dir}/index.ts`), `${pack.id} 不应再生成每包出口，统一走 icon 出口`)
  }
  assert.match(read('../scripts/icons.sources.mjs'), /export const SOURCES/, '注册表必须是独立真源')
  assert.match(read('../scripts/icons.mjs'), /validateParsed/, '生成器必须做平台 CSS 交叉校验')
  assert.match(read('../src/icon/index.ts'), /import '\.\/style\/index\.css'/, '图标出口必须自带全量字体样式')
  assert.match(
    read('../src/icon/style/index.scss'),
    /@use '\.\.\/fonts\/common-base\/style\/index\.scss'/,
    '聚合样式须转发各字体包',
  )
  assert.doesNotMatch(read('../src/dialog/style/index.scss'), /@use.*fonts/, 'dialog 不得重复内联图标字体样式')
})

test('明暗三选一：三个主题出口产物齐全且行为分明', () => {
  const light = read('../dist/theme/light.css')
  const dark = read('../dist/theme/dark.css')
  const auto = read('../dist/theme/auto.css')
  for (const [mode, css] of [['light', light], ['dark', dark], ['auto', auto]]) {
    assert.match(css, /page\s*\{/, `${mode} 必须自带页面基线`)
    assert.match(css, /--mptk-radius-md:\s*24px/, `${mode} 必须含共享基线（750 稿）`)
  }
  assert.doesNotMatch(light, /prefers-color-scheme|--mptk-fg:\s*#e6e8eb/, '固定明不得含暗色值')
  assert.doesNotMatch(
    dark,
    /--mptk-surface-base:\s*#f2f3f5|@media \(prefers-color-scheme: dark\)/,
    '固定暗不得铺明色值，也不得跟系统走',
  )
  assert.match(dark, /--mptk-fg:\s*#e6e8eb/, '固定暗必须含暗色值')
  assert.match(auto, /--mptk-surface-base:\s*#f2f3f5/, '跟随系统默认明')
  assert.match(auto, /\.mptk-dark\s*\{/, 'auto 支持运行时切换必须带 .mptk-dark 覆盖')
  assert.doesNotMatch(auto, /@media \(prefers-color-scheme: dark\)/, '运行时判定交给 JS，不靠媒体查询双轨')
  assert.match(auto, /--mptk-fg:\s*#e6e8eb/, 'auto 必须含暗色值')
  for (const stale of ['../src/design/tokens.css', '../src/design/dark-values.css']) {
    assert.ok(!exists(stale), `${stale} 不应存在：值只能在 _tokens.scss 里写一次`)
  }
  const pkg = JSON.parse(read('../package.json'))
  for (const name of ['light', 'dark', 'auto']) {
    assert.ok(pkg.exports[`./theme/${name}`], `exports 缺少 ./theme/${name}`)
  }
})

/** 模拟 <DialogHost /> 的关闭动作：出栈并调 payload.resolve。 */
function closeTop(confirmed) {
  const entries = overlayState().overlays.getSnapshot()
  const top = entries[entries.length - 1]
  if (top === undefined) return undefined
  const payload = overlayState().overlays.dismiss(top.id)
  if (payload === undefined) return undefined
  payload.resolve(confirmed)
  return payload
}

/** 需要界面宿主的命令一次性挂载的测试辅助；loading 只写状态，不依赖宿主。 */
function mountAll() {
  markHostMounted('toast')
  markHostMounted('dialog')
}

function allMounted() {
  return isHostMounted('toast') && isHostMounted('dialog')
}

test('未挂载宿主时 toast / dialog 抛错；loading 只记状态、不依赖界面', () => {
  resetKitForTests()
  assert.equal(allMounted(), false)
  for (const call of [
    () => alert('x'),
    () => confirm('x'),
  ]) {
    assert.throws(call, /DialogHost|挂载/)
  }
  assert.throws(
    () => showImagePopup({ slides: [{ src: 'x.png' }] }),
    /ImagePopupHost|挂载/,
    '图片弹窗命令没宿主时也要当场抛错',
  )
  assert.equal(hideImagePopup(), false, '没有打开的弹窗时 hide 幂等返回 false')
  // Loading 界面由 runtime.loading.defaultUi 单独控制：句柄照样能记，读取交给 useLoadingState。
  const handle = beginLoading()
  assert.equal(sharedLoadingSlot().getSnapshot().count, 1, 'loading 不需要宿主也能记句柄')
  assert.equal(handle.close(), true)
  assert.equal(overlayState().overlays.getSnapshot().length, 0)
})

test('分页宿主不能替空 scope 作证：toast / dialog 抛错，loading 不受影响', () => {
  resetKitForTests()
  // 页面栈为空 ⇒ currentPageKey() 为 ''，分页宿主不认领空 scope 的载荷。
  markHostMounted('toast', 'page-a')
  markHostMounted('dialog', 'page-a')
  markHostMounted('image-popup', 'page-a')
  for (const call of [
    () => showToast('x'),
    () => alert('x'),
    () => confirm('x'),
    () => showImagePopup({ slides: [{ src: 'x.png' }] }),
  ]) {
    assert.throws(call, /挂载/, '分页宿主不能替空 scope 作证')
  }
  assert.equal(overlayState().overlays.getSnapshot().length, 0)
  // loading 没有界面宿主概念：空 scope 也照常记句柄。
  const handle = beginLoading()
  assert.equal(sharedLoadingSlot().getSnapshot().count, 1)
  handle.close()
  resetKitForTests()
})

test('图片弹窗命令：Promise 在关闭时结算，hideImagePopup 关最新一条且幂等', async () => {
  resetKitForTests()
  markHostMounted('image-popup')
  const first = showImagePopup({ slides: [{ src: 'a.png' }] })
  const second = showImagePopup({ slides: [{ src: 'b.png' }] })
  const lifecycle = imagePopupState().lifecycle
  assert.equal(lifecycle.getSnapshot().length, 2, '两条命令各入栈一条')
  assert.equal(hideImagePopup(), true, 'hide 关掉最新一条')
  assert.equal(lifecycle.getSnapshot().filter((entry) => entry.phase === 'open').length, 1)
  let secondSettled = false
  void second.then(() => { secondSettled = true })
  await second
  assert.equal(secondSettled, true, '最新一条的 Promise 先结算')
  assert.equal(hideImagePopup(), true)
  await first
  assert.equal(hideImagePopup(), false, '没有打开的弹窗时幂等返回 false')
  resetKitForTests()
})

test('子路径 ESM / CJS 出口同形，挂载标记跨副本共享同一份单例', async () => {
  resetKitForTests()
  for (const sub of ['utils/host-mounts', 'toast/commands', 'loading/commands', 'dialog/commands']) {
    const esm = await import(`../dist/${sub}.js`)
    const node = require(`../dist/${sub}.cjs`)
    assert.deepEqual(Object.keys(node).sort(), Object.keys(esm).filter((key) => key !== 'default').sort(), `${sub} 的 CJS 出口与 ESM 不同形`)
    for (const gone of ['showLoading', 'hideLoading', 'openLoading']) {
      assert.equal(gone in esm, false, `旧出口 ${gone} 必须已删除，不能再留两个名字`)
    }
  }
  const cjsHosts = require('../dist/utils/host-mounts.cjs')
  cjsHosts.markHostMounted('toast')
  cjsHosts.markHostMounted('dialog')
  assert.equal(allMounted(), true)
  cjsHosts.markHostUnmounted('toast')
  cjsHosts.markHostUnmounted('dialog')
  assert.equal(allMounted(), false)
})

test('beginLoading 返回 { id, close }：id 是整数，close 是幂等函数', () => {
  resetKitForTests()
  const handle = beginLoading()
  assert.deepEqual(Object.keys(handle).sort(), ['close', 'id'])
  assert.ok(Number.isInteger(handle.id), 'id 必须是整数，内部自增编号')
  assert.equal(typeof handle.close, 'function')
  assert.equal(handle.close(), true)
})

test('beginLoading / handle.close 配对：重复 close 不误关别人的', () => {
  resetKitForTests()
  mountAll()
  const a = beginLoading()
  const b = beginLoading()
  assert.equal(sharedLoadingSlot().getSnapshot().count, 2)
  assert.equal(a.close(), true)
  assert.equal(a.close(), false)
  assert.equal(sharedLoadingSlot().getSnapshot().active, true)
  assert.equal(b.close(), true)
  assert.equal(sharedLoadingSlot().getSnapshot().active, false)
})

test('loading 句柄按页归属：别页快照不动，clear 只清指定页', () => {
  resetKitForTests()
  const slot = sharedLoadingSlot()
  const a = slot.show('page-a')
  slot.show('page-b')
  assert.equal(slot.getSnapshot().count, 2)
  assert.equal(slot.getScopeSnapshot('page-a').count, 1)
  assert.equal(slot.getScopeSnapshot('page-b').count, 1)
  assert.equal(slot.getScopeSnapshot('page-c').active, false, '没发起过的页不该被别页点亮')
  slot.hide(a)
  assert.equal(slot.getScopeSnapshot('page-a').active, false)
  assert.equal(slot.getScopeSnapshot('page-b').active, true, 'A 页关掉自己的句柄不能波及 B 页')
  assert.equal(slot.clear('page-b'), 1)
  assert.equal(slot.getSnapshot().active, false)
})

test('同页同 key 幂等：连点不叠计数，关一次就归零', () => {
  resetKitForTests()
  mountAll()
  const first = beginLoading({ key: 'submit' })
  const second = beginLoading({ key: 'submit' })
  assert.equal(second.id, first.id, '同 key 应指向同一个句柄')
  assert.equal(sharedLoadingSlot().getSnapshot().count, 1, '连点不该把计数叠成调用次数')
  assert.equal(first.close(), true)
  assert.equal(sharedLoadingSlot().getSnapshot().active, false)
  assert.equal(second.close(), false, '已经关掉了，再关幂等 false')
  // 释放后同 key 可以重新开一个，不会残留旧句柄。
  const again = beginLoading({ key: 'submit' })
  assert.notEqual(again.id, first.id)
  again.close()
})

test('key 的幂等域是「页 + key」：两页同名 key 互不吞并', () => {
  resetKitForTests()
  const slot = sharedLoadingSlot()
  const a = slot.show('page-a', 'submit')
  const b = slot.show('page-b', 'submit')
  assert.notEqual(a, b, '不同页的同名 key 应是两个句柄')
  assert.equal(slot.getScopeSnapshot('page-a').count, 1)
  assert.equal(slot.getScopeSnapshot('page-b').count, 1)
  slot.clear()
})

test('withLoading / beginLoading：任务抛错也收口，句柄不会留在页面上', async () => {
  resetKitForTests()
  mountAll()
  assert.equal(await withLoading(async () => 42), 42)
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '正常返回后应已关闭')

  await assert.rejects(
    withLoading(async () => { throw new Error('boom') }),
    /boom/,
  )
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '抛错后也必须关闭')

  await assert.rejects(
    withLoading(() => { throw new Error('sync-boom') }),
    /sync-boom/,
  )
  assert.equal(sharedLoadingSlot().getSnapshot().active, false, '同步抛错也要关闭')

  const handle = beginLoading()
  assert.equal(sharedLoadingSlot().getSnapshot().active, true)
  assert.equal(handle.close(), true)
  assert.equal(handle.close(), false, 'close 幂等')
})

test('loading 句柄直接记在当前页名下，不再降级到空 scope', () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-x')
  try {
    const handle = beginLoading()
    assert.equal(sharedLoadingSlot().getScopeSnapshot('page-x').count, 1)
    assert.equal(sharedLoadingSlot().getScopeSnapshot('').active, false, '不再有兜底宿主这一层')
    assert.equal(handle.close(), true)
  } finally {
    setPageKeyProvider(() => '')
  }
})

test('beginLoading 不校验界面：没挂任何宿主也照常记句柄', () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-a')
  try {
    const handle = beginLoading()
    assert.equal(sharedLoadingSlot().getScopeSnapshot('page-a').count, 1)
    setPageKeyProvider(() => 'page-b')
    const other = beginLoading()
    assert.equal(sharedLoadingSlot().getScopeSnapshot('page-b').count, 1, 'B 页没挂宿主也该记句柄')
    // 页面卸载回收本页句柄：请求没回来页面就没了，等待计数不能永久挂在全局。
    assert.equal(sharedLoadingSlot().clear('page-a'), 1)
    assert.equal(handle.close(), false, '句柄已被回收，再关是幂等 false')
    other.close()
  } finally {
    setPageKeyProvider(() => '')
  }
})

test('showToast 推可序列化载荷，close 幂等，scope 交接不丢有效期', async () => {
  resetKitForTests()
  mountAll()
  const id = showToast({
    title: '标题',
    description: '内容',
    tone: 'success',
    closeButton: true,
    actions: [
      { key: 'undo', text: '撤销', type: 'primary', variant: 'solid', icon: 'common.base:gou', color: '#1677ff' },
      { key: 'later', text: '稍后', type: 'default', variant: 'ghost' },
    ],
    enableStacking: true,
    visibleToasts: 3,
    duration: 0,
  })
  const lifecycle = toastState().lifecycle
  const entry = lifecycle.getSnapshot().find((item) => item.id === id)
  assert.ok(entry, 'Toast 必须入栈')
  assert.equal(entry.payload.description, '内容')
  assert.equal(entry.payload.position, 'bottom', '不传 position 时默认底部')
  assert.equal(entry.payload.tone, 'success')
  assert.equal(entry.payload.closeButton, true)
  assert.equal(entry.payload.enableStacking, true)
  assert.equal(entry.payload.expiresAt, Number.POSITIVE_INFINITY)
  assert.equal(typeof entry.payload.onAction, 'undefined', '回调不许进载荷')
  assert.deepEqual(entry.payload.actions.map((item) => item.key), ['undo', 'later'], '多个操作按钮必须按序进载荷')
  assert.equal(entry.payload.actions[0].icon, 'common.base:gou', '按钮图标必须进载荷')
  assert.equal(entry.payload.actions[0].type, 'primary', '按钮语义色必须进载荷')
  assert.equal(entry.payload.actions[0].color, '#1677ff', '按钮任意色必须进载荷')
  assert.equal(entry.payload.actions[1].variant, 'ghost', '按钮底色形态必须进载荷')
  assert.equal(entry.payload.actionSize, 'xs', '按钮尺寸默认 xs')
  assert.equal(lifecycle.setScope(id, 'next-page'), true, '跨页 scope 必须可交接')
  assert.equal(lifecycle.scopeOf(id), 'next-page')
  assert.equal(closeToast(id), true)
  assert.equal(closeToast(id), false, 'close 必须幂等')
  assert.equal(hideToast(id), false, '已关闭后 hide 返回 false')
  const sizedId = showToast({ description: '大按钮', actions: [{ key: 'ok', text: '好' }], actionSize: 'sm', duration: 0 })
  const sized = lifecycle.getSnapshot().find((item) => item.id === sizedId)
  assert.equal(sized?.payload.actionSize, 'sm', '显式 actionSize 必须进载荷')
  assert.equal(closeToast(sizedId), true)
  const defaultId = showToast({ description: '默认时长' })
  const defaultEntry = lifecycle.getSnapshot().find((item) => item.id === defaultId)
  assert.equal(
    defaultEntry?.payload.duration,
    DEFAULT_KIT_CONFIG.runtime.toast.duration,
    '不传时长时必须取运行时配置里的默认值，不能在代码里另写一份常量',
  )
  assert.equal(closeToast(defaultId), true)
  await new Promise((resolve) => setTimeout(resolve, 360))
  assert.equal(lifecycle.getSnapshot().length, 0, '退场结束后必须物理移除，否则透明节点会永久拦截点击、折叠层不会回位')
})

test('Toast 基线取自运行时配置：宿主补丁改时长与堆叠后，新会话按新值走', async () => {
  resetKitForTests()
  setKitConfig({ runtime: { toast: { duration: 1234, enableStacking: true, visibleToasts: 5 } } })
  mountAll()
  const id = showToast({ description: '按配置的基线' })
  const entry = toastState().lifecycle.getSnapshot().find((item) => item.id === id)
  assert.equal(entry?.payload.duration, 1234, '时长没跟配置走')
  assert.equal(entry?.payload.enableStacking, true, '堆叠开关没跟配置走')
  assert.equal(entry?.payload.visibleToasts, 5, '最大可见条数没跟配置走')
  assert.equal(closeToast(id), true)
  resetKitForTests()
})

test('Toast 关掉上面一条后，下面一条必须补位（退场条目不占位）', async () => {
  resetKitForTests()
  mountAll()
  const lifecycle = toastState().lifecycle
  const first = showToast({ description: '第一条', duration: 0 })
  const second = showToast({ description: '第二条', duration: 0 })
  assert.equal(closeToast(first), true)
  assert.equal(lifecycle.getSnapshot().map((e) => e.phase).join(','), 'exiting,open')
  await new Promise((resolve) => setTimeout(resolve, 360))
  assert.deepEqual(lifecycle.getSnapshot().map((e) => e.id), [second], '旧条目物理移除后只剩第二条，余项 y 变化走 transform 补间')
})

test('三种形态同源：折叠展开只改视图，条目仍按 expiresAt 到点消失，剩 1 条自动收起', async () => {
  resetKitForTests()
  mountAll()
  const state = toastState()
  assert.equal(getToastExpansion(), false, '默认折叠')
  showToast({ description: 'a', duration: 120, enableStacking: true })
  showToast({ description: 'b', duration: 120, enableStacking: true })
  showToast({ description: 'c', duration: 120, enableStacking: true })
  assert.equal(state.timers.size, 3)
  assert.equal(setToastExpansion(true), true)
  assert.equal(getToastExpansion(), true)
  assert.equal(state.timers.size, 3, '展开只改视图，不许清掉计时')
  await new Promise((resolve) => setTimeout(resolve, 180))
  assert.equal(state.lifecycle.getSnapshot().filter((e) => e.phase === 'open').length, 0, '展开期间照样到点消失')
  assert.equal(getToastExpansion(), false, '展开态随最后一条关闭自动收起')
  resetKitForTests()
  mountAll()
  const first = showToast({ description: 'x', duration: 0, enableStacking: true })
  showToast({ description: 'y', duration: 0, enableStacking: true })
  setToastExpansion(true)
  closeToast(first)
  await new Promise((resolve) => setTimeout(resolve, 360))
  assert.equal(getToastExpansion(), false, '关闭到剩 1 条必须自动收起')
})

test('展开期间新建的 toast 照常计时，不会因为形态变化延长或缩短寿命', async () => {
  resetKitForTests()
  mountAll()
  const state = toastState()
  setToastConfig({ enableStacking: true })
  setToastExpansion(true)
  const id = showToast({ description: '展开期间新建', duration: 120 })
  assert.equal(state.timers.size, 1, '展开时也要建关闭计时')
  await new Promise((resolve) => setTimeout(resolve, 160))
  assert.equal(state.lifecycle.getSnapshot().find((entry) => entry.id === id)?.phase, 'exiting', '展开期间照样到点消失')
})

test('展开视图只归当前显示页，交接时计时跟着条目走、不跟视图走', async () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-a')
  markHostMounted('toast', 'page-a')
  try {
    setToastConfig({ enableStacking: true })
    const id = showToast({ description: '跨页展开', duration: 120 })
    const state = toastState()
    assert.equal(state.timers.size, 1)
    assert.equal(setToastExpansion(true, 'page-a'), true)
    assert.equal(state.expansion.getState().expandedScope, 'page-a', '展开态属于发起页')
    assert.equal(state.timers.size, 1, '展开不清计时')
    retargetToasts('page-b')
    assert.equal(getToastExpansion(), false, '显示权交接后旧页展开视图自动收起')
    assert.equal(state.timers.size, 1, '交接不动计时')
    await new Promise((resolve) => setTimeout(resolve, 160))
    assert.equal(state.lifecycle.getSnapshot().find((entry) => entry.id === id)?.phase, 'exiting', '交接后照样到点关闭')
  } finally {
    setPageKeyProvider(() => '')
    resetKitForTests()
  }
})

test('切回平铺只收起展开视图，计时不受影响', async () => {
  resetKitForTests()
  setPageKeyProvider(() => '')
  mountAll()
  setToastConfig({ enableStacking: true })
  const id = showToast({ description: '切平铺', duration: 120 })
  const state = toastState()
  assert.equal(setToastExpansion(true), true)
  assert.equal(state.timers.size, 1, '展开不清计时')
  setToastConfig({ enableStacking: false })
  assert.equal(getToastExpansion(), false)
  assert.equal(state.timers.size, 1, '切形态不重排计时')
  await new Promise((resolve) => setTimeout(resolve, 160))
  assert.equal(state.lifecycle.getSnapshot().find((entry) => entry.id === id)?.phase, 'exiting')
})

test('释放展开只认自己的页面：别页 release 不误伤，计时全程不动', () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-a')
  markHostMounted('toast', 'page-a')
  try {
    setToastConfig({ enableStacking: true })
    showToast({ description: 'owner-check', duration: 120 })
    const state = toastState()
    setToastExpansion(true, 'page-a')
    assert.equal(state.timers.size, 1)
    releaseToastExpansion('page-b')
    assert.equal(getToastExpansion(), true, '别页不能释放本页展开态')
    assert.equal(state.timers.size, 1)
    releaseToastExpansion('page-a')
    assert.equal(getToastExpansion(), false)
    assert.equal(state.timers.size, 1)
  } finally {
    setPageKeyProvider(() => '')
    resetKitForTests()
  }
})

test('resetUIForTests 复位展开态与冷却时间戳，用例之间不串状态', () => {
  resetKitForTests()
  assert.equal(getToastExpansion(), false)
  setToastConfig({ enableStacking: true })
  assert.equal(setToastExpansion(true), true)
  assert.equal(getToastExpansion(), true)
  resetKitForTests()
  assert.equal(getToastExpansion(), false, 'reset 必须把展开态落回 false')
  setToastConfig({ enableStacking: true })
  assert.equal(setToastExpansion(true), true, 'reset 后冷却清零，应能立刻重新展开')
})

test('Toast 展开态走 store：同值写入不通知、快照引用稳定', () => {
  resetKitForTests()
  let hits = 0
  const off = subscribeToastExpansion(() => hits++)
  const before = getToastConfig()
  setToastConfig({ enableStacking: false, visibleToasts: 3 })
  assert.equal(hits, 0, '同值配置写入不应通知')
  assert.equal(getToastConfig(), before, '同值配置快照引用应稳定')
  setToastConfig({ visibleToasts: 5 })
  assert.equal(hits, 1)
  assert.notEqual(getToastConfig(), before)
  off()
})

test('Toast 位置补间：绝对定位 + transform transition，移除后 y 改变有过渡', () => {
  const host = read('../src/toast/ToastHost.tsx')
  const view = read('../src/toast/ToastView.tsx')
  const css = read('../src/toast/style/index.scss')
  assert.match(host, /y=\{y\}/, '每条 toast 的 y 必须写进 transform')
  assert.match(view, /position: 'absolute'/, '卡片必须绝对定位，flex 重排无法过渡')
  assert.match(css, /transition: transform var\(--mptk-c-toast-stack-dur\)/, '位置变化必须走 600ms 补间')
  assert.match(host, /const stacked = foldingEnabled && !isExpanded/, '必须把「当前是否堆叠」提升为单一派生量')
  assert.match(host, /stacked \? \[\.\.\.items\]\.reverse\(\)\.slice\(0, Math\.max\(1, limit\)\) : ordered/, 'visibleToasts 按每摞裁剪，不是全屏上限')
  assert.match(host, /const items = scoped\.filter\(\(entry\) => entry\.payload\.position === position\)/, '必须先按位置分组，再对各摞应用上限')
})

test('Toast 按条目自己的位置分组：同屏可并存 top / center / bottom，各自锚定', () => {
  const host = read('../src/toast/ToastHost.tsx')
  const css = read('../src/toast/style/index.scss')
  assert.match(host, /POSITION_ORDER\s*\.map\(\(position\) => \{/, '位置必须按固定顺序分组渲染')
  assert.match(host, /scoped\.filter\(\(entry\) => entry\.payload\.position === position\)/, '每摞只收自己的条目，不能拿第一条位置摆全部')
  assert.match(host, /mptk-toast-layer mptk-toast-layer--\$\{position\}/, '每摞一个 layer，位置类跟着这摞走')
  assert.match(css, /\.mptk-toast-layer--top\s*\{[^}]*justify-content:\s*flex-start/, '顶部层贴顶')
  assert.match(css, /\.mptk-toast-layer--bottom\s*\{[^}]*justify-content:\s*flex-end/, '底部层贴底')
  assert.match(css, /\.mptk-toast-layer--center\s*\{[^}]*justify-content:\s*center/, '居中层在屏幕中线')
})

test('Toast 底部锚定 bottom:0、居中按自身高度上移一半，堆叠 y 按位置区分符号', () => {
  const host = read('../src/toast/ToastHost.tsx')
  const view = read('../src/toast/ToastView.tsx')
  assert.match(view, /bottomAligned = payload\.position === 'bottom'/, '只有底部从容器底往上排')
  assert.match(view, /bottomAligned \? \{ bottom: 0 \} : \{ top: 0 \}/, '底部不能写死 top:0，否则卡片从屏幕底边往下长只露半截')
  assert.match(view, /translateY\(calc\(-50% \+ \$\{String\(y\)\}px\)\)/, '居中必须减去自身一半高度，track 是 0 高')
  assert.match(host, /const offset = frontHeight \+ index \* stackGap - h\(entry\.id\)/, '距前端层数统一用 index，不再按位置反向')
  assert.match(host, /y = position === 'bottom' \? -offset : offset/, '位置只决定 y 符号：top / center 往下、bottom 往上')
  assert.match(host, /zIndex=\{stacked \? visible\.length - index : 1\}/, '最新那条 zIndex 最高，旧的逐层藏到后面')
})

test('Toast 折叠点开即平铺：所有布局决策统一由 stacked 派生，展开后不限条数', () => {
  const host = read('../src/toast/ToastHost.tsx')
  assert.match(host, /enableStacking: foldingEnabled/, '配置层（是否支持折叠）与交互态必须拆开')
  assert.match(host, /const stacked = foldingEnabled && !isExpanded/, '必须引入 stacked 单一真源')
  assert.match(host, /stacked \? \[\.\.\.items\]\.reverse\(\)\.slice\(0, Math\.max\(1, limit\)\) : ordered/, '展开后按平铺逻辑显示所有条')
  assert.match(host, /scale = stacked \?/, '缩放认 stacked')
  assert.match(host, /if \(stacked\) \{/, 'y 位置认 stacked')
  assert.match(host, /zIndex=\{stacked \?/, '层级认 stacked')
  assert.match(host, /onOpen=\{foldingEnabled \? toggle : undefined\}/, '点条目切换绑折叠能力，展开后仍可点条目收起')
  assert.match(host, /isExpanded && foldingEnabled \? <View className="mptk-toast-outside"/, '外部收起层只在支持折叠且已展开时出现')
  assert.doesNotMatch(host, /stacking && !isExpanded/, '不许再散落重复的组合判断')
})

test('Toast 折叠边按 sonner-native 横向收窄：按屏宽算 scaleX、下限 0.8、前端统一 index 0', () => {
  const host = read('../src/toast/ToastHost.tsx')
  const view = read('../src/toast/ToastView.tsx')
  assert.match(host, /stackGap: number/, '缩放签名不再按位置分叉，收窄量从配置取')
  assert.match(host, /stackGap \* index \* 2/, '每层收窄量 = 2 × stackGap × 距前端层数（统一 index）')
  assert.doesNotMatch(host, /count - index - 1/, '不许再按位置反转前端，否则底部会「最小在上」')
  assert.match(host, /Math\.max\(0\.8, 1 - narrowAmount \/ screenWidth\)/, '按屏宽换算且下限 0.8')
  assert.match(host, /Taro\.getWindowInfo\(\)\.windowWidth/, '屏宽必须取真实窗口宽度')
  assert.doesNotMatch(host, /index \* 0\.04/, '不许再用写死的等比缩放')
  assert.match(view, /scaleX\(\$\{String\(scale\)\}\)/, '收窄必须落在 scaleX 上，不是整体 scale')
})

test('Toast 高度实测而非固定档高：带 action 的卡片也按真实高度排布', () => {
  const host = read('../src/toast/ToastHost.tsx')
  const view = read('../src/toast/ToastView.tsx')
  assert.match(host, /createSelectorQuery\(\)/, '必须实测卡片高度，固定 70 会让 action 卡片重叠')
  assert.match(host, /boundingClientRect\(\)/, '必须量 boundingClientRect 取真实高度')
  assert.match(host, /heights\[id\] \?\? estimatedHeight/, '首帧用配置兜底高度，量到后按实测高度')
  assert.match(host, /domId=\{`mptk-toast-\$\{String\(entry\.id\)\}`\}/, '卡片必须挂可测的 domId')
  assert.match(view, /id=\{domId\}/, 'ToastView 必须把 domId 挂到根节点')
  assert.doesNotMatch(host, /const height = 70[\s\S]*?y = index \* \(height \+ gap\)/, '不允许退回固定档高算 y')
})

test('Toast 平铺间距 8px；tone 图标与 Dialog 同款字体库带圆环；action 用库 Button xs', () => {
  const host = read('../src/toast/ToastHost.tsx')
  const view = read('../src/toast/ToastView.tsx')
  const css = read('../src/toast/style/index.scss')
  const kit = read('../kit.config.mjs')
  assert.match(host, /\+ stackGap/, '平铺间距从配置的 stackGap 取')
  assert.match(view, /TONE_ICON: Record<ToastTone, string>/, 'tone 图标必须映射字体库图标名')
  for (const name of ['common.base:gou', 'common.base:guanbi', 'common.base:warn', 'common.base:info']) {
    assert.ok(view.includes(name), `缺 Dialog 同款图标 ${name}`)
  }
  assert.match(view, /<Icon name=\{payload\.icon \?\? TONE_ICON\[payload\.tone\]\}/, '图标必须走字体库 Icon 组件')
  assert.doesNotMatch(css, /mask-image: url\("data:image\/svg/, '不许再自绘 SVG tone 图标')
  assert.match(view, /size=\{payload\.actionSize\}/, '按钮尺寸取统一的 actionSize')
  assert.match(view, /type=\{action\.type \?\? 'default'\}/, '按钮语义色逐按钮可配')
  assert.match(view, /variant=\{action\.variant \?\? 'soft'\}/, '按钮底色形态逐按钮可配')
  assert.match(view, /icon=\{action\.icon\}/, '按钮图标逐按钮可配')
  assert.match(view, /color=\{action\.color\}/, '按钮任意色逐按钮可配')
  assert.match(view, /radius="lg"/, '按钮圆角保持大一号')
  assert.match(view, /payload\.actions\.map\(/, '多个操作按钮必须逐个渲染')
  assert.match(view, /mptk-toast__icon-ring/, 'tone 图标必须套圆环（与 Dialog iconFramed 同结构）')
  assert.match(css, /width: 48px/, '圆环外径 48px（750 稿，视觉 24pt）')
  assert.match(css, /font-size: 20px/, '内图标 20px（750 稿，视觉 10pt）')
  assert.match(css, /\.mptk-toast__action\s*\{[^}]*margin-top:\s*var\(--mptk-space-1\)/, 'action 与正文间距 8px（750 稿，视觉 4pt）')
  assert.match(css, /\.mptk-toast__action-item \+ \.mptk-toast__action-item/, '双按钮之间只留一份间距')
  assert.match(css, /\.mptk-toast\s*\{[^}]*border-radius:\s*var\(--mptk-radius-md\)/, '卡片圆角小一号 = 24px（750 稿，视觉 12pt）')
  assert.match(css, /\.mptk-toast\s*\{[^}]*padding-top:\s*var\(--mptk-space-3\)[^}]*padding-right:\s*var\(--mptk-space-3\)[^}]*padding-bottom:\s*var\(--mptk-space-3\)[^}]*padding-left:\s*var\(--mptk-space-3\)/, '四边内边距小一号 = 24px（750 稿，视觉 12pt）')
  assert.match(css, /\.mptk-toast__description\s*\{[^}]*margin-top:\s*4px/, '标题与说明间距 4px（750 稿，视觉 2pt）')
  assert.match(css, /\.mptk-toast\s*\{[^}]*background-image:\s*var\(--mptk-c-toast-stripe\)/, '卡片要挂浅斜纹消解生硬')
  assert.match(kit, /"--mptk-c-toast-stripe": "repeating-linear-gradient\(45deg, rgba\(0, 0, 0, \.02\) 0 4px, transparent 4px 8px\)"/, '明档斜纹：45deg / 4px 暗纹 + 4px 明底（750 稿） / 黑 .02')
  assert.match(kit, /"--mptk-c-toast-stripe": "repeating-linear-gradient\(45deg, rgba\(255, 255, 255, \.02\) 0 4px, transparent 4px 8px\)"/, '暗档斜纹：白 .02 / 4+4（750 稿），同名同数')
  assert.equal((kit.match(/--mptk-c-toast-stripe/g) ?? []).length, 2, '斜纹 token 必须明暗各一份')
})

test('Toast 四种 tone 用浅语义底 + 同色描边，文字保持中性色，明暗 token 同名同数', () => {
  const css = read('../src/toast/style/index.scss')
  const kit = read('../kit.config.mjs')
  for (const tone of ['success', 'danger', 'warning', 'info']) {
    assert.match(css, new RegExp(`\\.mptk-toast--${tone}\\s*\\{[^}]*background-color:\\s*var\\(--mptk-c-toast-tone-${tone}-bg\\)`), `${tone} 必须套浅语义底`)
    assert.match(css, new RegExp(`\\.mptk-toast--${tone}\\s*\\{[^}]*border:\\s*2px solid var\\(--mptk-c-toast-tone-${tone}-border\\)`), `${tone} 必须有同色描边（750 稿 2px）`)
    assert.match(css, /\.mptk-toast__title\s*\{[^}]*color:\s*var\(--mptk-c-toast-fg\)/, '标题保持中性深色，不按 tone 分色')
    assert.match(kit, new RegExp(`"--mptk-c-toast-tone-${tone}-bg"`), `kit.config.mjs 缺 ${tone} 浅底 token`)
    assert.match(kit, new RegExp(`"--mptk-c-toast-tone-${tone}-border"`), `kit.config.mjs 缺 ${tone} 描边 token`)
  }
  assert.equal((kit.match(/--mptk-c-toast-tone-success-bg/g) ?? []).length, 2, 'success 浅底必须明暗各一份')
  assert.equal((kit.match(/--mptk-c-toast-tone-info-bg/g) ?? []).length, 2, 'info 浅底必须明暗各一份')
  for (const match of kit.matchAll(/"--mptk-c-toast-tone-(success|danger|warning|info)-bg": "([^"]+)"/g)) {
    assert.match(match[2], /^#[0-9a-f]{6}$/i, `${match[1]} 底色必须是不透明实色，折叠时 rgba/var-soft 会渗出下层卡片`)
  }
})

test('Toast 折叠配置全局统一（Toaster 级），不是每条 toast 各自决定', () => {
  resetKitForTests()
  mountAll()
  assert.deepEqual(getToastConfig(), {
    enableStacking: false,
    visibleToasts: 3,
    exitDuration: 300,
    stackGap: 8,
    edgeInset: 16,
    estimatedHeight: 70,
  })
  setToastConfig({ enableStacking: true })
  assert.equal(getToastConfig().enableStacking, true)
  showToast({ description: 'basic', enableStacking: false })
  assert.equal(getToastConfig().enableStacking, false, 'showToast 显式传 stacking 必须更新全局，而非只作用本条')
  const node = require('../dist/toast/commands.cjs')
  assert.equal(typeof node.setToastConfig, 'function')
})

test('Toast 顶部在安全区外再留 16px，与左右卡片间距一致', () => {
  const host = read('../src/toast/ToastHost.tsx')
  assert.match(host, /\+ edgeInset/, '顶部/底部额外留白必须从配置取')
  assert.match(host, /safe\.top.*\+ edgeInset/, '顶部间距必须叠加安全区')
})

test('Toast 底部偏移：页面 context 优先于全局，与 safe.bottom 取 max 后加 edgeInset，零偏移保持旧 padding', () => {
  const host = read('../src/toast/ToastHost.tsx')
  assert.match(host, /useContext\(ToastBottomOffsetContext\)/, 'ToastHost 必须读 KitPage 下发的页面偏移')
  assert.match(host, /pageBottomOffset === undefined/, '只有 undefined（未传 / 手动挂载）才回落全局')
  assert.match(host, /getKitConfig\(\)\.runtime\.toast\.bottomOffset/)
  assert.match(host, /Number\.isFinite\(requestedBottomOffset\) && requestedBottomOffset > 0/, '负数 / NaN / Infinity 收口为 0')
  assert.match(host, /Math\.max\(safe\.bottom, bottomOffsetPx\)/, 'bottomOffset 与 safe.bottom 重叠，应取 max 而非相加')
  assert.match(host, /paddingBottom:\s*`\$\{String\(inset\)\}px`/, '直接输出逻辑 px，不拼 calc/max')
  assert.doesNotMatch(host, /\.pxTransform\s*\(/, '不走 pxTransform')
  // 偏移只能出现在 bottom 分支：top 分支原文保持 paddingTop，center 仍为空样式对象（运行时行为见 render.test）。
  assert.match(host, /position === 'top'\s*\? \{ paddingTop: `\$\{String\(inset\)\}px` \}/)
  assert.match(host, /: position === 'bottom'\s*\? \{/)

  const page = read('../src/kit-page/KitPage.tsx')
  assert.match(page, /toastBottomOffset\?: number/, 'KitPage 必须公开 toastBottomOffset prop')
  assert.match(page, /<ToastBottomOffsetContext\.Provider value=\{toastBottomOffset\}>/)

  const context = read('../src/hooks/use-page-context.ts')
  assert.match(context, /export const ToastBottomOffsetContext/)
  assert.match(context, /createSingleton\(\s*'toast-bottom-offset-context'/, 'context 必须登记跨副本单例，主包/分包双副本共享')

  assert.match(read('../dist/kit-page/KitPage.d.ts'), /toastBottomOffset\?: number/, '发布类型必须含 prop 声明')
  assert.match(read('../dist/toast/ToastHost.js'), /runtime\.toast\.bottomOffset/)
  assert.match(read('../dist/hooks/use-page-context.js'), /toast-bottom-offset-context/, 'context 单例 key 必须进发布产物')

  const cpCss = read('../dist/content-popup/style/index.css')
  assert.match(cpCss, /\.mptk-content-popup__actions--joined\s+\.mptk-btn--primary[\s\S]*?font-weight:\s*600/, 'joined 主按钮默认加粗')
})

test('confirm() 推栈并由关闭动作 resolve true / false', async () => {
  resetKitForTests()
  mountAll()
  const pending = confirm('确定删除？', { title: '提示', cancelText: '再想想' })
  const entries = overlayState().overlays.getSnapshot()
  assert.equal(entries.length, 1)
  assert.equal(entries[0].payload.kind, 'confirm')
  assert.equal(entries[0].payload.content.description, '确定删除？')
  assert.equal(entries[0].payload.layout, 'joined')
  assert.equal(entries[0].payload.actions[0].text, '再想想')
  assert.equal(entries[0].payload.actions[1].text, '确定')
  assert.equal(entries[0].payload.closeable, false)
  assert.equal(entries[0].payload.maskClosable, false)
  closeTop(false)
  assert.equal(await pending, false)
  assert.equal(overlayState().overlays.getSnapshot().length, 0)

  const spaced = confirm('横排形态', { layout: 'spaced', cancelText: '再想想' })
  const spacedEntries = overlayState().overlays.getSnapshot()
  assert.equal(spacedEntries[spacedEntries.length - 1].payload.actions[0].text, '再想想')
  assert.equal(spacedEntries[spacedEntries.length - 1].payload.actions[1].text, '确定')
  closeTop(false)
  assert.equal(await spaced, false)

  const stacked = confirm('竖排形态', { layout: 'stack', cancelText: '再想想' })
  const stackedEntries = overlayState().overlays.getSnapshot()
  assert.equal(stackedEntries[stackedEntries.length - 1].payload.actions[0].text, '确定')
  assert.equal(stackedEntries[stackedEntries.length - 1].payload.actions[1].text, '再想想')
  closeTop(false)
  assert.equal(await stacked, false)

  const second = confirm('再来一次')
  closeTop(true)
  assert.equal(await second, true)
})

test('alert() 解析即关，不携带选择', async () => {
  resetKitForTests()
  mountAll()
  const pending = alert('已完成')
  const entries = overlayState().overlays.getSnapshot()
  assert.equal(entries[0].payload.kind, 'alert')
  assert.equal(entries[0].payload.actions[0].text, '确定')
  assert.equal(entries[0].payload.content.description, '已完成')
  closeTop(true)
  assert.equal(await pending, undefined)
})

test('固定 type 换图标；普通 icon 上语义色并保留副标题，带 badge 时换外伸图标与底色', async () => {
  resetKitForTests()
  mountAll()
  const expected = {
    success: { icon: 'common.base:gou', tone: 'green', fg: 'var(--mptk-c-dialog-type-fg-success)' },
    error: { icon: 'common.base:guanbi', tone: 'red', fg: 'var(--mptk-c-dialog-type-fg-error)' },
    warning: { icon: 'common.base:warn', tone: 'orange', fg: 'var(--mptk-c-dialog-type-fg-warning)' },
    info: { icon: 'common.base:info', tone: 'blue', fg: 'var(--mptk-c-dialog-type-fg-info)' },
  }
  for (const [type, spec] of Object.entries(expected)) {
    // 普通 icon 档：换图标 + 给图标上色，副标题保留，不造 badge、不带底色。
    const plain = alert(`${type} 提示`, { type, note: '标题下的小字' })
    const plainPayload = overlayState().overlays.getSnapshot()[0].payload
    assert.equal(plainPayload.content.variant, 'icon')
    assert.equal(plainPayload.content.icon, spec.icon, `${type} 应映射到指定图标`)
    assert.equal(plainPayload.content.iconColor, spec.fg, `${type} inline 图标应上语义色`)
    assert.equal(plainPayload.content.note, '标题下的小字', '普通档备注要进载荷')
    assert.equal(plainPayload.badge, undefined, '普通档不该凭空造 badge')
    assert.equal(plainPayload.content.iconTone, undefined, '普通档不该带色底字段')
    closeTop(true)
    await plain

    // 外伸档：图标换成固定图标，底色换成对应红黄蓝绿。
    const raised = alert(`${type} 外伸`, {
      type,
      badge: { content: { kind: 'icon', name: 'common.base:home' } },
    })
    const raisedPayload = overlayState().overlays.getSnapshot()[0].payload
    assert.deepEqual(raisedPayload.badge.content, { kind: 'icon', name: spec.icon })
    assert.equal(raisedPayload.badge.tone, spec.tone, `${type} 外伸底色`)
    closeTop(true)
    await raised
  }
  const custom = confirm('自定义图标', { type: 'success', icon: 'common.base:home' })
  const customContent = overlayState().overlays.getSnapshot()[0].payload.content
  assert.equal(customContent.icon, 'common.base:home', '显式 icon 覆盖固定图标')
  assert.equal(customContent.iconColor, undefined, '自定义 icon 不套语义色，也就没有圆环')
  closeTop(true)
  await custom
})

test('对话框载荷带齐三形态、位置、宽度与头部配置', async () => {
  resetKitForTests()
  mountAll()
  const badge = { content: { kind: 'icon', name: 'common.base:home' } }
  const headerImage = { src: 'https://example.com/banner.png', width: 200 }
  const offsets = { top: 1, right: 2, bottom: 3, left: 4 }
  const pending = confirm('说明正文', {
    title: '标题', icon: 'common.base:info', note: '备注',
    layout: 'joined', position: 'bottom', width: 280,
    closeable: true, maskClosable: true,
    badge, headerImage, offsets, lockExceptions: ['cancel'],
    confirmText: '继续', cancelText: '返回',
  })
  const payload = overlayState().overlays.getSnapshot()[0].payload
  assert.deepEqual(payload.content, {
    variant: 'icon', title: '标题', description: '说明正文', note: '备注', icon: 'common.base:info',
  })
  assert.deepEqual(payload.actions.map((action) => [action.key, action.text]), [['cancel', '返回'], ['confirm', '继续']])
  assert.equal(payload.layout, 'joined')
  assert.equal(payload.position, 'bottom')
  assert.equal(payload.width, 280)
  assert.equal(payload.closeable, true)
  assert.equal(payload.maskClosable, true)
  assert.deepEqual(payload.badge, badge)
  assert.deepEqual(payload.headerImage, headerImage)
  assert.deepEqual(payload.offsets, offsets)
  assert.deepEqual(payload.lockExceptions, ['cancel'])
  resetKitForTests()
  assert.equal(await pending, false)
})

test('resetUIForTests settle 挂起的对话框：confirm 解析 false、alert 解析 undefined', async () => {
  resetKitForTests()
  mountAll()
  const yes = confirm('等确认')
  const notice = alert('等提示')
  resetKitForTests()
  assert.equal(await yes, false)
  assert.equal(await notice, undefined)
})

test('Button 的忙碌上报在成功与失败两条路径成对', () => {
  const source = read('../src/button/Button.tsx')
  assert.match(source, /onBusyChange\?\.\(value\)/)
  assert.equal((source.match(/settleBusy\(false\)/g) ?? []).length, 2, '成功 / 失败都要解锁并上报')
  assert.match(source, /if \(disabled \|\| loading \|\| inFlight\.current \|\| gate\.locked\) return/, '点击短路走统一闸门裁决')
  assert.match(source, /useGate\(lockKey\)/, 'Button 从统一协议接入闸门，不自建第二套判定')
  assert.doesNotMatch(source, /isPopupLockExempt|usePopupLock|lockedByPopup/, '不再散写闸门判定')
})

test('resetUIForTests 清空栈、loading 与挂载标记', () => {
  mountAll()
  beginLoading()
  confirm('y').catch(() => {})
  resetKitForTests()
  assert.equal(allMounted(), false)
  assert.equal(overlayState().overlays.getSnapshot().length, 0)
  assert.equal(sharedLoadingSlot().getSnapshot().active, false)
})

test('组件出口与样式实体齐全：每个组件目录都有入口与自带样式，产物只指向 peer 不打包平台包', () => {
  const components = [
    'badge', 'button', 'card', 'cell', 'content-popup', 'dialog', 'divider', 'drawer',
    'dropdown', 'close-glyph', 'floating-action', 'icon', 'image-popup', 'kit-page', 'loading', 'nav-bar',
    'overlay', 'popup', 'segmented', 'switch', 'tag', 'toast',
  ]
  for (const name of components) {
    assert.equal(exists(`../dist/${name}/index.js`), true, `${name} 缺组件出口`)
    assert.equal(exists(`../dist/${name}/style/index.css`), true, `${name} 缺自带样式`)
  }
  const host = read('../dist/dialog/DialogHost.js')
  assert.match(host, /from ["']react\/jsx-runtime["']/)
  assert.match(host, /@tarojs\/components/)
  const entry = read('../dist/dialog/index.js')
  assert.doesNotMatch(entry, /react\/jsx-runtime|@tarojs\/components/)
})

test('B 方案：组件 .d.ts 返回宿主可解析的 JSX.Element，不再退化为 unknown', () => {
  const decl = read('../dist/dialog/DialogHost.d.ts')
  assert.match(decl, /JSX\.Element/)
  assert.doesNotMatch(decl, /\): unknown/)
})

test('B 方案：宿主真类型环境下组件 .d.ts 可直接作为 JSX 组件使用', () => {
  const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const probe = resolve(root, 'src/__probe.tsx')
  const source = `import { DialogHost } from ${JSON.stringify(resolve(root, 'dist/dialog/DialogHost'))};\nexport const element = <DialogHost />;\n`
  const options = { ...parsed.options, noEmit: true }
  const host = ts.createCompilerHost(options)
  const original = host.getSourceFile.bind(host)
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) =>
    file === probe
      ? ts.createSourceFile(file, source, languageVersion, true, ts.ScriptKind.TSX)
      : original(file, languageVersion, onError, shouldCreateNewSourceFile)
  host.fileExists = (file) => file === probe || ts.sys.fileExists(file)
  host.readFile = (file) => (file === probe ? source : ts.sys.readFile(file))
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([probe], options, host))
  assert.deepEqual(
    diagnostics.map((item) => ts.flattenDiagnosticMessageText(item.messageText, ' ')),
    [],
  )
})

test('样式只写 var(--mptk-*)，不硬编码颜色值', () => {
  for (const name of [
    'badge', 'button', 'card', 'cell', 'content-popup', 'dialog', 'divider', 'drawer',
    'dropdown', 'close-glyph', 'floating-action', 'icon', 'image-popup', 'kit-page', 'loading', 'nav-bar',
    'overlay', 'popup', 'segmented', 'switch', 'tag', 'toast',
  ]) {
    const css = read(`../dist/${name}/style/index.css`)
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${name} 样式写死了颜色`)
    assert.doesNotMatch(css, /--mp-/, `${name} 样式用了旧变量前缀`)
  }
})

test('演示站菜单：ready 必指真实展示页，planned 不绑跳转，条目 id 唯一', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const { menu, catalogPages, appPages } = mod.exports

  assert.ok(Array.isArray(menu) && menu.length === 9, '菜单必须是固定九组')
  assert.equal(menu[0].id, 'foundations', '首组必须是基础规范')
  assert.equal(menu[0].title, '基础规范')
  const expectedExamples = { 'design-foundation': 3, sizing: 5 }
  for (const [id, count] of Object.entries(expectedExamples)) {
    const entry = menu[0].entries.find((item) => item.id === id)
    assert.equal(entry?.status, 'ready', `基础规范缺可点条目：${id}`)
    assert.equal(entry?.pageId, id, `基础规范条目没指向自己的展示页：${id}`)
    const page = catalogPages.find((item) => item.id === id)
    assert.ok(page, `缺独立展示页：${id}`)
    assert.equal(page.path, `pages/${id}/index`, `${id} 页路径必须与页 id 一致`)
    assert.equal(page.examples.length, count, `${id} 页必须有自己的 ${count} 块内容`)
  }
  assert.equal(
    catalogPages.find((item) => item.id === 'foundations'), undefined,
    '设计基础与尺寸不许并回同一个展示页',
  )
  const capability = menu.find((group) => group.id === 'capability')
  assert.deepEqual(
    capability.entries.map((entry) => entry.label).slice(0, 2),
    ['初始化配置', '运行时底座'],
    '基础能力组前两项菜单名与顺序不变',
  )
  const foundation = catalogPages.find((item) => item.id === 'foundation')
  assert.deepEqual(
    foundation.examples.map((example) => example.id), ['setup', 'init-options'],
    '初始化配置页两张卡：四处配置总览 + createKitApp 配置',
  )
  assert.equal(foundation.examples[0].title, '初始化配置事项', '第一张卡讲四处接入位置')
  assert.equal(foundation.examples[1].title, 'createKitApp 配置', '第二张卡讲 createKitApp 参数明细')
  const runtime = catalogPages.find((item) => item.id === 'runtime')
  assert.deepEqual(
    runtime.examples.map((example) => example.id), ['storage', 'state-base', 'cap-theme'],
    '运行时底座页只留存储/状态/主题三块，空泛的平台底座块已删',
  )
  assert.equal(
    runtime.examples.find((example) => example.id === 'cap-theme').title, '主题模式 API',
    '运行时主题块要明确是 API，不再叫含混的「主题设置」',
  )
  const foundationSource = read('../demo/src/pages/foundation/index.tsx')
  for (const file of ['config/index.js', 'kit.config.mjs', 'app.config.ts', 'app.tsx']) {
    assert.ok(foundationSource.includes(file), `四处配置缺文件：${file}`)
  }
  for (const opt of ['theme', 'commandHosts', 'startup', 'share', 'navBar', 'behaviors', 'onLifecycleStop']) {
    assert.match(foundationSource, new RegExp(`title="${opt}"`), `createKitApp 缺选项：${opt}`)
  }
  for (const dead of ['hostConfig', 'faces', 'core', 'storage', 'hosts']) {
    assert.doesNotMatch(foundationSource, new RegExp(`title="${dead}"`), `旧选项 ${dead} 已移除，不该再展示`)
  }
  for (const group of ['基础配置', '应用启动', 'withXxx']) {
    const count = (foundationSource.match(new RegExp(`mptk-card__title">${group}<`, 'g')) ?? []).length
    assert.equal(count, 1, `createKitApp 分组应恰好一组：${group}`)
  }
  assert.equal([...foundationSource.matchAll(/<Cell[\s>]/g)].length, 11, '四处配置 4 行 + createKitApp 7 行，共 11 行')
  assert.equal([...foundationSource.matchAll(/title="/g)].length, 11, '每行一标题')
  assert.equal([...foundationSource.matchAll(/value="/g)].length, 11, '每行一说明')
  assert.equal([...foundationSource.matchAll(/isLink onClick=\{\(\) => open\('/g)].length, 4, 'share / navBar / onLifecycleStop / startup 各带向右箭头可跳专门页')
  assert.match(foundationSource, /open\('lifecycle-base'\)/, 'share 与 onLifecycleStop 详细跳到页面与子组件基类页')
  assert.match(foundationSource, /open\('startup'\)/, 'startup 详细跳到专门的应用启动页')
  assert.match(foundationSource, /open\('navigation'\)/, 'navBar 详细跳到专门的导航栏页')
  assert.doesNotMatch(foundationSource, /不开分享|不传用默认|默认空/, '不写过程口水话')
  const themeSource = read('../demo/src/pages/theme-config/index.tsx')
  assert.match(themeSource, /编译期三选一/, '主题配置页明确编译期出口，运行时切换 API 归运行时底座页')
  const pageIds = new Set(catalogPages.map((page) => page.id))
  const ids = new Set()
  let ready = 0
  let planned = 0
  for (const group of menu) {
    assert.ok(group.entries.length > 0, `分组 ${group.id} 不能为空`)
    for (const entry of group.entries) {
      assert.equal(ids.has(entry.id), false, `条目 id 重复：${entry.id}`)
      ids.add(entry.id)
      if (entry.status === 'ready') {
        ready += 1
        assert.ok(entry.pageId, `ready 条目必须带 pageId：${entry.id}`)
        assert.equal(pageIds.has(entry.pageId), true, `ready 条目指向不存在的页：${entry.id}`)
      } else {
        assert.equal(entry.status, 'planned', `未知状态：${entry.id}`)
        assert.equal(entry.pageId, undefined, `planned 条目不应绑跳转：${entry.id}`)
        planned += 1
      }
    }
  }
  assert.ok(ready > 0 && planned > 0, '菜单必须同时包含 ready 与 planned')
  assert.equal(appPages.length, catalogPages.length + 1, '路由必须是索引页 + 全部展示页')
})

test('菜单保留原文，页面标题只取唯一 ready 入口的菜单文字', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const { menu, catalogPages, pageTitleOf } = mod.exports
  const ready = menu.flatMap((group) => group.entries).filter((item) => item.status === 'ready')
  for (const page of catalogPages) {
    const owners = ready.filter((item) => item.pageId === page.id)
    assert.equal(owners.length, 1, `${page.id} 应有且仅有一个 ready 入口`)
    assert.equal(pageTitleOf(page.id), owners[0].label, `${page.id} 打开后的标题与菜单文字不一致`)
  }
  assert.throws(() => pageTitleOf('missing-page'), /应有且仅有一个 ready 菜单入口/, '缺入口不能回落到占位标题')
})

test('cell 组件级出口与样式出口齐全，出口同时导出 Cell 与 CellGroup', () => {
  for (const name of ['index.js', 'index.cjs', 'index.d.ts']) {
    assert.ok(exists(`../dist/cell/${name}`), `cell 组件级出口缺 ${name}`)
  }
  assert.ok(exists('../dist/cell/style/index.css'), 'cell 组件级样式出口缺失')
  const barrel = read('../dist/cell/index.js')
  assert.match(barrel, /Cell/)
  assert.match(barrel, /CellGroup/)
  const css = read('../dist/cell/style/index.css')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(css, /--mp-/)
  assert.doesNotMatch(css, /:last-child/, '分隔线不能依赖结构伪类')
  for (const name of [
    'mptk-cell-group--divider-inset',
    'mptk-cell-group--divider-flush',
    'mptk-cell-group__border',
    'mptk-cell--center',
    'mptk-cell--top',
    'mptk-cell--clickable',
    'mptk-cell__divider',
    'mptk-cell__arrow',
    'mptk-cell__right-icon',
    'mptk-cell--value-sm',
  ]) {
    assert.ok(css.includes(`.${name}`), `样式缺 .${name}`)
  }
  assert.match(css, /background-color:\s*var\(--mptk-border\)/)
  const cellSource = read('../dist/cell/Cell.js')
  assert.match(cellSource, /state\.clickable/, '点击态必须真的接到 View 的 onClick')
  assert.doesNotMatch(cellSource, /state\.divider/, 'Cell 不再自己画线')
  assert.match(read('../dist/cell/CellGroup.js'), /mptk-cell__divider/, '行间线由 CellGroup 插在相邻行之间')
  const groupSource = read('../dist/cell/CellGroup.js')
  assert.match(groupSource, /Children\.toArray\(/, 'CellGroup 必须摊平顶层行序列')
  assert.doesNotMatch(groupSource, /cloneElement\(/, 'CellGroup 不再 clone 子格，线由相邻行之间插入')
})

test('cell 三轴状态：点击态由 onClick 派生、isLink 纯视觉、disabled 短路', () => {
  assert.equal(cellState.resolveCellState({}).clickable, false)
  assert.equal(cellState.resolveCellState({ isLink: true }).clickable, false, 'isLink 只管箭头')
  const active = cellState.resolveCellState({ onClick: () => {} })
  assert.equal(active.clickable, true)
  assert.equal(active.hoverClassName, 'mptk-cell--clickable')
  const disabled = cellState.resolveCellState({ onClick: () => {}, disabled: true })
  assert.equal(disabled.clickable, false)
  assert.equal(disabled.hoverClassName, 'none')
  assert.match(disabled.className, /mptk-cell--disabled/)
  assert.equal(cellState.resolveCellState({}).arrowClassName, 'mptk-cell__arrow mptk-cell__arrow--right')
  assert.equal(
    cellState.resolveCellState({ arrowDirection: 'down' }).arrowClassName,
    'mptk-cell__arrow mptk-cell__arrow--down',
  )
  assert.doesNotMatch(cellState.resolveCellState({}).className, /mptk-cell--divider/, 'Cell 不再画线，也不带线类')
  const shaped = cellState.resolveCellState({ center: true, size: 'large' })
  assert.match(shaped.className, /mptk-cell--center/)
  assert.match(shaped.className, /mptk-cell--large/)
  const top = cellState.resolveCellState({ center: false })
  assert.match(top.className, /mptk-cell--top/, 'center={false} 派生顶部对齐修饰类')
  assert.doesNotMatch(top.className, /mptk-cell--center/)
  assert.doesNotMatch(cellState.resolveCellState({}).className, /mptk-cell--top/, '不传 center 时不应顶部对齐')
  assert.equal(cellState.resolveCellState({}).valueClassName, 'mptk-cell__value', '右侧值只带基础类，档位在行根')
  assert.equal(cellState.resolveCellState({ valueSize: 'xs' }).valueClassName, 'mptk-cell__value')
  assert.equal(cellState.resolveCellState({ valueSize: 'sm' }).valueClassName, 'mptk-cell__value')
  assert.doesNotMatch(cellState.resolveCellState({}).className, /mptk-cell--value-sm/)
  assert.match(cellState.resolveCellState({ valueSize: 'sm' }).className, /mptk-cell--value-sm/, '放大档挂在行根，整组右侧内容一起生效')
})

test('cell 右侧值 / extra 共用一档，rightIcon / arrow 独立固定正方形居中槽位', () => {
  const css = read('../dist/cell/style/index.css')
  const root = css.match(/(?:^|\n)\.mptk-cell\s*\{([^}]*)\}/m)
  assert.ok(root, '缺 .mptk-cell 基础规则')
  assert.match(root[1], /--mptk-c-cell-trailing-color:\s*var\(--mptk-fg-2\)/, '右侧内容默认取说明性文字色')
  assert.match(root[1], /--mptk-c-cell-trailing-font:\s*var\(--mptk-font-xs\)/, '右侧内容默认与 label 同档')
  assert.match(root[1], /--mptk-c-cell-trailing-line:\s*var\(--mptk-line-xs\)/, '行高同档')
  const shared = css.match(/\.mptk-cell__value,\s*\.mptk-cell__extra\s*\{([^}]*)\}/m)
  assert.ok(shared, '值 / extra 必须共用一档规则，不许某一位漏设')
  assert.match(shared[1], /color:\s*var\(--mptk-c-cell-trailing-color\)/)
  assert.match(shared[1], /font-size:\s*var\(--mptk-c-cell-trailing-font\)/)
  assert.match(shared[1], /line-height:\s*var\(--mptk-c-cell-trailing-line\)/)
  const rightSlot = css.match(/\.mptk-cell__right-icon,\s*\.mptk-cell__arrow\s*\{([^}]*)\}/m)
  assert.ok(rightSlot, 'rightIcon 与默认箭头必须共用独立居中槽位规则')
  assert.match(rightSlot[1], /color:\s*var\(--mptk-c-cell-right-icon-color\)/)
  assert.match(rightSlot[1], /font-size:\s*var\(--mptk-font-4xs\)/)
  assert.match(rightSlot[1], /width:\s*var\(--mptk-font-3xs\)/)
  assert.match(rightSlot[1], /height:\s*var\(--mptk-font-3xs\)/)
  assert.match(rightSlot[1], /justify-content:\s*center/)
  assert.match(rightSlot[1], /margin-left:\s*var\(--mptk-space-1\)/)
  const cellSource = read('../dist/cell/Cell.js')
  assert.match(cellSource, /common\.base:move-/, 'isLink 默认箭头改用内置 Icon')
  const value = css.match(/(?:^|\n)\.mptk-cell__value\s*\{([^}]*)\}/m)
  assert.ok(value, '缺 .mptk-cell__value 规则')
  assert.match(value[1], /display:\s*flex/, '右侧值要用 flex 定位，text-align 管不到块级插槽')
  assert.match(value[1], /justify-content:\s*flex-end/, '插槽内容（含段控件）也要贴右，和箭头前的文字同一口径')
  const sm = css.match(/(?:^|\n)\.mptk-cell--value-sm\s*\{([^}]*)\}/m)
  assert.ok(sm, '缺 .mptk-cell--value-sm 规则')
  assert.match(sm[1], /--mptk-c-cell-trailing-font:\s*var\(--mptk-font-sm\)/, 'sm 档整组取标题字号')
  assert.match(sm[1], /--mptk-c-cell-trailing-line:\s*var\(--mptk-line-sm\)/, 'sm 档行高同档')
})

test('cell 垂直对齐两态：根容器统一驱动，装饰位不各自写 align-self', () => {
  const css = read('../dist/cell/style/index.css')
  const root = css.match(/(?:^|\n)\.mptk-cell\s*\{([^}]*)\}/m)
  assert.ok(root, '缺 .mptk-cell 基础规则')
  assert.match(root[1], /align-items:\s*center/, '默认必须垂直居中')
  const top = css.match(/(?:^|\n)\.mptk-cell--top\s*\{([^}]*)\}/m)
  assert.ok(top, '缺 .mptk-cell--top 规则')
  assert.match(top[1], /align-items:\s*flex-start/, '顶部对齐必须真的改 align-items')
  const center = css.match(/(?:^|\n)\.mptk-cell--center\s*\{([^}]*)\}/m)
  assert.ok(center, '缺 .mptk-cell--center 规则')
  assert.match(center[1], /align-items:\s*center/)
  for (const name of ['mptk-cell__extra', 'mptk-cell__right-icon', 'mptk-cell__arrow']) {
    const rule = css.match(new RegExp(`(?:^|\\n)\\.${name}[\\s,{][^{]*\\{([^}]*)\\}`))
    assert.ok(rule, `缺 .${name} 规则`)
    assert.doesNotMatch(rule[1], /align-self/, `${name} 不许写死 align-self，否则整行对齐会被局部覆盖`)
  }
})

test('cell 分组形态：容器画线，行间线内缩是唯一档位开关', () => {
  const base = cellState.resolveCellGroupState({})
  assert.match(base.className, /mptk-cell-group--divider-inset/, '行间线内缩默认开，要派生可见类名')
  assert.equal(base.outerBorder, true)
  assert.equal(base.borderTop, true)
  assert.equal(base.borderBottom, true)
  // border 四档：默认 both 保形，none 关两条，top/bottom 只留单边。
  assert.deepEqual(
    ['none', 'top', 'bottom', 'both'].map((border) => {
      const s = cellState.resolveCellGroupState({ border })
      return [s.outerBorder, s.borderTop, s.borderBottom]
    }),
    [
      [false, false, false],
      [true, true, false],
      [true, false, true],
      [true, true, true],
    ],
  )
  assert.match(cellState.resolveCellGroupState({ dividerTone: 'match' }).className, /mptk-cell-group--divider-match/)
  assert.doesNotMatch(cellState.resolveCellGroupState({ dividerTone: 'soft' }).className, /--divider-match/)
  assert.match(cellState.resolveCellGroupState({ dividerInset: true }).className, /mptk-cell-group--divider-inset/)
  assert.match(cellState.resolveCellGroupState({ dividerInset: false }).className, /mptk-cell-group--divider-flush/, '显式关内缩切通底类名')
  assert.doesNotMatch(cellState.resolveCellGroupState({ dividerInset: false }).className, /--divider-inset/)
  assert.doesNotMatch(cellState.resolveCellState({}).className, /mptk-cell--divider/, 'Cell 不画线')
})

test('cell 契约在宿主真类型环境下可作为 JSX 组件使用', () => {
  const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const probe = resolve(root, 'src/__probe-cell.tsx')
  const entry = JSON.stringify(resolve(root, 'dist/cell/index'))
  const source = `import { Cell, CellGroup } from ${entry};
import type { CellProps, CellGroupProps, CellSize, CellArrowDirection, CellDividerTone } from ${entry};
const size: CellSize = 'large';
const direction: CellArrowDirection = 'down';
const tone: CellDividerTone = 'match';
const cellProps: CellProps = { title: '单元格' };
const groupProps: CellGroupProps = { dividerTone: tone, dividerInset: false };
export const element = (
  <CellGroup {...groupProps} title="分组">
    <Cell {...cellProps} label="描述" value="内容" icon="图标" rightIcon="右图标" extra="额外" center size={size} isLink arrowDirection={direction} disabled onClick={() => {}} className="x">自定义值</Cell>
    <CellGroup title="第二组"><Cell title="独立" center={false} /></CellGroup>
  </CellGroup>
);
`
  const options = { ...parsed.options, noEmit: true }
  const host = ts.createCompilerHost(options)
  const original = host.getSourceFile.bind(host)
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) =>
    file === probe
      ? ts.createSourceFile(file, source, languageVersion, true, ts.ScriptKind.TSX)
      : original(file, languageVersion, onError, shouldCreateNewSourceFile)
  host.fileExists = (file) => file === probe || ts.sys.fileExists(file)
  host.readFile = (file) => (file === probe ? source : ts.sys.readFile(file))
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([probe], options, host))
  assert.deepEqual(
    diagnostics.map((item) => ts.flattenDiagnosticMessageText(item.messageText, ' ')),
    [],
  )
})

test('cell 菜单翻 ready，展示页覆盖 Vant Weapp 全部形态', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const { menu, catalogPages } = mod.exports
  const cell = menu.flatMap((group) => group.entries).find((entry) => entry.id === 'cell')
  assert.equal(cell.status, 'ready')
  assert.equal(cell.pageId, 'display')
  const display = catalogPages.find((page) => page.id === 'display')
  const expected = [
    'cell-anatomy',
    'cell-types',
    'cell-arrow',
    'cell-size-state',
    'cell-divider',
    'cell-in-card',
  ]
  const page = read('../demo/src/pages/display/index.tsx')
  for (const id of expected) {
    assert.ok(display.examples.some((example) => example.id === id), `catalog 缺示例 ${id}`)
    assert.ok(page.includes(`id === '${id}'`), `展示页缺 ${id} 的渲染分支`)
  }
  const home = read('../demo/src/pages/index/index.tsx')
  assert.match(home, /CellGroup/, '首页必须用 CellGroup')
  assert.match(home, /from 'mp-taro-kit\/cell'/, '首页应从 cell 细路径引组件')
  assert.doesNotMatch(home, /import 'mp-taro-kit\/ui\/[^']*\/style'/, '首页不应再手动引组件样式')
})

test('Cell 展示页只放 Cell，Badge / Divider 各占一页，外框与分隔线分档且可覆盖', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const { menu, catalogPages } = mod.exports
  const entries = menu.flatMap((group) => group.entries)
  const pageIds = new Set(catalogPages.map((page) => page.id))
  const targets = []
  for (const id of ['cell', 'badge', 'divider']) {
    const entry = entries.find((item) => item.id === id)
    assert.equal(entry?.status, 'ready', `${id} 菜单必须是 ready`)
    assert.ok(pageIds.has(entry.pageId), `${id} 菜单没指向真实展示页`)
    targets.push(entry.pageId)
  }
  assert.equal(new Set(targets).size, 3, 'Cell / Badge / Divider 三条菜单不许指向同一页')

  const display = catalogPages.find((page) => page.id === 'display')
  assert.ok(display.examples.length > 0, 'Cell 展示页不能没有示例')
  assert.ok(display.examples.every((example) => example.id.startsWith('cell-')), 'Cell 展示页不许混入非 Cell 示例')
  const displayPage = read('../demo/src/pages/display/index.tsx')
  assert.doesNotMatch(displayPage, /id === 'badge'|id === 'divider'/, 'Cell 展示页不许再渲染 Badge / Divider')

  for (const [id, component] of [['badge', 'Badge'], ['divider', 'Divider'], ['tag', 'Tag']]) {
    const page = read(`../demo/src/pages/${id}/index.tsx`)
    assert.match(page, new RegExp(`<${component}[\\s>]`), `${id} 页缺 ${component}`)
    assert.match(page, new RegExp(`pageId="${id}"`), `${id} 页没接自己的 catalog 页`)
    assert.ok(exists(`../demo/src/pages/${id}/index.config.ts`), `${id} 页缺 disableScroll 配置`)
    const entry = catalogPages.find((item) => item.id === id)
    assert.ok(entry.examples.some((example) => example.id === id), `${id} 页缺自己的示例块`)
  }

  const badgeIds = ['badge', 'badge-max', 'badge-color', 'badge-standalone', 'badge-dot-size']
  const badgeEntry = catalogPages.find((item) => item.id === 'badge')
  const badgePage = read('../demo/src/pages/badge/index.tsx')
  for (const id of badgeIds) {
    assert.ok(badgeEntry.examples.some((example) => example.id === id), `badge 页缺示例块 ${id}`)
    assert.ok(badgePage.includes(`id === '${id}'`), `badge 页缺 ${id} 渲染分支`)
  }
  assert.equal((badgePage.match(/id === '/g) ?? []).length, badgeIds.length, 'badge 页分支数与 catalog 不一致')
  assert.match(badgePage, /max=\{99\}/, '最大值示例必须传 max')
  assert.match(badgePage, /color="var\(--mptk-/, '换色示例必须传 color')
  assert.match(badgePage, /dotSize=\{14\}/, '红点尺寸示例必须给出 750 稿数字 14')
  assert.match(badgePage, /dotSize=\{size\}/, '红点尺寸示例必须遍历尺寸档')

  const badgeCss = read('../dist/badge/style/index.css')
  assert.match(badgeCss, /\.mptk-badge\s*\{[^}]*display:\s*inline-block/, '角标根要用 inline-block 收缩包裹被标记物')
  assert.match(
    badgeCss,
    /\.mptk-badge__dot\s*\{[^}]*width:\s*var\(--mptk-c-badge-dot-md\);\s*height:\s*var\(--mptk-c-badge-dot-md\)/,
    '红点默认直径走 md 档变量，与既有 16px 一致',
  )
  const badgeTokens = read('../dist/theme/auto.css')
  for (const [tier, value] of [['xs', '12px'], ['sm', '14px'], ['md', 'var(--mptk-space-2)'], ['lg', '18px']]) {
    assert.ok(badgeTokens.includes(`--mptk-c-badge-dot-${tier}: ${value};`), `缺红点 ${tier} 档令牌`)
  }
  const markRule = badgeCss.match(/\.mptk-badge__dot,\s*\.mptk-badge__count\s*\{([^}]*)\}/)
  assert.ok(markRule, '缺角标定位规则')
  assert.match(markRule[1], /transform:\s*translate\(var\(--mptk-s-half\),\s*var\(--mptk-s-half-neg\)\)/, '角标必须压在右上角并外探半个身位')
  assert.doesNotMatch(markRule[1], /z-index/, '角标不参与层级比较，横排遮挡由调用方间距解决')
  assert.match(
    badgeCss,
    /\.mptk-badge__count\s*\{[^}]*border:\s*var\(--mptk-c-border-w\)\s+solid\s+var\(--mptk-surface-2\)/,
    '数字胶囊描边取页面底色，与 Vant 的 badge-border 同口径',
  )
  assert.match(
    badgeCss,
    /\.mptk-badge__count\s*\{[^}]*font-size:\s*var\(--mptk-font-3xs\)/,
    '数字胶囊用 10px 超小档，与 16px 高配对',
  )
  const standaloneRule = badgeCss.match(/\.mptk-badge--standalone\.mptk-badge__dot,\s*\.mptk-badge--standalone\.mptk-badge__count\s*\{([^}]*)\}/)
  assert.ok(standaloneRule, '独立展示缺复位规则')
  assert.match(standaloneRule[1], /transform:\s*none/, '独立展示要撤掉压角偏移')

  const badgeDemoStyle = read('../demo/src/app.scss')
  assert.match(badgeDemoStyle, /\.demo-badge-swatch\s*\{[^}]*margin:\s*var\(--mptk-s-zero\)/, '被标记物的外边距必须清零，否则会撑大 Badge 根把角标推离主体')
  assert.match(badgePage, /className="demo-badge-item"/, '横排间距要挂在 Badge 根外层')

  // 每个展示页都要接自己的页面配置：缺 disableScroll，Skyline 下整页就能跟着手指滚。
  for (const page of catalogPages) {
    assert.ok(exists(`../demo/src/pages/${page.id}/index.config.ts`), `${page.id} 页缺 disableScroll 配置`)
  }

  const dividerCss = read('../dist/divider/style/index.css')
  assert.match(dividerCss, /\.mptk-divider--text\s*\{[^}]*background-color:\s*var\(--mptk-s-transparent\)/, '带文字的分隔线要横排')
  assert.match(dividerCss, /\.mptk-divider__text\s*\{[^}]*padding-left:\s*var\(--mptk-c-divider-content-gap\)/, '文字间距走语义变量')
  assert.match(read('../demo/src/pages/divider/index.tsx'), /contentPosition="left"/, 'divider 页缺带文字形态示例')

  const css = read('../dist/cell/style/index.css')
  assert.doesNotMatch(css, /--mptk-border-faint/, '外框不许取 faint 档')
  assert.doesNotMatch(css, /mptk-cell-group__title-divider/, '组标题下不再画分隔线，标题块与列表直接相邻')
  assert.doesNotMatch(css, /mptk-cell-group--inset|mptk-cell-group--frameless|--in-card|--edge-content/, '旧形态与上下文类名已删干净')
  assert.doesNotMatch(
    css,
    /\.mptk-cell-group__border\s*\{[^}]*position:/,
    '上下外框线不许绝对定位',
  )
  const border = css.match(/(?:^|\n)\.mptk-cell-group__border\s*\{([^}]*)\}/m)
  assert.ok(border, '缺组级外框样式')
  assert.match(border[1], /height:\s*var\(--mptk-block-edge-w\)/, '组级外框宽度走通用变量，卡片内归零')
  const divider = css.match(/(?:^|\n)\.mptk-cell__divider\s*\{([^}]*)\}/m)
  assert.ok(divider, '缺分隔线样式')
  assert.match(resolveCssVars(divider[1]), /height:\s*2px/, '分隔线宽度要与外框一致（750 稿 2px）')
  assert.match(divider[1], /background-color:\s*var\(--mptk-c-cell-divider\)/, '组内分隔线走语义变量')
  const insetDivider = /\.mptk-cell-group--divider-inset \.mptk-cell__divider\s*\{([^}]*)\}/.exec(css)
  assert.ok(insetDivider, '缺默认内缩档样式')
  assert.match(insetDivider[1], /margin-left:\s*var\(--mptk-block-inset\)/, '默认内缩档左端点跟随通用变量')
  assert.match(insetDivider[1], /margin-right:\s*var\(--mptk-block-inset\)/, '默认内缩档右端点跟随通用变量')
  assert.doesNotMatch(divider[1], /position:/, '行间线是流内元素')
  assert.match(css, /\.mptk-cell-group--divider-match\s*\{[^}]*--mptk-c-cell-divider:\s*var\(--mptk-border\)/, 'match 档要把内线切回外框色')
  assert.match(
    resolveCssVars(css),
    /\.mptk-cell-group--divider-flush \.mptk-cell__divider\s*\{[^}]*margin-left:\s*0[^}]*margin-right:\s*0/,
    'dividerInset=false：行线通到容器边',
  )
  assert.match(
    css,
    /\.mptk-cell\s*\{[^}]*padding-left:\s*var\(--mptk-block-inset\)/,
    '行内缩走通用变量，卡片内自动切档',
  )

  /* 组自成一块：独立使用时组根铺一级面，页面底色透不进来；卡片 / 弹窗把
     --mptk-c-cell-group-bg 覆盖成透明，透出环境面。组体与行始终透明，面只在组根上。 */
  const group = css.match(/(?:^|\n)\.mptk-cell-group\s*\{([^}]*)\}/m)
  const body = css.match(/(?:^|\n)\.mptk-cell-group__body\s*\{([^}]*)\}/m)
  const row = css.match(/(?:^|\n)\.mptk-cell\s*\{([^}]*)\}/m)
  assert.ok(group, '缺组根样式')
  assert.ok(body, '缺组体样式')
  assert.ok(row, '缺行样式')
  assert.match(group[1], /background-color:\s*var\(--mptk-c-cell-group-bg\)/, '组根默认铺一级面')
  assert.match(body[1], /background-color:\s*var\(--mptk-s-transparent\)/, '组体透明，面只在组根')
  assert.match(row[1], /background-color:\s*var\(--mptk-s-transparent\)/, '行默认透明，不铺面')
  assert.doesNotMatch(row[1], /background-color:\s*var\(--mptk-surface/, '行不许把 surface 当默认底色')
  const cardCss = read('../dist/card/style/index.css')
  assert.match(cardCss, /--mptk-c-cell-group-bg:\s*var\(--mptk-s-transparent\)/, '卡片内组底色必须归卡面')
  const popupCss = read('../dist/popup/style/index.css')
  assert.match(popupCss, /--mptk-c-cell-group-bg:\s*var\(--mptk-s-transparent\)/, '弹窗内组底色必须归面板面')
  /* 按压走半透明叠加层，不换底色：换色会盖掉调用方给的面，反馈与真实底色脱节。 */
  const clickable = css.match(/(?:^|\n)\.mptk-cell--clickable\s*\{([^}]*)\}/m)
  assert.ok(clickable, '缺按压态样式')
  assert.match(clickable[1], /background-image:\s*linear-gradient\(var\(--mptk-c-cell-press\),\s*var\(--mptk-c-cell-press\)\)/, '按压态要叠 --mptk-c-cell-press 半透明层')
  assert.doesNotMatch(clickable[1], /background-color:/, '按压不许换底色')

  for (const mode of ['light', 'dark']) {
    const theme = read(`../dist/theme/${mode}.css`)
    const tone = theme.match(/--mptk-c-cell-divider:\s*rgba\([^)]*?,\s*([\d.]+)\)/)
    const frame = theme.match(/--mptk-border:\s*rgba\([^)]*?,\s*([\d.]+)\)/)
    const press = theme.match(/--mptk-c-cell-press:\s*rgba\([^)]*?,\s*([\d.]+)\)/)
    assert.ok(tone, `${mode} 缺 --mptk-c-cell-divider`)
    assert.ok(frame, `${mode} 缺 --mptk-border`)
    assert.ok(press, `${mode} 缺 --mptk-c-cell-press`)
    assert.ok(Number(tone[1]) < Number(frame[1]), `${mode} 组内分隔线默认必须比外框浅`)
  }

  const demoStyle = read('../demo/src/app.scss')
  assert.doesNotMatch(demoStyle, /demo-cell-divider-match/, '宿主侧覆盖类已删除，设置统一走 prop')
  assert.match(displayPage, /dividerTone="match"/, '演示站要用枚举 prop')
  assert.match(displayPage, /dividerInset=\{false\}/, '演示站要展示行线通底开关')
  assert.doesNotMatch(displayPage, /(?:\sinset\b|\sframe=|\sborder=)/, '旧形态参数不能出现在演示站')
  for (const id of ['cell-divider', 'cell-in-card']) {
    assert.ok(display.examples.some((example) => example.id === id), `演示站缺 ${id} 示例`)
  }
})

test('Cell 与 Card 展示页都六块平铺、不设分组标题', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const display = mod.exports.catalogPages.find((page) => page.id === 'display')
  assert.deepEqual(
    display.examples.map((example) => example.id),
    ['cell-anatomy', 'cell-types', 'cell-arrow', 'cell-size-state', 'cell-divider', 'cell-in-card'],
    'Cell 示例六块平铺',
  )
  assert.ok(display.examples.every((example) => example.section === undefined), 'Cell 页不设 section 分组：块标题已够分界，不再叠带横线的小字')
  for (const other of mod.exports.catalogPages.filter((page) => page.id !== 'display' && page.id !== 'card')) {
    assert.ok(other.examples.every((example) => example.section === undefined), `${other.id} 页不该被分组改动`)
  }
  const card = mod.exports.catalogPages.find((page) => page.id === 'card')
  assert.ok(card, '缺 Card 展示页')
  assert.ok(card.examples.every((example) => example.section === undefined), 'Card 页也不设 section 分组')
  const shell = read('../demo/src/components/DemoBlock.tsx')
  assert.match(shell, /Divider[^>]*contentPosition="left"/, '页壳要用带文字的分隔线渲染分组标题')
  assert.match(shell, /example\.section/, '分组标题要由 catalog 的 section 驱动')
})

test('演示站只演示形态：不渲染代码，通栏示例页裸展示', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const themeConfig = mod.exports.catalogPages.find((page) => page.id === 'theme-config')
  assert.equal(themeConfig.bare, true, '配置页必须裸展示，自己建卡')
  const display = mod.exports.catalogPages.find((page) => page.id === 'display')
  assert.equal(display.bare, true, 'Cell 页通栏裸展示：组自己铺白底，Card 只用在卡内多组那块')
  const block = read('../demo/src/components/DemoBlock.tsx')
  assert.doesNotMatch(block, /example\.usage|example\.imports/, '演示站不得再渲染代码')
})

test('演示站组件之间只留一道间距：横排右距 + 纵向容器相邻距，不用 gap', () => {
  const scss = read('../demo/src/app.scss')
  assert.match(scss, /\.demo-item\s*\{[^}]*margin-right:\s*var\(--mptk-space-2\)/, '缺 demo-item 右侧间距（space-2 = 8px）')
  assert.match(
    scss,
    /\.demo-stack > view:not\(:first-child\)/,
    '纵向间距没交给 stack，或写成 wxss 会丢的通配符',
  )
  assert.doesNotMatch(scss.replace(/\/\*[\s\S]*?\*\//g, ''), /\.demo-stack > \*/, 'wxss 会丢掉通配符选择器')
  assert.doesNotMatch(scss, /\.demo-item\s*\{[^}]*margin-bottom:/, '内容项自带垂直外边距会和卡片内边距叠成两份')
  assert.doesNotMatch(scss, /\bgap:/, '不用 gap：老 WebView 内核不支持，两端会不一致')

  for (const [file, component] of [
    ['../demo/src/pages/form/index.tsx', 'Switch'],
    ['../demo/src/pages/segmented/index.tsx', 'Segmented'],
  ]) {
    const page = read(file)
    const tags = page.match(new RegExp(`<${component}[\\s>]`, 'g')) ?? []
    const items = page.match(new RegExp(`<${component}\\s+className="demo-item"`, 'g')) ?? []
    assert.ok(tags.length > 0, `${file} 没有 ${component}`)
    assert.equal(items.length, tags.length, `${file} 里每个 ${component} 都要带 demo-item`)
  }
})

test('Loading 页无 icon 主标题，用法左右对照且代码单独成块', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const { menu, catalogPages, pageTitleOf } = mod.exports
  const loading = catalogPages.find((page) => page.id === 'loading')
  const ids = ['loader-icon', 'loading-basic']
  assert.deepEqual(loading.examples.map((example) => example.id), ids, '先加载图标，再讲 loading 用法')
  assert.deepEqual(loading.examples.map((example) => example.title), ['', 'loading'], '第一张卡不再有 icon 主标题')
  assert.equal(catalogPages.some((page) => page.id === 'feedback'), false, '独立 Loader 页已删除')
  const page = read('../demo/src/pages/loading/index.tsx')
  for (const id of ids) {
    assert.match(page, new RegExp(`id === '${id}'`), `${id} 缺渲染分支`)
  }
  assert.match(page, /xs 20px \/ sm 22px \/ md 24px \/ lg 28px \/ xl 36px/, '尺寸副标题缺五档值')
  for (const label of ['尺寸', '形态', '颜色']) {
    assert.match(page, new RegExp(`mptk-card__title">${label}`), `缺 ${label} 的 CardHead 标题`)
  }
  for (const snippet of [
    'Cell title="带文案"',
    'Cell title="仅图标"',
    'Cell title="" value={\'<Loading text="正在加载" />\'}',
    'Cell title="" value={\'<Loading text="" />\'}',
  ]) {
    assert.ok(page.includes(snippet), `缺 ${snippet}`)
  }
  assert.doesNotMatch(page, /mptk-card__title">(带文案|仅图标)/, '用法行不再用 CardHead 当标题')
  assert.doesNotMatch(page, /demo-note|demo-loader-spaced/, '代码行不用 note 标题样式，也不堆专用间距')
  assert.doesNotMatch(read('../demo/src/app.scss'), /\.demo-loader-spaced/, '专用间距类已删除')
  const ready = menu.flatMap((group) => group.entries).filter((entry) => entry.status === 'ready')
  assert.equal(ready.filter((entry) => entry.pageId === 'loading').length, 1, 'loading 页应只有一个 ready 入口')
  assert.equal(pageTitleOf('loading'), 'Loading 加载')
  assert.ok(exists('../demo/src/pages/loading/index.config.ts'), 'loading 页缺 disableScroll 配置')
})

test('演示站除尺寸示例外一律用 md 档摆，形态之间口径一致', () => {
  for (const [file, component] of [
    ['../demo/src/pages/form/index.tsx', 'Switch'],
    ['../demo/src/pages/segmented/index.tsx', 'Segmented'],
  ]) {
    const page = read(file)
    const marks = [...page.matchAll(/if \(id === '([^']+)'\) \{/g)]
    assert.ok(marks.length > 0, `${file} 没解析到示例块`)
    let sizeBlocks = 0
    for (const [index, mark] of marks.entries()) {
      if (mark[1].endsWith('-size')) {
        sizeBlocks += 1
        continue
      }
      const start = mark.index
      const end = index + 1 < marks.length ? marks[index + 1].index : page.length
      for (const tag of page.slice(start, end).match(new RegExp(`<${component}\\b[\\s\\S]*?/>`, 'g')) ?? []) {
        assert.doesNotMatch(
          tag,
          /size="(sm|lg)"/,
          `${file} 的 ${mark[1]} 里写死了档位，应该走默认档：${tag.replace(/\s+/g, ' ').slice(0, 72)}`,
        )
      }
    }
    assert.equal(sizeBlocks, 1, `${file} 必须有且只有一个尺寸示例（逐档铺开的那块）`)
  }
})

test('按压反馈不吃 Taro 的 400ms 默认：带 hoverClass 的组件都显式给 hoverStayTime', () => {
  for (const file of [
    '../src/button/Button.tsx',
    '../src/card/Card.tsx',
    '../src/cell/Cell.tsx',
  ]) {
    const src = read(file)
    assert.match(src, /hoverStayTime=\{PRESS_STAY_TIME\}/, `${file} 没给 hoverStayTime：抬手后按压态会挂 400ms`)
    assert.match(src, /PRESS_STAY_TIME/, `${file} 没接统一常量`)
  }
  const constant = Number(/PRESS_STAY_TIME = (\d+)/.exec(read('../src/utils/press.ts'))?.[1])
  assert.ok(constant > 0 && constant <= 100, `PRESS_STAY_TIME 应贴近原生 70ms，现在是 ${String(constant)}`)
})

test('演示卡片的块底只留壳内边距一份，不叠内容尾距', () => {
  const scss = read('../demo/src/app.scss')
  assert.doesNotMatch(
    scss,
    /\.demo-block:not\(\.demo-block--bare\)\s*\{[^}]*padding-bottom/,
    'demo 不该覆盖 Card 的内边距，块底交给库自己的壳',
  )
  assert.doesNotMatch(scss, /\.demo-item\s*\{[^}]*margin-bottom:/, '内容项自带尾距会和 Card padding 叠成两份')
  assert.doesNotMatch(scss, /\.demo-note\s*\{[^}]*margin-bottom:/, '说明文字的尾距会和 Card padding 叠成两份')
  assert.match(scss, /\.demo-note\s*\{[^}]*display: block/, '说明文字是 inline 时垂直 margin 不生效')

  // 这几种写法都试过，全部会在 Skyline / 小程序 wxss 下失效或跳变，别再回来。
  const rules = scss.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(rules, /calc\(0px - var\(--mptk-space-3\)\)/, '负外边距会被 Skyline 丢弃，间距反复跳')
  assert.doesNotMatch(rules, /calc\(var\(--mptk-space-3\) \* -1\)/, '禁用 calc 乘法：WebView 内核支持不一致')
  assert.doesNotMatch(rules, /\.demo-row:last-child/, '浮层挂载会让行容器失去 last-child')
  assert.doesNotMatch(rules, /\.demo-row \+ \*/, '小程序 wxss 不支持通配符选择器')
})

test('细分视觉值也走 token：下拉位移与 Segmented 内缩不写死数值', () => {
  const nav = read('../src/dropdown/style/index.scss')
  assert.doesNotMatch(nav, /translateY\(-8px\)/, '下拉起始位移写死 8px，改间距档时不会跟随')
  assert.match(nav, /translateY\(calc\(0px - var\(--mptk-space-2\)\)\)/, '下拉位移没走 --mptk-space-2')

  const seg = read('../src/segmented/Segmented.tsx')
  assert.doesNotMatch(seg, /\+\s*3px|-\s*6px/, 'Segmented 滑块内缩写死 3px / 6px，与 SCSS 各存一份')
  assert.match(seg, /calc\(\$\{span\.width\} - var\(--mptk-seg-inset\) - var\(--mptk-seg-inset\)\)/, 'Segmented 宽度没读内缩 token')
})

test('常驻浮动按钮：两层契约、组件级与子域出口、层级不写死、演示页接入', () => {
  // 组件级三件套 + 样式出口
  for (const name of ['index.js', 'index.cjs', 'index.d.ts']) {
    assert.ok(exists(`../dist/floating-action/${name}`), `floating-action 组件级出口缺 ${name}`)
  }
  assert.ok(exists('../dist/floating-action/style/index.css'), 'floating-action 组件级样式出口缺失')

  // 组件出口同时导出两层组件与类型
  const barrel = read('../dist/floating-action/index.js')
  for (const name of ['FloatingAction', 'FloatingActionGroup']) {
    assert.match(barrel, new RegExp(name), `floating-action 出口缺 ${name}`)
  }
  assert.match(read('../dist/floating-action/index.d.ts'), /FloatingActionPosition/, 'floating-action 出口缺 FloatingActionPosition 类型')

  // 两层职责：本体只做显隐，不做定位；容器做 flex 列，不渲染 Button 皮肤
  const action = read('../src/floating-action/FloatingAction.tsx')
  assert.match(action, /usePresence/, '本体缺进出场显隐')
  assert.match(action, /<Button\b/, '本体没复用核心 Button')
  assert.doesNotMatch(action, /markCardEdgeOutOfFlow|card-edge/, '本体不再声明浮层脱流')
  assert.doesNotMatch(action, /position:\s*fixed/, '本体不许自己 fixed，定位归 Group')
  assert.match(action, /export function FloatingActionGroup/, '缺列容器')
  assert.match(action, /size = 'sm'/, '默认尺寸没回归 Button 的 sm')
  assert.match(action, /type = 'default'/, '默认色不是中性灰 default，而是抢眼的品牌色')
  assert.match(action, /variant = 'outline'/, '描边默认不是带描边的 outline')
  assert.match(action, /radius = 'md'/, '圆角默认不是中号 md')
  assert.match(action, /translucent = true/, '缺半透明底默认开关')
  assert.match(action, /'bottom-right' \| 'right-middle' \| 'bottom-left' \| 'left-middle'/, '位置档不是四档')

  // 样式：层级只读 token、不写死 z；进出场节点退让命中；竖排不用 gap；半透明底覆盖实心与描边档底色
  const css = read('../dist/floating-action/style/index.css')
  assert.match(css, /\.mptk-fab-group\s*\{[^}]*position:\s*fixed/, '列容器缺 fixed 定位')
  assert.match(css, /\.mptk-fab-group\s*\{[^}]*flex-direction:\s*column/, '列容器缺竖排')
  for (const pos of ['bottom-right', 'right-middle', 'bottom-left', 'left-middle']) {
    assert.match(css, new RegExp(`\\.mptk-fab-group--${pos}\\b`), `样式缺位置档 ${pos}`)
  }
  assert.match(css, /z-index:\s*var\(--mptk-c-layer-navbar\)/, '列容器层级没走浮层链 token')
  assert.doesNotMatch(css, /z-index:\s*\d/, '层级不许写死数字')
  assert.match(css, /\.mptk-fab\s*\{[^}]*pointer-events:\s*none/, '退场期必须让出命中测试')
  assert.doesNotMatch(css, /\bgap\s*:/, '竖排不许用 gap（老 WebView 内核不支持）')
  // 贴底离边距离取最大不累加：CSS 只留呼吸档，横条真值由 JS 注入写行内覆盖。
  assert.match(css, /\.mptk-fab-group--bottom-right\s*,[\s\S]{0,80}?\{\s*bottom:\s*var\(--mptk-space-4\)/, '贴底档 CSS 该只留呼吸档')
  assert.doesNotMatch(css, /bottom:\s*calc\([^;]*env\(safe-area-inset-bottom\)\)/, '贴底档不该把呼吸与横条相加')
  assert.match(action, /resolveBottomInset\(getSafeAreaSnapshot\(\)\)/, 'FAB 贴底没读注入的横条真值算 max')
  assert.match(css, /\.mptk-fab--translucent \.mptk-btn--solid,\s*\.mptk-fab--translucent \.mptk-btn--outline\s*\{[^}]*--mptk-btn-bg:\s*var\(--mptk-c-fab-bg\)/, '半透明底没覆盖实心与描边档底色变量')
  assert.doesNotMatch(css, /--mptk-btn-border:\s*var\(--mptk-c-fab-bg\)/, '半透明不许盖掉描边变量')
  const config = read('../kit.config.mjs')
  assert.equal((config.match(/--mptk-c-fab-bg/g) || []).length, 2, '--mptk-c-fab-bg 必须明暗各配一份')
  assert.equal((config.match(/"--mptk-c-fab-bg": "var\(--mptk-default-soft\)"/g) || []).length, 2, '浮动按钮底必须跟随中性灰 default-soft，不许写死抢眼的品牌蓝')

  // 演示页：popup 式配置界面（CellGroup + Segmented）、四档、三个真实图标、点按钮不隐藏
  const page = read('../demo/src/pages/layout/index.tsx')
  for (const name of ['FloatingActionGroup', 'FloatingAction', 'CellGroup', 'Segmented']) {
    assert.match(page, new RegExp(`<${name}[\\s>]`), `演示页缺 ${name}`)
  }
  for (const icon of ['common.base:shezhi', 'common.base:xiugai']) {
    assert.ok(page.includes(icon), `演示页缺真实图标 ${icon}`)
  }
  // 回顶图标由 BackToTop 默认提供，不再在 demo 里硬写；这里只查 demo 挂了它
  assert.match(page, /<BackToTop\b/, '演示页没挂 BackToTop')
  assert.doesNotMatch(page, /onClick=\{\(\) => setVisible\(false\)\}/, '点按钮不许连带隐藏整列')
  assert.doesNotMatch(page, /<CellGroup title=/, '演示页分组标题不要')
  assert.doesNotMatch(page, /demo-note/, '演示页底部说明不要')
  for (const label of ['位置', '显隐', '大小', '描边', '圆角', '背景']) {
    assert.ok(page.includes(`title="${label}"`), `演示页缺「${label}」配置 cell`)
  }
  assert.doesNotMatch(page, /title="底色"/, '底色不让选，用默认，想换色自己传 color')
  assert.doesNotMatch(page, /ButtonType/, '演示页不该暴露 type 语义色轴')
  for (const axis of ['variant=', 'size=', 'radius=', 'translucent=']) {
    assert.ok(page.includes(axis), `演示页没透传 Button 轴 ${axis}`)
  }
  assert.match(page, /value: 'pill', label: '纯圆'/, '圆角缺纯圆档')
  assert.match(page, /value: 'xl', label: '大'/, '圆角缺大圆角档')
  assert.match(page, /value: 'md', label: '中'/, '圆角缺中圆角档')
  assert.match(page, /value: 'sm', label: '小'/, '圆角缺小档')
  assert.match(page, /useState<ButtonVariant>\('outline'\)/, '描边默认不是带描边的 outline')
  assert.match(page, /useState<ButtonRadius>\('md'\)/, '圆角默认不是中号 md')
  assert.match(page, /useState<ButtonSize>\('sm'\)/, '尺寸默认不是 sm')
  assert.match(page, /useState\(true\)/, '半透明默认没开')
  assert.match(page, /pageId="layout"/, '演示页没接自己的 catalog 页')
  assert.match(page, /floating=\{floating\}/, '演示页没把浮层挂到滚动区外')
  assert.ok(exists('../demo/src/pages/layout/index.config.ts'), 'layout 页缺 disableScroll 配置')
  const catalog = read('../demo/src/catalog.ts')
  assert.match(catalog, /id: 'layout'[\s\S]{0,80}path: 'pages\/layout\/index'/, 'catalog 缺 layout 页')
  assert.match(catalog, /id: 'layout', label: 'FloatingAction 浮动按钮', status: 'ready', pageId: 'layout'/, 'layout 菜单没翻 ready 或没改成可识别的名字')

  // 文档：API 契约已建，索引已挂
  assert.ok(exists('../docs/api/floating-action.md'), '缺 API 文档')
  assert.match(read('../docs/README.md'), /floating-action\.md/, '文档索引缺 floating-action')
})

test('自动回顶：阈值变化即重算、一次节点命令回顶、无逐帧无受控（不蹦不残影）', () => {
  // 组件出口
  const barrel = read('../dist/floating-action/index.js')
  for (const name of ['BackToTop', 'useBackToTop', 'scrollViewToTop']) {
    assert.match(barrel, new RegExp(name), `floating-action 出口缺 ${name}`)
  }
  assert.match(read('../dist/floating-action/index.d.ts'), /BackToTopProps/, 'floating-action 出口缺 BackToTopProps 类型')
  assert.match(read('../dist/floating-action/index.d.ts'), /UseBackToTopOptions/, 'floating-action 出口缺 UseBackToTopOptions 类型')
  assert.doesNotMatch(read('../dist/floating-action/index.js'), /useBackTopScroll/, '逐帧钩子 useBackTopScroll 应删除（会来回蹦）')
  assert.doesNotMatch(read('../dist/floating-action/index.js'), /BACK_TO_TOP_DURATION/, '旧导出 BACK_TO_TOP_DURATION 应删除')
  assert.match(read('../dist/floating-action/index.js'), /scrollViewToTop/, '组件级出口缺 scrollViewToTop')

  const src = read('../src/floating-action/BackToTop.tsx')
  assert.match(src, /<FloatingAction\b/, '没复用 FloatingAction 壳')
  assert.doesNotMatch(src, /from ['"].*Button/, '不许直接 import Button，要走壳')
  assert.match(src, /icon="common\.base:huidingbu"/, '回顶默认图标丢了')
  // 阈值钩子：翻转短路 + 阈值变化时用 lastTop 立即重算
  assert.match(src, /top >= visibilityHeight/, '阈值显隐判断缺失')
  assert.match(src, /visibilityHeight = 300/, '阈值默认不是 300')
  assert.match(src, /if \(next === reached\.current\) return/, '缺阈值翻转短路，会每帧 setState')
  assert.match(src, /lastTop\.current = top/, '没记录最后滚动位置')
  assert.match(src, /lastTop\.current >= visibilityHeight/, '阈值变化没用最后位置重算 —— 配置改了不生效')
  assert.match(src, /\[visibilityHeight\]/, '重算 effect 没依赖 visibilityHeight')
  // 一次命令，无逐帧无受控；瞬间档 animated:false、动画档 animated:true+duration
  assert.match(src, /function scrollViewToTop/, '缺一次回顶命令')
  assert.match(src, /duration <= 0/, '缺瞬间档分支')
  assert.match(src, /scrollTo\?\.\(\{ top: 0, animated: false \}\)/, '瞬间档没关动画 —— 安卓会照播默认动画')
  assert.match(src, /scrollTo\?\.\(\{ top: 0, animated: true, duration \}\)/, '动画档不是一次命令')
  assert.doesNotMatch(src, /setTimeout|setInterval|requestAnimationFrame/, '不许逐帧 —— 逐帧命令会让视图层来回蹦')
  assert.doesNotMatch(src, /driveTop|setDriveTop/, '不许有 driveTop state —— 受控 scrollTop 会回弹过山车')
  assert.doesNotMatch(src, /from ['"]@tarojs\/taro['"]/, '不许 import Taro')
  assert.doesNotMatch(src, /createSelectorQuery|pageScrollTo/, '不许自己查节点')
  assert.doesNotMatch(src, /onScrollTopChange/, '旧逐帧回调还在')

  // 演示页：点一次发一次命令，节点缓存，零逐帧零受控
  const page = read('../demo/src/pages/layout/index.tsx')
  assert.match(page, /<BackToTop\b/, '演示页没挂 BackToTop')
  assert.match(page, /useBackToTop\(/, '演示页没用阈值钩子')
  assert.match(page, /scrollViewToTop\(node, Number\(backDuration\)\)/, '没用一次回顶命令接时长配置')
  assert.match(page, /nodeRef\.current/, '节点没缓存')
  assert.doesNotMatch(page, /useBackTopScroll|setTimeout|animateToTop/, '演示页残留逐帧逻辑 —— 会来回蹦')
  assert.doesNotMatch(page, /scrollTop=\{/, '演示页不能把任何值绑到 scrollTop —— 会回弹过山车')
  for (const label of ['回顶阈值', '回顶动画']) {
    assert.ok(page.includes(`title="${label}"`), `演示页缺「${label}」配置 cell`)
  }
  const shell = read('../demo/src/components/DemoBlock.tsx')
  assert.doesNotMatch(shell, /scrollTop=\{scrollTop\}/, '外壳不能受控 scrollTop —— 回弹根因')
  assert.match(shell, /onScrollTop\?\.\(event\.detail\.scrollTop\)/, '外壳没只读回传滚动位置')
  assert.match(shell, /enhanced/, '滚动区没开 enhanced，节点 scrollTo 不生效')

  // 文档与索引
  const doc = read('../docs/api/back-to-top.md')
  assert.ok(exists('../docs/api/back-to-top.md'), '缺 API 文档')
  assert.match(read('../docs/README.md'), /back-to-top\.md/, '文档索引缺 back-to-top')
  assert.match(doc, /onScrollTopChange/, '文档没交代旧 API 废弃原因')
  assert.match(doc, /仅 iOS|安卓/, '文档没交代平台 scrollTo duration 的限制')
  assert.match(doc, /来回蹦|过山车/, '文档没交代逐帧方案废弃原因')
  assert.match(doc, /scrollViewToTop/, '文档示例缺一次回顶命令')
})

test('Dialog 独立展示页用 alert / confirm，并沿用 Popup 页的配置驱动写法', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)

  const page = mod.exports.catalogPages.find((item) => item.id === 'dialog')
  assert.ok(page, '缺 Dialog 独立展示页')
  assert.equal(page.path, 'pages/dialog/index')
  assert.deepEqual(page.examples.map((item) => item.id), [
    'config', 'alert', 'confirm', 'custom-actions', 'busy',
  ])
  const entries = mod.exports.menu.flatMap((group) => group.entries)
  assert.equal(entries.find((item) => item.id === 'dialog')?.pageId, 'dialog', 'Dialog 菜单没指向自己的页')
  const actionSheet = entries.find((item) => item.id === 'action-sheet')
  assert.equal(actionSheet?.status, 'planned', 'ActionSheet 仍是未实现占位')
  assert.equal(actionSheet?.pageId, undefined, 'planned 条目不应绑跳转')

  const demo = read('../demo/src/pages/dialog/index.tsx')
  assert.match(demo, /from 'mp-taro-kit\/dialog'/, 'Dialog 页没从对话框子入口引命令')
  assert.match(demo, /\balert\(/, 'Dialog 页没演 alert')
  assert.match(demo, /\bconfirm\(/, 'Dialog 页没演 confirm')
  assert.match(demo, /<CellGroup>\s*<Cell\s+title="宽度"/, '配置页应是两个无标题 Cell')
  assert.doesNotMatch(demo, /<CellGroup title="几何"|title="按钮形态"/, '配置页不该有分组标题或形态滑块')
  assert.doesNotMatch(demo, /id === 'actions'/, '合并实验已撤回，不该再有聚合示例块')
  for (const id of ['alert', 'confirm', 'custom-actions', 'busy']) {
    assert.ok(demo.includes(`id === '${id}'`), `缺独立示例分支 ${id}`)
  }
  assert.match(demo, /<DemoBlock example=\{config\}>/, '顶部配置仍单独成卡')
  assert.match(demo, /cases\.map\(\(example\) => \([\s\S]*<DemoBlock key=\{example\.id\}/, '四个示例各自独立成卡')
  assert.doesNotMatch(demo, /<Card className="demo-block">|<CardHead/, '不该再把示例合成一张多标题卡')
  assert.match(demo, /onConfirm:/, 'Dialog 页缺异步闸门演示')
  assert.match(demo, /lockExceptions:/, 'Dialog 页缺按钮例外演示')
  const widths = demo.match(/const WIDTHS = \[([\s\S]*?)\] as const/)
  assert.ok(widths, 'Dialog 页缺宽度档')
  assert.deepEqual(
    [...widths[1].matchAll(/value: '([^']+)'/g)].map((item) => item[1]),
    ['560rpx', '640rpx', '720rpx'],
    '宽度档按 560 / 640 / 720 排，640 居中',
  )
  assert.doesNotMatch(demo, /title="头部"|const HEADERS|HeaderMode|headerOptions/, '顶部配置区不该再有头部滑块')
  assert.match(demo, /popup-header-rise-up\.png/, '图片头没用上延伸示例图')
  assert.doesNotMatch(demo, /headerImage:\s*\{\s*src:\s*HEADER_IMAGE,\s*width:/, '图片头不该写死宽度，应与 Popup 一样铺满')
  assert.doesNotMatch(demo, /已关闭|Promise 解析|demo-note/, '演示站只展示效果，不展示调用结果文案')
  assert.doesNotMatch(demo, /id === 'layout'|openShape/, '不该再有独立形态示例块')
  assert.doesNotMatch(demo, /openAlert\(|openTyped\(/, 'alert 旧按钮已由配置区替代，不该残留')
  for (const type of ['success', 'error', 'warning', 'info']) {
    assert.ok(demo.includes(`value: '${type}'`), `alert 缺固定类型 ${type}`)
  }
  assert.match(demo, /title="按钮"/, '配置区缺按钮形态 cell')
  assert.match(demo, /title="内置 icon"/, '配置区缺内置 icon cell')
  assert.equal((demo.match(/title="按钮"/g) ?? []).length, 1, '配置区应抽成一份共用，不重复写三遍')
  assert.equal((demo.match(/title="内置 icon"/g) ?? []).length, 1, '内置 icon 配置应抽成一份共用')
  assert.equal((demo.match(/useState<ButtonLayout>\('spaced'\)/g) ?? []).length, 2, 'alert 与自定义按钮默认横排')
  assert.match(demo, /useState<ButtonLayout>\('joined'\)/, 'confirm 默认竖线，与库不传参口径一致')
  assert.equal((demo.match(/useState<DialogType>\('info'\)/g) ?? []).length, 3, '三块内置 icon 各自独立，默认信息')
  for (const label of ['默认', 'icon外伸', '信息头', '图片头']) {
    assert.ok(demo.includes(`>${label}</Button>`), `配置区缺 ${label} 按钮`)
  }
  assert.match(demo, /headerImage: \{ src: HEADER_IMAGE, offset: \{ top: -60 \}, naturalWidth: 1080, naturalHeight: 587 \}/, '图片头按钮该带延伸示例图与原始尺寸')
  assert.doesNotMatch(demo, /size="xs"\s+onClick=\{\(\) => open\(/, '配置区按钮走默认型号，不用 XS')
  for (const kind of ['alert', 'confirm', 'custom']) {
    assert.ok(demo.includes(`openVariant('${kind}'`), `${kind} 未接共用配置区`)
  }
  assert.match(demo, /confirmText: '完成'/, 'alert 默认样式不该有正确/不正确语义')
  assert.match(demo, /mode === 'default' \? null : \{ type \}/, '默认样式是纯标题+内容+按钮，不带图标')
  assert.doesNotMatch(demo, /layoutRow\(|openConfirm\(|openCustomActions\(/, '旧形态按钮行不该残留')
  assert.doesNotMatch(demo, /compact/, '页面按钮不该再有尺寸差异标记')
  assert.match(demo, /onClick=\{openBusy\}>异步<\/Button>/, '第一个按钮是异步')
  assert.match(demo, /onClick=\{openBusyBlock\}>异步屏蔽<\/Button>/, '第二个按钮是异步屏蔽')
  assert.match(demo, /onClick=\{openBusyExempt\}>异步例外<\/Button>/, '第三个按钮是异步例外')
  assert.equal((demo.match(/demo-item" onClick=\{openBusy/g) ?? []).length, 3, '三个异步按钮并排在同一个 demo-row')
  assert.doesNotMatch(demo, /size="xs"\s+onClick=\{openBusy/, '异步按钮走默认型号')
  assert.doesNotMatch(demo, /confirmText: '知道了'|confirmText: '继续'|cancelText: '取消'/, '演示页不该自造按钮文案，走配置默认')
  assert.match(demo, /onAction: \(\) => true/, '稍后按钮点击后应直接关闭')
  assert.doesNotMatch(demo, /title="关闭路径"|title="四向偏移"/, '关闭与偏移不该进演示配置区')
  assert.doesNotMatch(demo, /showToast/, '演示页不再依赖 Toast 命令')
  assert.match(demo, /lockExceptions: \[\]/, '异步屏蔽显式清空默认例外，连取消一起锁')
  assert.match(demo, /lockExceptions: \['later'\]/, '异步例外按 key 放行')
  assert.match(demo, /onAction: \(key\) => key === 'submit'/, '异步例外按动作 key 触发')
  assert.doesNotMatch(demo, /id === 'busy-exempt'/, '白名单例外不该单独成卡，已并入异步块')
  const catalogSource = read('../demo/src/catalog.ts')
  assert.match(catalogSource, /id: 'alert',\s*title: '提示 alert'/, 'alert 示例标题缺英文')
  assert.match(catalogSource, /id: 'confirm',\s*title: '确认 confirm'/, 'confirm 示例标题缺英文')
  const commands = read('../src/dialog/commands.ts')
  const dialogHost = read('../src/dialog/DialogHost.tsx')
  assert.match(commands, /getKitConfig\(\)\.runtime\.dialog/, '对话框默认按钮没从统一配置读取')
  assert.match(commands, /dialogConfig\.confirmText|dialogConfig\.cancelText/, '默认文案没走配置')
  assert.match(commands, /layout === 'stack' \? \[confirmAction, cancelAction\]/, '竖排没把确定排在取消上面')
  assert.match(commands, /options\.actions === undefined && kind === 'confirm' \? 'joined' : 'spaced'/, 'confirm 默认竖线、自定义按钮默认横排的口径丢了')
  assert.match(commands, /options\.actions\.map\(\(\{ key, text, color \}\)/, 'joined 档自定义按钮没过滤样式轴')
  assert.match(commands, /size: 'md'/, '对话框按钮没跟 Popup 底栏同型号 md')
  assert.match(dialogHost, /size: action\.size/, 'Dialog 按钮尺寸没透传给 ContentPopup 底栏')
  const kitConfig = read('../kit.config.mjs')
  assert.match(kitConfig, /"dialog": \{/, '统一配置缺 dialog 默认按钮段')
  assert.match(kitConfig, /"confirmText": "确定"/, '确定文案默认不是「确定」')
  assert.match(kitConfig, /"cancel": \{[\s\S]*?"variant": "soft"/, '取消按钮默认不是 Button 的 soft 浅底档')
  assert.match(demo, /variant: 'soft'/, '稍后按钮没走 soft 浅底档')
  assert.match(commands, /layout === 'joined' \? undefined : variant/, 'joined 档被配置 variant 覆盖，丢了原有 ghost 外观')
  assert.doesNotMatch(demo, /POSITIONS|setPosition|title="位置"/, '演示站只支持中部，不提供位置选择')
  assert.match(commands, /position\?: ContentPopupPosition/, 'API 仍保留 position 给需要自己折腾的调用方')
  assert.doesNotMatch(demo, /<Dialog\b/, 'Dialog 页不该再演声明式 Dialog')
  assert.equal(exists('../demo/src/pages/dialog/index.config.ts'), true, '缺新页的 disableScroll 配置')
})

test('演示站页面外壳：非 bare 页 render 不自建 Card；文档正例不回退', () => {
  const catalog = read('../demo/src/catalog.ts')
  const barePages = new Set()
  const mark = '    id: '
  let pos = catalog.indexOf(mark)
  while (pos !== -1) {
    const id = catalog.slice(pos + mark.length).split("'")[0]
    const next = catalog.indexOf(mark, pos + mark.length)
    const block = catalog.slice(pos, next === -1 ? catalog.length : next)
    if (block.includes('bare: true')) barePages.add(id)
    pos = next
  }
  assert.ok(barePages.size > 0, '必须存在 bare 页，否则本断言没有基线')
  /* 所有非 bare 展示页：render 只返回内容，壳由 DemoBlock 给。 */
  for (const id of ['design-foundation', 'sizing', 'dialog', 'popup']) {
    assert.equal(barePages.has(id), false, `${id} 应为非 bare 页`)
    const source = read(`../demo/src/pages/${id}/index.tsx`)
    assert.doesNotMatch(source, /from 'mp-taro-kit\/card'/, `${id} 页内不许自建 Card`)
    assert.doesNotMatch(source, /<CellGroup\s+inset/, `${id} 的 CellGroup 不许 inset`)
  }
  /* 两篇 API 文档的组合正例必须保留，防止文档回退成只讲契约不给写法。 */
  const cardDoc = read('../docs/api/card.md')
  const cellDoc = read('../docs/api/cell.md')
  assert.match(cardDoc, /<Card>[\s\S]*<CellGroup>[\s\S]*<\/CellGroup>[\s\S]*<\/Card>/, 'card.md 缺 Card 套 CellGroup 正例')
  assert.doesNotMatch(cardDoc, /<CellGroup inset>/, 'card.md 不留旧 inset 反例')
  assert.match(cardDoc, /没有 `inset` \/ `frame`/, 'card.md 要写清新契约')
  assert.match(cardDoc, /`border` 只管组级上下外框线/, 'card.md 要说清 border 不管卡片外观')
  assert.match(cellDoc, /<CellGroup>/, 'cell.md 要给独立列表示例')
  assert.match(cellDoc, /value.*children|children.*value/, 'cell.md 要写 value/children 互斥说明')
})

test('演示外壳不制造第二档缩进：块直挂 Card，浮层在 Card 外', () => {
  const shell = read('../demo/src/components/DemoBlock.tsx')
  assert.match(shell, /node\.type === CellGroup/, '块识别必须包含 CellGroup')
  assert.match(shell, /blocks\.push\(node\)/, '识别出的块直挂 Card')
  assert.doesNotMatch(shell, /<CardContent className="demo-block__content">\{children\}/, '不再无条件包一层 CardContent')

  for (const id of ['dialog', 'layout', 'overlay', 'popup', 'sizing', 'design-foundation']) {
    const source = read(`../demo/src/pages/${id}/index.tsx`)
    assert.doesNotMatch(source, /<View>\s*<CellGroup/, `${id} 页的 CellGroup 不许被 View 包住`)
  }
  const popup = read('../demo/src/pages/popup/index.tsx')
  assert.match(popup, /<DemoPage pageId="popup" render=\{render\}>\{overlays\}<\/DemoPage>/, '浮层必须挂在卡片外')
})

test('微信能力页只讲调用与返回值，菜单指向本页', () => {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  const { menu, catalogPages } = mod.exports

  const entry = menu.flatMap((group) => group.entries).find((item) => item.id === 'wechat')
  assert.equal(entry?.status, 'ready', '微信能力菜单必须是 ready')
  assert.equal(entry?.pageId, 'weapp', '微信能力菜单必须指向 weapp 页')

  const page = catalogPages.find((item) => item.id === 'weapp')
  assert.doesNotMatch(page.summary, /真机确认|对象方法|getLatestUserKey/, '微信能力页顶部说明只讲展示内容')
  assert.deepEqual(
    page.examples.map((example) => example.id),
    ['weapp-call'],
    'weapp 页的示例块被增删过，需同步页面渲染',
  )

  const pageSource = read('../demo/src/pages/weapp/index.tsx')
  assert.match(pageSource, /pageId="weapp"/)
  for (const example of page.examples) {
    assert.match(pageSource, new RegExp(`id === '${example.id}'`), `weapp 页缺 ${example.id} 分支`)
  }
  assert.equal(
    (pageSource.match(/id === '/g) ?? []).length,
    page.examples.length,
    'weapp 页的分支数必须与 catalog 示例数一致（多写或漏写都会失配）',
  )
  assert.match(pageSource, /weapp\.callSync/, 'weapp 页必须给出同步调用写法')
  assert.match(pageSource, /from 'mp-taro-kit\/cell'/, 'weapp 页应从 cell 细路径引组件')
  assert.doesNotMatch(pageSource, /import 'mp-taro-kit\/ui\/[^']*\/style'/, 'weapp 页不应再手动引组件样式')
  assert.doesNotMatch(pageSource, /对象上的方法|执行一次（真机确认）/, '演示页只留调用与返回值，说明交给 MD 文档')
  assert.doesNotMatch(pageSource, /useState|ProbeResult|formatValue/, '演示页不再保留真机探针的状态与格式化代码')
})

test('网络请求页沿用 12-08 四示例结构，备注简短且缓存按组补充', () => {
  const source = read('../demo/src/pages/request/index.tsx')
  assert.equal((source.match(/id === '/g) ?? []).length, 4, '网络请求页保留四个示例分支')
  for (const id of ['http-global', 'http-basic', 'http-auth', 'http-hooks']) {
    assert.match(source, new RegExp(`id === '${id}'`), `${id} 分支保留`)
  }
  assert.doesNotMatch(source, /id === 'http-cache'/, '缓存不另起示例')
  assert.match(source, /<View className="mptk-card__title">缓存<\/View>/, '缓存按原结构成组')
  for (const title of ['cacheFor', 'force', 'invalidates', 'invalidateCache', 'enableCache']) {
    assert.match(source, new RegExp(`title="${title}"`), `缓存组缺 ${title}`)
  }
  assert.match(source, /network \/ http \/ business \/ auth \/ timeout \/ cancelled \/ hook/, '错误类型与 ErrorKind 七档一致，含 business')
  assert.match(source, /value="http\.bearerAuth\(getToken\)"/, 'bearerAuth 签名按当前口径')
  assert.doesNotMatch(
    source,
    /绝对 URL 不参与拼接|app 入口 core\.timeout|调用方提供取 token 函数|返回 header map，由库注入|false 给轮询\/埋点|后续钩子不执行|追加至已有链/,
    '旧版啰嗦备注不再出现',
  )
})

test('Toast 退场计时与动画时长同值：只读配置，不复制常量', () => {
  const exitDuration = DEFAULT_KIT_CONFIG.runtime.toast.exitDuration
  assert.ok(Number.isFinite(exitDuration) && exitDuration > 0, '配置缺 runtime.toast.exitDuration')
  const tokens = read('../src/design/_tokens.scss')
  const raw = /--mptk-c-toast-enter-dur:\s*([^;]+);/.exec(tokens)?.[1]
  assert.equal(Number.parseInt(raw ?? '', 10), exitDuration, 'JS 退场移除计时与 CSS 动画时长对不上，动画会被截断或节点滞留')
  const source = read('../src/toast/commands.ts')
  assert.doesNotMatch(source, /TOAST_EXIT_MS/, '退场时长又写成了代码常量，配置不再生效')
  assert.match(source, /configSnapshot\.exitDuration/, '退场计时没读配置快照')
  const host = read('../src/toast/ToastHost.tsx')
  for (const key of ['stackGap', 'edgeInset', 'estimatedHeight']) {
    assert.match(host, new RegExp(`\\b${key}\\b`), `ToastHost 没用配置里的 ${key}`)
  }
  assert.doesNotMatch(host, /\b(?:STACK_GAP|const gap|const edge|70)\b/, 'Toast 几何又写死在代码里了')
})

test('navigation 页经 KitPage.navBar 配置导航，卡内只留参数切换', () => {
  const shell = read('../demo/src/components/DemoBlock.tsx')
  assert.match(shell, /navBar=\{shellNavBar\}/, '外壳没把导航栏交给 KitPage 装配')
  assert.doesNotMatch(shell, /DemoNav/, '外壳仍保留独立的 DemoNav 导航条')

  const page = read('../demo/src/pages/navigation/index.tsx')
  assert.match(page, /<DemoPage[^>]*navBar=\{navBar\}/, 'navigation 页没把导航配置交给页壳')
  assert.doesNotMatch(page, /@tarojs\/taro/, '导航页仍自己读平台几何，几何应由 KitPage 注入')
  assert.doesNotMatch(page, /statusBarHeight=\{0\}/, '不能再写死状态栏高度为 0')
  assert.doesNotMatch(page, /menuButton=\{\{ top: 0, height: 44 \}\}/, '不能再写死胶囊几何')
  assert.doesNotMatch(page, /\b(?:Drawer|Dropdown|DrawerSide)\b/, 'navigation 页还在演示抽屉 / 下拉')
  assert.doesNotMatch(page, /demo-note/, '标题与提示已说明，卡内不再堆一段说明文字')
  assert.match(page, /<View className="demo-stack">/, '控件行没用 stack 串，行距会靠 wrap 兜底')
  const rows = page.split('className="demo-row"')
  assert.strictEqual(rows.length - 1, 2, '控件仍排两行：标题与 logo 一行，返回键与图标一行')
  for (const label of ['切换标题', '切换 logo']) {
    assert.ok(rows[1].includes(label), `首行缺 ${label} 控件，按钮会被挤到折行`)
  }
  for (const label of ['返回键 开/关', '切换返回图标']) {
    assert.ok(rows[2].includes(label), `次行缺 ${label} 控件`)
  }
  assert.match(page, /useState\(true\)/, '返回键默认关着，页面顶部就看不出 NavBar 的返回键长什么样')

  /* 三态同时作用返回键与首页键：默认形态、内置房子、收藏星标。 */
  assert.match(page, /\.\.\.ICON_MODES\[iconMode\]/, '图标三态没进 navBar')
  assert.match(page, /backIcon: undefined/, '缺走底座默认返回图标的形态')
  assert.doesNotMatch(page, /‹/, '默认返回形态不该再用字符')
  assert.match(page, /name="common\.base:home"/, '缺房子图标形态')
  assert.match(page, /homeIcon: undefined/, '缺内置房子形态')
  assert.match(page, /name="common\.base:shoucang"/, '缺收藏星标形态')
  assert.match(page, /\(iconMode \+ 1\) % ICON_MODES\.length/, '三态图标没有循环切换')
  assert.match(page, /showToast\('已点击返回'\)/, '点击返回没弹 toast')
  assert.match(page, /router\.back\(\)/, '返回没走库路由')
  assert.match(page, /router\.reLaunch\(HOME_URL\)/, '栈深 1 时强制返回键没有回首页兜底')

  const catalog = read('../demo/src/catalog.ts')
  assert.match(catalog, /顶部导航走 KitPage\.navBar/, '示例说明没指向页面顶部那条真实导航条')
  const navCatalog = catalog.slice(catalog.indexOf("id: 'kit-page'"), catalog.indexOf("id: 'layout'"))
  assert.doesNotMatch(navCatalog, /id: '(?:drawer|dropdown)'/, 'catalog 仍给抽屉 / 下拉留演示位')
  assert.match(catalog, /\{ id: 'dropdown-menu', label: 'DropdownMenu 下拉菜单', status: 'planned' \}/,
    '下拉演示删了，菜单还指着 navigation 页')
})

test('kit-page 页按基础能力页的写法分块，标题与说明由 catalog 提供', () => {
  const page = read('../demo/src/pages/kit-page/index.tsx')
  assert.match(page, /<DemoPage[^>]*pageId="kit-page"/, '页面壳展示页没接目录项')
  assert.doesNotMatch(page, /<Card|CardHead|mptk-card__title/, '块内不该自建卡片与标题')
  assert.doesNotMatch(page, /demo-code|SAMPLE/, '演示站不展示代码块')
  assert.match(page, /<CellGroup>/, '总览块没用 CellGroup 列能力对照')
  for (const label of ['app.createKitApp()', '<KitPage>', 'navBar', 'actions']) {
    assert.ok(page.includes(`label="${label}"`), `总览块缺 ${label} 对照`)
  }
  assert.match(page, /导航栏设置查看/, '缺导航栏设置按钮')
  assert.match(page, /悬浮栏设置查看/, '缺悬浮栏设置按钮')
  assert.match(page, /actions=\{actions\}/, '右侧入口没接到页面壳 actions')
  assert.match(page, /open\('navigation'\)/, '导航栏入口没跳配置页')
  assert.match(page, /open\('layout'\)/, '悬浮栏入口没跳配置页')
  assert.doesNotMatch(page, /<NavBar|statusBarHeight|homeIcon|resolveHome/, '页面壳页重复写了导航栏参数')
  const catalog = read('../demo/src/catalog.ts')
  assert.match(catalog, /\{ id: 'kit-page', label: 'KitPage 页面壳', status: 'ready', pageId: 'kit-page' \}/,
    '页面壳展示页没有菜单入口')
  const block = catalog.slice(catalog.indexOf("id: 'kit-page'"), catalog.indexOf("id: 'navigation'"))
  assert.doesNotMatch(block, /bare: true/, '页面壳页不该走裸铺，卡片由 DemoBlock 提供')
  for (const [id, title] of [
    ['overview', 'KitPage（集成插件）'],
    ['nav-settings', '导航栏设置'],
    ['floating-settings', '悬浮栏设置'],
  ]) {
    assert.match(block, new RegExp(`id: '${id}',\\s*title: '${title}'`), `示例 ${id} 缺外层标题`)
  }
})

test('组件出口自动带样式：所有带样式的出口都锁定真实 CSS 目标', () => {
  const entries = [
    'badge', 'button', 'card', 'cell', 'command-host', 'content-popup', 'dialog', 'divider', 'drawer',
    'dropdown', 'close-glyph', 'floating-action', 'icon', 'image-popup', 'kit-page', 'loading', 'nav-bar',
    'overlay', 'popup', 'segmented', 'switch', 'tag', 'toast',
  ].map((name) => resolve(root, `dist/${name}/index.js`))
  let count = 0
  for (const entry of entries) {
    const rel = relative(root, entry).replace(/\\/g, '/')
    const js = readFileSync(entry, 'utf8')
    const hits = [...js.matchAll(/import\s+['"]([^'"]+\.css)['"]/g)].map((m) => m[1])
    assert.ok(hits.length > 0, `${rel} 没有自带样式导入`)
    for (const css of hits) {
      const cssUrl = new URL(css, pathToFileURL(entry))
      assert.ok(existsSync(cssUrl), `${rel} 引入的样式不存在：${css}`)
      const cssText = readFileSync(cssUrl, 'utf8')
      assert.ok(cssText.length > 0, `${rel} 引入的样式为空：${css}`)
      count += 1
    }
  }
  assert.equal(count, entries.length, `带样式的出口只找到 ${count} 处，与组件数对不上`)
})


test('组件出口的样式链覆盖它渲染的依赖组件', () => {
  // 组件自己渲染 Button / Icon / Overlay 等，样式链必须把这些依赖带齐，否则消费方拿到裸壳。
  const cases = {
    'content-popup': [/mptk-btn/, /koc-i-/, /mptk-popup/, /\.mptk-overlay\s*\{/],
    'dialog': [/mptk-btn/, /koc-i-/, /mptk-content-popup/, /\.mptk-overlay\s*\{/],
    'popup': [/mptk-btn/, /mptk-close-glyph/, /\.mptk-overlay\s*\{/],
    'image-popup': [/mptk-btn/, /\.mptk-overlay\s*\{/],
    'floating-action': [/mptk-btn/],
    'button': [/koc-i-/],
    'tag': [/koc-i-/],
    'drawer': [/mptk-drawer/, /\.mptk-overlay\s*\{/],
    'dropdown': [/\.mptk-overlay\s*\{/],
    'kit-page': [/\.mptk-overlay\s*\{/, /\.mptk-navbar\s*\{/],
    'nav-bar': [/mptk-navbar/, /koc-i-/],
    'toast': [/mptk-btn/, /koc-i-/],
  }
  const readCssChain = (entry) => {
    const base = `../dist/${entry}/index.js`
    const js = read(base)
    const out = []
    for (const m of js.matchAll(/import\s+['"]([^'"]+\.css)['"]/g)) {
      const url = new URL(m[1], new URL(base, import.meta.url))
      out.push(readFileSync(url, 'utf8'))
    }
    return out.join('\n')
  }
  for (const [entry, patterns] of Object.entries(cases)) {
    const css = readCssChain(entry)
    for (const re of patterns) {
      assert.match(css, re, `${entry} 的样式链缺 ${re}：单独引这个出口会拿到裸壳`)
    }
  }
})

test('跨组件只整体装配：关闭叉是独立出口，Popup / Toast 不拿对方内部零件', () => {
  assert.equal(exists('../dist/close-glyph/index.js'), true, '关闭叉没有自己的细粒度出口')
  assert.equal(exists('../dist/close-glyph/style/index.css'), true, '关闭叉没有自带样式')
  for (const file of ['src/popup/Popup.tsx', 'src/toast/ToastView.tsx']) {
    const source = read(`../${file}`)
    assert.match(source, /from ['"]\.\.\/close-glyph\/CloseGlyph\.js['"]/, `${file} 没按整体引入关闭叉`)
    assert.doesNotMatch(source, /['"]\.\.\/popup\/CloseGlyph\.js['"]/, `${file} 越过 popup 拿内部零件`)
  }
  for (const file of ['src/popup/style/index.scss', 'src/toast/style/index.scss']) {
    const source = read(`../${file}`)
    assert.match(source, /close-glyph\/style\/index/, `${file} 没引关闭叉自己的样式出口`)
    assert.doesNotMatch(source, /popup\/style\/close-glyph/, `${file} 仍在使用 popup 的私有样式分片`)
  }
})

test('演示站源码不再手写组件样式导入', () => {
  const { readdirSync } = require('node:fs')
  const walk = (dir, out = []) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${e.name}`
      if (e.isDirectory()) walk(full, out)
      else if (/\.(tsx|ts)$/.test(e.name)) out.push(full)
    }
    return out
  }
  const files = walk(resolve(root, 'demo/src'))
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    assert.doesNotMatch(
      source,
      /import\s+'mp-taro-kit\/ui\/[^']*\/style'/,
      `${file.replace(root, '.')} 仍在手动引组件样式`,
    )
  }
})
