#!/usr/bin/env node
// 统一配置生成器 CLI：编译链的第一步，消费方不需要手动执行。
//   --lib          库侧：默认表 → _tokens.scss / design/runtime 生成物
//   --host         宿主侧：默认表 ⊕ kit.config.mjs → app-theme.scss / theme.json / 运行时补丁
//   --demo-assets  演示站侧：配置页 / 色板页的展示表，接演示页的消费方才显式生成
//   --check        只比对不写盘；独立重算期望、结构化比对、输入指纹与变异测试一起守。
import { readFileSync, existsSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  generate, loadConfigFile, readTokensTemplate, renderKitFiles, resolveConfig,
  resolveAlias, renderHostThemeWxss, renderThemeJson,
  renderRuntimePatchGenerated, SENTINEL, isPlainObject,
} from './lib/kit-config.mjs'
import { toCanonicalIR } from './lib/kit-config-shape.mjs'
import { loadHostIcons, renderHostIconCss, renderHostIconRegistry } from './lib/icons-host.mjs'
import { pxToRpx } from './lib/css-units.mjs'

const cliPath = fileURLToPath(import.meta.url)
const cliDir = path.dirname(cliPath)
const argv = process.argv.slice(2)
const has = (flag) => argv.includes(flag)
const flagValue = (flag, fallback) => {
  const index = argv.indexOf(flag)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}

// 发布后的 CLI 位于 dist/config/，同目录带 defaults.mjs；仓库内的脚本没有这个文件。
// 两种位置的默认模式不同：发布包给消费方用，只应生成宿主产物；--lib 是库仓库内部能力。
const packaged = existsSync(path.join(cliDir, 'defaults.mjs'))
const requested = ['--lib', '--host', '--demo-assets'].filter(has)
if (requested.length > 1) {
  fail(`${requested.join(' 与 ')} 不能同时传：三种模式产物不同，静默选一种会让门禁失去意义`)
}
const mode = requested[0]?.slice(2) ?? (packaged ? 'host' : 'lib')
const hostLike = mode === 'host' || mode === 'demo-assets'
const check = has('--check')
if (packaged && mode === 'lib') {
  fail('--lib 只在 mp-taro-kit 仓库内可用（需要库源码模板）；消费方请用 --host / --demo-assets 生成产物')
}
// scripts/gen-kit-config.mjs 在仓库 scripts/ 下；发布后是 dist/config/cli.mjs。
// 两种位置都能定位自己的默认值表：仓库根 kit.config.mjs 或随包发布的 dist/config/defaults.mjs。
const repoRoot = path.resolve(cliDir, '..')
const root = flagValue('--root', hostLike ? process.cwd() : repoRoot)
const outDir = flagValue('--out', packaged ? 'src' : 'demo/src')
const defaultsPath = flagValue('--defaults',
  existsSync(path.join(cliDir, 'defaults.mjs'))
    ? path.join(cliDir, 'defaults.mjs')
    : path.join(root, 'kit.config.mjs'))
// 仓库内根 kit.config.mjs 是库默认表，演示站的差异在 demo/kit.config.mjs；
// 发布包里两者分处 dist 与消费者根目录，仍按消费者根 kit.config.mjs 取差异。
const hostConfigPath = flagValue('--config',
  !packaged && hostLike
    ? path.join(root, 'demo/kit.config.mjs')
    : path.join(root, 'kit.config.mjs'))
const corePath = path.join(cliDir, 'lib/kit-config.mjs')

function fail(message) {
  console.error(`[gen:config] ${message}`)
  process.exit(1)
}

/** 输入指纹：配置、生成器核心与 CLI 任一改动都应让 --check 报漂移，防止生成器退化后恒绿。 */
function inputsFingerprint() {
  const hash = createHash('sha256')
  const cssUnitsPath = path.join(cliDir, 'lib', 'css-units.mjs')
  const pluginPath = existsSync(path.join(cliDir, 'plugin', 'index.cjs'))
    ? path.join(cliDir, 'plugin', 'index.cjs')
    : path.join(cliDir, '..', 'plugin', 'index.cjs')
  const inputs = [
    ['defaults', defaultsPath],
    ['host', hostLike ? hostConfigPath : ''],
    ['core', corePath],
    ['shape', path.join(cliDir, 'lib/kit-config-shape.mjs')],
    ['derive', path.join(cliDir, 'lib/derive-color.mjs')],
    ['css-units', cssUnitsPath],
    ['plugin', pluginPath],
    ['cli', cliPath],
  ]
  for (const [label, file] of inputs) {
    if (!file) continue
    hash.update(`${label}:${existsSync(file) ? readFileSync(file) : '<absent>'}\n`)
  }
  return hash.digest('hex').slice(0, 12)
}

