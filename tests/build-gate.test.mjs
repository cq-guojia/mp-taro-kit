import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newestMtimeMs, staleDistReason } from '../scripts/lib/dist-freshness.mjs'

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
