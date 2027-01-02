import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SOURCES } from './icons.sources.mjs'
import { exportPathOf, pathOf, validateRegistry } from './lib/icons-pack.mjs'
import { findPxUnits, pxToRpx } from './lib/css-units.mjs'
import { collectArtifactHashes, collectSourceHashes, isManifestArtifact, readDistManifest, staleDistReasonByManifest } from './lib/dist-freshness.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const release = process.argv.includes('--release')
const errors = []

// 出口 = src 入口（顶层按用途 + utils 通用基础工具域下的细路径）+ config/generated + plugin + package.json。
// 不设包根；js-utils/* 是本库唯一允许的通用工具域，域内仍按用途细路径。
const requiredExports = [
  './js-utils/delay', './js-utils/result', './js-utils/dayjs', './js-utils/dayjs/plugin/*', './js-utils/dayjs/locale/*',
  './app', './config', './http', './router', './platform', './native', './design',
  './theme', './theme/light', './theme/dark', './theme/auto',
  './storage', './store', './store/react', './store/with-middleware', './testing',
  './button', './card', './cell', './divider', './badge', './tag', './icon', './icon/host-packs', './icon/registry-all', './icon/style-all', './text',
  './switch', './segmented', './toast', './dialog', './loading', './overlay', './command-host',
  './popup', './image-popup', './content-popup', './floating-action', './drawer', './kit-page/with-features',
  './dropdown', './close-glyph', './nav-bar', './kit-page', './share', './countdown', './frequency', './behaviors',
  './motion-track', './motion-scroll', './motion-scale', './motion-press',
  './scroll-section', './grid-view', './list-view',
  './config/generated', './plugin', './package.json',
]

if (!pkg.files?.includes('dist')) errors.push('files 未包含 dist')
// Taro 4 用 resolve.sync 解析插件名，只认包根的物理目录；漏了它 plugins: ['mp-taro-kit/plugin'] 会找不到。
if (!pkg.files?.includes('plugin')) errors.push('files 未包含 plugin（Taro 插件物理入口）')
if ('miniprogram' in pkg) errors.push('不应存在 miniprogram 字段')
// 根入口与 main/module/types 已撤：任何东西都必须从细粒度子路径进，避免整包被一次拖进来。
for (const field of ['main', 'module', 'types']) {
  if (field in pkg) errors.push(`不应存在 ${field} 字段（出口只走子路径）`)
}

const exportsMap = pkg.exports ?? {}
for (const key of requiredExports) {
  if (!(key in exportsMap)) errors.push(`exports 缺少 ${key}`)
}
// 反向也查：旧聚合口 / 域前缀出口残留会让「只准走细路径」的规则形同虚设。
for (const key of Object.keys(exportsMap)) {
  if (!requiredExports.includes(key)) errors.push(`exports 残留未登记出口 ${key}`)
}
if ('./skyline' in exportsMap) errors.push('不应存在 ./skyline 出口')
// store/registry.ts 与 testing 的内部模块只能通过相对路径被内部引用，不能成为公开子路径。
// ./storage/testing 同理：复位只有一个出口（./testing），按业务域拆出的碎片出口会让人拼出半套复位。
// hooks 与 utils 是跨出口共享的内部代码、没有 barrel：不能出现在 exports 里（前缀一律拦）。
// js-utils/* 已作为通用基础工具域开放，域内按用途细路径；裸 ./js-utils 聚合口仍禁止。
for (const key of Object.keys(exportsMap)) {
  if (
    key === './store/registry'
    || key === './testing/reset'
    || key === './storage/testing'
    || key === './js-utils'
    || key === './utils'
    || key.startsWith('./utils/')
    || key === './hooks'
    || key.startsWith('./hooks/')
  ) {
    errors.push(`不应存在 ${key} 出口（内部模块或聚合口）`)
  }
}

