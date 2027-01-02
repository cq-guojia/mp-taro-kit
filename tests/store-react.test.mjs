/**
 * store/react 绑定层自检：根工作区没有 react，故把 dist 的 React 出口打包，
 * 用 react stub 驱动 hook，验证 defineKitStore 复用注册表、bound hook 读值、persist 属性迁移。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const STUB = `
export function useSyncExternalStore(subscribe, getSnapshot) {
  globalThis.__mptkSub = subscribe
  return getSnapshot()
}
export function useCallback(fn) { return fn }
export function useDebugValue() {}
`

async function loadBundle() {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-store-react-'))
  try {
    const stub = join(dir, 'react-stub.mjs')
    const out = join(dir, 'store', 'store-react.mjs')
    writeFileSync(stub, STUB)
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir')
    // 按 dist 的目录层次镜像：store/*.js 里的 ../utils/singleton.js 才不会解析到别处。
    mkdirSync(join(dir, 'store'), { recursive: true })
    mkdirSync(join(dir, 'utils'), { recursive: true })
    // dist/store/react.js 是 ESM，把它的 `from 'react'` 换成本地 stub；其余相对依赖原样保留。
    for (const file of ['core.js', 'index.js', 'with-middleware.js', 'registry.js']) {
      writeFileSync(join(dir, 'store', file), readFileSync(join(root, 'dist/store', file)))
    }
    // 单例真源在 utils：必须一起搬进隔离目录。
    writeFileSync(join(dir, 'utils/singleton.js'), readFileSync(join(root, 'dist/utils/singleton.js')))
    const source = readFileSync(join(root, 'dist/store/react.js'), 'utf8')
    const patched = source.replace(/from\s+["']react["']/g, `from ${JSON.stringify(stub)}`)
    writeFileSync(out, patched)
    const heavy = await import(`file://${join(dir, 'store', 'with-middleware.js')}?t=${Date.now()}`)
    return { ...(await import(`file://${out}?t=${Date.now()}`)), createKitStore: heavy.default.createKitStore }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('store/react 产物带 hook，不泄漏 zustand 上游类型名', () => {
  const mod = readFileSync(join(root, 'dist/store/react.js'), 'utf8')
  const decl = readFileSync(join(root, 'dist/store/react.d.ts'), 'utf8')
  assert.match(mod, /useSyncExternalStore/)
  assert.match(mod, /createKitStore/)
  assert.doesNotMatch(decl, /StoreApi|StateCreator|from ["']zustand/)
  assert.match(decl, /defineKitStore/)
  assert.match(decl, /useKitStore/)
})

test('defineKitStore：bound hook 读值，同 id 复用注册表，store 方法挂在 hook 上', async () => {
  const { defineKitStore } = await loadBundle()
  const useUser = defineKitStore(
    (set) => ({ n: 0, setN: (n) => set({ n }) }),
    { id: 'react-user' },
  )
  assert.equal(typeof useUser, 'function')
  assert.equal(useUser((s) => s.n), 0, 'bound hook 无订阅字样也能读到当前值')
  assert.equal(typeof useUser.getState, 'function', 'store 方法挂在 hook 上')
  assert.equal(typeof useUser.setState, 'function')
  assert.equal(typeof useUser.subscribe, 'function')
  assert.equal(typeof globalThis.__mptkSub, 'function', 'hook 内部完成订阅')

  useUser.getState().setN(7)
  assert.equal(useUser((s) => s.n), 7, '改值后 bound hook 读到新值')

  const again = defineKitStore(
    (set) => ({ n: 0, setN: (n) => set({ n }) }),
    { id: 'react-user' },
  )
  assert.equal(again.getState(), useUser.getState(), '同 id 两个 bound hook 指向同一 store')
})

test('defineKitStore：persist 非枚举属性原样迁移到 bound hook', async () => {
  const { defineKitStore, createKitStore } = await loadBundle()
  const data = new Map()
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  }
  const usePersisted = defineKitStore(
    () => ({ n: 0 }),
    { id: 'react-persist', persist: { name: 'mptk.react-persist', storage } },
    createKitStore,
  )
  assert.equal(typeof usePersisted.persist?.hasHydrated, 'function', 'persist 挂在 bound hook 上')
  assert.equal(
    Object.getOwnPropertyDescriptor(usePersisted, 'persist')?.enumerable,
    false,
    'persist 保持非枚举，官方 Object.assign 会漏',
  )
})

test('useKitStore：对已有 store 用 selector 读值', async () => {
  const { defineKitStore, useKitStore } = await loadBundle()
  const store = defineKitStore(() => ({ name: '张三', age: 18 }), { id: 'react-use-store' })
  assert.equal(useKitStore(store, (s) => s.name), '张三')
  assert.equal(useKitStore(store), store.getState())
})
