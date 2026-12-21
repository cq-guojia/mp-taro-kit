/**
 * 生命周期核心：纯逻辑，不 import React / Taro，Node 单测可直接驱动。
 *
 * 页面核心把三相位串成一条链：启动门 → load → ready → show；hide / unload 作为页面事件
 * 排在同一队列里串行执行，保证 onShow → onHide → onUnload 的顺序。
 * 每个相位先跑行为 `on*`、再跑宿主回调、最后跑 `after*`；任一行为钩子返回 `false` 即停止后续相位。
 * 相位门只 resolve 不 reject：宿主回调抛错在核心内记日志，等门的子组件不会悬挂。
 *
 * 停止（`stop`）与卸载（`dispose`）都兑现全部门并停掉行为执行器；
 * 区别是停止会把 payload 交给页面 `onLifecycleStop` 与全局兜底，卸载只做清理。
 * 正常卸载（`unload`）先同步清本页资源并固定停止态，再异步跑完 onUnload 相位后收口。
 */
import { getLifecycleStopHandler } from '../app/lifecycle-stop.js'
import { getStartupReady } from '../app/startup.js'
import { createBehaviorRunner } from '../behaviors/runner.js'
import type {
  KitBehaviorHandles,
  KitBehaviorPageContext,
  KitBehaviorSelection,
} from '../behaviors/index.js'
import { sharedLoadingSlot } from '../loading/state.js'
import { releasePageShares } from '../share/registry.js'
import { currentPageKey, currentPageRoute } from '../utils/page-route.js'
import { runHostPhase } from './behavior-phase.js'
import {
  EMPTY_PAGE_PARAMS,
  publishPageScope,
  withdrawPageScope,
  type PageParams,
  type PageScope,
} from './page-scope.js'

const PAGE_LOG = '[mp-taro-kit/kit-page]'

const PAGE_ATTRIBUTE_HOOK_KEYS = ['onLoad', 'onReady', 'onShow', 'onHide', 'onUnload', 'onLifecycleStop'] as const

/** 补丁合并时跳过会触发原型链 setter / 污染原型的键。 */
const UNSAFE_PARAM_PATCH_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export interface PageLifecycleOptions {
  /** 页面创建、路由参数到手；启动门完成前不调用。 */
  onLoad?(params: Record<string, unknown>): void | Promise<void>
  /** 首帧渲染完成。 */
  onReady?(): void | Promise<void>
  /** 每次显示；首次显示会等 `onReady` 结束。 */
  onShow?(): void | Promise<void>
  /** 页面隐藏。 */
  onHide?(): void | Promise<void>
  /** 页面卸载；正常卸载时执行，停止后的清理不触发。 */
  onUnload?(): void | Promise<void>
  /** 停止后的善后：返回 `false` 表示自行接管，不再执行全局兜底。 */
  onLifecycleStop?(payload: unknown): unknown
  /** 行为调度：不写走默认；`null` 跳过全部；数组完整调度；对象只覆盖默认调度参数。 */
  behaviors?: KitBehaviorSelection
}

export interface PageLifecycleHandle {
  /** 本页路由（如 `pages/order/index`）：`onLoad` 认领身份时同步固定，之前为空串，之后不随导航漂移。 */
  readonly route: string
  /** 停止后续相位；幂等。页面不会自动消失，跳转由业务负责。 */
  stop(payload?: unknown): void
  /** 行为方法句柄；没注册行为时是空对象。 */
  readonly behaviors: KitBehaviorHandles
  /**
   * 六个生命周期钩子字段可写：支持先 `const page = usePageLifecycle()` 再属性赋值。
   * 入参写法 `usePageLifecycle({ onLoad() {} })` 继续有效，两种写法可混合（属性赋值覆盖入参）。
   */
  onLoad?(params: Record<string, unknown>): void | Promise<void>
  onReady?(): void | Promise<void>
  onShow?(): void | Promise<void>
  onHide?(): void | Promise<void>
  onUnload?(): void | Promise<void>
  onLifecycleStop?(payload: unknown): unknown
}