const sideEffects = pkg.sideEffects
if (!Array.isArray(sideEffects) || !sideEffects.some((pattern) => pattern.includes('.css'))) {
  errors.push('sideEffects 必须是包含 CSS 的白名单数组')
} else {
  for (const key of Object.keys(exportsMap)) {
    if (!key.endsWith('/*')) continue
    const spec = key.slice(2, -1)
    for (const ext of ['js', 'cjs']) {
      const pattern = `./dist/${spec}*.${ext}`
      if (!sideEffects.includes(pattern)) errors.push(`sideEffects 缺少通配副作用 ${pattern}`)
    }
  }
  for (const requiredSideEffect of [
    './dist/kit-page/with-features.js',
    './dist/kit-page/with-features.cjs',
    './dist/icon/registry.js',
    './dist/icon/registry.cjs',
    './dist/icon/registry-all.js',
    './dist/icon/registry-all.cjs',
    './dist/icon/style-all.js',
    './dist/icon/style-all.cjs',
  ]) {
    if (!sideEffects.includes(requiredSideEffect)) {
      errors.push(`sideEffects 缺少副作用入口 ${requiredSideEffect}（否则会被生产摇树删掉）`)
    }
  }
}

for (const dep of ['@tarojs/taro', '@tarojs/components', 'react']) {
  if (!pkg.peerDependencies?.[dep]) errors.push(`peerDependencies 缺少 ${dep}`)
}
// store 底座的状态库必须是本库自带的精确版本：放 peer 会让消费端装出第二个实例，破坏跨副本唯一。
for (const dep of ['zustand', 'immer']) {
  const version = pkg.dependencies?.[dep]
  if (!version) errors.push(`dependencies 缺少 ${dep}`)
  else if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) errors.push(`dependencies.${dep} 必须是精确版本，当前 ${version}`)
  if (pkg.peerDependencies?.[dep]) errors.push(`${dep} 不应放在 peerDependencies（会导致多版本并存）`)
}

const srcRoot = path.join(root, 'src')
const distRoot = path.join(root, 'dist')

