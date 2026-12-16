import { canonicalUrl } from './url.js'

/**
 * 传输 / 解析口径的默认归一：不写与显式写默认值等价。
 * 只服务于键计算，不改实际发到平台的字段；不同口径仍是不同键。
 */
export function normalizeTransportShape(
  dataType: 'json' | 'text' | undefined,
  responseType: 'text' | 'arraybuffer' | undefined,
): { dataType: 'json' | 'text'; responseType: 'text' | 'arraybuffer' } {
  return { dataType: dataType ?? 'json', responseType: responseType ?? 'text' }
}

/** 平台缓存开关默认关：不写与显式 false 等价，只有 true 才分键。 */
function normalizeEnableCache(enableCache: boolean | undefined): boolean {
  return enableCache ?? false
}

/**
 * 并发去重：只合并「同一请求此刻还在飞」的调用，不做任何落地缓存。
 *
 * 对齐 axios-cache-interceptor / SWR / TanStack Query 的口径：
 * - 只认幂等只读方法（GET / HEAD），POST 一次调用就是一次意图，合并会吞掉副作用；
 * - 命中后返回同一个 Promise，settle 即删表，后续同 key 请求重新发；
 * - 调用方共享同一个响应对象（按只读对待），各自的 hooks / 鉴权 / 计数照常跑。
 */
export const DEDUPE_METHODS: readonly string[] = ['GET', 'HEAD']

export function isDedupeMethod(method: string): boolean {
  return DEDUPE_METHODS.includes(method)
}

/**
 * 稳定序列化：对象键排序后再拼接，避免 `{a,b}` 与 `{b,a}` 被当成两个 key。
 * 只服务于去重键，不承诺与 JSON.stringify 等价。
 *
 * 只接受原始值、Date、数组与普通对象：二进制 / Map / 类实例无法用廉价方式区分内容，
 * 一律抛错让调用方放弃去重——宁可少合并一次，也不能把两个不同的请求合成一个假命中。
 * 循环引用同样会抛 RangeError；两种情况都由 sendOnce 兜住。
 */
export function stableStringify(value: unknown): string {
  if (value === null) return 'null'
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value)
    case 'number':
      // NaN / Infinity 用类型前缀与数字区分，避免和字符串 'NaN' 撞键
      return Number.isFinite(value) ? String(value) : `number:${String(value)}`
    case 'boolean':
      return value ? 'true' : 'false'
    case 'bigint':
      return `${value}n`
    case 'undefined':
      return 'undefined'
    case 'object':
      // null 已在函数开头处理；其余对象走下面的结构序列化
      break
    default:
      throw new TypeError(`[mp-taro-kit/http] 去重键不支持 ${typeof value} 值`)
  }
  // switch 的 default 已把非对象分支全部抛掉；显式收窄，避免 unknown 继续下传
  const objectValue = value as object
  if (Object.prototype.toString.call(objectValue) === '[object Date]') {
    return `date:${(objectValue as Date).toISOString()}`
  }
  if (Array.isArray(objectValue)) {
    return `[${(objectValue as readonly unknown[]).map(stableStringify).join(',')}]`
  }
  const proto = Object.getPrototypeOf(objectValue)
  if (proto !== null && proto !== Object.prototype) {
    throw new TypeError('[mp-taro-kit/http] 去重键只接受普通对象、数组、Date 与原始值')
  }
  const record = objectValue as Record<string, unknown>
  const keys = Object.keys(record).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`
}

/** 去重键的组成：只放稳定字段，不放鉴权 / hook 注入的易变头。 */
export interface DedupeKeyParts {
  readonly method: string
  readonly url: string
  readonly data: unknown
  /** 调用方显式给的头（默认值 + 实例 + 单次），不含 beforeRequest 注入与鉴权头。 */
  readonly header: Record<string, string> | undefined
  /**
   * 最终生效的 `authorization`（含 hook 注入）：身份维度必须区分会话，
   * 但只取这一个稳定头——签名 / 时间戳 / trace 这类每请求变化的头仍然不进键。
   */
  readonly authorization?: string
  readonly timeout?: number
  readonly responseType?: 'text' | 'arraybuffer'
  readonly dataType?: 'json' | 'text'
  readonly enableCache?: boolean
  /** 身份作用域：默认取鉴权头指纹，可由实例 `cacheScope` 覆盖。 */
  readonly scope: string
}

/**
 * 出站请求的去重键。
 *
 * 不纳入最终请求头：鉴权头与 `beforeRequest` 注入的签名 / 时间戳 / trace 每次都变，
 * 纳进去等于在「每请求签名」的服务端上去重永远不命中。身份改用稳定作用域（鉴权头指纹或
 * 显式 `cacheScope`）加最终 `authorization`（hook 里改 token 也能分键），与请求缓存同一口径；
 * 调用方显式给的头仍然分键，租户 / 灰度这类只靠头区分的请求不会被错误合并。
 * 纳入 timeout / responseType / dataType / enableCache：传输与解析口径不同，不能互相顶替；
 * 其中 enableCache 按「默认关」归一：不写与显式 false 等价，显式 true 仍是不同键。
 * 不纳入 signal：带 signal 的请求在入口就被排除在去重之外（见 client），不会走到这里。
 */
export function dedupeKey(parts: DedupeKeyParts): string {
  const shape = normalizeTransportShape(parts.dataType, parts.responseType)
  return stableStringify({
    method: parts.method,
    url: canonicalUrl(parts.url),
    data: parts.data,
    header: parts.header,
    authorization: parts.authorization,
    timeout: parts.timeout,
    responseType: shape.responseType,
    dataType: shape.dataType,
    enableCache: normalizeEnableCache(parts.enableCache),
    scope: parts.scope,
  })
}
