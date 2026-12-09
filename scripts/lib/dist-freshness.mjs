import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** 目录下所有文件的最新修改时间（ms）；空目录返回 0。保留给既有测试与调用方。 */
export async function newestMtimeMs(dir) {
  let newest = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const nested = await newestMtimeMs(full)
      if (nested > newest) newest = nested
      continue
    }
    const { mtimeMs } = await stat(full)
    if (mtimeMs > newest) newest = mtimeMs
  }
  return newest
}

/**
 * 产物过期判定（mtime 版）：保留函数兼容旧测试，门禁已改用内容指纹。
 * 没有产物时返回 null——那是「还没构建」，由 release 门禁单独报，不在这里重复。
 */
export function staleDistReason(newestSource, newestArtifact, artifacts) {
  if (artifacts === 0) return null
  return newestSource > newestArtifact ? 'dist/ 比 src/ 旧：测试会跑旧产物，请先 pnpm run build' : null
}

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
  'scripts/plugin/index.cjs',
  'scripts/plugin/index.d.ts',
]

const MANIFEST_NAME = '.source-manifest.json'

function normalize(relative) {
  return relative.split(path.sep).join('/')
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

/** 构建末尾原子落盘：先写临时文件再改名，避免半份清单被门禁读到。 */
export async function writeDistManifest(root) {
  const hashes = await collectSourceHashes(root)
  const target = path.join(root, 'dist', MANIFEST_NAME)
  const temporary = `${target}.tmp`
  await writeFile(temporary, `${JSON.stringify({ version: 1, hashes }, null, 2)}\n`)
  await rename(temporary, target)
  return hashes
}

/** 读回清单；缺失或损坏返回 null，由门禁给出明确指引。 */
export function readDistManifest(root) {
  try {
    const parsed = JSON.parse(readFileSync(path.join(root, 'dist', MANIFEST_NAME), 'utf8'))
    if (parsed?.version !== 1 || typeof parsed.hashes !== 'object' || parsed.hashes === null) return null
    return parsed
  } catch {
    return null
  }
}

/** 门禁判定：清单缺失或任一构建输入内容漂移都要拒绝。 */
export function staleDistReasonByManifest(actual, manifest) {
  if (manifest === null) return `dist/ 缺少 ${MANIFEST_NAME}，请先 pnpm run build`
  const expected = manifest.hashes
  const changed = []
  const names = new Set([...Object.keys(actual), ...Object.keys(expected)])
  for (const name of [...names].sort()) {
    if (actual[name] !== expected[name]) changed.push(name)
  }
  if (changed.length === 0) return null
  const shown = changed.slice(0, 5).join(', ')
  return `dist/ 与源码内容不一致（${shown}${changed.length > 5 ? ` 等 ${changed.length} 个文件` : ''}），请先 pnpm run build`
}