for (const [key, value] of Object.entries(exportsMap)) {
  if (key === './package.json') continue
  const targets = typeof value === 'string'
    ? [value]
    : [value.types, value.import, value.require, value.default].filter(Boolean)
  const distBuilt = existsSync(path.join(root, 'dist'))
  for (const target of targets) {
    if (!target.startsWith('./dist/')) errors.push(`exports ${key} 的目标 ${target} 不在 dist/ 下`)
    if (!distBuilt) continue
    if (target.includes('*')) {
      // 通配出口不能跳过存在性检查：盘里至少要有匹配文件，且与源码同名文件一一对应。
      const wildcardPath = path.join(root, target)
      const wildcardDir = path.dirname(wildcardPath)
      const targetName = path.basename(wildcardPath)
      const wildcardParts = targetName.split('*')
      const stem = wildcardParts[0] ?? ''
      const suffix = wildcardParts[1] ?? ''
      if (!existsSync(wildcardDir)) {
        errors.push(`exports ${key} 的通配目录不存在：${path.relative(root, wildcardDir)}`)
        continue
      }
      const files = await readdir(wildcardDir)
      const matched = files.filter(
        (file) => file.startsWith(stem) && file.endsWith(suffix) && file.length > stem.length + suffix.length,
      )
      if (matched.length === 0) {
        errors.push(`exports ${key} 的通配目标 ${target} 在 dist 里没有任何匹配文件`)
      }
      if (key.endsWith('/*')) {
        const srcSpecifier = key.slice(0, -1).replace(/^\.\//, '')
        const srcDir = path.join(srcRoot, srcSpecifier)
        const sourceBases = new Set()
        if (existsSync(srcDir)) {
          for (const source of await readdir(srcDir)) {
            if (!/\.(?:ts|tsx)$/.test(source) || source.endsWith('.d.ts')) continue
            const base = source.replace(/\.(?:ts|tsx)$/, '')
            sourceBases.add(base)
            const expected = target.replace('*', base)
            if (!existsSync(path.join(root, expected))) {
              errors.push(`exports ${key} 的源码 ${source} 在 dist 缺产物 ${expected}`)
            }
          }
        }
        // 反向查残留：源码已删或整个源码目录已删的旧产物同样会破坏一一对应。
        for (const file of matched) {
          const base = file.slice(stem.length, file.length - suffix.length)
          if (!sourceBases.has(base)) {
            errors.push(`exports ${key} 的产物 ${file} 没有对应源码`)
          }
        }
      }
    } else if (!existsSync(path.join(root, target))) {
      errors.push(`exports ${key} 的目标 ${target} 在 dist 里不存在`)
    }
  }
  const cssTarget = typeof value === 'string' ? value : value.default
  const isCssExport = typeof cssTarget === 'string' && cssTarget.endsWith('.css')
  const hasTypes = typeof value === 'object' && Boolean(value.types)
  if (!hasTypes) errors.push(`exports ${key} 缺少 types 条件`)
  if (isCssExport && hasTypes) {
    const typesTarget = value.types
    const typesFile = path.join(root, typesTarget)
    if (existsSync(typesFile) && readFileSync(typesFile, 'utf8').trim() !== 'export {}') {
      errors.push(`exports ${key} 的 CSS 类型声明 ${typesTarget} 必须是空模块 export {}`)
    }
  }
  if (!isCssExport && typeof value === 'object' && (!value.import || !value.require)) {
    errors.push(`exports ${key} 缺少 import/require 条件`)
  }
}

// 细出口没有通配可以兜底：每个顶层目录出口的 index.ts 与组件样式都要在 dist 里落地。
// utils / hooks 是内部共享代码、本身不是出口，跳过；js-utils 域内细路径单独走 exports 白名单。
async function collectFiles(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) await collectFiles(full, out)
    else out.push(full)
  }
  return out
}
for (const entry of await readdir(srcRoot, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  if (entry.name === 'utils' || entry.name === 'hooks') continue
  const srcDir = path.join(srcRoot, entry.name)
  const distDirOfEntry = path.join(distRoot, entry.name)
  if (existsSync(path.join(srcDir, 'index.ts')) || existsSync(path.join(srcDir, 'index.tsx'))) {
    if (!['utils', 'hooks', 'js-utils'].includes(entry.name) && !(`./${entry.name}` in exportsMap)) {
      errors.push(`顶层入口目录 ${entry.name} 缺少 exports ./${entry.name}`)
    }
    for (const name of ['index.js', 'index.cjs', 'index.d.ts']) {
      if (!existsSync(path.join(distDirOfEntry, name))) {
        errors.push(`出口 ${entry.name} 在 dist 里缺 ${name}`)
      }
    }
  }
  const styleSource = path.join(srcDir, 'style', 'index.scss')
  if (existsSync(styleSource)) {
    const target = path.join(distDirOfEntry, 'style', 'index.css')
    if (!existsSync(target)) errors.push(`出口 ${entry.name} 在 dist 里缺 style/index.css`)
    const declaration = target.replace(/\.css$/, '.d.ts')
    if (!existsSync(declaration)) errors.push(`出口 ${entry.name} 在 dist 里缺 style/index.d.ts`)
    else if (readFileSync(declaration, 'utf8').trim() !== 'export {}') {
      errors.push(`出口 ${entry.name} 的 style/index.d.ts 不是空模块`)
    }
  }
}

// 测试辅助代码只许待在 src/testing/：src 下的一切都会被编译进 dist 并可能成为公开出口，
// 散落在业务目录里的 testing.ts 会被复用方当成 API，且天然只能提供半套复位。
for (const file of await collectFiles(path.join(root, 'src'))) {
  const rel = path.relative(path.join(root, 'src'), file)
  const segments = rel.split(path.sep)
  if (segments[0] === 'testing') continue
  // 文件与目录两种形态都要拦：testing.ts 和 testing/index.ts 同样会被编进发布产物。
  const strayFile = /^testing\.(ts|tsx)$/.test(path.basename(rel))
  const strayDir = segments.slice(0, -1).includes('testing')
  if (strayFile || strayDir) {
    errors.push(`测试辅助代码 ${rel} 必须放在 src/testing/ 下，不得留在业务目录`)
  }
}

// storage 层不读运行时配置，默认前缀是一份独立字面量；两处必须同值，否则宿主不传 prefix 时
// 写进去的键和 kit.config 声明的域对不上，读回来是空。
// 优先比运行时值（构建后才有），没有 dist 时退回读源码文本，两种情况都要能查出漂移。
let configPrefix
let storageDefaultPrefix
if (existsSync(path.join(root, 'dist/storage/prefix.js')) && existsSync(path.join(root, 'dist/config/kit-config.js'))) {
  const prefixModule = await import(pathToFileURL(path.join(root, 'dist/storage/prefix.js')).href)
  const configModule = await import(pathToFileURL(path.join(root, 'dist/config/kit-config.js')).href)
  storageDefaultPrefix = prefixModule.DEFAULT_STORAGE_PREFIX
  configPrefix = configModule.DEFAULT_KIT_CONFIG?.runtime?.storage?.prefix
} else {
  const generatedConfig = readFileSync(path.join(root, 'src/config/kit-config.generated.ts'), 'utf8')
  configPrefix = /"storage":\s*\{\s*"prefix":\s*"([^"]*)"/.exec(generatedConfig)?.[1]
  const storagePrefixSource = readFileSync(path.join(root, 'src/storage/prefix.ts'), 'utf8')
  storageDefaultPrefix = /DEFAULT_STORAGE_PREFIX\s*=\s*'([^']*)'/.exec(storagePrefixSource)?.[1]
}
if (configPrefix === undefined || storageDefaultPrefix === undefined) {
  errors.push('无法读出默认 storagePrefix（dist 运行时值与源码文本都没取到）')
} else if (configPrefix !== storageDefaultPrefix) {
  errors.push(`storage 默认前缀 ${storageDefaultPrefix} 与配置默认值 ${configPrefix} 不一致`)
}

