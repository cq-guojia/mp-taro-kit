// 统一配置链回归：从配置真源走到最终生效行为，断言全部取自配置，不写死默认值。
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  generate, mergeConfig, validateConfig, resolveAlias, readTokensTemplate, renderRuntimePatchGenerated,
} from '../scripts/lib/kit-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const read = (relative) => readFileSync(path.join(root, relative), 'utf8')
const exists = (relative) => existsSync(path.join(root, relative))
const stripStamp = (text) => text.replace(/^\/\/ @mptk-inputs:[0-9a-f]+\r?\n/m, '')

const defaults = (await import(pathToFileURL(path.join(root, 'kit.config.mjs')).href)).default
const overrides = (await import(pathToFileURL(path.join(root, 'demo/kit.config.mjs')).href)).default
const pkg = JSON.parse(read('package.json'))

const GROUPS = ['primitives', 'base', 'surface', 'light', 'dark', 'component', 'structure', 'runtime', 'window']

test('配置真源全量可配：九组齐备、明暗同名同数、键数有锚点', () => {
  assert.doesNotThrow(() => validateConfig(defaults))
  for (const group of GROUPS) assert.equal(typeof defaults[group], 'object', `缺分组 ${group}`)
  assert.equal(defaults.schemaVersion, 2)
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
  const { files, config } = generate(defaults, {}, {
    mode: 'lib', tokensTemplate: readTokensTemplate(root),
  })
  for (const [relative, content] of Object.entries(files)) {
    assert.ok(exists(relative), `缺生成物 ${relative}`)
    assert.equal(stripStamp(read(relative)), content, `${relative} 与配置不一致`)
  }
  assert.equal(config.component['--mptk-c-spinner-rotate-dur'], defaults.component['--mptk-c-spinner-rotate-dur'])
  assert.notEqual(config.component['--mptk-c-spinner-rotate-dur'], overrides.component['--mptk-c-spinner-rotate-dur'])
})

test('宿主模式产物与落盘一致：差异真的进覆盖层与配置表', () => {
  const { files, config } = generate(defaults, overrides, { mode: 'host', outDir: 'demo/src' })
  for (const [relative, content] of Object.entries(files)) {
    assert.ok(exists(relative), `缺生成物 ${relative}`)
    assert.equal(stripStamp(read(relative)), content, `${relative} 与配置不一致`)
  }
  const changed = Object.entries(overrides.component)[0]
  const applied = overrides.component[changed[0]]
  assert.ok(files['demo/src/app-theme.scss'].includes(`${changed[0]}: ${applied};`), '差异没进宿主覆盖层')
  assert.ok(files['demo/src/kit-config.generated.ts'].includes(`"value": "${applied}"`), '差异没进配置页数据')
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
  // 演示站必须在组件读配置前注入，否则按钮对比度仍按库默认页面底算。
  assert.match(read('demo/src/app.tsx'), /setKitConfig\(HOST_KIT_CONFIG\)/, '宿主入口没接运行时补丁')
})

test('变异：改一个键只 diff 目标声明，生成器不能退化成恒等函数', () => {
  const target = '--mptk-radius-md'
  const variant = generate(mergeConfig(defaults, { base: { [target]: '13px' } }), {}, {
    mode: 'lib', tokensTemplate: readTokensTemplate(root),
  })
  const baseline = generate(defaults, {}, { mode: 'lib', tokensTemplate: readTokensTemplate(root) })
  const declarations = (text) => Object.fromEntries(
    [...text.matchAll(/^\s*([\w-]+):\s*([^;]+);/gm)].map((hit) => [hit[1], hit[2].trim()]),
  )
  const before = declarations(baseline.files['src/design/_tokens.scss'])
  const after = declarations(variant.files['src/design/_tokens.scss'])
  const diff = Object.keys(before).filter((key) => before[key] !== after[key])
  assert.deepEqual(diff, [target])
  assert.equal(after[target], '13px')
})

test('发布链：CLI / 纯函数 / 默认表与源码逐字一致，两个出口都能加载', () => {
  for (const [source, published] of [
    ['scripts/gen-kit-config.mjs', 'dist/config/cli.mjs'],
    ['scripts/lib/kit-config.mjs', 'dist/config/lib/kit-config.mjs'],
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
  assert.equal(typeof require(path.join(root, 'dist/runtime/kit-config.cjs')).setKitConfig, 'function')
})

test('运行时契约：默认表、core 默认值与命令式 API 都读同一份配置', async () => {
  const config = await import(pathToFileURL(path.join(root, 'dist/runtime/kit-config.js')).href)
  assert.equal(config.getKitConfig().runtime.core.timeout, defaults.runtime.core.timeout)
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
  const { getKitConfig, setKitConfig } = await import(pathToFileURL(path.join(root, 'dist/runtime/kit-config.js')).href)
  setKitConfig(hostConfig)
  assert.equal(getKitConfig().runtime.http.loading, true, '把补丁原样注入后，请求层读到同一值')
})
