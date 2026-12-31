/**
 * 真实 DOM 渲染测试辅助：jsdom + React createRoot + act。
 * 与 SSR 的 render.test.mjs 分开，避免全局 DOM 与 Taro 桩互相污染。
 *
 * 渲染器（react / react-dom/client / act）由测试文件在注册 ESM 解析 hook 之后注入，
 * 保证与 dist 走同一份 React 实例；本模块只管 DOM 环境、挂载生命周期与页面 hook 捕获。
 */
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const HOOK_NAMES = ['useLoad', 'useReady', 'useDidShow', 'useDidHide', 'useUnload', 'useShareAppMessage']
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
const { window } = dom
const mounted = new Set()
const savedGlobals = new Map()
let renderer = null

function putGlobal(name, value) {
  // 顶层与 beforeEach 都会装一次；只记最初的描述符，否则 cleanup 会把 jsdom 值当成「原始值」留下。
  if (!savedGlobals.has(name)) savedGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}

function restoreGlobal(name) {
  const descriptor = savedGlobals.get(name)
  if (descriptor === undefined) delete globalThis[name]
  else Object.defineProperty(globalThis, name, descriptor)
  savedGlobals.delete(name)
}

/** 每个用例前安装：页面 hook 桩往这张表登记回调，fireTaroHook 在 act 中触发。 */
export function installDom() {
  putGlobal('window', window)
  putGlobal('document', window.document)
  putGlobal('navigator', window.navigator)
  putGlobal('HTMLElement', window.HTMLElement)
  putGlobal('Element', window.Element)
  putGlobal('Node', window.Node)
  putGlobal('getComputedStyle', window.getComputedStyle.bind(window))
  putGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  globalThis.__mptkDomTaroHooks = Object.fromEntries(HOOK_NAMES.map((name) => [name, []]))
  window.document.body.replaceChildren()
}

export function setRenderer(next) {
  renderer = next
}

/** 挂载一棵 React 树；strict 用 StrictMode 包住，复现「挂载 → 模拟卸载 → 再挂载」。 */
export function mount(element, { strict = false } = {}) {
  const { React, createRoot, act } = renderer
  const container = window.document.createElement('div')
  window.document.body.appendChild(container)
  const root = createRoot(container)
  const tree = (node) => (strict ? React.createElement(React.StrictMode, null, node) : node)
  act(() => {
    root.render(tree(element))
  })
  const entry = {
    container,
    rerender(next) {
      act(() => {
        root.render(tree(next))
      })
    },
    unmount() {
      act(() => {
        root.unmount()
      })
      container.remove()
      mounted.delete(entry)
    },
  }
  mounted.add(entry)
  return entry
}

/** 触发某个 Taro 页面 hook 当前登记的全部回调（回调在 layout effect 中登记、卸载时移除，与 Taro 运行时一致）。 */
export function fireTaroHook(name, ...args) {
  const callbacks = globalThis.__mptkDomTaroHooks?.[name] ?? []
  renderer.act(() => {
    for (const callback of [...callbacks]) callback(...args)
  })
}

export function taroHookCount(name) {
  return globalThis.__mptkDomTaroHooks?.[name]?.length ?? 0
}

/** 断言选择器无命中；只把布尔值交给 assert，避免失败时 inspect 带 React fiber 环的 jsdom 节点撑爆内存。 */
export function assertAbsent(container, selector, message) {
  assert.equal(container.querySelector(selector) === null, true, message ?? `不应存在 ${selector}`)
}

/** 在 act 中等一拍：让 setTimeout(0) 延迟清理与 promise 链上的 setState 都落地。 */
export async function flush() {
  await renderer.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** 每个用例后卸载全部树、等完卸载延时清理、恢复全局，避免 DOM / act 标记与挂起 timer 串到下一用例。 */
export async function cleanupDom() {
  for (const entry of [...mounted]) entry.unmount()
  await flush()
  window.document.body.replaceChildren()
  delete globalThis.__mptkDomTaroHooks
  for (const name of [...savedGlobals.keys()]) restoreGlobal(name)
}
