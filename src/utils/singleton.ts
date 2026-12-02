/**
 * 跨副本单例：Symbol.for 挂在当前 JS 运行时的 globalThis 上，懒建、已存在直接返回。
 * 解决的是「同一进程里库被打进两份」，不是持久化——冷启动后重新建一遍。
 * key 统一带 mptk/ 前缀，避免与其他库撞符号。
 *
 * 真源在 utils 层（零依赖）：store / storage / runtime / app 都要用跨副本状态，
 * 放在 store 会让更底层的 storage 反向依赖它。
 */
export function createSingleton<T>(key: string, create: () => T): T {
  const symbol = Symbol.for(`mptk/${key}`)
  const registry = globalThis as unknown as Record<symbol, T | undefined>
  if (Reflect.has(registry, symbol)) return registry[symbol] as T
  const created = create()
  registry[symbol] = created
  return created
}

/** 仅供 resetKitForTests 使用：丢弃单例引用，避免 registry 清空后仍有旧 store 存活。 */
export function deleteSingleton(key: string): void {
  // 只删实例槽位；mptk/seq/* 绝不归零，否则复位后 id 复用会撞上存活闭包。
  delete (globalThis as unknown as Record<symbol, unknown>)[Symbol.for(`mptk/${key}`)]
}

/**
 * 跨副本共享的自增序列。模块级 let 在主包 / 分包各打一份时会从 0 重来，
 * 序列必须挂 globalThis 才不会让两个副本拿到同一个 id。
 */
export function nextGlobalSeq(key: string): number {
  const symbol = Symbol.for(`mptk/seq/${key}`)
  const registry = globalThis as unknown as Record<symbol, number | undefined>
  const next = (registry[symbol] ?? 0) + 1
  registry[symbol] = next
  return next
}
