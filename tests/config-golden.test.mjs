// P0 基线：把当前生成物与公共名注册表冻结成 golden。
// 目的是让后续每一轮结构重构都有「逐字节等价」这把尺子：改写前后产物必须一字不差，
// 任何差异都只能来自显式声明的变更（新增/删除/改值），不能用「大概没变」交差。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { generate, readTokensTemplate, resolveAlias, resolveConfig } from '../scripts/lib/kit-config.mjs'
import { toCanonicalIR } from '../scripts/lib/kit-config-shape.mjs'
import { channelsOf, contrastRatio, relativeLuminance } from '../scripts/lib/derive-color.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { KNOWN_COLOR_VAR_HUES } = await import(pathToFileURL(path.join(root, 'dist/utils/color-roles.js')).href)
const fixtureDir = path.join(root, 'tests/fixtures/config-v1')
const REGISTRY_FILE = 'public-names.json'

const authorTree = (await import(pathToFileURL(path.join(root, 'kit.config.mjs')).href)).default
const overrides = (await import(pathToFileURL(path.join(root, 'demo/kit.config.mjs')).href)).default

/** 有意变更配置时用 `UPDATE_GOLDEN=1` 重铺基线；铺完必须看 git diff 确认只有声明过的差异。 */
const UPDATE = process.env.UPDATE_GOLDEN === '1'

/** 走与构建完全相同的三个入口，产出全部 9 个生成物文本；入参与生产一致，都是作者树。 */
function build(author = authorTree, hostOverrides = overrides) {
  const tokensTemplate = readTokensTemplate(root)
  const lib = generate(author, {}, { mode: 'lib', tokensTemplate })
  const host = generate(author, hostOverrides, { mode: 'host', tokensTemplate, outDir: 'demo/src' })
  const demoAssets = generate(author, hostOverrides, { mode: 'demo-assets', tokensTemplate, outDir: 'demo/src' })
  return { files: { ...lib.files, ...host.files, ...demoAssets.files }, config: lib.config }
}

/** 递归列出 golden 里的生成物相对路径（注册表不是生成物，单独放）。 */
function listGoldens(dir = fixtureDir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) return listGoldens(path.join(dir, entry.name), relative)
    return relative === REGISTRY_FILE ? [] : [relative]
  })
}

/**
 * 公共名注册表：一个名字可能同时出现在明暗两个 mixin（119 个颜色键），
 * 所以值必须按 mixin 分开存，不能压平成一个字符串。
 */
function buildRegistry(config) {
  const registry = {}
  const add = (name, mixin, raw, mode) => {
    let entry = registry[name]
    if (entry === undefined) {
      entry = { mixins: [], valueByMixin: {} }
      registry[name] = entry
    }
    if (!entry.mixins.includes(mixin)) entry.mixins.push(mixin)
    entry.valueByMixin[mixin] = String(resolveAlias(raw, config, mode))
  }
  for (const group of ['base', 'component', 'structure']) {
    for (const [name, raw] of Object.entries(config[group])) {
      // 关键帧百分比只出 Sass 变量（选择器语法不能写 var()），不是公共 CSS 名。
      if (name.startsWith('--mptk-') && !name.startsWith('--mptk-s-kf-')) add(name, 'base', raw, 'light')
    }
  }
  for (const [name, raw] of Object.entries(config.surface)) {
    if (name.startsWith('--mptk-')) add(name, 'surface', raw, 'light')
  }
  for (const [name, raw] of Object.entries(config.light)) {
    if (name.startsWith('--mptk-')) add(name, 'light', raw, 'light')
  }
  for (const [name, raw] of Object.entries(config.dark)) {
    if (name.startsWith('--mptk-')) add(name, 'dark', raw, 'dark')
  }
  return Object.fromEntries(Object.keys(registry).sort().map((name) => {
    const entry = registry[name]
    const valueByMixin = Object.fromEntries(Object.keys(entry.valueByMixin).sort().map(
      (mixin) => [mixin, entry.valueByMixin[mixin]],
    ))
    return [name, { mixins: [...entry.mixins].sort(), valueByMixin }]
  }))
}