/** 指纹写进可注释的生成物头；JSON 不能带注释，改用结构化比对守住。 */
function stamp(files, fingerprint) {
  return Object.fromEntries(Object.entries(files).map(([name, text]) => [
    name,
    name.endsWith('.json')
      ? text
      : `// @mptk-inputs:${fingerprint}\n${text.replace(/^\/\/ @mptk-inputs:[0-9a-f]+\r?\n/m, '')}`,
  ]))
}

/** 宿主三件套 + 自定义图标库的内存形态：插件 --print 与 --check 共用同一渲染入口，避免两份逻辑漂移。 */
async function hostAssets(config, canonicalOverrides, defaults) {
  const runtimeTs = renderRuntimePatchGenerated(config)
  const packs = config.icons?.packs ?? []
  let loaded = []
  if (packs.length > 0) {
    const registryPath = packaged
      ? path.resolve(cliDir, '..', 'icon', 'registry-all.js')
      : path.resolve(cliDir, '..', 'dist', 'icon', 'registry-all.js')
    const { iconPacks } = await import(pathToFileURL(registryPath).href)
    loaded = await loadHostIcons(packs, {
      root,
      builtinIds: new Set(Object.keys(iconPacks)),
    })
  }
  return {
    theme: config.theme,
    themeCss: renderHostThemeWxss(config, canonicalOverrides, resolveConfig(defaults)),
    themeJson: renderThemeJson(config),
    runtimeTs,
    // 虚拟模块 id 无 .ts 后缀，Rollup 不做 TS 转译；as const 只服务 tsc（静态契约已由 d.ts 承担），
    // 运行时代码里剥掉它，避免 Rollup parse 报 Unexpected token。
    runtimeJs: runtimeTs.replace(/ as const\s*$/m, ''),
    hostIcons: {
      js: renderHostIconRegistry(loaded),
      css: renderHostIconCss(loaded),
      files: loaded.map((pack) => pack.file).filter(Boolean),
    },
  }
}

/** watch 期会反复触发：内容不变就不落盘，避免 mtime 抖动引发无意义的重编译循环。 */
function writeAll(files) {
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative)
    if (existsSync(target) && readFileSync(target, 'utf8') === content) continue
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
}

/** 不调 renderTokensScss：直接从落盘文件按哨兵抽声明，与配置独立算出的期望比对。 */
function declarationsOf(text, name) {
  const [start, end] = SENTINEL[name]
  const begin = text.indexOf(start)
  const finish = text.indexOf(end)
  if (begin < 0 || finish < 0 || finish < begin) return null
  const body = text.slice(begin + start.length, finish)
  return Object.fromEntries(
    [...body.matchAll(/^\s*([\w-]+):\s*([^;]+);/gm)].map((hit) => [hit[1], hit[2].trim()]),
  )
}

/** 独立扫描组件样式，找出下沉到组件根选择器的私有 token（不复用生成器输出）。 */
const PRIVATE_COMPONENT_DIRS = new Set([
  'badge', 'card', 'cell', 'content-popup', 'divider', 'image-popup', 'loading',
  'nav-bar', 'overlay', 'popup', 'segmented', 'switch', 'tag', 'toast',
])
const privateComponentKeys = (rootDir) => {
  const uses = new Map()
  const src = path.join(rootDir, 'src')
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.scss')) {
        const component = path.relative(src, full).split(path.sep)[0]
        for (const match of readFileSync(full, 'utf8').matchAll(/var\((--mptk-[a-z0-9-]+)/g)) {
          if (!uses.has(match[1])) uses.set(match[1], new Set())
          uses.get(match[1]).add(component)
        }
      }
    }
  }
  walk(src)
  return new Set([...uses].filter(([, dirs]) => dirs.size === 1 && PRIVATE_COMPONENT_DIRS.has([...dirs][0])).map(([key]) => key))
}

