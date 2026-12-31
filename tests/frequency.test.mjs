/**
 * 通用频控底座：规则判定、自然日/滚动冷却、窗口上限、版本与用户隔离、
 * 存储作用域、并发互斥、钩子调度、脏数据与存储失败兜底。
 */
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const frequencyModule = await import(pathToFileURL(join(root, 'dist/frequency/index.js')).href)
const frequency = frequencyModule.default
const { createFrequency } = frequency
const storageModule = (await import(pathToFileURL(join(root, 'dist/storage/index.js')).href)).default
const { setDefaultStorageDriver } = storageModule
const { resetKitForTests } = await import(pathToFileURL(join(root, 'dist/testing/index.js')).href)
const { setKitConfig } = await import(pathToFileURL(join(root, 'dist/config/kit-config.js')).href)

function makeDriver() {
  const data = new Map()
  return {
    data,
    capabilities: { sync: true, async: true, batch: false, info: false },
    getSync: (key) => (data.has(key) ? data.get(key) : null),
    setSync: (key, value) => {
      data.set(key, value)
    },
    removeSync: (key) => {
      data.delete(key)
    },
    get: async (key) => (data.has(key) ? data.get(key) : null),
    set: async (key, value) => {
      data.set(key, value)
    },
    remove: async (key) => {
      data.delete(key)
    },
  }
}

function makeClock(start = 0) {
  let now = start
  return {
    now: () => now,
    set: (value) => {
      now = value
    },
  }
}

function makeAsyncStore(delay = 0) {
  const data = new Map()
  const calls = []
  const wait = () => new Promise((resolve) => setTimeout(resolve, delay))
  return {
    data,
    calls,
    async get(key) {
      calls.push('get')
      if (delay > 0) await wait()
      return data.get(key) ?? null
    },
    async set(key, record) {
      calls.push('set')
      if (delay > 0) await wait()
      data.set(key, record)
    },
    async remove(key) {
      calls.push('remove')
      if (delay > 0) await wait()
      data.delete(key)
    },
  }
}

let driver

beforeEach(() => {
  resetKitForTests()
  driver = makeDriver()
  setDefaultStorageDriver(driver)
})

afterEach(() => {
  resetKitForTests()
})

test('默认 maxCount=1：check 允许且不计次，markShown 后再次 check 返回 max-count', async () => {
  const first = await frequency.check('welcome-default')
  assert.equal(first.allowed, true)
  assert.equal(first.reason, null)
  assert.equal(first.record.shownCount, 0)

  const repeated = await frequency.check('welcome-default')
  assert.equal(repeated.allowed, true, 'check 不计次')
  assert.equal(repeated.record.shownCount, 0)

  const shown = await frequency.markShown('welcome-default')
  assert.equal(shown.shownCount, 1)
  assert.equal(shown.version, 'v1')

  const after = await frequency.check('welcome-default')
  assert.equal(after.allowed, false)
  assert.equal(after.reason, 'max-count')
  assert.equal(after.record.shownCount, 1)
})

test('tryAcquire：首次允许并计次，第二次拒绝；并发双调只有一个放行、另一个 busy', async () => {
  const client = createFrequency({ now: () => 1000 })
  const first = await client.tryAcquire('acquire')
  assert.equal(first.allowed, true)
  assert.equal(first.record.shownCount, 1)

  const second = await client.tryAcquire('acquire')
  assert.equal(second.allowed, false)
  assert.equal(second.reason, 'max-count')
  assert.equal(second.record.shownCount, 1)

  const store = makeAsyncStore(10)
  const concurrent = createFrequency({ store, now: () => 1000 })
  const options = { maxCount: 2 }
  const results = await Promise.all([
    concurrent.tryAcquire('duo', options),
    concurrent.tryAcquire('duo', options),
  ])
  assert.equal(results.filter((item) => item.allowed).length, 1, '同 key 并发只能放行一个')
  const busy = results.find((item) => !item.allowed)
  assert.equal(busy.reason, 'busy')
  assert.equal(results.find((item) => item.allowed).record.shownCount, 1)
  assert.equal(store.data.get('duo').shownCount, 1, '并发计数不能丢失或被写两次')
  assert.equal(store.calls.filter((item) => item === 'get').length, 1, 'busy 分支不再额外读 store')
})