// 图标库注册表：新增一条记录即纳入校验。public 包必须进 dist，demo 包不得进 dist。
// 字体包已并进 icon 出口：源码只留 names.ts 与样式，dist 侧核对 names 三件套与样式。
try {
  validateRegistry(SOURCES)
} catch (error) {
  errors.push(error instanceof Error ? error.message : String(error))
}
for (const pack of SOURCES) {
  const srcDirOfPack = path.join(root, pathOf(pack))
  const distDirOfPack = path.join(root, 'dist', exportPathOf(pack))
  if (!existsSync(path.join(srcDirOfPack, 'style', 'index.scss'))) {
    errors.push(`图标库 ${pack.id} 缺样式生成物`)
  }
  if (pack.visibility === 'public') {
    if (!existsSync(path.join(srcDirOfPack, 'names.ts'))) errors.push(`图标库 ${pack.id} 缺 names.ts`)
    for (const name of ['names.js', 'names.cjs', 'names.d.ts']) {
      if (!existsSync(path.join(distDirOfPack, name))) {
        errors.push(`图标库 ${pack.id} 在 dist 缺 ${name}`)
      }
    }
    if (!existsSync(path.join(distDirOfPack, 'style', 'index.css'))) {
      errors.push(`图标库 ${pack.id} 在 dist 缺 style/index.css`)
    }
  } else if (existsSync(distDirOfPack)) {
    errors.push(`演示站自有图标库 ${pack.id} 不应进 dist`)
  }
}
// icon 主出口由 scripts/icons.mjs 生成：逐包 CSS import 必须与 public 图标库清单一致。
{
  const iconIndexPath = path.join(root, 'src', 'icon', 'index.ts')
  if (!existsSync(iconIndexPath)) {
    errors.push('src/icon/index.ts 缺失（应由 scripts/icons.mjs 生成）')
  } else {
    const iconIndex = readFileSync(iconIndexPath, 'utf8')
    if (!iconIndex.startsWith('// 本文件由 scripts/icons.mjs 生成')) {
      errors.push('src/icon/index.ts 缺少生成器头标记，疑似手改漂移')
    }
    for (const pack of SOURCES) {
      const cssImport = `import './fonts/${pack.id.split('.').join('-')}/style/index.css'`
      if (pack.visibility === 'public' && !iconIndex.includes(cssImport)) {
        errors.push(`src/icon/index.ts 缺对外图标库 ${pack.id} 的 CSS 入口（请重跑 pnpm run icons）`)
      }
      if (pack.visibility === 'demo' && iconIndex.includes(cssImport)) {
        errors.push(`src/icon/index.ts 不得引入演示站自有图标库 ${pack.id}`)
      }
    }
  }
}

