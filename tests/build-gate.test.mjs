import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  collectArtifactHashes, collectSourceHashes, newestMtimeMs, readDistManifest, staleDistReason, staleDistReasonByManifest, writeDistManifest,
} from '../scripts/lib/dist-freshness.mjs'

test('newestMtimeMs：递归取目录里最新的修改时间，空目录为 0', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mptk-fresh-'))
  try {
    assert.equal(await newestMtimeMs(dir), 0, '空目录没有产物时间')
    await mkdir(join(dir, 'nested'))
    const old = new Date('2020-01-01T00:00:00Z')
    const recent = new Date('2021-01-01T00:00:00Z')
    await writeFile(join(dir, 'a.js'), '')
    await writeFile(join(dir, 'nested', 'b.js'), '')
    await utimes(join(dir, 'a.js'), old, old)
    await utimes(join(dir, 'nested', 'b.js'), recent, recent)
    assert.equal(await newestMtimeMs(dir), recent.getTime(), '嵌套文件的时间也要算进去')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('staleDistReason：只有源码新于产物才拦，干净环境不重复报', () => {
  assert.equal(
    staleDistReason(2, 1, 10),
    'dist/ 比 src/ 旧：测试会跑旧产物，请先 pnpm run build',
    '源码比产物新必须拦下',
  )
  assert.equal(staleDistReason(1, 2, 10), null, '产物较新是正常状态')
  assert.equal(staleDistReason(2, 1, 0), null, '还没构建由 release 门禁负责，不能在这里报过期')
})

test('源码指纹：内容不变只改 mtime 不判过期', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mptk-finger-'))
  try {
    await mkdir(join(root, 'src'))
    await writeFile(join(root, 'src', 'a.ts'), 'export const a = 1\n')
    const first = await collectSourceHashes(root)
    const future = new Date('2030-01-01T00:00:00Z')
    await utimes(join(root, 'src', 'a.ts'), future, future)
    const second = await collectSourceHashes(root)
    assert.deepEqual(second, first, 'mtime 不进指纹')
    assert.equal(staleDistReasonByManifest(second, { version: 2, sources: first, artifacts: {} }), null)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('源码指纹：任一输入改一字节就报出路径', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mptk-finger-'))
  try {
    await mkdir(join(root, 'src'))
    await writeFile(join(root, 'src', 'a.ts'), 'export const a = 1\n')
    const before = await collectSourceHashes(root)
    await writeFile(join(root, 'src', 'a.ts'), 'export const a = 2\n')
    const reason = staleDistReasonByManifest(await collectSourceHashes(root), { version: 2, sources: before, artifacts: {} })
    assert.match(reason, /src\/a\.ts/)
    assert.match(reason, /pnpm run build/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('源码指纹：新增与删除输入文件都要拦', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mptk-finger-'))
  try {
    await mkdir(join(root, 'src'))
    await writeFile(join(root, 'src', 'a.ts'), 'a\n')
    const before = await collectSourceHashes(root)
    await writeFile(join(root, 'src', 'b.ts'), 'b\n')
    assert.match(staleDistReasonByManifest(await collectSourceHashes(root), { version: 2, sources: before, artifacts: {} }), /src\/b\.ts/)
    await rm(join(root, 'src', 'b.ts'))
    await rm(join(root, 'src', 'a.ts'))
    assert.match(staleDistReasonByManifest(await collectSourceHashes(root), { version: 2, sources: before, artifacts: {} }), /src\/a\.ts/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('构建清单：连写两次字节一致，读回后门禁通过', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mptk-finger-'))
  try {
    await mkdir(join(root, 'src'))
    await mkdir(join(root, 'dist'))
    await writeFile(join(root, 'src', 'a.ts'), 'export const a = 1\n')
    await writeDistManifest(root)
    const first = await readFile(join(root, 'dist', '.source-manifest.json'))
    await writeDistManifest(root)
    const second = await readFile(join(root, 'dist', '.source-manifest.json'))
    assert.equal(second.toString(), first.toString(), '清单不含时间戳，重复构建字节一致')
    assert.equal(
      staleDistReasonByManifest(await collectSourceHashes(root), readDistManifest(root), await collectArtifactHashes(root)),
      null,
    )
    assert.match(staleDistReasonByManifest({}, null), /缺少或版本过旧的 \.source-manifest\.json/, '缺清单必须拦')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('产物指纹：源码不动而 dist 文件被改坏也要拒绝', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mptk-finger-'))
  try {
    await mkdir(join(root, 'src'))
    await mkdir(join(root, 'dist', 'core', 'http'), { recursive: true })
    await writeFile(join(root, 'src', 'a.ts'), 'export const a = 1\n')
    await writeFile(join(root, 'dist', 'core', 'http', 'cache.js'), 'export const ok = 1\n')
    await writeDistManifest(root)
    const manifest = readDistManifest(root)
    assert.match(Object.keys(manifest.artifacts).join(','), /core\/http\/cache\.js/, '清单要记录产物内容')

    await writeFile(join(root, 'dist', 'core', 'http', 'cache.js'), 'export const ok = 2\n')
    const reason = staleDistReasonByManifest(
      await collectSourceHashes(root),
      manifest,
      await collectArtifactHashes(root),
    )
    assert.match(reason, /dist\/ 产物与构建清单不一致/, '源码没变也不能放行被改坏的产物')
    assert.match(reason, /core\/http\/cache\.js/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('门禁接线：check.mjs 真的用源码与产物双指纹判定，不是只测纯函数', async () => {
  const source = await readFile(new URL('../scripts/check.mjs', import.meta.url), 'utf8')
  assert.match(source, /import \{[^}]*collectArtifactHashes[^}]*\} from '\.\/lib\/dist-freshness\.mjs'/)
  assert.match(source, /staleDistReasonByManifest\(\s*await collectSourceHashes\(root\),\s*readDistManifest\(root\),\s*await collectArtifactHashes\(root\),\s*\)/)
  assert.match(source, /if \(reason !== null\) errors\.push\(reason\)/, '判定结果必须进入 errors，否则接线仍会被忽略')
})

test('缓存出口：CJS 与类型声明都暴露三个核心函数，不只是文件存在', async () => {
  const requireDist = createRequire(import.meta.url)
  const cacheCjs = requireDist('../dist/core/http/cache.cjs')
  for (const name of ['createHttpCache', 'cacheKeyOf', 'cacheScopeOf']) {
    assert.equal(typeof cacheCjs[name], 'function', `CJS 出口缺 ${name}`)
  }
  const declarations = await readFile(new URL('../dist/core/http/cache.d.ts', import.meta.url), 'utf8')
  for (const name of ['createHttpCache', 'cacheKeyOf', 'cacheScopeOf']) {
    assert.match(declarations, new RegExp(`\\b${name}\\b`), `类型声明缺 ${name}`)
  }
})