test('tryAcquire 的 onShown：写成功 1 次、写失败 0 次、always 放行 1 次且 shownCount 为 1', async () => {
  const calls = []
  const client = createFrequency({ now: () => 1000 })
  const acquired = await client.tryAcquire('try-shown', {
    onShown: (record, ctx) => {
      calls.push([record.shownCount, ctx.key])
    },
  })
  assert.equal(acquired.allowed, true)
  assert.equal(acquired.record.shownCount, 1)
  assert.deepEqual(calls, [[1, 'try-shown']], '写成功触发 onShown 一次')

  const originalWarn = console.warn
  console.warn = () => {}
  try {
    const failingStore = {
      get: async () => null,
      set: async () => {
        throw new Error('write failed')
      },
      remove: async () => {},
    }
    const failClient = createFrequency({ store: failingStore, now: () => 1000 })
    let failCalls = 0
    const failed = await failClient.tryAcquire('try-fail', {
      onShown: () => {
        failCalls += 1
      },
    })
    assert.equal(failed.allowed, true, '写失败仍返回允许')
    assert.equal(failed.record.shownCount, 1)
    assert.equal(failCalls, 0, '写失败不触发 onShown')
  } finally {
    console.warn = originalWarn
  }

  let alwaysCalls = 0
  const alwaysClient = createFrequency({ now: () => 1000 })
  const always = await alwaysClient.tryAcquire('try-always', {
    scope: 'always',
    maxCount: 0,
    onShown: () => {
      alwaysCalls += 1
    },
  })
  assert.equal(always.allowed, true)
  assert.equal(always.record.shownCount, 1)
  assert.equal(always.record.lastShownAt, 1000)
  assert.equal(alwaysCalls, 1, 'always 放行触发 onShown 一次')
})

test('rolling 冷却：未满 ms 返回 cooldown，精确到达 ms 后允许', async () => {
  const clock = makeClock(1000)
  const client = createFrequency({ now: clock.now })
  const options = { cooldown: { type: 'rolling', ms: 5000 }, maxCount: 10 }

  assert.equal((await client.tryAcquire('rolling', options)).allowed, true)
  clock.set(1000 + 4999)
  const blocked = await client.check('rolling', options)
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.reason, 'cooldown')

  clock.set(1000 + 5000)
  assert.equal((await client.check('rolling', options)).allowed, true)

  clock.set(1000 + 5000)
  await client.markShown('rolling-negative', { cooldown: { type: 'rolling', ms: -1 }, maxCount: 5 })
  assert.equal((await client.check('rolling-negative', { cooldown: { type: 'rolling', ms: -1 }, maxCount: 5 })).allowed, true, '负数冷却按 0')
  await client.markShown('rolling-nan', { cooldown: { type: 'rolling', ms: Number.NaN }, maxCount: 5 })
  assert.equal((await client.check('rolling-nan', { cooldown: { type: 'rolling', ms: Number.NaN }, maxCount: 5 })).allowed, true, 'NaN 冷却按 0')
})

