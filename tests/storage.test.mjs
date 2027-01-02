/**
 * storage 域自检：Result 四态 / TTL / namespace / batch / capabilities / raw 桥接。
 * 直接读 dist 产物，用内存 driver，不依赖 Taro。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const mod = (await import(pathToFileURL(join(root, 'dist/storage/index.js')).href)).default
const { createStorage, toStateStorage, jsonCodec, success, missing, expired, valueOrNull } = mod
const { resetKitForTests } = await import(pathToFileURL(join(root, 'dist/testing/index.js')).href)

function makeDriver(options = {}) {
  const data = new Map()
  const caps = { sync: true, async: true, batch: true, info: true, ...(options.capabilities ?? {}) }
  return {
    data,
    capabilities: caps,
    getSync: (k) => data.has(k) ? data.get(k) : null,
    setSync: (k, v) => data.set(k, v),
    removeSync: (k) => data.delete(k),
    get: async (k) => data.has(k) ? data.get(k) : null,
    set: async (k, v) => data.set(k, v),
    remove: async (k) => data.delete(k),
    batchGet: caps.batch ? async (keys) => keys.map((k) => data.has(k) ? data.get(k) : null) : undefined,
    batchSet: caps.batch ? async (entries) => {
      if (options.failBatchSet === true) throw new Error('quota exceeded')
      for (const e of entries) data.set(e.key, e.value)
    } : undefined,
    batchRemove: caps.batch ? async (keys) => {
      for (const k of keys) data.delete(k)
    } : undefined,
    infoSync: caps.info ? () => ({ keys: [...data.keys()], currentSize: data.size, limitSize: 100 }) : undefined,
    info: caps.info ? async () => ({ keys: [...data.keys()], currentSize: data.size, limitSize: 100 }) : undefined,
  }
}

test('storage 出口无 React / Taro 依赖，Result 四态可用', async () => {
  assert.equal(typeof createStorage, 'function')
  assert.equal(typeof toStateStorage, 'function')
  assert.equal(typeof jsonCodec.encode, 'function')

  resetKitForTests()
  const driver = makeDriver()
  const storage = createStorage({ namespace: 'order', driver })
  assert.deepEqual(await storage.get('missing'), { status: 'missing' })
  assert.equal((await storage.set('k', 1)).status, 'success')
  const read = await storage.get('k')
  assert.equal(read.status, 'success')
  assert.equal(read.value, 1)
})

test('namespace 隔离：不同域同名 key 不冲突，clear 只清本域', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const a = createStorage({ namespace: 'a', driver })
  const b = createStorage({ namespace: 'b', driver })
  await a.set('k', 'A')
  await b.set('k', 'B')
  assert.equal((await a.get('k')).value, 'A')
  assert.equal((await b.get('k')).value, 'B')
  assert.equal((await a.clear()).status, 'success')
  assert.equal((await a.get('k')).status, 'missing')
  assert.equal((await b.get('k')).value, 'B')
})

test('TTL：读判过期不删，cleanup 显式清理', async () => {
  resetKitForTests()
  const driver = makeDriver({ capabilities: { info: true } })
  const storage = createStorage({ namespace: 'ttl', driver, ttlMs: 1000 })
  await storage.set('k', 'v', { ttlMs: 1 })
  await new Promise((resolve) => setTimeout(resolve, 15))
  assert.equal((await storage.get('k')).status, 'expired')
  assert.equal((await storage.cleanup()).value, 1)
  assert.equal((await storage.get('k')).status, 'missing')
})

test('guard 校验脏数据报 decode，不把坏值带进 UI', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const storage = createStorage({ namespace: 'g', driver })
  await storage.set('k', { bad: 1 })
  const r = await storage.get('k', (v) => typeof v === 'object' && v !== null && 'n' in v)
  assert.equal(r.status, 'error')
  assert.equal(r.error.code, 'decode')
})

test('capabilities：不支持的 batch / info 返回 unsupported，不静默降级', async () => {
  resetKitForTests()
  const driver = makeDriver({ capabilities: { batch: false, info: false } })
  const storage = createStorage({ namespace: 'caps', driver })
  const many = await storage.getMany(['k'])
  assert.equal(many.failed[0].error.code, 'unsupported')
  assert.equal((await storage.keys()).status, 'error')
  assert.equal((await storage.info()).status, 'error')
})

test('sync 与 async 共用语义', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const storage = createStorage({ namespace: 'sync', driver })
  assert.equal(storage.setSync('k', 42).status, 'success')
  assert.equal(storage.getSync('k').value, 42)
  assert.equal((await storage.get('k')).value, 42)
  assert.equal(storage.hasSync('k').value, true)
  assert.equal(storage.removeSync('k').status, 'success')
  assert.equal(storage.getSync('k').status, 'missing')
})

test('toStateStorage：raw 字符串不双重 JSON，缺失返回 null', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const storage = createStorage({ namespace: 'persist', driver })
  const adapter = toStateStorage(storage)
  await adapter.setItem('state', '{"state":{"n":1},"version":0}')
  const raw = driver.data.get('mptk:persist:state')
  assert.equal(raw, '{"state":{"n":1},"version":0}')
  assert.equal(await adapter.getItem('state'), '{"state":{"n":1},"version":0}')
  assert.equal(await adapter.getItem('none'), null)
  await adapter.removeItem('state')
  assert.equal(await adapter.getItem('state'), null)
})

test('自定义 codec/ttlMs 不被 namespace 缓存吞掉', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const plain = createStorage({ namespace: 'same', driver })
  const custom = createStorage({
    namespace: 'same',
    driver,
    codec: {
      encode: (v) => ({ success: true, text: `X${JSON.stringify(v)}` }),
      decode: (t) => ({ success: true, value: JSON.parse(t.slice(1)) }),
    },
  })
  assert.notEqual(plain, custom, '带自定义配置的实例不该复用默认缓存实例')
  await custom.set('k', 2)
  assert.equal((await custom.get('k')).value, 2)
})

test('ttlMs=0 立即过期；非法 key 保留 invalid-key 而非 platform', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const storage = createStorage({ namespace: 'zero', driver })
  await storage.set('k', 1, { ttlMs: 0 })
  assert.equal((await storage.get('k')).status, 'expired')
  const bad = await storage.get('')
  assert.equal(bad.status, 'error')
  assert.equal(bad.error.code, 'invalid-key')
})

test('Date 走显式标记，普通日期字符串不被误还原', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const storage = createStorage({ namespace: 'date', driver })
  const d = new Date('2026-01-02T03:04:05.000Z')
  await storage.set('k', { when: d, text: '2026-01-02T03:04:05.000Z' })
  const r = await storage.get('k')
  assert.equal(r.status, 'success')
  assert.ok(r.value.when instanceof Date)
  assert.equal(r.value.when.toISOString(), d.toISOString())
  assert.equal(typeof r.value.text, 'string')
})

test('toJSON 绑定宿主 this 调用，序列化不抛错且 Date 标记照常还原', () => {
  class Money {
    constructor(amount) { this.amount = amount }
    toJSON() {
      if (this.amount === undefined) throw new TypeError('toJSON 内部读取 this 失败')
      return { amount: this.amount }
    }
  }
  const when = new Date('2026-01-02T03:04:05.000Z')
  const encoded = jsonCodec.encode({ money: new Money(12), when })
  assert.equal(encoded.success, true)
  const decoded = jsonCodec.decode(encoded.text)
  assert.equal(decoded.success, true)
  assert.deepEqual(decoded.value.money, { amount: 12 })
  assert.ok(decoded.value.when instanceof Date)
  assert.equal(decoded.value.when.toISOString(), when.toISOString())
})

test('顶层便捷函数按 namespace 复用实例', async () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  await mod.set('k', 'v', { namespace: 'global' })
  assert.equal((await mod.get('k', { namespace: 'global' })).value, 'v')
  assert.equal(driver.data.has('mptk:global:k'), true)
})

test('公开出口不带测试钩子：driver 替换与复位都不对外暴露', () => {
  resetKitForTests()
  assert.equal('clearDefaultStorageDriver' in mod, false, '复位钩子不该出现在 storage 公开出口')
  const storage = createStorage({ namespace: 'probe' })
  assert.equal('setDriverForTesting' in storage, false, '替换 driver 是内部动作，不该是实例方法')
})

test('前缀由参数决定：同 namespace 不同前缀是两个互不相干的域', async () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  const a = createStorage({ namespace: 'order', prefix: 'app-a:' })
  const b = createStorage({ namespace: 'order', prefix: 'app-b:' })
  assert.notEqual(a, b, '同 namespace 不同前缀不能复用同一个实例')
  assert.equal(a.prefix, 'app-a:')
  await a.set('k', 1)
  await b.set('k', 2)
  assert.equal(driver.data.has('app-a:order:k'), true)
  assert.equal(driver.data.has('app-b:order:k'), true)
  assert.equal((await a.get('k')).value, 1, '两个域读到各自的值，不串')
  assert.equal((await b.get('k')).value, 2)
  assert.deepEqual((await a.keys()).value, ['k'], '列键只认自己的前缀')
  // 不传前缀时落在库内置默认值：验的是「默认值真的参与拼接」，不是常量自比自。
  assert.equal(mod.prefixedKey('order', 'k'), `${mod.DEFAULT_STORAGE_PREFIX}order:k`)
  assert.equal(mod.storagePrefix({ prefix: 'x:' }), 'x:')
  assert.equal(mod.prefixedKey('order', 'k', { prefix: 'x:' }), 'x:order:k')
})

test('namespace 不能含冒号：防止相邻域被当成自己的前缀', () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  const store = createStorage({ namespace: 'order', driver })
  store.setSync('k', 1)
  assert.throws(
    () => createStorage({ namespace: 'order:legacy', driver }),
    (error) => error.code === 'invalid-key' && /不能包含/.test(error.message),
    '带冒号的 namespace 会与 order 抢同一前缀，必须拒绝',
  )
  store.clearSync()
  assert.equal(driver.data.size, 0)
})

test('历史 / 邻域键即使已存在也不会被 keys / clear 认领', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const envelope = JSON.stringify({ __mptk_storage__: true, v: '别人的', expiresAt: null })
  driver.data.set('mptk:order:legacy:name', envelope)
  driver.data.set('mptk:order:name', envelope)
  const store = createStorage({ namespace: 'order', driver })
  assert.deepEqual((await store.keys()).value, ['name'], '不能把相邻命名空间的键列进本域')
  await store.clear()
  assert.deepEqual([...driver.data.keys()], ['mptk:order:legacy:name'], 'clear 不能删别人的键')
})

test('默认前缀与显式传入默认值时复用同一实例，不建出两个域', () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  const implicit = createStorage({ namespace: 'order' })
  const explicit = createStorage({ namespace: 'order', prefix: mod.DEFAULT_STORAGE_PREFIX })
  assert.equal(implicit, explicit)
})

test('同 namespace 不同前缀：clear 互不波及', () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  const a = createStorage({ namespace: 'order', prefix: 'a:', driver })
  const b = createStorage({ namespace: 'order', prefix: 'b:', driver })
  a.setSync('k', 1)
  b.setSync('k', 2)
  a.clearSync()
  assert.equal(driver.data.has('a:order:k'), false)
  assert.equal(driver.data.has('b:order:k'), true, 'A 域清空不该删掉 B 域')
})

test('非法 TTL 不会变成永久驻留', () => {
  const now = 1_700_000_000_000
  assert.equal(mod.expiresAtOf(-1, undefined, now), now, '负数按立即过期，不能变成永不过期')
  assert.equal(mod.expiresAtOf(Number.NaN, undefined, now), now, 'NaN 按立即过期')
  assert.equal(mod.expiresAtOf(Number.POSITIVE_INFINITY, undefined, now), null, 'Infinity 表示不过期')
  assert.equal(mod.isExpired(Number.NaN), true, '脏 expiresAt 按已过期处理')
  assert.equal(mod.isExpired(null), false)
})

test('批量读取单条非法 key 只让该条失败，合法条目照常返回', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const store = createStorage({ namespace: 'many', driver })
  await store.set('valid', 7)
  const result = await store.getMany(['', 'valid'])
  assert.deepEqual(result.ok.map((item) => item.key), ['valid'])
  assert.equal(result.ok[0].value, 7)
  assert.deepEqual(result.failed.map((item) => [item.key, item.error.code]), [['', 'invalid-key']])
})

test('批量写入里单条非法 key 只让该条失败，不连累整批', async () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  const store = createStorage({ namespace: 'batch', driver })
  const result = await store.setMany([
    { key: 'ok1', value: 1 },
    { key: '', value: 2 },
    { key: 'ok2', value: 3 },
  ])
  assert.equal(result.ok.length, 2, '合法条目仍要写入')
  assert.equal(result.failed.length, 1, '非法 key 只失败自己那一条')
  assert.equal(result.failed[0].key, '', '失败项要带回原 key，便于调用方定位')
  assert.equal(driver.data.has('mptk:batch:ok1'), true)
  assert.equal(driver.data.has('mptk:batch:ok2'), true)
})

test('success() 构造器与 StorageResult 四态导出保持同一口径', () => {
  assert.deepEqual(success(1), { status: 'success', value: 1 })
  assert.deepEqual(missing(), { status: 'missing' })
  assert.deepEqual(expired(), { status: 'expired' })
  assert.equal(valueOrNull(success('v')), 'v')
  assert.equal(valueOrNull(missing()), null)
})

test('codec 编码抛错折成 Result，不把异常漏给调用方', async () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  const store = createStorage({
    namespace: 'codec-boom',
    driver,
    codec: { encode: () => { throw new Error('boom') }, decode: (text) => ({ success: true, value: text }) },
  })
  const asyncResult = await store.set('k', 1)
  assert.equal(asyncResult.status, 'error')
  const syncResult = store.setSync('k', 1)
  assert.equal(syncResult.status, 'error')
  assert.equal(driver.data.size, 0, '编码失败不该写进驱动')
})

test('不可序列化的值报 encode，不写坏信封也不谎报成功', async () => {
  resetKitForTests()
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  const store = createStorage({ namespace: 'encode-bad', driver })
  for (const bad of [undefined, () => 1, Symbol('s')]) {
    const result = await store.set('k', bad)
    assert.equal(result.status, 'error', `${String(bad)} 不该报写入成功`)
    assert.equal(result.error.code, 'encode')
    assert.equal(store.setSync('k', bad).error.code, 'encode', '同步通道同口径')
  }
  assert.equal(driver.data.size, 0, '编码失败不该在平台留下任何键')
})

test('driver 晚于实例注册也生效；显式 driver 不被默认槽覆盖', async () => {
  resetKitForTests()
  // 模块加载期先建实例（带自定义配置，不进实例缓存），此时还没有 driver。
  const early = createStorage({ namespace: 'late', ttlMs: 60_000 })
  assert.equal((await early.get('k')).error.code, 'platform', '没 driver 时应当明确报错')
  const driver = makeDriver()
  mod.setDefaultStorageDriver(driver)
  assert.equal((await early.set('k', 1)).status, 'success')
  assert.equal((await early.get('k')).value, 1)

  const pinnedDriver = makeDriver()
  const pinned = createStorage({ namespace: 'pinned', driver: pinnedDriver })
  const replacement = makeDriver()
  mod.setDefaultStorageDriver(replacement)
  await pinned.set('k', 2)
  assert.equal(pinnedDriver.data.has('mptk:pinned:k'), true, '显式 driver 的实例被默认槽顶掉了')
  assert.equal(replacement.data.size, 0)
})

test('普通对象带同名标记键时不被整只还原成 Date', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const storage = createStorage({ namespace: 'date-mark', driver })
  await storage.set('k', { __mptk_date__: '2026-01-02T03:04:05.000Z', extra: 'keep' })
  const read = await storage.get('k')
  assert.equal(read.status, 'success')
  assert.equal(read.value instanceof Date, false, '业务数据不该被标记键吞成 Date')
  assert.equal(read.value.extra, 'keep', '同一条数据的其他字段不能丢')
})

test('带自有 __proto__ 键的 JSON 数据往返不丢字段', async () => {
  resetKitForTests()
  const driver = makeDriver()
  const store = createStorage({ namespace: 'proto-key', driver })
  const value = JSON.parse('{"__proto__":{"polluted":1},"keep":2}')
  assert.equal((await store.set('k', value)).status, 'success')
  const read = await store.get('k')
  assert.equal(read.status, 'success')
  assert.equal(Object.hasOwn(read.value, '__proto__'), true, '自有键不能丢')
  assert.equal(read.value.keep, 2)
  assert.equal(({}).polluted, undefined, '不能污染原型')
})

test('批量写平台失败时保留单条的精确错误码', async () => {
  resetKitForTests()
  const driver = makeDriver({ failBatchSet: true })
  const store = createStorage({ namespace: 'batch-fail', driver })
  const result = await store.setMany([
    { key: 'ok', value: 1 },
    { key: '', value: 2 },
  ])
  const codes = new Map(result.failed.map((item) => [item.key, item.error.code]))
  assert.equal(codes.get(''), 'invalid-key', '非法 key 的原因不该被平台错误覆盖')
  assert.equal(codes.get('ok'), 'quota', '真正提交失败的那条要报平台错误')
  assert.equal(result.ok.length, 0)
})
