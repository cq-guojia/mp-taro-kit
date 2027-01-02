import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, readdir, rm } from 'node:fs/promises'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from '@typescript/typescript6'
import * as sass from 'sass'
import { pxToRpx } from './lib/css-units.mjs'
import { isManifestArtifact, writeDistManifest } from './lib/dist-freshness.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = path.join(root, 'src')
const distDir = path.join(root, 'dist')

async function walk(dir) {
  const found = []
  if (!existsSync(dir)) return found
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...(await walk(full)))
    else found.push(full)
  }
  return found
}

function fail(...lines) {
  for (const line of lines) console.error(`[build] ${line}`)
  process.exit(1)
}

function write(target, text) {
  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, text)
}

// TS 7 的 TS2882 要求副作用 CSS 导入也有类型声明；每个 CSS 产物旁落一份空模块声明。
function writeCssTypeDeclaration(cssTarget) {
  write(cssTarget.replace(/\.css$/, '.d.ts'), 'export {}\n')
}

function emit(options, fileNames) {
  const program = ts.createProgram(fileNames, options)
  const outputs = []
  const result = program.emit(undefined, (fileName, text) => outputs.push({ fileName, text }))
  const errors = [...ts.getPreEmitDiagnostics(program), ...result.diagnostics]
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
  if (errors.length > 0) {
    for (const error of errors) {
      const where = error.file
        ? `${path.relative(root, error.file.fileName)}:${error.start ?? 0}`
        : 'tsconfig.json'
      fail(`${where} ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`)
    }
    fail(`${errors.length} 个 TypeScript 错误，构建中止`)
  }
  return outputs
}

const configPath = path.join(root, 'tsconfig.json')
const configFile = ts.readConfigFile(configPath, ts.sys.readFile)
if (configFile.error) fail(ts.flattenDiagnosticMessageText(configFile.error.messageText, '\n'))
const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root)
if (parsed.errors.length > 0) {
  for (const error of parsed.errors) {
    fail(ts.flattenDiagnosticMessageText(error.messageText, '\n'))
  }
}
const fileNames = parsed.fileNames
const base = {
  ...parsed.options,
  rootDir: srcDir,
  outDir: distDir,
  noEmitOnError: false,
}

// 编译链第一步：配置真源 → _tokens.scss / *.generated.ts，必须早于 TS emit 与 Sass 编译。
// 只跑 --lib，绝不读宿主差异，否则 demo 的值会被编进对外发布的 dist。
const gen = spawnSync(process.execPath, [path.join(root, 'scripts/gen-kit-config.mjs'), '--lib'], {
  cwd: root,
  encoding: 'utf8',
})
if (gen.status !== 0) fail(`gen:config --lib 失败：${gen.stderr || gen.stdout || '未知错误'}`)

// 运动数学单一真源：从 src/utils/motion.ts 派生原生 CommonJS 核心 scripts/plugin/native/shared/motion-core.js，
// 杜绝双端手写公式漂移；输入内容指纹写进文件头，由 scripts/check.mjs 复核。
{
  const motionSource = readFileSync(path.join(root, 'src/utils/motion.ts'), 'utf8')
  const startMarker = '// <motion-core:start>'
  const endMarker = '// <motion-core:end>'
  const startIdx = motionSource.indexOf(startMarker)
  const endIdx = motionSource.indexOf(endMarker)
  if (startIdx < 0 || endIdx <= startIdx) {
    fail('src/utils/motion.ts 缺少 <motion-core:start>/<motion-core:end> 哨兵注释，无法派生 motion-core.js')
  }
  const slice = motionSource.slice(startIdx + startMarker.length, endIdx).trim()
  const hash = createHash('sha256').update(slice).digest('hex').slice(0, 12)
  const transpiled = ts.transpileModule(slice, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      removeComments: false,
    },
  }).outputText
  const exportedNames = []
  const body = transpiled
    .replace(/^export\s+(const|function)\s+([A-Za-z_$][\w$]*)/gm, (_, kind, name) => {
      exportedNames.push(name)
      return `${kind} ${name}`
    })
    .replace(/\nexport\s*\{\s*\};?\s*$/, '')
    .trim()
  const generatedCore = [
    `// @mptk-motion-core-hash:${hash}`,
    '// 本文件由 scripts/build.mjs 从 src/utils/motion.ts 自动派生，请勿手改。',
    "// 四原语共用的纯运动数学与 WebView 降级核心（CommonJS，随插件按需 emit 到 mptk-native/shared/）。",
    "// 不经 Terser 混淆，'worklet' 指令 100% 保留；JS 线程与原生组件同一份真源。",
    '',
    body,
    '',
    'module.exports = {',
    ...exportedNames.map((name) => `  ${name},`),
    '}',
    '',
  ].join('\n')
  const coreTarget = path.join(root, 'scripts/plugin/native/shared/motion-core.js')
  const existingCore = existsSync(coreTarget) ? readFileSync(coreTarget, 'utf8') : ''
  if (existingCore !== generatedCore) write(coreTarget, generatedCore)
}