test('生成物与 golden 逐字节一致（9 个产物）', () => {
  const { files } = build()
  if (UPDATE) {
    for (const [relative, content] of Object.entries(files)) {
      const target = path.join(fixtureDir, relative)
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, content)
    }
    return
  }
  const goldens = listGoldens().sort()
  assert.deepEqual(Object.keys(files).sort(), goldens, 'golden 清单与实际生成物清单不一致')
  for (const relative of goldens) {
    assert.equal(files[relative], readFileSync(path.join(fixtureDir, relative), 'utf8'), `${relative} 与 golden 不一致`)
  }
})

test('产物入口分层：宿主默认恰好 3 份，演示资产只由 demo-assets 产出', () => {
  const options = { tokensTemplate: readTokensTemplate(root), outDir: 'demo/src' }
  const host = generate(authorTree, overrides, { mode: 'host', ...options }).files
  assert.deepEqual(Object.keys(host).sort(), [
    'demo/src/app-theme.scss',
    'demo/src/kit-config.runtime.generated.ts',
    'demo/src/theme.json',
  ], '宿主默认产物多了不该给的演示资产')
  const demoAssets = generate(authorTree, overrides, { mode: 'demo-assets', ...options }).files
  assert.deepEqual(Object.keys(demoAssets).sort(), [
    'demo/src/kit-config.generated.ts',
    'demo/src/kit-swatches.generated.scss',
  ], '演示资产入口只能产出配置页与色板页两份数据')
})

test('公共名注册表：397 条声明 / 266 个去重名 / 明暗同名 131', () => {
  const { config } = build()
  const registry = buildRegistry(config)
  if (UPDATE) {
    writeFileSync(path.join(fixtureDir, REGISTRY_FILE), `${JSON.stringify(registry, null, 2)}\n`)
    return
  }
  assert.deepEqual(registry, JSON.parse(readFileSync(path.join(fixtureDir, REGISTRY_FILE), 'utf8')))

  const names = Object.keys(registry)
  const count = (mixin) => names.filter((name) => registry[name].mixins.includes(mixin)).length
  /* V7 砍掉 33 个字面量常量 token（--mptk-s-* 一族），base 档声明随之减少。 */
  assert.equal(names.length, 266, '去重公共名数量漂了')
  assert.equal(count('base'), 135, 'base mixin 声明数漂了')
  assert.equal(count('light'), 131, 'light mixin 声明数漂了')
  assert.equal(count('dark'), 131, 'dark mixin 声明数漂了')
  assert.equal(count('base') + count('light') + count('dark'), 397, '声明总数漂了')
  assert.equal(count('surface'), 0, 'surface mixin 不该有自定义属性（页面底色是普通 CSS 属性）')
})

test('变异自检：改一个叶子值必须让产物变化，证明比对不是空转', () => {
  const before = build()
  const mutated = structuredClone(authorTree)
  const target = '--mptk-dur-fast'
  assert.ok(target in mutated.foundation.motion, `变异自检找不到样本键 ${target}`)
  assert.equal(mutated.foundation.motion[target], '.12s')
  mutated.foundation.motion[target] = '.13s'

  const after = build(mutated)
  const changed = Object.keys(before.files).filter((relative) => before.files[relative] !== after.files[relative])
  assert.ok(changed.length > 0, '改了配置但没有任何生成物变化，说明 golden 比对是空转')
  assert.ok(
    changed.some((relative) => relative.endsWith('_tokens.scss')),
    `改动的键没进 _tokens.scss：${changed.join(', ')}`,
  )
  assert.ok(
    changed.every((relative) => relative !== 'demo/src/theme.json'),
    'theme.json 只该随窗口字段变化，普通设计令牌不该动它',
  )
})

