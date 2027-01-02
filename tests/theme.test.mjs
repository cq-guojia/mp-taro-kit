import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import * as themeApi from '../dist/theme/theme.js'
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

test('auto 主题出口支持运行时切换：明色基线 + 明暗 class 只覆盖颜色键', () => {
  const css = read('../dist/theme/auto.css')
  assert.match(css, /page\s*\{/, 'page 仍是变量根')
  assert.match(css, /--mptk-radius-md:\s*24px/, '基线仍由 page 提供（750 稿）')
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
  assert.equal(pkg.exports['./theme/runtime'], undefined, 'runtime 出口已合并进 auto，不应再对外发布')
  assert.equal(pkg.exports['./theme/auto'].default, './dist/theme/auto.css')
  assert.ok(exists('../dist/theme/auto.d.ts'), 'auto 样式出口缺类型声明')
  for (const name of ['light', 'dark']) {
    assert.ok(exists(`../dist/theme/${name}.css`), `${name} 必须仍在生产物里`)
  }
})

test('跟随主题的颜色 token 必须在明暗两档各自声明，不能在 page 上按明档解析后固定', () => {
  const css = read('../dist/theme/auto.css')
  // V7：page 与 .mptk-light 用选择器组共用浅色基线（一份声明）；页面壳规则单独一条。
  const pageLight = css.match(/page\s*,\s*\.mptk-light\s*\{([^}]*)\}/)?.[1]
  const page = css.match(/(?:^|[;}])\s*page\s*\{([^}]*)\}/)?.[1]
  const dark = css.match(/\.mptk-dark\s*\{([^}]*)\}/)?.[1]
  assert.ok(pageLight && page && dark, '运行时出口缺 page / page,.mptk-light 或 .mptk-dark 规则')

  // 这两条引用 --mptk-fg / --mptk-fg-3 的 token：var() 在声明元素上解析，
  // 只在 page 声明一次会固定在明档值，.mptk-dark 改 --mptk-fg 也带不动后代。
  for (const [token, source] of [
    ['c-content-popup-head-ink', 'fg'],
    ['c-content-popup-head-ink-2', 'fg-3'],
  ]) {
    assert.equal(cssValue(pageLight, token), `var(--mptk-${source})`, `page/.mptk-light 上 ${token} 必须引用 --mptk-${source}`)
    assert.equal(cssValue(dark, token), `var(--mptk-${source})`, `.mptk-dark 上 ${token} 必须重新声明并引用 --mptk-${source}`)
  }
  assert.equal(cssValue(pageLight, 'fg'), '#323233', 'page/.mptk-light 明档字色取 Vant 4 的 #323233，非纯黑')
  assert.ok(/(?:^|[;{])\s*color:\s*var\(--mptk-fg\);/.test(page), 'page 必须把语义字色真正应用，不能只定义变量让宿主落系统纯黑')
  assert.equal(cssValue(dark, 'fg'), '#e6e8eb', '.mptk-dark 字色必须翻亮，head-ink 随之解析到亮值')
})

