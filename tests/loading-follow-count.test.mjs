import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import {
  createFollowState,
  followOnActiveChange,
  followOnTimer,
  FOLLOW_DELAYS,
} from '../dist/kit-page/state.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')

/** 展开一个 effect 列表，模拟 React 的 useEffect 处理：计时身份由 token 决定。 */
function apply(state, effects) {
  let pending = state.pending
  let visible = state.visible
  for (const effect of effects) {
    if (effect.type === 'cancel') pending = null
    if (effect.type === 'arm') pending = { kind: effect.kind, token: effect.token }
    if (effect.type === 'visible') visible = effect.value
  }
  return { ...state, pending, visible }
}

test('短请求不闪：出现延迟内结束，旧 show 回调不得点亮', () => {
  assert.deepEqual(FOLLOW_DELAYS, { show: 120, hide: 120 }, '库默认值与改动前一致')
  let state = createFollowState()
  let step = followOnActiveChange(state, true)
  assert.deepEqual(step.effects, [{ type: 'arm', kind: 'show', token: 1, delay: 120 }])
  state = apply(step.state, step.effects)
  assert.equal(state.visible, false)

  step = followOnActiveChange(state, false)
  assert.deepEqual(step.effects, [{ type: 'cancel' }])
  state = apply(step.state, step.effects)
  const stale = followOnTimer(state, 'show', 1, false)
  assert.deepEqual(stale.effects, [{ type: 'none' }])
  assert.equal(apply(stale.state, stale.effects).visible, false)
})

test('出现与消失延迟分开取：宿主配置改一个不影响另一个', () => {
  const delays = { show: 400, hide: 200 }
  let state = createFollowState()
  let step = followOnActiveChange(state, true, delays)
  assert.deepEqual(step.effects, [{ type: 'arm', kind: 'show', token: 1, delay: 400 }])
  state = { ...apply(step.state, step.effects), visible: true, pending: null }

  step = followOnActiveChange(state, false, delays)
  assert.deepEqual(step.effects, [{ type: 'arm', kind: 'hide', token: 2, delay: 200 }])
  assert.equal(apply(step.state, step.effects).visible, true, 'hide 计时未到不得提前隐藏')

  // 不传时回到库默认：状态机保持纯函数，配置只在组件层映射
  assert.deepEqual(followOnActiveChange(createFollowState(), true).effects[0].delay, 120)
})

test('隐藏窗口内重开：旧 hide 被身份取消，不出现 120ms 后二次闪', () => {
  let state = { ...createFollowState(), visible: true, seq: 4 }
  let step = followOnActiveChange(state, false)
  assert.deepEqual(step.effects, [{ type: 'arm', kind: 'hide', token: 5, delay: 120 }])
  state = apply(step.state, step.effects)

  step = followOnActiveChange(state, true)
  assert.deepEqual(step.effects, [{ type: 'cancel' }])
  state = apply(step.state, step.effects)
  const stale = followOnTimer(state, 'hide', 5, true)
  assert.deepEqual(stale.effects, [{ type: 'none' }])
  assert.equal(apply(stale.state, stale.effects).visible, true, '角标保持显示，不闪')
})

test('hide 真的执行后重开：只走新的 show 延迟，不会复用旧 hide', () => {
  let state = { ...createFollowState(), visible: true, seq: 9 }
  let step = followOnActiveChange(state, false)
  state = apply(step.state, step.effects)
  const fired = followOnTimer(state, 'hide', 10, false)
  assert.deepEqual(fired.effects, [{ type: 'visible', value: false }])
  state = apply(fired.state, fired.effects)

  step = followOnActiveChange(state, true)
  assert.deepEqual(step.effects, [{ type: 'arm', kind: 'show', token: 11, delay: 120 }])
  state = apply(step.state, step.effects)
  assert.equal(state.visible, false, '新请求也要等 120ms 才亮')
  const late = followOnTimer(state, 'hide', 10, true)
  assert.deepEqual(late.effects, [{ type: 'none' }], '旧 hide 不能生效')
})

test('active 不变（count 2→1）不产生任何 effect', () => {
  const state = { ...createFollowState(), visible: true, seq: 3 }
  const step = followOnActiveChange(state, true)
  assert.deepEqual(step.effects, [{ type: 'none' }])
  assert.equal(step.state.visible, true)
})

