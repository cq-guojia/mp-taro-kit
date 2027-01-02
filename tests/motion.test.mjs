/**
 * Skyline Worklet 手势与滚动联动底座回归：
 * 清单契约、插件零负担通道、base.wxml 模板落地、按需 emit、双端数学对称、WebView 降级，
 * 以及复审返修点：observers camelCase、Worklet 预绑定 / SharedValue、取消态语义、touches、Slot、回顶分 tick、细粒度对称上报。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Script } from 'node:vm'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const nativeRoot = join(root, 'scripts/plugin/native')
const manifest = require(join(nativeRoot, 'manifest.cjs'))
const core = require(join(nativeRoot, 'shared/motion-core.js'))
const plugin = require(join(root, 'scripts/plugin/index.cjs'))
const motion = await import(pathToFileURL(join(root, 'dist/utils/motion.js')).href)
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const read = (relative) => readFileSync(join(root, relative), 'utf8')
const nativeRead = (relative) => readFileSync(join(nativeRoot, relative), 'utf8')

function makeWx() {
  const ticks = []
  return {
    worklet: {
      shared: (value) => ({ value }),
      runOnJS: (callback) => (...args) => callback(...args),
      timing: (value) => value,
      Easing: {},
    },
    getSkylineInfoSync: () => ({ isSupported: true }),
    nextTick: (fn) => { ticks.push(fn) },
    __ticks: ticks,
  }
}

function withWorklet(fn, renderer = 'skyline') {
  const previous = globalThis.wx
  globalThis.wx = makeWx()
  globalThis.__mptkRenderer = renderer
  try {
    return fn(globalThis.wx)
  } finally {
    globalThis.wx = previous
    globalThis.__mptkRenderer = undefined
  }
}

function loadDefinition(name) {
  const file = join(nativeRoot, 'components', name, 'index.js')
  delete require.cache[require.resolve(file)]
  let definition
  const previousComponent = globalThis.Component
  globalThis.Component = (def) => { definition = def }
  try {
    require(file)
  } finally {
    globalThis.Component = previousComponent
  }
  return definition
}

function loadNative(name, worklet = false) {
  const events = []
  const setDataCalls = []
  const scrollCalls = []
  const scrollNode = { scrollTo(option) { scrollCalls.push(option) } }
  const file = join(nativeRoot, 'components', name, 'index.js')
  delete require.cache[require.resolve(file)]
  let definition
  const previousWx = globalThis.wx
  const previousComponent = globalThis.Component
  if (!worklet) globalThis.wx = undefined
  globalThis.Component = (def) => { definition = def }
  try {
    require(file)
  } finally {
    globalThis.wx = previousWx
    globalThis.Component = previousComponent
  }
  const instance = {
    renderer: worklet ? (globalThis.__mptkRenderer ?? 'skyline') : (globalThis.__mptkRenderer ?? 'webview'),
    data: {
      ...(definition.data || {}),
      ...Object.fromEntries(Object.entries(definition.properties).map(([key, prop]) => [key, prop.value])),
    },
    setData(patch, callback) {
      setDataCalls.push({ ...patch })
      Object.assign(this.data, patch)
      if (typeof callback === 'function') callback()
    },
    triggerEvent(eventName, detail) { events.push({ name: eventName, detail }) },
    applyAnimatedStyle() {},
    createSelectorQuery() {
      const results = []
      const query = {
        select: () => ({
          boundingClientRect: (cb) => {
            const rect = { width: 375, height: 667 }
            results.push(rect)
            if (typeof cb === 'function') cb(rect)
            return query
          },
          node: (cb) => {
            const found = { node: scrollNode }
            results.push(found)
            if (typeof cb === 'function') cb(found)
            return query
          },
        }),
        exec: (cb) => { if (typeof cb === 'function') cb(results) },
      }
      return query
    },
    ...definition.methods,
  }
  for (const fn of Object.values(definition.lifetimes)) fn.call(instance)
  return { definition, instance, events, setDataCalls, scrollCalls, scrollNode }
}

// 提取 applyAnimatedStyle 回调的 worklet 函数体：编译到 UI 线程后内部没有组件实例 this。
function animatedStyleBodies(source) {
  const bodies = []
  let index = source.indexOf('this.applyAnimatedStyle(')
  while (index !== -1) {
    const open = source.indexOf('{', source.indexOf('=>', index))
    let depth = 0
    let end = open
    for (let i = open; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1
      else if (source[i] === '}') {
        depth -= 1
        if (depth === 0) {
          end = i
          break
        }
      }
    }
    bodies.push(source.slice(open, end + 1))
    index = source.indexOf('this.applyAnimatedStyle(', end + 1)
  }
  return bodies
}

// 提取所有含 'worklet' 指令的函数体（按花括号配对，含 applyAnimatedStyle 回调）。
function workletBodies(source) {
  const bodies = []
  let index = source.indexOf("'worklet'")
  while (index !== -1) {
    const open = source.lastIndexOf('{', index)
    let depth = 0
    let end = open
    for (let i = open; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1
      else if (source[i] === '}') {
        depth -= 1
        if (depth === 0) {
          end = i
          break
        }
      }
    }
    bodies.push(source.slice(open, end + 1))
    index = source.indexOf("'worklet'", end + 1)
  }
  return bodies
}

const camelToKebab = (text) => text.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)

test('零业务命名污染：native 与 React 薄包装均不含下拉二楼等业务词', () => {
  const forbidden = /pullDown|secondFloor|twoLevel/i
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else files.push(full)
    }
  }
  walk(nativeRoot)
  for (const name of ['motion-track', 'motion-scroll', 'motion-scale', 'motion-press']) {
    walk(join(root, 'src', name))
  }
  assert.ok(files.length >= 32, '三个滚动外壳 + 共享定义 + 其余原生四件套与四个 React 薄包装都要存在')
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), forbidden, `${file} 混入了业务词`)
  }
  assert.ok(files.some((file) => file.endsWith('package.json')), '原生模板目录要有 commonjs 声明')
})

test('usedComponents 精确词边界匹配：前缀标签不误命中扩展外壳', () => {
  assert.deepEqual(
    manifest.usedComponents("createElement('mptk-motion-scroll-custom')").map((item) => item.name),
    ['motion-scroll-custom'],
  )
  assert.deepEqual(
    manifest.usedComponents("createElement('mptk-motion-scroll-custom-fallback')").map((item) => item.name),
    ['motion-scroll-custom-fallback'],
  )
  assert.deepEqual(
    manifest.usedComponents("createElement('mptk-motion-scroll')").map((item) => item.name),
    ['motion-scroll'],
  )
})

test('四大原语全覆盖：8 种官方手势 + 滚动联动 + 细粒度出口齐全', () => {
  const reactComponents = ['motion-track', 'motion-scroll', 'motion-scale', 'motion-press']
  assert.deepEqual(manifest.COMPONENTS.map((item) => item.name), [
    'motion-track', 'motion-scroll', 'motion-scroll-custom', 'motion-scroll-custom-fallback', 'motion-scale', 'motion-press',
  ])
  for (const component of manifest.COMPONENTS) {
    for (const ext of ['index.js', 'index.json', 'index.wxml', 'index.wxss']) {
      assert.ok(existsSync(join(nativeRoot, 'components', component.name, ext)), `${component.name} 缺 ${ext}`)
    }
    const wxml = nativeRead(`components/${component.name}/index.wxml`)
    assert.match(wxml, /<slot/, `${component.name} 缺默认插槽`)
    if (!reactComponents.includes(component.name)) continue
    assert.ok(existsSync(join(root, 'dist', component.name, 'index.js')), `${component.name} React 出口缺产物`)
    assert.ok(`./${component.name}` in pkg.exports, `exports 缺 ./${component.name}`)
    const wrapper = read(`src/${component.name}/index.tsx`)
    assert.match(wrapper, new RegExp(`'${component.tag}'`), `${component.name} 未渲染 ${component.tag}`)
    for (const event of component.events) {
      assert.match(wrapper, new RegExp(`\\b${event}\\b`), `${component.name} 包装未登记事件 ${event}`)
    }
  }
  const allWxml = manifest.COMPONENTS
    .map((component) => nativeRead(`components/${component.name}/index.wxml`))
    .join('\n')
  for (const gesture of [
    'tap-gesture-handler', 'double-tap-gesture-handler', 'long-press-gesture-handler',
    'force-press-gesture-handler', 'pan-gesture-handler', 'vertical-drag-gesture-handler',
    'horizontal-drag-gesture-handler', 'scale-gesture-handler',
  ]) {
    assert.match(allWxml, new RegExp(`<${gesture}\\b`), `缺官方手势 ${gesture}`)
  }
  assert.match(allWxml, /worklet:onscrollupdate="onScrollUpdateWorklet"/, '缺滚动 worklet 联动')
  const scrollWxml = nativeRead('components/motion-scroll/index.wxml')
  assert.match(scrollWxml, /slot name="backdrop"/)
  assert.match(scrollWxml, /slot name="leading"/)
  assert.match(scrollWxml, /slot name="overlay"/)
  assert.match(scrollWxml, /native-view="scroll-view"/)
  // flow 壳的 wx:else 是 WebView 降级分支，不得残留 Skyline 专属 type="custom"。
  assert.match(scrollWxml, /tag="mptk-pan"[\s\S]*?tag="mptk-scroll"/)
  assert.match(scrollWxml, /simultaneous-handlers="\{\{\['mptk-scroll'\]\}\}"/)
  assert.match(scrollWxml, /simultaneous-handlers="\{\{\['mptk-pan'\]\}\}"/)
  assert.match(scrollWxml, /worklet:should-response-on-move="shouldScrollResponseWorklet"/)
  const webviewBranch = scrollWxml.split('<scroll-view wx:else').pop().split('</scroll-view>')[0]
  assert.doesNotMatch(webviewBranch, /type="custom"/, 'WebView 分支不许挂 Skyline 专属 type="custom"')
  assert.match(webviewBranch, /scroll-y="\{\{scrollY && !_fallbackFrozen\}\}"/)
  // custom 两个外壳首帧定型，不再有 wx:if / wx:else 结构切换。
  for (const shell of ['motion-scroll-custom', 'motion-scroll-custom-fallback']) {
    const customWxml = nativeRead(`components/${shell}/index.wxml`)
    assert.match(customWxml, /slot name="backdrop"/)
    assert.match(customWxml, /slot name="leading"/)
    assert.match(customWxml, /slot name="overlay"/)
    assert.doesNotMatch(customWxml, /wx:if|wx:elif|wx:else/, `${shell} 不得有挂载期结构分支`)
    assert.match(customWxml, /id="mptk-surface-track"[^>]*backdropInteractive \? 'mptk-motion-scroll__passive'/)
    assert.match(customWxml, /type="custom" enhanced[\s\S]*>\s*<slot \/>\s*<\/scroll-view>/)
  }
})

test('原生 WXML 标签全平衡：Taro 只拷贝原生四件套，开标签缺闭合会在微信编译时报错', () => {
  for (const component of manifest.COMPONENTS) {
    const wxml = nativeRead(`components/${component.name}/index.wxml`)
    const stack = []
    for (const match of wxml.matchAll(/<(\/?)([a-z][\w-]*)\b[^>]*?(\/?)>/g)) {
      const [, closing, tag, selfClosing] = match
      if (selfClosing || tag === 'slot') continue
      if (closing) {
        assert.equal(stack.pop(), tag, `${component.name} WXML 闭合标签不匹配：</${tag}>`)
      } else {
        stack.push(tag)
      }
    }
    assert.deepEqual(stack, [], `${component.name} WXML 存在未闭合标签`)
    assert.equal(wxml.trim().endsWith('</view>'), true, `${component.name} WXML 根节点必须显式闭合`)
  }
})

test('observers 键名 100% camelCase 且全部命中自身 properties', () => {
  for (const component of manifest.COMPONENTS) {
    const definition = loadDefinition(component.name)
    const propertyKeys = Object.keys(definition.properties)
    for (const key of propertyKeys) {
      assert.doesNotMatch(key, /-/, `${component.name} property 名 ${key} 不能是 kebab-case`)
    }
    assert.deepEqual(
      propertyKeys.map(camelToKebab).sort(),
      [...component.props].sort(),
      `${component.name} properties 与清单 kebab 属性集合不一致`,
    )
    assert.ok(definition.observers && Object.keys(definition.observers).length > 0, `${component.name} 缺 observers`)
    for (const observerKey of Object.keys(definition.observers)) {
      const names = observerKey.split(',').map((item) => item.trim())
      for (const name of names) {
        assert.ok(name in definition.properties, `${component.name} observer 键 ${name} 不在 properties 中`)
      }
    }
  }
})

test('Worklet 静态约束：无 .bind()、只读 SharedValue、runOnJS 用预绑定回调、applyAnimatedStyle 回调不依赖 this', () => {
  for (const component of manifest.COMPONENTS) {
    const source = component.name.startsWith('motion-scroll')
      ? nativeRead('shared/motion-scroll-definition.js')
      : nativeRead(`components/${component.name}/index.js`)
    assert.match(source, /this\._jsEmit\w*\s*=\s*this\._emit\w*\.bind\(this\)/, `${component.name} 未在 JS 线程预绑定回调`)
    const animatedBodies = animatedStyleBodies(source)
    assert.ok(animatedBodies.length >= 1, `${component.name} 缺 applyAnimatedStyle 回调`)
    for (const body of animatedBodies) {
      assert.doesNotMatch(body, /\bthis\b/, `${component.name} applyAnimatedStyle worklet 回调引用了 this，应先捕获共享值为局部变量`)
    }
    const bodies = workletBodies(source)
    assert.ok(bodies.length >= 2, `${component.name} Worklet 函数数量异常`)
    for (const body of bodies) {
      assert.doesNotMatch(body, /\.bind\(/, `${component.name} Worklet 体内出现 .bind()`)
      for (const match of body.matchAll(/this\.(_\w+)/g)) {
        assert.match(match[1], /^(_shared|_jsEmit)/, `${component.name} Worklet 读了普通实例字段 this.${match[1]}`)
      }
      for (const match of body.matchAll(/runOnJS\(([^)]*)\)/g)) {
        assert.match(match[1].trim(), /^this\._jsEmit\w*$/, `${component.name} runOnJS 参数必须是预绑定回调`)
      }
    }
  }
  assert.doesNotMatch(nativeRead('components/motion-scale/index.js'), /onScaleWorklet[\s\S]*?_scaleAtStart/, '缩放起始值必须走 SharedValue')
})

test('Taro base.wxml 模板真落地：标签、kebab 属性与单字事件绑定齐全', () => {
  const { RecursiveTemplate } = require(join(root, 'node_modules/.pnpm/@tarojs+shared@4.3.3/node_modules/@tarojs/shared/dist/template.js'))
  const componentConfig = { thirdPartyComponents: new Map() }
  assert.equal(plugin.registerMotionComponents(componentConfig), manifest.COMPONENTS.length)
  const template = new RecursiveTemplate()
  const generated = [...componentConfig.thirdPartyComponents.entries()]
    .map(([tag, attrs]) => template.buildThirdPartyTemplate(0, { thirdPartyComponents: new Map([[tag, attrs]]) }))
    .join('\n')
  for (const component of manifest.COMPONENTS) {
    assert.match(generated, new RegExp(`<template name="tmpl_0_${component.tag}">`), `base.wxml 缺 ${component.tag} 模板`)
    for (const prop of component.props) {
      assert.ok(componentConfig.thirdPartyComponents.get(component.tag).has(prop), `${component.tag} 缺属性 ${prop}`)
    }
    for (const event of component.events) {
      const bindName = event.slice(2).toLowerCase()
      assert.match(generated, new RegExp(`bind${bindName}="eh"`), `${component.tag} 缺事件绑定 bind${bindName}`)
    }
  }
  assert.match(generated, /class="\{\{i\.cl\}\}" style="\{\{i\.st\}\}"/)
})

test('消费方零负担：compileWorklet 幂等补齐，缺失或只读只 warn 不中断', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-motion-'))
  try {
    const configFile = join(dir, 'project.config.json')
    writeFileSync(configFile, JSON.stringify({ setting: { es6: false } }, null, 2))
    const warnings = []
    const logger = { warn: (message) => warnings.push(message) }
    assert.equal(plugin.ensureCompileWorklet(dir, logger), true)
    assert.equal(JSON.parse(readFileSync(configFile, 'utf8')).setting.compileWorklet, true)
    assert.equal(plugin.ensureCompileWorklet(dir, logger), true)
    assert.equal(warnings.length, 0)

    chmodSync(configFile, 0o444)
    assert.equal(plugin.ensureCompileWorklet(dir, logger), true, '已开启时只读文件不算错误')
    const readOnlyDir = join(dir, 'ro')
    mkdirSync(readOnlyDir)
    writeFileSync(join(readOnlyDir, 'project.config.json'), JSON.stringify({ setting: { es6: false } }))
    chmodSync(join(readOnlyDir, 'project.config.json'), 0o444)
    const readOnlyWarnings = []
    assert.equal(plugin.ensureCompileWorklet(readOnlyDir, { warn: (m) => readOnlyWarnings.push(m) }), false)
    assert.match(readOnlyWarnings.join('\n'), /compileWorklet/)

    const emptyDir = join(dir, 'empty')
    mkdirSync(emptyDir)
    const missingWarnings = []
    assert.equal(plugin.ensureCompileWorklet(emptyDir, { warn: (m) => missingWarnings.push(m) }), false)
    assert.match(missingWarnings.join('\n'), /找不到/)
  } finally {
    chmodSync(join(dir, 'project.config.json'), 0o644)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('避免 ES5 二次转译冲突：babelSetting.ignore 增量合并、保留宿主项、绝不忽略 mptk-native/', () => {
  const bundle = {
    'app.js': { type: 'chunk', code: '' },
    'common.js': { type: 'chunk', code: '' },
    'vendors.js': { type: 'chunk', code: '' },
    'taro.js': { type: 'chunk', code: '' },
    'babelHelpers.js': { type: 'chunk', code: '' },
    'pages/main/index.js': { type: 'chunk', code: '' },
    'custom-tab-bar/index.js': { type: 'asset', source: '' },
    'app.js.map': { type: 'asset', source: '' },
    'app.json': { type: 'asset', source: '{}' },
    'pages/main/index.wxml': { type: 'asset', source: '' },
    'mptk-native/shared/motion-core.js': { type: 'asset', source: '' },
    'mptk-native/motion-scroll/index.js': { type: 'asset', source: '' },
    './mptk-native/motion-press/index.js': { type: 'asset', source: '' },
    'mptk-native\\motion-scale\\index.js': { type: 'asset', source: '' },
  }
  assert.deepEqual(plugin.collectBabelIgnoreEntries(bundle), [
    'app.js',
    'babelHelpers.js',
    'common.js',
    'custom-tab-bar/index.js',
    'pages/main/index.js',
    'taro.js',
    'vendors.js',
  ])

  const dir = mkdtempSync(join(tmpdir(), 'mptk-babel-ignore-'))
  try {
    const configFile = join(dir, 'project.config.json')
    mkdirSync(join(dir, 'utils'), { recursive: true })
    writeFileSync(join(dir, 'utils/sdk.js'), '')
    writeFileSync(configFile, JSON.stringify({
      miniprogramRoot: './dist',
      appid: 'wx-origin',
      setting: {
        es6: true,
        enhance: true,
        compileWorklet: true,
        babelSetting: {
          outputPath: '@babel/runtime',
          disablePlugins: [],
          // pages/gone/index.js 是历次构建遗留、产物与磁盘都已不存在的陈旧条目，应被同步清理
          ignore: ['utils/sdk.js', './app.js', 'pages/gone/index.js'],
        },
      },
    }, null, 2))
    const warnings = []
    const infos = []
    const logger = { warn: (m) => warnings.push(m), info: (m) => infos.push(m) }
    const first = plugin.syncBabelSettingIgnore(dir, bundle, { logger, env: { TARO_APP_ID: 'wx-ci' } })
    assert.equal(first.updated, true)
    assert.equal(warnings.length, 0)
    assert.equal(infos.length, 1)
    assert.match(infos[0], /babelSetting\.ignore/)
    assert.deepEqual(first.added, [
      'babelHelpers.js',
      'common.js',
      'custom-tab-bar/index.js',
      'pages/main/index.js',
      'taro.js',
      'vendors.js',
    ])
    assert.deepEqual(first.removed, [], '只追加缺失项，不删改宿主原有 ignore 条目')
    const saved = JSON.parse(readFileSync(configFile, 'utf8'))
    assert.equal(saved.miniprogramRoot, './dist')
    assert.equal(saved.appid, 'wx-origin')
    assert.equal(saved.setting.babelSetting.outputPath, '@babel/runtime')
    assert.deepEqual(saved.setting.babelSetting.disablePlugins, [])
    assert.deepEqual(saved.setting.babelSetting.ignore, [
      'utils/sdk.js',
      './app.js',
      'pages/gone/index.js',
      'babelHelpers.js',
      'common.js',
      'custom-tab-bar/index.js',
      'pages/main/index.js',
      'taro.js',
      'vendors.js',
    ])
    assert.ok(saved.setting.babelSetting.ignore.includes('pages/gone/index.js'), '宿主原有条目必须保留，不能因构建态盘上不存在就删除')
    for (const item of saved.setting.babelSetting.ignore) {
      assert.doesNotMatch(item, /mptk-native/, '绝不能将 mptk-native/ 加入 babelSetting.ignore')
    }
    assert.equal(first.distConfig.miniprogramRoot, './')
    assert.equal(first.distConfig.appid, 'wx-ci')
    assert.deepEqual(first.distConfig.setting.babelSetting.ignore, saved.setting.babelSetting.ignore)

    // 幂等：二次调用不重写文件、不再打日志
    const second = plugin.syncBabelSettingIgnore(dir, bundle, { logger, env: {} })
    assert.equal(second.updated, false)
    assert.deepEqual(second.added, [])
    assert.equal(infos.length, 1)

    // 宿主误把 mptk-native/ 写进 ignore 时告警，且不静默删宿主配置
    const nativeWarnDir = join(dir, 'native-warn')
    mkdirSync(nativeWarnDir)
    writeFileSync(join(nativeWarnDir, 'project.config.json'), JSON.stringify({
      setting: {
        es6: true,
        enhance: true,
        babelSetting: { ignore: ['mptk-native/**'] },
      },
    }))
    const nativeWarnings = []
    const nativeRes = plugin.syncBabelSettingIgnore(nativeWarnDir, bundle, {
      logger: { warn: (m) => nativeWarnings.push(m), info: () => {} },
    })
    assert.equal(nativeRes.updated, true)
    assert.match(nativeWarnings.join('\n'), /mptk-native/)
    assert.ok(nativeRes.entries.includes('mptk-native/**'))

    // es6/enhance 未同时开启时跳过
    const offDir = join(dir, 'off')
    mkdirSync(offDir)
    writeFileSync(join(offDir, 'project.config.json'), JSON.stringify({
      setting: { es6: false, enhance: false },
    }))
    const offRes = plugin.syncBabelSettingIgnore(offDir, bundle, {
      logger: { warn: () => {}, info: () => {} },
    })
    assert.equal(offRes.updated, false)
    assert.equal(offRes.distConfig, null)

    // 只读文件：warn 不中断，但仍产出 distConfig 供 dist/project.config.json 写入
    const roDir = join(dir, 'ro')
    mkdirSync(roDir)
    const roFile = join(roDir, 'project.config.json')
    writeFileSync(roFile, JSON.stringify({
      miniprogramRoot: './dist',
      compileType: 'plugin',
      setting: { es6: true, enhance: true },
    }))
    chmodSync(roFile, 0o444)
    const roWarnings = []
    const roRes = plugin.syncBabelSettingIgnore(roDir, bundle, {
      logger: { warn: (m) => roWarnings.push(m), info: () => {} },
    })
    assert.equal(roRes.updated, false)
    assert.ok(roRes.added.length > 0)
    assert.match(roWarnings.join('\n'), /写入失败/)
    assert.equal(roRes.distConfig.miniprogramRoot, './dist', 'plugin 类型不改写 miniprogramRoot')
    assert.deepEqual(roRes.distConfig.setting.babelSetting.ignore, roRes.added)
    chmodSync(roFile, 0o644)

    // 文件缺失：warn 不中断
    const emptyDir = join(dir, 'empty')
    mkdirSync(emptyDir)
    const missWarnings = []
    const missRes = plugin.syncBabelSettingIgnore(emptyDir, bundle, {
      logger: { warn: (m) => missWarnings.push(m), info: () => {} },
    })
    assert.equal(missRes.updated, false)
    assert.equal(missRes.distConfig, null)
    assert.match(missWarnings.join('\n'), /找不到/)
  } finally {
    chmodSync(join(dir, 'project.config.json'), 0o644)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('按需打包零冗余：只 emit 被引用原语的四件套与共享核心，并注册 app.json', () => {
  const emitted = []
  const bundle = {
    'app.js': { type: 'chunk', code: 'import { MotionTrack } from "mp-taro-kit/motion-track";' },
    'pages/index/index.js': { type: 'chunk', code: 'console.log("mptk-motion-track")' },
  }
  {
    const used = plugin.emitMotionAssets(bundle, (asset) => {
      emitted.push(asset)
      return asset
    }, nativeRoot)
    assert.deepEqual(used.map((item) => item.name), ['motion-track'])
    assert.deepEqual(emitted.map((asset) => asset.fileName).sort(), [
      'mptk-native/motion-track/index.js',
      'mptk-native/motion-track/index.json',
      'mptk-native/motion-track/index.wxml',
      'mptk-native/motion-track/index.wxss',
      'mptk-native/shared/motion-core.js',
    ])
    for (const asset of emitted) {
      assert.ok(asset.fileName.startsWith('mptk-native/'))
      assert.equal(asset.type, 'asset')
      assert.ok(asset.source.length > 0, `${asset.fileName} 不能为空`)
      const relative = asset.fileName.slice('mptk-native/'.length)
      const sourceFile = relative.startsWith('shared/')
        ? join(nativeRoot, relative)
        : join(nativeRoot, 'components', relative)
      const isComponentJs = !relative.startsWith('shared/') && asset.fileName.endsWith('/index.js')
      const sourceText = readFileSync(sourceFile, 'utf8')
      if (isComponentJs) {
        const emittedText = String(asset.source)
        const expected = manifest.minifyNativeSource(
          sourceText.replace('../../shared/motion-core.js', '../shared/motion-core.js'),
          'index.js',
        )
        assert.equal(emittedText, expected)
        assert.doesNotMatch(emittedText, /\.\.\/\.\.\/shared\/motion-core\.js/, 'emit 后 require 不得多退一层')
        // 按 emit 后的目录结构解析 require，目标必须真的在本次 emit 集合里。
        const resolved = join(dirname(asset.fileName), '../shared/motion-core.js')
        assert.ok(emitted.some((item) => item.fileName === resolved), `${asset.fileName} 的 require 目标不存在：${resolved}`)
      } else {
        assert.equal(String(asset.source), manifest.minifyNativeSource(sourceText, relative), `${asset.fileName} 必须等于源文件的压缩结果`)
      }
      if (asset.fileName.endsWith('.js')) {
        new Script(String(asset.source), { filename: asset.fileName })
      }
    }
    const appJson = {}
    assert.equal(plugin.applyMotionUsingComponents(appJson, used), 1)
    assert.deepEqual(appJson.usingComponents, { 'mptk-motion-track': '/mptk-native/motion-track/index' })

    // MotionScroll 引用时三个首帧定型外壳与共享定义一起按需 emit，且共享样式在发射期内联回各外壳，产物无相对 @import。
    const emittedScroll = []
    const scrollUsed = plugin.emitMotionAssets(
      { 'app.js': { type: 'chunk', code: read('dist/motion-scroll/index.js') } },
      (asset) => { emittedScroll.push(asset) },
      nativeRoot,
    )
    assert.deepEqual(scrollUsed.map((item) => item.name), [
      'motion-scroll', 'motion-scroll-custom', 'motion-scroll-custom-fallback',
    ])
    assert.ok(emittedScroll.some((asset) => asset.fileName === 'mptk-native/shared/motion-scroll-definition.js'))
    assert.ok(!emittedScroll.some((asset) => asset.fileName === 'mptk-native/shared/motion-scroll.wxss'), '共享滚动样式已内联，不另发无引用的独立文件')
    for (const shell of ['motion-scroll', 'motion-scroll-custom', 'motion-scroll-custom-fallback']) {
      assert.ok(emittedScroll.some((asset) => asset.fileName === `mptk-native/${shell}/index.js`))
      const shellWxss = String(emittedScroll.find((asset) => asset.fileName === `mptk-native/${shell}/index.wxss`)?.source)
      assert.doesNotMatch(shellWxss, /@import/, `${shell} 产物 wxss 必须自包含，不留相对 @import`)
      assert.match(shellWxss, /\.mptk-motion-scroll\s*\{/, `${shell} 产物 wxss 必须包含完整样式本体`)
    }

    // 全原语引用时路径与文件数齐全。
    const emittedAll = []
    const all = plugin.emitMotionAssets(
      { 'app.js': { type: 'chunk', code: manifest.COMPONENTS.map((item) => item.tag).join('\n') } },
      (asset) => { emittedAll.push(asset) },
      nativeRoot,
    )
    assert.equal(all.length, manifest.COMPONENTS.length)
    assert.equal(emittedAll.length, manifest.COMPONENTS.length * 4 + 2)
    assert.ok(emittedAll.some((asset) => asset.fileName === 'mptk-native/shared/motion-scroll-definition.js'))
    const definition = emittedAll.find((asset) => asset.fileName === 'mptk-native/shared/motion-scroll-definition.js')
    assert.match(String(definition.source), /require\('\.\/motion-core\.js'\)/)
    assert.match(String(definition.source), /'worklet'/)
    for (const asset of emittedAll.filter((item) => item.fileName.endsWith('/index.js'))) {
      const source = String(asset.source)
      const shared = source.includes('motion-scroll-definition.js')
        ? '../shared/motion-scroll-definition.js'
        : '../shared/motion-core.js'
      const resolved = join(dirname(asset.fileName), shared)
      assert.ok(emittedAll.some((item) => item.fileName === resolved), `${asset.fileName} 的 require 目标不存在：${resolved}`)
      assert.match(source, new RegExp(`require\\('${shared.replaceAll('.', '\\.')}'\\)`))
    }
    const appJsonAll = {}
    plugin.applyMotionUsingComponents(appJsonAll, all)
    for (const component of manifest.COMPONENTS) {
      assert.equal(appJsonAll.usingComponents[component.tag], `/mptk-native/${component.name}/index`)
    }

    const none = plugin.emitMotionAssets({ 'app.js': { type: 'chunk', code: 'console.log(1)' } }, () => {
      throw new Error('未引用原语不应 emit')
    }, nativeRoot)
    assert.deepEqual(none, [])
  }
})

test('数学正反 100% 对称：原生 core 与 React 侧同公式，正推反退轨迹一致', () => {
  const options = { min: -120, max: 240, damping: 1.5, snapPoints: [-120, 0, 120, 240], thresholds: [-60, 60, 180] }
  const deltas = [30, -18, 42, -11, 25, -35, 17]
  let forwardCore = 0
  let forwardTs = 0
  for (const delta of deltas) {
    const rawCore = core.stepTrack(forwardCore, delta, options)
    const rawTs = motion.stepTrack(forwardTs, delta, options)
    assert.ok(Math.abs(rawCore.raw - rawTs.raw) < 1e-9)
    assert.equal(rawCore.value, rawTs.value)
    assert.equal(rawCore.progress, rawTs.progress)
    forwardCore = rawCore.value
    forwardTs = rawTs.value
  }
  let reverseCore = forwardCore
  let reverseTs = forwardTs
  for (const delta of [...deltas].reverse()) {
    reverseCore = core.stepTrack(reverseCore, -delta, options).value
    reverseTs = motion.stepTrack(reverseTs, -delta, options).value
  }
  assert.ok(Math.abs(reverseCore) < 1e-9, `原生 core 反退未归零：${reverseCore}`)
  assert.ok(Math.abs(reverseTs) < 1e-9, `React 侧反退未归零：${reverseTs}`)
  const up = core.crossedThresholds(50, 70, options.thresholds)
  const down = core.crossedThresholds(70, 50, options.thresholds)
  assert.deepEqual(up, [{ threshold: 60, direction: 'up' }])
  assert.deepEqual(down, [{ threshold: 60, direction: 'down' }])
  assert.deepEqual(up, motion.crossedThresholds(50, 70, options.thresholds))
  assert.equal(core.settleValue(118, options).value, motion.settleValue(118, options).value)
  assert.equal(core.settleValue(118, options).value, 120)
  assert.equal(core.quantize(0.333, 0.01), motion.quantize(0.333, 0.01))
  assert.equal(core.UNREPORTED_VALUE, motion.UNREPORTED_VALUE)
  assert.equal(core.detectWorklet(undefined), false)
  assert.equal(motion.detectWorklet(undefined), false)
})

test('WebView 降级：wx.worklet 缺失时四原语不抛错，发出同名同载荷事件', () => {
  assert.equal(core.detectWorklet(), false)
  const track = loadNative('motion-track', false)
  assert.equal(track.instance.data._worklet, false)
  track.instance.data.max = 100
  track.instance._syncConfig()
  track.instance.onTouchStart({ changedTouches: [{ clientX: 0, clientY: 100 }] })
  track.instance.onTouchMove({ changedTouches: [{ clientX: 0, clientY: 130 }] })
  track.instance.onTouchEnd({})
  assert.deepEqual(track.events.map((item) => item.name), ['move', 'settle'])
  assert.equal(track.events[0].detail.value, 30)
  assert.equal(track.events[0].detail.delta, 30)
  assert.equal(track.events[1].detail.value, 30)
  assert.equal(track.events[1].detail.cancelled, false)

  track.events.length = 0
  track.instance.onTouchStart({ changedTouches: [{ clientX: 0, clientY: 100 }] })
  track.instance.onTouchMove({ changedTouches: [{ clientX: 0, clientY: 120 }] })
  track.instance.onTouchCancel({})
  assert.deepEqual(track.events.map((item) => item.name), ['move', 'settle'])
  assert.equal(track.events[1].detail.cancelled, true)

  const scroll = loadNative('motion-scroll', false)
  assert.equal(scroll.instance.data._worklet, false)
  scroll.instance.onScroll({ detail: { scrollTop: 120, scrollLeft: 0, scrollHeight: 800, scrollWidth: 375 } })
  scroll.instance.onReachbottom({ detail: { direction: 'bottom' } })
  assert.deepEqual(scroll.events.map((item) => item.name), ['viewport', 'scroll', 'reachbottom'])
  assert.equal(scroll.events[1].detail.scrollTop, 120)

  const scale = loadNative('motion-scale', false)
  assert.equal(scale.instance.data._worklet, false)
  const p1 = { clientX: 0, clientY: 0 }
  const p2 = { clientX: 100, clientY: 0 }
  const p3 = { clientX: 200, clientY: 0 }
  scale.instance.onTouchStart({ touches: [p1, p2], changedTouches: [p2] })
  scale.instance.onTouchMove({ touches: [p1, p3], changedTouches: [p3] })
  assert.equal(scale.events[0].name, 'scale')
  assert.equal(scale.events[0].detail.scale, 2)
  scale.instance.onTouchEnd({ touches: [] })
  assert.equal(scale.events.at(-1).name, 'settle')
  assert.equal(scale.events.at(-1).detail.cancelled, false)

  scale.events.length = 0
  const pinch = loadNative('motion-scale', false)
  pinch.instance.onTouchStart({ touches: [p1], changedTouches: [p1] })
  pinch.instance.onTouchStart({ touches: [p1, p2], changedTouches: [p2] })
  pinch.instance.onTouchMove({ touches: [p1, p3], changedTouches: [p3] })
  assert.equal(pinch.events[0].name, 'scale')
  assert.equal(pinch.events[0].detail.scale, 2, '双指先后落屏且 changedTouches 只有 1 个时仍能缩放')
  pinch.instance.onTouchCancel({})
  assert.equal(pinch.events.at(-1).name, 'settle')
  assert.equal(pinch.events.at(-1).detail.cancelled, true)

  const press = loadNative('motion-press', false)
  assert.equal(press.instance.data._worklet, false)
  press.instance.onTouchStart({ changedTouches: [{ force: 0.2 }] })
  press.instance.onTouchEnd({ changedTouches: [{ force: 0.2 }] })
  assert.deepEqual(press.events.map((item) => item.name), ['press'])
  assert.equal(press.events[0].detail.force, 0.2)
})

test('渲染引擎真源判定：wx.worklet 存在但 renderer=webview 时一律降级 touch，绝不误挂 Skyline handler', () => {
  withWorklet((wx) => {
    assert.equal(core.detectWorklet(wx, 'webview'), false)
    assert.equal(motion.detectWorklet(wx, 'webview'), false)
    assert.equal(core.detectWorklet(wx), true, 'renderer 缺失时用 getSkylineInfoSync 复核')
    assert.equal(motion.detectWorklet(wx), true)
    for (const name of ['motion-track', 'motion-scroll', 'motion-scale', 'motion-press']) {
      const loaded = loadNative(name, true)
      assert.equal(loaded.instance.data._worklet, false, `${name} 在 WebView 下不得启用 Worklet`)
    }
    const scroll = loadNative('motion-scroll', true)
    scroll.instance.data.overscrollTopMax = 100
    scroll.instance.data.snapPoints = [0]
    scroll.instance._syncConfig()
    scroll.instance.onTouchStart({ touches: [{ clientY: 100 }] })
    scroll.instance.onTouchMove({ touches: [{ clientY: 130 }] })
    assert.equal(scroll.instance._sharedOffset, undefined, 'WebView 不创建 SharedValue')
    assert.equal(scroll.instance.data._fallbackFrozen, true, '下拉时冻结原生 scroll-y')
    const moveEvent = scroll.events.find((item) => item.name === 'move')
    assert.equal(moveEvent?.detail.value, 30)
    scroll.instance.onTouchEnd({})
    assert.equal(scroll.instance.data._fallbackFrozen, false, '归零后恢复原生 scroll-y')
  }, 'webview')
})

test('WebView 中部上滑不误吞滚动，只在触底后放行底部越界拖拽', () => {
  const scroll = loadNative('motion-scroll', false)
  scroll.instance.data.overscrollTopMax = 100
  scroll.instance.data.overscrollBottomMax = 80
  scroll.instance.data.snapPoints = []
  scroll.instance._syncConfig()
  scroll.events.length = 0
  // 中部：scrollTop=100、视口=667、内容=2000，远未触底
  scroll.instance.onScroll({ detail: { scrollTop: 100, scrollLeft: 0, scrollHeight: 2000, scrollWidth: 375 } })
  scroll.instance.onTouchStart({ touches: [{ clientY: 300 }] })
  scroll.instance.onTouchMove({ touches: [{ clientY: 250 }] })
  assert.equal(scroll.events.some((item) => item.name === 'move'), false, '未触底上滑不得进入越界拖拽')
  assert.equal(scroll.instance._offset, 0, '中部上滑不得产生负向 _offset')
  assert.equal(scroll.instance.data._fallbackFrozen, false, '中部上滑不得冻结原生滚动')
  scroll.instance.onTouchEnd({})
  // 触底：scrollTop + viewport = 2000
  scroll.events.length = 0
  scroll.instance.onScroll({ detail: { scrollTop: 1333, scrollLeft: 0, scrollHeight: 2000, scrollWidth: 375 } })
  scroll.instance.onTouchStart({ touches: [{ clientY: 300 }] })
  scroll.instance.onTouchMove({ touches: [{ clientY: 250 }] })
  assert.equal(scroll.events.some((item) => item.name === 'move'), true, '触底后上滑才允许底部越界拖拽')
  assert.equal(scroll.instance.data._fallbackFrozen, true)
  scroll.instance.onTouchEnd({})
})

test('原生模板安全压缩：保留 ASI / 正则 / 模板串 / 字符串转义，CSS 只去注释不改颜色与简写', () => {
  const js = [
    'function f() {',
    "  'worklet'",
    '  return',
    '  1',
    '}',
    'const url = "http://example.com/a//b"',
    'const re = /https?:\\/\\/[^/]+\\/a\\/b/i',
    'const tpl = `a // b $' + '{url} \\`tail`',
    "// 注释含 ' 与 \" 以及 }",
    '/* 多行',
    '注释 */',
    'const x = 1',
  ].join('\n')
  const out = manifest.minifyNativeSource(js, 'index.js')
  assert.match(out, /'worklet'/, 'worklet 指令必须保留')
  assert.match(out, /return\n\s*1/, 'return 后换行必须保留，避免 ASI 变成 return 1')
  assert.ok(out.includes('"http://example.com/a//b"'), '字符串内 // 不得当注释')
  assert.ok(out.includes('/https?:\\/\\/[^/]+\\/a\\/b/i'), '正则字面量必须原样保留')
  assert.ok(out.includes('`a // b $' + '{url} \\`tail`'), '模板串与转义必须原样保留')
  assert.doesNotMatch(out, /注释含/, '注释必须剥离')
  assert.match(out, /const x = 1/, '注释后代码完整保留')

  const css = manifest.minifyNativeSource([
    '.a {',
    '  top: 0;',
    '  right: 0;',
    '  bottom: 0;',
    '  left: 0;',
    '  color: rgba(0, 0, 0, 0);',
    '  /* 注释 */',
    '  background: repeating-linear-gradient(45deg, rgba(0,0,0,.02) 0, rgba(0,0,0,.02) 4px);',
    '}',
  ].join('\n'), 'index.wxss')
  assert.match(css, /top: 0;\s*right: 0;\s*bottom: 0;\s*left: 0;/, 'CSS 不得折叠成 inset 简写')
  assert.match(css, /rgba\(0, 0, 0, 0\)/, 'CSS 不得改写 rgba 颜色')
  assert.match(css, /repeating-linear-gradient\(45deg, rgba\(0,0,0,\.02\) 0, rgba\(0,0,0,\.02\) 4px\)/, '单位置色标须原样保留')
  assert.doesNotMatch(css, /注释/, 'CSS 注释必须剥离')

  const wxml = manifest.minifyNativeSource('<view class="a">\n  <text>  keep  space  </text>\n  <!-- gone -->\n</view>', 'index.wxml')
  assert.ok(wxml.includes('  keep  space  '), 'WXML 文本空白必须保留')
  assert.doesNotMatch(wxml, /gone/, 'WXML 注释必须剥离')
})

