// 宿主注入自定义图标库：配置校验、CSS 解析与生成、插件虚拟模块与样式注入。
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import test from 'node:test'
import { toCanonicalIR } from '../scripts/lib/kit-config-shape.mjs'
import { loadHostIcons, renderHostIconCss, renderHostIconRegistry, validateHostPacks } from '../scripts/lib/icons-host.mjs'
import { iconPacks } from '../dist/icon/registry-all.js'

const root = path.resolve(new URL('..', import.meta.url).pathname)
const builtinIds = new Set(Object.keys(iconPacks))

const LEGACY_CSS = `@font-face {
  font-family: 'iconfont-zuche';
  src: url('//at.alicdn.com/t/c/font_4685078_xxx.woff2') format('woff2');
}
.iconfont-zuche {
  font-family: 'iconfont-zuche' !important;
  font-size: 16px;
  -webkit-font-smoothing: antialiased;
}
.icon-zuche-jiudian:before { content: "\\e6a8"; }
.icon-zuche-logo:before { content: "\\e6a9"; }
.icon-zuche-logo-dark:before { content: "\\e6aa"; }
`

const COLORED_CSS = `@font-face {
  font-family: "iconfont-common-c";
  src: url('https://example.com/iconfont-common-c.woff2');
  /* Color fonts */
}
.iconfont-common-c { font-family: "iconfont-common-c" !important; font-size: 16px; }
.icon-c-pinglun:before { content: "\\e701"; }
`

const pack = (overrides = {}) => ({
  id: 'zuche.base',
  source: 'https://at.alicdn.com/t/c/font_4685078_xxx.css',
  prefix: 'icon-zuche-',
  ...overrides,
})

test('icons.packs 形状白名单与类型校验', () => {
  const canonical = toCanonicalIR({ icons: { packs: [pack()] } })
  assert.deepEqual(canonical.icons.packs, [pack()])
  assert.throws(() => toCanonicalIR({ icons: { pack: [] } }), /未识别的键：icons\.pack/)
  assert.throws(() => toCanonicalIR({ icons: { packs: {} } }), /icons\.packs 必须是数组/)
  assert.throws(() => toCanonicalIR({ icons: { packs: [pack({ prefix: 1 })] } }), /icons\.packs\[0\]\.prefix 必须是字符串/)
})

test('宿主图标库配置拒绝非法 id、重名、非法 source 与 prefix', () => {
  assert.deepEqual(validateHostPacks([pack()], builtinIds), [pack()])
  assert.deepEqual(validateHostPacks([pack({ source: '//at.alicdn.com/t/c/font_4685078_xxx.css' })], builtinIds), [
    pack({ source: '//at.alicdn.com/t/c/font_4685078_xxx.css' }),
  ])
  assert.throws(() => validateHostPacks([pack({ id: 'base' })], builtinIds), /非法 id/)
  assert.throws(() => validateHostPacks([pack(), pack()], builtinIds), /重复 id/)
  assert.throws(() => validateHostPacks([pack({ id: 'common.base' })], builtinIds), /与内置图标库重名/)
  assert.throws(() => validateHostPacks([pack({ id: 'zuche.base.social' })], builtinIds), /第三段只允许 color/)
  assert.throws(() => validateHostPacks([pack({ source: 'http://example.com/a.css' })], builtinIds), /source 非法/)
  assert.throws(() => validateHostPacks([pack({ source: './a.png' })], builtinIds), /source 非法/)
  assert.throws(() => validateHostPacks([pack({ prefix: 'icon-zuche' })], builtinIds), /prefix 非法/)
  assert.throws(() => validateHostPacks([pack({ extra: 1 })], builtinIds), /未识别字段/)
})