test('token 命中但 active 已翻转时，到点回调也不能改变可见性', () => {
  const state = { ...createFollowState(), seq: 3, pending: { kind: 'show', token: 4 } }
  const stale = followOnTimer(state, 'show', 4, false)
  assert.deepEqual(stale.effects, [{ type: 'none' }])
  assert.equal(stale.state.visible, false)
  const hide = { ...createFollowState(), visible: true, seq: 8, pending: { kind: 'hide', token: 9 } }
  const revived = followOnTimer(hide, 'hide', 9, true)
  assert.deepEqual(revived.effects, [{ type: 'none' }])
  assert.equal(revived.state.visible, true)
})

/** 取某条规则（选择器到第一个 }）的声明体，用于把断言限定到具体规则。 */
function ruleBody(style, selector) {
  const start = style.indexOf(selector)
  assert.ok(start >= 0, `产物里缺规则 ${selector}`)
  const from = style.indexOf('{', start) + 1
  const to = style.indexOf('}', from)
  return style.slice(from, to)
}

/** 从产物 CSS 里按大括号配对切出某条 @keyframes 的块体（含逐帧规则），用于结构比对。 */
function keyframesBody(style, name) {
  const start = style.search(new RegExp(`@keyframes\\s+${name}\\s*\\{`))
  assert.ok(start >= 0, `产物里缺 @keyframes ${name}`)
  let index = style.indexOf('{', start)
  const from = index + 1
  let depth = 0
  for (; index < style.length; index += 1) {
    if (style[index] === '{') depth += 1
    else if (style[index] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  return style.slice(from, index).trim()
}

test('发布产物里：全透明拦截、角标样式、弹珠三下与零时长命中都在', () => {
  const js = read('dist/kit-page/LoadingFollowCount.js')
  for (const token of ['opacity: 0', 'color: "transparent"', 'closable: false', 'lockScroll: false', 'onClick: onBlockedClick']) {
    assert.ok(js.includes(token), `发布产物缺 ${token}`)
  }
  assert.doesNotMatch(js, /=\s*800\b/, '不能再引入 800ms 门槛')
  assert.match(js, /contextKey \?\? ''/, '页身份未就绪时不能退回全局快照')
  /* 全库契约：组件样式不随 JS 自动生效，宿主显式引 style 出口；内置 UI 唯一的挂载点是 KitPage。 */
  for (const file of ['LoadingFollowCount.js', 'LoadingFollowCount.cjs']) {
    assert.doesNotMatch(read(`dist/kit-page/${file}`), /\.css['"]/, `${file} 不得自带样式导入`)
  }
  assert.match(
    read('dist/kit-page/KitPage.js'),
    /\.\/style\/index\.css/,
    'KitPage 必须带入聚合样式，内置等待 UI 的角标与弹珠动画才被加载',
  )
  assert.match(
    read('dist/kit-page/style/index.css'),
    /mptk-fb-loading-follow/,
    'KitPage 聚合样式必须包含内置等待 UI',
  )
  assert.match(js, /bump === 0 \? '' :/, '首次显示不得自动蹦动')
  assert.match(js, /mountedRef\.current/, 'timer 回调必须挡住卸载后更新')
  assert.match(js, /stateRef\.current\.visible \|\| bumpingRef\.current/, '点击闸门必须读权威 visible，且动画期间不重放')
  assert.equal((js.match(/onClick: onBlockedClick/g) ?? []).length, 2, '遮罩与角标各挂一份点击（Skyline 不保证认 pointer-events）')

  const style = read('dist/kit-page/style/index.css')
  /* V1 后 spinner 绘制不再 Sass 内联进 kit-page 聚合，随兄弟 CSS import（loading 出口）带入。 */
  const styleWithDeps = style + read('dist/loading/style/index.css')
  assert.match(styleWithDeps, /\.mptk-spinner/, 'KitPage 出口（含依赖样式）必须带 Spinner 绘制')
  assert.match(styleWithDeps, /mptk-spinner-rotate/, 'KitPage 出口（含依赖样式）必须带 Spinner 旋转')
  assert.match(styleWithDeps, /pointer-events:\s*none/)
  const bumpRule = ruleBody(style, '.mptk-fb-loading-follow__bump-a')
  assert.match(bumpRule, /animation-timing-function:\s*linear/, 'ease-in-out 会让落地前悬停，重力感靠关键帧密度表达')
  assert.match(bumpRule, /transform-origin:\s*50% 100%/, '压扁必须以底边为原点，否则底部离地')

  /* 两条交替壳层必须逐字一致，否则奇偶次动画不一样。 */
  const bodyA = keyframesBody(style, 'mptk-fb-loading-follow-bump-a')
  const bodyB = keyframesBody(style, 'mptk-fb-loading-follow-bump-b')
  assert.equal(bodyA, bodyB, 'bump-a / bump-b 两条关键帧必须完全一致')

  /* 类名 ↔ 关键帧名一一对应：删了哪边都演不出来。 */
  for (const suffix of ['a', 'b']) {
    assert.ok(js.includes(`mptk-fb-loading-follow__bump-${suffix}`), `组件缺 bump-${suffix} 类名`)
    assert.match(style, new RegExp(`\\.mptk-fb-loading-follow__bump-${suffix}\\s*\\{\\s*animation-name:\\s*mptk-fb-loading-follow-bump-${suffix}`), `bump-${suffix} 类必须绑定同名关键帧`)
  }

  /* 时间轴单调、三下峰值依次递减（750 稿 28 → 20 → 14），且落点压扁。 */
  const frames = [...bodyA.matchAll(/(\d+)%\s*\{([^}]*)\}/g)].map((m) => ({
    pct: Number(m[1]),
    y: Number(/translateY\((-?\d+)/.exec(m[2])?.[1]),
    scaleY: Number(/scaleY\(([\d.]+)\)/.exec(m[2])?.[1] ?? 1),
  }))
  assert.ok(frames.length >= 10, '关键帧太少，重力曲线表达不出来')
  const pcts = frames.map((frame) => frame.pct)
  assert.deepEqual(pcts, [...pcts].sort((left, right) => left - right), '关键帧百分比必须递增，不能倒流')
  assert.equal(pcts[0], 0, '起点必须是 0%')
  assert.equal(pcts[pcts.length - 1], 100, '终点必须是 100%')
  const ys = frames.map((frame) => frame.y)
  const peaks = []
  for (let index = 1; index < ys.length - 1; index += 1) {
    if (ys[index] < 0 && ys[index] <= ys[index - 1] && ys[index] < ys[index + 1]) peaks.push(ys[index])
  }
  assert.deepEqual(peaks, [-28, -20, -14], '三下峰值必须是 28 → 20 → 14（750 稿），且第一下与第二下不拉开')
  /* 每个落地点（y=0 且不是首尾帧）都必须压扁：压扁必须发生在触地那一帧。 */
  const landings = frames.filter((frame) => frame.y === 0 && frame.pct !== 0 && frame.pct !== 100)
  assert.equal(landings.length, 3, '三次落地各要一帧压扁')
  for (const frame of landings) assert.ok(frame.scaleY < 1, `${frame.pct}% 落地帧没有压扁`)

  /* 压扁只许出现在触地那一帧：弹起前一帧必须复原，否则球会缩着往上升。 */
  for (const frame of landings) {
    const index = frames.indexOf(frame)
    assert.ok(index + 1 < frames.length, `${frame.pct}% 落地帧后面必须还有弹起帧`)
    assert.equal(frames[index + 1].scaleY, 1, `${frames[index + 1].pct}% 落地后没有复原形状`)
  }

  /* 速度单调：关键帧之间是 linear，两帧的斜率就是这段的速度。
     上升必须逐段变慢、下落必须逐段变快，否则球会在空中抽一下（慢-快-慢）。 */
  const peakIndexes = []
  for (let index = 1; index < ys.length - 1; index += 1) {
    if (ys[index] < 0 && ys[index] <= ys[index - 1] && ys[index] < ys[index + 1]) peakIndexes.push(index)
  }
  assert.equal(peakIndexes.length, 3, '应当正好三下')
  const speedBetween = (from, to) => Math.abs(frames[to].y - frames[from].y) / (frames[to].pct - frames[from].pct)
  let takeoff = 0
  for (const peak of peakIndexes) {
    for (let index = takeoff + 2; index <= peak; index += 1) {
      assert.ok(
        speedBetween(index - 1, index) <= speedBetween(index - 2, index - 1) + 1e-9,
        `${frames[index].pct}% 上升段比上一段更快，球在空中抽了一下`,
      )
    }
    const landing = frames.findIndex((frame, index) => index > peak && frame.y === 0)
    assert.ok(landing > peak, `${frames[peak].pct}% 最高点之后缺落地帧`)
    for (let index = peak + 2; index <= landing; index += 1) {
      assert.ok(
        speedBetween(index - 1, index) >= speedBetween(index - 2, index - 1) - 1e-9,
        `${frames[index].pct}% 下落段比上一段更慢，球在空中抽了一下`,
      )
    }
    takeoff = landing
  }
})

test('动画时长单一真源：JS 节流窗口与 CSS animation-duration 同值', () => {
  const js = read('dist/kit-page/LoadingFollowCount.js')
  const style = read('dist/kit-page/style/index.css')
  const jsMs = Number(/BUMP_DURATION_MS = (\d+)/.exec(js)?.[1])
  const cssMs = Number(/animation-duration:\s*(\d+)ms/.exec(style)?.[1])
  assert.ok(Number.isFinite(jsMs) && Number.isFinite(cssMs), '两侧时长都必须能解析出来')
  assert.equal(jsMs, cssMs, 'JS 复位时机与 CSS 动画时长必须同长，否则会出现「停稳了仍不重放」或动画尾部重启动')
})

test('拦截层必须真的吃点击：透明靠 opacity、拦截靠 --open 的 pointer-events', () => {
  const overlay = read('dist/overlay/style/index.css')
  assert.match(overlay, /\.mptk-overlay--open\s*\{[^}]*pointer-events:\s*auto/, '拦截层一旦丢了 pointer-events:auto，loading 期间用户就能点到下面的按钮')
})

test('角标外观走配置：形态从 runtime.loading 读，底衬半透明主色、图标纯白', () => {
  const js = read('dist/kit-page/LoadingFollowCount.js')
  assert.match(js, /getKitConfig\(\)\.runtime\.loading/, '形态与主色必须读运行时配置')
  assert.match(js, /variant: variant/, 'Loader 形态不得写死 ring')
  assert.match(js, /className: `mptk-fb-loading-follow__badge-bg mptk-fb-loading-follow__badge--\$\{variant\}`/, '底衬单独成层，形态类仍跟随配置')
  assert.match(js, /style: \{ backgroundColor: color, opacity: BADGE_BG_ALPHA \}/, '主色只注入底衬，且只降底衬透明度')
  assert.match(js, /BADGE_BG_ALPHA = 0\.8/, '底衬固定 80% 不透明度：明档变浅、暗档变深')
  assert.doesNotMatch(js, /style: \{ backgroundColor: color \}/, '透明度不能退回整块角标，否则白色图标一起被冲淡')
  assert.match(js, /className: "mptk-fb-loading-follow__ink"/, 'Loader 单独提层，压在半透明底衬之上')
  assert.match(js, /INK_ON_BADGE = ['"]#fff['"]/, '反白常量固定为白')
  assert.match(js, /color: INK_ON_BADGE/, '转圈 / 三块取反白常量，白在主色底上才看得清')
  assert.match(js, /ring: 'xs', blocks: 'md'/, '圆环 xs 不动，三块按用户反馈缩到 md（36px 的 2/3）')
  /* 两个延迟必须各归各位：调换映射会让"出现快、消失慢"变成相反行为，纯状态机测试看不出来。 */
  assert.match(js, /show: showDelay/, '出现延迟取 runtime.loading.showDelay')
  assert.match(js, /hide: hideDelay/, '消失延迟取 runtime.loading.hideDelay')
})

test('角标底衬：ring 圆形、blocks 横向圆角条，弹跳挂在底衬节点上', () => {
  const js = read('dist/kit-page/LoadingFollowCount.js')
  const style = read('dist/kit-page/style/index.css')

  /* 底衬节点自身带形态类与 bump 类；图标是它的子节点，起跳时整块一起动。 */
  assert.match(js, /mptk-fb-loading-follow__badge mptk-fb-loading-follow__badge--\$\{variant\}/, '角标缺底衬节点')
  assert.match(js, /bump === 0 \? '' : bump % 2 === 1 \? 'mptk-fb-loading-follow__bump-a'/, '弹跳类必须挂在底衬节点上')

  const ring = ruleBody(style, '.mptk-fb-loading-follow__badge--ring')
  assert.match(ring, /border-radius:\s*100%/, 'ring 形态底衬是正圆')
  assert.match(ring, /width:\s*72px/)

  const blocks = ruleBody(style, '.mptk-fb-loading-follow__badge--blocks')
  assert.match(blocks, /border-radius:\s*var\(--mptk-radius-xs\)/, 'blocks 圆角从 sm（16px）收到 xs（8px，750 稿）')
  assert.match(style, /\.mptk-fb-loading-follow__badge-bg\s*\{[^}]*position:\s*absolute/, '半透明底衬必须单独绝对定位，不挤占图标位置')
  assert.match(style, /\.mptk-fb-loading-follow__ink\s*\{[^}]*z-index:\s*1/, '图标必须压在底衬上，不能被半透明层盖住')
  const width = Number(/width:\s*(\d+)px/.exec(blocks)?.[1])
  const height = Number(/height:\s*(\d+)px/.exec(blocks)?.[1])
  assert.ok(width > height, 'blocks 形态底衬是横向条（宽大于高），不是方块')
  assert.deepEqual([width, height], [72, 48], '底衬从 112×72 缩到 72×48（750 稿，两个维度各缩 1/3）')
})

test('内置 UI 按配置挂在 KitPage 内，命令入口不带界面', () => {
  const kitPage = read('src/kit-page/KitPage.tsx')
  assert.match(
    kitPage,
    /runtime\.loading\.defaultUi[\s\S]*?<LoadingFollowCount bottomOffset=\{loadingBottomOffset\} \/>/,
    'KitPage 必须把页面级 loadingBottomOffset 透传给角标',
  )
  assert.match(kitPage, /PageKeyContext\.Provider/)
  const commands = read('src/loading/commands.ts')
  assert.doesNotMatch(commands, /LoadingFollowCount/, '计数命令不得连带 UI')
})

test('角标底部偏移：页面级 > 全局，rpx 叠加在安全区/默认基线之上，全 0 不进 calc', () => {
  const js = read('dist/kit-page/LoadingFollowCount.js')
  // 只有 undefined 算未传：显式 0 必须走页面值压过全局。
  assert.match(js, /pageBottomOffset === undefined \? loadingConfig\.bottomOffset : pageBottomOffset/)
  // 非法/负值收口为 0，不拼无效 calc。
  assert.match(js, /Number\.isFinite\(effectiveBottomOffset\) && effectiveBottomOffset > 0/)
  // 无安全区真值：inline bottom 会覆盖样式表声明，calc 必须写回 var(--mptk-space-4) 基线并加 rpx 偏移。
  assert.match(
    js,
    /calc\(var\(--mptk-space-4\) \+ \$\{String\(bottomOffsetRpx\)\}rpx\)/,
    '默认基线分支必须是 var(--mptk-space-4) + N rpx，不能用固定 px',
  )
  // 有安全区真值：px 安全区值 + rpx 偏移混算，偏移是叠加不是替代。
  assert.match(
    js,
    /calc\(\$\{String\(bottom\)\}px \+ \$\{String\(bottomOffsetRpx\)\}rpx\)/,
    '安全区分支必须保留 px 安全区基线再叠加 rpx',
  )
  // 零偏移沿用既有两个字符串分支，不产出 calc(... + 0rpx)，默认表现不变。
  assert.match(js, /bottomOffsetRpx > 0 \? `calc\(\$\{String\(bottom\)\}px \+/)
  assert.doesNotMatch(js, /bottom: `calc\(var\(--mptk-space-4\) \+ 0rpx\)`/)

  const kitJs = read('dist/kit-page/KitPage.js')
  assert.match(kitJs, /bottomOffset: loadingBottomOffset/)
  const kitDts = read('dist/kit-page/KitPage.d.ts')
  assert.match(kitDts, /loadingBottomOffset\?: number/)

  // 样式表仍保留默认基线 bottom: var(--mptk-space-4)，偏移只由 inline calc 叠加，不写死在类里。
  const scss = read('src/kit-page/style/_loading-follow-count.scss')
  assert.match(scss, /\.mptk-fb-loading-follow\s*\{[^}]*bottom:\s*var\(--mptk-space-4\)/)
})

