/**
 * 通用命令式弹窗宿主自检：jsdom + React createRoot + act，覆盖页面归属、卸载结算、
 * 退场动画、并发覆盖、跨副本共享与 StrictMode / 晚挂载。
 */
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { installDom, setRenderer, mount, cleanupDom, fireTaroHook, flush } from './helpers/dom.mjs'
import { preResolve } from './helpers/resolve.mjs'
import { makeComponentsStub } from './helpers/components-stub.mjs'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client'])
const componentsStub = makeComponentsStub(PRE_RESOLVED.get('react'), 'mptk-')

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
const act = React.act
/** 把触发 store 更新的命令调用包进 act，避免 React 测试告警。 */
const call = (fn) => {
  let value
  act(() => { value = fn() })
  return value
}

const { resetKitForTests } = await import('../dist/testing/index.js')
const { createCommandHost } = await import('../dist/command-host/index.js')
const { createCommandHost: createCommandHostCopy } = await import('../dist/command-host/index.js?copy=2')
const { PageKeyContext } = await import('../dist/hooks/use-page-context.js')
const { setPageKeyProvider } = await import('../dist/utils/page-route.js')
const { pageKeyOf } = await import('../dist/app/current-page.js')

function setStack(pages) {
  globalThis.__mptkDomStack = pages
  globalThis.__mptkDomPage = pages[pages.length - 1]
}

const providerOf = () => () => {
  const stack = globalThis.__mptkDomStack ?? []
  const top = stack[stack.length - 1]
  return top === undefined ? '' : pageKeyOf(top)
}

let renderCalls = []
let kindSeq = 0
const pageA = { route: 'pages/a/index' }
const pageB = { route: 'pages/b/index' }
const keyA = pageKeyOf(pageA)
const keyB = pageKeyOf(pageB)

function makeHost(options = {}, factory = createCommandHost) {
  const kind = options.kind ?? `test-command-${++kindSeq}`
  renderCalls = []
  const handle = factory({
    kind,
    fallbackResult: false,
    ...options,
    render: (props) => {
      renderCalls.push(props)
      return h('mptk-view', null, props.command.text)
    },
  })
  return { kind, ...handle }
}

const hostPage = (pageKey, Host) => h(PageKeyContext.Provider, { value: pageKey }, h(Host))

beforeEach(() => {
  installDom()
  resetKitForTests()
  setStack([pageA])
  setPageKeyProvider(providerOf())
})

afterEach(async () => {
  await cleanupDom()
})

/** 断言 Promise 尚未结算，同时不留下未处理 rejection。 */
function isPending(promise) {
  let settled = false
  void promise.then(() => { settled = true }, () => { settled = true })
  return () => settled
}

test('无命令时 Host 不渲染，宿主挂载后 open 才能入栈', () => {
  const { Host, open } = makeHost()
  assert.throws(() => open({ text: 'before' }), /未挂载/, '未挂载时直接报错，不让 Promise 悬挂')
  const tree = mount(hostPage(keyA, Host))
  assert.equal(renderCalls.length, 0)
  assert.equal(tree.container.textContent, '')
})

test('多页 Host 只有发起页认领；页面 hide / 切页不迁移归属也不结算', async () => {
  const { Host, open } = makeHost()
  mount(hostPage(keyA, Host))
  mount(hostPage(keyB, Host))
  const isSettled = isPending(call(() => open({ text: 'A-only' })))
  await flush()

  assert.equal(renderCalls.length, 1, '只有发起页的 Host 渲染')
  assert.equal(renderCalls[0].command.text, 'A-only')
  assert.equal(renderCalls[0].open, true)

  // 切到 B 页：命令仍属于 A 页，既不迁移也不结算。
  setStack([pageA, pageB])
  await flush()
  assert.equal(isSettled(), false)
  assert.equal(renderCalls.length, 1, 'B 页不认领 A 页命令')

  fireTaroHook('useDidHide')
  fireTaroHook('useDidShow')
  await flush()
  assert.equal(isSettled(), false, 'hide / show 不自动结算')
  assert.equal(renderCalls.length, 1)
})

test('逻辑关闭保留节点到退场完成，finish 后物理清理', async () => {
  const { Host, open, close } = makeHost()
  const tree = mount(hostPage(keyA, Host))
  const result = call(() => open({ text: 'exit' }))
  await flush()
  assert.equal(call(() => close(true)), true)
  assert.equal(await result, true, 'Promise 在逻辑关闭时即结算，不等动画')
  assert.equal(renderCalls.at(-1).open, false, '视觉层收到 open=false 播退场动画')
  call(() => renderCalls.at(-1).finish())
  await flush()
  assert.equal(tree.container.textContent, '', 'finish 后物理清理')
})

test('宿主卸载：仍打开的 Promise 以 fallbackResult 结算，不悬挂', async () => {
  const { Host, open } = makeHost({ fallbackResult: 'unloaded' })
  const tree = mount(hostPage(keyA, Host))
  const result = call(() => open({ text: 'pending' }))
  await flush()
  assert.equal(renderCalls.length, 1)
  tree.unmount()
  await flush()
  assert.equal(await result, 'unloaded')
})