function expectedTokenDeclarations(config, rootDir) {
  const privateKeys = privateComponentKeys(rootDir)
  const expand = (group, modeName, skip = () => false) => Object.fromEntries(
    Object.entries(group)
      .filter(([key]) => !skip(key))
      .map(([key, raw]) => [key, String(resolveAlias(raw, config, modeName))]),
  )
  return {
    boxSizing: { 'box-sizing': String(config.boxSizing.value) },
    base: {
      ...expand(config.base, 'light'),
      // 仅单个组件使用的私有 token 已下沉到组件自身根选择器，不进全局 page。
      ...expand(config.component, 'light', (key) => privateKeys.has(key)),
      // 关键帧停靠点是选择器语法（百分比），只出 Sass 变量，不进 CSS 自定义属性。
      ...expand(config.structure, 'light', (key) => key.startsWith('--mptk-s-kf-')),
    },
    page: expand(config.page, 'light'),
    surface: expand(config.surface, 'light'),
    light: expand(config.light, 'light'),
    dark: expand(config.dark, 'dark'),
  }
}

function expectedThemeJson(config) {
  const pick = (modeName) => Object.fromEntries(
    Object.entries(config.window[modeName]).map(([key, raw]) => [key, resolveAlias(raw, config, modeName)]),
  )
  return { light: pick('light'), dark: pick('dark') }
}

function hostRowKeys(config) {
  const keys = []
  for (const group of ['base', 'light', 'dark', 'component', 'structure']) {
    for (const key of Object.keys(config[group])) keys.push(key)
  }
  for (const group of ['page', 'surface']) {
    for (const key of Object.keys(config[group])) keys.push(`${group}.${key}`)
  }
  // runtime 逐叶展开，与配置页一致；空对象同样占一个键（如默认 headers: {}）。
  const walkRuntime = (node, trail, seen = new Set()) => {
    if (trail.length > 6) throw new Error(`runtime 配置层级超过 6 层，疑似结构写错：runtime.${trail.join('.')}`)
    if (seen.has(node)) throw new Error(`runtime 配置存在循环引用：runtime.${trail.join('.') || '(根)'}`)
    const branch = new Set(seen).add(node)
    const entries = Object.entries(node)
    if (entries.length === 0 && trail.length > 0) {
      keys.push(`runtime.${trail.join('.')}`)
      return
    }
    for (const [key, value] of entries) {
      const path = [...trail, key]
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) walkRuntime(value, path, branch)
      else keys.push(`runtime.${path.join('.')}`)
    }
  }
  walkRuntime(config.runtime, [])
  for (const modeName of ['light', 'dark']) {
    for (const key of Object.keys(config.window[modeName])) keys.push(`platform.weapp.window.${modeName}.${key}`)
  }
  return keys.sort()
}

/** 独立重算色板生成物应有的类名：light 组每个颜色 token 一条，不调生成器的渲染函数。 */
function expectedSwatchNames(config) {
  return Object.keys(config.light)
    .filter((key) => key.startsWith('--mptk-'))
    .map((key) => key.replace(/^--mptk-/, ''))
    .sort()
}

/** 独立重算页面展示清单：色相 / 档位 / 灰阶只认配置里实际存在的键。 */
function expectedSwatchGroups(config) {
  const hues = Object.keys(config.primitives.light)
    .filter((name) => /^[a-z]+$/.test(name) && name !== 'white' && `--mptk-${name}` in config.light)
  const tiers = ['', '-hover', '-active', '-soft']
    .filter((suffix) => hues.length > 0 && hues.every((hue) => `--mptk-${hue}${suffix}` in config.light))
  const grays = Object.keys(config.light)
    .map((key) => /^--mptk-gray-(\d+)$/.exec(key))
    .filter((hit) => hit !== null)
    .map((hit) => Number(hit[1]))
    .sort((a, b) => a - b)
  return { hues, tiers, grays }
}

/** 演示资产独立校验：只核对配置页展示表与色板类名表，不读宿主运行产物。 */
/**
 * 独立重算宿主主题覆盖层：在门禁侧按 resolved IR 自己走一遍「与默认表比最终生效值」的规则，
 * 不复用渲染阶段的 hostThemeDeclarations，避免 helper 的漏写 / 写错两边一起恒绿。
 */
