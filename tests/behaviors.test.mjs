/**
 * 业务行为：注册表形状判别、调度清单与默认参数、路由上下文、相位钩子顺序、
 * 宿主选择（跳过 / 覆盖 / 完整调度）、方法句柄、中止与容错。
 *
 * 行为不再注入宿主实例：方法随 `behaviors` 返回值交给调用方，钩子不绑定 `this`。
 * 核心是纯逻辑，不依赖 React / Taro，直接驱动即可。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')

const { resetKitForTests } = await import(join(root, 'dist/testing/index.js'))
const { createPageLifecycle, createComponentLifecycle } = await import(
  join(root, 'dist/kit-page/lifecycle-core.js')
)
const { setBehaviorRegistry, getBehaviorRegistry } = await import(join(root, 'dist/behaviors/registry.js'))
const { setPageKeyProvider, setPageRouteProvider } = await import(join(root, 'dist/utils/page-route.js'))
const { getPageScope, OPEN_PAGE_SCOPE } = await import(join(root, 'dist/kit-page/page-scope.js'))

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup() {
  resetKitForTests()
  setPageKeyProvider(() => 'page-1')
  setPageRouteProvider(() => 'pages/demo/index')
}

async function settle(times = 3) {
  for (let index = 0; index < times; index += 1) await tick()
}

async function mountAndRun(options) {
  const page = createPageLifecycle(options)
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await settle()
  return page
}

function withWarnings(fn) {
  const warnings = []
  const original = console.warn
  console.warn = (...args) => {
    warnings.push(args)
  }
  return Promise.resolve()
    .then(() => fn(warnings))
    .finally(() => {
      console.warn = original
    })
}

test('单套：行为 on* → 宿主回调 → after*，钩子拿路由上下文，方法平铺在返回值上', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onLoad(context, selection) {
        calls.push(['behavior:load', context, selection])
      },
      afterLoad(context) {
        calls.push(['behavior:afterLoad', context.route])
      },
      onShow(context, selection) {
        calls.push(['behavior:show', context, selection])
      },
      afterShow() {
        calls.push('behavior:afterShow')
      },
      methods: { ping: () => 'pong' },
    },
  })
  const page = createPageLifecycle({
    onLoad: (ctx) => calls.push(['host:load', ctx]),
    onShow: () => calls.push('host:show'),
  })
  assert.equal(typeof page.behaviors.ping, 'function', '句柄在相位前就可用')
  assert.equal(page.behaviors.ping(), 'pong')
  page.publish()
  page.load({ id: 1 })
  page.ready()
  page.show()
  await settle()
  const context = { route: 'pages/demo/index', params: { id: 1 } }
  assert.deepEqual(calls, [
    ['behavior:load', context, undefined],
    ['host:load', context],
    ['behavior:afterLoad', 'pages/demo/index'],
    ['behavior:show', context, undefined],
    'host:show',
    'behavior:afterShow',
  ])
})

test('多套：按调度数组顺序执行，默认参数与覆盖参数浅合并，params 每相位重读，方法挂命名空间', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      order: {
        onLoad(context, params) {
          calls.push(['order:load', context.route, params.n, params.mode])
        },
        onShow(context, params) {
          calls.push(['order:show', context.route, params.n, params.mode])
        },
        methods: { id: () => 'order' },
      },
      auth: {
        onLoad(context, params) {
          calls.push(['auth:load', context.route, params.n])
        },
        methods: { id: () => 'auth' },
      },
    },
    schedule: [
      ['order', { n: 1, mode: 'default' }],
      ['auth', { n: 2 }],
    ],
  })
  const orderParams = { n: 10 }
  const page = createPageLifecycle({
    behaviors: [['order', orderParams], ['auth', { n: 20 }]],
    onLoad: () => calls.push('host:load'),
  })
  assert.equal(page.behaviors.order.id(), 'order')
  assert.equal(page.behaviors.auth.id(), 'auth')
  page.behaviors.order.id = 'changed'
  assert.equal(page.behaviors.auth.id(), 'auth', '分组方法互不影响')
  page.publish()
  page.load({})
  await page.scope.load
  orderParams.n = 11
  page.ready()
  page.show()
  await settle()
  assert.deepEqual(calls, [
    ['order:load', 'pages/demo/index', 10, 'default'],
    ['auth:load', 'pages/demo/index', 20],
    'host:load',
    ['order:show', 'pages/demo/index', 11, 'default'],
  ])
})

test('scope：page / component 各自生效，不写即 both', async () => {
  setup()
  const record = []
  setBehaviorRegistry({
    behaviors: {
      pageOnly: { scope: 'page', onLoad() { record.push('page:only') } },
      componentOnly: { scope: 'component', onLoad() { record.push('component:only') } },
      both: { onLoad() { record.push('both') } },
    },
  })
  const selection = ['pageOnly', 'componentOnly', 'both']
  const page = createPageLifecycle({ behaviors: selection })
  page.publish()
  page.load({})
  const component = createComponentLifecycle({ behaviors: selection })
  component.load()
  await settle(2)
  assert.deepEqual(
    [...record].sort(),
    ['both', 'both', 'component:only', 'page:only'],
    'scope 各取各的',
  )
})

test('中止：onLoad 返回 false 后宿主回调与后续相位都不跑，相位门照常兑现', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      guard: {
        onLoad: () => {
          calls.push('behavior:load')
          return false
        },
        afterLoad: () => calls.push('behavior:afterLoad'),
        onShow: () => calls.push('behavior:show'),
      },
    },
  })
  const page = createPageLifecycle({
    behaviors: ['guard'],
    onLoad: () => calls.push('host:load'),
    onShow: () => calls.push('host:show'),
  })
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await settle(2)
  await page.scope.firstShow
  assert.deepEqual(calls, ['behavior:load'], '宿主回调与 after* 都跳过')
})

test('afterLoad 返回 false：宿主回调照跑，后续相位不再执行', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      guard: {
        afterLoad: () => {
          calls.push('behavior:afterLoad')
          return false
        },
      },
    },
  })
  const page = createPageLifecycle({
    behaviors: ['guard'],
    onLoad: () => calls.push('host:load'),
    onShow: () => calls.push('host:show'),
  })
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await settle(2)
  await page.scope.firstShow
  assert.deepEqual(calls, ['host:load', 'behavior:afterLoad'])
})

test('行为抛错只记日志，不影响其他行为与宿主回调', async () => {
  setup()
  const record = []
  const errors = []
  const original = console.error
  console.error = (...args) => errors.push(args)
  try {
    setBehaviorRegistry({
      behaviors: {
        bad: { onLoad() { throw new Error('bad-boom') } },
        good: { onLoad() { record.push('good:load') } },
      },
    })
    const page = createPageLifecycle({
      behaviors: ['bad', 'good'],
      onLoad: () => record.push('host:load'),
    })
    page.publish()
    page.load({})
    await settle(2)
    assert.deepEqual(record, ['good:load', 'host:load'])
    assert.equal(errors.length, 1)
  } finally {
    console.error = original
  }
})

test('注册校验：形状判别与保留键、方法必须是函数、scope 只能是三档', () => {
  setup()
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { methods: {}, order: {} } }),
    /同一个对象里不能既有/,
    '一套配置的字段与分组名同时出现要当场抛，不能猜一半、静默忽略一半',
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { methods: { can: 1 } } } }),
    /必须是函数/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { scope: 'unknown' } } }),
    /scope/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { onload() {} } } }),
    /behaviors\.order\.onload 不是可识别的行为字段/,
    '多套分组里拼错的钩子名要当场抛，不能静默忽略',
  )
  assert.throws(() => setBehaviorRegistry({ behaviors: { onLoad: true } }), /必须是函数/)
  assert.throws(() => setBehaviorRegistry({ behaviors: [] }), /必须是对象/)
  assert.doesNotThrow(() => setBehaviorRegistry({ behaviors: {} }), '空对象按空分组字典处理，不抛')
})

test('默认调度 校验：只配多套、引用已注册分组、条目形状合法且不重复', () => {
  setup()
  assert.throws(
    () => setBehaviorRegistry({ schedule: ['order'] }),
    /需要同时注册多套/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { onLoad() {} }, schedule: ['order'] }),
    /单套 behaviors 不支持默认调度/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { onLoad() {} } }, schedule: ['missing'] }),
    /引用了未注册的分组 missing/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { onLoad() {} } }, schedule: ['order', 'order'] }),
    /分组 order 重复/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { onLoad() {} } }, schedule: [['order', {}, 'extra']] }),
    /元组长度只能是 1 或 2/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { onLoad() {} } }, schedule: [123] }),
    /必须是组名字符串/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { order: { onLoad() {} } }, schedule: 'order' }),
    /必须是数组/,
  )

  // 三种写法（全带参数 / 只写组名 / 混写）都归一化成同一形状。
  assert.doesNotThrow(() => {
    setBehaviorRegistry({
      behaviors: {
        A: { onLoad() {} },
        B: { onLoad() {} },
        C: { onLoad() {} },
      },
      schedule: [['A', { editable: false }], 'B', ['C', { level: 1 }]],
    })
  })
  assert.deepEqual(getBehaviorRegistry().defaultSchedule, [
    { group: 'A', params: { editable: false } },
    { group: 'B', params: undefined },
    { group: 'C', params: { level: 1 } },
  ])
})

test('resetKitForTests 清空行为注册表与默认调度', () => {
  setup()
  setBehaviorRegistry({ behaviors: { onLoad() {} } })
  assert.notEqual(getBehaviorRegistry().single, undefined, '含钩子键应判成单套')
  assert.equal(getBehaviorRegistry().named.size, 0)

  setBehaviorRegistry({
    behaviors: { order: { onLoad() {} } },
    schedule: ['order'],
  })
  assert.equal(getBehaviorRegistry().single, undefined, '只有分组名应判成多套')
  assert.equal(getBehaviorRegistry().named.size, 1)
  assert.equal(getBehaviorRegistry().defaultSchedule.length, 1)

  resetKitForTests()
  assert.equal(getBehaviorRegistry().single, undefined)
  assert.equal(getBehaviorRegistry().named.size, 0)
  assert.equal(getBehaviorRegistry().defaultSchedule.length, 0)
})

test('createKitApp 接线：withBehaviors 集成每次重设注册表且不进总指纹', () => {
  const src = read('src/app/create-kit-app.tsx')
  const options = read('src/app/options.ts')
  const integration = read('src/app/integrations/behaviors.ts')
  assert.match(options, /behaviors\?: KitIntegration<BehaviorsIntegrationOptions>/, 'CreateKitAppOptions 缺 behaviors 集成字段')
  assert.match(integration, /export function withBehaviors\(/, '缺 withBehaviors builder')
  assert.match(integration, /replay: 'always'/, 'behaviors 应每次重设')
  assert.match(integration, /apply: \(\) => setBehaviorRegistry\(/, 'withBehaviors 没重设行为注册表')
  assert.match(integration, /cleanup: \(\) => setBehaviorRegistry\(\{\}\)/, 'withBehaviors 缺席时要清空注册表')
  assert.doesNotMatch(src, /setBehaviorRegistry|from ['"][^'"]*behaviors/, 'core 不该静态引用行为域实现')
  assert.match(src, /runIntegrationPhase\(integrations, 'always'/, 'core 缺 always 相位调度')

  const reset = read('src/testing/reset.ts')
  assert.match(reset, /resetBehaviorsForTests\(\)/, '复位入口没复位行为注册表')
  assert.match(reset, /resetPageLifecycleSlotForTests\(\)/, '复位入口没复位页面生命周期共享槽')
  assert.match(reset, /deleteSingleton\('behaviors'\)/, '复位入口没丢弃行为单例')
  assert.match(reset, /deleteSingleton\('page-lifecycle-cores'\)/, '复位入口没丢弃页面生命周期共享槽单例')
})

test('多套：不写 behaviors 时按默认调度顺序与参数执行', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      A: { onLoad(context, params) { calls.push(['A', context.route, params]) } },
      B: { onLoad() { calls.push('B') } },
      C: { onLoad(_context, params) { calls.push(['C', params]) } },
    },
    schedule: [['A', { editable: false }], ['C', { level: 1 }]],
  })
  const page = await mountAndRun({ onLoad: () => calls.push('host:load') })
  assert.deepEqual(calls, [
    ['A', 'pages/demo/index', { editable: false }],
    ['C', { level: 1 }],
    'host:load',
  ])
  assert.equal(page.behaviors.B, undefined, '未调度的分组不返回句柄')
})

test('调度参数里的类实例原样保留，不得被冻结', () => {
  setup()
  class Handlers {
    run() { return 'ok' }
  }
  const handlers = new Handlers()
  setBehaviorRegistry({
    behaviors: { A: { onLoad() {} } },
    schedule: [['A', { handlers }]],
  })
  const registry = getBehaviorRegistry()
  const params = registry.defaultSchedule[0].params
  assert.equal(params.handlers, handlers, '不可克隆实例应原样返回')
  assert.equal(Object.isFrozen(handlers), false, '不得冻结调用方传入的类实例')
})

test('多套：没有默认调度且页面不写时整页不跑行为、不告警', async () => {
  setup()
  const record = []
  await withWarnings(async (warnings) => {
    setBehaviorRegistry({
      behaviors: {
        order: {
          onLoad() {
            record.push('order:load')
          },
          methods: { can: () => true },
        },
      },
    })
    const page = await mountAndRun({ onLoad: () => record.push('host:load') })
    assert.deepEqual(record, ['host:load'])
    assert.equal(page.behaviors.order, undefined, '未调度的分组不返回句柄')
    assert.equal(warnings.length, 0, '没写 behaviors 是正常情况，不告警')
  })
})

test('多套：behaviors 不是 null / 数组 / 普通对象时告警一次并按不执行处理', async () => {
  setup()
  await withWarnings(async (warnings) => {
    const behaviorCalls = []
    setBehaviorRegistry({ behaviors: { order: { onLoad() { behaviorCalls.push('order:load') } } } })
    const invalidValues = ['order', 1, true, Symbol('order'), () => 'order']
    for (const value of invalidValues) {
      const record = []
      const page = createPageLifecycle({
        behaviors: value,
        onLoad: () => {
          record.push('host:load')
          void page.behaviors
        },
        onShow: () => record.push('host:show'),
      })
      page.publish()
      page.load({})
      page.ready()
      page.show()
      await settle(2)
      assert.deepEqual(record, ['host:load', 'host:show'], `非法 behaviors ${String(value)} 不得执行任何行为`)
      assert.deepEqual(behaviorCalls, [], `非法 behaviors ${String(value)} 的行为钩子一次都不能执行`)
      assert.equal(warnings.length, invalidValues.indexOf(value) + 1, '每种非法值只告警一次')
    }
  })
})

test('单套：behaviors: null 跳过全部行为与方法；其他选择仍被忽略', async () => {
  setup()
  setBehaviorRegistry({
    behaviors: {
      onLoad() {},
      methods: { single: () => 'single' },
    },
  })
  const skipped = await mountAndRun({ behaviors: null })
  assert.equal(skipped.behaviors.single, undefined, 'null 跳过行为，也不返回方法句柄')

  const ignored = await mountAndRun({ behaviors: ['whatever'] })
  assert.equal(ignored.behaviors.single(), 'single', '单套不看其他选择字段')
  assert.equal(ignored.behaviors.whatever, undefined)
})

test('多套：behaviors: null 一组都不跑，也不返回句柄', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: { A: { onLoad() { calls.push('A') }, methods: { can: () => true } } },
    schedule: ['A'],
  })
  const page = await mountAndRun({ behaviors: null, onLoad: () => calls.push('host') })
  assert.deepEqual(calls, ['host'])
  assert.equal(page.behaviors.A, undefined)
})

test('多套：对象覆盖只改默认调度参数，不改组与顺序，浅合并且保留未覆盖键', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      A: { onLoad(_context, params) { calls.push(['A', params]) } },
      B: { onLoad(_context, params) { calls.push(['B', params]) } },
      C: { onLoad(_context, params) { calls.push(['C', params]) } },
    },
    schedule: [
      ['A', { editable: false, mode: 'view' }],
      ['B', { editable: false }],
      ['C', { level: 1 }],
    ],
  })
  await mountAndRun({
    behaviors: { A: { editable: true }, B: { editable: true } },
  })
  assert.deepEqual(calls, [
    ['A', { editable: true, mode: 'view' }],
    ['B', { editable: true }],
    ['C', { level: 1 }],
  ])

  // 覆盖对象里写默认调度之外的组：告警一次并忽略，调度仍按默认。
  const unknown = []
  await withWarnings(async (warnings) => {
    const second = await mountAndRun({
      behaviors: { A: { editable: true }, D: { x: 1 } },
      onLoad: () => unknown.push('host'),
    })
    assert.equal(warnings.length, 1)
    assert.equal(second.behaviors.D, undefined)
  })
  assert.deepEqual(unknown, ['host'])
})

test('多套：默认参数不是对象时页面覆盖整体替换', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: { A: { onLoad(_context, params) { calls.push(params) } } },
    schedule: [['A', 'plain']],
  })
  await mountAndRun({ behaviors: { A: { nested: true } } })
  assert.deepEqual(calls, [{ nested: true }])
})

test('多套：调度数组完整替换默认，未写参数沿用该组默认参数，写了参数浅合并', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      A: { onLoad(_context, params) { calls.push(['A', params]) } },
      B: { onLoad(_context, params) { calls.push(['B', params]) } },
      C: { onLoad(_context, params) { calls.push(['C', params]) } },
    },
    schedule: [
      ['A', { mode: 'view', editable: false }],
      ['C', { level: 1 }],
    ],
  })
  const page = await mountAndRun({
    behaviors: ['A', ['B', { editable: true }]],
  })
  assert.deepEqual(calls, [
    ['A', { mode: 'view', editable: false }],
    ['B', { editable: true }],
  ])
  assert.equal(page.behaviors.C, undefined, 'C 不在调度里，不执行也不返回句柄')
})

test('多套：调度数组里的非法项、未知组、重复组各告警一次并跳过，合法项照跑', async () => {
  setup()
  const calls = []
  await withWarnings(async (warnings) => {
    setBehaviorRegistry({
      behaviors: {
        A: { onLoad() { calls.push('A') } },
        B: { onLoad() { calls.push('B') } },
      },
    })
    await mountAndRun({
      behaviors: ['A', ['A'], { group: 'B' }, ['missing'], ['B']],
    })
    assert.deepEqual(calls, ['A', 'B'])
    // 每种告警类型只告警一次（tag 维度去重），本用例覆盖 duplicate-group / invalid-schedule / unknown-group
    assert.equal(warnings.length, 3, '三种告警类型各一次，不同类型互不吞')
  })
})

test('单套：组件同样拿到方法句柄', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onLoad() {
        calls.push('behavior:load')
      },
      methods: { shared: () => 'ok' },
    },
  })
  const component = createComponentLifecycle({ onLoad: () => calls.push('component:load') })
  component.load()
  await tick()
  assert.equal(component.behaviors.shared(), 'ok')
  assert.deepEqual(calls, ['behavior:load', 'component:load'])
})

test('多套：组件不写选择时走 默认调度', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      A: { onLoad() { calls.push('A') } },
      B: { onLoad() { calls.push('B') } },
    },
    schedule: ['A'],
  })
  const component = createComponentLifecycle({ onLoad: () => calls.push('host') })
  component.load()
  await tick()
  assert.deepEqual(calls, ['A', 'host'])
})

test('路由上下文：onLoad 固定 route / params 快照，后续 show / hide / unload 不随栈顶漂移', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      probe: {
        onLoad(context) { calls.push(['load', context.route, context.params]) },
        onShow(context) { calls.push(['show', context.route, context.params]) },
        onHide(context) { calls.push(['hide', context.route, context.params]) },
        onUnload(context) { calls.push(['unload', context.route, context.params]) },
      },
    },
    schedule: ['probe'],
  })
  const page = createPageLifecycle({})
  page.publish()
  page.load({ id: 7 })
  page.ready()
  // 导航到新页：后续相位仍应拿到本页 onLoad 时的快照。
  setPageKeyProvider(() => 'page-2')
  setPageRouteProvider(() => 'pages/other/index')
  page.show()
  await settle(2)
  page.hide()
  await settle(2)
  page.unload()
  await settle(3)
  const context = ['pages/demo/index', { id: 7 }]
  assert.deepEqual(calls, [
    ['load', ...context],
    ['show', ...context],
    ['hide', ...context],
    ['unload', ...context],
  ])
})

test('路由上下文：页面行为共享同一个可写 params，直接改立即生效且不受原始入参后续变化影响', async () => {
  setup()
  const seen = []
  setBehaviorRegistry({
    behaviors: {
      first: {
        onLoad(context) {
          assert.equal(Object.isFrozen(context.params), false, '页面行为 params 可写')
          context.params.id = 99
          context.params.qrcode = 'QR_1'
          delete context.params.scene
        },
      },
      second: {
        onLoad(context) {
          seen.push([context.params.id, context.params.qrcode, 'scene' in context.params])
        },
      },
    },
    schedule: ['first', 'second'],
  })
  const input = { id: 1, scene: 'qr' }
  const page = createPageLifecycle({})
  page.publish()
  page.load(input)
  input.id = 2
  await settle(1)
  assert.deepEqual(seen, [[99, 'QR_1', false]], '后一个行为看到前一个的直接修改')
})

test('路由上下文：组件行为 params 保持冻结只读，不能改页面参数', async () => {
  setup()
  const seen = []
  setBehaviorRegistry({
    behaviors: {
      scope: 'component',
      onLoad(context) {
        assert.equal(Object.isFrozen(context.params), true, '组件行为 params 必须冻结')
        try {
          context.params.id = 99
        } catch {
          // 严格模式下写冻结对象抛 TypeError
        }
        seen.push(context.params.id)
      },
    },
  })
  const component = createComponentLifecycle({}, () => ({
    route: 'pages/demo/index',
    params: Object.freeze({ id: 7 }),
  }))
  component.load()
  await settle(1)
  assert.deepEqual(seen, [7], '组件行为写不进去')
})

test('生命周期相位：onHide / onUnload 按 行为 on* → 宿主回调 → after* 顺序执行', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onHide() { calls.push('behavior:hide') },
      afterHide() { calls.push('behavior:afterHide') },
      onUnload() { calls.push('behavior:unload') },
      afterUnload() { calls.push('behavior:afterUnload') },
    },
  })
  const page = createPageLifecycle({
    onHide: () => calls.push('host:hide'),
    onUnload: () => calls.push('host:unload'),
  })
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await settle(2)
  calls.length = 0
  page.hide()
  await settle(2)
  page.unload()
  await settle(3)
  assert.deepEqual(calls, [
    'behavior:hide',
    'host:hide',
    'behavior:afterHide',
    'behavior:unload',
    'host:unload',
    'behavior:afterUnload',
  ])
})

test('卸载：停止后不再执行 onUnload 相位；正常卸载先同步清资源再跑钩子', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onUnload() { calls.push('behavior:unload') },
      afterUnload() { calls.push('behavior:afterUnload') },
    },
  })
  const page = createPageLifecycle({
    onUnload: () => calls.push('host:unload'),
  })
  page.publish()
  page.load({})
  await settle(2)
  page.stop('x')
  page.unload()
  await settle(2)
  assert.deepEqual(calls, [], '已停止的页面卸载只清理，不再跑卸载钩子')
})

test('正常卸载先同步清资源，再按行为 → 宿主 → after 顺序跑 onUnload', async () => {
  setup()
  const calls = []
  const seen = []
  let page
  page = createPageLifecycle({
    onUnload: () => {
      calls.push('host:unload')
      seen.push(['host', getPageScope() === page.scope, page.scope.stopped()])
    },
  })
  setBehaviorRegistry({
    behaviors: {
      onUnload() {
        calls.push('behavior:unload')
        seen.push(['behavior', getPageScope() === page.scope, page.scope.stopped()])
      },
      afterUnload() { calls.push('behavior:afterUnload') },
    },
  })
  page.publish()
  page.load({})
  await settle(2)
  assert.equal(getPageScope(), page.scope, '挂载后当前页作用域已发布')
  calls.length = 0
  page.unload()
  assert.equal(getPageScope(), OPEN_PAGE_SCOPE, 'unload() 必须同步撤回页面作用域')
  assert.equal(page.scope.stopped(), true, 'unload() 必须同步进入停止态')
  await settle(3)
  assert.deepEqual(calls, ['behavior:unload', 'host:unload', 'behavior:afterUnload'])
  assert.ok(
    seen.length === 2 && seen.every(([, sameScope, stopped]) => sameScope === false && stopped === true),
    '卸载钩子执行时资源已同步清理且页面处于停止态',
  )
})

test('卸载：等待中的旧相位行为链不再进入后续行为钩子，迟到的 false 也不污染卸载相位', async () => {
  setup()
  const calls = []
  let release
  const pending = new Promise((resolve) => { release = resolve })
  let releaseUnload
  const unloadPending = new Promise((resolve) => { releaseUnload = resolve })
  setBehaviorRegistry({
    behaviors: {
      slow: {
        onLoad: async () => {
          calls.push('slow:start')
          await pending
          calls.push('slow:end')
          return false
        },
      },
      next: { onLoad: () => calls.push('next:load') },
      gate: {
        onUnload: async () => {
          calls.push('gate:unload:start')
          await unloadPending
          calls.push('gate:unload:end')
        },
      },
      tail: { onUnload: () => calls.push('tail:unload') },
    },
    schedule: ['slow', 'next', 'gate', 'tail'],
  })
  const page = createPageLifecycle({
    onLoad: () => calls.push('host:load'),
    onUnload: () => calls.push('host:unload'),
  })
  page.publish()
  page.load({})
  await settle(2)
  assert.deepEqual(calls, ['slow:start'])
  page.unload()
  release()
  await settle(2)
  releaseUnload()
  await settle(4)
  assert.ok(!calls.includes('next:load'), '卸载后同一 load 相位的后续行为钩子不能再执行')
  assert.ok(!calls.includes('host:load'), '卸载后宿主 onLoad 不能再执行')
  assert.ok(calls.includes('tail:unload'), '旧相位迟到的 false 不能中止正在进行的卸载行为链')
  assert.ok(calls.includes('host:unload'), '卸载相位仍要照常执行')
})

test('组件卸载后复挂：旧一轮异步钩子完成不能替新一轮兑现相位门', async () => {
  setup()
  const calls = []
  const releases = []
  const gates = [0, 1].map(() => new Promise((resolve) => { releases.push(resolve) }))
  let loadIndex = 0
  const component = createComponentLifecycle({
    onLoad: async () => {
      const index = loadIndex
      loadIndex += 1
      calls.push(`load:${index}:start`)
      await gates[index]
      calls.push(`load:${index}:end`)
    },
    onReady: () => calls.push('ready'),
  })
  component.load()
  await settle(1)
  component.dispose()
  component.activate()
  component.load()
  component.ready()
  await settle(2)
  assert.deepEqual(calls, ['load:0:start', 'load:1:start'], '复挂后 ready 必须等待新一轮 load')
  releases[0]()
  await settle(2)
  assert.deepEqual(calls, ['load:0:start', 'load:1:start', 'load:0:end'], '旧 load 完成不能替新一轮兑现 ready 门')
  releases[1]()
  await settle(2)
  assert.deepEqual(calls, ['load:0:start', 'load:1:start', 'load:0:end', 'load:1:end', 'ready'])
})

test('重设注册表：句柄按实例固定，新实例用新实现', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: { onLoad() { calls.push('v1:load') }, methods: { version: () => 'v1' } },
  })
  const first = createPageLifecycle({ onLoad: () => calls.push('host1:load') })
  assert.equal(first.behaviors.version(), 'v1', '句柄在首次读取后固定')
  setBehaviorRegistry({
    behaviors: { onLoad() { calls.push('v2:load') }, methods: { version: () => 'v2' } },
  })
  const second = createPageLifecycle({ onLoad: () => calls.push('host2:load') })
  assert.equal(second.behaviors.version(), 'v2')
  assert.equal(first.behaviors.version(), 'v1', '已挂载实例的句柄不跟着换')
  first.publish()
  first.load({})
  second.publish()
  second.load({})
  await settle(2)
  assert.equal(calls.filter((item) => item === 'v2:load').length, 2, '相位钩子按当前注册表执行')
  assert.deepEqual(calls.filter((item) => item.startsWith('host')), ['host1:load', 'host2:load'])
})

test('注册校验：单套拼错钩子名指出未知字段，不误报混用分组名', () => {
  setup()
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { onLoad() {}, onLooad() {} } }),
    /behaviors\.onLooad 不是可识别的行为字段/,
    '拼错钩子名要明确指出未知字段',
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { methods: {}, onboarding: {} } }),
    /同一个对象里不能既有/,
    '以 on 开头的合法分组名混写要报混用分组名',
  )
})

test('setBehaviorRegistry 原子：校验失败保留旧注册表，不留清空或半注册状态', () => {
  setup()
  setBehaviorRegistry({ behaviors: { A: { onLoad() {} } }, schedule: ['A'] })
  const before = getBehaviorRegistry()
  const oldNamed = before.named
  const oldDefault = before.defaultSchedule
  assert.throws(
    () => setBehaviorRegistry({ behaviors: { B: { onLoad() {} }, bad: { onload() {} } }, schedule: ['B'] }),
    /behaviors\.bad\.onload/,
  )
  assert.equal(getBehaviorRegistry().named, oldNamed, '分组校验失败不能替换旧分组表')
  assert.equal(getBehaviorRegistry().defaultSchedule, oldDefault, '分组校验失败不能替换旧默认调度')
  assert.equal(getBehaviorRegistry().named.has('A'), true)
  assert.equal(getBehaviorRegistry().named.has('B'), false)

  assert.throws(
    () => setBehaviorRegistry({ behaviors: { B: { onLoad() {} } }, schedule: ['missing'] }),
    /引用了未注册的分组 missing/,
  )
  assert.equal(getBehaviorRegistry().named, oldNamed, '默认调度校验失败不能替换旧分组表')
  assert.equal(getBehaviorRegistry().named.has('A'), true)
  assert.equal(getBehaviorRegistry().named.has('B'), false)
})

test('注册表冻结：调用方后续修改配置、methods 与默认参数不影响运行期', async () => {
  setup()
  const seen = []
  const config = {
    onShow() {
      seen.push('original')
    },
    methods: { ping: () => 'pong' },
  }
  setBehaviorRegistry({ behaviors: config })
  const registry = getBehaviorRegistry()
  assert.equal(Object.isFrozen(registry.single), true, '单套配置应冻结')
  assert.equal(Object.isFrozen(registry.single.methods), true, 'methods 表应冻结')
  config.onShow = () => seen.push('mutated')
  config.methods.ping = () => 'mutated'
  const page = createPageLifecycle({})
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await settle(2)
  assert.deepEqual(seen, ['original'])
  assert.equal(page.behaviors.ping(), 'pong')

  const defaults = [['A', { level: 1 }]]
  const calls = []
  setBehaviorRegistry({
    behaviors: { A: { onLoad(_context, params) { calls.push(params) } } },
    schedule: defaults,
  })
  assert.equal(Object.isFrozen(getBehaviorRegistry().defaultSchedule), true, '默认调度数组应冻结')
  assert.equal(Object.isFrozen(getBehaviorRegistry().defaultSchedule[0]), true, '调度条目应冻结')
  assert.equal(Object.isFrozen(getBehaviorRegistry().defaultSchedule[0].params), true, '对象参数应冻结')
  defaults.push(['A'])
  defaults[0][1].level = 9
  const second = createPageLifecycle({})
  second.publish()
  second.load({})
  await settle(2)
  assert.deepEqual(calls, [{ level: 1 }], '外部修改默认参数原对象不影响运行期')

  const arrayDefaults = [['A', [1]]]
  const arrays = []
  setBehaviorRegistry({
    behaviors: { A: { onLoad(_context, params) { arrays.push(params) } } },
    schedule: arrayDefaults,
  })
  assert.equal(Object.isFrozen(getBehaviorRegistry().defaultSchedule[0].params), true, '数组参数应冻结')
  arrayDefaults[0][1].push(2)
  const third = createPageLifecycle({})
  third.publish()
  third.load({})
  await settle(2)
  assert.deepEqual(arrays, [[1]], '外部修改数组参数原对象不影响运行期')
})

test('方法句柄：多套未配 methods 的分组在 behaviors 上是 undefined', async () => {
  setup()
  setBehaviorRegistry({
    behaviors: {
      A: { onLoad() {} },
      B: { methods: { ping: () => 'pong' } },
    },
    schedule: ['A', 'B'],
  })
  const page = createPageLifecycle({})
  page.publish()
  page.load({})
  await settle(2)
  assert.equal(page.behaviors.A, undefined)
  assert.equal(page.behaviors.B.ping(), 'pong')
})

test('路由上下文：context 顶层冻结，同一相位多个行为共享不可变快照', async () => {
  setup()
  const seen = []
  setBehaviorRegistry({
    behaviors: {
      first: {
        onShow(context) {
          assert.equal(Object.isFrozen(context), true, 'context 顶层必须冻结')
          try {
            context.route = 'hacked'
          } catch {
            // 严格模式下写冻结对象抛 TypeError，这里只验证最终快照没变。
          }
        },
      },
      second: {
        onShow(context) {
          seen.push(context.route)
        },
      },
    },
    schedule: ['first', 'second'],
  })
  const page = createPageLifecycle({})
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await settle(3)
  assert.deepEqual(seen, ['pages/demo/index'])
})