// 主题出口自动校验：扫 src/theme/*.scss，逐条核对 exports 与 dist 产物。
// 新增一个主题文件即自动纳入，漏配 export 或漏编译当场拦下，不维护模式清单。
const themeRoot = path.join(root, 'src', 'theme')
const themeSources = (await collectFiles(themeRoot))
  .filter((file) => path.extname(file) === '.scss' && !path.basename(file).startsWith('_'))
  .map((source) => ({
    source,
    relative: path.relative(themeRoot, source).split(path.sep).join('/').replace(/\.scss$/, ''),
  }))
for (const { source, relative } of themeSources) {
  const key = `./theme/${relative}`
  if (!(key in exportsMap)) errors.push(`主题文件 ${path.relative(themeRoot, source)} 缺 exports ${key}`)
  if (!existsSync(path.join(themeRoot, '..', '..', 'dist', 'theme', `${relative}.css`))) {
    errors.push(`主题出口 ${key} 在 dist/theme 里缺 ${relative}.css`)
  }
}

// 注入变体必须与主产物同源：插件把 theme/*.rpx.css 拼进 app-origin，那条路径晚于 Taro 的
// pxtransform，留 px 会让整站按物理像素放大一倍。这里核对「rpx 变体 = 主产物换算」且无残留 px，
// 既防漏构建，也防两边各改一份。
for (const { relative } of themeSources) {
  const plain = path.join(root, 'dist', 'theme', `${relative}.css`)
  const injected = path.join(root, 'dist', 'theme', `${relative}.rpx.css`)
  if (!existsSync(injected)) {
    errors.push(`主题 ${relative} 缺注入变体 dist/theme/${relative}.rpx.css（插件拼 app-origin 用），请重新构建`)
    continue
  }
  const injectedCss = readFileSync(injected, 'utf8')
  const leftover = findPxUnits(injectedCss)
  if (leftover.length > 0) {
    errors.push(`theme/${relative}.rpx.css 仍残留 ${leftover.length} 处 px（如 ${leftover[0]}），注入层必须全部 rpx`)
  }
  if (existsSync(plain) && injectedCss !== pxToRpx(readFileSync(plain, 'utf8'))) {
    errors.push(`theme/${relative}.rpx.css 与 theme/${relative}.css 不同源：注入变体必须由主产物换算得到`)
  }
}

// 主题产物分层：固定单色由 WXSS 自己画页面底色；auto（支持切换）交给微信官方窗口主题配置。
// 防止把 background-color 重新塞回 page —— 那会让首帧白闪复发。
for (const { relative } of themeSources) {
  const mode = relative
  const target = path.join(root, 'dist', 'theme', `${mode}.css`)
  if (!existsSync(target)) continue // 产物缺失已由上一段报错
  const css = readFileSync(target, 'utf8')
  const pageBodies = [...css.matchAll(/(?:^|[;{}])\s*page\s*\{([^}]*)\}/g)].map((hit) => hit[1])
  if (pageBodies.length === 0) {
    errors.push(`theme/${mode}.css 缺 page 规则`)
    continue
  }
  const paints = pageBodies.some((body) => /background-color/.test(body))
  if (mode === 'auto' && paints) {
    errors.push('theme/auto.css 的 page 不得声明 background-color：页面底色须交给官方窗口主题配置')
  }
  if (mode !== 'auto' && !paints) {
    errors.push(`theme/${mode}.css 的 page 必须自己声明页面底色`)
  }
}