function expectedHostThemeDeclarations(config, defaultConfig, overrides = {}) {
  const custom = { light: [], dark: [] }
  const page = []
  const pageDark = []
  const seen = new Set()
  const pushCustom = (key, value, modeName) => {
    if (!key.startsWith('--mptk-') || key.startsWith('--mptk-s-kf-')) return
    const id = `${modeName}:${key}`
    if (seen.has(id)) return
    seen.add(id)
    custom[modeName].push(`${key}: ${value};`)
  }
  const isChanged = (group, key, raw, modeName) => {
    if (key in (overrides[group] ?? {})) return true
    const baseline = defaultConfig?.[group]?.[key]
    if (baseline === undefined) return true
    return String(resolveAlias(baseline, defaultConfig, modeName)) !== String(resolveAlias(raw, config, modeName))
  }
  for (const group of ['base', 'component', 'structure', 'light', 'dark']) {
    const modeName = group === 'dark' ? 'dark' : 'light'
    for (const [key, raw] of Object.entries(config[group] ?? {})) {
      if (key.startsWith('--mptk-s-kf-')) continue
      if (isChanged(group, key, raw, modeName)) pushCustom(key, resolveAlias(raw, config, modeName), modeName)
    }
  }
  const pushPage = (key, raw, lightChanged, darkChanged) => {
    const lightValue = resolveAlias(raw, config, 'light')
    const darkValue = resolveAlias(raw, config, 'dark')
    if (lightChanged) page.push(`${key}: ${lightValue};`)
    if (darkChanged && darkValue !== lightValue) pageDark.push(`${key}: ${darkValue};`)
  }
  for (const [key, raw] of Object.entries(config.page ?? {})) {
    const lightChanged = isChanged('page', key, raw, 'light')
    const darkChanged = isChanged('page', key, raw, 'dark')
    if (lightChanged || darkChanged) pushPage(key, raw, lightChanged, darkChanged)
  }
  for (const [key, raw] of Object.entries(config.surface ?? {})) {
    const lightChanged = isChanged('surface', key, raw, 'light')
    const darkChanged = isChanged('surface', key, raw, 'dark')
    if (!lightChanged && !darkChanged) continue
    const lightValue = resolveAlias(raw, config, 'light')
    const darkValue = resolveAlias(raw, config, 'dark')
    const target = key === 'background-color' ? '--mptk-surface-base' : key
    if (target.startsWith('--')) {
      if (lightChanged) pushCustom(target, lightValue, 'light')
      if (darkChanged) pushCustom(target, darkValue, 'dark')
    } else {
      pushPage(target, raw, lightChanged, darkChanged)
    }
  }
  return { light: custom.light, dark: custom.dark, page, pageDark }
}

