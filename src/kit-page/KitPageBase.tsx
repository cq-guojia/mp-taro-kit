/**
 * 页面基类：业务页面 extends 本类后照常写 onWillMount / onDidMount / onDidShow，
 * 页面里不出现任何启动代码（没有 awaitStartup / useStartup）。
 *
 * Base 内部把三个相位串成一条链，链头是应用级 startup.init：
 *   init 兑现 → onWillMount → onDidMount → onDidShow
 * init 失败则整条链不调用任何页面钩子（停在启动页）。
 *
 * 等待 = await Promise，不是阻塞主线程。相位 promise 只 resolve，不 reject：
 * 页面钩子自己抛的错在这里打日志后继续，不让后续相位悬挂。
 * 相位表在构造期发布给页面壳，供继承 KitComponentBase 的子组件消费；页面消费方不感知。
 * 页面卸载时 settle 全部相位并注销本页表项：子组件 await 不会悬挂，表也不随导航无界增长。
 *
 * 业务行为（behaviors）在 createKitApp 一处注册：每个相位先跑行为的 on*、再跑页面自己的钩子、
 * 最后跑行为的 after*；选择字段 behaviors 只在相位期读，构造期读不到派生类字段。
 *
 * 停止：`stopLifecycle(payload)` 停止后续相位（卸载照常），再把 payload 交给
 * `onLifecycleStop` 与全局 `kitPage.onLifecycleStop`；页面不自动跳转，是否退出由业务负责。
 */
import { Component } from 'react'
import type { ReactNode } from 'react'
import { getStartupReady } from '../app/startup.js'
import { createBehaviorRunner } from '../behaviors/runner.js'
import type { KitBehaviorGroups, KitBehaviorMethods, KitBehaviorSelection } from '../behaviors/index.js'
import { setPageGates, deletePageGates, ownsPageGates, type PageGates } from './page-gates.js'
import { runHostPhase } from './behavior-phase.js'
import { currentPageKey, currentPageRoute } from '../utils/page-route.js'
import { sharedLoadingSlot } from '../loading/state.js'
import { getLifecycleStopHandler } from '../app/lifecycle-stop.js'
import { dispatchShare, registerPageShare, releaseShare, type ShareRegistration } from '../share/registry.js'
import type { KitShareSource } from '../share/types.js'

type Phase = { promise: Promise<void>; resolve: () => void }