test('页面底色真源分层：固定单色由 WXSS 画，auto 出口交给官方窗口配置', () => {
  for (const name of ['light', 'dark']) {
    const page = read(`../dist/theme/${name}.css`).match(/page\s*\{([^}]*)\}/)
    assert.ok(page, `${name} 缺 page 规则`)
    assert.match(page[1], /background-color:\s*var\(--mptk-surface-base\)/, `${name} 必须自己画页面底色`)
  }
  const auto = read('../dist/theme/auto.css').match(/page\s*\{([^}]*)\}/)
  assert.ok(auto, 'theme-auto 缺 page 规则')
  assert.doesNotMatch(auto[1], /background-color/, 'auto 出口不得把页面底色写死在 page 上')

  /* 底色可能由 SCSS 变量插值而来，源文件里取不到具体色值，改读编译产物。 */
  const lightBase = cssValue(read('../dist/theme/light.css'), 'surface-base')
  const darkBase = cssValue(read('../dist/theme/dark.css'), 'surface-base')
  assert.ok(lightBase && darkBase, '取不到令牌的明暗底色')
  // theme.json 由插件 emit 到 demo/dist，src 不再落盘。
  const theme = JSON.parse(read('../demo/dist/theme.json'))
  assert.equal(hex(theme.light.bgColor), hex(lightBase), 'theme.json 明色档必须与令牌一致')
  assert.equal(hex(theme.dark.bgColor), hex(darkBase), 'theme.json 暗色档必须与令牌一致')
  assert.ok(!exists('../demo/src/theme.json'), 'src 不应再有 theme.json')

  // 窗口主题由宿主的 darkmode 开启；themeLocation 与窗口背景由插件在 generateBundle 补。
  const appJson = JSON.parse(read('../demo/dist/app.json'))
  assert.equal(appJson.darkmode, true, 'app.json 必须有宿主声明的 darkmode')
  assert.equal(appJson.themeLocation, 'theme.json', 'app.json 必须声明官方变量配置文件')
  for (const field of ['backgroundColor', 'backgroundColorTop', 'backgroundColorBottom', 'backgroundTextStyle']) {
    assert.match(appJson.window[field], /^@/, `${field} 必须引用 theme.json 变量`)
  }
  // 导航栏字段归宿主：插件不再代写背景色，胶囊颜色由 demo app.config.ts 自己引用。
  assert.equal(appJson.window.navigationBarBackgroundColor, undefined, '插件不应再写导航栏背景色')
  assert.equal(appJson.window.navigationBarTextStyle, '@navTxtStyle', '胶囊颜色应由宿主自己声明')
  assert.equal(appJson.window.glassEaselWebview, true, 'Skyline 回退 WebView 时也应走 Glass-Easel')
  // 源码只写开关（darkmode）与导航栏，themeLocation 不能写，否则 Taro 内置通道会去 src 读文件。
  // 只查赋值语句，注释里提到字段名是允许的。
  const config = read('../demo/app.config.ts')
  assert.doesNotMatch(config, /^\s*themeLocation\s*:/m, 'app.config.ts 不应再写 themeLocation 字段')
  assert.match(config, /^\s*darkmode\s*:\s*true/m, 'app.config.ts 必须写 darkmode 作为唯一开关')
})

test('WXSS 不带 @charset，图标选择器保留且构建链使用 lightningcss', () => {
  const config = read('../demo/config/index.js')
  assert.match(config, /cssMinify:\s*'lightningcss'/, 'demo 应用 lightningcss 压缩 CSS')
  assert.match(config, /cssTarget:\s*'chrome61'/, 'lightningcss 需要显式兼容目标，避免压出 Skyline 不支持的 hex/简写')

  for (const file of ['app-origin.wxss', 'common.wxss']) {
    assert.doesNotMatch(read(`../demo/dist/${file}`), /@charset/, `${file} 不应带 Skyline 不支持的 @charset`)
  }
  assert.doesNotMatch(read('../dist/icon/fonts/common-base/style/index.css'), /@charset/, '发布 CSS 不应带 @charset')
  const origin = read('../demo/dist/app-origin.wxss')
  assert.match(origin, /\.mptk-i-demo-c-tool-kit::?before/, 'demo 彩色图标选择器必须存在')
  assert.match(origin, /\.mptk-i-demo-c-logo::?before/, 'demo logo 选择器必须存在')
})

