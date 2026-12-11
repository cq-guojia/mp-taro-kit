import { createSingleton, nextGlobalSeq } from '../utils/singleton.js'

export interface LoadingState {
  readonly active: boolean
  readonly count: number
}

/** 句柄登记项：谁发起的（scope）与幂等标识（key）。 */
interface LoadingHandle {
  readonly scope: string
  readonly key?: string
}

export interface LoadingSlot {
  /**
   * scope 是页面实例 id；不传表示无页面归属（拿不到页面身份的兜底场景）。
   * key 是页内幂等标识：同页同 key 再调返回同一个句柄，不叠计数——
   * 连点 / 重复提交不会把计数堆成需要关好几次才消失。
   */
  show(scope?: string, key?: string): number
  hide(id: number): boolean
  /** 清掉某页的句柄（不传则全清），返回实际清掉的数量；页面卸载时用它回收。 */
  clear(scope?: string): number
  /** 全局快照：任意页还有句柄就是 active。 */
  getSnapshot(): LoadingState
  /** 按页快照：消费端只画自己那页的等待，避免 A 页的等待画到 B 页。 */
  getScopeSnapshot(scope: string): LoadingState
  subscribe(listener: () => void): () => void
}

/**
 * 全局唯一 loading 槽：ui 的订阅与 core 的请求开关共用同一份计数。
 * 跨副本单例，主包 / 分包各打一份库也只算一套句柄。
 *
 * 零依赖实现（不挂 store）：`core/http` 的 `loading` 开关也要用它，
 * 走 store 会把第三方状态库拖进请求内核的依赖图。
 */
export function sharedLoadingSlot(): LoadingSlot {
  return createSingleton('loading-slot', createLoadingSlot)
}

/**
 * 仅供单测清空全局状态；产品代码不要调用。
 * @internal d.ts 里不出现，避免被当成业务 API。
 */
export function resetLoadingForTests(): void {
  sharedLoadingSlot().clear()
}


/**
 * 句柄 id 配对，重复 hide / 未知 id 返回 false 且不误关别人的；计数归零才 inactive。
 *
 * 句柄带页面 scope：同一页里重复点同一个按钮（同 key）不会叠出多个句柄，
 * A 页的 submit 与 B 页的 submit 是互不相干的两个等待。
 *
 * 对外快照不现场拼对象（useSyncExternalStore 要求同值同引用，否则 React 报 getSnapshot 缓存错误）：
 * 全局快照与每页快照都缓存，只有自身值变化时才换新引用。
 * id 用挂在 globalThis 的序列，避免主包 / 分包各自从 1 计数撞到同一个 id。
 */
export function createLoadingSlot(): LoadingSlot {
  const handles = new Map<number, LoadingHandle>()
  /** `${scope}\u0000${key}` → 仍在生效的句柄 id。隐藏时一并清掉，不残留指向已释放 id 的索引。 */
  const keyIndex = new Map<string, number>()
  /** 每个 scope 上一次算出的快照，值没变就复用同一个引用。 */
  const scopeSnapshots = new Map<string, LoadingState>()
  const listeners = new Set<() => void>()
  // 空快照每实例一份：跨副本各建一个槽时，彼此的 getSnapshot 不能是同一个引用。
  const idle: LoadingState = { active: false, count: 0 }
  let globalSnapshot: LoadingState = idle

  const keyOf = (scope: string, key: string): string => `${scope}\u0000${key}`

  const countOf = (scope?: string): LoadingState => {
    let count = 0
    for (const handle of handles.values()) {
      if (scope === undefined || handle.scope === scope) count += 1
    }
    return count === 0 ? idle : { active: true, count }
  }

  /**
   * 句柄一变就通知：全局值可能原地不动（A 页关一个、B 页同时开一个），
   * 但按页快照已经变了，漏通知会让订阅方停在旧画面。
   *
   * 顺序必须是「先写新快照、再通知」：订阅者在回调里读 getScopeSnapshot，
   * 此时缓存若还是旧对象，useSyncExternalStore 的 Object.is 会判定没变，
   * 最后一次归零通知被吞，界面停在加载中。
   */
  const refresh = (): void => {
    const next = countOf()
    if (globalSnapshot.active !== next.active || globalSnapshot.count !== next.count) {
      globalSnapshot = next
    }
    for (const scope of [...scopeSnapshots.keys()]) {
      const scoped = countOf(scope)
      const prev = scopeSnapshots.get(scope)
      // 回到空闲态也删：页面 id 每次 navigate 都是新的，只留活着的会让这张表无界增长。
      if (!scoped.active) scopeSnapshots.delete(scope)
      else if (prev === undefined || prev.count !== scoped.count) scopeSnapshots.set(scope, scoped)
    }
    for (const listener of [...listeners]) listener()
  }

  const drop = (id: number): boolean => {
    const handle = handles.get(id)
    if (handle === undefined) return false
    handles.delete(id)
    if (handle.key !== undefined) keyIndex.delete(keyOf(handle.scope, handle.key))
    return true
  }

  return {
    show(scope = '', key?: string): number {
      if (key !== undefined) {
        const existing = keyIndex.get(keyOf(scope, key))
        if (existing !== undefined) return existing
      }
      const id = nextGlobalSeq('loading')
      const handle: LoadingHandle = key === undefined ? { scope } : { scope, key }
      handles.set(id, handle)
      if (key !== undefined) keyIndex.set(keyOf(scope, key), id)
      refresh()
      return id
    },
    hide(id: number): boolean {
      const removed = drop(id)
      if (removed) refresh()
      return removed
    },
    clear(scope?: string): number {
      let removed = 0
      for (const [id, handle] of [...handles]) {
        if (scope !== undefined && handle.scope !== scope) continue
        if (drop(id)) removed += 1
      }
      if (removed > 0) refresh()
      return removed
    },
    getSnapshot(): LoadingState {
      return globalSnapshot
    },
    getScopeSnapshot(scope: string): LoadingState {
      const cached = scopeSnapshots.get(scope)
      if (cached !== undefined) return cached
      const snapshot = countOf(scope)
      // 空闲快照不缓存：每个页面渲染都会查一次，而页面 id 每次 navigate 都是新的，
      // 缓存空闲态会让这张表随访问过的页面数无界增长。
      if (snapshot.active) scopeSnapshots.set(scope, snapshot)
      return snapshot
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
