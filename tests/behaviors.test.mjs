/**
 * 业务行为：注册表形状判别、相位钩子顺序、宿主选择、方法句柄、中止与容错。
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

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup() {
  resetKitForTests()
  setPageKeyProvider(() => 'page-1')
  setPageRouteProvider(() => 'pages/demo/index')
}

async function mountAndRun(options) {
  const page = createPageLifecycle(options)
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await tick()
  await tick()
  await tick()
  return page
}

test('单套：行为 on* → 宿主回调 → after*，方法平铺在返回值上', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      onLoad(params) {
        calls.push(['behavior:load', params])
      },
      afterLoad() {
        calls.push('behavior:afterLoad')
      },
      afterShow() {
        calls.push('behavior:afterShow')
      },
      methods: { ping: () => 'pong' },
    },
  })
  const page = createPageLifecycle({
    onLoad: (params) => calls.push(['host:load', params]),
    onShow: () => calls.push('host:show'),
  })
  assert.equal(typeof page.behaviors.ping, 'function', '句柄在相位前就可用')
  assert.equal(page.behaviors.ping(), 'pong')
  page.publish()
  page.load({ id: 1 })
  page.ready()
  page.show()
  await tick()
  await tick()
  assert.deepEqual(calls, [
    ['behavior:load', undefined],
    ['host:load', { id: 1 }],
    'behavior:afterLoad',
    'host:show',
    'behavior:afterShow',
  ])
})

test('多套：按宿主声明序执行，params 每相位重读，方法挂命名空间', async () => {
  setup()
  const calls = []
  setBehaviorRegistry({
    behaviors: {
      order: {
        onLoad(params) {
          calls.push(['order:load', params.n])
        },
        onShow(params) {
          calls.push(['order:show', params.n])
        },
        methods: { id: () => 'order' },
      },
      auth: {
        onLoad(params) {
          calls.push(['auth:load', params.n])
        },
        methods: { id: () => 'auth' },
      },
    },
  })
  const page = createPageLifecycle({
    behaviors: { order: { n: 1 }, auth: { n: 2 } },
    onLoad: () => calls.push('host:load'),
  })
  assert.equal(page.behaviors.order.id(), 'order')
  assert.equal(page.behaviors.auth.id(), 'auth')
  page.behaviors.order.id = 'changed'
  assert.equal(page.behaviors.auth.id(), 'auth', '分组方法互不影响')
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await tick()
  await tick()
  assert.deepEqual(calls, [
    ['order:load', 1],
    ['auth:load', 2],
    'host:load',
    ['order:show', 1],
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
  const page = createPageLifecycle({ behaviors: { pageOnly: {}, componentOnly: {}, both: {} } })
  page.publish()
  page.load({})
  const component = createComponentLifecycle({ behaviors: { pageOnly: {}, componentOnly: {}, both: {} } })
  component.load()
  await tick()
  await tick()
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
    behaviors: { guard: {} },
    onLoad: () => calls.push('host:load'),
    onShow: () => calls.push('host:show'),
  })
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await tick()
  await tick()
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
    behaviors: { guard: {} },
    onLoad: () => calls.push('host:load'),
    onShow: () => calls.push('host:show'),
  })
  page.publish()
  page.load({})
  page.ready()
  page.show()
  await tick()
  await tick()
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
      behaviors: { bad: {}, good: {} },
      onLoad: () => record.push('host:load'),
    })
    page.publish()
    page.load({})
    await tick()
    await tick()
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
  assert.throws(() => setBehaviorRegistry({ behaviors: { onLoad: true } }), /必须是函数/)
  assert.throws(() => setBehaviorRegistry({ behaviors: [] }), /必须是对象/)
  assert.doesNotThrow(() => setBehaviorRegistry({ behaviors: {} }), '空对象按空分组字典处理，不抛')
})

test('resetKitForTests 清空行为注册表，形状判别认单套与分组字典', () => {
  setup()
  setBehaviorRegistry({ behaviors: { onLoad() {} } })
  assert.notEqual(getBehaviorRegistry().single, undefined, '含钩子键应判成单套')
  assert.equal(getBehaviorRegistry().named.size, 0)

  setBehaviorRegistry({ behaviors: { order: { onLoad() {} } } })
  assert.equal(getBehaviorRegistry().single, undefined, '只有分组名应判成多套')
  assert.equal(getBehaviorRegistry().named.size, 1)

  resetKitForTests()
  assert.equal(getBehaviorRegistry().single, undefined)
  assert.equal(getBehaviorRegistry().named.size, 0)
})

test('createKitApp 接线：behaviors 挂在 kitPage 容器下、一个键两种形状，每次重设注册表且不进配置指纹', () => {
  const src = read('src/app/create-kit-app.tsx')
  assert.match(src, /kitPage\?: KitPageDefaults/, 'CreateKitAppOptions 缺 kitPage 容器')
  assert.match(src, /behaviors\?: KitBehaviorsOption/, 'KitPageDefaults 缺 behaviors 选项')
  assert.doesNotMatch(src, /options\.behaviors/, 'behaviors 只能从 kitPage 容器读')
  assert.match(
    src,
    /setBehaviorRegistry\(\{\s*behaviors: options\.kitPage\?\.behaviors/,
    'createKitApp 没从 kitPage 重设行为注册表',
  )
  const register = src.indexOf('setBehaviorRegistry({')
  const fingerprint = src.indexOf('state.fingerprint = fingerprint')
  assert.ok(fingerprint > 0 && register > fingerprint, '注册表重设必须在指纹块之后，每次调用都执行')
  assert.doesNotMatch(src, /fingerprintValue\(\{[^}]*behavior/, '行为注册不应进配置指纹')

  const reset = read('src/testing/reset.ts')
  assert.match(reset, /resetBehaviorsForTests\(\)/, '复位入口没复位行为注册表')
  assert.match(reset, /deleteSingleton\('behaviors'\)/, '复位入口没丢弃行为单例')
})

test('多套：宿主没写 behaviors 时整页不跑行为、不返回分组句柄、不告警', async () => {
  setup()
  const record = []
  const warnings = []
  const original = console.warn
  console.warn = (...args) => {
    warnings.push(args)
  }
  try {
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
    assert.equal(page.behaviors.order, undefined, '未选择的分组不返回句柄')
    assert.equal(warnings.length, 0, '没写 behaviors 是正常情况，不告警')
  } finally {
    console.warn = original
  }
})

test('多套：behaviors 不是对象时告警一次并按未选择处理', async () => {
  setup()
  const record = []
  const warnings = []
  const original = console.warn
  console.warn = (...args) => {
    warnings.push(args)
  }
  try {
    setBehaviorRegistry({ behaviors: { order: { onLoad() { record.push('order:load') } } } })
    const page = createPageLifecycle({
      behaviors: 'order',
      onLoad: () => {
        record.push('host:load')
        page.behaviors
      },
      onShow: () => record.push('host:show'),
    })
    page.publish()
    page.load({})
    page.ready()
    page.show()
    await tick()
    await tick()
    assert.deepEqual(record, ['host:load', 'host:show'])
    assert.equal(warnings.length, 1, '只告警一次')
  } finally {
    console.warn = original
  }
})

test('单套：宿主写了 behaviors 也被忽略，方法仍平铺', async () => {
  setup()
  setBehaviorRegistry({
    behaviors: {
      onLoad() {},
      methods: { single: () => 'single' },
    },
  })
  const page = await mountAndRun({ behaviors: { ignored: {} } })
  assert.equal(page.behaviors.single(), 'single', '单套不看选择字段')
  assert.equal(page.behaviors.ignored, undefined)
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
  await tick()
  await tick()
  assert.equal(calls.filter((item) => item === 'v2:load').length, 2, '相位钩子按当前注册表执行')
  assert.deepEqual(calls.filter((item) => item.startsWith('host')), ['host1:load', 'host2:load'])
})