test('exclusive 覆盖：旧弹窗立即消失且旧 Promise 结算，只渲染新命令', async () => {
  const { Host, open } = makeHost({ fallbackResult: false, exclusive: true })
  const tree = mount(hostPage(keyA, Host))
  const first = call(() => open({ text: 'first' }))
  await flush()
  const second = call(() => open({ text: 'second' }))
  assert.equal(await first, false, '旧命令立即以兜底结果结算')
  await flush()
  assert.equal(tree.container.textContent, 'second', '旧节点立即消失，不与新弹窗重叠')
  assert.equal(renderCalls.some((props) => props.command.text === 'first' && !props.open), false, '旧条目不进入 exiting 渲染')
  assert.equal(renderCalls.at(-1).command.text, 'second')
  assert.equal(renderCalls.at(-1).open, true)
  call(() => renderCalls.at(-1).close(true))
  assert.equal(await second, true)
})

test('exclusive=false 允许并存，close 只关本页最新一条', async () => {
  const { Host, open, close } = makeHost({ exclusive: false, fallbackResult: false })
  const tree = mount(hostPage(keyA, Host))
  const first = call(() => open({ text: 'first' }))
  const second = call(() => open({ text: 'second' }))
  await flush()
  assert.equal(tree.container.textContent, 'firstsecond', '两条命令并存')
  assert.equal(renderCalls.slice(-2).every((props) => props.open), true)
  assert.equal(call(() => close(true)), true)
  assert.equal(await second, true)
  isPending(first)()
  assert.equal(renderCalls.at(-2).command.text, 'first')
  assert.equal(renderCalls.at(-2).open, true, '更早的命令不受影响')
  assert.equal(renderCalls.at(-1).command.text, 'second')
  assert.equal(renderCalls.at(-1).open, false, '只关最新一条')
})

test('跨副本同 kind 共享状态：token / seq 不撞号，一条命令只渲染一次', async () => {
  const kind = `shared-${++kindSeq}`
  const copyA = makeHost({ kind })
  const copyB = makeHost({ kind }, createCommandHostCopy)
  mount(hostPage(keyA, copyB.Host))
  mount(hostPage(keyA, copyA.Host))
  const result = call(() => copyA.open({ text: 'once' }))
  await flush()
  assert.equal(renderCalls.length, 1, '两份副本的 Host 不会各自认领同一条')
  assert.equal(renderCalls[0].command.text, 'once')
  assert.equal(call(() => copyB.close(true)), true, '另一副本的 close 能结算同一条命令')
  assert.equal(await result, true)
})

test('StrictMode 不重复结算，晚挂载拿到身份后才登记与认领', async () => {
  const { Host, open } = makeHost()
  const late = mount(hostPage(null, Host))
  assert.throws(() => open({ text: 'early' }), /未挂载/, '身份未就绪时不登记，open 报错')
  late.rerender(hostPage(keyA, Host))
  const result = call(() => open({ text: 'late' }))
  await flush()
  assert.equal(renderCalls.length, 1)
  assert.equal(renderCalls[0].open, true)
  assert.equal(renderCalls[0].command.text, 'late')
  call(() => renderCalls[0].close(true))
  assert.equal(await result, true)
  call(() => renderCalls[0].finish())
  await flush()
  late.unmount()
  await flush()

  const strict = mount(hostPage(keyA, Host), { strict: true })
  await flush()
  const strictResult = call(() => open({ text: 'strict' }))
  await flush()
  const strictViews = renderCalls.filter((props) => props.command.text === 'strict')
  assert.ok(strictViews.length > 0, 'StrictMode 下仍渲染命令')
  assert.equal(strictViews.every((props) => props.open), true, 'StrictMode 未把命令误关')
  strict.unmount()
  await flush()
  assert.equal(await strictResult, false)
})

test('无页面身份 + 仅页面级 Host：open 抛未挂载，不让 Promise 挂起', () => {
  const { Host, open } = makeHost()
  mount(hostPage(keyA, Host))
  setStack([])
  assert.throws(() => open({ text: 'no-identity' }), /未挂载/, '页面级 Host 不能替空 scope 认领')
})

test('无页面身份 + 手动全局 fallback Host：正常打开与结算', async () => {
  const { Host, open, close } = makeHost()
  const tree = mount(h(Host))
  setStack([])
  const result = call(() => open({ text: 'global' }))
  await flush()
  assert.equal(tree.container.textContent, 'global')
  assert.equal(call(() => close(true)), true)
  assert.equal(await result, true)
  call(() => renderCalls[0].finish())
})