function phase(): Phase {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

// biome-ignore lint/suspicious/noUnsafeDeclarationMerging: 类型合并只为把行为注入的 this.<方法>() 暴露给消费方，运行时由执行器注入
export class KitPageBase<P = Record<string, unknown>, S = Record<string, unknown>> extends Component<P, S> {
  /** 装载前：init 兑现后调用。 */
  onWillMount?(): void | Promise<void>
  /** 装载：等 onWillMount 相位结束再调用。 */
  onDidMount?(): void | Promise<void>
  /** 每次显示：等前两个相位结束再调用。 */
  onDidShow?(): void | Promise<void>
  /** 分享配置：不写 / false = 不打开；true / 对象 / 同步函数 = 打开，点击时求值。 */
  share?: KitShareSource
  /** 业务行为选择：多套时写 `{ <分组>: <参数> }`；单套不写。只在相位期读取。 */
  behaviors?: KitBehaviorSelection
  /**
   * 本页路由：构造期先取一次，身份重试期间可能还是空串，首次读取时补取；
   * 一旦拿到就不再变化（不随后续导航漂移）。
   */
  get route(): string {
    if (this.routeSnapshot === '') this.routeSnapshot = this.routeIfCurrent()
    return this.routeSnapshot
  }

  /**
   * 只在「栈顶仍是本页」时才读路由。
   * 停止回调里可能已经跳转，此时栈顶是别的页；不校验身份就会把新页路由记成本页路由。
   * 身份还没就绪（空 key）时照常读，交给调用方按空串降级。
   */
  private routeIfCurrent(): string {
    if (this.registeredKey !== '' && currentPageKey() !== this.registeredKey) return ''
    return currentPageRoute()
  }

  /**
   * 停止后的善后：`stopLifecycle` 触发，返回 `false` 表示不执行全局 `kitPage.onLifecycleStop`。
   * 其他返回值忽略；跳转由这里自己负责（基类不猜）。
   */
  onLifecycleStop?(payload: unknown): unknown

  private readonly willMount = phase()
  private readonly didMount = phase()
  private readonly didShow = phase()
  private readonly behaviorRunner = createBehaviorRunner(this, 'page')
  /** 本实例在门表里的登记身份：同 key 被后构造的实例覆盖时，用它判定「这张表还是我的」。 */
  private readonly gatesToken: object = {}
  private readonly gates: PageGates
  private routeSnapshot = currentPageRoute()
  private started = false
  /** 卸载（含严格模式模拟卸载）：卸载路径专用，可被复挂复位。 */
  private stopped = false
  /** 启动门失败：不可复位，与卸载分开，避免复挂把启动失败一起清掉。 */
  private startupFailed = false
  private lifecycleStopped = false
  private gatesRegistered = false
  private didMountRan = false
  /** 本次显示的三相是否在跑：`onDidShow` 每次显示都要跑，不能像 didMount 那样一生一次。 */
  private didShowRunning = false
  private registeredKey = ''
  private loadingClearTimer: ReturnType<typeof setTimeout> | null = null
  private shareRegistration: ShareRegistration | null = null

  constructor(props: P) {
    super(props)
    // 相位表在构造期登记：子组件挂载晚于页面构造，取到的就是本页这张表。
    // 记下 key 与 token：卸载时按这两个身份回收，不能用那时的栈顶身份。
    this.gates = {
      willMount: this.willMount.promise,
      didMount: this.didMount.promise,
      didShow: this.didShow.promise,
      stopped: () => this.startupFailed || this.stopped || this.lifecycleStopped,
    }
    // 构造期先登记一次；cWM 会按当时的真实身份再登记一次（后写者胜）。
    this.claimGates()
    const proto = Object.getPrototypeOf(this) as { onShareAppMessage?: unknown } | null
    if (proto === null || typeof proto.onShareAppMessage !== 'function') {
      ;(this as unknown as { onShareAppMessage: (payload: unknown) => unknown }).onShareAppMessage = (
        payload: unknown,
      ) => {
        // 停止 / 卸载 / 启动失败三种「不该再产出内容」都要挡住
        if (this.startupFailed || this.stopped || this.lifecycleStopped) return undefined
        return dispatchShare(this.registeredKey, payload)
      }
    }
    // 构造期先起跑，保证 onWillMount 之前 init 已在等待中；componentWillMount 再调是空操作。
    this.start()
  }

  componentWillMount(): void {
    // 构造期身份可能还没就绪，StrictMode / 同 route 重建也可能先构造后丢弃：
    // 真正挂载时按当前身份强制登记，保证注册表里留下的是活实例这张表。
    this.claimGates()
    this.start()
  }

  /**
   * 按当前身份把本页这张门表与分享登记进去（后登记者即当前活实例）。
   * 身份变了要回收旧 key，空身份也要回收（否则空身份门会一直指向本页）；
   * 回收只认自己的 token，删不掉别的实例的表。分享登记被停止 / 卸载回收过时在这里补回。
   * 注：分享闭包点击时才读 this.share，派生类字段在 super 之后初始化也没关系。
   */
  private claimGates(): void {
    const previousKey = this.registeredKey
    const key = setPageGates(this.gates, this.gatesToken)
    this.gatesRegistered = true
    if (key !== previousKey) {
      this.registeredKey = key
      deletePageGates(previousKey, this.gatesToken)
    }
    if (this.shareRegistration !== null && this.shareRegistration.key === key) return
    if (this.shareRegistration !== null) releaseShare(this.shareRegistration)
    this.shareRegistration = registerPageShare(key, () => this.share, 'base')
  }

  private isActive(): boolean {
    return !this.startupFailed && !this.stopped && !this.lifecycleStopped && !this.behaviorRunner.halted()
  }

  private start(): void {
    if (this.started) return
    this.started = true
    void (async () => {
      try {
        await getStartupReady()
      } catch {
        // init 失败：启动层已记日志，这里只负责停下页面相位。
        // 单独记 startupFailed：卸载标志会被严格模式复挂复位，启动失败不能跟着被清掉。
        this.startupFailed = true
        this.willMount.resolve()
        this.didMount.resolve()
        this.didShow.resolve()
        return
      }
      // 卸载发生在 init 等待期间：门已由 componentWillUnmount 兑现，别再调页面钩子。
      if (!this.isActive()) return
      try {
        await runHostPhase(this.behaviorRunner, 'willMount', this, '[kit-page-base]', () => this.isActive())
      } catch (error) {
        console.error('[kit-page-base] onWillMount', error)
      } finally {
        this.willMount.resolve()
      }
    })()
  }

  componentWillUnmount(): void {
    // 卸载后页面钩子不再跑；先置 stopped 再兑现三门，让还在 await 的子组件取到跳过标记。
    this.stopped = true
    this.willMount.resolve()
    this.didMount.resolve()
    this.didShow.resolve()
    if (this.gatesRegistered) {
      // 本页 loading 没有界面宿主替它收尾：只有确认门表还是自己的才清，避免误清新实例的等待。
      // 延后一拍：严格模式「模拟卸载 → 复挂」时不能把首帧发起的等待抹掉（复挂会取消这个定时器）。
      if (this.registeredKey !== '' && ownsPageGates(this.registeredKey, this.gatesToken)) {
        this.scheduleLoadingClear(this.registeredKey)
      }
      deletePageGates(this.registeredKey, this.gatesToken)
      this.gatesRegistered = false
    }
    if (this.shareRegistration !== null) {
      releaseShare(this.shareRegistration)
      this.shareRegistration = null
    }
  }

  private scheduleLoadingClear(key: string): void {
    if (this.loadingClearTimer !== null) clearTimeout(this.loadingClearTimer)
    // 抓取当时那个 slot 实例：定时器跨过一次 reset / 页面重建后不能再清别人的表
    const slot = sharedLoadingSlot()
    this.loadingClearTimer = setTimeout(() => {
      this.loadingClearTimer = null
      slot.clear(key)
    }, 0)
  }

  componentDidMount(): void {
    if (this.loadingClearTimer !== null) {
      // 复挂：撤销模拟卸载时的延迟清理，首帧等待句柄继续有效
      clearTimeout(this.loadingClearTimer)
      this.loadingClearTimer = null
    }
    // StrictMode 会「挂载 → 模拟卸载 → 再挂载」：cWM 不会重跑，门表与分享已在 cWU 里被回收。
    // 这里只补回注册表，不重跑相位（相位跑过就算过，重跑会让副作用双发）；启动失败不在此列。
    // 身份晚到不在这里补登记：定时器无法判断「现在栈顶还是不是本页」，会挂到别的页上。
    if (!this.startupFailed && !this.lifecycleStopped && this.stopped) {
      this.stopped = false
      this.claimGates()
    }
    if (this.didMountRan) this.didMount.resolve()
    void (async () => {
      await this.willMount.promise
      if (this.didMountRan || !this.isActive()) {
        this.didMount.resolve()
        return
      }
      this.didMountRan = true
      try {
        await runHostPhase(this.behaviorRunner, 'didMount', this, '[kit-page-base]', () => this.isActive())
      } catch (error) {
        console.error('[kit-page-base] onDidMount', error)
      } finally {
        this.didMount.resolve()
      }
    })()
  }

  componentDidShow(): void {
    // 每次显示都要跑 onDidShow（后台切回 / 分享返回 / navigateBack），
    // 只用「本次是否在跑」防重入，不能用一生一次的布尔。
    if (this.didShowRunning) return
    void (async () => {
      await this.willMount.promise
      await this.didMount.promise
      if (this.didShowRunning || !this.isActive()) {
        this.didShow.resolve()
        return
      }
      this.didShowRunning = true
      try {
        await runHostPhase(this.behaviorRunner, 'didShow', this, '[kit-page-base]', () => this.isActive())
      } catch (error) {
        console.error('[kit-page-base] onDidShow', error)
      } finally {
        this.didShowRunning = false
        this.didShow.resolve()
      }
    })()
  }

  /**
   * 停止后续相位：之后不再进入 onDidMount / onDidShow，当前相位的 after* 也跳过。
   * 幂等；停止不等于卸载——页面不会自动消失，路由由 `onLifecycleStop` 自己处理。
   * 停止时兑现三个相位门并清本页 loading，等门的子组件不会悬挂；分享同样注销（停止即不再产出内容）。
   */
  stopLifecycle(payload?: unknown): void {
    if (this.lifecycleStopped || this.stopped) return
    this.lifecycleStopped = true
    this.willMount.resolve()
    this.didMount.resolve()
    this.didShow.resolve()
    this.behaviorRunner.halt()
    if (this.loadingClearTimer !== null) {
      clearTimeout(this.loadingClearTimer)
      this.loadingClearTimer = null
    }
    if (this.shareRegistration !== null) {
      releaseShare(this.shareRegistration)
      this.shareRegistration = null
    }
    // 同 key 可能已被后构造的实例覆盖（严格模式双构造 / 同 route 重建）：
    // 旧实例只停自己，不能清新实例的 loading，也不能替它触发全局回调。
    if (!this.gatesRegistered || !ownsPageGates(this.registeredKey, this.gatesToken)) return
    // 本页 loading 没有后续相位收尾，停止时一并归零；空身份不清，避免误伤别页。
    if (this.registeredKey !== '') sharedLoadingSlot().clear(this.registeredKey)
    void this.notifyLifecycleStop(payload)
  }

  private async notifyLifecycleStop(payload: unknown): Promise<void> {
    // 路由必须在 await 之前取：回调里可能已经跳转，之后再读会读到别的页。
    let route = this.route
    let overridden = false
    if (typeof this.onLifecycleStop === 'function') {
      try {
        overridden = (await this.onLifecycleStop(payload)) === false
      } catch (error) {
        console.error('[kit-page-base] onLifecycleStop', error)
      }
    }
    if (!overridden && !this.stopped) {
      // 身份未就绪时首次读到空串：页面还在，再补取一次；已跳转的页面不再补，避免读到新页。
      if (route === '') route = this.route
      const handler = getLifecycleStopHandler()
      if (handler !== null) {
        try {
          await handler(payload, { route })
        } catch (error) {
          console.error('[kit-page-base] kitPage.onLifecycleStop', error)
        }
      }
    }
  }

  render(): ReactNode {
    return null
  }
}

/**
 * 行为方法按类型合并到页面实例：单套平铺 `this.<方法>()`，多套挂 `this.<分组>.<方法>()`。
 * 类型由消费方 `declare module 'mp-taro-kit/behaviors'` 扩展；运行时只在选中分组时注入。
 */
// biome-ignore lint/correctness/noUnusedVariables: 与类声明的类型参数必须完全一致（类型合并要求）
export interface KitPageBase<P = Record<string, unknown>, S = Record<string, unknown>>
  extends KitBehaviorMethods,
    KitBehaviorGroups {}
