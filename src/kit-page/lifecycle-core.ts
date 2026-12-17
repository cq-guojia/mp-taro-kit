/**
 * 生命周期核心：纯逻辑，不 import React / Taro，Node 单测可直接驱动。
 *
 * 页面核心把三相位串成一条链：启动门 → load → ready → show。
 * 每个相位先跑行为 `on*`、再跑宿主回调、最后跑 `after*`；任一行为钩子返回 `false` 即停止后续相位。
 * 相位门只 resolve 不 reject：宿主回调抛错在核心内记日志，等门的子组件不会悬挂。
 *
 * 停止（`stop`）与卸载（`dispose`）都兑现全部门并停掉行为执行器；
 * 区别是停止会把 payload 交给页面 `onLifecycleStop` 与全局兜底，卸载只做清理。
 */
import { getLifecycleStopHandler } from '../app/lifecycle-stop.js'
import { getStartupReady } from '../app/startup.js'
import { createBehaviorRunner } from '../behaviors/runner.js'
import type { KitBehaviorHandles, KitBehaviorSelection } from '../behaviors/index.js'
import { sharedLoadingSlot } from '../loading/state.js'
import { releasePageShares } from '../share/registry.js'
import { currentPageKey, currentPageRoute } from '../utils/page-route.js'
import { runHostPhase } from './behavior-phase.js'
import { publishPagePhases, withdrawPagePhases, type PagePhases } from './page-phase.js'

const PAGE_LOG = '[mp-taro-kit/kit-page]'

export interface PageLifecycleOptions {
  /** 页面创建、路由参数到手；启动门完成前不调用。 */
  onLoad?(params: Record<string, unknown>): void | Promise<void>
  /** 首帧渲染完成。 */
  onReady?(): void | Promise<void>
  /** 每次显示；首次显示会等 `onReady` 结束。 */
  onShow?(): void | Promise<void>
  /** 停止后的善后：返回 `false` 表示自行接管，不再执行全局兜底。 */
  onLifecycleStop?(payload: unknown): unknown
  /** 多套行为：分组名 → 参数。单套不写。 */
  behaviors?: KitBehaviorSelection
}

export interface PageLifecycleHandle {
  /** 本页路由（如 `pages/order/index`）：`onLoad` 之后首次读取时取一次，之前为空串，之后不随导航漂移。 */
  readonly route: string
  /** 停止后续相位；幂等。页面不会自动消失，跳转由业务负责。 */
  stop(payload?: unknown): void
  /** 行为方法句柄；没注册行为时是空对象。 */
  readonly behaviors: KitBehaviorHandles
}

export interface PageLifecycleCore extends PageLifecycleHandle {
  readonly phases: PagePhases
  /** 每次渲染调一次：把相位表按当前页身份登记，供子组件读取。 */
  publish(): void
  update(options: PageLifecycleOptions): void
  load(params?: Record<string, unknown>): void
  ready(): void
  show(): void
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
}

