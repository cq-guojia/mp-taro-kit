/**
 * 测试共用的 peer 解析：react 是库 peer，从 root / demo 的 node_modules 再退到 pnpm store 解析同一份实例。
 * 必须在 registerHooks 之前调用——hook 里再调 createRequire().resolve() 会重入 ESM loader 并死锁。
 */
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** 包内子路径都有具名物理文件，pnpm store 回退必须补齐扩展名，否则会拼出不存在的无后缀路径。 */
const NAMED = new Map([
  ['/server', 'server.node.js'],
  ['/client', 'client.js'],
  ['/jsx-runtime', 'jsx-runtime.js'],
  ['/jsx-dev-runtime', 'jsx-dev-runtime.js'],
])

/** 把要被 ESM hook 短接的 specifier 预先解析成 file URL 表，避免在 hook 里重入 loader。 */
export function preResolve(root, specifiers) {
  const resolveFrom = makeResolver(root)
  return new Map(specifiers.map((specifier) => [specifier, pathToFileURL(resolveFrom(specifier)).href]))
}

export function makeResolver(root) {
  const reqs = [join(root, 'package.json'), join(root, 'demo/package.json')]
    .filter((file) => existsSync(file))
    .map((file) => createRequire(file))
  return (specifier) => {
    for (const req of reqs) {
      try {
        return req.resolve(specifier)
      } catch {
        /* 换下一个解析基准 */
      }
    }
    const pnpm = join(root, 'node_modules/.pnpm')
    if (existsSync(pnpm)) {
      const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]
      const sub = specifier.slice(name.length)
      const storeName = name.replace('/', '+')
      const hit = readdirSync(pnpm).find((entry) => entry === name || entry.startsWith(`${name}@`)
        || entry === storeName || entry.startsWith(`${storeName}@`))
      if (hit !== undefined) {
        const dir = join(pnpm, hit, 'node_modules', name)
        const file = sub === '' ? join(dir, 'index.js') : NAMED.has(sub) ? join(dir, NAMED.get(sub)) : join(dir, sub.slice(1))
        if (existsSync(file)) return file
      }
    }
    throw new Error(`测试环境解析不到 ${specifier}：请先 pnpm install`)
  }
}