test('Worklet 路径：wx.worklet 存在时 UI 线程直驱并回传同名同载荷事件（配置走 SharedValue）', () => {
  withWorklet((wx) => {
    assert.equal(core.detectWorklet(wx, 'skyline'), true)
    assert.equal(motion.detectWorklet(wx, 'skyline'), true)
    const track = loadNative('motion-track', true)
    assert.equal(track.instance.data._worklet, true)
    assert.equal(track.instance._sharedCfg.value.max, 0)
    track.instance.data.max = 100
    track.instance._syncConfig()
    assert.equal(track.instance._sharedCfg.value.max, 100, '属性更新必须同步进 Worklet 配置')
    track.instance.onDragWorklet({ state: 1 })
    track.instance.onDragWorklet({ state: 2, deltaX: 0, deltaY: 40 })
    // 取消态（CANCELLED=4）：结算带 cancelled: true，不与正常松手混淆。
    track.instance.onDragWorklet({ state: 4, deltaX: 0, deltaY: 0 })
    assert.deepEqual(track.events.map((item) => item.name), ['move', 'settle'])
    assert.equal(track.events[0].detail.value, 40)
    assert.equal(track.events[1].detail.value, 40)
    assert.equal(track.events[1].detail.cancelled, true)

    track.events.length = 0
    track.instance.onDragWorklet({ state: 1 })
    track.instance.onDragWorklet({ state: 2, deltaX: 0, deltaY: 20 })
    track.instance.onDragWorklet({ state: 3, deltaX: 0, deltaY: 0 })
    assert.equal(track.events.at(-1).name, 'settle')
    assert.equal(track.events.at(-1).detail.cancelled, false)

    const scroll = loadNative('motion-scroll', true)
    assert.equal(scroll.instance.data._worklet, true)
    scroll.instance.data.overscrollTopMax = 100
    scroll.instance._syncConfig()
    scroll.instance.onScrollUpdateWorklet({ detail: { scrollTop: 50, deltaY: -2 } })
    assert.deepEqual(scroll.events.map((item) => item.name), ['viewport'], 'progressMax 未开时滚动不额外上报')
    scroll.instance.onDragWorklet({ state: 1 })
    scroll.instance.onDragWorklet({ state: 2, deltaY: 30 })
    assert.equal(scroll.instance._sharedOffset.value, 0, 'scrollTop > 0 时下拉不介入自定义越界位移')
    scroll.instance.onScrollUpdateWorklet({ detail: { scrollTop: 0, deltaY: 0 } })
    scroll.instance.onDragWorklet({ state: 1 })
    scroll.instance.onDragWorklet({ state: 2, deltaY: 30 })
    assert.equal(scroll.events[1].name, 'move')
    assert.equal(scroll.events[1].detail.value, 30)
    scroll.instance.onDragWorklet({ state: 4 })
    assert.equal(scroll.events.at(-1).name, 'settle')
    assert.equal(scroll.events.at(-1).detail.cancelled, true)

    const press = loadNative('motion-press', true)
    assert.equal(press.instance.data._worklet, true)
    press.instance.onTapWorklet({ state: 1, force: 0 })
    assert.equal(press.instance._sharedScale.value, 0.96)
    // 取消态：复位缩放，绝不触发 onPress。
    press.instance.onTapWorklet({ state: 4, force: 0 })
    assert.equal(press.instance._sharedScale.value, 1)
    assert.equal(press.events.length, 0)
    press.instance.onTapWorklet({ state: 1, force: 0 })
    press.instance.onTapWorklet({ state: 3, force: 0 })
    assert.deepEqual(press.events.map((item) => item.name), ['press'])

    const scale = loadNative('motion-scale', true)
    scale.instance.data.maxScale = 3
    scale.instance._syncConfig()
    scale.instance.onScaleWorklet({ state: 1 })
    scale.instance.onScaleWorklet({ state: 2, scale: 2, absoluteX: 10, absoluteY: 20 })
    assert.equal(scale.events[0].name, 'scale')
    assert.equal(scale.events[0].detail.scale, 2)
    scale.instance.onScaleWorklet({ state: 3 })
    assert.equal(scale.events.at(-1).name, 'settle')
    assert.equal(scale.events.at(-1).detail.cancelled, false)
    scale.events.length = 0
    scale.instance.onScaleWorklet({ state: 1 })
    scale.instance.onScaleWorklet({ state: 2, scale: 1.5, absoluteX: 10, absoluteY: 20 })
    scale.instance.onScaleWorklet({ state: 4 })
    assert.equal(scale.events.at(-1).detail.cancelled, true)
    assert.equal(scale.events.at(-1).detail.scale, 2, '取消态恢复到手势起点缩放')
  })
})