test('calendar-day 自然零点重置、days 与显式 tzOffsetMinutes', async () => {
  const day1Late = Date.UTC(2026, 0, 1, 23, 59, 59)
  const day2Early = Date.UTC(2026, 0, 2, 0, 0, 1)

  const clock = makeClock(day1Late)
  const client = createFrequency({ now: clock.now })
  const daily = { cooldown: { type: 'calendar-day', tzOffsetMinutes: 0 }, maxCount: 10 }
  await client.markShown('midnight', daily)
  assert.equal((await client.check('midnight', daily)).reason, 'cooldown')
  clock.set(day2Early)
  assert.equal((await client.check('midnight', daily)).allowed, true, '跨自然零点即恢复')

  const twoDays = { cooldown: { type: 'calendar-day', days: 2, tzOffsetMinutes: 0 }, maxCount: 10 }
  const clock2 = makeClock(day1Late)
  const client2 = createFrequency({ now: clock2.now })
  await client2.markShown('two-days', twoDays)
  clock2.set(day2Early)
  assert.equal((await client2.check('two-days', twoDays)).reason, 'cooldown', 'days=2 须隔一天')
  clock2.set(Date.UTC(2026, 0, 3, 0, 0, 1))
  assert.equal((await client2.check('two-days', twoDays)).allowed, true)

  const base = Date.UTC(2026, 0, 1, 15, 0, 0)
  const later = Date.UTC(2026, 0, 1, 16, 30, 0)
  const clock3 = makeClock(base)
  const client3 = createFrequency({ now: clock3.now })
  await client3.markShown('tz', { cooldown: { type: 'calendar-day', tzOffsetMinutes: 480 }, maxCount: 5 })
  clock3.set(later)
  assert.equal(
    (await client3.check('tz', { cooldown: { type: 'calendar-day', tzOffsetMinutes: 0 }, maxCount: 5 })).reason,
    'cooldown',
    'UTC 仍在同一天',
  )
  assert.equal(
    (await client3.check('tz', { cooldown: { type: 'calendar-day', tzOffsetMinutes: 480 }, maxCount: 5 })).allowed,
    true,
    '东八区已跨日',
  )
  assert.equal(
    (await client3.check('tz', { cooldown: { type: 'calendar-day', days: 0, tzOffsetMinutes: 0 }, maxCount: 5 })).allowed,
    true,
    'days<=0 视为无冷却',
  )
  assert.equal(
    (await client3.check('tz', { cooldown: { type: 'calendar-day', days: Number.NaN, tzOffsetMinutes: 0 }, maxCount: 5 })).allowed,
    true,
    'days=NaN 按无冷却',
  )

  const decimalClock = makeClock(Date.UTC(2026, 0, 1, 12, 0, 0))
  const decimalClient = createFrequency({ now: decimalClock.now })
  const decimalDays = { cooldown: { type: 'calendar-day', days: 1.9, tzOffsetMinutes: 0 }, maxCount: 5 }
  await decimalClient.markShown('decimal-days', decimalDays)
  decimalClock.set(Date.UTC(2026, 0, 2, 0, 0, 1))
  assert.equal(
    (await decimalClient.check('decimal-days', decimalDays)).allowed,
    true,
    'days=1.9 向下取整为 1，跨一天即可恢复',
  )
})

test('异常数值防御：calendar-day days Infinity 永久冷却、maxCount 小数向下取整', async () => {
  const clock = makeClock(Date.UTC(2026, 0, 1, 12, 0, 0))
  const client = createFrequency({ now: clock.now })
  const infiniteDays = { cooldown: { type: 'calendar-day', days: Infinity, tzOffsetMinutes: 0 }, maxCount: 5 }
  await client.markShown('inf-days', infiniteDays)
  clock.set(Date.UTC(2030, 0, 1, 0, 0, 0))
  assert.equal((await client.check('inf-days', infiniteDays)).reason, 'cooldown', 'days=Infinity 视为永久冷却')

  assert.equal((await client.tryAcquire('decimal-max', { maxCount: 1.5 })).allowed, true)
  assert.equal(
    (await client.tryAcquire('decimal-max', { maxCount: 1.5 })).reason,
    'max-count',
    'maxCount=1.5 向下取整为 1',
  )
  assert.equal((await client.check('tiny-max', { maxCount: 0.5 })).allowed, false, 'maxCount=0.5 向下取整为 0')
})

test('windowLimit + maxCount 组合：每天最多 2 次、累计最多 4 次', async () => {
  const clock = makeClock(Date.UTC(2026, 0, 1, 0, 1, 0))
  const client = createFrequency({ now: clock.now })
  const options = {
    maxCount: 4,
    windowLimit: { type: 'calendar-day', maxCount: 2, tzOffsetMinutes: 0 },
  }

  assert.equal((await client.tryAcquire('combo', options)).allowed, true)
  assert.equal((await client.tryAcquire('combo', options)).allowed, true)
  const third = await client.tryAcquire('combo', options)
  assert.equal(third.allowed, false)
  assert.equal(third.reason, 'window-limit')

  clock.set(Date.UTC(2026, 0, 2, 0, 1, 0))
  assert.equal((await client.tryAcquire('combo', options)).allowed, true, '跨零点窗口恢复')
  assert.equal((await client.tryAcquire('combo', options)).allowed, true)
  const fifth = await client.tryAcquire('combo', options)
  assert.equal(fifth.allowed, false)
  assert.equal(fifth.reason, 'max-count', '累计满 4 次后永久 max-count')
})