test('每个产物都跟着配置走：改对应键，目标产物必须变化', () => {
  const before = build()
  const expectChanged = (label, target, files) => {
    assert.notEqual(files[target], before.files[target], `${label} 改了配置但 ${target} 没变`)
  }
  const mutate = (edit, hostOverrides = overrides) => {
    const tree = structuredClone(authorTree)
    edit(tree)
    return build(tree, hostOverrides).files
  }

  expectChanged(
    '刻度值',
    'src/design/_tokens.scss',
    mutate((tree) => { tree.foundation.radius['--mptk-radius-md'] = '25px' }),
  )
  expectChanged(
    '关键帧停靠点',
    'src/design/_keyframes.scss',
    mutate((tree) => { tree.foundation.internals['--mptk-s-kf-40'] = '45%' }),
  )
  expectChanged(
    '控件默认档',
    'src/design/kit-config.generated.ts',
    mutate((tree) => { tree.runtime.controlSizeDefault = 'lg' }),
  )
  expectChanged(
    'Toast 时长',
    'src/config/kit-config.generated.ts',
    mutate((tree) => { tree.runtime.toast.duration = 9999 }),
  )
  const windowFiles = mutate((tree) => { tree.platform.weapp.window.light.bgColor = '#123456' })
  expectChanged('窗口底色', 'demo/src/theme.json', windowFiles)
  expectChanged('窗口底色', 'demo/src/kit-config.generated.ts', windowFiles)
  expectChanged('窗口底色', 'demo/src/kit-config.runtime.generated.ts', windowFiles)

  const hostOverride = structuredClone(overrides)
  hostOverride.component = { spinner: { geometry: { '--mptk-c-spinner-rotate-dur': '1.2s' } } }
  expectChanged('宿主差异', 'demo/src/app-theme.scss', build(authorTree, hostOverride).files)

  const withProbe = mutate((tree) => {
    tree.semantic.light.role['--mptk-probe-color'] = '#123456'
    tree.semantic.dark.role['--mptk-probe-color'] = '#654321'
  })
  expectChanged('新增颜色键', 'demo/src/kit-swatches.generated.scss', withProbe)
})