test('motion-scroll 回顶：节点 scrollTo 与浮动回顶同动画，降级按模式重置位移', () => {
  withWorklet(() => {
    const scroll = loadNative('motion-scroll', true)
    scroll.instance.data.overscrollTopMax = 100
    scroll.instance._syncConfig()
    scroll.instance._sharedOffset.value = 40
    scroll.instance._sharedDragLast.value = 123
    scroll.instance._sharedScrollTop.value = 320
    scroll.setDataCalls.length = 0
    scroll.instance._scrollToTop()
    assert.deepEqual(scroll.scrollCalls, [{ top: 0, animated: true, duration: 300 }], '走 ScrollViewContext.scrollTo，带动画')
    assert.equal(scroll.setDataCalls.length, 0, '节点命令可用时不再写受控 scroll-top 属性')
    assert.equal(scroll.instance._sharedOffset.value, 0, 'Worklet 模式直接重置 SharedValue')
    assert.equal(scroll.instance.data._surfaceStyle, '', 'Worklet 模式不刷新 Fallback 样式')
    assert.equal(scroll.instance._sharedDragLast.value, core.UNREPORTED_VALUE)
    assert.equal(scroll.instance._sharedScrollTop.value, 320, '动画滚动中不抢先归零 scrollTop，交给滚动事件驱动')
    scroll.instance._sharedScrollTop.value = 0

    scroll.instance.data.scrollDuration = 0
    scroll.instance._scrollToTop()
    assert.deepEqual(scroll.scrollCalls.at(-1), { top: 0, animated: false }, 'duration=0 走 animated:false 瞬间回顶')
    assert.equal(scroll.instance._sharedScrollTop.value, 0, '瞬间回顶立即归零状态')
    scroll.instance.data.scrollDuration = 450
    scroll.instance._scrollToTop()
    assert.deepEqual(scroll.scrollCalls.at(-1), { top: 0, animated: true, duration: 450 }, '传递 duration 与浮动回顶一致')
  })

  const fallback = loadNative('motion-scroll', false)
  fallback.setDataCalls.length = 0
  fallback.instance._scrollToTop()
  assert.deepEqual(fallback.scrollCalls, [{ top: 0, animated: true, duration: 300 }])
  const topCalls = () => fallback.setDataCalls.filter((call) => '_scrollTop' in call)
  assert.equal(topCalls().length, 0, '节点命令可用时不走 scroll-top 降级')

  // 节点查询拿不到 scrollTo 的降级：拆两个 tick 写 0.001 → 0，且保留动画标记
  fallback.instance.createSelectorQuery = () => {
    const query = {
      select: () => ({ node: () => query }),
      exec: (cb) => { if (typeof cb === 'function') cb([{ node: null }]) },
    }
    return query
  }
  fallback.instance._scrollToTop()
  assert.equal(topCalls().length, 1, '同步阶段只写一次 scroll-top')
  assert.equal(topCalls()[0]._scrollTop, 0.001)
  assert.equal(topCalls()[0]._scrollAnimating, true, '降级也开动画')
  assert.match(fallback.instance.data._surfaceStyle, /translate3d\(0px, 0px, 0px\)/)
  return new Promise((resolveDelay) => {
    setTimeout(() => {
      assert.equal(topCalls().length, 2)
      assert.equal(topCalls().at(-1)._scrollTop, 0)
      assert.equal(topCalls().at(-1)._scrollAnimating, true)
      resolveDelay()
    }, 20)
  })
})