test('WXSS 不补 Skyline 不支持的私有前缀', () => {
  const config = read('../demo/config/index.js')
  assert.match(
    config,
    /overrideBrowserslist:\s*\['ios_saf >= 15\.4', 'and_chr >= 120', 'chrome >= 120'\]/,
    'autoprefixer 目标必须对齐当前微信 WebView 内核',
  )

  for (const file of ['app-origin.wxss', 'common.wxss']) {
    const css = read(`../demo/dist/${file}`)
    assert.doesNotMatch(css, /-webkit-mask-(?:image|repeat|size)\s*:/, `${file} 不应带 -webkit- 遮罩前缀`)
    assert.doesNotMatch(css, /-moz-column-gap\s*:/, `${file} 不应带 -moz- 列间距前缀`)
  }
  const common = read('../demo/dist/common.wxss')
  assert.match(common, /mask-image:\s*url\(/, '标准 mask-image 必须保留')
  assert.match(common, /column-gap:\s*var\(/, '标准 column-gap 必须保留')
})

test('stripAutoWebkitMaskPrefixes：仅剥离同块已存在标准声明的三件套冗余前缀', async () => {
  const { createRequire } = await import('node:module')
  const require = createRequire(import.meta.url)
  const { stripAutoWebkitMaskPrefixes } = require('../scripts/plugin/index.cjs')

  const autoAdded = '.a{-webkit-mask-image:url(x);mask-image:url(x);-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-size:100%;mask-size:100%}'
  assert.equal(
    stripAutoWebkitMaskPrefixes(autoAdded),
    '.a{mask-image:url(x);mask-repeat:no-repeat;mask-size:100%}',
  )
  // 消费方独立手写（无对应标准声明）与非三件套前缀必须原样保留。
  const customOnly = '.b{-webkit-mask-image:url(y);-webkit-mask-composite:xor;mask-image:url(z)}'
  assert.equal(
    stripAutoWebkitMaskPrefixes(customOnly),
    '.b{-webkit-mask-composite:xor;mask-image:url(z)}',
  )
  const standalone = '.c{-webkit-mask-image:url(y)}'
  assert.equal(stripAutoWebkitMaskPrefixes(standalone), standalone)
  // 注释与字符串内字样不得被误伤。
  const literal = '.d{/* -webkit-mask-image:none; */content:"-webkit-mask-image:none;mask-image:none"}'
  assert.equal(stripAutoWebkitMaskPrefixes(literal), literal)
})

test('主题构建链自动发现 src/theme/*.scss，不维护模式清单', () => {
  const build = read('../scripts/build.mjs')
  assert.doesNotMatch(build, /\['light', 'dark', 'auto'\]/, '不应再有写死的模式数组')
  assert.match(build, /files\.filter\(\(entry\) => entry\.endsWith\('\.scss'\)\)/, '必须整套扫描 SCSS 入口')
  assert.match(build, /name\.startsWith\('_'\)/, 'partial 不单独出产物')
  const check = read('../scripts/check.mjs')
  assert.match(check, /主题出口自动校验|themeSources/, '自检必须逐条核对主题出口与产物')
})

test('主题状态：三种模式、热切换、跟随系统与窗口副作用', () => {
  resetKitForTests()
  assert.deepEqual(themeApi.getThemeSnapshot(), { mode: 'auto', systemDark: false, dark: false })

  const listeners = []
  const changes = []
  themeApi.setThemeMode('auto', {
    systemDark: () => true,
    onSystemDarkChange: (notify) => {
      listeners.push(notify)
      return () => {}
    },
    onThemeChange: (dark) => changes.push(dark),
  })
  assert.equal(themeApi.getThemeSnapshot().dark, true, 'auto 必须跟随 systemDark')
  assert.equal(listeners.length, 1, '系统主题监听只注册一次')
  assert.deepEqual(changes, [true], '首次配置即同步原生窗口底色')

  themeApi.setThemeMode('light')
  assert.equal(themeApi.getThemeSnapshot().dark, false, '强制明覆盖系统暗色')
  assert.equal(changes.at(-1), false, '窗口底色跟着热切换')

  themeApi.setThemeMode('dark')
  assert.equal(themeApi.getThemeSnapshot().dark, true, '强制暗覆盖系统')
  assert.equal(changes.at(-1), true)

  themeApi.setThemeMode('auto')
  assert.equal(themeApi.getThemeSnapshot().dark, true, '切回 auto 立即跟随系统')
  themeApi.setSystemDark(false)
  assert.equal(themeApi.getThemeSnapshot().dark, false, '系统主题变化触发热切换')
  assert.equal(changes.at(-1), false)

  assert.throws(() => themeApi.setThemeMode('night'), /非法主题模式/, '非法模式必须抛错')
  resetKitForTests()
})

test('重配 faces 后明暗未变也要回调新的 onThemeChange（HMR 换主题配置）', () => {
  resetKitForTests()
  const first = []
  const second = []
  themeApi.setThemeMode('dark', { onThemeChange: (dark) => { first.push(dark) } })
  themeApi.setThemeMode('dark', { onThemeChange: (dark) => { second.push(dark) } })
  assert.deepEqual(first, [true])
  assert.deepEqual(second, [true], '新回调没跑，窗口底色会停在旧主题配置')
  resetKitForTests()
})

test('主题状态订阅：变更通知、退订后不再通知', () => {
  resetKitForTests()
  const store = themeApi.themeState()
  let calls = 0
  const off = store.subscribe(() => { calls += 1 })
  store.setMode('dark')
  assert.equal(calls, 1)
  off()
  store.setMode('light')
  assert.equal(calls, 1, '退订后不得继续通知')
  resetKitForTests()
})

test('插件窗口主题：宿主没开 darkmode 时一个字段都不写', () => {
  const require = createRequire(import.meta.url)
  const { applyWindowTheme } = require('../dist/plugin/index.cjs')
  const appJson = { pages: ['pages/index/index'], window: { glassEaselWebview: true } }
  const before = structuredClone(appJson)
  assert.equal(applyWindowTheme(appJson), false, '未开 darkmode 不应接管')
  assert.deepEqual(appJson, before, '未开 darkmode 不得改动 app.json')
})

test('插件窗口主题：开了 darkmode 才补 themeLocation 与缺失的窗口背景字段', () => {
  const require = createRequire(import.meta.url)
  const { applyWindowTheme } = require('../dist/plugin/index.cjs')
  const appJson = { darkmode: true, window: { glassEaselWebview: true } }
  assert.equal(applyWindowTheme(appJson), true, '开了 darkmode 应接管')
  assert.equal(appJson.themeLocation, 'theme.json')
  assert.deepEqual(appJson.window, {
    glassEaselWebview: true,
    backgroundColor: '@bgColor',
    backgroundColorTop: '@bgColor',
    backgroundColorBottom: '@bgColor',
    backgroundTextStyle: '@bgTxtStyle',
  }, '只补缺失的背景四项，导航栏一律不写')
})

test('插件窗口主题：宿主已写的字段优先，导航栏不代写', () => {
  const require = createRequire(import.meta.url)
  const { applyWindowTheme } = require('../dist/plugin/index.cjs')
  const appJson = {
    darkmode: true,
    window: {
      backgroundColor: '#f5f5f5',
      navigationBarBackgroundColor: '#fff',
      navigationBarTextStyle: 'black',
    },
  }
  assert.equal(applyWindowTheme(appJson), true)
  assert.equal(appJson.window.backgroundColor, '#f5f5f5', '宿主显式声明不能被覆盖')
  assert.equal(appJson.window.navigationBarBackgroundColor, '#fff', '导航栏保持宿主原值')
  assert.equal(appJson.window.navigationBarTextStyle, 'black')
  assert.equal(appJson.window.backgroundTextStyle, '@bgTxtStyle', '缺失的背景字段仍补')
})

test('插件窗口主题：宿主自带 themeLocation 时退回，不覆盖也不重复 emit', () => {
  const require = createRequire(import.meta.url)
  const { applyWindowTheme } = require('../dist/plugin/index.cjs')
  const appJson = { darkmode: true, themeLocation: 'my-theme.json', window: {} }
  const before = structuredClone(appJson)
  assert.equal(applyWindowTheme(appJson), false, '宿主自管主题文件时不应接管')
  assert.deepEqual(appJson, before, '不得覆盖宿主主题配置')
})

test('构建期固定单色锁定运行时主题：setThemeMode 无法切走', () => {
  resetKitForTests()
  themeApi.setThemeLock('light')
  themeApi.setThemeMode('dark')
  assert.equal(themeApi.getThemeSnapshot().mode, 'light', '固定 light 构建必须锁在 light')
  assert.equal(themeApi.getThemeSnapshot().dark, false)
  themeApi.setThemeMode('auto')
  assert.equal(themeApi.getThemeSnapshot().mode, 'light', 'auto 也不得越过构建期锁定')
  themeApi.setThemeLock(null)
  themeApi.setThemeMode('dark')
  assert.equal(themeApi.getThemeSnapshot().dark, true, '解除锁定后恢复正常切换')
  resetKitForTests()
})
