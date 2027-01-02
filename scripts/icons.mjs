// 按「图标库注册表」从 iconfont 在线链接生成字体目录：
//   style/index.scss  字体声明与全部图标类（含 -dark 变体类），原样取自平台产物（只把 // 补成 https）
//   names.ts          基础类、前缀、图标名清单、彩色标记、变体清单
// 生成物全部收在 src/icon/fonts/<库名>/ 下，只是 icon 出口的内部零件，不再各自开出口。
// 一条注册表记录 = 一个平台项目 = 一种字体；id 的点号换成连字符就是目录名。
// 变体不另出文件：`logo` 与 `logo-dark` 是同一个文件里的两个类，用哪个由调用处按位置决定。
// 类名、字形编码、字体地址一律不做二次推导，避免与平台漂移。
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SOURCES } from './icons.sources.mjs'
import { normalizeIconCss } from './lib/icons-css.mjs'
import { pathOf, validateParsed, validateRegistry } from './lib/icons-pack.mjs'
import { parseIcons } from './lib/icons-parse.mjs'

validateRegistry(SOURCES)

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// 生成过程中解析出的基础类与前缀，聚合入口直接复用，不再读一遍 CSS。
const resolved = new Map()

function headerOf(pack, colored, paired) {
  return [
    '/* 本文件由 scripts/icons.mjs 生成，请勿手改。',
    `   包：${pack.id}`,
    `   源：${pack.source}`,
    `   归属：${pack.visibility === 'demo' ? '演示站自有，不对外发布' : '对外图标包'}`,
    `   颜色：${colored ? '彩色字形（COLR/CPAL），color 无效，明暗不跟随' : '单色字形，吃 color，明暗跟随主题'}`,
    ...(paired.length > 0
      ? [`   变体：${paired.join(' ')} 另有 -dark 字形，选哪个类名由调用处按位置决定，本文件不做覆盖`]
      : []),
    '   尺寸：基础类不设 font-size，图标继承所在文字字号，放大由宿主的 --mptk-font-* 档位决定。',
    '   更新：平台改图标 → 改 scripts/icons.sources.mjs 的 SOURCES → pnpm run icons */',
    '',
    '',
  ].join('\n')
}

async function buildPack(pack) {
  const response = await fetch(pack.source)
  if (!response.ok) {
    throw new Error(`[icons] ${pack.id} 拉取失败：${response.status} ${pack.source}`)
  }

  const text = await response.text()
  if (!text.includes('@font-face')) {
    throw new Error(`[icons] ${pack.id} 返回内容里没有 @font-face，链接可能已失效：${pack.source}`)
  }

  const parsed = parseIcons(text)
  validateParsed(pack, parsed)
  const { baseClass, prefix, icons, variants, paired, colored } = parsed

  const body = normalizeIconCss(pack, text)

  const dir = path.join(root, pathOf(pack))
  const styleDir = path.join(dir, 'style')
  const styleTarget = path.join(styleDir, 'index.scss')
  mkdirSync(styleDir, { recursive: true })
  writeFileSync(styleTarget, headerOf(pack, colored, paired) + body)

  const iconNames = icons.map((icon) => icon.name)
  const namesHeader = [
    '// 本文件由 scripts/icons.mjs 生成，请勿手改。',
    `// 包：${pack.id}`,
    `// 源：${pack.source}`,
    '',
  ].join('\n')
  // 变体也进 map：iconClass('<name>-dark') 必须拿到确定的类名，不依赖 fallback 拼串。
  const mapLines = [...icons, ...variants].map(
    (icon) => `  ${JSON.stringify(icon.name)}: '${baseClass} ${prefix}${icon.name}',`,
  )
  const namesBody = [
    `export const iconBaseClass = '${baseClass}'`,
    `export const iconPrefix = '${prefix}'`,
    '',
    '/**',
    ' * 当前图标名 → className。',
    ' * 随平台增删变化，每次 pnpm run icons 重写；不作为对外契约，调用处直接用图标名即可。',
    ' */',
    'export const iconMap: Readonly<Record<string, string>> = {',
    ...mapLines,
    '}',
    '',
    '/** 当前图标名清单，供展示页遍历与自检，同样不承诺稳定。变体（-dark）不在其中。 */',
    `export const iconNames: readonly string[] = [${iconNames.map((name) => `'${name}'`).join(', ')}]`,
    '',
    '/**',
    ' * 本包字形是否带颜色（COLR/CPAL）：true 时 color 与明暗主题都改不动它。',
    ' * 由平台项目类型决定、整包一致，调用方据此决定要不要费劲上色，不要逐图标猜。',
    ' */',
    `export const iconColored = ${colored}`,
    '',
    '/** 有暗色版的主轴图标名；用 iconClass(`<名>-dark`) 取对应类名，选哪个由调用处决定。 */',
    `export const iconPaired: readonly string[] = [${paired.map((name) => `'${name}'`).join(', ')}]`,
    '',
  ].join('\n')
  writeFileSync(path.join(dir, 'names.ts'), namesHeader + namesBody)
  resolved.set(pack.id, { baseClass, prefix })

  // demo 包只服务演示站：样式 + 类名清单，不进对外字体目录。
  if (pack.visibility === 'demo') {
    console.log(`[icons] ${pack.id} 已生成 ${path.relative(root, dir)}（仅本站：样式 + 类名清单）`)
    return
  }

  const pairNote = paired.length > 0 ? `，${paired.length} 个有暗色字形` : ''
  console.log(`[icons] ${pack.id} 已生成 ${path.relative(root, dir)}（${iconNames.length} 个图标${pairNote}）`)
}

