import { createSingleton } from '../utils/singleton.js'
import { createHttp } from './client.js'
import type { HttpInstance, HttpInstanceOptions } from './types.js'

interface HttpRegistrySlot {
  instances: Record<string, HttpInstance>
}

/**
 * 命名实例表走跨副本单例：主包 / 分包各打一份库也共用同一批实例，
 * 业务任意模块 getHttp(name) 拿到的是同一个对象（缓存 / 去重 / 鉴权都在实例上）。
 */
function slot(): HttpRegistrySlot {
  return createSingleton<HttpRegistrySlot>('core/http-registry', () => ({
    instances: Object.create(null) as Record<string, HttpInstance>,
  }))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto = Object.getPrototypeOf(value) as object | null
  return proto === Object.prototype || proto === null
}

/**
 * 应用级 http 配置：整体替换命名实例表。先在临时表里建好并校验全部实例，
 * 任一 options 非法时旧表原样保留；instances 必须是普通对象（非数组），否则替换前抛错。
 * 传空表即清空；不自动建默认实例。
 */
export function configureHttp(options: { instances: Record<string, HttpInstanceOptions> }): void {
  const source: unknown = options?.instances
  if (!isPlainObject(source)) {
    throw new TypeError('[mp-taro-kit/http] instances 必须是 Record<string, HttpInstanceOptions> 普通对象')
  }
  const next: Record<string, HttpInstance> = Object.create(null) as Record<string, HttpInstance>
  for (const [name, instanceOptions] of Object.entries(source)) {
    next[name] = createHttp(instanceOptions as HttpInstanceOptions)
  }
  slot().instances = next
}

/** 按名字取完整 HttpInstance；名字没配过就抛错并列出当前可用名字。 */
export function getHttp(name: string): HttpInstance {
  const instances = slot().instances
  // 只认自有键（显式列键，不借 in 的原型链、也不靠值的真假）；命名实例表很小，线性判定足够。
  if (!Object.keys(instances).includes(name)) {
    const available = Object.keys(instances)
    throw new Error(
      `[mp-taro-kit/http] 未配置的 http 实例 "${name}"，当前可用名字：${available.length === 0 ? '（无）' : available.join(', ')}`,
    )
  }
  return instances[name]
}

/** 仅供 resetKitForTests：清空命名实例表，不从 http 出口再开复位钩子。 */
export function resetHttpRegistryForTests(): void {
  slot().instances = Object.create(null) as Record<string, HttpInstance>
}