test('同副本同 kind 重复创建：配置一致放行，不一致报错', () => {
  const kind = `dup-${++kindSeq}`
  const render = ({ command }) => h('mptk-view', null, command.text)
  createCommandHost({ kind, render, fallbackResult: false, exclusive: true })
  createCommandHost({ kind, render, fallbackResult: false, exclusive: true })
  assert.throws(
    () => createCommandHost({ kind, render: () => null, fallbackResult: false, exclusive: true }),
    /配置不一致/,
    'render 不同应报错',
  )
  assert.throws(
    () => createCommandHost({ kind, render, fallbackResult: true, exclusive: true }),
    /配置不一致/,
    'fallbackResult 不同应报错',
  )
  assert.throws(
    () => createCommandHost({ kind, render, fallbackResult: false, exclusive: false }),
    /配置不一致/,
    'exclusive 不同应报错',
  )
  const nanKind = `nan-${++kindSeq}`
  createCommandHost({ kind: nanKind, render, fallbackResult: Number.NaN })
  createCommandHost({ kind: nanKind, render, fallbackResult: Number.NaN })
})

test('exclusive 覆盖：exiting 旧条目立即清理，旧 Promise 不二次结算', async () => {
  const { Host, open, close } = makeHost({ fallbackResult: false, exclusive: true })
  const tree = mount(hostPage(keyA, Host))
  const first = call(() => open({ text: 'first' }))
  await flush()
  assert.equal(call(() => close(true)), true)
  assert.equal(await first, true, 'close 的结果为准')
  await flush()
  const exitingProps = renderCalls.at(-1)
  assert.equal(exitingProps.open, false)
  const second = call(() => open({ text: 'second' }))
  assert.equal(isPending(second)(), false, '新命令仍待结算')
  await flush()
  assert.equal(tree.container.textContent, 'second', 'exiting 旧条目立即消失')
  assert.equal(renderCalls.at(-1).command.text, 'second')
  assert.equal(renderCalls.at(-1).open, true)
  call(() => exitingProps.finish())
  await flush()
  assert.equal(tree.container.textContent, 'second', '旧条目的迟到 finish 无效')
  call(() => renderCalls.at(-1).close(true))
  assert.equal(await second, true, '旧 Promise 未被二次结算')
})

test('fallbackResult 求值抛错：Promise 仍结算，清理循环不中断', async () => {
  const originalError = console.error
  const errors = []
  console.error = (...args) => errors.push(args)
  try {
    const { Host, open } = makeHost({
      fallbackResult: () => { throw new Error('boom') },
      exclusive: true,
    })
    const tree = mount(hostPage(keyA, Host))
    const first = call(() => open({ text: 'first' }))
    await flush()
    const second = call(() => open({ text: 'second' }))
    assert.equal(await first, undefined, '覆盖时旧 Promise 仍结算')
    assert.ok(errors.length > 0, '记录兜底求值异常')
    await flush()
    assert.equal(tree.container.textContent, 'second', '新命令正常打开')
    const third = call(() => open({ text: 'third' }))
    assert.equal(await second, undefined, '第二次覆盖也结算')
    tree.unmount()
    await flush()
    assert.equal(await third, undefined, '卸载清理时 Promise 仍结算')
  } finally {
    console.error = originalError
  }
})

test('fallbackResult 抛错且多条并存：卸载时全部结算', async () => {
  const originalError = console.error
  console.error = () => {}
  try {
    const { Host, open } = makeHost({
      fallbackResult: () => { throw new Error('boom') },
      exclusive: false,
    })
    const tree = mount(hostPage(keyA, Host))
    const results = [call(() => open({ text: 'a' })), call(() => open({ text: 'b' })), call(() => open({ text: 'c' }))]
    await flush()
    tree.unmount()
    await flush()
    assert.deepEqual(await Promise.all(results), [undefined, undefined, undefined])
  } finally {
    console.error = originalError
  }
})

test('Host 渲染统一宿主层：内部弹窗在 .mptk-command-host 内参与 host 档比较', async () => {
  const { Host, open } = makeHost({ exclusive: false })
  const tree = mount(hostPage(keyA, Host))
  const result = call(() => open({ text: 'layered' }))
  await flush()
  const html = tree.container.innerHTML
  assert.match(html, /^<mptk-view[^>]*mptk-command-host/, 'Host 缺统一宿主层')
  assert.match(
    html,
    /^<mptk-view[^>]*mptk-command-host[^>]*><mptk-view[^>]*mptk-command-host__item[^>]*><mptk-view/,
    'render 自定义根由 .mptk-command-host__item 包裹，任意根都能恢复命中',
  )
  assert.ok(html.includes('layered'), '弹窗内容没落在宿主层内')
  tree.unmount()
  await flush()
  await result
})

test('kind 校验：非空且不含 ":"', () => {
  assert.throws(
    () => createCommandHost({ kind: '', fallbackResult: false, render: () => null }),
    /kind/,
    '空 kind 应报错',
  )
  assert.throws(
    () => createCommandHost({ kind: ' ', fallbackResult: false, render: () => null }),
    /kind/,
    '纯空格 kind 应报错',
  )
  assert.throws(
    () => createCommandHost({ kind: 'a:b', fallbackResult: false, render: () => null }),
    /kind/,
    '含 ":" 的 kind 会撞 host-mounts 键，应报错',
  )
})