export interface PageLifecycleCore extends PageLifecycleHandle {
  /** 本页作用域：相位、show 事件与本页路由 / 参数快照的唯一来源。 */
  readonly scope: PageScope
  /** 当前登记用的页面 key（隐藏页认领真实身份后更新为真实 key）。 */
  readonly pageKey: string
  /** 每次渲染调一次：把作用域按当前页身份登记，供子组件读取。 */
  publish(): void
  update(options: PageLifecycleOptions): void
  /** 读取属性赋值来源的钩子快照（浅拷贝，供隐藏页核心合并用）。 */
  readAttributeHooks(): Partial<PageLifecycleOptions>
  /** 并入另一核心的属性赋值钩子：本核心已设置的键保持优先，只补本核心未设置的键。 */
  mergeAttributeHooks(source: PageLifecycleCore): void
  load(params?: Record<string, unknown>): void
  ready(): void
  show(): void
  hide(): void
  /** 晚挂载兜底：跳过尚未启动的 load；`readyPassed` 明确表示页面已过 onReady 时才一并跳过 ready。
   *  正常小程序顺序是 onLoad → onShow → onReady，onShow 先到不能据此跳过 ready。 */
  settleMissedPhases(readyPassed?: boolean): void
  /** 隐藏页晚挂载回到前台时认领当前页身份，把临时作用域迁到真实页面 key（可显式传入已解析的真实 key）。 */
  adoptCurrentPageKey(key?: string): string
  /** 页面卸载：先同步清本页资源并停止后续相位，再异步执行 onUnload 相位后收口。 */
  unload(): void
  dispose(): void
}

export interface ComponentLifecycleOptions {
  /** 页面对应相位兑现后调用；组件没有路由参数。 */
  onLoad?(): void | Promise<void>
  /** 页面对应相位兑现后调用。 */
  onReady?(): void | Promise<void>
  /** 页面每次显示后调用。 */
  onShow?(): void | Promise<void>
  /** 停止后的善后；只影响本组件。 */
  onLifecycleStop?(payload: unknown): unknown
  behaviors?: KitBehaviorSelection
}

export interface ComponentLifecycleHandle {
  stop(payload?: unknown): void
  readonly behaviors: KitBehaviorHandles
  /**
   * 四个组件生命周期钩子字段可写：支持先 `const comp = useComponentLifecycle()` 再属性赋值。
   * 入参写法继续有效，两种写法可混合。
   */
  onLoad?(): void | Promise<void>
  onReady?(): void | Promise<void>
  onShow?(): void | Promise<void>
  onLifecycleStop?(payload: unknown): unknown
}

export interface ComponentLifecycleCore extends ComponentLifecycleHandle {
  update(options: ComponentLifecycleOptions): void
  load(): void
  ready(): void
  show(): void
  /** 卸载作废：停掉行为执行器，让等待中的相位恢复后不再执行后续钩子，不触发 onLifecycleStop。 */
  dispose(): void
  /** 重新激活（React StrictMode 会模拟卸载后复挂）：解除卸载中止，恢复行为执行器。 */
  activate(): void
}

interface Gate {
  readonly promise: Promise<void>
  readonly resolve: () => void
}

