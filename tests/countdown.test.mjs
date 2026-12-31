/**
 * 倒计时：纯函数拆解 / 目标换算，以及 useCountdown 的真实渲染行为
 * （目标时刻与时长两种输入、每秒 tick、到 0 结束、暂停恢复、重置、卸载清理）。
 */
import test, { beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { installDom, setRenderer, mount, cleanupDom } from './helpers/dom.mjs'
import { preResolve } from './helpers/resolve.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client'])

registerHooks({
  resolve(specifier, context, next) {
    if (PRE_RESOLVED.has(specifier)) return { url: PRE_RESOLVED.get(specifier), shortCircuit: true }
    return next(specifier, context)
  },
})

installDom()
const React = await import('react')
const { createRoot } = await import('react-dom/client')
setRenderer({ React, createRoot, act: React.act })
const h = React.createElement

const countdownMod = await import('../dist/countdown/index.js')
const { splitCountdown, resolveCountdownTarget } = countdownMod.default
const { useCountdown } = countdownMod

const wait = (ms) => React.act(async () => {
  mock.timers.tick(ms)
  await Promise.resolve()
})

beforeEach(() => {
  installDom()
  mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1_700_000_000_000 })
})

afterEach(async () => {
  mock.timers.reset()
  await cleanupDom()
})

test('splitCountdown：向上取整到整秒，拆出天 / 时 / 分 / 秒', () => {
  assert.deepEqual(splitCountdown(0), { totalSeconds: 0, days: 0, hours: 0, minutes: 0, seconds: 0 })
  assert.deepEqual(splitCountdown(-500), { totalSeconds: 0, days: 0, hours: 0, minutes: 0, seconds: 0 })
  assert.deepEqual(splitCountdown(Number.NaN), { totalSeconds: 0, days: 0, hours: 0, minutes: 0, seconds: 0 })
  assert.deepEqual(splitCountdown(1), { totalSeconds: 1, days: 0, hours: 0, minutes: 0, seconds: 1 })
  assert.deepEqual(splitCountdown(59_001), { totalSeconds: 60, days: 0, hours: 0, minutes: 1, seconds: 0 })
  assert.deepEqual(splitCountdown(3_661_000), { totalSeconds: 3661, days: 0, hours: 1, minutes: 1, seconds: 1 })
  assert.deepEqual(splitCountdown(90_061_000), { totalSeconds: 90061, days: 1, hours: 1, minutes: 1, seconds: 1 })
})

test('resolveCountdownTarget：targetAt 优先，duration 按 now + duration，都没有为 null', () => {
  assert.equal(resolveCountdownTarget({ targetAt: 5000, duration: 1000 }, 100), 5000)
  assert.equal(resolveCountdownTarget({ targetAt: null, duration: 1000 }, 100), 1100)
  assert.equal(resolveCountdownTarget({ duration: 1000 }, 100), 1100)
  assert.equal(resolveCountdownTarget({ duration: 0 }, 100), null)
  assert.equal(resolveCountdownTarget({ duration: -1 }, 100), null)
  assert.equal(resolveCountdownTarget({}, 100), null)
  assert.equal(resolveCountdownTarget({ targetAt: Number.NaN }, 100), null)
})

function renderProbe(options) {
  let latest
  const view = ({ opts }) => {
    latest = useCountdown(opts)
    return null
  }
  const entry = mount(h(view, { opts: options }))
  return {
    entry,
    get: () => latest,
    update: (next) => React.act(() => entry.rerender(h(view, { opts: next }))),
  }
}

test('duration 型：初始显示完整时长，autoStart=false 等 start；pause 冻结、继续、reset 回初始', async () => {
  const ticks = []
  const { entry, get } = renderProbe({
    duration: 60_000,
    autoStart: false,
    onTick: (parts) => ticks.push(parts.totalSeconds),
  })
  assert.equal(get().totalSeconds, 60, '初始显示完整时长')
  assert.equal(get().running, false, 'autoStart=false 不自动运行')
  assert.deepEqual(ticks, [], '未启动不触发 onTick')

  React.act(() => get().start())
  assert.equal(get().running, true, 'start 后运行')
  assert.deepEqual(ticks, [60], '启动时立即给一次当前值')

  await wait(1100)
  assert.equal(get().totalSeconds, 59, '每秒跳一次')
  assert.ok(ticks.length >= 2, 'onTick 每秒回调')

  React.act(() => get().pause())
  assert.equal(get().running, false, 'pause 停表')
  const paused = get().totalSeconds
  await wait(1100)
  assert.equal(get().totalSeconds, paused, '暂停期间不继续倒数')

  React.act(() => get().start())
  assert.equal(get().running, true, '继续运行')
  await wait(1100)
  assert.ok(get().totalSeconds < paused, '继续后从暂停值接着倒数')

  React.act(() => get().reset())
  assert.equal(get().running, false, 'reset 回到未运行')
  assert.equal(get().totalSeconds, 60, 'reset 回初始时长')
  entry.unmount()
})

test('targetAt 型：每秒重算，到 0 停表并触发一次 onEnd', async () => {
  const ticks = []
  let ended = 0
  const { get } = renderProbe({
    targetAt: Date.now() + 1200,
    onTick: (parts) => ticks.push(parts.totalSeconds),
    onEnd: () => { ended += 1 },
  })
  assert.equal(get().totalSeconds, 2, '初始按目标时刻算剩余')
  assert.equal(get().running, true, '默认自动开始')

  await wait(1100)
  assert.equal(get().totalSeconds, 1, '1 秒后剩余 1 秒')

  await wait(1200)
  assert.equal(get().totalSeconds, 0, '到点归零')
  assert.equal(get().running, false, '到点停表')
  assert.equal(ended, 1, 'onEnd 只触发一次')
  assert.equal(ticks[ticks.length - 1], 0, '归零那次也走 onTick')

  await wait(1100)
  assert.equal(ended, 1, '停表后不再重复触发 onEnd')
})

test('无输入与已过目标时刻：恒为 0、不运行、不触发 onEnd', async () => {
  let ended = 0
  const empty = renderProbe({ targetAt: null, onEnd: () => { ended += 1 } })
  assert.equal(empty.get().totalSeconds, 0)
  assert.equal(empty.get().running, false)
  empty.entry.unmount()

  const past = renderProbe({ targetAt: Date.now() - 5000, onEnd: () => { ended += 1 } })
  assert.equal(past.get().totalSeconds, 0, '已过目标时刻为 0')
  assert.equal(past.get().running, false, '已过目标时刻不运行')
  assert.equal(ended, 0, '初始即 0 不触发 onEnd')
  past.entry.unmount()
})

test('卸载清理定时器：卸载后不再回调', async () => {
  const ticks = []
  let ended = 0
  const { entry } = renderProbe({
    targetAt: Date.now() + 1200,
    onTick: (parts) => ticks.push(parts.totalSeconds),
    onEnd: () => { ended += 1 },
  })
  await wait(100)
  entry.unmount()
  const count = ticks.length
  await wait(1500)
  assert.equal(ticks.length, count, '卸载后不再 tick')
  assert.equal(ended, 0, '卸载后不触发 onEnd')
})

test('输入变更重建：targetAt 改到更晚时刻后按新目标重算', async () => {
  const { entry, get, update } = renderProbe({ targetAt: Date.now() + 1000 })
  assert.equal(get().totalSeconds, 1)
  update({ targetAt: Date.now() + 30_000 })
  assert.ok(get().totalSeconds >= 29 && get().totalSeconds <= 30, '按新目标时刻重算剩余')
  entry.unmount()
})