// 全量入口：所有对外库的类名样式与 `库名:图标名` 解析，消费端引 icon 出口就够。
// 不聚合 demo 包 —— 演示站自有图标不对外。
function buildAggregate() {
  const publics = SOURCES.filter((pack) => pack.visibility === 'public')
  const styleDir = path.join(root, 'src/icon/style')
  mkdirSync(styleDir, { recursive: true })

  const styleBody = [
    '/* 本文件由 scripts/icons.mjs 生成，请勿手改。',
    '   全量图标样式：引这一条就把所有对外库的 @font-face 与类名带进包。',
    '   @font-face 只声明不下载，字体在元素真正用到时才由引擎加载。 */',
    // 每个 @use 给唯一命名空间：文件名都是 index，不给别名会报 namespace 冲突。
    ...publics.map(
      (pack, index) =>
        `@use '../fonts/${pack.id.split('.').join('-')}/style/index.scss' as pack${index};`,
    ),
    '',
  ].join('\n')
  writeFileSync(path.join(styleDir, 'index.scss'), styleBody)

  /** 生成默认轻量共享注册表：只预置 common.base + 宿主自定义库，其余包经 registerIconPacks 按需并入。 */
  const defaultRegistryBody = (packs) => {
    const imports = packs.map(
      (pack, index) =>
        `import { iconNames as names${index}, iconMap as maps${index} } from './fonts/${pack.id.split('.').join('-')}/names.js'`,
    )
    const packLines = packs.map((pack) => {
      const one = resolved.get(pack.id)
      if (one === undefined) {
        throw new Error(`[icons] ${pack.id} 没有解析结果，聚合入口生成中止`)
      }
      return `  ${JSON.stringify(pack.id)}: { baseClass: '${one.baseClass}', prefix: '${one.prefix}' },`
    })
    const nameLines = packs.map((pack, index) => `  ${JSON.stringify(pack.id)}: names${index},`)
    // iconClass 的注册名取 iconMap 的全集：主轴名在 iconNames，-dark 变体只在 iconMap。
    const classLines = packs.map((pack, index) => `  ${JSON.stringify(pack.id)}: Object.keys(maps${index}),`)

    return [
      '// 本文件由 scripts/icons.mjs 生成，请勿手改。',
      '// 默认轻量图标入口：只预置库内组件用到的 common.base + 宿主自定义库；其余包由 registry-all 按需并入同一注册表。',
      "import { hostIconPacks, hostIconNamesByPack, hostIconClassNamesByPack } from 'mp-taro-kit/icon/host-packs'",
      "import { createSingleton } from '../utils/singleton.js'",
      ...imports,
      '',
      'interface IconPackMeta { baseClass: string; prefix: string }',
      'interface IconRegistryState {',
      '  packs: Record<string, IconPackMeta>',
      '  namesByPack: Record<string, readonly string[]>',
      '  classNamesByPack: Record<string, readonly string[]>',
      '  warned: Set<string>',
      '}',
      '',
      'const builtinPacks: Readonly<Record<string, IconPackMeta>> = {',
      ...packLines,
      '}',
      '',
      'const builtinNamesByPack: Readonly<Record<string, readonly string[]>> = {',
      ...nameLines,
      '}',
      '',
      'const builtinClassNamesByPack: Readonly<Record<string, readonly string[]>> = {',
      ...classLines,
      '}',
      '',
      "const state = createSingleton<IconRegistryState>('icon-registry', () => ({",
      '  packs: { ...builtinPacks, ...hostIconPacks },',
      '  namesByPack: { ...builtinNamesByPack, ...hostIconNamesByPack },',
      '  classNamesByPack: { ...builtinClassNamesByPack, ...hostIconClassNamesByPack },',
      '  warned: new Set<string>(),',
      '}))',
      '// 宿主注入包与默认包在首次加载本模块时补齐，避免跨副本初始化先后丢失。',
      'Object.assign(state.packs, builtinPacks, hostIconPacks)',
      'Object.assign(state.namesByPack, builtinNamesByPack, hostIconNamesByPack)',
      'Object.assign(state.classNamesByPack, builtinClassNamesByPack, hostIconClassNamesByPack)',
      '',
      '/** 已注册的图标库：内置对外库 + 宿主构建期注入的自定义库 + 按需并入的扩展库。 */',
      'export const iconPacks: Readonly<Record<string, IconPackMeta>> = state.packs',
      '',
      '/** 各库当前图标名清单，供选择器与自检；-dark 变体不在其中。 */',
      'export const iconNamesByPack: Readonly<Record<string, readonly string[]>> = state.namesByPack',
      '',
      '/** iconClass 的已注册名：主轴名 + -dark 变体，二者都从各包 iconMap 来。 */',
      'export const iconClassNamesByPack: Readonly<Record<string, readonly string[]>> = state.classNamesByPack',
      '',
      '/** 向共享注册表并入图标包（供 registry-all 等按需入口调用），并清理对应库的旧告警缓存。 */',
      'export function registerIconPacks(',
      '  packs: Readonly<Record<string, IconPackMeta>>,',
      '  namesByPack: Readonly<Record<string, readonly string[]>>,',
      '  classNamesByPack: Readonly<Record<string, readonly string[]>>,',
      '): void {',
      '  Object.assign(state.packs, packs)',
      '  Object.assign(state.namesByPack, namesByPack)',
      '  Object.assign(state.classNamesByPack, classNamesByPack)',
      '  for (const id of Object.keys(packs)) {',
      '    for (const key of state.warned) {',
      '      if (key.startsWith(`$' + '{id}:`)) state.warned.delete(key)',
      '    }',
      '  }',
      '}',
      '',
      'function warnOnce(key: string, ...parts: string[]): void {',
      '  if (state.warned.has(key)) return',
      '  state.warned.add(key)',
      "  console.warn('[mp-taro-kit:icon]', ...parts)",
      '}',
      '',
      '/**',
      " * `库名:图标名` → className，如 `iconClass('common.base:home')`。",
      ' * 库名不可省；未注册或格式不对时返回空串并告警一次，不跨库回落。',
      ' */',
      'export function iconClass(packAndName: string): string {',
      "  const cut = packAndName.indexOf(':')",
      '  if (cut <= 0 || cut === packAndName.length - 1) {',
      "    warnOnce(packAndName, '图标名要写成 库名:图标名：', packAndName)",
      "    return ''",
      '  }',
      '  const id = packAndName.slice(0, cut)',
      '  const pack = state.packs[id]',
      '  if (pack === undefined) {',
      "    warnOnce(packAndName, '未注册的图标库 ', id, '：', packAndName)",
      "    return ''",
      '  }',
      '  const name = packAndName.slice(cut + 1)',
      '  if (!(state.classNamesByPack[id] ?? []).includes(name)) {',
      "    warnOnce(packAndName, '未注册的图标名 ', name, '（库 ', id, '）：', packAndName)",
      "    return ''",
      '  }',
      "  return [pack.baseClass, pack.prefix + name].join(' ')",
      '}',
      '',
    ].join('\n')
  }

  /** 生成全量注册表入口：把其余对外图标包注册进默认共享 registry，使 <Icon> 可直接解析。 */
  const registryAllBody = (extraPacks) => {
    const imports = extraPacks.map(
      (pack, index) =>
        `import { iconNames as names${index}, iconMap as maps${index} } from './fonts/${pack.id.split('.').join('-')}/names.js'`,
    )
    const packLines = extraPacks.map((pack) => {
      const one = resolved.get(pack.id)
      if (one === undefined) {
        throw new Error(`[icons] ${pack.id} 没有解析结果，聚合入口生成中止`)
      }
      return `  ${JSON.stringify(pack.id)}: { baseClass: '${one.baseClass}', prefix: '${one.prefix}' },`
    })
    const nameLines = extraPacks.map((pack, index) => `  ${JSON.stringify(pack.id)}: names${index},`)
    const classLines = extraPacks.map((pack, index) => `  ${JSON.stringify(pack.id)}: Object.keys(maps${index}),`)

    return [
      '// 本文件由 scripts/icons.mjs 生成，请勿手改。',
      '// 全量图标入口：向默认共享 registry 并入其余对外图标包，按需引入即可让 <Icon> 解析全部内置库。',
      "import { iconPacks, iconNamesByPack, iconClassNamesByPack, iconClass, registerIconPacks } from './registry.js'",
      ...imports,
      '',
      'registerIconPacks(',
      '  {',
      ...packLines.map((line) => `  ${line}`),
      '  },',
      '  {',
      ...nameLines.map((line) => `  ${line}`),
      '  },',
      '  {',
      ...classLines.map((line) => `  ${line}`),
      '  },',
      ')',
      '',
      'export { iconPacks, iconNamesByPack, iconClassNamesByPack, iconClass }',
      '',
    ].join('\n')
  }

  // 默认注册表只带库内组件真正用到的 common.base，避免一引 <Icon> 就带进全部 6 套名表。
  const defaultPacks = publics.filter((pack) => pack.id === 'common.base')
  const extraPacks = publics.filter((pack) => pack.id !== 'common.base')
  writeFileSync(
    path.join(root, 'src/icon/registry.ts'),
    defaultRegistryBody(defaultPacks),
  )
  // 全量注册表与全量字体样式按需引入（演示站选择器、需要其余图标包的业务）。
  writeFileSync(
    path.join(root, 'src/icon/registry-all.ts'),
    registryAllBody(extraPacks),
  )
  // 全量样式改为逐包 JS CSS import，交给打包器按模块天然去重，避免与默认 common-base 重复打入两遍。
  const styleAllBody = [
    '// 本文件由 scripts/icons.mjs 生成，请勿手改。',
    '// 全量图标样式：逐包引独立 CSS，让打包器按模块去重（避免与默认 common.base 重复打入）。',
    ...publics.map((pack) => `import './fonts/${pack.id.split('.').join('-')}/style/index.css'`),
    '',
  ].join('\n')
  writeFileSync(path.join(root, 'src/icon/style-all.ts'), styleAllBody)
  // 主出口 index.ts 同步生成：逐包 CSS 与聚合注册表出口不允许手写漂移。
  const indexBody = [
    '// 本文件由 scripts/icons.mjs 生成，请勿手改。',
    '// 出口文件：图标组件、全量对外图标注册表与逐包去重字体样式（与 v7.1.24 行为完全一致，零迁移）。',
    ...publics.map((pack) => `import './fonts/${pack.id.split('.').join('-')}/style/index.css'`),
    '',
    "export { Icon, ICON_SIZES, type IconProps, type IconSize } from './Icon.js'",
    "export { iconPacks, iconNamesByPack, iconClassNamesByPack, iconClass } from './registry-all.js'",
    '',
  ].join('\n')
  writeFileSync(path.join(root, 'src/icon/index.ts'), indexBody)

  console.log(`[icons] icon 聚合入口已生成（${publics.length} 个对外库）`)
}

for (const pack of SOURCES) {
  try {
    await buildPack(pack)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

try {
  buildAggregate()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
