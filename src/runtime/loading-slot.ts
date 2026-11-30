import { createKitStore } from '../store/index.js'
import { nextGlobalSeq } from '../store/singleton.js'

export interface LoadingState {
  readonly active: boolean
  readonly count: number
}

export interface LoadingSlot {
  show(): number
  hide(id: number): boolean
  getSnapshot(): LoadingState
  subscribe(listener: () => void): () => void
}

/**
 * 全局唯一 loading 槽：句柄 id 配对，重复 hide / 未知 id 返回 false 且不误关别人的。
 * 计数归零才 inactive；状态真变了才通知，getSnapshot 引用稳定。
 *
 * state 直接就是对外快照：getSnapshot 原样返回 store 的 state 引用，不现场拼对象
 * （useSyncExternalStore 要求同值同引用，否则 React 报 getSnapshot 缓存错误）。
 * handles / seq 是命令层句柄计数，不属于要通知的快照，留闭包单例。
 * 工厂每次建独立实例：id 用挂在 globalThis 的序列，避免主包 / 分包各自从 0 计数撞到同一个 id。
 */
export function createLoadingSlot(): LoadingSlot {
  const handles = new Set<number>()
  let seq = 0
  const store = createKitStore<LoadingState>(
    () => ({ active: false, count: 0 }),
    { id: `loading.${nextGlobalSeq('loading')}` },
  )

  const refresh = (): void => {
    const state = store.getState()
    const active = handles.size > 0
    const count = handles.size
    if (state.active === active && state.count === count) return
    store.setState({ active, count })
  }

  return {
    show(): number {
      const id = ++seq
      handles.add(id)
      refresh()
      return id
    },
    hide(id: number): boolean {
      const removed = handles.delete(id)
      if (removed) refresh()
      return removed
    },
    getSnapshot(): LoadingState {
      return store.getState()
    },
    subscribe(listener: () => void): () => void {
      return store.subscribe(listener)
    },
  }
}