function verifyDemoAssets(config, prefix, rootDir) {
  const generated = readFileSync(path.join(rootDir, `${prefix}/kit-config.generated.ts`), 'utf8')
  const listed = [...generated.matchAll(/"key":\s*"([^"]+)"/g)].map((hit) => hit[1]).sort()
  assert.deepEqual(listed, hostRowKeys(config), '配置页生成表的可配项集合不全')
  const jsonField = (block, name) => {
    const hit = new RegExp(`"${name}":\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(block)
    return hit === null ? undefined : JSON.parse(hit[1])
  }
  // 只比键集合时，渲染退化成「全写默认值」仍会通过；逐行核对 value。
  const expectedRowValue = (key, group) => {
    if (key.startsWith('runtime.')) {
      let node = config.runtime
      for (const part of key.split('.').slice(1)) node = isPlainObject(node) ? node[part] : undefined
      if (node === undefined) return undefined
      return isPlainObject(node) ? '{}' : String(node)
    }
    if (key.startsWith('platform.weapp.window.')) {
      const [, , , modeName, ...rest] = key.split('.')
      return String(resolveAlias(config.window[modeName][rest.join('.')], config, modeName))
    }
    if (group === 'page' || group === 'surface') {
      const ownKey = key.slice(group.length + 1)
      if (!(ownKey in config[group])) return undefined
      const raw = config[group][ownKey]
      const light = String(resolveAlias(raw, config, 'light'))
      const dark = String(resolveAlias(raw, config, 'dark'))
      return light === dark ? light : `明 ${light} / 暗 ${dark}`
    }
    if (!(group in config) || !(key in config[group])) return undefined
    return String(resolveAlias(config[group][key], config, group === 'dark' ? 'dark' : 'light'))
  }
  const rowsBody = /KIT_CONFIG_ROWS[^=]*=\s*\[([\s\S]*?)\]\s*\n\nexport const KIT_CONFIG_BY_KEY/.exec(generated)?.[1]
  assert.ok(rowsBody, '配置页生成表缺 KIT_CONFIG_ROWS 本体')
  const rows = rowsBody.split('\n    {\n').slice(1)
  assert.equal(rows.length, hostRowKeys(config).length, '配置页行块数与配置可配项数不一致，逐行值校验会空转')
  for (const block of rows) {
    const key = jsonField(block, 'key')
    const group = jsonField(block, 'group')
    const value = jsonField(block, 'value')
    assert.ok(
      key !== undefined && group !== undefined && value !== undefined,
      `配置页有一行缺 key / group / value，集合通过但值校验会空转：${block.slice(0, 120)}`,
    )
    assert.equal(value, expectedRowValue(key, group), `配置页 ${key}（${group}）的值与配置不一致`)
  }

  const swatchScss = readFileSync(path.join(rootDir, `${prefix}/kit-swatches.generated.scss`), 'utf8')
  const wantNames = expectedSwatchNames(config)
  const listedNames = [...swatchScss.matchAll(/\.demo-swatch--([A-Za-z0-9_-]+)\s*\{/g)]
    .map((hit) => hit[1]).sort()
  assert.deepEqual(listedNames, wantNames, '色板生成物的类名集合与配置颜色键不一致')
  assert.match(swatchScss, /@mixin demo-swatches\s*\{/, '色板生成物必须以 mixin 提供，供宿主在原位置 include')
  for (const name of wantNames) {
    assert.ok(
      swatchScss.includes(`background-color: var(--mptk-${name});`),
      `色板生成物 ${name} 没有读对应 token`,
    )
  }
  const groups = expectedSwatchGroups(config)
  assert.ok(groups.hues.length > 0 && groups.tiers.length > 0 && groups.grays.length > 0,
    '配置缺少完整的色相 / 档位 / 灰阶，无法核对生成表')
  const hueConst = /export const KIT_SWATCH_HUES[^=]*=\s*\[([\s\S]*?)\]/.exec(generated)?.[1] ?? ''
  assert.deepEqual([...hueConst.matchAll(/"([^"]+)"/g)].map((hit) => hit[1]), groups.hues,
    '生成表色相清单与配置不一致')
  const grayConst = /export const KIT_SWATCH_GRAYS[^=]*=\s*\[([\s\S]*?)\]/.exec(generated)?.[1] ?? ''
  assert.deepEqual([...grayConst.matchAll(/\d+/g)].map((hit) => Number(hit[0])), groups.grays,
    '生成表灰阶清单与配置不一致')
  const tiersConst = /export const KIT_SWATCH_TIERS[^=]*=\s*\[([\s\S]*?)\]\s*\n/.exec(generated)?.[1] ?? ''
  const actualTiers = [...tiersConst.matchAll(/"suffix":\s*("(?:[^"\\]|\\.)*")/g)]
    .map((hit) => JSON.parse(hit[1]))
  assert.deepEqual(actualTiers, groups.tiers, '生成表档位清单与配置不一致')
}

/**
 * 从运行时补丁里截出 `HOST_KIT_CONFIG` 对象字面量并按 JSON 解析。
 * 必须自己扫字符串与括号，不能对整段做正则替换：非法字符如字符串值里的 `,}` / `as const`
 * 会被正则误伤，导致独立校验假失败。
 */
function parseRuntimePatchLiteral(source) {
  const marker = /export const HOST_KIT_CONFIG\s*=\s*/.exec(source)
  assert.ok(marker, '运行时补丁缺 HOST_KIT_CONFIG 导出口')
  const start = marker.index + marker[0].length
  assert.equal(source[start], '{', 'HOST_KIT_CONFIG 必须是对象字面量')
  let depth = 0
  let inString = false
  let escaped = false
  let end = -1
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        end = i + 1
        break
      }
    }
  }
  assert.ok(end > start, 'HOST_KIT_CONFIG 对象字面量未闭合')
  assert.match(source.slice(end), /^\s*as const\b/, 'HOST_KIT_CONFIG 后必须跟 as const')
  const body = source.slice(start, end)
  let json = ''
  inString = false
  escaped = false
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (inString) {
      json += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      json += ch
      continue
    }
    if (ch === ',') {
      let j = i + 1
      while (j < body.length && /\s/.test(body[j])) j += 1
      if (body[j] === '}' || body[j] === ']') continue
    }
    json += ch
  }
  return JSON.parse(json)
}

/** --check 的结构化比对：与生成器输出路径完全分离，避免「重跑一次再自比」的恒绿。 */
function verifyIndependently(config, rootDir, canonicalOverrides = {}, defaultConfig = config, assets = null) {
  if (mode === 'lib') {
    const actual = readFileSync(path.join(rootDir, 'src/design/_tokens.scss'), 'utf8')
    const expected = expectedTokenDeclarations(config, rootDir)
    for (const [name, want] of Object.entries(expected)) {
      const got = declarationsOf(actual, name)
      assert.ok(got, `_tokens.scss 缺 ${name} 哨兵或声明体为空`)
      assert.deepEqual(got, want, `_tokens.scss 的 ${name} 声明与配置独立期望不一致`)
    }
    assert.ok(
      actual.includes(`${config.boxSizing.nodes.join(', ')} {\n    box-sizing: ${config.boxSizing.value};`),
      '_tokens.scss 的全局盒模型节点清单与配置不一致',
    )
    const design = readFileSync(path.join(rootDir, 'src/design/kit-config.generated.ts'), 'utf8')
    assert.match(design, new RegExp(`CONTROL_SIZE_DEFAULT[^=]*=\\s*${JSON.stringify(config.runtime.controlSizeDefault)}`))
    const runtime = readFileSync(path.join(rootDir, 'src/config/kit-config.generated.ts'), 'utf8')
    assert.match(runtime, /export interface KitConfigDefaults/, 'runtime 生成物必须是显式接口，不能退化成 typeof 常量')
    assert.match(runtime, new RegExp(`"timeout":\\s*${config.runtime.request.timeout}`))
    const keyframes = readFileSync(path.join(rootDir, 'src/design/_keyframes.scss'), 'utf8')
    for (const [key, raw] of Object.entries(config.structure)) {
      if (!key.startsWith('--mptk-s-kf-')) continue
      const name = key.replace('--mptk-s-', '')
      assert.ok(
        keyframes.includes(`$mptk-${name}: ${resolveAlias(raw, config, 'light')};`),
        `关键帧 Sass 变量 $mptk-${name} 与配置不一致`,
      )
    }
    return
  }
  const prefix = outDir.replace(/^\/+|\/+$/g, '')
  if (mode === 'demo-assets') {
    verifyDemoAssets(config, prefix, rootDir)
    return
  }
  const live = assets || {
    themeJson: readFileSync(path.join(rootDir, `${prefix}/theme.json`), 'utf8'),
    runtimeTs: readFileSync(path.join(rootDir, `${prefix}/kit-config.runtime.generated.ts`), 'utf8'),
    themeCss: readFileSync(path.join(rootDir, `${prefix}/app-theme.scss`), 'utf8'),
  }
  const theme = JSON.parse(live.themeJson)
  assert.deepEqual(theme, expectedThemeJson(config), 'theme.json 与配置独立期望不一致')
  const runtimePatch = live.runtimeTs
  const actualRuntime = parseRuntimePatchLiteral(runtimePatch)
  assert.deepEqual(
    actualRuntime,
    { theme: config.theme, runtime: config.runtime, window: expectedThemeJson(config) },
    '运行时补丁的 theme / runtime / window 与配置独立期望不一致',
  )
  const overrideScss = live.themeCss
  assert.match(overrideScss, /^page\s*\{/m)
  assert.match(overrideScss, /^\.mptk-dark\s*\{/m)
  assert.match(overrideScss, /^\.mptk-light\s*\{/m)
  assert.doesNotMatch(overrideScss, /background-color/, '宿主覆盖层不得给 page 写死底色')
  // 覆盖层按「最终生效值 diff」核对：primitives 改动会带动整套 light / dark 派生，
  // 只扫差异文件的键会漏掉假配置；关键帧 internals 没有 var() 消费者，禁止写出。
  const expectedTheme = expectedHostThemeDeclarations(config, defaultConfig, canonicalOverrides)
  // 注入形态按 rpx 落盘（晚于 pxtransform），期望行同样先换 rpx 再比对，避免假漂移。
  const expectLine = (line) => pxToRpx(line)
  assert.doesNotMatch(overrideScss, /--mptk-s-kf-/, '关键帧百分比只出 Sass 变量，不写进 app-theme')
  const actualDeclarations = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const hit = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(overrideScss)
    return hit === null
      ? []
      : hit[1].split('\n').map((line) => line.trim()).filter((line) => line !== '')
  }
  const sortLines = (lines) => [...lines].sort()
  assert.deepEqual(
    sortLines(actualDeclarations('page')),
    sortLines([...expectedTheme.page, ...expectedTheme.light].map(expectLine)),
    'app-theme page 块的生效覆盖与配置不一致（缺失或多出声明）',
  )
  assert.deepEqual(
    sortLines(actualDeclarations('.mptk-dark')),
    sortLines([...expectedTheme.dark, ...expectedTheme.pageDark].map(expectLine)),
    'app-theme 暗色块与配置不一致（缺失或多出声明）',
  )
  const expectedLightLocal = expectedTheme.pageDark.length > 0 || expectedTheme.dark.length > 0
    ? [...expectedTheme.page, ...expectedTheme.light]
    : []
  assert.deepEqual(
    sortLines(actualDeclarations('.mptk-light')),
    sortLines(expectedLightLocal.map(expectLine)),
    'app-theme 局部明档回切与配置不一致（缺失或多出声明）',
  )
}

/** 变异测试：改一个键，产物里必须且只能 diff 那一个键。 */
function verifyMutation(defaults, files, overrides) {
  // 变异作用在已归一化 / 深合并 / 派生 / 校验过的 IR 上，再交给渲染阶段：
  // 对照组必须带同一份宿主差异，否则宿主自己的值也会被算成「变异生效」。
  const resolved = resolveConfig(defaults, overrides)
  const canonicalOverrides = toCanonicalIR(overrides)
  const differentColor = (current) => (current === '#123456' ? '#654321' : '#123456')
  const windowBg = resolveAlias(resolved.window?.light?.bgColor, resolved, 'light')
  const mutated = mode === 'lib'
    ? {
      ...resolved,
      base: {
        ...resolved.base,
        '--mptk-radius-md': resolved.base?.['--mptk-radius-md'] === '13px' ? '14px' : '13px',
      },
    }
    : {
      ...resolved,
      window: { ...resolved.window, light: { ...resolved.window.light, bgColor: differentColor(windowBg) } },
    }
  const renderOptions = {
    mode,
    outDir,
    defaultConfig: resolveConfig(defaults),
    tokensTemplate: mode === 'lib' ? readTokensTemplate(root) : '',
    srcRoot: mode === 'lib' ? path.join(root, 'src') : null,
  }
  // 对照组必须带同一份宿主差异，否则宿主自己的值也会被算成「变异生效」，门禁会假阳性。
  const control = renderKitFiles(resolved, canonicalOverrides, renderOptions)
  assert.deepEqual(control.files, files, '变异对照组与真实产物不一致，变异检测失去基线')
  const variant = renderKitFiles(mutated, canonicalOverrides, renderOptions)
  if (mode === 'lib') {
    const before = declarationsOf(files['src/design/_tokens.scss'], 'base')
    const after = declarationsOf(variant.files['src/design/_tokens.scss'], 'base')
    const diff = Object.keys(before).filter((key) => before[key] !== after[key])
    assert.deepEqual(diff, ['--mptk-radius-md'], '改一个配置键却 diff 了别的声明')
    assert.equal(after['--mptk-radius-md'], mutated.base['--mptk-radius-md'])
  } else if (mode === 'host') {
    const prefix = outDir.replace(/^\/+|\/+$/g, '')
    const name = `${prefix}/theme.json`
    assert.deepEqual(JSON.parse(variant.files[name]), expectedThemeJson(mutated))
    assert.notDeepEqual(variant.files[name], files[name], '改了窗口底色，theme.json 却没变')
    const patchName = `${prefix}/kit-config.runtime.generated.ts`
    assert.notDeepEqual(variant.files[patchName], files[patchName], '改了窗口底色，运行时补丁却没变')
    const themeName = `${prefix}/app-theme.scss`
    const themeKey = Object.keys(resolved.light).find((key) => key.startsWith('--mptk-'))
    assert.ok(themeKey, '宿主配置缺少可变异主题 token')
    const themeMutated = {
      ...resolved,
      light: { ...resolved.light, [themeKey]: differentColor(resolved.light[themeKey]) },
    }
    const themeVariant = renderKitFiles(themeMutated, canonicalOverrides, renderOptions)
    assert.notDeepEqual(themeVariant.files[themeName], files[themeName], '改了主题 token，app-theme.scss 却没变')
  } else {
    const prefix = outDir.replace(/^\/+|\/+$/g, '')
    const generatedName = `${prefix}/kit-config.generated.ts`
    assert.notDeepEqual(variant.files[generatedName], files[generatedName], '改了窗口底色，演示配置表却没变')
    const swatchName = `${prefix}/kit-swatches.generated.scss`
    assert.equal(variant.files[swatchName], files[swatchName], '窗口底色不该改动色板类名表')
  }
  return Object.entries(files).filter(([name, content]) => variant.files[name] !== content).length
}

async function main() {
  if (!existsSync(defaultsPath)) {
    fail(`找不到库默认表 ${defaultsPath}；请确认 mp-taro-kit 已构建（dist/config/defaults.mjs）`)
  }
  const defaults = await loadConfigFile(defaultsPath)
  // 库模式绝不读宿主配置：否则宿主值会经 _tokens.scss 编进 dist，污染所有项目。
  const overrides = hostLike && existsSync(hostConfigPath)
    ? await loadConfigFile(hostConfigPath)
    : {}
  const fingerprint = inputsFingerprint()
  const canonicalOverrides = hostLike && Object.keys(overrides).length > 0 ? toCanonicalIR(overrides) : {}
  const { files, config } = generate(defaults, overrides, {
    mode,
    outDir,
    tokensTemplate: mode === 'lib' ? readTokensTemplate(root) : '',
    srcRoot: mode === 'lib' ? path.join(root, 'src') : null,
  })
  const expected = stamp(files, fingerprint)

  // --print：把宿主三件套以内存 JSON 输出到 stdout，供 Taro 插件同步取用，不写盘。
  // 仅 host 模式有意义；插件是 CJS，无法同步 require ESM 生成器，spawnSync 取 stdout 是原生同步路径。
  if (has('--print')) {
    if (mode !== 'host') fail('--print 仅支持 --host 模式')
    process.stdout.write(JSON.stringify({
      fingerprint,
      ...await hostAssets(config, canonicalOverrides, defaults),
    }))
    return
  }

  if (check) {
    if (mode !== 'host') {
      const drift = []
      for (const [relative, want] of Object.entries(expected)) {
        const target = path.join(root, relative)
        if (!existsSync(target)) {
          drift.push(`${relative} 不存在`)
          continue
        }
        const actual = readFileSync(target, 'utf8')
        if (actual !== want) {
          const ek = createHash('sha256').update(want).digest('hex').slice(0, 8)
          const ak = createHash('sha256').update(actual).digest('hex').slice(0, 8)
          drift.push(`${relative} 与配置不一致（期望 ${ek} / 实际 ${ak}）`)
        }
      }
      if (drift.length > 0) {
        fail(`生成物漂移：\n  - ${drift.join('\n  - ')}\n  修复：重新运行对应模式的生成命令（--lib / --demo-assets），或重新构建`)
      }
    }
    // host 模式产品不落 src，漂移检测由独立重算 + 变异承担；产物刷新由 dist/.source-manifest.json
    // 的源码/产物双指纹门禁守护（scripts/lib/dist-freshness.mjs），这里不再逐文件读盘。
    try {
      const live = mode === 'host' ? await hostAssets(config, canonicalOverrides, defaults) : null
      verifyIndependently(config, root, canonicalOverrides, resolveConfig(defaults), live)
      const changed = verifyMutation(defaults, files, overrides)
      console.log(
        `[gen:config] --check 通过（${mode}，${Object.keys(files).length} 个生成物，` +
        `输入指纹 ${fingerprint}，变异敏感 ${changed} 个）`,
      )
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error))
    }
    return
  }

  writeAll(expected)
  const keys = Object.keys(defaults).filter((key) => key !== 'schemaVersion')
  console.log(
    `[gen:config] ${mode} 模式，已生成 ${Object.keys(files).length} 个产物：` +
    `${Object.keys(files).join(' / ')}；默认表 ${keys.length} 组，差异 ${Object.keys(overrides).length} 组，输入指纹 ${fingerprint}`,
  )
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)))
