import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as runtime from '../dist/runtime/index.js'
import { resetKitForTests } from '../dist/testing/index.js'

function read(relative) {
  return readFileSync(new URL(relative, import.meta.url), 'utf8')
}

function exists(relative) {
  return existsSync(new URL(relative, import.meta.url))
}

function cssValue(css, key) {
  return new RegExp(`--mptk-${key}:\\s*([^;]+);`).exec(css)?.[1]?.trim()
}

/** 十六进制颜色按语义比较：#fff 与 #ffffff 是同一色，不算真源漂移。 */
function hex(value) {
  const raw = value.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`
  }
  return raw
}

test('运行时主题出口：三选一原样保留，第四份只覆盖颜色键', () => {
  const css = read('../dist/styles/theme-runtime.css')
  assert.match(css, /page\s*\{/, 'page 仍是变量根')
  assert.match(css, /--mptk-radius-md:\s*12px/, '基线仍由 page 提供')
  assert.match(css, /--mptk-surface-base:\s*#f2f3f5/, 'page 默认明色')
  assert.match(css, /\.mptk-dark\s*\{/, '必须有运行时根标记')
  assert.match(css, /--mptk-fg:\s*#e6e8eb/, '根标记提供暗色值')
  assert.doesNotMatch(css, /prefers-color-scheme/, '运行时模式不靠媒体查询双轨判定')

  const darkRule = css.match(/\.mptk-dark\s*\{([^}]*)\}/)
  assert.ok(darkRule, '找不到 .mptk-dark 规则')
  assert.doesNotMatch(
    darkRule[1],
    /--mptk-radius-|--mptk-font-|--mptk-space-|--mptk-line-/,
    '根标记只覆盖颜色键，不重写 26 个基线变量',
  )

  const lightRule = css.match(/\.mptk-light\s*\{([^}]*)\}/)
  assert.ok(lightRule, '必须有局部明色标记')
  assert.doesNotMatch(
    lightRule[1],
    /--mptk-radius-|--mptk-font-|--mptk-space-|--mptk-line-/,
    '局部明色同样只覆盖颜色键',
  )

  const pkg = JSON.parse(read('../package.json'))
  assert.equal(pkg.exports['./styles/theme-runtime'].default, './dist/styles/theme-runtime.css')
  assert.equal(pkg.exports['./styles/theme-runtime'].types, './dist/styles/theme-runtime.d.ts')
  assert.ok(exists('../dist/styles/theme-runtime.d.ts'), '运行时样式出口缺类型声明')
  for (const name of ['theme-light', 'theme-dark', 'theme-auto']) {
    assert.ok(exists(`../dist/styles/${name}.css`), `${name} 必须仍在生产物里`)
  }
})

test('跟随主题的颜色 token 必须在明暗两档各自声明，不能在 page 上按明档解析后固定', () => {
  const css = read('../dist/styles/theme-runtime.css')
  const page = css.match(/page\s*\{([^}]*)\}/)?.[1]
  const dark = css.match(/\.mptk-dark\s*\{([^}]*)\}/)?.[1]
  assert.ok(page && dark, '运行时出口缺 page 或 .mptk-dark 规则')

  // 这两条引用 --mptk-fg / --mptk-fg-3 的 token：var() 在声明元素上解析，
  // 只在 page 声明一次会固定在明档值，.mptk-dark 改 --mptk-fg 也带不动后代。
  for (const [token, source] of [
    ['c-content-popup-head-ink', 'fg'],
    ['c-content-popup-head-ink-2', 'fg-3'],
  ]) {
    assert.equal(cssValue(page, token), `var(--mptk-${source})`, `page 上 ${token} 必须引用 --mptk-${source}`)
    assert.equal(cssValue(dark, token), `var(--mptk-${source})`, `.mptk-dark 上 ${token} 必须重新声明并引用 --mptk-${source}`)
  }
  assert.equal(cssValue(page, 'fg'), '#323233', 'page 默认明档字色取 Vant 4 的 #323233，非纯黑')
  assert.ok(/(?:^|\n)\s*color:\s*var\(--mptk-fg\);/.test(page), 'page 必须把语义字色真正应用，不能只定义变量让宿主落系统纯黑')
  assert.equal(cssValue(dark, 'fg'), '#e6e8eb', '.mptk-dark 字色必须翻亮，head-ink 随之解析到亮值')
})

test('页面底色真源分层：编译期出口由 WXSS 画，运行时出口交给官方窗口配置', () => {
  for (const name of ['theme-light', 'theme-dark', 'theme-auto']) {
    const page = read(`../dist/styles/${name}.css`).match(/page\s*\{([^}]*)\}/)
    assert.ok(page, `${name} 缺 page 规则`)
    assert.match(page[1], /background-color:\s*var\(--mptk-surface-base\)/, `${name} 必须自己画页面底色`)
  }
  const runtime = read('../dist/styles/theme-runtime.css').match(/page\s*\{([^}]*)\}/)
  assert.ok(runtime, 'theme-runtime 缺 page 规则')
  assert.doesNotMatch(runtime[1], /background-color/, '运行时出口不得把页面底色写死在 page 上')

  /* 底色可能由 SCSS 变量插值而来，源文件里取不到具体色值，改读编译产物。 */
  const lightBase = cssValue(read('../dist/styles/theme-light.css'), 'surface-base')
  const darkBase = cssValue(read('../dist/styles/theme-dark.css'), 'surface-base')
  assert.ok(lightBase && darkBase, '取不到令牌的明暗底色')
  // theme.json 由插件 emit 到 demo/dist，src 不再落盘。
  const theme = JSON.parse(read('../demo/dist/theme.json'))
  assert.equal(hex(theme.light.bgColor), hex(lightBase), 'theme.json 明色档必须与令牌一致')
  assert.equal(hex(theme.dark.bgColor), hex(darkBase), 'theme.json 暗色档必须与令牌一致')
  assert.ok(!exists('../demo/src/theme.json'), 'src 不应再有 theme.json')

  // 官方窗口字段由插件在 generateBundle 补进 demo/dist/app.json。
  const appJson = JSON.parse(read('../demo/dist/app.json'))
  assert.equal(appJson.darkmode, true, 'app.json 必须有 darkmode')
  assert.equal(appJson.themeLocation, 'theme.json', 'app.json 必须声明官方变量配置文件')
  for (const field of ['backgroundColor', 'backgroundColorTop', 'backgroundColorBottom', 'navigationBarBackgroundColor']) {
    assert.match(appJson.window[field], /^@/, `${field} 必须引用 theme.json 变量`)
  }
  // 源码不再写这些字段，否则 Taro 内置通道会从 src 读 theme.json 再 emit，与插件重复。
  // 只查赋值语句，注释里提到字段名是允许的。
  const config = read('../demo/app.config.ts')
  assert.doesNotMatch(config, /^\s*themeLocation\s*:/m, 'app.config.ts 不应再写 themeLocation 字段')
  assert.doesNotMatch(config, /^\s*darkmode\s*:/m, 'app.config.ts 不应再写 darkmode 字段')
})

test('主题构建链自动发现 theme-*.scss，不维护模式清单', () => {
  const build = read('../scripts/build.mjs')
  assert.doesNotMatch(build, /\['light', 'dark', 'auto'\]/, '不应再有写死的模式数组')
  assert.match(build, /startsWith\('theme-'\)/, '必须按文件名自动发现主题入口')
  const check = read('../scripts/check.mjs')
  assert.match(check, /主题出口自动校验|themeSources/, '自检必须逐条核对主题出口与产物')
})

test('主题状态：三种模式、热切换、跟随系统与窗口副作用', () => {
  resetKitForTests()
  assert.deepEqual(runtime.getThemeSnapshot(), { mode: 'auto', systemDark: false, dark: false })

  const listeners = []
  const changes = []
  runtime.setThemeMode('auto', {
    systemDark: () => true,
    onSystemDarkChange: (notify) => {
      listeners.push(notify)
      return () => {}
    },
    onDarkChange: (dark) => changes.push(dark),
  })
  assert.equal(runtime.getThemeSnapshot().dark, true, 'auto 必须跟随 systemDark')
  assert.equal(listeners.length, 1, '系统主题监听只注册一次')
  assert.deepEqual(changes, [true], '首次配置即同步原生窗口底色')

  runtime.setThemeMode('light')
  assert.equal(runtime.getThemeSnapshot().dark, false, '强制明覆盖系统暗色')
  assert.equal(changes.at(-1), false, '窗口底色跟着热切换')

  runtime.setThemeMode('dark')
  assert.equal(runtime.getThemeSnapshot().dark, true, '强制暗覆盖系统')
  assert.equal(changes.at(-1), true)

  runtime.setThemeMode('auto')
  assert.equal(runtime.getThemeSnapshot().dark, true, '切回 auto 立即跟随系统')
  runtime.setSystemDark(false)
  assert.equal(runtime.getThemeSnapshot().dark, false, '系统主题变化触发热切换')
  assert.equal(changes.at(-1), false)

  assert.throws(() => runtime.setThemeMode('night'), /非法主题模式/, '非法模式必须抛错')
  resetKitForTests()
})

test('重配 faces 后明暗未变也要回调新的 onDarkChange（HMR 换主题配置）', () => {
  resetKitForTests()
  const first = []
  const second = []
  runtime.setThemeMode('dark', { onDarkChange: (dark) => { first.push(dark) } })
  runtime.setThemeMode('dark', { onDarkChange: (dark) => { second.push(dark) } })
  assert.deepEqual(first, [true])
  assert.deepEqual(second, [true], '新回调没跑，窗口底色会停在旧主题配置')
  resetKitForTests()
})

test('主题状态订阅：变更通知、退订后不再通知', () => {
  resetKitForTests()
  const store = runtime.themeState()
  let calls = 0
  const off = store.subscribe(() => { calls += 1 })
  store.setMode('dark')
  assert.equal(calls, 1)
  off()
  store.setMode('light')
  assert.equal(calls, 1, '退订后不得继续通知')
  resetKitForTests()
})
