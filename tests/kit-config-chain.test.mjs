// 统一配置链回归：从配置真源走到最终生效行为，断言全部取自配置，不写死默认值。
import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  generate, mergeConfig, validateConfig, resolveAlias, readTokensTemplate, renderRuntimePatchGenerated, resolveConfig,
} from '../scripts/lib/kit-config.mjs'
import { toCanonicalIR } from '../scripts/lib/kit-config-shape.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const read = (relative) => readFileSync(path.join(root, relative), 'utf8')
const exists = (relative) => existsSync(path.join(root, relative))
const stripStamp = (text) => text.replace(/^\/\/ @mptk-inputs:[0-9a-f]+\r?\n/m, '')

const authorTree = (await import(pathToFileURL(path.join(root, 'kit.config.mjs')).href)).default
const defaults = resolveConfig(authorTree)
const overrides = (await import(pathToFileURL(path.join(root, 'demo/kit.config.mjs')).href)).default
const pkg = JSON.parse(read('package.json'))

const GROUPS = ['primitives', 'base', 'page', 'surface', 'light', 'dark', 'component', 'structure', 'runtime', 'window']

test('配置真源全量可配：十组齐备、明暗同名同数、键数有锚点', () => {
  assert.doesNotThrow(() => validateConfig(defaults))
  for (const group of GROUPS) assert.equal(typeof defaults[group], 'object', `缺分组 ${group}`)
  assert.equal(defaults.schemaVersion, 4)
  assert.deepEqual(Object.keys(defaults.light).sort(), Object.keys(defaults.dark).sort())
  assert.deepEqual(Object.keys(defaults.primitives.light).sort(), Object.keys(defaults.primitives.dark).sort())
  const total = ['base', 'light', 'dark', 'component', 'structure']
    .reduce((sum, group) => sum + Object.keys(defaults[group]).length, 0)
  assert.ok(total > 200, `可配项只有 ${total} 个，配置表被截断了`)
})

test('buttonColor 策略：非法 strategy / tone / 对比度阈值当场拦下', () => {
  const mutate = (path, value) => {
    const config = structuredClone(defaults)
    const keys = path.split('.')
    let node = config
    for (const key of keys.slice(0, -1)) node = node[key]
    node[keys.at(-1)] = value
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate('runtime.buttonColor.strategy', 'tonal')))
  assert.throws(() => validateConfig(mutate('runtime.buttonColor.strategy', 'alpha')), /strategy/)
  assert.throws(() => validateConfig(mutate('runtime.buttonColor.dark.softContainerTone', 101)), /softContainerTone/)
  assert.throws(() => validateConfig(mutate('runtime.buttonColor.minTextContrast', -1)), /minTextContrast/)
  assert.throws(() => validateConfig(mutate('runtime.buttonColor.inkOnBrightAccent', '')), /inkOnBrightAccent/)
})

test('controlSizeDefault 只收可点控件档，展示档会被生成类型拒绝', () => {
  const mutate = (tier) => {
    const config = structuredClone(defaults)
    config.runtime.controlSizeDefault = tier
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate('xs')))
  assert.throws(() => validateConfig(mutate('xxs')), /controlSizeDefault/)
  assert.throws(() => validateConfig(mutate('3xs')), /controlSizeDefault/)
})

test('别名与合并：CSS 运行时别名原样保留，配置层别名解析到字面量，未知键当场拦下', () => {
  assert.equal(resolveAlias('@blue', defaults, 'light'), defaults.primitives.light.blue)
  assert.equal(resolveAlias('@blue', defaults, 'dark'), defaults.primitives.dark.blue)
  assert.equal(resolveAlias('@light:gray-2', defaults, 'dark'), defaults.primitives.light['gray-2'])
  assert.equal(resolveAlias('@dark:gray-1', defaults, 'light'), defaults.primitives.dark['gray-1'])
  assert.equal(resolveAlias('var(--mptk-radius-md)', defaults, 'light'), 'var(--mptk-radius-md)')
  assert.throws(() => resolveAlias('@not-exist', defaults, 'light'), /不存在的色板项/)

  const cyclic = structuredClone(defaults)
  cyclic.primitives.light.blue = '@blue'
  assert.throws(() => resolveAlias('@blue', cyclic, 'light'), /成环/)

  assert.throws(() => mergeConfig(defaults, { base: { '--mptk-not-exist': '1px' } }), /不是可配项/)
  assert.equal(
    mergeConfig(defaults, { base: { '--mptk-radius-md': '13px' } }).base['--mptk-radius-md'],
    '13px',
  )
})

test('库模式产物与落盘一致，且绝不读宿主差异', () => {
  const { files, config } = generate(authorTree, {}, {
    mode: 'lib', tokensTemplate: readTokensTemplate(root), srcRoot: path.join(root, 'src'),
  })
  for (const [relative, content] of Object.entries(files)) {
    assert.ok(exists(relative), `缺生成物 ${relative}`)
    assert.equal(stripStamp(read(relative)), content, `${relative} 与配置不一致`)
  }
  const overrideValue = overrides.component.spinner.geometry['--mptk-c-spinner-rotate-dur']
  assert.equal(config.component['--mptk-c-spinner-rotate-dur'], defaults.component['--mptk-c-spinner-rotate-dur'])
  assert.notEqual(config.component['--mptk-c-spinner-rotate-dur'], overrideValue)
})

