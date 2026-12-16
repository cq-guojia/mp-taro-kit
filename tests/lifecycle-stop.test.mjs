/**
 * 生命周期停止：stopLifecycle 停后续相位、清门与 loading、通知页面与全局回调；
 * 基类不判断页面是否退出、不告警、不自动跳转，跳转由业务负责；组件停止只影响自己。
 *
 * React 是 peer，root 解析不到；用 registerHooks 给 dist 喂最小 Component 桩，只验证调度与通知时序。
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
const { KitPageBase } = await import('../dist/kit-page/KitPageBase.js')
const { KitComponentBase } = await import('../dist/kit-page/KitComponentBase.js')
const { setPageKeyProvider, setPageRouteProvider } = await import('../dist/utils/page-route.js')
const { setLifecycleStopHandler } = await import('../dist/app/lifecycle-stop.js')
const { setBehaviorRegistry } = await import('../dist/behaviors/registry.js')
const { sharedLoadingSlot } = await import('../dist/loading/state.js')

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function setupPage() {
  resetKitForTests()
  setPageKeyProvider(() => 'page-1')
  setPageRouteProvider(() => 'pages/demo/index')
}

test('onWillMount 里停止：后续相位不跑，页面与全局回调都收到 payload 与 route', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler((payload, page) => {
    calls.push(['global', payload, page.route])
  })
  const page = new KitPageBase({})
  page.onWillMount = () => {
    page.stopLifecycle({ reason: 'no-auth' })
  }
  page.onDidMount = () => {
    calls.push(['did'])
  }
  page.onDidShow = () => {
    calls.push(['show'])
  }
  page.onLifecycleStop = (payload) => {
    calls.push(['page', payload])
  }
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  await tick()
  await tick()
  page.componentWillUnmount()
  assert.deepEqual(calls.map((item) => item[0]), ['page', 'global'], '先页面后全局，did/show 不跑')
  assert.equal(calls[0][1].reason, 'no-auth', 'payload 原样传给页面回调')
  assert.equal(calls[1][2], 'pages/demo/index', '全局回调拿到构造期快照的 route')
})

test('页面回调返回 false：不执行全局回调', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler(() => {
    calls.push('global')
  })
  const page = new KitPageBase({})
  page.onWillMount = () => page.stopLifecycle({ reason: 'handled' })
  page.onLifecycleStop = () => {
    calls.push('page')
    return false
  }
  page.componentWillMount()
  page.componentDidMount()
  await silent(async () => {
    await tick()
    await tick()
  })
  page.componentWillUnmount()
  assert.deepEqual(calls, ['page'], '返回 false 表示自行接管')
})

test('页面没写 onLifecycleStop：直接执行全局回调', async () => {
  setupPage()
  const calls = []
  setLifecycleStopHandler((payload) => {
    calls.push(payload)
  })
  const page = new KitPageBase({})
  page.onWillMount = () => page.stopLifecycle({ reason: 'no-auth' })
  page.componentWillMount()
  page.componentDidMount()
  await silent(async () => {
    await tick()
    await tick()
  })
  page.componentWillUnmount()
  assert.deepEqual(calls, [{ reason: 'no-auth' }])
})

test('幂等：重复停止只通知一次，也不再跑后续相位', async () => {
  setupPage()
  let globalCount = 0
  let pageCount = 0
  setLifecycleStopHandler(() => {
    globalCount += 1
  })
  const page = new KitPageBase({})
  page.onWillMount = () => {
    page.stopLifecycle({ step: 1 })
    page.stopLifecycle({ step: 2 })
  }
  page.onLifecycleStop = () => {
    pageCount += 1
  }
  page.componentWillMount()
  page.componentDidMount()
  await silent(async () => {
    await tick()
    await tick()
  })
  page.componentWillUnmount()
  assert.equal(pageCount, 1)
  assert.equal(globalCount, 1)
})

test('卸载后调用停止：不再通知', async () => {
  setupPage()
  let called = 0
  setLifecycleStopHandler(() => {
    called += 1
  })
  const page = new KitPageBase({})
  page.componentWillUnmount()
  page.stopLifecycle({ reason: 'late' })
  await tick()
  assert.equal(called, 0)
})

test('停止清本页 loading，不清别页', async () => {
  setupPage()
  const slot = sharedLoadingSlot()
  const mine = slot.show('page-1', 'submit')
  const other = slot.show('page-2', 'submit')
  const page = new KitPageBase({})
  await silent(async () => {
    page.stopLifecycle()
    await tick()
  })
  assert.equal(slot.getScopeSnapshot('page-1').active, false, '本页句柄已清')
  assert.equal(slot.getScopeSnapshot('page-2').active, true, '别页不受影响')
  page.componentWillUnmount()
  slot.hide(other)
  slot.hide(mine)
})

test('组件停止只停自己：页面相位与页面回调不受影响', async () => {
  setupPage()
  const calls = []
  let globalCount = 0
  setLifecycleStopHandler(() => {
    globalCount += 1
  })
  const page = new KitPageBase({})
  page.onDidMount = () => {
    calls.push('page-did')
  }
  page.onLifecycleStop = () => {
    calls.push('page-stopped')
  }
  page.componentWillMount()
  const component = new KitComponentBase({})
  component.onWillMount = () => component.stopLifecycle({ from: 'component' })
  component.onDidMount = () => {
    calls.push('component-did')
  }
  component.componentDidMount()
  page.componentDidMount()
  await tick()
  await tick()
  assert.ok(calls.includes('page-did'), '页面继续执行')
  assert.ok(!calls.includes('component-did'), '组件后续相位被停')
  assert.ok(!calls.includes('page-stopped'), '组件停止不通知页面')
  assert.equal(globalCount, 0, '组件停止不执行全局回调')
})

test('onDidMount 里停止：onDidShow 不再执行', async () => {
  setupPage()
  const page = new KitPageBase({})
  let show = 0
  page.onDidMount = () => page.stopLifecycle({ from: 'did' })
  page.onDidShow = () => {
    show += 1
  }
  await silent(async () => {
    page.componentWillMount()
    page.componentDidMount()
    page.componentDidShow()
    await tick()
    await tick()
  })
  assert.equal(show, 0, 'did 停止后 show 不跑')
})

test('onDidShow 里停止：再次显示不再进入', async () => {
  setupPage()
  const page = new KitPageBase({})
  let count = 0
  page.onDidShow = () => {
    count += 1
    page.stopLifecycle({ from: 'show' })
  }
  await silent(async () => {
    page.componentWillMount()
    page.componentDidMount()
    page.componentDidShow()
    await tick()
    await tick()
    page.componentDidShow()
    await tick()
  })
  assert.equal(count, 1, '停止后再次 show 不再执行')
})

test('行为 on* 里停止：宿主钩子与 after* 都跳过', async () => {
  setupPage()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onWillMount() {
        calls.push('behavior-will')
        this.stopLifecycle({ from: 'behavior' })
      },
      afterWillMount() {
        calls.push('behavior-after')
      },
    },
  })
  const page = new KitPageBase({})
  page.onWillMount = () => {
    calls.push('host-will')
  }
  await silent(async () => {
    page.componentWillMount()
    await tick()
    await tick()
  })
  assert.deepEqual(calls, ['behavior-will'], '停止后同相位宿主钩子与 after* 都不跑')
})

test('页面回调抛错：记日志后仍执行全局回调', async () => {
  setupPage()
  let global = 0
  setLifecycleStopHandler(() => {
    global += 1
  })
  const page = new KitPageBase({})
  page.onWillMount = () => page.stopLifecycle()
  page.onLifecycleStop = () => {
    throw new Error('boom')
  }
  const errors = []
  const original = console.error
  console.error = (...args) => errors.push(args.join(' '))
  try {
    page.componentWillMount()
    page.componentDidMount()
    await tick()
    await tick()
    assert.equal(global, 1, '页面回调失败不阻断全局兜底')
    assert.ok(
      errors.some((message) => message.includes('onLifecycleStop')),
      '错误要有日志',
    )
  } finally {
    console.error = original
  }
})

test('页面回调里卸载：全局回调不再执行', async () => {
  setupPage()
  let global = 0
  setLifecycleStopHandler(() => {
    global += 1
  })
  const page = new KitPageBase({})
  page.onWillMount = () => page.stopLifecycle()
  page.onLifecycleStop = () => {
    page.componentWillUnmount()
  }
  page.componentWillMount()
  page.componentDidMount()
  await tick()
  await tick()
  assert.equal(global, 0, '页面已卸载就不再调用全局')
})

test('同 key 旧实例停止：不清新实例 loading、不触发全局回调', async () => {
  setupPage()
  let global = 0
  setLifecycleStopHandler(() => {
    global += 1
  })
  const first = new KitPageBase({})
  new KitPageBase({})
  const slot = sharedLoadingSlot()
  const handle = slot.show('page-1', 'submit')
  first.stopLifecycle()
  await tick()
  assert.equal(global, 0, '被覆盖的旧实例不替新实例触发全局')
  assert.equal(slot.getScopeSnapshot('page-1').active, true, '新实例 loading 不被旧实例清')
  slot.hide(handle)
})

test('全局回调抛错：只记日志，不影响后续', async () => {
  setupPage()
  setLifecycleStopHandler(() => {
    throw new Error('global-boom')
  })
  const page = new KitPageBase({})
  page.onWillMount = () => page.stopLifecycle()
  const errors = []
  const original = console.error
  console.error = (...args) => errors.push(args.join(' '))
  try {
    page.componentWillMount()
    page.componentDidMount()
    await tick()
    await tick()
    assert.ok(
      errors.some((message) => message.includes('kitPage.onLifecycleStop')),
      '全局回调异常要有日志',
    )
  } finally {
    console.error = original
  }
  page.componentWillUnmount()
})

test('挂载时重新登记：真正挂载的实例胜出，先构造的实例停止不影响它', async () => {
  setupPage()
  let global = 0
  setLifecycleStopHandler(() => {
    global += 1
  })
  const first = new KitPageBase({})
  const second = new KitPageBase({})
  first.componentWillMount()
  const slot = sharedLoadingSlot()
  const handle = slot.show('page-1', 'submit')
  second.stopLifecycle()
  await tick()
  assert.equal(global, 0, '被丢弃的实例不触发全局')
  assert.equal(slot.getScopeSnapshot('page-1').active, true, '被丢弃的实例不清活实例 loading')
  slot.hide(handle)
})

test('route 首次为空时补取，拿到后不再漂移', () => {
  resetKitForTests()
  setPageKeyProvider(() => 'page-1')
  let route = ''
  setPageRouteProvider(() => route)
  const page = new KitPageBase({})
  assert.equal(page.route, '', '身份未就绪时为空串')
  route = 'pages/pay/index'
  assert.equal(page.route, 'pages/pay/index', '首次读取时补取')
  route = 'pages/other/index'
  assert.equal(page.route, 'pages/pay/index', '拿到后固定，不随导航漂移')
})

async function silent(run) {
  const original = console.error
  console.error = () => {}
  try {
    await run()
  } finally {
    console.error = original
  }
}

test('接线自检：全局回调挂在 kitPage 下、停止不复用卸载标志、复位包含新单例', () => {
  const pageBase = read('src/kit-page/KitPageBase.tsx')
  const componentBase = read('src/kit-page/KitComponentBase.tsx')
  const app = read('src/app/create-kit-app.tsx')
  const reset = read('src/testing/reset.ts')
  assert.match(pageBase, /stopLifecycle\(payload\?: unknown\): void/, '页面基类缺 stopLifecycle')
  assert.match(pageBase, /lifecycleStopped/, '页面基类缺独立停止标志')
  assert.match(pageBase, /stopped: \(\) => this\.startupFailed \|\| this\.stopped \|\| this\.lifecycleStopped/, '门要同时认启动失败、卸载与停止')
  assert.match(pageBase, /sharedLoadingSlot\(\)\.clear\(this\.registeredKey\)/, '停止要清本页 loading')
  assert.match(pageBase, /if \(this\.startupFailed \|\| this\.stopped \|\| this\.lifecycleStopped\) return undefined/, '分享要同时认启动失败、卸载与停止')
  assert.match(pageBase, /ownsPageGates\(this\.registeredKey, this\.gatesToken\)/, '停止要校验实例身份')
  assert.match(pageBase, /setPageGates\(this\.gates, this\.gatesToken\)/, '挂载时要按当前身份重登记')
  assert.match(componentBase, /stopLifecycle\(payload\?: unknown\): void/, '组件基类缺 stopLifecycle')
  assert.match(componentBase, /!this\.lifecycleStopped/, '组件 canRun 要认自身停止')
  assert.match(app, /setLifecycleStopHandler\(options\.kitPage\?\.onLifecycleStop\)/, 'createKitApp 没接全局回调')
  assert.match(app, /setPageRouteProvider\(currentPageRouteFromTaro\)/, 'createKitApp 没注入路由读取器')
  assert.match(reset, /resetLifecycleStopForTests\(\)/, '测试复位缺停止回调')
  assert.match(reset, /deleteSingleton\('page-route'\)/, '测试复位缺路由单例')
})
