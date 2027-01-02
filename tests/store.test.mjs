/**
 * store 底座自检：同值不通知 / 引用稳定 / id 隔离 / 跨副本同实例 / persist adapter / immer。
 * 在 Node 直接读 dist 产物，根工作区没有 react——任何把 React 打进 store 的改动都会在这里炸。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const light = await import(pathToFileURL(join(root, 'dist/store/index.js')).href)
const mod = await import(pathToFileURL(join(root, 'dist/store/with-middleware.js')).href)
const { createKitStore, setDefaultPersistStorage } = mod.default
const { resetKitForTests } = await import(pathToFileURL(join(root, 'dist/testing/index.js')).href)

function makeStorage(seed = {}) {
  const data = new Map(Object.entries(seed))
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  }
}

test('store 出口不含 React / Taro，Node 可直接加载', () => {
  assert.equal(typeof createKitStore, 'function')
  assert.equal(typeof resetKitForTests, 'function')
  assert.equal(typeof mod.StoreApi, 'undefined')
  assert.equal(typeof mod.StateCreator, 'undefined')
})

test('轻量 store 入口不带 zustand 中间件（尤其 immer），且与重型入口共享注册表', () => {
  assert.doesNotMatch(readFileSync(join(root, 'dist/store/index.js'), 'utf8'), /zustand\/middleware/)
  resetKitForTests()
  const init = (set) => ({ n: 0, setN: (v) => set({ n: v }) })
  const a = light.default.createKitStore(init, { id: 'shared-core' })
  const b = createKitStore(init, { id: 'shared-core' })
  assert.equal(a, b, '同 id 轻量与重型入口必须复用同一实例')
})

test('轻量 store 收到中间件选项时显式报错并指引迁移到 with-middleware', () => {
  resetKitForTests()
  const init = (set) => ({ n: 0, setN: (v) => set({ n: v }) })
  assert.throws(
    () => light.createKitStore(init, { id: 'lw-immer', immer: true }),
    /immer.*with-middleware/,
  )
  assert.throws(
    () => light.createKitStore(init, { id: 'lw-selector', subscribeWithSelector: true }),
    /subscribeWithSelector.*with-middleware/,
  )
  assert.throws(
    () => light.createKitStore(init, { id: 'lw-persist', persist: { name: 'x' } }),
    /persist.*with-middleware/,
  )
  assert.throws(
    () => light.createKitStore(init, { id: 'lw-combo', immer: true, persist: { name: 'x' } }),
    /immer \/ persist.*with-middleware/,
  )
  const ok = light.createKitStore(init, { id: 'lw-false', immer: false, subscribeWithSelector: false })
  assert.equal(ok.getState().n, 0)
})

test('同 id 返回同一实例，不同 id 互相隔离', () => {
  resetKitForTests()
  const make = (id) => createKitStore((set) => ({ n: 0, setN: (v) => set({ n: v }) }), { id })
  const a = make('a')
  const a2 = make('a')
  const b = make('b')
  assert.equal(a, a2, '同 id 必须返回同一实例')
  assert.notEqual(a, b, '不同 id 必须独立')
  a.getState().setN(7)
  assert.equal(b.getState().n, 0, 'a 的改动不能串到 b')
})

test('同值 setState 不通知，getSnapshot 引用稳定', () => {
  resetKitForTests()
  const store = createKitStore((set) => ({ n: 0, setN: (v) => set({ n: v }) }), { id: 'eq' })
  let hits = 0
  store.subscribe(() => hits++)
  const before = store.getState()
  store.getState().setN(0)
  assert.equal(hits, 0, '同值写入不应通知')
  assert.equal(store.getState(), before, '同值写入快照引用应稳定')
  store.getState().setN(1)
  assert.equal(hits, 1)
  assert.notEqual(store.getState(), before, '真变化应换引用')
})

test('函数型 updater 返回局部 state 时按 zustand 语义合并，不丢字段', () => {
  resetKitForTests()
  const store = createKitStore(
    (set) => ({ n: 0, m: 1, incN: () => set((s) => ({ n: s.n + 1 })) }),
    { id: 'functional' },
  )
  store.getState().incN()
  assert.equal(store.getState().n, 1)
  assert.equal(store.getState().m, 1, '函数 updater 返回的局部对象不能抹掉其他字段')
})

test('外部 api.setState 也走同值短路（含 persist 覆写后）', () => {
  resetKitForTests()
  const storage = makeStorage()
  const store = createKitStore(
    (set) => ({ n: 0, setN: (v) => set({ n: v }) }),
    { id: 'api-set', persist: { name: 'mptk.api-set', storage } },
  )
  let hits = 0
  store.subscribe(() => hits++)
  const before = store.getState()
  store.setState({ n: 0 })
  assert.equal(hits, 0, '外部 setState 同值不应通知')
  assert.equal(store.getState(), before, '外部 setState 同值引用应稳定')
  store.setState({ n: 2 })
  assert.equal(hits, 1)
})

test('immer：对象型同值 setState 同样短路，不通知不换引用', () => {
  resetKitForTests()
  const store = createKitStore(
    (set) => ({ nested: { count: 0 }, inc: () => set((s) => { s.nested.count += 1 }) }),
    { id: 'immer-eq' },
  )
  let hits = 0
  store.subscribe(() => hits++)
  const before = store.getState()
  store.setState({ nested: before.nested })
  assert.equal(hits, 0, 'immer 模式对象型同值写入不应通知')
  assert.equal(store.getState(), before)
})

test('immer：draft 写法变更与旧 root 不变', () => {
  resetKitForTests()
  const store = createKitStore(
    (set) => ({
      nested: { count: 0 },
      inc: () => set((s) => { s.nested.count += 1 }),
    }),
    { id: 'immer', immer: true },
  )
  const old = store.getState()
  store.getState().inc()
  const next = store.getState()
  assert.equal(next.nested.count, 1)
  assert.equal(old.nested.count, 0, '旧快照不应被污染')
  assert.notEqual(next.nested, old.nested)
})

test('subscribeWithSelector：只在选中字段变化时通知', () => {
  resetKitForTests()
  const store = createKitStore(
    (set) => ({ a: 0, b: 0, setB: (v) => set({ b: v }) }),
    { id: 'selector', subscribeWithSelector: true },
  )
  let hits = 0
  store.subscribe((s) => s.a, () => hits++)
  store.getState().setB(1)
  assert.equal(hits, 0, 'b 变化不该触发 a 的订阅')
})

test('未开 selector 时双参数订阅显式报错，不静默当普通 listener', () => {
  resetKitForTests()
  const store = createKitStore(() => ({ n: 0 }), { id: 'no-selector' })
  assert.throws(
    () => store.subscribe((s) => s.n, () => {}),
    /subscribeWithSelector/,
  )
})

test('persist：skipHydration 后可经自有控制口手动 rehydrate', async () => {
  resetKitForTests()
  const storage = makeStorage({ 'mptk.manual': JSON.stringify({ state: { n: 8 }, version: 0 }) })
  const store = createKitStore(
    (set) => ({ n: 0, setN: (v) => set({ n: v }) }),
    { id: 'manual', persist: { name: 'mptk.manual', storage, skipHydration: true } },
  )
  assert.equal(store.getState().n, 0, 'skipHydration 时不应自动回填')
  assert.equal(store.persist?.hasHydrated(), false)
  await store.persist.rehydrate()
  assert.equal(store.getState().n, 8, '手动 rehydrate 应回填存储值')
  assert.equal(store.persist.hasHydrated(), true)
})

test('persist：升版本走 migrate 并把新结构写回，不再静默丢数据', async () => {
  resetKitForTests()
  const storage = makeStorage({
    'mptk.migrate': JSON.stringify({ state: { theme: 'dark' }, version: 1 }),
  })
  const store = createKitStore(
    (set) => ({ themeMode: 'light', setMode: (v) => set({ themeMode: v }) }),
    {
      id: 'migrate',
      persist: {
        name: 'mptk.migrate',
        storage,
        version: 2,
        migrate: (state, from) => {
          assert.equal(from, 1)
          return { themeMode: state.theme }
        },
      },
    },
  )
  await store.persist.rehydrate()
  assert.equal(store.getState().themeMode, 'dark')
  const written = JSON.parse(storage.getItem('mptk.migrate'))
  assert.equal(written.version, 2, '迁移后应写回新版本号')
  assert.equal(written.state.themeMode, 'dark')
  assert.equal('theme' in written.state, false, '旧结构字段不应残留')
})

test('persist：升级无 migrate 会告警，除非显式 allowVersionReset', () => {
  resetKitForTests()
  const storage = makeStorage()
  const original = console.warn
  const warnings = []
  console.warn = (msg) => warnings.push(String(msg))
  try {
    createKitStore(() => ({ n: 0 }), {
      id: 'no-migrate',
      persist: { name: 'x', storage, version: 2 },
    })
    createKitStore(() => ({ n: 0 }), {
      id: 'allowed-reset',
      persist: { name: 'y', storage, version: 2, allowVersionReset: true },
    })
    createKitStore(() => ({ n: 0 }), {
      id: 'zero-version',
      persist: { name: 'z', storage, version: 0 },
    })
  } finally {
    console.warn = original
  }
  assert.equal(warnings.length, 1, '只有未声明接受重置的那次应告警')
  assert.match(warnings[0], /migrate/)
})

test('同 id 配置一致静默复用；配置不一致直接报错（不区分环境）', () => {
  resetKitForTests()
  const storage = makeStorage()
  const opts = { id: 'signature', persist: { name: 'a', storage } }
  const first = createKitStore(() => ({ n: 0 }), opts)
  const same = createKitStore(() => ({ n: 0 }), { ...opts, persist: { name: 'a', storage } })
  assert.equal(same, first, '同 id 且配置一致必须复用')

  const differentName = () => createKitStore(() => ({ n: 0 }), { id: 'signature', persist: { name: 'b', storage } })
  assert.throws(differentName, /配置不一致/, '同 id 换 persist.name 必须报错')
  assert.throws(
    () => createKitStore(() => ({ n: 0 }), { id: 'signature', subscribeWithSelector: true }),
    /配置不一致/,
    '同 id 换中间件开关必须报错',
  )
})

test('显式 storage 与默认落点是两种声明，同 id 混用报配置冲突', () => {
  resetKitForTests()
  const storage = makeStorage()
  createKitStore(() => ({ n: 0 }), { id: 'twice', persist: { name: 'x', storage } })
  setDefaultPersistStorage(storage)
  assert.throws(
    () => createKitStore(() => ({ n: 0 }), { id: 'twice', persist: { name: 'x' } }),
    /配置不一致/,
    '一处显式、一处走默认，落点不同不能复用同一实例',
  )
})

test('version 0 与省略视为同一声明，跨副本不误判冲突', () => {
  resetKitForTests()
  const storage = makeStorage()
  const first = createKitStore(() => ({ n: 0 }), { id: 'ver0', persist: { name: 'x', storage } })
  const second = createKitStore(() => ({ n: 0 }), { id: 'ver0', persist: { name: 'x', storage, version: 0 } })
  assert.equal(second, first, '省略 version 与显式 version:0 必须视为同一声明')
})

test('函数 updater 返回原始值按整体替换处理（zustand 语义）', () => {
  resetKitForTests()
  const store = createKitStore((set) => ({ n: 1, resetToNull: () => set(() => null) }), { id: 'primitive' })
  store.getState().resetToNull()
  assert.equal(store.getState(), null, '函数返回 null 应整体替换，不能被浅合并吞掉')
})

test('setState(fn, true) 显式报错，不静默丢字段', () => {
  resetKitForTests()
  const store = createKitStore(() => ({ n: 1, m: 2 }), { id: 'replace-fn' })
  assert.throws(() => store.setState((s) => ({ n: s.n + 1 }), true), /replace/)
})

test('persist：默认落点可直接用，未注册默认时给明确错误', async () => {
  resetKitForTests()
  assert.throws(
    () => createKitStore(() => ({ n: 0 }), { id: 'no-storage', persist: { name: 'x' } }),
    /找不到存储/,
    '既没显式 storage 也没默认落点时，必须报可读错误',
  )

  const storage = makeStorage()
  setDefaultPersistStorage(storage)
  const store = createKitStore(
    (set) => ({ n: 0, setN: (v) => set({ n: v }) }),
    { id: 'persisted-default', persist: { name: 'mptk.test' } },
  )
  store.getState().setN(5)
  await new Promise((r) => setTimeout(r, 0))
  assert.ok(storage.getItem('mptk.test'), '不传 storage 也应落到默认落点')
  assert.equal(JSON.parse(storage.getItem('mptk.test')).state.n, 5)

  const explicit = makeStorage()
  const custom = createKitStore(
    (set) => ({ n: 0, setN: (v) => set({ n: v }) }),
    { id: 'persisted-explicit', persist: { name: 'mptk.custom', storage: explicit } },
  )
  custom.getState().setN(7)
  await new Promise((r) => setTimeout(r, 0))
  assert.equal(JSON.parse(explicit.getItem('mptk.custom')).state.n, 7, '显式落点优先于默认')
})

test('跨副本：两个模块实例共享同一 registry', async () => {
  resetKitForTests()
  const url = pathToFileURL(join(root, 'dist/store/index.js')).href
  const first = await import(url)
  const second = await import(`${url}?copy=2`)
  const a = first.default.createKitStore((set) => ({ n: 0, setN: (v) => set({ n: v }) }), { id: 'cross' })
  const b = second.default.createKitStore((set) => ({ n: 0, setN: (v) => set({ n: v }) }), { id: 'cross' })
  assert.equal(a, b, '同一 id 跨模块副本应是同一实例')
  a.getState().setN(9)
  assert.equal(b.getState().n, 9)
})

test('同 id store 命中共享注册表时，本副本没有默认存储也能复用', () => {
  resetKitForTests()
  const storage = makeStorage()
  setDefaultPersistStorage(storage)
  const init = () => ({ n: 0 })
  const first = createKitStore(init, { id: 'probe-shared-reuse', persist: { name: 'p' } })
  // 模拟分包副本：本副本没注册过落点，但主包已经建好同 id store。
  setDefaultPersistStorage(undefined)
  const second = createKitStore(init, { id: 'probe-shared-reuse', persist: { name: 'p' } })
  assert.equal(first, second, '命中共享注册表时不该再要求本副本有存储')
})

test('persist 读失败：默认告警，并把错误交给 onRehydrateStorage', async () => {
  resetKitForTests()
  const warnings = []
  const original = console.warn
  console.warn = (...args) => warnings.push(args)
  try {
    const failing = {
      getItem: () => { throw new Error('decode boom') },
      setItem: () => {},
      removeItem: () => {},
    }
    const seen = []
    const store = createKitStore(
      (set) => ({ n: 0, setN: (v) => set({ n: v }) }),
      {
        id: 'persist-fail',
        persist: {
          name: 'mptk.persist-fail',
          storage: failing,
          onRehydrateStorage: () => (state, error) => { seen.push({ state, error }) },
        },
      },
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.equal(warnings.length, 1, '读失败必须告警，不能静默停在初始态')
    assert.match(String(warnings[0][0]), /水合失败/)
    assert.equal(seen.length, 1, '宿主回调必须收到一次水合结果')
    assert.match(String(seen[0].error), /decode boom/)
    assert.equal(store.getState().n, 0, '读失败时保持初始状态')
    assert.equal(store.persist?.hasHydrated(), false, '读失败不算水合完成')
  } finally {
    console.warn = original
  }
})
