#!/usr/bin/env node
// 分层测试入口：轻量并发、重型串行，避免多个重型测试同时拉起高 RSS 把开发机打进 swap。
//   node scripts/test.mjs              完整门禁（check → 轻量 → 重型 → demo tsc）
//   node scripts/test.mjs --fast       仅轻量单测，秒级局部反馈
//   node scripts/test.mjs --heavy      仅重型单测
//   node scripts/test.mjs --only <名>  仅跑文件名命中的单测（子串匹配）
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const all = readdirSync(join(root, 'tests')).filter((name) => name.endsWith('.test.mjs')).sort()

// 重型 = TS 真类型探针、jsdom 真挂载、esbuild 打包、CLI 端到端或真实 Toast 计时；串行执行。
const HEAVY = new Set([
  'card.test.mjs',
  'command-host.test.mjs',
  'core.test.mjs',
  'countdown.test.mjs',
  'kit-config-chain.test.mjs',
  'kit-page-scroll.test.mjs',
  'render-hooks.test.mjs',
  'tree-shaking.test.mjs',
  'ui.test.mjs',
])

const args = process.argv.slice(2)
const onlyIndex = args.indexOf('--only')
const filter = onlyIndex >= 0 ? args[onlyIndex + 1] : undefined
if (onlyIndex >= 0 && !filter) {
  console.error('[test] --only 需要一个文件名子串')
  process.exit(2)
}
const mode = args.find((arg) => ['--fast', '--heavy'].includes(arg)) ?? '--all'
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  return result.status ?? 1
}

function runFiles(files, concurrency) {
  if (files.length === 0) return 0
  return run(process.execPath, [
    '--import', './tests/register-css.mjs',
    '--test', `--test-concurrency=${concurrency}`,
    ...files.map((name) => `tests/${name}`),
  ])
}

const selected = filter ? all.filter((name) => name.includes(filter)) : all
if (selected.length === 0) {
  console.error(`[test] 没有匹配的文件：${filter}`)
  process.exit(2)
}
const light = selected.filter((name) => !HEAVY.has(name))
const heavy = selected.filter((name) => HEAVY.has(name))

let status = 0
if (mode === '--all' && !filter) status ||= run(process.execPath, ['scripts/check.mjs'])
if (mode !== '--heavy') status ||= runFiles(light, 2)
if (mode !== '--fast') status ||= runFiles(heavy, 1)
if (mode === '--all' && !filter) {
  status ||= run(pnpm, ['--filter', 'mp-taro-kit-demo', 'exec', 'tsc', '--noEmit', '-p', 'tsconfig.json'])
}
process.exit(status)