test('宿主与演示资产分入口：host 走内存、演示资产落盘，差异都进覆盖层与配置表', () => {
  const { files, config } = generate(authorTree, overrides, { mode: 'host', outDir: 'demo/src' })
  const { files: demoFiles } = generate(authorTree, overrides, { mode: 'demo-assets', outDir: 'demo/src' })
  // host 三件套不再落 src：只核对内存产物存在，磁盘不存在。
  for (const relative of Object.keys(files)) {
    assert.ok(!exists(relative), `host 产物不应落 ${relative}`)
  }
  // demo-assets 仍落盘。
  for (const [relative, content] of Object.entries(demoFiles)) {
    assert.ok(exists(relative), `缺生成物 ${relative}`)
    assert.equal(stripStamp(read(relative)), content, `${relative} 与配置不一致`)
  }
  const changed = Object.entries(overrides.component.spinner.geometry)[0]
  const applied = changed[1]
  assert.ok(files['demo/src/app-theme.scss'].includes(`${changed[0]}: ${applied};`), '差异没进宿主覆盖层')
  assert.ok(demoFiles['demo/src/kit-config.generated.ts'].includes(`"value": "${applied}"`), '差异没进配置页数据')
  const theme = JSON.parse(files['demo/src/theme.json'])
  assert.equal(
    theme.light.bgColor,
    defaults.primitives.light[defaults.window.light.bgColor.replace('@light:', '')],
  )
  // 编译期主题与 JS 运行时配置必须同源：补丁里带解析后的窗口色与按钮策略。
  const patch = files['demo/src/kit-config.runtime.generated.ts']
  assert.match(patch, /export const HOST_KIT_CONFIG/, '缺运行时补丁出口')
  assert.ok(patch.includes(`"bgColor": ${JSON.stringify(theme.light.bgColor)}`), '补丁里不是解析后的窗口底色')
  assert.ok(patch.includes(`"minTextContrast": ${config.runtime.buttonColor.minTextContrast}`), '补丁缺运行时策略')
  // 演示站必须把运行时补丁交给 createKitApp，否则按钮对比度仍按库默认页面底算。
  assert.match(read('demo/kit.config.mjs'), /loading: \{ defaultUi: true \}/, '宿主差异仍走 kit.config.mjs 统一配置')
})

