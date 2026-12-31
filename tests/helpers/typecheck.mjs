/**
 * 宿主真类型环境探针：共享 tsconfig 解析与不可变声明文件的 SourceFile 缓存。
 * 每个探针仍用独立 Program，避免 declare module 全局增强在不同用例间串味。
 */
import ts from '@typescript/typescript6'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile)
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
const baseOptions = parsed.options
const sourceFileCache = new Map()

function isImmutableDecl(file) {
  return /(?:^|[/\\])lib\.[^/\\]+\.d\.ts$/.test(file)
    || (file.endsWith('.d.ts') && /[/\\](?:node_modules|dist)[/\\]/.test(file))
}

export function typeDiagnostics(probe, source, extraOptions = {}) {
  const options = { ...baseOptions, noEmit: true, ...extraOptions }
  const kind = probe.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const host = ts.createCompilerHost(options)
  const original = host.getSourceFile.bind(host)
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) => {
    if (file === probe) return ts.createSourceFile(file, source, languageVersion, true, kind)
    if (isImmutableDecl(file)) {
      const key = `${languageVersion}:${file}`
      let cached = sourceFileCache.get(key)
      if (cached === undefined) {
        cached = original(file, languageVersion, onError, false)
        if (cached !== undefined) sourceFileCache.set(key, cached)
      }
      return cached
    }
    return original(file, languageVersion, onError, shouldCreateNewSourceFile)
  }
  host.fileExists = (file) => file === probe || ts.sys.fileExists(file)
  host.readFile = (file) => (file === probe ? source : ts.sys.readFile(file))
  return ts
    .getPreEmitDiagnostics(ts.createProgram([probe], options, host))
    .map((item) => ts.flattenDiagnosticMessageText(item.messageText, ' '))
}
