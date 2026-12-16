/**
 * 应用启动自检：init 先于 background、background 与页面流程并行、失败只记录日志；
 * KitPageBase 把 onWillMount / onDidMount / onDidShow 三相位挂在启动门之后。
 *
 * React 是 peer，root 解析不到；用 registerHooks 给 dist 的 KitPageBase 喂一个最小 Component 桩，
 * 只验证调度时序（相位 await 顺序），不验证渲染——渲染由 render.test.mjs 负责。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react') return { url: 'mptk-test:react', shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk-test:react') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export class Component {
            constructor(props, context) { this.props = props; this.context = context }
          }
          export function createContext(defaultValue) {
            return { Provider: null, defaultValue }
          }
        `,
      }
    }
    return next(url, context)
  },
})

const { resetKitForTests } = await import('../dist/testing/index.js')
const {
  startStartup, getStartupReady,
} = await import('../dist/app/startup.js')
// 页面基类已从独立 page-base 目录并入 kit-page：直引 dist 文件避免把 Taro 页面壳拖进 Node 单测，
// 出口是否带它另由下面的源码断言 + tree-shaking 测试核对。
const { KitPageBase } = await import('../dist/kit-page/KitPageBase.js')
const { KitComponentBase } = await import('../dist/kit-page/KitComponentBase.js')
const { setPageGates, getPageGates, OPEN_PAGE_GATES } = await import('../dist/kit-page/page-gates.js')
const { setPageKeyProvider } = await import('../dist/utils/page-route.js')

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
    assert.ok(errors.some((args) => args.some((a) => String(a).includes('bg-boom'))), 'background 失败应打日志')
    // 启动门仍兑现（能走到这里就证明没被 background 带崩）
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
  await getStartupReady()
  // 能走到即通过
  resetKitForTests()
})

test('KitPageBase：init 完成前不调任何页面钩子，完成后按 will → did → show 顺序', async () => {
  resetKitForTests()
  const order = []
  let releaseInit
  const gate = new Promise((resolve) => { releaseInit = resolve })
  startStartup({ init: () => gate })

  class Home extends KitPageBase {
    onWillMount() { order.push('will') }
    onDidMount() { order.push('did') }
    onDidShow() { order.push('show') }
  }
  const page = new Home({})
  // 触发三个相位入口；它们内部各自 await，顺序由链保证。
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  await tick()
  assert.deepEqual(order, [], 'init 未完成时页面钩子一个都不该调')

  releaseInit()
  await tick()
  assert.deepEqual(order, ['will', 'did', 'show'])
  resetKitForTests()
})

test('KitPageBase：init 失败则停在启动页，页面钩子都不调用', async () => {
  resetKitForTests()
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args) }
  const order = []
  try {
    startStartup({ init: () => Promise.reject(new Error('gate-boom')) })
    class Home extends KitPageBase {
      onWillMount() { order.push('will') }
      onDidMount() { order.push('did') }
      onDidShow() { order.push('show') }
    }
    const page = new Home({})
    page.componentWillMount()
    page.componentDidMount()
    page.componentDidShow()
    await getStartupReady().catch(() => {})
    await tick()
    assert.deepEqual(order, [], 'init 失败时页面生命周期不该继续')
  } finally {
    console.error = original
    resetKitForTests()
  }
})

test('createKitApp 在 configure 之后调用 startStartup；接线存在且受幂等保护', () => {
  const src = read('src/app/create-kit-app.tsx')
  assert.match(src, /startStartup\(options\.startup\)/, 'createKitApp 没把 startup 接到调度器')
  assert.match(src, /startup\?: StartupHooks/, 'CreateKitAppOptions 缺 startup 选项')
  const start = src.indexOf('startStartup(options.startup)')
  const configure = src.indexOf('configure(createTaroFaces')
  assert.ok(start > configure, 'startStartup 必须在 configure 之后（init 常要用平台能力）')
})

test('出口登记：KitPageBase 随 kit-page 出口，startup 是内部模块不公开', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.exports['./kit-page'], '缺 ./kit-page 出口')
  assert.equal(pkg.exports['./page-base'], undefined, 'page-base 已并入 kit-page，不该再有独立出口')
  assert.equal(pkg.exports['./startup'], undefined, 'startup 调度器不该公开为子路径')
  assert.match(read('src/kit-page/index.ts'), /export \{ KitPageBase \}/, 'kit-page 出口没带 KitPageBase')
  const check = read('scripts/check.mjs')
  assert.doesNotMatch(check, /'\.\/page-base'/, 'check.mjs 还留着已删的 page-base 出口')
  assert.match(check, /42 条出口 = 39 条 src 入口/, '出口计数未同步')
  assert.ok(pkg.exports['./behaviors'], '缺 ./behaviors 出口')
  assert.match(read('src/kit-page/index.ts'), /export \{ KitComponentBase \}/, 'kit-page 出口没带 KitComponentBase')
})

test('KitComponentBase：子组件方法在页面对应相位完成后自动调用，消费方不写 await', async () => {
  resetKitForTests()
  const order = []
  let releaseInit
  const initGate = new Promise((resolve) => { releaseInit = resolve })
  startStartup({ init: () => initGate })

  class Home extends KitPageBase {
    onWillMount() { order.push('page:will') }
    onDidMount() { order.push('page:did') }
    onDidShow() { order.push('page:show') }
  }
  class Card extends KitComponentBase {
    onWillMount() { order.push('child:will') }
    onDidMount() { order.push('child:did') }
    onDidShow() { order.push('child:show') }
  }
  const page = new Home({})
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  // Node 无页面栈：页面构造时发布的表落在 fallback，子组件挂载按同一身份读取。
  const child = new Card({})
  child.componentDidMount()
  await tick()
  assert.deepEqual(order, [], '页面相位未兑现前子组件方法不该调用')

  releaseInit()
  await tick()
  // 子组件三相位串行；页面 show 与子组件 did 都挂在页面 did 之后，两者相对顺序不是契约。
  assert.deepEqual(order.filter((name) => name.startsWith('child:')), ['child:will', 'child:did', 'child:show'], '子组件相位必须按 will → did → show 串行')
  assert.deepEqual(order.filter((name) => name.startsWith('page:')), ['page:will', 'page:did', 'page:show'])
  assert.ok(order.indexOf('page:will') < order.indexOf('child:will'), 'child:will 必须在 page:will 之后')
  assert.ok(order.indexOf('page:did') < order.indexOf('child:did'), 'child:did 必须在 page:did 之后')
  assert.ok(order.indexOf('page:show') < order.indexOf('child:show'), 'child:show 必须在 page:show 之后')
  resetKitForTests()
})

test('KitComponentBase：晚挂载与卸载后的边界', async () => {
  resetKitForTests()
  const order = []
  startStartup(undefined)
  class Home extends KitPageBase {
    onDidMount() { order.push('page:did') }
  }
  const page = new Home({})
  page.componentDidMount()
  await tick()

  class Late extends KitComponentBase {
    onDidMount() { order.push('late:did') }
  }
  const late = new Late({})
  late.componentDidMount()
  await tick()
  assert.deepEqual(order, ['page:did', 'late:did'], '相位已兑现后挂载的子组件应立即执行')

  class Gone extends KitComponentBase {
    onDidMount() { order.push('gone:did') }
  }
  setPageGates({ willMount: new Promise(() => {}), didMount: new Promise(() => {}), didShow: new Promise(() => {}), stopped: () => false }, {})
  const gone = new Gone({})
  gone.componentDidMount()
  gone.componentWillUnmount()
  await tick()
  assert.deepEqual(order, ['page:did', 'late:did'], '卸载后兑现的相位不该再调子组件方法')
  resetKitForTests()
})

test('KitComponentBase：init 失败时页面钩子与子组件方法都不调用', async () => {
  resetKitForTests()
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args) }
  const order = []
  try {
    startStartup({ init: () => Promise.reject(new Error('gate-boom')) })
    class Home extends KitPageBase {}
    class Card extends KitComponentBase {
      onWillMount() { order.push('will') }
      onDidMount() { order.push('did') }
      onDidShow() { order.push('show') }
    }
    const page = new Home({})
    page.componentWillMount()
    page.componentDidMount()
    page.componentDidShow()
    const child = new Card({})
    child.componentDidMount()
    await getStartupReady().catch(() => {})
    await tick()
    assert.deepEqual(order, [], '启动门失败时子组件不该继续')
  } finally {
    console.error = original
    resetKitForTests()
  }
})

test('KitPageBase 卸载：按构造期 key 回收本页相位表，不动当前栈顶页', async () => {
  resetKitForTests()
  startStartup(undefined)
  setPageKeyProvider(() => 'pages/a')
  class A extends KitPageBase {}
  const a = new A({})
  const gatesA = getPageGates()
  assert.notEqual(gatesA, OPEN_PAGE_GATES, '构造期应登记本页相位表')
  // 卸载发生在已跳到 B 页之后：当下身份是 B，不能拿它删表。
  setPageKeyProvider(() => 'pages/b')
  class B extends KitPageBase {}
  const b = new B({})
  const gatesB = getPageGates()
  assert.notEqual(gatesB, gatesA, '两页各有一张表')
  a.componentWillUnmount()
  assert.equal(getPageGates(), gatesB, 'A 卸载不该动 B 的表')
  setPageKeyProvider(() => 'pages/a')
  assert.equal(getPageGates(), OPEN_PAGE_GATES, 'A 的表项应已回收')
  // 门在卸载时全部兑现，stopped 为真，等待方据此跳过。
  await gatesA.willMount
  await gatesA.didMount
  await gatesA.didShow
  assert.equal(gatesA.stopped(), true)
  b.componentWillUnmount()
  setPageKeyProvider(() => '')
  resetKitForTests()
})

test('KitPageBase 卸载：同 key 重登记时只删自己那张（严格模式双构造）', async () => {
  resetKitForTests()
  startStartup(undefined)
  setPageKeyProvider(() => 'pages/dup')
  class Page extends KitPageBase {}
  const old = new Page({})
  const oldGates = getPageGates()
  const fresh = new Page({})
  const freshGates = getPageGates()
  assert.notEqual(freshGates, oldGates, '后构造的实例覆盖登记')
  old.componentWillUnmount()
  assert.equal(getPageGates(), freshGates, '旧实例卸载不能删掉新实例的表')
  fresh.componentWillUnmount()
  assert.equal(getPageGates(), OPEN_PAGE_GATES, '新实例卸载后表项才回收')
  setPageKeyProvider(() => '')
  resetKitForTests()
})

test('KitPageBase 卸载：init 等待期卸载也兑现三门，且不调页面钩子', async () => {
  resetKitForTests()
  let releaseInit
  startStartup({ init: () => new Promise((resolve) => { releaseInit = resolve }) })
  setPageKeyProvider(() => 'pages/pending')
  const order = []
  class Page extends KitPageBase {
    onWillMount() { order.push('will') }
    onDidMount() { order.push('did') }
    onDidShow() { order.push('show') }
  }
  const page = new Page({})
  const gates = getPageGates()
  class Card extends KitComponentBase {
    onDidMount() { order.push('child:did') }
  }
  const child = new Card({})
  child.componentDidMount()
  await tick()
  assert.deepEqual(order, [], 'init 未完成前钩子都不该跑')
  page.componentWillUnmount()
  await gates.willMount
  await gates.didMount
  await gates.didShow
  child.componentWillUnmount()
  releaseInit()
  await tick()
  assert.deepEqual(order, [], '卸载后 init 兑现，页面与子组件钩子都不再跑')
  assert.equal(getPageGates(), OPEN_PAGE_GATES)
  setPageKeyProvider(() => '')
  resetKitForTests()
})

test('KitPageBase 卸载：无页面身份的 fallback 表同样回收', async () => {
  resetKitForTests()
  startStartup(undefined)
  setPageKeyProvider(() => '')
  class Page extends KitPageBase {}
  const page = new Page({})
  assert.notEqual(getPageGates(), OPEN_PAGE_GATES, '空身份页登记到 fallback')
  page.componentWillUnmount()
  assert.equal(getPageGates(), OPEN_PAGE_GATES, 'fallback 恢复为默认门')
  resetKitForTests()
})

test('StrictMode 复挂：门表与分享补回，相位不重跑', async () => {
  resetKitForTests()
  startStartup(undefined)
  setPageKeyProvider(() => 'pages/strict')
  const order = []
  class Page extends KitPageBase {
    share = { title: 'strict' }
    onWillMount() { order.push('will') }
    onDidMount() { order.push('did') }
    onDidShow() { order.push('show') }
  }
  const page = new Page({})
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  await tick()
  page.componentWillUnmount()
  assert.equal(page.onShareAppMessage({ from: 'menu' }), undefined, '卸载后分享关闭')
  // React 严格模式的「模拟卸载后复挂」：cWM 不会重跑，只会再来一次 cDM
  page.componentDidMount()
  await tick()
  assert.equal(page.onShareAppMessage({ from: 'menu' })?.title, 'strict', '复挂后分享要补回')
  assert.notEqual(getPageGates(), OPEN_PAGE_GATES, '复挂后门表要补回')
  assert.deepEqual(order, ['will', 'did', 'show'], '相位跑过就不该重跑')
  page.componentWillUnmount()
  setPageKeyProvider(() => '')
  resetKitForTests()
})

test('组件基类：卸载后恢复的相位不再跑宿主钩子', async () => {
  resetKitForTests()
  startStartup(undefined)
  setPageKeyProvider(() => 'pages/unmount')
  const order = []
  let releaseHook
  const hookGate = new Promise((resolve) => { releaseHook = resolve })
  class Card extends KitComponentBase {
    async onWillMount() {
      order.push('will:start')
      await hookGate
      order.push('will:end')
    }
    onDidMount() { order.push('did') }
    onDidShow() { order.push('show') }
  }
  const card = new Card({})
  card.componentDidMount()
  await tick()
  card.componentWillUnmount()
  releaseHook()
  await tick()
  assert.deepEqual(order, ['will:start', 'will:end'], '卸载后不能再进入 did / show 相位')
  setPageKeyProvider(() => '')
  resetKitForTests()
})