test('宿主覆盖 primitives / page / surface 真生效，关键帧 internals 不写假声明', () => {
  const patch = {
    primitives: { light: { blue: '#111111' }, dark: { blue: '#222222' } },
    foundation: { internals: { '--mptk-s-kf-40': '45%' } },
    platform: {
      page: { 'font-size': '20px', color: '@blue' },
      surface: { 'background-color': '@blue' },
    },
  }
  const { files } = generate(authorTree, patch, { mode: 'host', outDir: 'demo/src' })
  const { files: demoFiles } = generate(authorTree, patch, { mode: 'demo-assets', outDir: 'demo/src' })
  const scss = files['demo/src/app-theme.scss']
  const block = (selector) => new RegExp(`${selector}\\s*\\{[\\s\\S]*?\\n\\}`).exec(scss)?.[0] ?? ''
  assert.match(scss, /--mptk-blue: #111111;/, 'primitives 覆盖没写进明档')
  assert.match(scss, /--mptk-blue: #222222;/, 'primitives 覆盖没写进暗档')
  assert.match(block('page'), /font-size: 20px;/, 'platform.page 覆盖没落进页面壳')
  assert.match(block('page'), /color: #111111;/, 'platform.page 别名没按明档解析')
  assert.match(block('\\.mptk-dark'), /color: #222222;/, 'platform.page 别名没在暗档写回，正文会被明档色钉死')
  assert.match(block('\\.mptk-light'), /color: #111111;/, '局部明档容器没有把 page 别名切回明档')
  assert.match(block('\\.mptk-light'), /--mptk-surface-base: #111111;/, '局部明档容器没把页面底色变量切回明档')
  assert.match(scss, /--mptk-surface-base: #111111;/, 'platform.surface 明档别名没按覆盖后的 primitives.blue 解析')
  assert.match(scss, /--mptk-surface-base: #222222;/, 'platform.surface 暗档别名不能沿用明档解析值')
  assert.doesNotMatch(scss, /--mptk-s-kf-40/, '关键帧 internals 只出 Sass 变量，不能写无效 CSS 声明')
  const rows = demoFiles['demo/src/kit-config.generated.ts']
  assert.match(rows, /"key": "page\.font-size"[\s\S]{0,160}?"value": "20px"/, '配置页页面壳行的值不生效')
  assert.match(
    rows,
    /"key": "page\.color"[\s\S]{0,200}?"value": "明 #111111 \/ 暗 #222222"/,
    '配置页没有把 page 别名的明暗两个生效值都列出来',
  )
  assert.match(
    rows,
    /"key": "surface\.background-color"[\s\S]{0,200}?"value": "明 #111111 \/ 暗 #222222"/,
    '配置页没有把 surface 别名的明暗两个生效值都列出来',
  )
})

test('变异：改一个键只 diff 目标声明，生成器不能退化成恒等函数', () => {
  const target = '--mptk-radius-md'
  const mutated = structuredClone(authorTree)
  mutated.foundation.radius[target] = '25px'
  const variant = generate(mutated, {}, {
    mode: 'lib', tokensTemplate: readTokensTemplate(root),
  })
  const baseline = generate(authorTree, {}, { mode: 'lib', tokensTemplate: readTokensTemplate(root) })
  const declarations = (text) => Object.fromEntries(
    [...text.matchAll(/^\s*([\w-]+):\s*([^;]+);/gm)].map((hit) => [hit[1], hit[2].trim()]),
  )
  const before = declarations(baseline.files['src/design/_tokens.scss'])
  const after = declarations(variant.files['src/design/_tokens.scss'])
  const diff = Object.keys(before).filter((key) => before[key] !== after[key])
  assert.deepEqual(diff, [target])
  assert.equal(after[target], '25px')
})

test('发布链：CLI / 纯函数 / 默认表与源码逐字一致，两个出口都能加载', () => {
  for (const [source, published] of [
    ['scripts/gen-kit-config.mjs', 'dist/config/cli.mjs'],
    ['scripts/lib/kit-config.mjs', 'dist/config/lib/kit-config.mjs'],
    ['scripts/lib/kit-config-shape.mjs', 'dist/config/lib/kit-config-shape.mjs'],
    ['scripts/lib/derive-color.mjs', 'dist/config/lib/derive-color.mjs'],
    ['kit.config.mjs', 'dist/config/defaults.mjs'],
  ]) {
    assert.ok(exists(published), `发布产物缺 ${published}`)
    assert.equal(read(published), read(source), `${published} 与源码漂移`)
  }
  assert.ok(pkg.files.includes('dist') && pkg.files.includes('plugin'))
  assert.equal(pkg.bin['mptk-gen-config'], './dist/config/cli.mjs')
  assert.ok(exists('plugin/index.js') && exists('plugin/package.json'), 'Taro 插件物理入口缺失')

  const plugin = require(path.join(root, 'plugin/index.js'))
  assert.equal(typeof plugin, 'function', 'Taro resolve.sync 找到的入口必须是可 require 的函数')
  assert.equal(plugin, require(path.join(root, 'dist/plugin/index.cjs')), '物理入口与 exports 入口必须是同一份实现')
  assert.equal(typeof require(path.join(root, 'dist/config/kit-config.cjs')).setKitConfig, 'function')
})

test('运行时契约：默认表、request 默认值与命令式 API 都读同一份配置', async () => {
  const config = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  assert.equal(config.getKitConfig().runtime.request.timeout, defaults.runtime.request.timeout)
})

test('runtime.http.loading：生成器校验 boolean，生成表带父层路径与真实值', () => {
  const mutate = (value) => {
    const config = structuredClone(defaults)
    config.runtime.http.loading = value
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate(false)))
  assert.doesNotThrow(() => validateConfig(mutate(true)))
  assert.throws(() => validateConfig(mutate('true')), /runtime\.http\.loading/)
  assert.match(read('demo/src/kit-config.generated.ts'), /"key": "runtime\.http\.loading"/)
  assert.match(read('demo/src/kit-config.generated.ts'), /"label": "运行时默认 · http\.loading"/)
  assert.match(read('demo/src/kit-config.generated.ts'), /"key": "runtime\.http\.loading",\s*"label": "运行时默认 · http\.loading",[\s\S]*?"value": "false"/)
})

test('宿主补丁带 runtime.http.loading：配置页显示的值与注入后的生效值一致', async () => {
  const patched = mergeConfig(defaults, { runtime: { http: { loading: true } } })
  const patch = renderRuntimePatchGenerated(patched)
  const literal = patch.match(/export const HOST_KIT_CONFIG = (\{[\s\S]*?\}) as const/)?.[1]
  assert.ok(literal, '补丁必须导出 HOST_KIT_CONFIG')
  const hostConfig = JSON.parse(literal.replace(/,\s*([}\]])/g, '$1'))
  assert.equal(hostConfig.runtime.http.loading, true, '补丁文本里的值必须是 true')
  const { getKitConfig, setKitConfig } = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  setKitConfig(hostConfig)
  assert.equal(getKitConfig().runtime.http.loading, true, '把补丁原样注入后，请求层读到同一值')
})

test('runtime.loading.defaultUi 是独立开关：校验、生成表、宿主补丁互不影响', async () => {
  const mutate = (value) => {
    const config = structuredClone(defaults)
    config.runtime.loading.defaultUi = value
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate(false)))
  assert.doesNotThrow(() => validateConfig(mutate(true)))
  assert.throws(() => validateConfig(mutate('true')), /runtime\.loading\.defaultUi/)
  const generated = read('demo/src/kit-config.generated.ts')
  assert.match(generated, /"key": "runtime\.loading\.defaultUi"/)
  assert.match(generated, /"label": "运行时默认 · loading\.defaultUi"/)
  const patched = mergeConfig(defaults, { runtime: { loading: { defaultUi: true } } })
  assert.equal(patched.runtime.http.loading, false, '显示开关不能顺手打开请求计数')
  assert.match(renderRuntimePatchGenerated(patched), /"defaultUi": true/)
  const { getKitConfig, setKitConfig } = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  setKitConfig({ runtime: { http: { loading: true }, loading: { defaultUi: true } } })
  assert.equal(getKitConfig().runtime.loading.defaultUi, true)
  assert.equal(getKitConfig().runtime.http.loading, true, '显示开关不能关掉已有的请求计数')
})

test('runtime.loading 的角标形态与主色：校验、生成表、宿主补丁同源', async () => {
  const mutate = (patch) => {
    const config = structuredClone(defaults)
    Object.assign(config.runtime.loading, patch)
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate({ variant: 'blocks', color: '#12a594' })))
  assert.throws(() => validateConfig(mutate({ variant: 'dot' })), /runtime\.loading\.variant/)
  assert.throws(() => validateConfig(mutate({ color: 12 })), /runtime\.loading\.color/)
  assert.throws(() => validateConfig(mutate({ color: 'brand' })), /runtime\.loading\.color/)
  assert.throws(() => validateConfig(mutate({ color: '' })), /runtime\.loading\.color/, '空串不算色值，没有跟随主题这一档')

  const generated = read('demo/src/kit-config.generated.ts')
  assert.match(generated, /"key": "runtime\.loading\.variant"/)
  assert.match(generated, /"key": "runtime\.loading\.color"/)

  const patched = mergeConfig(defaults, { runtime: { loading: { variant: 'blocks', color: '#12a594' } } })
  assert.match(renderRuntimePatchGenerated(patched), /"variant": "blocks"/)
  assert.match(renderRuntimePatchGenerated(patched), /"color": "#12a594"/)
  assert.equal(patched.runtime.loading.defaultUi, false, '改外观不能顺手打开内置 UI')

  /* 生成的 interface 少写一个联合成员时，tsc 才会炸；这里先一步挡住。 */
  const declaration = read('src/config/kit-config.generated.ts')
  assert.match(declaration, /variant: 'ring' \| 'blocks'/)
  assert.match(declaration, /color: string/)

  const { getKitConfig, setKitConfig } = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  /* 显式把开关打开再只改颜色：断言不依赖上一条用例留下的槽状态。 */
  setKitConfig({ runtime: { loading: { defaultUi: true } } })
  setKitConfig({ runtime: { loading: { color: '#12a594' } } })
  assert.equal(getKitConfig().runtime.loading.color, '#12a594')
  assert.equal(getKitConfig().runtime.loading.variant, 'ring', '改颜色不能抹掉形态的生效值')
  assert.equal(getKitConfig().runtime.loading.defaultUi, true, '改颜色不能关掉已打开的开关')
})

test('runtime.loading 的显隐延迟：0 合法、负数与非数拦下、生成表同源', () => {
  const mutate = (patch) => {
    const config = structuredClone(defaults)
    Object.assign(config.runtime.loading, patch)
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate({ showDelay: 0, hideDelay: 0 })), '0 表示立即显示/立即收起')
  assert.doesNotThrow(() => validateConfig(mutate({ showDelay: 400, hideDelay: 200 })))
  assert.throws(() => validateConfig(mutate({ showDelay: -1 })), /runtime\.loading\.showDelay/)
  assert.throws(() => validateConfig(mutate({ hideDelay: '120' })), /runtime\.loading\.hideDelay/)
  assert.throws(() => validateConfig(mutate({ hideDelay: Number.NaN })), /runtime\.loading\.hideDelay/)
  assert.throws(
    () => toCanonicalIR({ runtime: { loading: { showDalay: 1 } } }),
    /未识别的键：runtime\.loading\.showDalay/,
    '子块键名拼错必须当场报错，不能静默丢配置',
  )

  const patched = mergeConfig(defaults, { runtime: { loading: { showDelay: 400, hideDelay: 200 } } })
  assert.equal(patched.runtime.loading.showDelay, 400)
  assert.equal(patched.runtime.loading.hideDelay, 200)
  assert.equal(patched.runtime.loading.defaultUi, false, '改延迟不能顺手打开内置 UI')
  assert.match(renderRuntimePatchGenerated(patched), /"showDelay": 400/)

  const declaration = read('src/config/kit-config.generated.ts')
  assert.match(declaration, /showDelay: number/)
  assert.match(declaration, /hideDelay: number/)
})

test('runtime.loading.bottomOffset：默认 0、非负数值校验、形状白名单、生成表与宿主补丁同源', async () => {
  assert.equal(defaults.runtime.loading.bottomOffset, 0, '库默认不偏移，保持现有位置')
  const mutate = (patch) => {
    const config = structuredClone(defaults)
    Object.assign(config.runtime.loading, patch)
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate({ bottomOffset: 0 })), '0 合法（不偏移）')
  assert.doesNotThrow(() => validateConfig(mutate({ bottomOffset: 120 })), '120 即 120rpx，对齐自定义 tabBar 高度')
  assert.throws(() => validateConfig(mutate({ bottomOffset: -1 })), /runtime\.loading\.bottomOffset/)
  assert.throws(() => validateConfig(mutate({ bottomOffset: '120' })), /runtime\.loading\.bottomOffset/)
  assert.throws(() => validateConfig(mutate({ bottomOffset: Number.NaN })), /runtime\.loading\.bottomOffset/)
  assert.throws(
    () => toCanonicalIR({ runtime: { loading: { bottomOfset: 1 } } }),
    /未识别的键：runtime\.loading\.bottomOfset/,
    '子块键名拼错必须当场报错，mergeConfig 只认默认表已有键',
  )

  const generated = read('demo/src/kit-config.generated.ts')
  assert.match(generated, /"key": "runtime\.loading\.bottomOffset"/)
  assert.match(generated, /"label": "运行时默认 · loading\.bottomOffset"/)
  assert.match(generated, /"key": "runtime\.loading\.bottomOffset",[\s\S]*?"value": "0"/)

  const patched = mergeConfig(defaults, { runtime: { loading: { bottomOffset: 120 } } })
  assert.equal(patched.runtime.loading.bottomOffset, 120)
  assert.equal(patched.runtime.loading.defaultUi, false, '改偏移不能顺手打开内置 UI')
  assert.match(renderRuntimePatchGenerated(patched), /"bottomOffset": 120/)

  const declaration = read('src/config/kit-config.generated.ts')
  assert.match(declaration, /bottomOffset: number/)

  const { getKitConfig, setKitConfig } = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  setKitConfig({ runtime: { loading: { bottomOffset: 120 } } })
  assert.equal(getKitConfig().runtime.loading.bottomOffset, 120)
  setKitConfig({ runtime: { loading: { defaultUi: true } } })
  assert.equal(getKitConfig().runtime.loading.bottomOffset, 120, '改别的 loading 键不能抹掉已生效的偏移')
  assert.equal(getKitConfig().runtime.loading.defaultUi, true)
})

test('runtime.toast.bottomOffset：默认 0、非负数值校验、形状白名单（作者树与运行时同槽 runtime.toast）、生成表与运行时合并', async () => {
  assert.equal(defaults.runtime.toast.bottomOffset, 0, '库默认不偏移，保持现有位置')
  const mutate = (patch) => {
    const config = structuredClone(defaults)
    Object.assign(config.runtime.toast, patch)
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate({ bottomOffset: 0 })), '0 合法（不偏移）')
  assert.doesNotThrow(() => validateConfig(mutate({ bottomOffset: 160 })), '160 即 160rpx，对齐自定义 tabBar 与中间圆钮')
  assert.throws(() => validateConfig(mutate({ bottomOffset: -1 })), /runtime\.toast\.bottomOffset/)
  assert.throws(() => validateConfig(mutate({ bottomOffset: '160' })), /runtime\.toast\.bottomOffset/)
  assert.throws(() => validateConfig(mutate({ bottomOffset: Number.NaN })), /runtime\.toast\.bottomOffset/)
  // 作者树与运行时同槽：toast 直接挂在 runtime.toast，不再有 runtime.ui 中间层。
  // 拼错必须在形状阶段报错而不是静默丢键。
  assert.throws(
    () => toCanonicalIR({ runtime: { toast: { bottomOfset: 1 } } }),
    /未识别的键：runtime\.toast\.bottomOfset/,
    '作者树子块键名拼错必须当场报错',
  )
  assert.throws(
    () => toCanonicalIR({ runtime: { ui: { toast: { bottomOffset: 120 } } } }),
    /未识别的键：runtime\.ui/,
    '旧的 runtime.ui 中间层必须报错，不能保留双轨',
  )
  const ir = toCanonicalIR({ runtime: { toast: { bottomOffset: 120 } } })
  assert.equal(ir.runtime.toast.bottomOffset, 120, '作者树 runtime.toast 必须原样进入运行时同槽')

  const generated = read('demo/src/kit-config.generated.ts')
  assert.match(generated, /"key": "runtime\.toast\.bottomOffset"/)
  assert.match(generated, /"label": "运行时默认 · toast\.bottomOffset"/)
  assert.match(generated, /"key": "runtime\.toast\.bottomOffset",[\s\S]*?"value": "0"/)

  const patched = mergeConfig(defaults, { runtime: { toast: { bottomOffset: 160 } } })
  assert.equal(patched.runtime.toast.bottomOffset, 160)
  assert.equal(patched.runtime.toast.edgeInset, 16, '改偏移不能丢掉同块其它键')
  assert.match(renderRuntimePatchGenerated(patched), /"bottomOffset": 160/)

  const declaration = read('src/config/kit-config.generated.ts')
  assert.match(declaration, /toast: \{[^}]*bottomOffset: number/)

  const { getKitConfig, setKitConfig } = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  setKitConfig({ runtime: { toast: { bottomOffset: 160 } } })
  assert.equal(getKitConfig().runtime.toast.bottomOffset, 160)
  setKitConfig({ runtime: { toast: { edgeInset: 20 } } })
  assert.equal(getKitConfig().runtime.toast.bottomOffset, 160, '改别的 toast 键不能抹掉已生效的偏移')
  assert.equal(getKitConfig().runtime.toast.edgeInset, 20)
})