test('version 切换自动重置为全新记录，且覆盖同 key 不增废键', async () => {
  const client = createFrequency({ now: () => 1000 })
  await client.markShown('versioned', { version: 'v1' })
  assert.equal((await client.check('versioned', { version: 'v1' })).reason, 'max-count')
  assert.equal((await client.check('versioned', { version: 'v2' })).allowed, true, '切版本视同全新记录')

  const freshV2 = await client.getRecord('versioned', { version: 'v2' })
  assert.equal(freshV2.shownCount, 0, '旧版本记录按空记录读')
  assert.equal(freshV2.version, 'v2')

  await client.markShown('versioned', { version: 'v2' })
  assert.equal(driver.data.size, 1, '同 key 覆盖旧记录，不堆积废键')
  const storedV2 = await client.getRecord('versioned', { version: 'v2' })
  assert.equal(storedV2.version, 'v2')
  assert.equal(storedV2.shownCount, 1)
  const staleV1 = await client.getRecord('versioned', { version: 'v1' })
  assert.equal(staleV1.shownCount, 0, '被覆盖的旧版本回退为空记录')

  const emptyVersionClient = createFrequency({ now: () => 1000 })
  await emptyVersionClient.markShown('empty-version', { version: '' })
  const emptyVersionRecord = await emptyVersionClient.getRecord('empty-version', { version: '' })
  assert.equal(emptyVersionRecord.version, 'v1', '空 version 回退默认 v1')
  assert.equal(emptyVersionRecord.shownCount, 1)
})

test('userKey 同设备隔离：u1 耗尽后 u2 可展示，切回 u1 仍受限', async () => {
  let currentUser = 'u1'
  const client = createFrequency({
    getUserKey: () => currentUser,
    now: () => 1000,
  })
  await client.markShown('user-key')
  assert.equal((await client.check('user-key')).reason, 'max-count')

  currentUser = 'u2'
  assert.equal((await client.check('user-key')).allowed, true)
  await client.markShown('user-key')

  currentUser = 'u1'
  assert.equal((await client.check('user-key')).reason, 'max-count', '切回 u1 仍受限')
  assert.equal((await client.check('user-key', { userKey: 'u2' })).reason, 'max-count', '显式 userKey 优先于动态值')
  assert.equal((await client.check('user-key', { userKey: 'u3' })).allowed, true)

  const keys = [...driver.data.keys()]
  assert.ok(keys.some((key) => key.includes('u%3Au1%3Auser-key')), 'u1 拼入 storageKey')
  assert.ok(keys.some((key) => key.includes('u%3Au2%3Auser-key')), 'u2 拼入 storageKey')
})

test("scope: 'session' 跨实例共享，resetKitForTests 后清空", async () => {
  const clientA = createFrequency({ now: () => 1000 })
  const clientB = createFrequency({ now: () => 1000 })
  await clientA.markShown('session-key', { scope: 'session' })
  assert.equal((await clientB.check('session-key', { scope: 'session' })).reason, 'max-count')

  await clientB.reset('session-key', { scope: 'session' })
  assert.equal((await clientA.check('session-key', { scope: 'session' })).allowed, true)

  await clientA.markShown('session-key', { scope: 'session' })
  assert.equal((await clientB.check('session-key', { scope: 'session' })).reason, 'max-count')
  resetKitForTests()
  assert.equal(await clientA.check('session-key', { scope: 'session' }).then((item) => item.allowed), true, '复位清空 session 单例')
})

test("scope: 'always' 不读写 storage，始终放行且仍尊重 shouldShow", async () => {
  const store = makeAsyncStore()
  const skipped = []
  let shownCount = 0
  const client = createFrequency({ store, now: () => 500 })
  const base = {
    scope: 'always',
    maxCount: 0,
    cooldown: { type: 'rolling', ms: 99_999 },
    shouldShow: () => true,
    onShown: () => {
      shownCount += 1
    },
    onSkip: (reason) => {
      skipped.push(reason)
    },
  }

  assert.equal((await client.check('always', base)).allowed, true, '无视 maxCount/cooldown 直接放行')
  const acquired = await client.tryAcquire('always', base)
  assert.equal(acquired.allowed, true)
  assert.equal(acquired.record.shownCount, 1, 'always 的 tryAcquire 放行返回临时计次记录')
  assert.equal(shownCount, 1, 'always 的 tryAcquire 放行触发 onShown')
  const record = await client.markShown('always', base)
  assert.equal(record.shownCount, 1)
  assert.equal(record.lastShownAt, 500)
  assert.equal(shownCount, 2, 'markShown 触发 onShown')
  assert.equal(await client.getRecord('always', base), null, '不读存储')
  await client.reset('always', base)
  assert.deepEqual(store.calls, [], 'always 即使传了自定义 store 也不读写')

  const blocked = await client.check('always', { ...base, shouldShow: () => false })
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.reason, 'blocked-by-hook')
  assert.ok(skipped.includes('blocked-by-hook'))
})