test('motion-scroll 细粒度量化上报：1px 步进对称、不吞二次手势首帧、阈值不漏、可交还滚动', () => {
  withWorklet(() => {
    const scroll = loadNative('motion-scroll', true)
    scroll.instance.data.overscrollTopMax = 400
    scroll.instance.data.thresholds = [10, 10.5, 20]
    scroll.instance._syncConfig()
    scroll.events.length = 0

    scroll.instance.onDragWorklet({ state: 1 })
    for (let i = 0; i < 40; i += 1) scroll.instance.onDragWorklet({ state: 2, deltaY: 1 })
    const forward = scroll.events.filter((item) => item.name === 'move')
    assert.equal(forward.length, 40, '1px 步进应逐像素上报，而不是 1% 进度量化')
    assert.deepEqual(forward.map((item) => item.detail.value), Array.from({ length: 40 }, (_, i) => i + 1))
    const thresholdHits = scroll.events.filter((item) => item.name === 'threshold')
    assert.ok(thresholdHits.some((item) => item.detail.threshold === 10.5 && item.detail.direction === 'up'), '亚像素阈值不能被漏掉')
    assert.deepEqual(
      forward.map((item) => item.detail.progress),
      Array.from({ length: 40 }, (_, i) => (i + 1) / 400),
    )

    scroll.events.length = 0
    scroll.instance.onDragWorklet({ state: 1 })
    scroll.instance.onDragWorklet({ state: 2, deltaY: -1 })
    assert.equal(scroll.events[0]?.name, 'move', 'BEGIN 复位后二次手势首帧必须上报')
    assert.equal(scroll.events[0].detail.value, 39)
    for (let i = 0; i < 39; i += 1) scroll.instance.onDragWorklet({ state: 2, deltaY: -1 })
    const reverse = scroll.events.filter((item) => item.name === 'move')
    assert.deepEqual(reverse.map((item) => item.detail.value), Array.from({ length: 40 }, (_, i) => 39 - i))
    assert.deepEqual(
      reverse.map((item) => item.detail.progress),
      Array.from({ length: 40 }, (_, i) => (39 - i) / 400),
    )
    assert.equal(scroll.instance._sharedOffset.value, 0, '顶部回滑精确归零')

    scroll.instance._sharedOffset.value = 0
    scroll.instance._sharedScrollTop.value = 0
    assert.equal(scroll.instance.shouldPanAcceptWorklet(), true, '未 disabled 时放行外层 mptk-pan 识别')
    assert.equal(scroll.instance.shouldScrollAcceptWorklet(), true, '未 disabled 时放行内层 mptk-scroll 识别')
    assert.equal(scroll.instance.shouldScrollResponseWorklet({ deltaY: 20 }), false, '顶部下拉起点立即冻结 scroll-view')
    assert.equal(scroll.instance.shouldScrollResponseWorklet({ deltaY: -20 }), true, '普通上滑放行原生滚动与 bounces')
    scroll.instance._sharedScrollTop.value = 50
    assert.equal(scroll.instance.shouldScrollResponseWorklet({ deltaY: 20 }), true, '非顶部位置正常滚动')
    scroll.instance._sharedScrollTop.value = 0
    scroll.events.length = 0
    scroll.instance.onDragWorklet({ state: 1 })
    scroll.instance.onDragWorklet({ state: 2, deltaY: -20 })
    assert.equal(scroll.instance._sharedOffset.value, 0, 'offset=0 且上滑时不驱动越界位移')
    scroll.instance.onDragWorklet({ state: 3 })
    assert.equal(scroll.events.length, 0, '未产生越界位移的普通滚动结束不上报 settle')

    scroll.instance.data.overscrollTopMax = 0
    scroll.instance._syncConfig()
    assert.equal(scroll.instance.shouldScrollAcceptWorklet(), true, '仅 bounces（max=0）时仍放行原生 scroll-view')
    scroll.instance.onDragWorklet({ state: 1 })
    scroll.instance.onDragWorklet({ state: 2, deltaY: 20 })
    assert.equal(scroll.instance._sharedOffset.value, 0, 'max=0 时下拉不介入自定义越界位移')

    scroll.instance.data.disabled = true
    scroll.instance._syncConfig()
    assert.equal(scroll.instance.shouldPanAcceptWorklet(), false, 'disabled 时屏蔽手势')
    assert.equal(scroll.instance.shouldScrollAcceptWorklet(), false)
    assert.equal(scroll.instance.shouldScrollResponseWorklet({ deltaY: 20 }), false)
  })
})