const distDir = path.join(root, 'dist')
let artifacts = 0
async function collect(dir, relative = '') {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    const nextRelative = relative === '' ? entry.name : path.join(relative, entry.name)
    if (entry.isDirectory()) await collect(full, nextRelative)
    else if (!isManifestArtifact(nextRelative)) artifacts += 1
  }
}
if (existsSync(distDir)) await collect(distDir)

// 测试与 guard 都跑 dist/：源码改了没 build 就会拿旧产物验出假绿。
// 用构建期落下的源码内容指纹判定，而不是 mtime——touch 无法伪造一致，源码回退也会被抓到。
if (artifacts > 0) {
  const reason = staleDistReasonByManifest(
    await collectSourceHashes(root),
    readDistManifest(root),
    await collectArtifactHashes(root),
  )
  if (reason !== null) errors.push(reason)
}

// 生成物与配置真源一致性：独立重算期望 + 输入指纹 + 变异测试，不依赖 dist。
// host 三件套不落 src，改由插件构建期以虚拟模块 / emit 产出，--check 在内存上校验；
// 这里仍跑一次 host --check 以覆盖 host 渲染链的门禁，只是不再要求 demo/src 下有文件。
for (const args of [
  ['--lib', '--check'],
  ['--host', '--check', '--config', 'demo/kit.config.mjs', '--out', 'demo/src'],
  ['--demo-assets', '--check', '--config', 'demo/kit.config.mjs', '--out', 'demo/src'],
]) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/gen-kit-config.mjs'), ...args], {
    cwd: root,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    errors.push(`统一配置生成物漂移（${args[0]}）：${(result.stderr || result.stdout || '').trim()}`)
  }
}