test('markCompleted / markDismissed 与 stopOnComplete / stopOnDismiss 分支', async () => {
  const client = createFrequency({ now: () => 100 })
  let completeHooks = 0
  await client.markShown('completed-key', { maxCount: 10 })
  const completed = await client.markCompleted('completed-key', {
    maxCount: 10,
    onComplete: () => {
      completeHooks += 1
    },
  })
  assert.equal(completed.completed, true)
  assert.equal(completed.completedAt, 100)
  assert.equal(completeHooks, 1)
  assert.equal((await client.check('completed-key', { maxCount: 10 })).reason, 'completed')
  assert.equal((await client.check('completed-key', { maxCount: 10, stopOnComplete: false })).allowed, true)

  const dismissed = await client.markDismissed('dismissed-key', { maxCount: 10 })
  assert.equal(dismissed.dismissed, true)
  assert.equal(dismissed.dismissedAt, 100)
  assert.equal((await client.check('dismissed-key', { maxCount: 10 })).reason, 'dismissed')
  assert.equal((await client.check('dismissed-key', { maxCount: 10, stopOnDismiss: false })).allowed, true)
})

test('自定义异步 store 全链路：钩子次数/参数、shouldShow 拒绝与 remove 清理', async () => {
  const store = makeAsyncStore()
  const events = []
  let seenContext
  let seenRecord
  const client = createFrequency({ store, now: () => 2000 })
  const options = {
    maxCount: 2,
    shouldShow: (ctx, record) => {
      seenContext = ctx
      seenRecord = record
      events.push(['shouldShow', ctx.key])
      return true
    },
    onShown: (record, ctx) => {
      events.push(['onShown', record.shownCount, ctx.key])
    },
    onComplete: (record, ctx) => {
      events.push(['onComplete', record.completed, ctx.key])
    },
    onSkip: (reason, record, ctx) => {
      events.push(['onSkip', reason, record.shownCount, ctx.key])
    },
  }

  assert.equal((await client.check('chain', options)).allowed, true)
  assert.deepEqual({ ...seenContext }, {
    key: 'chain',
    storageKey: 'chain',
    version: 'v1',
    scope: 'local',
    now: 2000,
  })
  assert.equal(seenRecord.shownCount, 0)

  const shown = await client.markShown('chain', options)
  assert.equal(shown.shownCount, 1)
  await client.markCompleted('chain', options)
  const rejected = await client.check('chain', options)
  assert.equal(rejected.allowed, false)
  assert.equal(rejected.reason, 'completed')

  await client.reset('chain', options)
  assert.equal(await client.getRecord('chain', options), null)
  assert.ok(store.calls.includes('remove'), 'reset 调用自定义 store.remove')

  const blocked = await client.check('hook', {
    ...options,
    shouldShow: (ctx) => {
      events.push(['shouldShow', ctx.key])
      return false
    },
  })
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.reason, 'blocked-by-hook')

  assert.deepEqual(events.filter((item) => item[0] === 'onShown'), [['onShown', 1, 'chain']])
  assert.equal(events.filter((item) => item[0] === 'onComplete').length, 1)
  assert.ok(events.some((item) => item[0] === 'onSkip' && item[1] === 'completed' && item[2] === 1))
  assert.ok(events.some((item) => item[0] === 'onSkip' && item[1] === 'blocked-by-hook'))
  assert.equal(events.filter((item) => item[0] === 'shouldShow').length, 2)

  const thrownClient = createFrequency({ store: makeAsyncStore(), now: () => 3000 })
  const originalWarn = console.warn
  console.warn = () => {}
  try {
    const allowedOnThrow = await thrownClient.check('hook-throw', {
      shouldShow: () => {
        throw new Error('shouldShow boom')
      },
    })
    assert.equal(allowedOnThrow.allowed, true, 'shouldShow 抛错不打断判定')
    const shownOnThrow = await thrownClient.markShown('hook-throw', {
      onShown: () => {
        throw new Error('onShown boom')
      },
    })
    assert.equal(shownOnThrow.shownCount, 1, 'onShown 抛错不影响 markShown 返回')
    const skippedOnThrow = await thrownClient.check('hook-skip-throw', {
      maxCount: 0,
      onSkip: () => {
        throw new Error('onSkip boom')
      },
    })
    assert.equal(skippedOnThrow.allowed, false, 'onSkip 抛错不吞掉判定结果')
  } finally {
    console.warn = originalWarn
  }
})