test('runtime.http.dedupe：boolean 校验、生成表与配置页同源、拼错当场报错', () => {
  const mutate = (value) => {
    const config = structuredClone(defaults)
    config.runtime.http.dedupe = value
    return config
  }
  assert.doesNotThrow(() => validateConfig(mutate(false)))
  assert.doesNotThrow(() => validateConfig(mutate(true)))
  assert.throws(() => validateConfig(mutate('true')), /runtime\.http\.dedupe/)
  assert.throws(
    () => toCanonicalIR({ runtime: { http: { dedupee: true } } }),
    /未识别的键：runtime\.http\.dedupee/,
    'http 子块键名拼错必须当场报错，不能静默丢配置',
  )
  const generated = read('demo/src/kit-config.generated.ts')
  assert.match(generated, /"key": "runtime\.http\.dedupe"/)
  assert.match(generated, /"label": "运行时默认 · http\.dedupe"/)
  assert.match(generated, /"key": "runtime\.http\.dedupe",\s*"label": "运行时默认 · http\.dedupe",[\s\S]*?"value": "true"/)
  assert.match(read('src/config/kit-config.generated.ts'), /dedupe: boolean/)
  const patched = mergeConfig(defaults, { runtime: { http: { dedupe: false } } })
  assert.equal(patched.runtime.http.dedupe, false)
  assert.equal(patched.runtime.http.loading, defaults.runtime.http.loading, '关去重不能顺手改请求计数')
  assert.match(renderRuntimePatchGenerated(patched), /"dedupe": false/)
})