test('Skyline 双 handler 协商：offset > 0 时连续回拉 40 次 scroll-view 全程冻结，位移严格 40→0 对称', () => {
  withWorklet(() => {
    const scroll = loadNative('motion-scroll', true)
    scroll.instance.data.overscrollTopMax = 400
    scroll.instance._syncConfig()
    scroll.instance.onDragWorklet({ state: 1 })
    for (let i = 0; i < 40; i += 1) scroll.instance.onDragWorklet({ state: 2, deltaY: 1 })
    assert.equal(scroll.instance._sharedOffset.value, 40)
    for (let i = 0; i < 40; i += 1) {
      assert.equal(scroll.instance.shouldScrollResponseWorklet({ deltaY: -1 }), false, '回推期间 scroll-view 必须冻结')
      scroll.instance.onDragWorklet({ state: 2, deltaY: -1 })
    }
    assert.equal(scroll.instance._sharedOffset.value, 0, '40→0 严格 1:1 对称')
    assert.equal(scroll.instance.shouldScrollResponseWorklet({ deltaY: -1 }), true, '归零后交还原生滚动')
  })
})

test('MotionScroll 具名插槽使用 Taro Slot 组件而非小写 view，并注册 backdrop-interactive / backdrop-background', () => {
  const source = read('src/motion-scroll/index.tsx')
  assert.match(source, /import \{ Slot \} from '@tarojs\/components'/)
  assert.match(source, /createElement\(Slot, \{ name: 'backdrop' \}, backdrop\)/)
  assert.match(source, /createElement\(Slot, \{ name: 'leading' \}, leading\)/)
  assert.match(source, /createElement\(Slot, \{ name: 'header' \}, header\)/)
  assert.match(source, /createElement\(Slot, \{ name: 'overlay' \}, overlay\)/)
  assert.doesNotMatch(source, /createElement\('view', \{ slot:/)
  assert.match(source, /backdropBackground\?: string/)
  assert.match(source, /headerOffsetMode\?: 'none' \| 'collapse'/)
  assert.match(source, /headerHeight\?: number/)
  assert.match(source, /headerCollapsed\?: boolean/)
  assert.match(source, /headerOverlay\?: boolean/)
  assert.match(source, /headerFadeEnabled\?: boolean/)
  assert.match(source, /headerBase\?: ReactNode/)
  assert.match(source, /headerScrolled\?: ReactNode/)
  assert.match(source, /snapEasing\?: string/)
  assert.match(read('dist/motion-scroll/index.js'), /Slot/)
  const scrollComponent = manifest.COMPONENTS.find((item) => item.name === 'motion-scroll')
  for (const prop of [
    'soft-max', 'backdrop-interactive', 'backdrop-background', 'backdrop-background-size', 'backdrop-fallback-color',
    'header-offset-mode', 'header-height', 'header-collapsed', 'snap-easing',
    'header-overlay', 'header-fade-enabled', 'header-fade-start', 'header-fade-end',
    'header-fade-mode', 'header-bg-color', 'header-border-color', 'scroll-mode',
  ]) {
    assert.ok(scrollComponent.props.includes(prop), `清单缺 ${prop}`)
  }
  assert.ok(scrollComponent.events.includes('onHeaderstatechange'), '清单缺 onHeaderstatechange 事件')
  assert.deepEqual(scrollComponent.slots, ['backdrop', 'leading', 'overlay', 'header', 'header-base', 'header-scrolled'])
  const nativeJs = read('scripts/plugin/native/shared/motion-scroll-definition.js')
  assert.match(nativeJs, /backdropBackground:\s*\{\s*type:\s*String/)
  assert.match(nativeJs, /softMax:\s*\{\s*type:\s*null/)
  assert.match(nativeJs, /headerOffsetMode:\s*\{\s*type:\s*String/)
  assert.match(nativeJs, /headerCollapsed:\s*\{\s*type:\s*Boolean/)
  assert.match(nativeJs, /applyAnimatedStyle\('#mptk-header'/)
  assert.match(nativeJs, /const DEFAULT_SNAP_BEZIER = \[0\.22, 0\.61, 0\.36, 1\]/)
  assert.match(nativeJs, /Easing\.bezier\(bezier\[0\], bezier\[1\], bezier\[2\], bezier\[3\]\)/)
  assert.match(nativeJs, /wx\.worklet\s*&&\s*wx\.worklet\.Easing/)
  const nativeWxml = read('scripts/plugin/native/components/motion-scroll/index.wxml')
  assert.match(nativeWxml, /class="mptk-motion-scroll__backdrop" style="\{\{_backdropStyle\}\}"/)
  assert.match(nativeWxml, /id="mptk-header" class="mptk-motion-scroll__header/)
  assert.match(nativeWxml, /<slot name="header" \/>/)
  assert.match(nativeWxml, /mptk-motion-scroll__content/)
  assert.match(read('scripts/plugin/native/shared/motion-scroll.wxss'), /\.mptk-motion-scroll__header\s*\{[^}]*z-index:\s*2/)
  const generated = read('demo/dist/base.wxml')
  for (const prop of [
    'soft-max', 'backdrop-interactive', 'backdrop-background', 'backdrop-background-size', 'backdrop-fallback-color',
    'header-offset-mode', 'header-height', 'header-collapsed', 'snap-easing',
    'header-overlay', 'header-fade-enabled', 'header-fade-start', 'header-fade-end',
    'header-fade-mode', 'header-bg-color', 'header-border-color', 'scroll-mode',
  ]) {
    assert.match(generated, new RegExp(`${prop}="\\{\\{i\\.${prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}\\}\\}"`), `base.wxml 缺 ${prop}`)
  }
})

test('MotionScroll 顶部区两模式：leading 锚点、内容顶距、双 applyAnimatedStyle 与安全 Easing 兜底', () => {
  assert.doesNotMatch(read('scripts/plugin/native/shared/motion-scroll-definition.js'), /ease-out/)

  // WebView 降级：collapse 收起写进 _headerStyle，且缓动统一。
  const fallback = loadNative('motion-scroll', false)
  assert.equal(fallback.instance.data._leadingStyle, 'top: 0px;')
  assert.equal(fallback.instance.data._contentStyle, '')
  fallback.instance.data.headerHeight = 64
  fallback.instance.data.headerOffsetMode = 'collapse'
  fallback.instance._syncConfig()
  assert.equal(fallback.instance.data._leadingStyle, 'top: 64px;')
  assert.equal(fallback.instance.data._contentStyle, 'padding-top: 64px;')
  fallback.instance.data.headerCollapsed = true
  fallback.instance._syncConfig()
  assert.match(fallback.instance.data._headerStyle, /translate3d\(0px, -64px, 0px\)/)
  assert.match(fallback.instance.data._headerStyle, /cubic-bezier\(0\.22, 0\.61, 0\.36, 1\)/)
  fallback.instance.data.headerCollapsed = false
  fallback.instance._syncConfig()
  assert.match(fallback.instance.data._headerStyle, /translate3d\(0px, 0px, 0px\)/)
  fallback.instance._applyFallback(120, false)
  assert.match(fallback.instance.data._headerStyle, /translate3d\(0px, 0px, 0px\)/, '非 collapse 收起态顶部区不随一楼位移')
  assert.equal(fallback.instance.data._leadingStyle, 'top: 64px;', 'fixed/collapse 下拉阶段 leading 锚在顶部区下沿')

  // Skyline Worklet：双样式绑定与收起位移；Easing 缺失时不抛错。
  withWorklet(() => {
    const bound = []
    const worklet = loadNative('motion-scroll', true)
    worklet.instance.applyAnimatedStyle = (selector) => { bound.push(selector) }
    // attached 的绑定已在 loadNative 时跑过，重建一次拿到绑定目标。
    const definition = loadDefinition('motion-scroll')
    const instance = {
      renderer: 'skyline',
      data: {
        ...(definition.data || {}),
        ...Object.fromEntries(Object.entries(definition.properties).map(([key, prop]) => [key, prop.value])),
      },
      setData(patch, callback) { Object.assign(this.data, patch); if (typeof callback === 'function') callback() },
      triggerEvent() {},
      applyAnimatedStyle: (selector) => { bound.push(selector) },
      createSelectorQuery() {
        const query = { select: () => ({ boundingClientRect: () => query, exec: () => {} }), exec: () => {} }
        return query
      },
      ...definition.methods,
    }
    for (const fn of Object.values(definition.lifetimes)) fn.call(instance)
    assert.deepEqual(
      bound,
      ['#mptk-surface', '#mptk-header', '#mptk-header-bg', '#mptk-header-base', '#mptk-header-scrolled'],
      '一楼、顶部区与滚动渐显三层都走 UI 线程 applyAnimatedStyle',
    )

    instance.data.headerOffsetMode = 'collapse'
    instance.data.headerHeight = 64
    instance.data.headerCollapsed = true
    instance._syncConfig()
    assert.equal(instance._sharedHeaderCollapsedOffset.value, -64, 'Easing 桩缺失时安全回落到直接赋值')
    // 收起期间 headerHeight 动态变化：位移跟随新的高度。
    instance.data.headerHeight = 80
    instance._syncConfig()
    assert.equal(instance._sharedHeaderCollapsedOffset.value, -80, '收起态顶部区高度变化后位移同步更新')
    instance.data.headerCollapsed = false
    instance._syncConfig()
    assert.equal(instance._sharedHeaderCollapsedOffset.value, 0)
    assert.equal(instance._sharedHeaderMode, undefined, 'follow 模式已删除，不再注入模式 SharedValue')
    assert.ok(worklet.instance._sharedHeaderCollapsedOffset)
  })
})

test('MotionScroll：wx.worklet 缺失与自定义 snapEasing 双端一致', () => {
  const fallback = loadNative('motion-scroll', false)
  fallback.setDataCalls.length = 0
  // 仅 headerHeight 变化才刷新 leading/content 样式，其它属性触发不重复跨线程 setData。
  fallback.instance.data.disabled = true
  fallback.instance._syncConfig()
  assert.equal(fallback.setDataCalls.some((call) => '_leadingStyle' in call), false, 'headerHeight 未变不重复写 leading 样式')
  fallback.instance.data.headerHeight = 64
  fallback.instance._syncConfig()
  assert.equal(fallback.setDataCalls.at(-1)._leadingStyle, 'top: 64px;')
  fallback.setDataCalls.length = 0
  fallback.instance.data.disabled = false
  fallback.instance._syncConfig()
  assert.equal(fallback.setDataCalls.some((call) => '_leadingStyle' in call), false, 'headerHeight 不变不重复 setData')

  const previousWx = globalThis.wx
  globalThis.wx = {}
  try {
    assert.deepEqual(fallback.instance._timingOptions(320), { duration: 320 }, 'wx 存在但 wx.worklet 缺失时不抛错')
  } finally {
    globalThis.wx = previousWx
  }

  withWorklet((wx) => {
    const bezierCalls = []
    wx.worklet.Easing = { bezier: (...args) => { bezierCalls.push(args); return { args } } }
    const scroll = loadNative('motion-scroll', true)
    scroll.instance.data.snapEasing = 'cubic-bezier(0.1, 0.2, 0.3, 0.4)'
    scroll.instance.data.overscrollTopMax = 100
    scroll.instance._syncConfig()
    assert.deepEqual(scroll.instance._cfg.snapBezier, [0.1, 0.2, 0.3, 0.4])
    assert.equal(scroll.instance._sharedCfg.value.snapEasing, 'cubic-bezier(0.1, 0.2, 0.3, 0.4)')
    assert.deepEqual(scroll.instance._timingOptions(120).easing, { args: [0.1, 0.2, 0.3, 0.4] })
    scroll.instance.onDragWorklet({ state: 1 })
    scroll.instance.onDragWorklet({ state: 2, deltaY: 30 })
    scroll.instance.onDragWorklet({ state: 3 })
    assert.deepEqual(bezierCalls.at(-1), [0.1, 0.2, 0.3, 0.4], 'Worklet 停驻消费同一组解析后的缓动数值')
  })
})

test('滚动渐显通道：清单 / WXML 分层结构 / React 槽位与事件包装齐全', () => {
  const scrollComponent = manifest.COMPONENTS.find((item) => item.name === 'motion-scroll')
  for (const prop of [
    'header-overlay', 'header-fade-enabled', 'header-fade-start', 'header-fade-end',
    'header-fade-mode', 'header-bg-color', 'header-border-color', 'scroll-mode',
  ]) {
    assert.ok(scrollComponent.props.includes(prop), `清单缺 ${prop}`)
  }
  assert.ok(scrollComponent.events.includes('onHeaderstatechange'), '清单缺 onHeaderstatechange')
  assert.ok(scrollComponent.slots.includes('header-base'))
  assert.ok(scrollComponent.slots.includes('header-scrolled'))
  const wrapper = read('src/motion-scroll/index.tsx')
  assert.match(wrapper, /createElement\(Slot, \{ name: 'header-base' \}, headerBase\)/)
  assert.match(wrapper, /createElement\(Slot, \{ name: 'header-scrolled' \}, headerScrolled\)/)
  assert.match(wrapper, /onHeaderstatechange/)
  const wxml = nativeRead('components/motion-scroll/index.wxml')
  assert.match(wxml, /class="mptk-motion-scroll__header-fade-box"/)
  assert.match(wxml, /id="mptk-header-bg" class="mptk-motion-scroll__header-bg" style="\{\{_headerBgStyle\}\}"/)
  assert.match(wxml, /id="mptk-header-base" class="mptk-motion-scroll__header-layer \{\{_headerBaseHit \? '' : 'mptk-motion-scroll__passive'\}\}" style="\{\{_headerBaseStyle\}\}"/)
  assert.match(wxml, /id="mptk-header-scrolled" class="mptk-motion-scroll__header-layer mptk-motion-scroll__header-layer--overlay \{\{_headerScrolledHit \? '' : 'mptk-motion-scroll__passive'\}\}" style="\{\{_headerScrolledStyle\}\}"/)
  assert.match(wxml, /<slot name="header-base" \/>/)
  assert.match(wxml, /<slot name="header-scrolled" \/>/)
  assert.match(wxml, /<\/view>\s*<slot name="header" \/>/, 'header 槽在 fade-box 下方正常文档流')
  const wxss = nativeRead('shared/motion-scroll.wxss')
  assert.match(wxss, /\.mptk-motion-scroll__header-fade-box\s*\{[^}]*position:\s*relative/)
  assert.match(wxss, /\.mptk-motion-scroll__header-bg\s*\{[^}]*background-color:\s*var\(--mptk-surface-1\)/)
  assert.match(wxss, /\.mptk-motion-scroll__header-bg\s*\{[^}]*pointer-events:\s*none/)
  assert.match(wxss, /\.mptk-motion-scroll__header-bg\s*\{[^}]*z-index:\s*0/)
  assert.match(wxss, /\.mptk-motion-scroll__header-layer\s*\{[^}]*position:\s*relative/)
  assert.match(wxss, /\.mptk-motion-scroll__header-layer--overlay\s*\{[^}]*position:\s*absolute/)
  assert.match(wxml, /id="mptk-header-base"[^>]*bindtap="onHeaderLayerTap"/)
  assert.match(wxml, /id="mptk-header-scrolled"[^>]*bindtap="onHeaderLayerTap"/)
  for (const name of ['motion-scroll-custom', 'motion-scroll-custom-fallback']) {
    const customWxml = nativeRead(`components/${name}/index.wxml`)
    assert.match(customWxml, /id="mptk-header-base"[^>]*bindtap="onHeaderLayerTap"/, `${name} 缺 base tap 绑定`)
    assert.match(customWxml, /id="mptk-header-scrolled"[^>]*bindtap="onHeaderLayerTap"/, `${name} 缺 scrolled tap 绑定`)
  }
  const generated = read('demo/dist/base.wxml')
  assert.match(generated, /bindheaderstatechange="eh"/, 'base.wxml 触发事件绑定缺失')
  assert.match(generated, /bindheadertap="eh"/, 'base.wxml headertap 事件绑定缺失')

  // onHeaderLayerTap：仅 scrollFade 开启且点击确实落在原生壳自身（target.id === currentTarget.id）时派发，
  // 点到 slot 内子节点（如按钮 / 返回键 / 标题）绝不触发、不与 NavBar 双计。
  const tapProbe = loadNative('motion-scroll', false)
  tapProbe.instance.data.headerFadeEnabled = false
  tapProbe.instance._syncConfig()
  tapProbe.instance.onHeaderLayerTap({ target: { id: 'mptk-header-scrolled' }, currentTarget: { id: 'mptk-header-scrolled' } })
  assert.equal(tapProbe.events.filter((item) => item.name === 'headertap').length, 0, '非 scrollFade 不派发 headertap')
  tapProbe.instance.data.headerFadeEnabled = true
  tapProbe.instance._syncConfig()
  tapProbe.instance.onHeaderLayerTap({ target: { id: '_n_child' }, currentTarget: { id: 'mptk-header-scrolled' } })
  assert.equal(tapProbe.events.filter((item) => item.name === 'headertap').length, 0, '槽内子节点点击不派发 headertap')
  tapProbe.instance.onHeaderLayerTap({ target: { id: 'mptk-header-scrolled' }, currentTarget: { id: 'mptk-header-base' } })
  assert.equal(tapProbe.events.filter((item) => item.name === 'headertap').length, 0, '冒泡不重复派发 headertap')
  tapProbe.instance.onHeaderLayerTap({ target: { id: 'mptk-header-scrolled' }, currentTarget: { id: 'mptk-header-scrolled' } })
  tapProbe.instance.onHeaderLayerTap({ target: { id: 'mptk-header-base' }, currentTarget: { id: 'mptk-header-base' } })
  assert.deepEqual(
    tapProbe.events.filter((item) => item.name === 'headertap').map((item) => item.detail),
    [{ layer: 'scrolled' }, { layer: 'base' }],
    '透明穿透原生壳时精确派发一次 headertap',
  )
})

test('MotionScroll WebView 降级：headerOverlay 去掉内容顶距、渐显量化与边沿事件、pointer-events 切换', () => {
  const fallback = loadNative('motion-scroll', false)
  fallback.instance.data.headerOverlay = true
  fallback.instance.data.headerHeight = 64
  fallback.instance._syncConfig()
  assert.equal(fallback.instance.data._leadingStyle, 'top: 0px;', 'overlay 下 leading 锚在 y=0')
  assert.equal(fallback.instance.data._contentStyle, '', 'overlay 下内容不再写 padding-top')
  // 外层收起与 headerOverlay 正交：collapse 位移仍写 _headerStyle。
  fallback.instance.data.headerOffsetMode = 'collapse'
  fallback.instance.data.headerCollapsed = true
  fallback.instance._syncConfig()
  assert.match(fallback.instance.data._headerStyle, /translate3d\(0px, -64px, 0px\)/)
  fallback.instance.data.headerCollapsed = false
  fallback.instance.data.headerOffsetMode = 'none'
  fallback.instance.data.headerOverlay = true
  fallback.instance.data.headerFadeEnabled = true
  fallback.instance.data.headerFadeStart = 100
  fallback.instance.data.headerFadeEnd = 200
  fallback.instance.data.headerFadeMode = 'overlay'
  fallback.instance.data.headerBgColor = '#ffffff'
  fallback.instance.data.headerBorderColor = 'rgba(0, 0, 0, 0.10)'
  fallback.instance._syncConfig()
  assert.match(fallback.instance.data._headerBgStyle, /background-color: #ffffff/)
  assert.match(fallback.instance.data._headerBgStyle, /opacity: 0/)
  assert.match(fallback.instance.data._headerBgStyle, /border-bottom-color: rgba\(0, 0, 0, 0\.10\)/)
  assert.match(fallback.instance.data._headerBaseStyle, /opacity: 1/)
  assert.match(fallback.instance.data._headerScrolledStyle, /opacity: 0/)
  assert.doesNotMatch(fallback.instance.data._headerBaseStyle, /pointer-events/, 'pointer-events 唯一真源为 class')
  assert.doesNotMatch(fallback.instance.data._headerScrolledStyle, /pointer-events/, 'pointer-events 唯一真源为 class')
  assert.equal(fallback.instance.data._headerBaseHit, true)
  assert.equal(fallback.instance.data._headerScrolledHit, false)

  fallback.events.length = 0
  fallback.setDataCalls.length = 0
  fallback.instance.onScroll({ detail: { scrollTop: 150 } })
  assert.match(fallback.instance.data._headerBgStyle, /opacity: 0\.5/)
  assert.equal(fallback.instance.data._headerBaseStyle, 'opacity: 1;')
  assert.equal(fallback.instance.data._headerScrolledStyle, 'opacity: 0.5;')
  assert.equal(fallback.instance.data._headerBaseHit, true)
  assert.equal(fallback.instance.data._headerScrolledHit, false)
  assert.equal(fallback.events.filter((item) => item.name === 'headerstatechange').length, 0, '未到终点不触发边沿')
  fallback.setDataCalls.length = 0
  fallback.instance.onScroll({ detail: { scrollTop: 151 } })
  assert.equal(fallback.setDataCalls.filter((call) => '_headerBgStyle' in call).length, 0, '变化不足 0.02 不重复 setData')
  fallback.instance.onScroll({ detail: { scrollTop: 200 } })
  assert.match(fallback.instance.data._headerBgStyle, /opacity: 1/)
  assert.equal(fallback.instance.data._headerScrolledStyle, 'opacity: 1;')
  assert.equal(fallback.instance.data._headerScrolledHit, true)
  let edges = fallback.events.filter((item) => item.name === 'headerstatechange')
  assert.deepEqual(edges.map((item) => item.detail), [{ scrolled: true }])
  fallback.instance.onScroll({ detail: { scrollTop: 240 } })
  edges = fallback.events.filter((item) => item.name === 'headerstatechange')
  assert.equal(edges.length, 1, '滚动态内继续滚动不重复触发边沿')
  fallback.instance.onScroll({ detail: { scrollTop: 0 } })
  edges = fallback.events.filter((item) => item.name === 'headerstatechange')
  assert.deepEqual(edges.map((item) => item.detail), [{ scrolled: true }, { scrolled: false }])

  // crossfade：pointer-events 由 _headerBaseHit / _headerScrolledHit class 唯一控制，行内 style 只写 opacity。
  fallback.instance.data.headerFadeMode = 'crossfade'
  fallback.instance._syncConfig()
  fallback.instance.onScroll({ detail: { scrollTop: 125 } })
  assert.equal(fallback.instance.data._headerBaseStyle, 'opacity: 0.75;')
  assert.equal(fallback.instance.data._headerScrolledStyle, 'opacity: 0.25;')
  assert.equal(fallback.instance.data._headerBaseHit, true)
  assert.equal(fallback.instance.data._headerScrolledHit, false)
  fallback.instance.onScroll({ detail: { scrollTop: 175 } })
  assert.equal(fallback.instance.data._headerBaseStyle, 'opacity: 0.25;')
  assert.equal(fallback.instance.data._headerScrolledStyle, 'opacity: 0.75;')
  assert.equal(fallback.instance.data._headerBaseHit, false)
  assert.equal(fallback.instance.data._headerScrolledHit, true)
})

test('MotionScroll Skyline Worklet：SharedValue 驱动三层渐显、边沿 runOnJS 预绑定与 overlay / crossfade 样式', () => {
  withWorklet(() => {
    const boundCallbacks = {}
    const events = []
    const definition = loadDefinition('motion-scroll')
    const instance = {
      renderer: 'skyline',
      data: {
        ...(definition.data || {}),
        ...Object.fromEntries(Object.entries(definition.properties).map(([key, prop]) => [key, prop.value])),
      },
      setData(patch, callback) { Object.assign(this.data, patch); if (typeof callback === 'function') callback() },
      triggerEvent(eventName, detail) { events.push({ name: eventName, detail }) },
      applyAnimatedStyle(selector, callback) { boundCallbacks[selector] = callback },
      createSelectorQuery() {
        const query = { select: () => ({ boundingClientRect: () => query, exec: () => {} }), exec: () => {} }
        return query
      },
      ...definition.methods,
    }
    for (const fn of Object.values(definition.lifetimes)) fn.call(instance)
    instance.data.headerOverlay = true
    instance.data.headerHeight = 64
    instance.data.headerFadeEnabled = true
    instance.data.headerFadeStart = 100
    instance.data.headerFadeEnd = 200
    instance.data.headerFadeMode = 'overlay'
    instance._syncConfig()
    assert.equal(instance.data._contentStyle, '', 'overlay 下内容从 y=0 起排布')
    assert.equal(instance.data._leadingStyle, 'top: 0px;')
    assert.ok(instance._sharedHeaderFade && instance._sharedHeaderScrolled, '渐显进度与边沿状态存 SharedValue')

    instance.onScrollUpdateWorklet({ detail: { scrollTop: 150 } })
    assert.equal(instance._sharedHeaderFade.value, 0.5)
    assert.equal(instance._sharedHeaderScrolled.value, 0)
    assert.deepEqual(boundCallbacks['#mptk-header-bg'](), { opacity: 0.5 })
    assert.deepEqual(boundCallbacks['#mptk-header-base'](), { opacity: 1, pointerEvents: 'auto' })
    assert.deepEqual(boundCallbacks['#mptk-header-scrolled'](), { opacity: 0.5, pointerEvents: 'none' })
    assert.equal(events.filter((item) => item.name === 'headerstatechange').length, 0)

    instance.onScrollUpdateWorklet({ detail: { scrollTop: 200 } })
    assert.equal(instance._sharedHeaderFade.value, 1)
    assert.equal(instance._sharedHeaderScrolled.value, 1)
    assert.deepEqual(
      events.filter((item) => item.name === 'headerstatechange').map((item) => item.detail),
      [{ scrolled: true }],
      '到达终点通过预绑定 runOnJS 触发一次边沿',
    )
    instance.onScrollUpdateWorklet({ detail: { scrollTop: 260 } })
    instance.onScrollUpdateWorklet({ detail: { scrollTop: 0 } })
    assert.deepEqual(
      events.filter((item) => item.name === 'headerstatechange').map((item) => item.detail),
      [{ scrolled: true }, { scrolled: false }],
      '带内与回顶边沿各只翻转一次',
    )

    instance.data.headerFadeMode = 'crossfade'
    instance._syncConfig()
    instance.onScrollUpdateWorklet({ detail: { scrollTop: 175 } })
    assert.deepEqual(boundCallbacks['#mptk-header-base'](), { opacity: 0.25, pointerEvents: 'none' })
    assert.deepEqual(boundCallbacks['#mptk-header-scrolled'](), { opacity: 0.75, pointerEvents: 'auto' })
    assert.deepEqual(events.filter((item) => item.name === 'headerstatechange').at(-1).detail, { scrolled: false }, '未达终点仍是未滚动边沿')

    // 非渐显场景：bg 与 scrolled 隐藏、base 保持可见，不占布局。
    instance.data.headerFadeEnabled = false
    instance._syncConfig()
    assert.deepEqual(boundCallbacks['#mptk-header-bg'](), { opacity: 0 })
    assert.deepEqual(boundCallbacks['#mptk-header-base'](), { opacity: 1, pointerEvents: 'auto' })
    assert.deepEqual(boundCallbacks['#mptk-header-scrolled'](), { opacity: 0, pointerEvents: 'none' })
    assert.match(instance.data._headerBgStyle, /opacity: 0/)
  })
})

test('MotionScroll 渐显刷新：_scrollToTop 归零与 _syncConfig 改阈值后状态同步、边沿回调与 pointer 兜底 class', () => {
  // WebView 降级
  const fallback = loadNative('motion-scroll', false)
  fallback.instance.data.headerOverlay = true
  fallback.instance.data.headerFadeEnabled = true
  fallback.instance.data.headerFadeStart = 100
  fallback.instance.data.headerFadeEnd = 200
  fallback.instance.data.headerFadeMode = 'overlay'
  fallback.instance.data.headerBgColor = '#ffffff'
  fallback.instance._syncConfig()
  fallback.instance.onScroll({ detail: { scrollTop: 200 } })
  assert.match(fallback.instance.data._headerBgStyle, /opacity: 1/)
  assert.equal(fallback.instance.data._headerScrolledHit, true)
  assert.equal(fallback.instance.data._headerBaseHit, true, 'overlay 下 base 层始终可点')
  let edges = fallback.events.filter((item) => item.name === 'headerstatechange')
  assert.deepEqual(edges.map((item) => item.detail), [{ scrolled: true }])

  fallback.events.length = 0
  fallback.instance._scrollToTop()
  assert.match(fallback.instance.data._headerBgStyle, /opacity: 1/, '动画回顶途中不抢先归零头部，交给滚动事件驱动')
  fallback.instance.onScroll({ detail: { scrollTop: 0 } })
  assert.match(fallback.instance.data._headerBgStyle, /opacity: 0/)
  assert.equal(fallback.instance.data._headerScrolledStyle, 'opacity: 0;')
  assert.doesNotMatch(fallback.instance.data._headerScrolledStyle, /pointer-events/, '回顶后 scrolled 行内不写 pointer-events')
  assert.equal(fallback.instance.data._headerScrolledHit, false, '回顶后 scrolled 层 class 兜底关点击')
  assert.equal(fallback.instance.data._headerBaseHit, true)
  edges = fallback.events.filter((item) => item.name === 'headerstatechange')
  assert.deepEqual(edges.map((item) => item.detail), [{ scrolled: false }], '程序回顶也要派发边沿 false')

  fallback.instance.onScroll({ detail: { scrollTop: 220 } })
  fallback.events.length = 0
  fallback.instance.data.headerFadeStart = 200
  fallback.instance.data.headerFadeEnd = 300
  fallback.instance._syncConfig()
  assert.match(fallback.instance.data._headerBgStyle, /opacity: 0\.2/, '改阈值后按当前 scrollTop 重算进度')
  assert.equal(fallback.instance.data._headerScrolledHit, false)
  edges = fallback.events.filter((item) => item.name === 'headerstatechange')
  assert.deepEqual(edges.map((item) => item.detail), [{ scrolled: false }], '阈值变化触发边沿翻转')

  // Skyline Worklet
  withWorklet(() => {
    const worklet = loadNative('motion-scroll', true)
    const { instance, events } = worklet
    instance.data.headerOverlay = true
    instance.data.headerFadeEnabled = true
    instance.data.headerFadeStart = 100
    instance.data.headerFadeEnd = 200
    instance.data.headerFadeMode = 'overlay'
    instance._syncConfig()
    instance.onScrollUpdateWorklet({ detail: { scrollTop: 200 } })
    assert.equal(instance._sharedHeaderFade.value, 1)
    assert.equal(instance._sharedHeaderScrolled.value, 1)
    assert.equal(instance.data._headerScrolledHit, true)
    assert.deepEqual(events.filter((item) => item.name === 'headerstatechange').map((item) => item.detail), [{ scrolled: true }])

    events.length = 0
    instance._scrollToTop()
    assert.equal(instance._sharedHeaderFade.value, 1, '动画回顶途中不抢先清 SharedValue 进度')
    instance.onScrollUpdateWorklet({ detail: { scrollTop: 0 } })
    assert.equal(instance._sharedHeaderFade.value, 0, '滚动事件归零同步清空进度')
    assert.equal(instance._sharedHeaderScrolled.value, 0)
    assert.equal(instance.data._headerScrolledHit, false, '回顶 pointer 兜底 class')
    assert.deepEqual(events.filter((item) => item.name === 'headerstatechange').map((item) => item.detail), [{ scrolled: false }])

    instance.onScrollUpdateWorklet({ detail: { scrollTop: 120 } })
    events.length = 0
    instance.data.headerFadeStart = 100
    instance.data.headerFadeEnd = 150
    instance._syncConfig()
    assert.equal(instance._sharedHeaderFade.value, 0.4, '改阈值后按共享 scrollTop 重算')
    assert.equal(instance._sharedHeaderScrolled.value, 0)
    instance.data.headerFadeEnd = 110
    instance._syncConfig()
    assert.equal(instance._sharedHeaderFade.value, 1)
    assert.equal(instance._sharedHeaderScrolled.value, 1)
    assert.deepEqual(events.filter((item) => item.name === 'headerstatechange').map((item) => item.detail), [{ scrolled: true }], '阈值跨越派发边沿 true')

    instance.data.headerFadeMode = 'crossfade'
    instance.data.headerFadeEnd = 200
    instance._syncConfig()
    instance.onScrollUpdateWorklet({ detail: { scrollTop: 175 } })
    assert.equal(instance.data._headerBaseHit, false, 'crossfade 过半后 JS class 关掉 base 点击')
    assert.equal(instance.data._headerScrolledHit, true, 'crossfade 过半后 scrolled 层 class 放开点击')
  })
})


test('软上限橡胶阻尼：阈值内 1:1 跟手，越界渐进永不死撞，回拉单调归零且双端同源', () => {
  const options = { min: 0, max: 300, damping: 1, softMax: 100 }
  let forward = 0
  for (let i = 0; i < 10; i += 1) forward = core.stepTrack(forward, 10, options).value
  assert.equal(forward, 100, '软上限内严格 1:1 跟手')

  const beyond = core.stepTrack(forward, 60, options).value
  assert.ok(beyond > 100 && beyond < 300, '越界后继续跟手但受阻尼，不硬停在软上限')
  const firstStep = beyond - forward
  const second = core.stepTrack(beyond, 60, options).value
  assert.ok(second > beyond, '越拉越深仍保持单调递增')
  assert.ok(second - beyond < firstStep, '越界后阻力递增（增量递减）')

  let deep = second
  for (let i = 0; i < 200; i += 1) deep = core.stepTrack(deep, 500, options).value
  assert.ok(deep > second && deep < 300, '物理上限永不硬撞死，渐近逼近但严格小于 max')

  let back = deep
  let prev = deep
  while (back > 0) {
    back = core.stepTrack(back, -10, options).value
    assert.ok(back <= prev, '回拉单调不增')
    prev = back
  }
  assert.equal(back, 0, '回拉精确归零交还 scroll-view')
  assert.equal(core.stepTrack(0, -10, options).value, 0, '负向保持下限夹取')

  for (const [current, delta] of [[0, 30], [80, 60], [200, -70], [299, 10]]) {
    const native = core.stepTrack(current, delta, options)
    const ts = motion.stepTrack(current, delta, options)
    assert.equal(native.value, ts.value, `双端同公式 current=${current} delta=${delta}`)
  }
  assert.equal(core.softClamp(90, 0, 300, undefined), 90, '不传 softMax 退化为线性')
  assert.equal(core.softClamp(500, 0, 300, undefined), 300, '不传 softMax 仍硬夹')
})

test('回退 WebView 软上限：onTouchMove 与 Worklet 使用同一橡胶公式', () => {
  const fallback = loadNative('motion-scroll', false)
  fallback.instance.data.overscrollTopMax = 300
  fallback.instance.data.softMax = 100
  fallback.instance._syncConfig()
  fallback.instance.onTouchStart({ changedTouches: [{ clientY: 100 }] })
  fallback.instance.onTouchMove({ changedTouches: [{ clientY: 200 }] })
  assert.equal(fallback.instance._offset, 100, '软上限内 1:1')
  fallback.instance.onTouchMove({ changedTouches: [{ clientY: 320 }] })
  const expected = core.stepTrack(100, 120, { min: -0, max: 300, softMax: 100, damping: 1 }).value
  assert.equal(fallback.instance._offset, expected, '越界与 core 同公式')
  assert.ok(fallback.instance._offset > 100 && fallback.instance._offset < 300)

  withWorklet(() => {
    const scroll = loadNative('motion-scroll', true)
    scroll.instance.data.overscrollTopMax = 300
    scroll.instance.data.softMax = 100
    scroll.instance._syncConfig()
    scroll.instance.onDragWorklet({ state: 1 })
    for (let i = 0; i < 10; i += 1) scroll.instance.onDragWorklet({ state: 2, deltaY: 10 })
    assert.equal(scroll.instance._sharedOffset.value, 100)
    scroll.instance.onDragWorklet({ state: 2, deltaY: 120 })
    assert.equal(scroll.instance._sharedOffset.value, expected, 'Skyline Worklet 与 WebView 同公式')
  })
})

test('软上限步长无关与回拉单调：反解原始行程后单次压缩，慢拉不卡死不倒退', () => {
  const pure = { min: 0, max: 240, damping: 1, softMax: 45 }
  const drag = (step, count) => {
    let value = 0
    for (let i = 0; i < count; i += 1) value = core.stepTrack(value, step, pure).value
    return value
  }
  const slow = drag(4, 60)
  const fast = drag(20, 12)
  assert.ok(slow > 45 && slow < 240, '240px 行程越过软上限并受阻尼')
  assert.ok(Math.abs(slow - fast) < 1e-6, '同总位移不同步长终值一致（步长无关）')
  assert.ok(Math.abs(core.softUnclamp(core.softClamp(180, 0, 240, 45), 0, 240, 45) - 180) < 1e-6, 'softUnclamp 与 softClamp 互逆')

  let ts = 0
  for (let i = 0; i < 60; i += 1) ts = motion.stepTrack(ts, 4, pure).value
  assert.ok(Math.abs(ts - slow) < 1e-6, 'TS stepTrack 与 core 同结果')

  let decel = slow
  for (let i = 0; i < 20; i += 1) {
    const next = core.stepTrack(decel, 1, pure).value
    assert.ok(next > decel, `慢拉继续加深必须严格递增（第 ${String(i)} 帧）`)
    decel = next
  }

  const sf = { min: 0, max: 750, damping: 1, softMax: 202 }
  let deep = 0
  for (let i = 0; i < 200; i += 1) deep = core.stepTrack(deep, 4, sf).value
  assert.ok(deep > 247 && deep < 750, '二楼慢拉 800px 远超旧卡死值且渐近逼近上限')
  assert.ok(Math.abs(deep - core.softClamp(800, 0, 750, 202)) < 1e-6, '二楼慢拉终值与一次拉到 800px 一致')

  let back = deep
  while (back > 0) {
    const next = core.stepTrack(back, -10, sf).value
    assert.ok(next <= back, '回拉单调不增')
    back = next
  }
  assert.equal(back, 0, '回拉精确归零')
})

test('软上限 WebView / Worklet 步长无关：4px/帧 × 60 与 core 终值一致', () => {
  const options = { min: 0, max: 240, damping: 1, softMax: 45 }
  let expected = 0
  for (let i = 0; i < 60; i += 1) expected = core.stepTrack(expected, 4, options).value

  const fallback = loadNative('motion-scroll', false)
  fallback.instance.data.overscrollTopMax = 240
  fallback.instance.data.softMax = 45
  fallback.instance._syncConfig()
  fallback.instance.onTouchStart({ changedTouches: [{ clientY: 100 }] })
  for (let i = 1; i <= 60; i += 1) {
    fallback.instance.onTouchMove({ changedTouches: [{ clientY: 100 + i * 4 }] })
  }
  assert.ok(Math.abs(fallback.instance._offset - expected) < 1e-9, 'WebView 慢拉终值与 core 一致且不卡死')

  withWorklet(() => {
    const scroll = loadNative('motion-scroll', true)
    scroll.instance.data.overscrollTopMax = 240
    scroll.instance.data.softMax = 45
    scroll.instance._syncConfig()
    scroll.instance.onDragWorklet({ state: 1 })
    for (let i = 0; i < 60; i += 1) scroll.instance.onDragWorklet({ state: 2, deltaY: 4 })
    assert.ok(Math.abs(scroll.instance._sharedOffset.value - expected) < 1e-9, 'Skyline Worklet 慢拉终值与 core 一致且不卡死')
  })
})

test('MotionScroll backdrop 样式：支持 top-anchored 渐变 + background-size + 末色兜底', () => {
  const fallback = loadNative('motion-scroll', false)
  fallback.instance.data.backdropBackground = 'linear-gradient(180deg, #111111 0%, #222222 100%)'
  fallback.instance.data.backdropBackgroundSize = '100% 59px'
  fallback.instance.data.backdropFallbackColor = '#222222'
  fallback.instance._syncBackdropStyle()
  const style = fallback.instance.data._backdropStyle
  assert.match(style, /background-image: linear-gradient\(180deg, #111111 0%, #222222 100%\)/)
  assert.match(style, /background-repeat: no-repeat/)
  assert.match(style, /background-position: center top/)
  assert.match(style, /background-size: 100% 59px/)
  assert.match(style, /background-color: #222222/)
  fallback.instance.data.backdropBackground = 'var(--mptk-surface-base)'
  fallback.instance.data.backdropBackgroundSize = ''
  fallback.instance.data.backdropFallbackColor = ''
  fallback.instance._syncBackdropStyle()
  assert.equal(fallback.instance.data._backdropStyle, 'background-color: var(--mptk-surface-base);')
})