test('createFrequency defaults / policies / handle / 单次调用优先级与 of(key) 句柄', async () => {
  let currentUser = 'u1'
  const client = createFrequency({
    namespace: 'freqtest',
    getUserKey: () => currentUser,
    now: () => 1000,
    defaults: { scope: 'local', maxCount: 2, version: 'v1' },
    policies: { promo: { maxCount: 3 } },
  })

  await client.tryAcquire('promo')
  await client.tryAcquire('promo')
  assert.equal((await client.tryAcquire('promo')).allowed, true, 'policies 覆盖 defaults')
  assert.equal((await client.check('promo')).reason, 'max-count')

  await client.tryAcquire('other')
  await client.tryAcquire('other')
  assert.equal((await client.check('other')).reason, 'max-count', '非策略 key 用 defaults')

  const handle = client.of('promo', { maxCount: 4 })
  assert.equal(handle.key, 'promo')
  assert.equal((await handle.tryAcquire()).allowed, true, 'handle 固定 overrides 覆盖 policies')
  assert.equal((await handle.check()).reason, 'max-count')
  assert.equal((await handle.check({ maxCount: 5 })).allowed, true, '单次调用覆盖 handle')

  const cooldownHandle = client.of('cooldown-priority', {
    cooldown: { type: 'rolling', ms: 10_000 },
    maxCount: 5,
  })
  await cooldownHandle.markShown()
  assert.equal((await cooldownHandle.check()).reason, 'cooldown')
  assert.equal(
    (await cooldownHandle.check({ cooldown: { type: 'calendar-day', days: 0 } })).allowed,
    true,
    'cooldown 按完整对象覆盖',
  )

  currentUser = 'u2'
  assert.equal((await client.check('promo', { maxCount: 5 })).allowed, true, '动态 getUserKey 切到新用户')
  assert.equal((await client.check('promo', { userKey: 'u1', maxCount: 5 })).allowed, true, '显式 userKey 覆盖动态值')
  assert.equal((await client.check('promo', { userKey: 'u1' })).reason, 'max-count', '切回 u1 仍受限')
  assert.equal((await client.of('promo').check({ maxCount: 5 })).allowed, true, 'of 无固定 overrides 走默认合并')
})

