/**
 * 演示站 catalog.ts 的共享加载器：按源码内容缓存转译与求值结果，避免每个用例重复编译。
 * 返回浅拷贝，防止用例改写顶层导出影响后续断言。
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from '@typescript/typescript6'
import { catalogModuleStub } from './kit-config.mjs'

const file = resolve(dirname(fileURLToPath(import.meta.url)), '../../demo/src/catalog.ts')
let cached = null

export function loadCatalog() {
  const source = readFileSync(file, 'utf8')
  if (cached === null || cached.source !== source) {
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    })
    const mod = { exports: {} }
    new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
    cached = { source, exports: mod.exports }
  }
  return { ...cached.exports }
}
