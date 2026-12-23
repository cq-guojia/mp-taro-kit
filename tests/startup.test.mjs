/**
 * 应用启动自检：init 先于 background、background 与页面流程并行、失败只记录日志；
 * 页面生命周期把 load / ready / show 三个相位挂在启动门之后。
 *
 * 生命周期核心与页面作用域都是纯逻辑，不依赖 React / Taro，直接驱动即可。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')

const { resetKitForTests } = await import('../dist/testing/index.js')
const { startStartup, getStartupReady } = await import('../dist/app/startup.js')
const { createPageLifecycle } = await import('../dist/kit-page/lifecycle-core.js')
const { waitPagePhase, getPageScope, OPEN_PAGE_SCOPE } = await import(
  '../dist/kit-page/page-scope.js'
)
const { setPageKeyProvider } = await import('../dist/utils/page-route.js')
const { beginLoading } = await import('../dist/loading/commands.js')
const { sharedLoadingSlot } = await import('../dist/loading/state.js')

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('init 完成前 background 不启动；init 成功后 background 才跑且只跑一次', async () => {
  resetKitForTests()
  const order = []
  let releaseInit
  const gate = new Promise((resolve) => { releaseInit = resolve })

  startStartup({
    init: async () => {
      order.push('init:start')
      await gate
      order.push('init:end')
    },
    background: async () => {
      order.push('background')
    },
  })

  await tick()
  assert.deepEqual(order, ['init:start'], 'init 未完成时 background 不该启动')

  releaseInit()
  await getStartupReady()
  await tick()
  assert.deepEqual(order, ['init:start', 'init:end', 'background'])

  // 重复调用不重放（跨副本 / HMR 幂等）
  startStartup({ init: () => { order.push('init:again') } })
  await tick()
  assert.deepEqual(order, ['init:start', 'init:end', 'background'], 'startup 只能调度一轮')
  resetKitForTests()
})

test('background 不被 await：它还没结束，页面启动门已经兑现', async () => {
  resetKitForTests()
  let releaseBackground
  const bgGate = new Promise((resolve) => { releaseBackground = resolve })
  let bgDone = false

  startStartup({
    init: () => {},
    background: async () => {
      await bgGate
      bgDone = true
    },
  })

  // 库不等 background：getStartupReady 只跟 init 走。
  await getStartupReady()
  await tick()
  assert.equal(bgDone, false, 'background 仍在等待时，启动门不该被它挂住')

  releaseBackground()
  await tick()
  assert.equal(bgDone, true)
  resetKitForTests()
})

test('background 抛错只打日志，不影响启动门与页面', async () => {
  resetKitForTests()
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args) }
  try {
    startStartup({
      init: () => {},
      background: () => { throw new Error('bg-boom') },
    })
    await getStartupReady()
    await tick()
    assert.ok(errors.some((args) => args.some((a) => String(a).includes('bg-boom'))))
  } finally {
    console.error = original
    resetKitForTests()
  }
})

test('init 失败回收无页面归属的 loading，页面 scope 句柄不受影响', async () => {
  resetKitForTests()
  setPageKeyProvider(() => '')
  const original = console.error
  console.error = () => {}
  try {
    const slot = sharedLoadingSlot()
    const appHandle = beginLoading()
    slot.show('mptk-page-x')
    assert.equal(slot.getSnapshot().active, true)
    assert.equal(slot.getScopeSnapshot('').count, 1, '页面栈为空时 loading 记在空 scope 桶')
    startStartup({
      init: () => Promise.reject(new Error('init-fail')),
    })
    await assert.rejects(getStartupReady(), /init-fail/)
    await tick()
    assert.equal(slot.getScopeSnapshot('').count, 0, '启动失败回收无页面归属 loading')
    assert.equal(slot.getSnapshot().active, true, '页面自己的句柄不被启动层误清')
    assert.equal(slot.getScopeSnapshot('mptk-page-x').count, 1)
    assert.equal(appHandle.close(), false, '被回收的句柄再关是幂等的')
  } finally {
    console.error = original
    resetKitForTests()
  }
})

test('init 抛错：启动门 reject，background 不启动，错误有日志', async () => {
  resetKitForTests()
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args) }
  let bgStarted = false
  try {
    startStartup({
      init: () => { throw new Error('init-boom') },
      background: () => { bgStarted = true },
    })
    await assert.rejects(getStartupReady(), /init-boom/)
    await tick()
    assert.equal(bgStarted, false, 'init 失败时 background 不该启动')
    assert.ok(errors.some((args) => args.some((a) => String(a).includes('init-boom'))), 'init 失败应打日志')
  } finally {
    console.error = original
    resetKitForTests()
  }
})

test('没配 startup 时启动门立即兑现，不引入额外等待', async () => {
  resetKitForTests()
  startStartup(undefined)
  const ready = getStartupReady()
  let settled = false
  ready.then(() => { settled = true })
  assert.equal(settled, false, 'Promise 回调至少等到下一微任务')
  await Promise.resolve()
  assert.equal(settled, true, '启动门只等一个微任务，不引入定时器或其他等待')
  resetKitForTests()
})

test('页面生命周期：init 完成前不调任何钩子，完成后按 load → ready → show 顺序', async () => {
  resetKitForTests()
  const order = []
  let releaseInit
  const gate = new Promise((resolve) => { releaseInit = resolve })
  startStartup({ init: () => gate })

  const page = createPageLifecycle({
    onLoad: () => order.push('load'),
    onReady: () => order.push('ready'),
    onShow: () => order.push('show'),
  })
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await tick()
  assert.deepEqual(order, [], 'init 未完成时页面钩子一个都不该调')

  releaseInit()
  await tick()
  await tick()
  assert.deepEqual(order, ['load', 'ready', 'show'])
  resetKitForTests()
})

test('页面生命周期：init 失败则停在启动页，钩子都不调用且相位门兑现', async () => {
  resetKitForTests()
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args) }
  const order = []
  try {
    startStartup({ init: () => Promise.reject(new Error('gate-boom')) })
    const page = createPageLifecycle({
      onLoad: () => order.push('load'),
      onReady: () => order.push('ready'),
      onShow: () => order.push('show'),
    })
    page.publish()
    page.load({})
    page.ready()
    page.show()
    await getStartupReady().catch(() => {})
    await page.scope.firstShow
    assert.deepEqual(order, [], 'init 失败时页面生命周期不该继续')
    assert.equal(page.scope.stopped(), true, '启动失败后页面作用域标记停止')
  } finally {
    console.error = original
    resetKitForTests()
  }
})

test('createKitApp 在全部装配之后调用 startStartup；接线存在且受幂等保护', () => {
  const src = read('src/app/create-kit-app.tsx')
  assert.match(src, /startStartup\(appOptions\.startup\)/, 'createKitApp 没把 startup 接到调度器')
  assert.match(read('src/app/options.ts'), /startup\?: StartupHooks/, 'CreateKitAppOptions 缺 startup 选项')
  const start = src.indexOf('startStartup(appOptions.startup)')
  const configure = src.indexOf('configure(createTaroFaces')
  assert.ok(start > configure, 'startStartup 必须在 configure 之后（init 常要用平台能力）')

  // 指纹门内的核心装配：必须都在指纹守卫之后、集成相位之前。
  const phaseOrder = [
    'configure(createTaroFaces',
    'setKitHosts(appOptions.commandHosts ?? [])',
    'setPageKeyProvider(currentPageKeyFromTaro)',
    'setPageRouteProvider(currentPageRouteFromTaro)',
    'setPageUrlProvider(currentPageUrlFromTaro)',
    'setAppConfigProvider(readTaroAppConfig)',
    "runIntegrationPhase(integrations, 'fingerprint'",
    "runIntegrationPhase(integrations, 'independent'",
    "runIntegrationPhase(integrations, 'install'",
    "runIntegrationPhase(integrations, 'always'",
    'if (fingerprintChanged) state.fingerprint = fingerprint',
    'setLifecycleStopHandler(appOptions.onLifecycleStop)',
    'startStartup(appOptions.startup)',
  ]
  let previous = -1
  for (const token of phaseOrder) {
    const index = src.indexOf(token)
    assert.ok(index > 0, `createKitApp 缺装配 ${token}`)
    assert.ok(
      index > previous,
      `装配顺序错误：${token} 必须排在前一项之后（core → fingerprint → independent → install → always → 提交指纹 → 生命周期停止 → startup）`,
    )
    previous = index
  }
})

test('出口登记：生命周期 hook 随 kit-page 出口，startup 是内部模块不公开', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.exports['./kit-page'], '缺 ./kit-page 出口')
  assert.equal(pkg.exports['./page-base'], undefined, '不该有独立 page-base 出口')
  assert.equal(pkg.exports['./startup'], undefined, 'startup 调度器不该公开为子路径')
  const index = read('src/kit-page/index.ts')
  assert.match(index, /export \{ usePageLifecycle \}/, 'kit-page 出口没带 usePageLifecycle')
  assert.doesNotMatch(index, /useAfterPagePhase/, '等单个相位是内部工具，不该对外导出')
  assert.match(index, /export \{ useComponentLifecycle \}/, 'kit-page 出口没带 useComponentLifecycle')
  assert.doesNotMatch(index, /KitPageBase|KitComponentBase/, '旧基类不该再出现在出口里')
  const check = read('scripts/check.mjs')
  assert.doesNotMatch(check, /'\.\/page-base'/, 'check.mjs 还留着已删的 page-base 出口')
  assert.ok(pkg.exports['./behaviors'], '缺 ./behaviors 出口')
})

test('子组件相位订阅：在页面对应相位完成后才调用', async () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-1')
  startStartup({ init: () => new Promise((resolve) => setTimeout(resolve, 5)) })
  const order = []
  const page = createPageLifecycle({
    onLoad: () => order.push('page:load'),
    onReady: () => order.push('page:ready'),
    onShow: () => order.push('page:show'),
  })
  page.publish()
  const stopChildShow = page.scope.subscribeShow(() => order.push('child:show'))
  waitPagePhase('load', () => true, () => order.push('child:load'))
  page.load({})
  page.ready()
  page.show()
  await tick()
  assert.deepEqual(order, [], '页面相位没到，子组件不跑')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(order, ['page:load', 'child:load', 'page:ready', 'page:show', 'child:show'])
  stopChildShow()
  resetKitForTests()
})

test('组件 onShow 与页面路由接线：跟随每次 show、读 PageScope 快照', () => {
  const component = read('src/kit-page/use-component-lifecycle.ts')
  assert.match(component, /useOnPageShow\(\(\) => core\.show\(\)\)/, '组件 onShow 应订阅页面每次 show')
  assert.doesNotMatch(component, /useAfterPagePhase\('show'/, '组件 onShow 不能再等一次性 show 相位')
  const after = read('src/kit-page/use-after-page-phase.ts')
  assert.match(after, /scope\.subscribeShow\(run\)/, '重复 show 通过 PageScope 订阅')
  assert.match(after, /scope\.hasShown\(\)/, '页面已显示时后挂载组件补一次首次 onShow')
  assert.match(after, /scope\.isShowPending\(\)/, '显示事件在途时不重复补跑')
  const route = read('src/kit-page/use-page-route.ts')
  assert.match(route, /getPageScope\(key\)/, 'usePageRoute 按页面 onLoad 身份取作用域')
  assert.match(route, /scope\.readRoute\(\)/, 'usePageRoute 读不可变路由快照')
})

test('子组件相位订阅：组件已卸载时恢复的 await 不再跑回调', async () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-1')
  startStartup(undefined)
  const order = []
  let alive = true
  const page = createPageLifecycle({ onLoad: () => order.push('page:load') })
  page.publish()
  waitPagePhase('load', () => alive, () => order.push('child:load'))
  alive = false
  page.load({})
  await tick()
  await tick()
  assert.deepEqual(order, ['page:load'])
  resetKitForTests()
})

test('卸载：phase 表按页回收，无身份时回收 fallback', async () => {
  resetKitForTests()
  startStartup(undefined)
  setPageKeyProvider(() => 'pages/demo/index')
  const page = createPageLifecycle({})
  page.publish()
  assert.notEqual(getPageScope(), OPEN_PAGE_SCOPE, '页面登记了自己的作用域')
  page.dispose()
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, '卸载后回落到默认作用域')

  setPageKeyProvider(() => '')
  const fallback = createPageLifecycle({})
  fallback.publish()
  assert.notEqual(getPageScope(), OPEN_PAGE_SCOPE, '空身份页登记到 fallback')
  fallback.dispose()
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, 'fallback 恢复为默认作用域')
  setPageKeyProvider(() => '')
  resetKitForTests()
})