test('runtime.kitPage 刷新/二楼全量槽位：嵌套逐键合并、布尔覆盖与校验器拦非法值', () => {
  const base = structuredClone(defaults)
  const merged = mergeConfig(base, {
    runtime: {
      kitPage: {
        pullDownRefresh: { wave: { height: 96 }, ring: { spinDuration: 600 }, transition: { retractMs: 300 } },
        secondFloor: {
          preview: { start: '6%', minScale: 1 },
          closeButton: { iconSize: 32, text: '返回' },
          transition: { durationMs: 280 },
        },
      },
    },
  })
  assert.doesNotThrow(() => validateConfig(merged))
  const pull = merged.runtime.kitPage.pullDownRefresh
  assert.equal(pull.maxOverscroll, null, 'maxOverscroll 默认 null 交给运行时自动推导')
  assert.equal(pull.backgroundHeight, null, 'backgroundHeight 默认 null 对齐刷新停驻点')
  assert.equal(pull.waveColor, null, 'waveColor 默认 null 回落语义页面底色')
  assert.equal(pull.wave.height, 96)
  assert.equal(pull.wave.visible, true, '局部覆盖不抹掉同对象其它默认键')
  assert.equal(pull.ring.spinDuration, 600)
  assert.equal(pull.ring.size, 28)
  assert.equal(pull.transition.retractMs, 300)
  assert.equal(pull.transition.settleMs, 240)
  const floor = merged.runtime.kitPage.secondFloor
  assert.equal(floor.preview.start, '6%')
  assert.equal(floor.preview.minScale, 1)
  assert.equal(floor.preview.hintEnd, '22%')
  assert.equal(floor.closeButton.iconSize, 32)
  assert.equal(floor.closeButton.text, '返回')
  assert.equal(floor.closeButton.bottom, null)
  assert.equal(floor.transition.durationMs, 280)
  assert.equal(floor.transition.easing, defaults.runtime.kitPage.secondFloor.transition.easing)

  const disabled = mergeConfig(base, { runtime: { kitPage: { secondFloor: { closeButton: false } } } })
  assert.equal(disabled.runtime.kitPage.secondFloor.closeButton, false, 'closeButton 允许布尔覆盖默认对象')
  assert.doesNotThrow(() => validateConfig(disabled))
  assert.throws(
    () => mergeConfig(base, { runtime: { kitPage: { secondFloor: { closeButton: 'no' } } } }),
    /closeButton/,
  )

  const mutate = (path, value) => {
    const config = structuredClone(base)
    const keys = path.split('.')
    let node = config
    for (const key of keys.slice(0, -1)) node = node[key]
    node[keys.at(-1)] = value
    return config
  }
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.ring.color', '')), /ring\.color/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.transition.settleMs', 0)), /transition\.settleMs/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.wave.visible', 'yes')), /wave\.visible/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.background', { type: 'radial' })), /background/)
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.maxOverscroll', 320)))
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.backgroundHeight', 200)))
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.maxOverscroll', 0)), /maxOverscroll/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.maxOverscroll', '120')), /maxOverscroll/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.backgroundHeight', -1)), /backgroundHeight/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.backgroundHeight', 'auto')), /backgroundHeight/)
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.waveColor', '#F6C96F')))
  assert.doesNotThrow(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.waveColor', { light: '#F6C96F', dark: '#333333' })))
  assert.throws(() => validateConfig(mutate('runtime.kitPage.pullDownRefresh.waveColor', { light: '' })), /pullDownRefresh\.waveColor/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.preview.maxOpacity', 2)), /preview\.maxOpacity/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.closeButton', { iconSize: 0 })), /closeButton\.iconSize/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.transition.easing', ' ')), /transition\.easing/)
  assert.throws(() => validateConfig(mutate('runtime.kitPage.secondFloor.waveColor', { light: '' })), /waveColor/)
  assert.throws(
    () => validateConfig(mutate('runtime.kitPage.secondFloor.background', { light: { light: '#fff', dark: '#000' }, dark: '#111' })),
    /secondFloor\.background/,
  )
})