// 宿主三件套（主题覆盖层 / theme.json / 运行时补丁）不再落 demo/src：
// demo 与真实消费方一样走 mp-taro-kit/plugin 的虚拟模块 + generateBundle，构建期生成。
// 演示资产是独立入口：只有本仓库 demo 的配置页 / 色板页需要，消费方默认不会生成。
const genDemoAssets = spawnSync(process.execPath, [
  path.join(root, 'scripts/gen-kit-config.mjs'), '--demo-assets',
  '--config', 'demo/kit.config.mjs', '--out', 'demo/src',
], { cwd: root, encoding: 'utf8' })
if (genDemoAssets.status !== 0) {
  fail(`gen:config --demo-assets 失败：${genDemoAssets.stderr || genDemoAssets.stdout || '未知错误'}`)
}

await rm(distDir, { recursive: true, force: true })
await mkdir(distDir, { recursive: true })

for (const { fileName, text } of emit({
  ...base,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  declaration: true,
}, fileNames)) {
  // 声明文件里的样式副作用 import 对类型无用，消费端 TS 也不认识 .css，写入前剥掉。
  write(
    fileName,
    fileName.endsWith('.d.ts')
      ? text.replace(/^import\s+['"][^'"]+\.(css|scss)['"];?\s*$/gm, '')
      : text,
  )
}

for (const { fileName, text } of emit({
  ...base,
  module: ts.ModuleKind.CommonJS,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  declaration: false,
}, fileNames)) {
  if (!fileName.endsWith('.js')) continue
  const rewritten = text.replace(
    /(\brequire\(\s*['"])(\.[^'"]*?)\.js(['"]\s*\))/g,
    (_, head, specifier, tail) => `${head}${specifier}.cjs${tail}`,
  )
  write(`${fileName.slice(0, -3)}.cjs`, rewritten)
}

const files = await walk(srcDir)
for (const file of files.filter((entry) => entry.endsWith('.css'))) {
  const target = path.join(distDir, path.relative(srcDir, file))
  await mkdir(path.dirname(target), { recursive: true })
  await cp(file, target)
  writeCssTypeDeclaration(target)
}
for (const file of files.filter((entry) => entry.endsWith('.scss'))) {
  const name = path.basename(file)
  // 下划线开头的是只被 @use 的 partial，不单独出产物。
  if (name.startsWith('_')) continue
  // expanded：CSS 模块 import 的级联与体积交给宿主构建链统一压缩；库侧保持可读原文，
  // 避免 Sass compressed 把 rgba(0,0,0,0) 压成 Skyline 不支持的 #0000、把渐变压成单位置色标。
  const result = sass.compile(file, { style: 'expanded', loadPaths: [srcDir], charset: false })
  const relative = path.relative(srcDir, file).replace(/\.scss$/, '.css')
  const target = path.join(distDir, relative)
  write(target, result.css)
  writeCssTypeDeclaration(target)
  // 主题层是唯一「绕过 pxtransform」的产物：插件在 generateBundle 里把它拼进 app-origin，
  // 那时 PostCSS 早已跑完，750 稿 px 会按物理像素渲染。所以另出一份 rpx 变体专门给插件注入，
  // 主产物保持 px——H5 的 pxtransform 排除 node_modules，px 才能原样进浏览器。
  if (relative.split(path.sep)[0] === 'theme') {
    write(target.replace(/\.css$/, '.rpx.css'), pxToRpx(result.css))
  }
}