// 原生运动原语模板随插件发布：清单、共享核心与每个原语的四件套都要齐全。
const nativeRoot = path.join(root, 'dist', 'plugin', 'native')
const nativeManifestPath = path.join(nativeRoot, 'manifest.cjs')
if (!existsSync(nativeManifestPath)) {
  errors.push('dist/plugin/native/manifest.cjs 缺失，请重新构建库')
} else {
  const nativeManifest = createRequire(import.meta.url)(nativeManifestPath)
  const sharedCore = path.join(nativeRoot, nativeManifest.SHARED_CORE)
  if (!existsSync(sharedCore)) {
    errors.push(`dist/plugin/native/${nativeManifest.SHARED_CORE} 缺失`)
  } else {
    const source = readFileSync(sharedCore, 'utf8')
    for (const name of ['detectWorklet', 'stepTrack', 'settleValue', 'crossedThresholds']) {
      if (!source.includes(name)) errors.push(`原生共享核心缺 ${name}`)
    }
  }
  for (const component of nativeManifest.COMPONENTS) {
    for (const ext of ['index.js', 'index.json', 'index.wxml', 'index.wxss']) {
      const target = path.join(nativeRoot, 'components', component.name, ext)
      if (!existsSync(target)) errors.push(`原生原语 ${component.name} 缺 ${ext}`)
    }
    const jsTarget = path.join(nativeRoot, 'components', component.name, 'index.js')
    if (existsSync(jsTarget)) {
      // 三个滚动外壳共享 motion-scroll-definition.js，worklet 指令与共享核心要求在共享定义里核对。
      const isScrollShell = component.name.startsWith('motion-scroll')
      const source = readFileSync(isScrollShell
        ? path.join(nativeRoot, nativeManifest.SHARED_CORE.replace('motion-core.js', 'motion-scroll-definition.js'))
        : jsTarget, 'utf8')
      if (isScrollShell && !readFileSync(jsTarget, 'utf8').includes('motion-scroll-definition.js')) {
        errors.push(`原生原语 ${component.name} 未复用滚动共享定义`)
      }
      if (!source.includes("'worklet'")) errors.push(`原生原语 ${component.name} 的 worklet 指令缺失`)
      const coreRequire = isScrollShell ? "require('./motion-core.js')" : '../../shared/motion-core.js'
      if (!source.includes(coreRequire)) errors.push(`原生原语 ${component.name} 未复用共享核心`)
      // 三个滚动外壳各自保留物理 index.wxss 以满足组件四件套规范，这里校验字节级一致防漂移。
      if (isScrollShell && component.name !== 'motion-scroll') {
        const baseWxss = path.join(nativeRoot, 'components', 'motion-scroll', 'index.wxss')
        const selfWxss = path.join(nativeRoot, 'components', component.name, 'index.wxss')
        if (existsSync(baseWxss) && existsSync(selfWxss) && readFileSync(baseWxss, 'utf8') !== readFileSync(selfWxss, 'utf8')) {
          errors.push(`原生原语 ${component.name}/index.wxss 与 motion-scroll/index.wxss 不一致`)
        }
      }
    }
  }
  // 校验 motion-core.js 与真源 src/utils/motion.ts 的派生指纹一致，防止人工修改导致双端公式漂移。
  const motionTsPath = path.join(root, 'src/utils/motion.ts')
  const motionCorePath = path.join(nativeRoot, 'shared/motion-core.js')
  if (existsSync(motionTsPath) && existsSync(motionCorePath)) {
    const motionTs = readFileSync(motionTsPath, 'utf8')
    const startMarker = '// <motion-core:start>'
    const endMarker = '// <motion-core:end>'
    const sIdx = motionTs.indexOf(startMarker)
    const eIdx = motionTs.indexOf(endMarker)
    if (sIdx < 0 || eIdx <= sIdx) {
      errors.push('src/utils/motion.ts 缺少 <motion-core:start>/<motion-core:end> 哨兵注释')
    } else {
      const slice = motionTs.slice(sIdx + startMarker.length, eIdx).trim()
      const expectedHash = createHash('sha256').update(slice).digest('hex').slice(0, 12)
      const coreText = readFileSync(motionCorePath, 'utf8')
      const actualHash = /^\/\/ @mptk-motion-core-hash:([0-9a-f]{12})/m.exec(coreText)?.[1]
      if (actualHash !== expectedHash) {
        errors.push(`scripts/plugin/native/shared/motion-core.js 与 src/utils/motion.ts 指纹不一致（期望 ${expectedHash}，实际 ${actualHash ?? '缺失'}），请重跑 pnpm run build`)
      }
    }
  }
}

// 演示站产物 CSS 兼容门禁：防止构建链把颜色压成 Skyline 不认的 4/8 位 hex，或把长写折叠成 inset/gap 简写。
{
  const demoDist = path.join(root, 'demo', 'dist')
  if (!existsSync(demoDist)) {
    errors.push('demo/dist 缺失：请先按 docs/development/build-and-test.md 编译演示站后再跑 check')
  } else {
    const collectWxss = async (dir) => {
      const result = []
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) result.push(...await collectWxss(full))
        else if (entry.name.endsWith('.wxss')) result.push(full)
      }
      return result
    }
    const wxssFiles = await collectWxss(demoDist)
    for (const file of wxssFiles) {
      const relative = path.relative(root, file)
      const text = readFileSync(file, 'utf8')
      const hex4 = /(^|[^\w&])#[0-9a-fA-F]{4}\b/.exec(text)
      const hex8 = /#[0-9a-fA-F]{8}\b/.exec(text)
      if (hex4) errors.push(`${relative} 出现 4 位 hex 颜色 ${hex4[0].trim()}（Skyline 不支持，检查 cssTarget）`)
      if (hex8) errors.push(`${relative} 出现 8 位 hex 颜色 ${hex8[0]}（Skyline 不支持，检查 cssTarget）`)
      if (path.basename(file) === 'common.wxss') {
        if (/(^|[;{\s])inset\s*:/.test(text)) errors.push(`${relative} 出现 inset 简写（Skyline 高危，保持 top/right/bottom/left 长写）`)
        if (/(^|[;{\s])gap\s*:/.test(text)) errors.push(`${relative} 出现 gap 简写（Skyline 高危，保持 column-gap/row-gap 长写）`)
      }
    }
  }
}

