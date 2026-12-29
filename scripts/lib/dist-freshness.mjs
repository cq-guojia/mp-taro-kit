import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** 构建输入集：目录递归取全部文件，文件逐个取；不含 dist / demo / node_modules。 */
const SOURCE_INPUTS = [
  'src',
  'kit.config.mjs',
  'tsconfig.json',
  'scripts/build.mjs',
  'scripts/gen-kit-config.mjs',
  'scripts/lib/kit-config.mjs',
  'scripts/lib/kit-config-shape.mjs',
  'scripts/lib/derive-color.mjs',
  'scripts/lib/css-units.mjs',
  'scripts/lib/icons-pack.mjs',
  'scripts/lib/icons-parse.mjs',
  'scripts/lib/icons-css.mjs',
  'scripts/lib/icons-host.mjs',
  'scripts/lib/dist-freshness.mjs',
  'scripts/plugin/index.cjs',
  'scripts/plugin/index.d.ts',
  'scripts/plugin/virtual-config.d.ts',
  'scripts/plugin/native',
]

const MANIFEST_NAME = '.source-manifest.json'

function normalize(relative) {
  return relative.split(path.sep).join('/')
}

/** 清单本身与原子落盘临时文件不算发布产物；check / build / 指纹三处共用同一口径。 */
export function isManifestArtifact(relative) {
  const name = normalize(relative)
  return name === MANIFEST_NAME || name === `${MANIFEST_NAME}.tmp`
}

async function collectFiles(root) {
  const found = []
  async function walk(relative) {
    const full = path.join(root, relative)
    let entry
    try {
      entry = await stat(full)
    } catch {
      return
    }
    if (entry.isDirectory()) {
      for (const child of await readdir(full, { withFileTypes: true })) {
        await walk(path.join(relative, child.name))
      }
      return
    }
    if (entry.isFile()) found.push(relative)
  }
  for (const input of SOURCE_INPUTS) await walk(input)
  return found.sort()
}

/** 源码内容指纹：路径稳定排序，值与 mtime 无关。 */
export async function collectSourceHashes(root) {
  const files = await collectFiles(root)
  const hashes = {}
  for (const relative of files) {
    const bytes = await readFile(path.join(root, relative))
    hashes[normalize(relative)] = createHash('sha256').update(bytes).digest('hex')
  }
  return hashes
}

/** 产物内容指纹：dist/ 下除清单本身与临时文件外全部纳入，防止只改产物也能过闸。 */
export async function collectArtifactHashes(root) {
  const dist = path.join(root, 'dist')
  const hashes = {}
  async function walk(relative) {
    const full = path.join(dist, relative)
    let entry
    try {
      entry = await stat(full)
    } catch {
      return
    }
    if (entry.isDirectory()) {
      for (const child of await readdir(full, { withFileTypes: true })) {
        await walk(path.join(relative, child.name))
      }
      return
    }
    if (!entry.isFile()) return
    const name = normalize(relative)
    if (isManifestArtifact(name)) return
    const bytes = await readFile(full)
    hashes[name] = createHash('sha256').update(bytes).digest('hex')
  }
  await walk('')
  return hashes
}

/** 构建末尾原子落盘：先写临时文件再改名，避免半份清单被门禁读到。 */
export async function writeDistManifest(root) {
  const sources = await collectSourceHashes(root)
  const artifacts = await collectArtifactHashes(root)
  const manifest = { version: 2, sources, artifacts }
  const target = path.join(root, 'dist', MANIFEST_NAME)
  const temporary = `${target}.tmp`
  await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`)
  await rename(temporary, target)
  return manifest
}

/** 读回清单；缺失、旧版或损坏返回 null，由门禁给出明确指引。 */
export function readDistManifest(root) {
  try {
    const parsed = JSON.parse(readFileSync(path.join(root, 'dist', MANIFEST_NAME), 'utf8'))
    if (parsed?.version !== 2) return null
    if (typeof parsed.sources !== 'object' || parsed.sources === null) return null
    if (typeof parsed.artifacts !== 'object' || parsed.artifacts === null) return null
    return parsed
  } catch {
    return null
  }
}

function changedNames(actual, expected) {
  const changed = []
  const names = new Set([...Object.keys(actual), ...Object.keys(expected)])
  for (const name of [...names].sort()) {
    if (actual[name] !== expected[name]) changed.push(name)
  }
  return changed
}

/** 门禁判定：清单缺失、源码漂移或产物被改动都要拒绝。 */
export function staleDistReasonByManifest(actualSources, manifest, actualArtifacts = {}) {
  if (manifest === null) return `dist/ 缺少或版本过旧的 ${MANIFEST_NAME}，请先 pnpm run build`
  const sourceChanged = changedNames(actualSources, manifest.sources)
  if (sourceChanged.length > 0) {
    const shown = sourceChanged.slice(0, 5).join(', ')
    return `dist/ 与源码内容不一致（${shown}${sourceChanged.length > 5 ? ` 等 ${sourceChanged.length} 个文件` : ''}），请先 pnpm run build`
  }
  const artifactChanged = changedNames(actualArtifacts, manifest.artifacts)
  if (artifactChanged.length > 0) {
    const shown = artifactChanged.slice(0, 5).join(', ')
    return `dist/ 产物与构建清单不一致（${shown}${artifactChanged.length > 5 ? ` 等 ${artifactChanged.length} 个文件` : ''}），请先 pnpm run build`
  }
  return null
}