/** 列出源码（组件样式 / 逻辑 / 演示站）里的文件；生成物不算「消费方」。 */
function sourceFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist') sourceFiles(full, out)
    } else if (/\.(scss|tsx?)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

test('样式与逻辑里引用的每个 --mptk-* 都能溯源：配置公共名，或组件自己声明', () => {
  const sources = [...sourceFiles(path.join(root, 'src')), ...sourceFiles(path.join(root, 'demo/src'))]
  const declared = new Set()
  const refs = []
  for (const file of sources) {
    const text = readFileSync(file, 'utf8')
    const relative = path.relative(root, file)
    // 声明：SCSS 自定义属性定义、TSX 内联 style 的键；生成物里的定义同样算数。
    for (const hit of text.matchAll(/(--mptk-[a-z0-9-]+)['"]?\s*:/g)) declared.add(hit[1])
    for (const hit of text.matchAll(/var\((--mptk-[a-z0-9-]+)/g)) refs.push({ name: hit[1], relative })
  }

  const { config } = build()
  const known = new Set([...Object.keys(buildRegistry(config)), ...declared])
  const unknown = new Map()
  const dynamic = []
  for (const { name, relative } of refs) {
    if (known.has(name)) continue
    // `var(--mptk-btn-custom-bg-${mode})` 这类模板拼接：只能校验前缀有归属。
    if (name.endsWith('-')) {
      dynamic.push({ name, relative })
      continue
    }
    if (!unknown.has(name)) unknown.set(name, relative)
  }

  for (const { name, relative } of dynamic) {
    assert.ok(
      [...known].some((candidate) => candidate.startsWith(name)),
      `${relative} 拼出的变量前缀 ${name} 在配置和组件里都没有归属`,
    )
  }
  assert.deepEqual(
    [...unknown],
    [],
    `这些变量既不在配置里、也没人声明，var() 会静默失效：${[...unknown].map(([name, where]) => `${name} (${where})`).join('，')}`,
  )
})

test('实心底上的派生字色：明暗两套都达到配置的最低对比度', () => {
  const { config } = build()
  const min = config.runtime.buttonColor.minTextContrast
  const pairs = []
  // 每个 fg-on-<角色> 都对应 --mptk-<角色>，没有别名特例。
  for (const mode of ['light', 'dark']) {
    for (const [key, value] of Object.entries(config[mode])) {
      // 点名规则：fg-on-<角色> 对 --mptk-<角色>，control-on-<色相> 对 --mptk-<色相>。
      const role = /^--mptk-fg-on-(.+)$/.exec(key)?.[1]
      const hue = /^--mptk-control-on-(.+)$/.exec(key)?.[1]
      const solidKey = role ? `--mptk-${role}` : hue ? `--mptk-${hue}` : null
      if (solidKey !== null && solidKey in config[mode]) pairs.push([mode, key, value, solidKey])
    }
    if ('--mptk-c-tag-fg' in config[mode]) {
      pairs.push([mode, '--mptk-c-tag-fg', config[mode]['--mptk-c-tag-fg'], '--mptk-c-tag-bg'])
    }
  }
  assert.ok(pairs.length >= 20, `派生字色组数偏少：${pairs.length}`)
  for (const [mode, key, ink, solidKey] of pairs) {
    assert.match(
      String(ink),
      /^#[0-9a-f]{6}$/i,
      `${mode} ${key} 必须是构建期算出的 #hex 字面量，别名会掩盖派生产物缺陷`,
    )
    // 派生值已是字面量；保留一层 var() 解引用只为容忍宿主把派生结果写成别名。
    const resolveInk = (raw) => {
      const value = String(resolveAlias(raw, config, mode))
      const alias = /^var\((--mptk-[\w-]+)\)$/.exec(value)
      return alias !== null && alias[1] in config[mode] ? String(config[mode][alias[1]]) : value
    }
    const fg = channelsOf(resolveInk(ink))
    const bg = channelsOf(String(resolveAlias(config[mode][solidKey], config, mode)))
    assert.ok(fg && bg, `${mode} ${key} 或 ${solidKey} 不是可解析的不透明色`)
    const ratio = contrastRatio(fg, bg)
    assert.ok(
      ratio >= min - 0.01,
      `${mode} ${key} 在 ${solidKey} 上只有 ${ratio.toFixed(2)}:1，低于 ${min}:1`,
    )
  }
})

/** 八个色相：主色之外的三档（悬停 / 按下 / 浅底）都必须由主色算出来，不许各写一份。 */
const HUE_NAMES = ['blue', 'green', 'orange', 'red', 'purple', 'cyan', 'pink', 'teal']

test('色相档由主色派生：浅底与主色同通道，悬停 / 按下单向单调', () => {
  const { config } = build()
  for (const mode of ['light', 'dark']) {
    const alpha = mode === 'light' ? '.08' : '.12'
    // 明档越按越暗、暗档越按越亮：方向反了说明派生规则写反，字会糊在底上。
    const darker = mode === 'light'
    for (const hue of HUE_NAMES) {
      const base = channelsOf(String(resolveAlias(config[mode][`--mptk-${hue}`], config, mode)))
      const hover = channelsOf(String(config[mode][`--mptk-${hue}-hover`]))
      const active = channelsOf(String(config[mode][`--mptk-${hue}-active`]))
      assert.ok(base && hover && active, `${mode} ${hue} 的色相档里有没有解析成色值的`)
      const soft = new RegExp(`^rgba\\(${base.join(', ')}, (\\.[\\d]+)\\)$`).exec(
        String(config[mode][`--mptk-${hue}-soft`]),
      )
      assert.ok(
        soft !== null,
        `${mode} ${hue}-soft 必须是主色 ${base.join(',')} 加透明度的结果，实际 ${config[mode][`--mptk-${hue}-soft`]}`,
      )
      assert.equal(soft[1], alpha, `${mode} ${hue}-soft 的透明度漂了`)

      const l = [base, hover, active].map((rgb) => relativeLuminance(rgb))
      const ordered = darker ? l[0] > l[1] && l[1] > l[2] : l[0] < l[1] && l[1] < l[2]
      assert.ok(
        ordered,
        `${mode} ${hue} 的悬停 / 按下没朝${darker ? '暗' : '亮'}单调推进：${l.map((v) => v.toFixed(3)).join(' → ')}`,
      )
    }
  }
})

test('只接受作者树：旧九组形状的配置当场报错，不静默按别的意思生效', () => {
  // 开发期未发布、无接入方，所以不做双读；把 IR 形状当配置传进来必须响亮地失败。
  assert.throws(
    () => toCanonicalIR({ base: {}, light: {}, dark: {} }),
    /未识别的顶层键：base/,
    '旧九组形状被当成了合法配置',
  )
  assert.throws(
    () => toCanonicalIR({ component: {}, runtime: {}, base: { '--mptk-dur': '.2s' } }),
    /未识别的顶层键：base/,
    '宿主差异文件混进旧分组键时必须报错',
  )
  // 嵌套拼错同样不能静默丢：以前只有顶层键校验，foundation/component/runtime/platform 里的错字会被当空气。
  assert.throws(
    () => toCanonicalIR({ foundation: { radus: { '--mptk-radius-md': '13px' } } }),
    /未识别的键：foundation\.radus/,
    'foundation 子组拼错必须报错',
  )
  assert.throws(
    () => toCanonicalIR({ component: { button: { geometri: { '--mptk-c-btn-h-md': '32px' } } } }),
    /未识别的键：component\.button\.geometri/,
    '组件子块拼错必须报错',
  )
  assert.throws(
    () => toCanonicalIR({ runtime: { toast: { tost: { duration: 1000 } } } }),
    /未识别的键：runtime\.toast\.tost/,
    'runtime 子键拼错必须报错',
  )
  assert.throws(
    () => toCanonicalIR({ runtime: { ui: { toast: { duration: 1000 } } } }),
    /未识别的键：runtime\.ui/,
    '旧的 runtime.ui 中间层必须报错，不能再与 runtime.toast 双轨',
  )
  assert.throws(
    () => toCanonicalIR({ platform: { weapp: { windo: {} } } }),
    /未识别的键：platform\.weapp\.windo/,
    'platform 子键拼错必须报错',
  )
  // 三个 IR 组都发进 @mixin base：跨组同名会写出两条 CSS 声明，必须当场拒绝。
  assert.throws(
    () => toCanonicalIR({
      foundation: { radius: { '--mptk-radius-md': '12px' } },
      component: { button: { raw: { '--mptk-radius-md': '13px' } } },
    }),
    /同时发射到 base mixin/,
    '跨组重复公共名必须报错，不能靠 CSS 后者覆盖前者',
  )
  assert.throws(() => toCanonicalIR({ foundation: 'bad' }), /foundation 必须是对象/, '顶层块写错类型不能静默变空')
  assert.throws(() => toCanonicalIR({ semantic: 'bad' }), /semantic 必须是对象/)
  assert.throws(() => toCanonicalIR({ platform: 'bad' }), /platform 必须是对象/)
  assert.throws(() => toCanonicalIR({ foundation: { typography: 'bad' } }), /foundation\.typography 必须是对象/,
    '子块写错类型不能静默丢配置')
  assert.throws(() => toCanonicalIR({ semantic: { light: { role: 'bad' } } }), /semantic\.light\.role 必须是对象/)
  assert.throws(() => toCanonicalIR({ component: { button: { geometry: 'bad' } } }), /component\.button\.geometry 必须是对象/)
  assert.throws(() => toCanonicalIR({ platform: { page: 'bad' } }), /platform\.page 必须是对象/)
})

test('色板项必须是字符串：写成对象要在校验期失败，不能把 [object Object] 写进 CSS', () => {
  const bad = structuredClone(authorTree)
  bad.primitives.light['gray-3'] = { weird: 1 }
  assert.throws(
    () => resolveConfig(bad),
    /primitives\.light\.gray-3 必须是字符串值/,
    '非字符串色板项被放行，产物里会出现 [object Object]',
  )
})

test('runtime 配置成环时构建失败并指出路径，不能栈溢出', () => {
  const bad = structuredClone(authorTree)
  bad.runtime.request.headers = {}
  bad.runtime.request.headers.self = bad.runtime.request.headers
  assert.throws(
    () => generate(bad, {}, { mode: 'host', tokensTemplate: '' }),
    /runtime 配置存在循环引用/,
    '循环引用必须以可读错误失败',
  )
})

test('Switch 五档几何：宽度由高度按 52:32 派生，比例与递增关系都不跑偏', () => {
  const { config } = build()
  const px = (value, what) => {
    const hit = /^(\d+)px$/.exec(String(value))
    assert.ok(hit !== null, `${what} 必须是整数 px，实际 ${value}`)
    return Number(hit[1])
  }
  let previous = 0
  for (const tier of ['xs', 'sm', 'md', 'lg', 'xl']) {
    const h = px(config.component[`--mptk-c-switch-h-${tier}`], `switch-h-${tier}`)
    const w = px(config.component[`--mptk-c-switch-w-${tier}`], `switch-w-${tier}`)
    assert.ok(
      Math.abs(w - h * 1.625) <= 0.5,
      `switch ${tier} 档 ${w}×${h} 偏离 52:32（应是 ${(h * 1.625).toFixed(3)}）`,
    )
    assert.ok(w > previous, `switch 五档宽度没有严格递增：${tier} 档 ${w}px`)
    previous = w
  }
})

test('校验器的负向行为：删掉任一约束都必须让构建失败', () => {
  const bad = (edit) => {
    const tree = structuredClone(authorTree)
    edit(tree)
    return tree
  }
  assert.throws(
    () => resolveConfig(bad((tree) => { delete tree.semantic.dark.role['--mptk-fg'] })),
    /明暗键不同名同数/,
    '明暗键数不一致没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.foundation.radius['--mptk-radius-md'] = '2px' })),
    /radius 档位未严格递增/,
    '圆角档位乱序没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.foundation.radius['--mptk-radius-md'] = '..px' })),
    /radius 档位必须是 px 字面量/,
    '畸形 px 字面量没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.request.timeout = 0 })),
    /runtime\.request\.timeout 必须是 > 0 的数值/,
    '超时 0 没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.request.timeout = Infinity })),
    /runtime\.request\.timeout 必须是 > 0 的数值/,
    '超时 Infinity 没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.toast.visibleToasts = 0 })),
    /visibleToasts 必须是 >= 1 的整数/,
    'Toast 条数 0 没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.dialog.confirm.type = 'fatal' })),
    /runtime\.dialog\.confirm\.type 必须是/,
    '对话框按钮类型越界没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.component.toast.geometry['--mptk-c-toast-enter-dur'] = '1s' })),
    /exitDuration 必须与 --mptk-c-toast-enter-dur 同值/,
    's 写法没有换算成 ms 校验，CSS 与 JS 退场计时会错开',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => {
      tree.component.toast.geometry['--mptk-c-toast-enter-dur'] = '0.07s'
      tree.runtime.toast.exitDuration = 70
    })),
    '0.07s 换算必须量化到 70ms，不能被浮点误差误报',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => {
      tree.component.toast.geometry['--mptk-c-toast-enter-dur'] = '.5s'
      tree.runtime.toast.exitDuration = 500
    })),
    '.5s 省略整数位写法必须合法',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.component.toast.geometry['--mptk-c-toast-enter-dur'] = '.5' })),
    /必须是 ms \/ s 时长字面量/,
    '缺单位的时长没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.platform.surface = { '--mptk-surface-base': 5 } })),
    /surface\.--mptk-surface-base 必须是字符串值/,
    'surface 非字符串没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.platform.weapp.window.light.bgColor = 5 })),
    /window\.light\.bgColor 必须是字符串值/,
    '窗口配置非字符串没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.platform.weapp.window.light.bgTxtStyle = 'licht' })),
    /bgTxtStyle 必须是 light \/ dark/,
    '窗口文字样式枚举越界没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.platform.weapp.window.dark.navTxtStyle = 'gray' })),
    /navTxtStyle 必须是 black \/ white/,
    '导航栏文字样式枚举越界没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.primitives.light = 5 })),
    /primitives\.light 必须是对象/,
    'primitives.light 非对象没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.buttonColor = 5 })),
    /runtime\.buttonColor 必须是对象/,
    'runtime.buttonColor 非对象没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.buttonColor.light = { tone: 1 } })),
    /runtime\.buttonColor\.light 有未识别的键|runtime\.buttonColor\.light\.tone/,
    'runtime.buttonColor 子块未知键没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.dialog = 'x' })),
    /runtime\.dialog 必须是对象/,
    'runtime.dialog 非对象没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.platform.weapp.window.light = 5 })),
    /platform\.weapp\.window\.light 必须是对象/,
    '窗口明暗子块非对象没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.foundation.radius['--mptk-radius-md'] = '24.px' })),
    /radius 档位必须是 px 字面量/,
    '24.px 悬挂小数点不是合法 px 字面量',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgb(999, 0, 0)' })),
    /runtime\.loading\.color 必须是可解析的 hex \/ rgb\(\) 颜色/,
    '通道超过 255 的颜色没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgba(0, 0, 0, 1.5)' })),
    /runtime\.loading\.color 必须是可解析的 hex \/ rgb\(\) 颜色/,
    'alpha 超过 1 的颜色没有报错',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgba(0, 0, 0, .82)' })),
    '合法 rgba 角标色必须放行',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.buttonColor.inkOnBrightAccent = 'rgb(999, 0, 0)' })),
    /light\.--mptk-fg-on-business 派生字色失败：深字色 rgb\(999, 0, 0\) 不是可解析的色值/,
    '派生用深字颜色通道越界在派生阶段报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.buttonColor.inkOnBrightAccent = null })),
    /runtime\.buttonColor\.inkOnBrightAccent 必须是可解析的 hex \/ rgb\(\) 颜色/,
    '派生阶段跳过空值后，配置校验仍要拦下不可解析的深字色',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.platform.weapp.window.light.bgColor = 'rgba(0, 0, 0, .5)' })),
    /window\.light\.bgColor 解析后必须是可解析的 hex \/ rgb\(\) 颜色/,
    '窗口底色不能带 alpha',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => {
      for (const [key, value] of [['--mptk-radius-xs', '-5px'], ['--mptk-radius-sm', '-4px'], ['--mptk-radius-md', '-3px'], ['--mptk-radius-lg', '-2px'], ['--mptk-radius-xl', '-1px']]) {
        tree.foundation.radius[key] = value
      }
    })),
    /radius 档位必须是 px 字面量/,
    '档位即使全为负且递增也不能通过',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgb(1, 2 3)' })),
    /runtime\.loading\.color 必须是可解析的 hex \/ rgb\(\) 颜色/,
    '逗号与空格混用的颜色分隔符没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgb(1, 2, 3 / .5)' })),
    /runtime\.loading\.color 必须是可解析的 hex \/ rgb\(\) 颜色/,
    '逗号通道与斜杠 alpha 混用没有报错',
  )
  assert.throws(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgba(0, 0, 0, 150%)' })),
    /runtime\.loading\.color 必须是可解析的 hex \/ rgb\(\) 颜色/,
    '百分比 alpha 超过 100% 没有报错',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgba(0, 0, 0, 50%)' })),
    '百分比 alpha 必须合法放行',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = 'rgb(0 0 0 / 50%)' })),
    '空格通道 + 斜杠百分比 alpha 必须合法放行',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => { tree.runtime.loading.color = '  #123456  ' })),
    '色值首尾空白应按 trim 后判定',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => { tree.platform.weapp.window.light.bgColor = 'rgba(1, 2, 3)' })),
    '无 alpha 分量的 rgba(r, g, b) 与 rgb 等价，可作为实底',
  )
  assert.doesNotThrow(
    () => resolveConfig(bad((tree) => { tree.runtime.buttonColor.inkOnBrightAccent = 'rgba(1, 2, 3)' })),
    '深字色同样接受无 alpha 的 rgba(r, g, b)',
  )
})

test('resolveAlias：模式前缀必须带冒号，@lightblue 不是 @light:blue', () => {
  const config = {
    primitives: {
      light: { blue: '#0000ff', lightblue: '#87ceeb' },
      dark: { blue: '#0000aa', lightblue: '#123456' },
    },
  }
  assert.equal(resolveAlias('@lightblue', config, 'light'), '#87ceeb')
  assert.equal(resolveAlias('@lightblue', config, 'dark'), '#123456')
  assert.equal(resolveAlias('@light:blue', config, 'dark'), '#0000ff')
  assert.equal(resolveAlias('@dark:blue', config, 'light'), '#0000aa')
  assert.equal(resolveAlias('@lightblue:blue', config, 'light'), '@lightblue:blue', '未知模式按字面量处理')
})

test('已知色变量表只能引用配置真源里真实存在的公共名', () => {
  const defaults = resolveConfig(authorTree)
  const vars = Object.keys(KNOWN_COLOR_VAR_HUES)
  assert.equal(vars.length, 12, '已知色变量集合必须是决策登记的 12 个')
  for (const key of vars) {
    assert.ok(key in defaults.light && key in defaults.dark, `${key} 不在明暗公共名表里，色值映射会落空`)
  }
})