if (release) {
  if (artifacts === 0) errors.push('dist/ 没有构建产物，拒绝发布空包；请先落源码并接入 TS/SCSS 编译器')
  // 缓存是请求契约的核心产物：文件与具名导出都要在，避免目录齐全却拿到半套实现。
  for (const relative of [
    'http/cache.js', 'http/cache.cjs', 'http/cache.d.ts', '.source-manifest.json',
  ]) {
    if (!existsSync(path.join(distDir, relative))) errors.push(`发布包缺 dist/${relative}`)
  }
  const cacheExports = ['createHttpCache', 'cacheKeyOf', 'cacheScopeOf']
  if (existsSync(path.join(distDir, 'http/cache.js'))) {
    try {
      const cacheModule = await import(pathToFileURL(path.join(distDir, 'http/cache.js')).href)
      for (const name of cacheExports) {
        if (typeof cacheModule[name] !== 'function') errors.push(`dist/http/cache.js 缺少导出 ${name}`)
      }
    } catch (err) {
      errors.push(`dist/http/cache.js 无法加载：${err.message}`)
    }
  }
  if (existsSync(path.join(distDir, 'http/cache.cjs'))) {
    try {
      const requireDist = createRequire(import.meta.url)
      const cacheModule = requireDist(path.join(distDir, 'http/cache.cjs'))
      for (const name of cacheExports) {
        if (typeof cacheModule[name] !== 'function') errors.push(`dist/http/cache.cjs 缺少导出 ${name}`)
      }
    } catch (err) {
      errors.push(`dist/http/cache.cjs 无法加载：${err.message}`)
    }
  }
  if (existsSync(path.join(distDir, 'http/cache.d.ts'))) {
    const declarations = readFileSync(path.join(distDir, 'http/cache.d.ts'), 'utf8')
    for (const name of cacheExports) {
      if (!declarations.includes(name)) errors.push(`dist/http/cache.d.ts 缺少声明 ${name}`)
    }
  }
  // 生成器与插件必须随包发布，否则消费方侧 require/import 会找不到模块。
  for (const relative of [
    'config/cli.mjs', 'config/lib/kit-config.mjs', 'config/lib/kit-config-shape.mjs',
    'config/lib/derive-color.mjs', 'config/lib/css-units.mjs', 'config/defaults.mjs',
    'config/lib/icons-pack.mjs', 'config/lib/icons-parse.mjs',
    'config/lib/icons-css.mjs', 'config/lib/icons-host.mjs',
    'config/generated.d.ts', 'config/generated.js', 'config/generated.cjs',
    'plugin/index.cjs', 'plugin/index.mjs', 'plugin/index.d.ts',
    'config/kit-config.js', 'config/kit-config.cjs', 'config/kit-config.d.ts',
  ]) {
    if (!existsSync(path.join(distDir, relative))) errors.push(`发布包缺统一配置产物 dist/${relative}`)
  }
  for (const relative of ['plugin/index.js', 'plugin/package.json']) {
    if (!existsSync(path.join(root, relative))) errors.push(`发布包缺 Taro 插件物理入口 ${relative}`)
  }
  if (pkg.bin?.['mptk-gen-config'] && !existsSync(path.join(root, pkg.bin['mptk-gen-config']))) {
    errors.push(`bin.mptk-gen-config 指向的 ${pkg.bin['mptk-gen-config']} 不存在`)
  }
}
if (errors.length > 0) {
  for (const error of errors) console.error(`[FAIL] ${error}`)
  process.exit(1)
}
if (artifacts === 0) {
  console.warn('[warn] dist/ 暂无产物；请先 pnpm run build，pnpm run guard 会拒绝发版')
}
console.log(`[check] 包清单自洽性通过，dist 产物 ${artifacts} 个`)