function gate(): Gate {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

export function createPageLifecycle(
  options: PageLifecycleOptions,
  initialPageKey?: string,
  deferredIdentity = false,
): PageLifecycleCore {
  // 可变 options 对象：入参写法 update 时合并，phase 执行时读它拿最新闭包。
  const mutableOptions: PageLifecycleOptions = { ...options }
  // 属性赋值写法写入的钩子独立存放：update(options) 只替换入参来源，不会把属性赋值冲掉。
  const attrHooks: Partial<PageLifecycleOptions> = {}
  const readOnLoad = () => attrHooks.onLoad ?? mutableOptions.onLoad
  const readOnReady = () => attrHooks.onReady ?? mutableOptions.onReady
  const readOnShow = () => attrHooks.onShow ?? mutableOptions.onShow
  const readOnHide = () => attrHooks.onHide ?? mutableOptions.onHide
  const readOnUnload = () => attrHooks.onUnload ?? mutableOptions.onUnload
  const readOnLifecycleStop = () => attrHooks.onLifecycleStop ?? mutableOptions.onLifecycleStop
  let stopped = false
  let disposed = false
  let startupFailed = false
  let unloading = false
  let loadStarted = false
  let readyStarted = false
  let loadSkipped = false
  let readySkipped = false
  let shown = false
  let visible = false
  let pageKey = ''
  let pinnedKey = initialPageKey
  let deferred = deferredIdentity
  let published = false
  const publishedKeys = new Set<string>()
  let routeSnapshot = ''
  let paramsSnapshot: PageParams = EMPTY_PAGE_PARAMS
  let pendingShows = 0
  let eventQueue: Promise<void> = Promise.resolve()
  const showListeners = new Set<() => void>()
  const runner = createBehaviorRunner(
    () => mutableOptions.behaviors,
    'page',
    () => ({ route: routeSnapshot, params: paramsSnapshot }),
  )
  const loadGate = gate()
  const readyGate = gate()
  const showGate = gate()

  const scope: PageScope = {
    load: loadGate.promise,
    ready: readyGate.promise,
    firstShow: showGate.promise,
    readRoute: () => routeSnapshot,
    readParams: () => paramsSnapshot,
    hasShown: () => shown,
    isVisible: () => visible,
    isShowPending: () => pendingShows > 0,
    subscribeShow(listener) {
      if (stopped || startupFailed || disposed || unloading) return () => {}
      showListeners.add(listener)
      return () => {
        showListeners.delete(listener)
      }
    },
    stopped: () => stopped || startupFailed || disposed || unloading,
  }

  const isActive = (): boolean => !stopped && !startupFailed && !disposed && !unloading && !runner.halted()
  const isUnloadActive = (): boolean => !stopped && !startupFailed && !disposed && !runner.halted()
  const isGone = (): boolean => stopped || startupFailed || disposed || unloading

  function settle(): void {
    loadGate.resolve()
    readyGate.resolve()
    showGate.resolve()
  }

  function settleMissedPhases(readyPassed = false): void {
    if (isGone()) return
    if (!loadStarted) {
      loadSkipped = true
      loadGate.resolve()
    }
    if (readyPassed && !readyStarted) {
      readySkipped = true
      readyGate.resolve()
    }
  }

  function clearLoading(): void {
    if (pageKey === '') return
    sharedLoadingSlot().clear(pageKey)
  }

  function clearShares(): void {
    if (pageKey === '') return
    releasePageShares(pageKey)
  }

  function clearShowListeners(): void {
    showListeners.clear()
  }

  /** onLoad 时本页在栈顶：同步固定本页路由，之后所有读取使用同一快照。 */
  function captureRoute(): void {
    if (routeSnapshot !== '') return
    if (pageKey !== '' && currentPageKey() !== pageKey) return
    routeSnapshot = currentPageRoute()
  }

  function emitShow(): void {
    if (isGone()) return
    shown = true
    visible = true
    for (const listener of [...showListeners]) {
      try {
        listener()
      } catch (error) {
        console.error(`${PAGE_LOG} show listener`, error)
      }
    }
  }

  /**
   * 发布页面作用域。渲染期走非强制模式：认领过真实身份后就不再跟着当前栈顶走
   * （被保留在栈里的页也会因全局状态重渲染），空身份页允许补取一次真实身份。
   * onLoad 走强制模式：此时本页已在栈顶，首帧若认错身份在这里纠正。
   */
  function publishScopeKey(key: string): void {
    pageKey = publishPageScope(scope, key)
    publishedKeys.add(pageKey)
    published = true
  }

  function withdrawPublished(): void {
    if (!published) return
    for (const key of publishedKeys) withdrawPageScope(key, scope)
    publishedKeys.clear()
    published = false
  }

  function publishTo(force: boolean): void {
    if (deferred && force) return
    const key = force ? currentPageKey() : (pinnedKey ?? currentPageKey())
    if (!force && published) {
      if (pageKey !== '' && key !== pageKey) return
      if (pageKey === key) return
    }
    // 更换身份：旧位置那张作用域要撤掉，否则旧 key 会一直读到本页的作用域。
    if (published && pageKey !== key) {
      for (const oldKey of publishedKeys) withdrawPageScope(oldKey, scope)
      publishedKeys.clear()
    }
    publishScopeKey(key)
  }

  const core: PageLifecycleCore = {
    scope,
    get pageKey() {
      return pageKey
    },
    get route() {
      // 只返回 onLoad 认领身份时同步固定的快照；不在后续任意时刻反查全局栈顶。
      return routeSnapshot
    },
    get behaviors() {
      return runner.handles()
    },
    // 六个生命周期钩子：getter 先看属性赋值（优先），再退回入参 options；setter 写入属性赋值来源。
    get onLoad() { return readOnLoad() },
    set onLoad(v) { attrHooks.onLoad = v },
    get onReady() { return readOnReady() },
    set onReady(v) { attrHooks.onReady = v },
    get onShow() { return readOnShow() },
    set onShow(v) { attrHooks.onShow = v },
    get onHide() { return readOnHide() },
    set onHide(v) { attrHooks.onHide = v },
    get onUnload() { return readOnUnload() },
    set onUnload(v) { attrHooks.onUnload = v },
    get onLifecycleStop() { return readOnLifecycleStop() },
    set onLifecycleStop(v) { attrHooks.onLifecycleStop = v },
    publish() {
      publishTo(false)
    },
    update(next) {
      // 完全替换语义：先删 mutableOptions 里 next 不包含的键，再 assign。
      // 只作用于入参来源；属性赋值来源独立存放在 attrHooks，不会被这里冲掉。
      for (const key of Object.keys(mutableOptions)) {
        if (!(key in next)) delete mutableOptions[key as keyof PageLifecycleOptions]
      }
      Object.assign(mutableOptions, next)
    },
    readAttributeHooks() {
      return { ...attrHooks }
    },
    mergeAttributeHooks(source) {
      const sourceHooks = source.readAttributeHooks() as Record<string, unknown>
      const target = attrHooks as Record<string, unknown>
      for (const key of PAGE_ATTRIBUTE_HOOK_KEYS) {
        if (target[key] === undefined && sourceHooks[key] !== undefined) {
          target[key] = sourceHooks[key]
        }
      }
    },
    load(params) {
      if (deferred || loadStarted || loadSkipped || isGone()) return
      loadStarted = true
      // onLoad 时本页已在栈顶：按当前身份强制认领，纠正首帧可能认错的身份。
      publishTo(true)
      captureRoute()
      const mutableParams: Record<string, unknown> = { ...(params ?? {}) }
      void (async () => {
        try {
          await getStartupReady()
        } catch {
          // init 失败：启动层已记日志，这里只负责停下页面相位。
          startupFailed = true
          settle()
          clearShowListeners()
          clearShares()
          clearLoading()
          return
        }
        if (!isActive()) {
          settle()
          return
        }
        try {
          // 启动门通过后先冻结原始 params 的**拷贝**给 scope —— getStartupReady 之后到 merge 之前的窗口期，
          // scope.readParams() 读到的至少是 Taro 原始 params，不是空对象。
          // 必须 freeze 拷贝、不动 mutableParams 本身，否则后面 Object.assign 它会炸。
          paramsSnapshot = Object.freeze({ ...mutableParams })
          // 跑 behaviors.onLoad，收集返回的 params 补丁（plain object）
          const patches = await runner.before('load')
          // undefined 值 → delete（支持补丁删除原始系统参数，如 scene/_inviter）；其他正常覆盖
          for (const patch of patches) {
            for (const [k, v] of Object.entries(patch)) {
              // 跳过 __proto__ / constructor / prototype，避免普通对象赋值触发原型 setter
              if (UNSAFE_PARAM_PATCH_KEYS.has(k)) continue
              if (v === undefined) delete mutableParams[k]
              else mutableParams[k] = v
            }
          }
          // freeze 最终快照：所有补丁合并后的只读值，宿主 onLoad 与后续 scope.readParams() 统一读它
          paramsSnapshot = Object.freeze(mutableParams)
          await runHostPhase(runner, 'load', () => {
            readOnLoad()?.(paramsSnapshot)
          }, PAGE_LOG, isActive)
        } finally {
          loadGate.resolve()
        }
      })()
    },
    ready() {
      if (deferred || readyStarted || readySkipped || isGone()) return
      readyStarted = true
      void (async () => {
        await loadGate.promise
        if (!isActive()) {
          readyGate.resolve()
          return
        }
        try {
          await runHostPhase(runner, 'ready', () => readOnReady()?.(), PAGE_LOG, isActive)
        } finally {
          readyGate.resolve()
        }
      })()
    },
    show() {
      if (isGone()) return
      pendingShows += 1
      eventQueue = eventQueue
        .then(async () => {
          let counted = true
          try {
            settleMissedPhases(false)
            await loadGate.promise
            await readyGate.promise
            if (isGone()) return
            if (!runner.halted()) {
              await runHostPhase(runner, 'show', () => readOnShow()?.(), PAGE_LOG, isActive)
            }
            if (isGone()) return
            pendingShows -= 1
            counted = false
            // 行为中止只跳过页面自己的 onShow 宿主；页面已显示这一事实仍派发给子组件。
            emitShow()
          } finally {
            if (counted) pendingShows -= 1
            showGate.resolve()
          }
        })
        .catch((error) => {
          console.error(`${PAGE_LOG} show`, error)
        })
    },
    hide() {
      if (isGone()) return
      visible = false
      eventQueue = eventQueue
        .then(async () => {
          settleMissedPhases(false)
          await loadGate.promise
          await readyGate.promise
          visible = false
          if (!isActive()) return
          await runHostPhase(runner, 'hide', () => readOnHide()?.(), PAGE_LOG, isActive)
        })
        .catch((error) => {
          console.error(`${PAGE_LOG} hide`, error)
        })
    },
    settleMissedPhases,
    adoptCurrentPageKey(nextKey?: string) {
      if (!deferred) return pageKey
      deferred = false
      pinnedKey = undefined
      const key = nextKey !== undefined && nextKey !== '' ? nextKey : currentPageKey()
      // 保留隐藏期的临时 key 作为别名：KitPage 子树的 PageKeyContext 仍指向同一张作用域对象，
      // 避免认领身份时子组件重订阅造成同一次 show 补跑两遍；真实页 key 同步登记给页面级消费者。
      if (!published || key !== pageKey) publishScopeKey(key)
      settleMissedPhases(true)
      return pageKey
    },
    unload() {
      if (disposed || unloading) return
      if (stopped || startupFailed || runner.halted()) {
        core.dispose()
        return
      }
      unloading = true
      visible = false
      withdrawPublished()
      settle()
      clearLoading()
      clearShares()
      clearShowListeners()
      eventQueue = eventQueue
        .then(async () => {
          if (!isUnloadActive()) return
          await runHostPhase(runner, 'unload', () => readOnUnload()?.(), PAGE_LOG, isUnloadActive)
        })
        .catch((error) => {
          console.error(`${PAGE_LOG} unload`, error)
        })
        .finally(() => {
          core.dispose()
        })
    },
    stop(payload) {
      if (stopped || startupFailed || unloading) return
      stopped = true
      visible = false
      const snapshotRoute = routeSnapshot
      settle()
      runner.halt()
      clearLoading()
      clearShowListeners()
      clearShares()
      void (async () => {
        let result: unknown
        const hook = readOnLifecycleStop()
        if (typeof hook === 'function') {
          try {
            result = await hook(payload)
          } catch (error) {
            console.error(`${PAGE_LOG} onLifecycleStop`, error)
          }
        }
        // 善后期间页面已经卸载：不再执行全局兜底。
        if (disposed || result === false) return
        const global = getLifecycleStopHandler()
        if (global === null) return
        try {
          await global(payload, { route: snapshotRoute })
        } catch (error) {
          console.error(`${PAGE_LOG} kitPage.onLifecycleStop`, error)
        }
      })()
    },
    dispose() {
      if (disposed) return
      disposed = true
      visible = false
      withdrawPublished()
      if (stopped) return
      stopped = true
      settle()
      runner.halt()
      clearLoading()
      clearShowListeners()
      clearShares()
    },
  }

  return core
}

export function createComponentLifecycle(
  options: ComponentLifecycleOptions,
  readContext: () => KitBehaviorPageContext = () => ({ route: '', params: EMPTY_PAGE_PARAMS }),
): ComponentLifecycleCore {
  const mutableOptions: ComponentLifecycleOptions = { ...options }
  // 属性赋值写法写入的钩子独立存放：update(options) 只替换入参来源，不会把属性赋值冲掉。
  const attrHooks: Partial<ComponentLifecycleOptions> = {}
  const readOnLoad = () => attrHooks.onLoad ?? mutableOptions.onLoad
  const readOnReady = () => attrHooks.onReady ?? mutableOptions.onReady
  const readOnShow = () => attrHooks.onShow ?? mutableOptions.onShow
  const readOnLifecycleStop = () => attrHooks.onLifecycleStop ?? mutableOptions.onLifecycleStop
  const runner = createBehaviorRunner(() => mutableOptions.behaviors, 'component', readContext)
  let stopped = false
  let disposed = false
  let loadStarted = false
  let readyStarted = false
  let showQueue: Promise<void> = Promise.resolve()
  let loadGate = gate()
  let readyGate = gate()

  const isActive = (): boolean => !stopped && !disposed && !runner.halted()
  const settleGates = (): void => {
    loadGate.resolve()
    readyGate.resolve()
  }

  const core: ComponentLifecycleCore = {
    get behaviors() {
      return runner.handles()
    },
    // 四个组件生命周期钩子：getter 先看属性赋值（优先），再退回入参 options；setter 写入属性赋值来源。
    get onLoad() { return readOnLoad() },
    set onLoad(v) { attrHooks.onLoad = v },
    get onReady() { return readOnReady() },
    set onReady(v) { attrHooks.onReady = v },
    get onShow() { return readOnShow() },
    set onShow(v) { attrHooks.onShow = v },
    get onLifecycleStop() { return readOnLifecycleStop() },
    set onLifecycleStop(v) { attrHooks.onLifecycleStop = v },
    update(next) {
      // 完全替换语义：同页面生命周期 update，只作用于入参来源。
      for (const key of Object.keys(mutableOptions)) {
        if (!(key in next)) delete mutableOptions[key as keyof ComponentLifecycleOptions]
      }
      Object.assign(mutableOptions, next)
    },
    load() {
      if (!isActive() || loadStarted) return
      loadStarted = true
      void (async () => {
        try {
          await runHostPhase(runner, 'load', () => readOnLoad()?.(), PAGE_LOG, isActive)
        } finally {
          loadGate.resolve()
        }
      })()
    },
    ready() {
      if (!isActive() || readyStarted) return
      readyStarted = true
      void (async () => {
        try {
          if (loadStarted) await loadGate.promise
          if (!isActive()) return
          await runHostPhase(runner, 'ready', () => readOnReady()?.(), PAGE_LOG, isActive)
        } finally {
          readyGate.resolve()
        }
      })()
    },
    show() {
      if (!isActive()) return
      showQueue = showQueue
        .then(async () => {
          if (loadStarted) await loadGate.promise
          if (readyStarted) await readyGate.promise
          if (!isActive()) return
          await runHostPhase(runner, 'show', () => readOnShow()?.(), PAGE_LOG, isActive)
        })
        .catch((error) => {
          console.error(`${PAGE_LOG} show`, error)
        })
    },
    stop(payload) {
      if (stopped || disposed) return
      stopped = true
      settleGates()
      runner.halt()
      void (async () => {
        const hook = readOnLifecycleStop()
        if (typeof hook !== 'function') return
        try {
          await hook(payload)
        } catch (error) {
          console.error(`${PAGE_LOG} onLifecycleStop`, error)
        }
      })()
    },
    dispose() {
      disposed = true
      settleGates()
      runner.halt()
    },
    activate() {
      if (stopped || !disposed) return
      disposed = false
      loadStarted = false
      readyStarted = false
      loadGate = gate()
      readyGate = gate()
      runner.reset()
    },
  }

  return core
}