export interface ComponentLifecycleCore extends ComponentLifecycleHandle {
  update(options: ComponentLifecycleOptions): void
  load(): void
  ready(): void
  show(): void
  /** 卸载作废：让等待中的相位恢复后不再执行后续钩子，不触发 onLifecycleStop。 */
  dispose(): void
  /** 重新激活（React StrictMode 会模拟卸载后复挂）。 */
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

export function createPageLifecycle(options: PageLifecycleOptions): PageLifecycleCore {
  let current = options
  const runner = createBehaviorRunner(current.behaviors, 'page')
  const loadGate = gate()
  const readyGate = gate()
  const showGate = gate()
  let stopped = false
  let disposed = false
  let startupFailed = false
  let loadStarted = false
  let readyStarted = false
  let showRunning = false
  let pageKey = ''
  let published = false
  let claimed = false
  let routeSnapshot = ''

  const phases: PagePhases = {
    load: loadGate.promise,
    ready: readyGate.promise,
    show: showGate.promise,
    stopped: () => stopped || startupFailed,
  }

  const isActive = (): boolean => !stopped && !startupFailed && !runner.halted()

  function settle(): void {
    loadGate.resolve()
    readyGate.resolve()
    showGate.resolve()
  }

  function clearLoading(): void {
    if (pageKey === '') return
    sharedLoadingSlot().clear(pageKey)
  }

  function clearShares(): void {
    if (pageKey === '') return
    releasePageShares(pageKey)
  }

  /**
   * 发布相位表。渲染期走非强制模式：认领过真实身份后就不再跟着当前栈顶走
   * （被保留在栈里的页也会因全局状态重渲染），空身份页允许补取一次真实身份。
   * onLoad 走强制模式：此时本页已在栈顶，首帧若认错身份在这里纠正。
   */
  function publishTo(force: boolean): void {
    const key = currentPageKey()
    if (!force && published) {
      if (pageKey !== '' && key !== pageKey) return
      if (pageKey === key) return
    }
    // 更换身份：旧位置那张表要撤掉，否则旧 key 会一直读到本页的表。
    if (published && pageKey !== key) withdrawPagePhases(pageKey, phases)
    pageKey = publishPagePhases(phases, key)
    published = true
    if (force) claimed = true
  }

  const core: PageLifecycleCore = {
    phases,
    get route() {
      if (routeSnapshot !== '') return routeSnapshot
      // onLoad 之前不采信：首帧渲染时栈顶可能还是上一页，此时读到的是别页路由。
      // onLoad 时本页一定在栈顶，从那时起取一次，之后固定。
      if (!claimed) return ''
      routeSnapshot = currentPageRoute()
      return routeSnapshot
    },
    get behaviors() {
      return runner.handles()
    },
    publish() {
      publishTo(false)
    },
    update(next) {
      current = next
    },
    load(params) {
      if (loadStarted) return
      loadStarted = true
      // onLoad 时本页已在栈顶：按当前身份强制认领，纠正首帧可能认错的身份。
      publishTo(true)
      void (async () => {
        try {
          await getStartupReady()
        } catch {
          // init 失败：启动层已记日志，这里只负责停下页面相位。
          startupFailed = true
          settle()
          clearShares()
          return
        }
        if (!isActive()) {
          settle()
          return
        }
        try {
          await runHostPhase(runner, 'load', () => current.onLoad?.(params ?? {}), PAGE_LOG, isActive)
        } finally {
          loadGate.resolve()
        }
      })()
    },
    ready() {
      if (readyStarted) return
      readyStarted = true
      void (async () => {
        await loadGate.promise
        if (!isActive()) {
          readyGate.resolve()
          return
        }
        try {
          await runHostPhase(runner, 'ready', () => current.onReady?.(), PAGE_LOG, isActive)
        } finally {
          readyGate.resolve()
        }
      })()
    },
    show() {
      if (showRunning) return
      showRunning = true
      void (async () => {
        await loadGate.promise
        await readyGate.promise
        if (!isActive()) {
          showRunning = false
          showGate.resolve()
          return
        }
        try {
          await runHostPhase(runner, 'show', () => current.onShow?.(), PAGE_LOG, isActive)
        } finally {
          showRunning = false
          showGate.resolve()
        }
      })()
    },
    stop(payload) {
      if (stopped || startupFailed) return
      stopped = true
      settle()
      runner.halt()
      clearLoading()
      clearShares()
      void (async () => {
        let result: unknown
        const hook = current.onLifecycleStop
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
          await global(payload, { route: core.route })
        } catch (error) {
          console.error(`${PAGE_LOG} kitPage.onLifecycleStop`, error)
        }
      })()
    },
    dispose() {
      disposed = true
      if (published) {
        withdrawPagePhases(pageKey, phases)
        published = false
      }
      if (stopped) return
      stopped = true
      settle()
      runner.halt()
      clearLoading()
      clearShares()
    },
  }

  return core
}

export function createComponentLifecycle(options: ComponentLifecycleOptions): ComponentLifecycleCore {
  let current = options
  const runner = createBehaviorRunner(current.behaviors, 'component')
  let stopped = false
  let disposed = false
  let loadStarted = false
  let readyStarted = false
  let showRunning = false

  const isActive = (): boolean => !stopped && !disposed && !runner.halted()

  const core: ComponentLifecycleCore = {
    get behaviors() {
      return runner.handles()
    },
    update(next) {
      current = next
    },
    load() {
      if (!isActive() || loadStarted) return
      loadStarted = true
      void runHostPhase(runner, 'load', () => current.onLoad?.(), PAGE_LOG, isActive)
    },
    ready() {
      if (!isActive() || readyStarted) return
      readyStarted = true
      void runHostPhase(runner, 'ready', () => current.onReady?.(), PAGE_LOG, isActive)
    },
    show() {
      if (!isActive() || showRunning) return
      showRunning = true
      void (async () => {
        try {
          await runHostPhase(runner, 'show', () => current.onShow?.(), PAGE_LOG, isActive)
        } finally {
          showRunning = false
        }
      })()
    },
    stop(payload) {
      if (stopped || disposed) return
      stopped = true
      runner.halt()
      void (async () => {
        const hook = current.onLifecycleStop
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
    },
    activate() {
      if (!stopped) disposed = false
    },
  }

  return core
}
