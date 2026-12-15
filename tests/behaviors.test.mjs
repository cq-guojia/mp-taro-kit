/**
 * 业务行为（behaviors）回归：单套 / 多套、钩子顺序与中止、方法注入与宿主优先、
 * params 每相位重读、scope、组件相位串联、注册校验与复位。
 *
 * React 是 peer，root 解析不到；用 registerHooks 给 dist 的基类喂一个最小 Component 桩，
 * 只验证调度时序，不验证渲染——渲染由 render.test.mjs 负责。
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
const { startStartup } = await import('../dist/app/startup.js')
const { KitPageBase } = await import('../dist/kit-page/KitPageBase.js')
const { KitComponentBase } = await import('../dist/kit-page/KitComponentBase.js')
const { getPageGates } = await import('../dist/kit-page/page-gates.js')
const { setBehaviorRegistry, getBehaviorRegistry } = await import('../dist/behaviors/registry.js')

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('单套：行为 on* → 宿主钩子 → after*，方法平铺且 this 为宿主', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  setBehaviorRegistry({
    behaviors: {
      onWillMount() {
        record.push('behavior:will')
        this.marked = 'ok'
      },
      afterWillMount() {
        record.push(`behavior:after:${this.marked}`)
      },
      methods: {
        can(action) {
          return this.props.allowed === true && action === 'edit'
        },
      },
    },
  })
  class Home extends KitPageBase {
    onWillMount() {
      record.push('host:will')
      this.methodResult = this.can('edit')
    }
    onDidMount() {
      record.push('host:did')
    }
    onDidShow() {
      record.push('host:show')
    }
  }
  const page = new Home({ allowed: true })
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  await tick()
  assert.deepEqual(record, ['behavior:will', 'host:will', 'behavior:after:ok', 'host:did', 'host:show'])
  assert.equal(page.methodResult, true, '方法在宿主 onWillMount 时已注入且 this 绑定宿主')
  resetKitForTests()
})

test('多套：按宿主声明序执行，params 每相位重读，方法挂命名空间', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  setBehaviorRegistry({
    behaviors: {
      order: {
        onWillMount(params) {
          record.push(`order:will:${params.step}`)
        },
        afterWillMount(params) {
          record.push(`order:after:${params.step}`)
        },
        methods: {
          touch() {
            return this.props.allowed === true
          },
        },
      },
      marketing: {
        onWillMount(params) {
          record.push(`marketing:will:${params.tag}`)
        },
      },
    },
  })
  class Home extends KitPageBase {
    behaviors = { marketing: { tag: 'm' }, order: { step: 1 } }
    onWillMount() {
      record.push('host:will')
      this.touched = this.order.touch()
      this.hasMarketingBag = this.marketing !== undefined
      this.behaviors.order.step = 2
    }
  }
  const page = new Home({ allowed: true })
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  await tick()
  assert.deepEqual(record, [
    'marketing:will:m',
    'order:will:1',
    'host:will',
    'order:after:2',
  ])
  assert.equal(page.touched, true, '多套方法挂在 this.<分组>.<方法>()')
  assert.equal(page.hasMarketingBag, false, '没有方法的分组不注入命名空间')
  resetKitForTests()
})

test('scope：page / component 各自生效，不写即 both', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  setBehaviorRegistry({
    behaviors: {
      pageOnly: { scope: 'page', onWillMount() { record.push('page:will') } },
      componentOnly: { scope: 'component', onWillMount() { record.push('component:will') } },
      both: { onWillMount() { record.push('both:will') } },
    },
  })
  class Home extends KitPageBase {
    behaviors = { pageOnly: {}, componentOnly: {}, both: {} }
  }
  class Card extends KitComponentBase {
    behaviors = { pageOnly: {}, componentOnly: {}, both: {} }
  }
  const page = new Home({})
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  const child = new Card({})
  child.componentDidMount()
  await tick()
  assert.deepEqual(record, ['page:will', 'both:will', 'component:will', 'both:will'])
  resetKitForTests()
})

test('中止：on* 返回 false 后宿主钩子与后续相位都不跑，相位门照常兑现', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  setBehaviorRegistry({
    behaviors: {
      onWillMount() {
        record.push('behavior:will')
        return false
      },
      afterWillMount() {
        record.push('behavior:afterWill')
      },
    },
  })
  class Home extends KitPageBase {
    onWillMount() { record.push('host:will') }
    onDidMount() { record.push('host:did') }
    onDidShow() { record.push('host:show') }
  }
  const page = new Home({})
  page.componentWillMount()
  page.componentDidMount()
  page.componentDidShow()
  await tick()
  assert.deepEqual(record, ['behavior:will'])
  const gates = getPageGates()
  await gates.willMount
  await gates.didMount
  await gates.didShow
  assert.equal(gates.stopped(), false, '行为中止不是启动失败，相位门仍兑现')
  resetKitForTests()
})

test('after* 返回 false：宿主钩子照跑，后续相位不再执行', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  setBehaviorRegistry({
    behaviors: {
      afterWillMount() {
        record.push('behavior:afterWill')
        return false
      },
      onDidMount() { record.push('behavior:did') },
    },
  })
  class Home extends KitPageBase {
    onWillMount() { record.push('host:will') }
    onDidMount() { record.push('host:did') }
  }
  const page = new Home({})
  page.componentWillMount()
  page.componentDidMount()
  await tick()
  assert.deepEqual(record, ['host:will', 'behavior:afterWill'])
  resetKitForTests()
})

test('行为抛错只记日志，不影响其他行为与宿主钩子', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args) }
  try {
    setBehaviorRegistry({
      behaviors: {
        bad: {
          onWillMount() { throw new Error('bad-boom') },
        },
        good: {
          onWillMount() { record.push('good:will') },
        },
      },
    })
    class Home extends KitPageBase {
      behaviors = { bad: {}, good: {} }
      onWillMount() { record.push('host:will') }
    }
    const page = new Home({})
    page.componentWillMount()
    await tick()
    assert.deepEqual(record, ['good:will', 'host:will'])
    assert.ok(
      errors.some((args) => args.some((item) => String(item).includes('bad') || item instanceof Error)),
      '行为抛错应打带行为名的日志',
    )
  } finally {
    console.error = original
    resetKitForTests()
  }
})

test('注入冲突：宿主已有同名方法时保留宿主实现，不覆盖', async () => {
  resetKitForTests()
  startStartup(undefined)
  const warnings = []
  const original = console.warn
  console.warn = (...args) => { warnings.push(args) }
  try {
    setBehaviorRegistry({
      behaviors: {
        methods: {
          can() { return 'behavior' },
        },
      },
    })
    class Home extends KitPageBase {
      can() { return 'host' }
    }
    const page = new Home({})
    page.componentWillMount()
    await tick()
    assert.equal(page.can(), 'host')
    assert.ok(warnings.length > 0, '同名冲突应有告警')
  } finally {
    console.warn = original
    resetKitForTests()
  }
})

test('注册校验：形状判别与保留键、方法必须是函数、scope 只能是三档', () => {
  resetKitForTests()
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
    () => setBehaviorRegistry({ behaviors: { onWillMount: true } }),
    /必须是函数/,
  )
  assert.throws(
    () => setBehaviorRegistry({ behaviors: [] }),
    /必须是对象/,
  )
  assert.doesNotThrow(() => setBehaviorRegistry({ behaviors: {} }), '空对象按空分组字典处理，不抛')
  resetKitForTests()
})

test('resetKitForTests 清空行为注册表，形状判别认单套与分组字典', () => {
  resetKitForTests()
  setBehaviorRegistry({ behaviors: { onWillMount() {} } })
  assert.notEqual(getBehaviorRegistry().single, undefined, '含钩子键应判成单套')
  assert.equal(getBehaviorRegistry().named.size, 0)

  setBehaviorRegistry({ behaviors: { order: { onWillMount() {} } } })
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

test('多套：宿主没写 behaviors 时整页不跑行为、不注入命名空间、不告警', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  const warnings = []
  const original = console.warn
  console.warn = (...args) => { warnings.push(args) }
  try {
    setBehaviorRegistry({
      behaviors: {
        order: {
          onWillMount() { record.push('order:will') },
          methods: { can() { return true } },
        },
      },
    })
    class Home extends KitPageBase {
      onWillMount() {
        record.push('host:will')
        this.groupBag = this.order
      }
    }
    const page = new Home({})
    page.componentWillMount()
    await tick()
    assert.deepEqual(record, ['host:will'])
    assert.equal(page.groupBag, undefined, '未选择的分组不注入命名空间')
    assert.equal(warnings.length, 0, '没写 behaviors 是正常情况，不告警')
  } finally {
    console.warn = original
    resetKitForTests()
  }
})

test('多套：宿主 behaviors 不是对象时告警一次并按未选择处理', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  const warnings = []
  const original = console.warn
  console.warn = (...args) => { warnings.push(args) }
  try {
    setBehaviorRegistry({
      behaviors: {
        order: { onWillMount() { record.push('order:will') } },
      },
    })
    class Home extends KitPageBase {
      behaviors = 'order'
      onWillMount() { record.push('host:will') }
      onDidMount() { record.push('host:did') }
    }
    const page = new Home({})
    page.componentWillMount()
    page.componentDidMount()
    await tick()
    assert.deepEqual(record, ['host:will', 'host:did'])
    assert.equal(warnings.length, 1, '写错类型只告警一次，不逐相位刷屏')
  } finally {
    console.warn = original
    resetKitForTests()
  }
})

test('单套：宿主写了 behaviors 字段也被忽略，方法仍平铺在宿主上', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  setBehaviorRegistry({
    behaviors: {
      onWillMount() { record.push('single:will') },
      methods: { can() { return 'flat' } },
    },
  })
  class Home extends KitPageBase {
    behaviors = { order: {} }
    onWillMount() {
      record.push(`host:${this.can()}`)
      this.groupBag = this.order
    }
  }
  const page = new Home({})
  page.componentWillMount()
  await tick()
  assert.deepEqual(record, ['single:will', 'host:flat'])
  assert.equal(page.groupBag, undefined, '单套不读宿主 behaviors，也不注入分组')
  resetKitForTests()
})

test('单套：组件同样注入方法，this 绑定组件实例', async () => {
  resetKitForTests()
  startStartup(undefined)
  setBehaviorRegistry({
    behaviors: {
      methods: { who() { return this } },
    },
  })
  class Card extends KitComponentBase {
    onWillMount() { this.same = this.who() === this }
  }
  const card = new Card({})
  card.componentDidMount()
  await tick()
  assert.equal(card.same, true)
  resetKitForTests()
})

test('重设注册表：新实例用新实现，已挂载实例保留旧方法与旧行为', async () => {
  resetKitForTests()
  startStartup(undefined)
  const record = []
  setBehaviorRegistry({
    behaviors: {
      onWillMount() { record.push('v1:will') },
      methods: { can() { return 'v1' } },
    },
  })
  class Home extends KitPageBase {
    onWillMount() { record.push(`host:${this.can()}`) }
  }
  const first = new Home({})
  first.componentWillMount()
  await tick()
  setBehaviorRegistry({
    behaviors: {
      onWillMount() { record.push('v2:will') },
      methods: { can() { return 'v2' } },
    },
  })
  const second = new Home({})
  second.componentWillMount()
  await tick()
  assert.deepEqual(record, ['v1:will', 'host:v1', 'v2:will', 'host:v2'])
  assert.equal(first.can(), 'v1', '已挂载实例的方法不跟着注册表换')
  resetKitForTests()
})