test('旧 iconfont CSS 解析：prefix 可与基础类不同，剥固定字号并识别变体与彩色', async () => {
  const loaded = await loadHostIcons([pack(), pack({
    id: 'zuche.common.color',
    source: './src/icons/icon-common.css',
    prefix: 'icon-c-',
  })], {
    root: '/host',
    builtinIds,
    fetchText: async (item) => item.id === 'zuche.base' ? LEGACY_CSS : COLORED_CSS,
  })
  assert.equal(loaded.length, 2)
  assert.equal(loaded[0].baseClass, 'iconfont-zuche')
  assert.equal(loaded[0].prefix, 'icon-zuche-')
  assert.deepEqual(loaded[0].iconNames, ['jiudian', 'logo'])
  assert.deepEqual(loaded[0].classNames, ['jiudian', 'logo', 'logo-dark'])
  assert.equal(loaded[0].colored, false)
  assert.equal(loaded[1].colored, true)
  assert.deepEqual(loaded[1].iconNames, ['pinglun'])

  const css = renderHostIconCss(loaded)
  assert.match(css, /@font-face/)
  assert.match(css, /\.icon-zuche-jiudian::before/)
  assert.match(css, /url\('https:\/\/at\.alicdn\.com/)
  assert.doesNotMatch(css, /font-size:\s*16px/, '固定字号必须剥掉')
  assert.doesNotMatch(css, /font-smoothing/, 'Skyline 不支持的字号平滑属性必须剥掉')
  assert.doesNotMatch(css, /\dpx\b/, '注入层不能残留 px')

  const registry = await import(`data:text/javascript,${encodeURIComponent(renderHostIconRegistry(loaded))}`)
  assert.deepEqual(registry.hostIconPacks['zuche.base'], { baseClass: 'iconfont-zuche', prefix: 'icon-zuche-' })
  // 虚拟模块与内置表合并后，iconClass 的既有逻辑即可解析宿主图标，不跨库回落。
  const mergedPacks = { ...iconPacks, ...registry.hostIconPacks }
  const mergedClasses = { ...registry.hostIconClassNamesByPack }
  const resolve = (name) => {
    const cut = name.indexOf(':')
    const id = name.slice(0, cut)
    const entry = mergedPacks[id]
    if (!entry || !(mergedClasses[id] ?? []).includes(name.slice(cut + 1))) return ''
    return [entry.baseClass, entry.prefix + name.slice(cut + 1)].join(' ')
  }
  assert.equal(resolve('zuche.base:jiudian'), 'iconfont-zuche icon-zuche-jiudian')
  assert.equal(resolve('zuche.base:logo-dark'), 'iconfont-zuche icon-zuche-logo-dark')
  assert.equal(resolve('zuche.base:missing'), '')
  assert.equal(resolve('zuche.common.color:pinglun'), 'iconfont-common-c icon-c-pinglun')
})

test('基础类最后一条声明无分号时也能剥掉固定字号，content 也兼容单引号', async () => {
  const css = "@font-face{font-family:'f';src:url('https://x/a.woff2')}.f{font-family:'f'!important;font-size:16px}.f-home:before{content:'\\e6a8'}"
  const [loaded] = await loadHostIcons([pack({ prefix: 'f-' })], {
    root: '/host',
    builtinIds,
    fetchText: async () => css,
  })
  assert.deepEqual(loaded.iconNames, ['home'])
  assert.doesNotMatch(renderHostIconCss([loaded]), /font-size/)
})

test('协议相对 source 自动补 https: 拉取', async () => {
  const original = globalThis.fetch
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(url)
    return { ok: true, text: async () => LEGACY_CSS }
  }
  try {
    const [loaded] = await loadHostIcons([pack({ source: '//at.alicdn.com/t/c/font_4685078_xxx.css' })], {
      root: '/host',
      builtinIds,
    })
    assert.deepEqual(urls, ['https://at.alicdn.com/t/c/font_4685078_xxx.css'])
    assert.equal(loaded.baseClass, 'iconfont-zuche')
  } finally {
    globalThis.fetch = original
  }
})

test('生成期校验失败与拉取失败都有明确报错', async () => {
  await assert.rejects(
    () => loadHostIcons([pack()], { root: '/host', builtinIds, fetchText: async () => 'body{}' }),
    /没有 @font-face/,
  )
  await assert.rejects(
    () => loadHostIcons([pack({ prefix: 'wrong-' })], { root: '/host', builtinIds, fetchText: async () => LEGACY_CSS }),
    /图标类前缀/,
  )
  await assert.rejects(
    () => loadHostIcons([pack({ id: 'zuche.base.color' })], { root: '/host', builtinIds, fetchText: async () => LEGACY_CSS }),
    /彩色标记不符/,
  )
  await assert.rejects(
    () => loadHostIcons([pack({ source: './missing.css' })], { root: '/host', builtinIds }),
    /本地 CSS 读取失败/,
  )
})

test('宿主构建链：--print 产出注册表与样式，插件注入虚拟模块和 app-origin', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-icons-host-'))
  try {
    mkdirSync(path.join(dir, 'src/icons'), { recursive: true })
    writeFileSync(path.join(dir, 'src/icons/icon-zuche.css'), LEGACY_CSS)
    writeFileSync(path.join(dir, 'kit.config.mjs'), `export default {
  icons: {
    packs: [
      { id: 'zuche.base', source: './src/icons/icon-zuche.css', prefix: 'icon-zuche-' },
    ],
  },
}
`)
    const cli = path.join(root, 'scripts/gen-kit-config.mjs')
    const result = spawnSync(process.execPath, [
      cli, '--host', '--print', '--root', dir,
      '--config', path.join(dir, 'kit.config.mjs'),
      '--defaults', path.join(root, 'kit.config.mjs'),
    ], { cwd: dir, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    const assets = JSON.parse(result.stdout)
    assert.match(assets.hostIcons.js, /"zuche\.base":\s*\{"baseClass":"iconfont-zuche","prefix":"icon-zuche-"\}/)
    assert.match(assets.hostIcons.css, /icon-zuche-jiudian::before/)
    assert.deepEqual(assets.hostIcons.files, [path.join(dir, 'src/icons/icon-zuche.css')])

    const plugin = createRequire(import.meta.url)(path.join(root, 'dist/plugin/index.cjs'))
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
    const id = virtual.resolveId('mp-taro-kit/icon/host-packs', '/x/app.js')
    assert.ok(id, '插件未接管宿主图标虚拟模块')
    assert.match(virtual.load(id), /hostIconPacks/)
    const emit = vitePlugins.find((item) => item.name === 'mptk-kit-config:emit')
    const bundle = { 'app-origin.wxss': { type: 'asset', source: '.orig{}' } }
    emit.generateBundle.call({ emitFile() {} }, {}, bundle)
    const css = String(bundle['app-origin.wxss'].source)
    assert.match(css, /\.iconfont-zuche\s*\{/, '宿主图标样式必须注入 app-origin')
    assert.match(css, /\.icon-zuche-jiudian::before/)
    assert.doesNotMatch(css, /\dpx\b/, '注入层不许残留 px')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('插件按配置与本地图标 CSS 指纹去重，同一次构建只生成一次', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mptk-icons-dedupe-'))
  const req = createRequire(import.meta.url)
  const childProcess = req('node:child_process')
  const original = childProcess.spawnSync
  const pluginPath = path.join(root, 'dist/plugin/index.cjs')
  let calls = 0
  childProcess.spawnSync = (...args) => {
    calls += 1
    return original(...args)
  }
  delete req.cache[req.resolve(pluginPath)]
  try {
    mkdirSync(path.join(dir, 'src/icons'), { recursive: true })
    writeFileSync(path.join(dir, 'src/icons/icon-zuche.css'), LEGACY_CSS)
    const configFile = path.join(dir, 'kit.config.mjs')
    const configOf = (id) => `export default {
  icons: { packs: [{ id: '${id}', source: './src/icons/icon-zuche.css', prefix: 'icon-zuche-' }] },
}
`
    writeFileSync(configFile, configOf('zuche.base'))
    const plugin = req(pluginPath)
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
    const emit = vitePlugins.find((item) => item.name === 'mptk-kit-config:emit')
    emit.buildStart.call({ addWatchFile() {} })
    assert.equal(calls, 1, 'onBuildStart 与 Vite buildStart 不应重复生成')
    emit.buildStart.call({ addWatchFile() {} })
    assert.equal(calls, 1, '配置与本地 CSS 未变时不应重新拉取')

    writeFileSync(configFile, configOf('zuche.common'))
    emit.watchChange(configFile)
    assert.equal(calls, 2, '配置变更后应重新生成一次')
  } finally {
    childProcess.spawnSync = original
    delete req.cache[req.resolve(pluginPath)]
    rmSync(dir, { recursive: true, force: true })
  }
})