test('脏数据按空记录处理，存储报错不抛错、不卡死且写失败不触发 onShown', async () => {
  const dirtyValues = [
    'not-an-object',
    42,
    [],
    {
      version: 'v1',
      shownCount: Number.NaN,
      lastShownAt: null,
      windowKey: null,
      windowCount: 0,
      completed: false,
      completedAt: null,
      dismissed: false,
      dismissedAt: null,
    },
    {
      version: 'v1',
      shownCount: -1,
      lastShownAt: null,
      windowKey: null,
      windowCount: 0,
      completed: false,
      completedAt: null,
      dismissed: false,
      dismissedAt: null,
    },
    {
      version: 'v1',
      shownCount: 1,
      lastShownAt: 'yesterday',
      windowKey: null,
      windowCount: 0,
      completed: false,
      completedAt: null,
      dismissed: false,
      dismissedAt: null,
    },
    {
      version: '',
      shownCount: 1,
      lastShownAt: 1000,
      windowKey: null,
      windowCount: 0,
      completed: false,
      completedAt: null,
      dismissed: false,
      dismissedAt: null,
    },
  ]
  for (let index = 0; index < dirtyValues.length; index += 1) {
    const raw = dirtyValues[index]
    const store = {
      get: () => raw,
      set: () => {},
      remove: () => {},
    }
    const client = createFrequency({ store, now: () => 1000 })
    const decision = await client.check(`dirty-${index}`)
    assert.equal(decision.allowed, true, `脏数据 ${index} 按空记录处理`)
    assert.equal(decision.record.shownCount, 0)
    const record = await client.markShown(`dirty-${index}`)
    assert.equal(record.shownCount, 1)
    assert.equal(record.lastShownAt, 1000)
  }

  const originalWarn = console.warn
  const warned = []
  console.warn = (...args) => {
    warned.push(args)
  }
  try {
    const failingStore = {
      get: async () => {
        throw new Error('read failed')
      },
      set: async () => {
        throw new Error('write failed')
      },
      remove: async () => {
        throw new Error('remove failed')
      },
    }
    const client = createFrequency({ store: failingStore, now: () => 1000 })
    const decision = await client.check('storage-fail')
    assert.equal(decision.allowed, true, '读失败降级为空记录仍可判定')
    let shownHook = 0
    const shown = await client.markShown('storage-fail', {
      onShown: () => {
        shownHook += 1
      },
    })
    assert.equal(shown.shownCount, 1, '写失败仍返回更新后的内存记录')
    assert.equal(shownHook, 0, '仅在写入成功后触发 onShown')
    let completeHook = 0
    const completed = await client.markCompleted('storage-fail', {
      onComplete: () => {
        completeHook += 1
      },
    })
    assert.equal(completed.completed, true)
    assert.equal(completeHook, 0, '写失败不触发 onComplete')
    await client.reset('storage-fail')
    assert.ok(warned.length >= 3, '存储失败有告警但不抛错')

    resetKitForTests()
    const localWithoutDriver = createFrequency({ now: () => 1000 })
    const fallbackDecision = await localWithoutDriver.check('no-driver')
    assert.equal(fallbackDecision.allowed, true)
    const fallbackShown = await localWithoutDriver.markShown('no-driver')
    assert.equal(fallbackShown.shownCount, 1)
  } finally {
    console.warn = originalWarn
  }
})

test('reset(key) 清空记录后重新允许；自定义 store 无 remove 时回写空记录', async () => {
  const client = createFrequency({ now: () => 1000 })
  await client.markShown('reset-key')
  assert.equal((await client.check('reset-key')).reason, 'max-count')
  await client.reset('reset-key')
  assert.equal(await client.getRecord('reset-key'), null)
  assert.equal((await client.check('reset-key')).allowed, true)

  const data = new Map()
  const store = {
    get: (key) => data.get(key) ?? null,
    set: (key, record) => {
      data.set(key, record)
    },
  }
  const noRemoveClient = createFrequency({ store, now: () => 1000 })
  await noRemoveClient.markShown('no-remove')
  assert.equal((await noRemoveClient.check('no-remove')).reason, 'max-count')
  await noRemoveClient.reset('no-remove')
  assert.equal((await noRemoveClient.check('no-remove')).allowed, true)
  assert.equal(data.get('no-remove').shownCount, 0, '无 remove 时回写空记录')
})