test('runtime 每个子组的局部覆盖都不抹掉同组其它键（新增子组自动纳管）', async () => {
  const { getKitConfig, setKitConfig, DEFAULT_KIT_CONFIG } = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  setKitConfig(DEFAULT_KIT_CONFIG)
  for (const [group, value] of Object.entries(DEFAULT_KIT_CONFIG.runtime)) {
    if (typeof value !== 'object' || value === null) continue
    const before = JSON.parse(JSON.stringify(getKitConfig().runtime[group]))
    setKitConfig({ runtime: { [group]: { probeOnly: 'probe' } } })
    const after = getKitConfig().runtime[group]
    for (const key of Object.keys(before)) {
      assert.deepEqual(after[key], before[key], `runtime.${group}.${key} 被局部覆盖抹掉了`)
    }
  }
})

test('构建期 theme 三选一：默认 auto，非法值拒绝；插件按配置解析对应主题产物', () => {
  assert.equal(authorTree.theme, 'auto')
  const invalid = structuredClone(defaults)
  invalid.theme = 'dark-only'
  assert.throws(() => validateConfig(invalid), /theme 只能是/)
  assert.doesNotThrow(() => validateConfig({ ...defaults, theme: 'light' }))
  assert.doesNotThrow(() => validateConfig({ ...defaults, theme: 'dark' }))

  const plugin = require('../dist/plugin/index.cjs')
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-theme-'))
  try {
    writeFileSync(path.join(dir, 'kit.config.mjs'), "export default { theme: 'light' }\n")
    let onBuildStart
    let vitePlugins = []
    plugin({
      onBuildStart: (fn) => { onBuildStart = fn },
      modifyViteConfig: (fn) => {
        const viteConfig = { plugins: [] }
        fn({ viteConfig })
        vitePlugins = viteConfig.plugins
      },
    }, { root: dir })
    onBuildStart?.()
    const virtual = vitePlugins.find((item) => item.name === 'mptk-kit-config:virtual')
    assert.ok(virtual, '插件未挂虚拟模块钩子')
    const virtualId = virtual.resolveId('mp-taro-kit/config/generated', '/x/app.js')
    const runtimeCode = virtual.load(virtualId) ?? ''
    assert.match(runtimeCode, /"storage":/, '虚拟配置必须包含拆分后的 runtime.storage')
    assert.match(runtimeCode, /"theme":\s*"light"/, '虚拟配置必须携带构建期主题模式供 createKitApp 锁定')
    const emit = vitePlugins.find((item) => item.name === 'mptk-kit-config:emit')
    assert.ok(emit, '插件未挂产物注入钩子')
    const bundle = { 'app-origin.wxss': { type: 'asset', source: '.orig{}' } }
    emit.generateBundle.call({ emitFile() {} }, {}, bundle)
    const css = String(bundle['app-origin.wxss'].source)
    assert.match(css, /\.orig\{\}/, '原样式层保留')
    assert.match(css, /--mptk-fg/, '必须注入主题基础样式')
    assert.doesNotMatch(css, /#15181c|#e6e8eb/i, 'theme=light 不得把暗色值带进产物')
    // 注入晚于 Taro 的 pxtransform，长度必须在这里换成 rpx，否则 750 稿 px 会按物理像素渲染、整站放大一倍。
    assert.doesNotMatch(css, /\dpx\b/, '注入层不许残留 px，必须换 rpx')
    assert.match(css, /--mptk-font-sm:\s*28rpx/, '750 稿 28px 要输出 28rpx')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('宿主 request.headers 支持整表覆盖，不被默认空对象挡下', () => {
  const resolved = resolveConfig(authorTree, { runtime: { request: { headers: { 'x-app': 'demo' } } } })
  assert.deepEqual(resolved.runtime.request.headers, { 'x-app': 'demo' })
  assert.throws(
    () => resolveConfig(authorTree, { runtime: { request: { headers: { 'x-app': 1 } } } }),
    /runtime\.request\.headers\.x-app 必须是字符串/,
  )
})

test('覆盖文件不写 theme 时沿用库默认 theme，不被强制回 auto', () => {
  const customDefaults = { ...authorTree, theme: 'dark' }
  assert.equal(resolveConfig(customDefaults, {}).theme, 'dark')
  assert.equal(resolveConfig(customDefaults, { theme: 'light' }).theme, 'light')
})

test('--check 抓得住漂移：改值或缺声明都必须非 0 退出（门禁不是空转）', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-check-'))
  try {
    mkdirSync(path.join(dir, 'src/design'), { recursive: true })
    cpSync(path.join(root, 'kit.config.mjs'), path.join(dir, 'kit.config.mjs'))
    cpSync(path.join(root, 'src/design/_tokens.scss'), path.join(dir, 'src/design/_tokens.scss'))
    const run = (...args) => spawnSync(
      process.execPath,
      [path.join(root, 'scripts/gen-kit-config.mjs'), '--root', dir, ...args],
      { encoding: 'utf8' },
    )
    const written = run('--lib')
    assert.equal(written.status, 0, written.stderr)
    const clean = run('--lib', '--check')
    assert.equal(clean.status, 0, `干净产物不该报漂移：${clean.stderr}`)

    const tokensPath = path.join(dir, 'src/design/_tokens.scss')
    writeFileSync(tokensPath, readFileSync(tokensPath, 'utf8').replace(/--mptk-radius-md: [^;]+;/, '--mptk-radius-md: 99px;'))
    const drifted = run('--lib', '--check')
    assert.notEqual(drifted.status, 0, '改了产物值 --check 仍然通过，门禁是空转')
    assert.match(drifted.stderr, /不一致|漂移/)

    // 先复位：否则缺声明用例会被上一步的 99px 漂移带绿，归因不到缺声明本身。
    assert.equal(run('--lib').status, 0, '复位产物失败')
    writeFileSync(tokensPath, readFileSync(tokensPath, 'utf8').replace(/\n\s*--mptk-radius-sm: [^;]+;/, ''))
    const missing = run('--lib', '--check')
    assert.notEqual(missing.status, 0, '缺一条声明 --check 仍然通过')
    assert.match(missing.stderr, /不一致|漂移|缺 /, '失败原因必须指向产物与配置不一致，不能是上一步的残留漂移')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--host --check 走内存产物：src 不再参与，门禁靠独立期望与变异保持敏感', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-host-check-'))
  try {
    mkdirSync(path.join(dir, 'demo/src'), { recursive: true })
    cpSync(path.join(root, 'kit.config.mjs'), path.join(dir, 'kit.config.mjs'))
    cpSync(path.join(root, 'demo/kit.config.mjs'), path.join(dir, 'demo/kit.config.mjs'))
    const args = [
      path.join(root, 'scripts/gen-kit-config.mjs'),
      '--root', dir,
      '--defaults', path.join(root, 'kit.config.mjs'),
      '--config', path.join(dir, 'demo/kit.config.mjs'),
      '--out', 'demo/src',
      '--host',
    ]
    const run = (...extra) => spawnSync(process.execPath, [...args, ...extra], { encoding: 'utf8' })
    assert.equal(run().status, 0, '宿主产物生成失败')
    const clean = run('--check')
    assert.equal(clean.status, 0, `干净宿主产物不该报漂移：${clean.stderr || clean.stdout}`)
    assert.match(clean.stdout, /变异敏感 [1-9]/, '变异门禁必须真的敏感，不能空转')

    // 新模式 --check 校验内存产物：往 src 塞错值不该影响它（src 已不参与）。
    const scss = path.join(dir, 'demo/src/app-theme.scss')
    writeFileSync(scss, 'page { --mptk-c-spinner-rotate-dur: 1.2s; }')
    assert.equal(run('--check').status, 0, 'src 里的旧文件不该再被 host --check 读取')

    // 指纹随配置真源变化：改动 config 后 --print 的输入指纹必须不同（刷新职责由此承担）。
    const fpBefore = JSON.parse(run('--print').stdout).fingerprint
    const hostCfg = path.join(dir, 'demo/kit.config.mjs')
    const before = readFileSync(hostCfg, 'utf8')
    writeFileSync(hostCfg, before.replace(/\.9s/, '1.2s'))
    const fpAfter = JSON.parse(run('--print').stdout).fingerprint
    assert.notEqual(fpAfter, fpBefore, '配置改值后输入指纹未变，产物刷新门禁会失效')
    // 独立期望与内存产物同步从新 config 算出，仍应自洽通过。
    assert.equal(run('--check').status, 0, '内存产物与独立期望同源，配置改值不该误报漂移')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--demo-assets --check 拒绝配置页缺 value 的行，不让值校验空转', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-demo-row-'))
  try {
    mkdirSync(path.join(dir, 'demo/src'), { recursive: true })
    cpSync(path.join(root, 'kit.config.mjs'), path.join(dir, 'kit.config.mjs'))
    cpSync(path.join(root, 'demo/kit.config.mjs'), path.join(dir, 'demo/kit.config.mjs'))
    const args = [
      path.join(root, 'scripts/gen-kit-config.mjs'),
      '--root', dir,
      '--defaults', path.join(root, 'kit.config.mjs'),
      '--config', path.join(dir, 'demo/kit.config.mjs'),
      '--out', 'demo/src',
      '--demo-assets',
    ]
    const run = (...extra) => spawnSync(process.execPath, [...args, ...extra], { encoding: 'utf8' })
    assert.equal(run().status, 0, '演示资产生成失败')
    const rows = path.join(dir, 'demo/src/kit-config.generated.ts')
    const source = readFileSync(rows, 'utf8')
    writeFileSync(rows, source.replace(/"value":\s*"[^"]*",\s*/, ''))
    const bad = run('--check')
    assert.notEqual(bad.status, 0, '配置页缺 value 仍通过，逐行值校验会空转')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('仓库内裸 --host 默认读 demo/kit.config.mjs，不必显式传 --config', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-default-host-'))
  try {
    mkdirSync(path.join(dir, 'demo'), { recursive: true })
    cpSync(path.join(root, 'kit.config.mjs'), path.join(dir, 'kit.config.mjs'))
    cpSync(path.join(root, 'demo/kit.config.mjs'), path.join(dir, 'demo/kit.config.mjs'))
    const args = [path.join(root, 'scripts/gen-kit-config.mjs'), '--root', dir, '--host']
    const run = (...extra) => spawnSync(process.execPath, [...args, ...extra], { encoding: 'utf8' })
    assert.equal(run().status, 0, '仓库内裸 --host 生成失败')
    assert.equal(run('--check').status, 0, '仓库内裸 --host --check 不该因默认路径报假漂移')

    const scss = readFileSync(path.join(dir, 'demo/src/app-theme.scss'), 'utf8')
    assert.match(scss, /--mptk-c-spinner-rotate-dur:\s*\.9s/, '默认差异文件必须是 demo/kit.config.mjs')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('生效配置冻结：原地改 getKitConfig() 必须失败，不能绕过 setKitConfig 的合并语义', async () => {
  const { getKitConfig, setKitConfig, DEFAULT_KIT_CONFIG } = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  setKitConfig(DEFAULT_KIT_CONFIG)
  assert.equal(Object.isFrozen(getKitConfig()), true, '配置根对象没冻结')
  assert.equal(Object.isFrozen(getKitConfig().runtime.toast), true, '嵌套对象没冻结')
  assert.throws(
    () => { getKitConfig().runtime.toast.duration = 1 },
    TypeError,
    '原地改配置没有抛错，调用方可以绕过 setKitConfig',
  )
})

test('--host 与 --demo-assets 分入口生成：消费方没有演示资产时 --check 照样通过', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-split-assets-'))
  try {
    mkdirSync(path.join(dir, 'src'), { recursive: true })
    cpSync(path.join(root, 'kit.config.mjs'), path.join(dir, 'kit.config.mjs'))
    const args = [
      path.join(root, 'scripts/gen-kit-config.mjs'),
      '--root', dir,
      '--defaults', path.join(root, 'kit.config.mjs'),
      '--config', path.join(dir, 'kit.config.mjs'),
      '--out', 'src',
    ]
    const run = (...extra) => spawnSync(process.execPath, [...args, ...extra], { encoding: 'utf8' })
    const listed = () => readdirSync(path.join(dir, 'src')).sort()

    assert.equal(run('--host').status, 0, '宿主产物生成失败')
    assert.deepEqual(listed(), ['app-theme.scss', 'kit-config.runtime.generated.ts', 'theme.json'],
      '宿主默认产物不该含演示资产')
    const hostCheck = run('--host', '--check')
    assert.equal(hostCheck.status, 0, `消费方没有演示资产时 --check 不该报错：${hostCheck.stderr}`)

    assert.equal(run('--demo-assets').status, 0, '演示资产生成失败')
    assert.equal(run('--demo-assets', '--check').status, 0, '演示资产独立 --check 应该通过')
    assert.equal(listed().length, 5, '两个入口都跑过后应有 5 份产物')

    const conflict = run('--host', '--demo-assets')
    assert.notEqual(conflict.status, 0, '两个模式同时传必须失败，不能静默选一种')
    assert.match(conflict.stderr, /不能同时传/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
