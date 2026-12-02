/** 命名空间：把业务域前缀和 key 拼成平台键，大小写与转义只有一处真源。 */
import { DEFAULT_STORAGE_PREFIX } from './prefix.js'
import { errorOf } from './result.js'

/**
 * 前缀由调用方带进来，storage 层不读全局配置。
 * 不传时用库内置默认值，叶子出口因此可以脱离运行时装配独立使用。
 */
export interface KeyScope {
  readonly prefix?: string
}

function prefixOf(scope?: KeyScope): string {
  return scope?.prefix ?? DEFAULT_STORAGE_PREFIX
}

export function storagePrefix(scope?: KeyScope): string {
  return prefixOf(scope)
}

/**
 * namespace 是键路径的一段，不允许含分隔符 ':'。
 * 否则 namespace `order` 会把 `order:legacy` 的键判成自己的，clear 时误删别人的数据。
 */
export function assertNamespace(namespace: string): void {
  if (typeof namespace !== 'string' || namespace.length === 0) {
    throw errorOf('invalid-key', 'storage namespace 必须是非空字符串')
  }
  if (namespace.includes(':')) {
    throw errorOf('invalid-key', 'storage namespace 不能包含 ":"（与平台键分隔符同字符，会让相邻域互相误删）')
  }
}

/** 拼接规则：prefix + namespace + ':' + encodeURIComponent(key)。 */
export function prefixedKey(namespace: string, key: string, scope?: KeyScope): string {
  assertNamespace(namespace)
  if (typeof key !== 'string' || key.length === 0) {
    throw errorOf('invalid-key', 'storage key 必须是非空字符串')
  }
  return `${prefixOf(scope)}${namespace}:${encodeURIComponent(key)}`
}

/**
 * 取本域平台键的业务键部分；不属于本域返回 null。
 * 业务 key 经 encodeURIComponent，裸 ':' 只可能是相邻命名空间（如 order:legacy）的分隔符，
 * 不能只看前缀，否则 keys / clear / cleanup 会把别人的键当自己的删掉。
 */
function tailOf(namespace: string, platformKey: string, scope?: KeyScope): string | null {
  const head = namespaceHead(namespace, scope)
  if (!platformKey.startsWith(head)) return null
  const tail = platformKey.slice(head.length)
  return tail.length === 0 || tail.includes(':') ? null : tail
}

/** 判断平台键是否属于本命名空间（用于 clear 只清本域）。 */
export function inNamespace(namespace: string, platformKey: string, scope?: KeyScope): boolean {
  return tailOf(namespace, platformKey, scope) !== null
}

/** namespace 前缀，拼接与解析共用这一处真源。 */
export function namespaceHead(namespace: string, scope?: KeyScope): string {
  return `${prefixOf(scope)}${namespace}:`
}

/** 从平台键还原业务键名（只读展示用，不参与读写判定）。 */
export function unprefixedKey(namespace: string, platformKey: string, scope?: KeyScope): string | null {
  const tail = tailOf(namespace, platformKey, scope)
  if (tail === null) return null
  try {
    return decodeURIComponent(tail)
  } catch {
    return tail
  }
}