// 主题出口走通用 SCSS 映射：src/theme/*.scss 各自编到 dist/theme/*.css（+ .rpx.css 注入变体），
// 不再从 design/theme-*.scss 复制分类到 styles/——一份主题真源只留一处产物。

// 发布生成器：CLI 与它的纯函数依赖、库默认表都要进包，否则消费方侧 ERR_MODULE_NOT_FOUND。
// cli.mjs 用 './lib/kit-config.mjs' 相对定位，复制时保持这一层目录结构。
const configOut = path.join(distDir, 'config')
await mkdir(path.join(configOut, 'lib'), { recursive: true })
await cp(path.join(root, 'scripts/gen-kit-config.mjs'), path.join(configOut, 'cli.mjs'))
await cp(path.join(root, 'scripts/lib/kit-config.mjs'), path.join(configOut, 'lib/kit-config.mjs'))
await cp(path.join(root, 'scripts/lib/kit-config-shape.mjs'), path.join(configOut, 'lib/kit-config-shape.mjs'))
await cp(path.join(root, 'scripts/lib/derive-color.mjs'), path.join(configOut, 'lib/derive-color.mjs'))
await cp(path.join(root, 'scripts/lib/css-units.mjs'), path.join(configOut, 'lib/css-units.mjs'))
await cp(path.join(root, 'scripts/lib/icons-pack.mjs'), path.join(configOut, 'lib/icons-pack.mjs'))
await cp(path.join(root, 'scripts/lib/icons-parse.mjs'), path.join(configOut, 'lib/icons-parse.mjs'))
await cp(path.join(root, 'scripts/lib/icons-css.mjs'), path.join(configOut, 'lib/icons-css.mjs'))
await cp(path.join(root, 'scripts/lib/icons-host.mjs'), path.join(configOut, 'lib/icons-host.mjs'))
await cp(path.join(root, 'kit.config.mjs'), path.join(configOut, 'defaults.mjs'))
// 虚拟模块 mp-taro-kit/config/generated 的静态契约：d.ts 真源 + 两个空实现 stub。
// 运行时永远走 Taro 插件的 resolveId/load，stub 只为满足 exports 的物理出口规则与类型解析。
await cp(path.join(root, 'scripts/plugin/virtual-config.d.ts'), path.join(configOut, 'generated.d.ts'))
write(path.join(configOut, 'generated.js'), 'export {}\n')
write(path.join(configOut, 'generated.cjs'), 'module.exports = {}\n')

// Taro 插件：CJS 是唯一真源（@tarojs/service 用 require 加载），ESM 只是同步包装。
const pluginOut = path.join(distDir, 'plugin')
await mkdir(pluginOut, { recursive: true })
await cp(path.join(root, 'scripts/plugin/index.cjs'), path.join(pluginOut, 'index.cjs'))
await cp(path.join(root, 'scripts/plugin/index.d.ts'), path.join(pluginOut, 'index.d.ts'))
write(path.join(pluginOut, 'index.mjs'), "import plugin from './index.cjs'\nexport default plugin\n")
// 原生运动原语模板与清单随插件发布：generateBundle 按宿主引用情况按需 emit 到 mptk-native/。
await cp(path.join(root, 'scripts/plugin/native'), path.join(pluginOut, 'native'), { recursive: true })

await writeDistManifest(root)
const artifacts = (await walk(distDir)).filter((file) => !isManifestArtifact(path.relative(distDir, file))).length
console.log(`[build] dist/ 产物 ${artifacts} 个`)