test('并发锁按存储域隔离：不同 namespace / prefix / local-session / 不同 store 同 key 互不误报 busy', async () => {
  const namespaceA = createFrequency({ namespace: 'lock-a', now: () => 1000 })
  const namespaceB = createFrequency({ namespace: 'lock-b', now: () => 1000 })
  const [nsA, nsB] = await Promise.all([namespaceA.tryAcquire('same'), namespaceB.tryAcquire('same')])
  assert.equal(nsA.allowed, true, '不同 namespace 同 key 可并发')
  assert.equal(nsB.allowed, true)

  const prefixA = createFrequency({ prefix: 'p1:', now: () => 1000 })
  const prefixB = createFrequency({ prefix: 'p2:', now: () => 1000 })
  const [pA, pB] = await Promise.all([prefixA.tryAcquire('same'), prefixB.tryAcquire('same')])
  assert.equal(pA.allowed, true, '不同 prefix 同 key 可并发')
  assert.equal(pB.allowed, true)

  const localClient = createFrequency({ now: () => 1000 })
  const sessionClient = createFrequency({ now: () => 1000 })
  const [localResult, sessionResult] = await Promise.all([
    localClient.tryAcquire('same'),
    sessionClient.tryAcquire('same', { scope: 'session' }),
  ])
  assert.equal(localResult.allowed, true, 'local 与 session 同 key 可并发')
  assert.equal(sessionResult.allowed, true)

  const storeA = makeAsyncStore(10)
  const storeB = makeAsyncStore(10)
  const clientA = createFrequency({ store: storeA, now: () => 1000 })
  const clientB = createFrequency({ store: storeB, now: () => 1000 })
  const [customA, customB] = await Promise.all([clientA.tryAcquire('same'), clientB.tryAcquire('same')])
  assert.equal(customA.allowed, true, '不同自定义 store 同 key 可并发')
  assert.equal(customB.allowed, true)

  const sharedStore = makeAsyncStore(10)
  const sharedA = createFrequency({ store: sharedStore, now: () => 1000 })
  const sharedB = createFrequency({ store: sharedStore, now: () => 1000 })
  const [shared1, shared2] = await Promise.all([
    sharedA.tryAcquire('same', { maxCount: 2 }),
    sharedB.tryAcquire('same', { maxCount: 2 }),
  ])
  assert.equal([shared1, shared2].filter((item) => item.allowed).length, 1, '同一自定义 store 同 key 仍互斥')
  assert.equal([shared1, shared2].find((item) => !item.allowed).reason, 'busy')
})

test('wrapStore.set 浅拷贝：外部修改返回对象不影响 store 内记录', async () => {
  const data = new Map()
  const store = {
    get: (key) => data.get(key) ?? null,
    set: (key, record) => {
      data.set(key, record)
    },
    remove: (key) => {
      data.delete(key)
    },
  }
  const client = createFrequency({ store, now: () => 1000 })
  const saved = await client.markShown('copy-store')
  assert.equal(data.get('copy-store').shownCount, 1)
  saved.shownCount = 99
  assert.equal(data.get('copy-store').shownCount, 1, '外部修改返回对象不影响 store 内记录')
  assert.equal((await client.getRecord('copy-store')).shownCount, 1)
})

test('key 校验、storageKey 编码与 prefix 解析顺序（显式 > 配置 > 默认）', async () => {
  const client = createFrequency({ now: () => 1000 })
  assert.throws(() => client.check(''), /非空字符串/)
  assert.throws(() => client.check(null), /非空字符串/)
  assert.throws(() => client.of(''), /非空字符串/)
  assert.throws(
    () => createFrequency({ namespace: 'bad:ns' }),
    (error) => error !== null && typeof error === 'object' && /namespace/.test(error.message),
  )

  await client.markShown('a/b')
  const storedStorageKey = encodeURIComponent('a/b')
  assert.ok(
    driver.data.has(`mptk:frequency:${encodeURIComponent(storedStorageKey)}`),
    '默认前缀 + 无 userKey 编码',
  )
  await client.markShown('a/b', { userKey: 'u1' })
  const userStorageKey = `u:${encodeURIComponent('u1')}:${encodeURIComponent('a/b')}`
  assert.ok(
    driver.data.has(`mptk:frequency:${encodeURIComponent(userStorageKey)}`),
    'userKey 拼入 storageKey 后再由存储层编码',
  )

  const explicitPrefix = createFrequency({ prefix: 'custom:', now: () => 1000 })
  await explicitPrefix.markShown('prefixed')
  assert.ok(driver.data.has('custom:frequency:prefixed'), '显式 prefix 优先')

  setKitConfig({ runtime: { storage: { prefix: 'hostcfg:' } } })
  const dynamicClient = createFrequency({ now: () => 1000 })
  await dynamicClient.markShown('dynamic')
  assert.ok(driver.data.has('hostcfg:frequency:dynamic'), '未显式 prefix 时动态读配置前缀')
  const explicitWins = createFrequency({ prefix: 'wins:', now: () => 1000 })
  await explicitWins.markShown('dynamic')
  assert.ok(driver.data.has('wins:frequency:dynamic'), '显式 prefix 始终压过配置')

  const namespaced = createFrequency({ namespace: 'guide', now: () => 1000 })
  await namespaced.markShown('g')
  assert.ok(driver.data.has('hostcfg:guide:g'), '自定义 namespace 生效')
})
