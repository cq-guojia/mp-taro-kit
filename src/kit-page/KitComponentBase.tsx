/**
 * 子组件基类：消费方只继承本类并实现 onWillMount / onDidMount / onDidShow，
 * 不写任何 await / hook，也不要求页面用 <KitPage> 包一层。
 *
 * 相位表按「当前页身份」取（见内部 page-gates.ts），挂载时订阅三个相位；
 * 三相位串成一条链（will → did → show），对应页面相位兑现且未卸载、启动门未失败时才调用同名方法。
 * 页面没继承 KitPageBase 时门全已兑现。
 * 等待 = await Promise，不阻塞主线程；子组件方法抛错只记日志，不影响其他组件。
 *
 * 业务行为（behaviors）与页面同一套：每个相位先跑行为的 on*、再跑组件自己的钩子、最后跑 after*。
 */
import { Component } from 'react'
import type { ReactNode } from 'react'
import { createBehaviorRunner } from '../behaviors/runner.js'
import type { KitBehaviorGroups, KitBehaviorMethods, KitBehaviorSelection } from '../behaviors/index.js'
import { getPageGates, type PageGates } from './page-gates.js'
import { runHostPhase } from './behavior-phase.js'
import { currentPageKey, currentPageRoute } from '../utils/page-route.js'
import { registerComponentShare, releaseShare, type ShareRegistration } from '../share/registry.js'
import type { KitShareSource } from '../share/types.js'

// biome-ignore lint/suspicious/noUnsafeDeclarationMerging: 类型合并只为把行为注入的 this.<方法>() 暴露给消费方，运行时由执行器注入
export class KitComponentBase<P = Record<string, unknown>, S = Record<string, unknown>> extends Component<P, S> {
  /** 页面 onWillMount 完成后调用。 */
  onWillMount?(): void | Promise<void>
  /** 页面 onDidMount 完成后调用。 */
  onDidMount?(): void | Promise<void>
  /** 页面 onDidShow 完成后调用。 */
  onDidShow?(): void | Promise<void>
  /** 组件分享配置：顶层是组件内按钮默认，triggers 按 data-share-key 覆盖。 */
  share?: KitShareSource
  /** 业务行为选择：多套时写 `{ <分组>: <参数> }`；单套不写。只在相位期读取。 */
  behaviors?: KitBehaviorSelection
  /**
   * 本页路由：构造期先取一次，身份重试期间可能还是空串，首次读取时补取；
   * 一旦拿到就不再变化（不随后续导航漂移）。
   */
  get route(): string {
    if (this.routeSnapshot === '') this.routeSnapshot = currentPageRoute()
    return this.routeSnapshot
  }
  /** 停止后的善后：`stopLifecycle` 触发；只影响本组件，不通知页面、不执行全局回调。其他返回值忽略。 */
  onLifecycleStop?(payload: unknown): unknown

  private mounted = false
  private unmounted = false
  private lifecycleStopped = false
  private routeSnapshot = currentPageRoute()
  private shareRegistration: ShareRegistration | null = null
  private readonly behaviorRunner = createBehaviorRunner(this, 'component')

  componentDidMount(): void {
    this.mounted = true
    this.shareRegistration = registerComponentShare(currentPageKey(), () => this.share)
    void this.chain(getPageGates())
  }

  componentWillUnmount(): void {
    this.mounted = false
    this.unmounted = true
    if (this.shareRegistration !== null) {
      releaseShare(this.shareRegistration)
      this.shareRegistration = null
    }
  }

  private async chain(gates: PageGates): Promise<void> {
    await gates.willMount
    if (!this.canRun(gates)) return
    await runHostPhase(this.behaviorRunner, 'willMount', this, '[kit-component-base]')
    await gates.didMount
    if (!this.canRun(gates)) return
    await runHostPhase(this.behaviorRunner, 'didMount', this, '[kit-component-base]')
    await gates.didShow
    if (!this.canRun(gates)) return
    await runHostPhase(this.behaviorRunner, 'didShow', this, '[kit-component-base]')
  }

  private canRun(gates: PageGates): boolean {
    return this.mounted && !this.lifecycleStopped && !gates.stopped() && !this.behaviorRunner.halted()
  }

  /**
   * 停止本组件后续相位：不再进入 onDidMount / onDidShow，当前相位的 after* 也跳过。
   * 幂等；只影响本组件——页面与同页其他组件不受影响。
   */
  stopLifecycle(payload?: unknown): void {
    if (this.lifecycleStopped || this.unmounted) return
    this.lifecycleStopped = true
    this.behaviorRunner.halt()
    void (async () => {
      if (typeof this.onLifecycleStop !== 'function') return
      try {
        await this.onLifecycleStop(payload)
      } catch (error) {
        console.error('[kit-component-base] onLifecycleStop', error)
      }
    })()
  }

  render(): ReactNode {
    return null
  }
}

/**
 * 行为方法按类型合并到组件实例：单套平铺 `this.<方法>()`，多套挂 `this.<分组>.<方法>()`。
 * 类型由消费方 `declare module 'mp-taro-kit/behaviors'` 扩展；运行时只在选中分组时注入。
 */
// biome-ignore lint/correctness/noUnusedVariables: 与类声明的类型参数必须完全一致（类型合并要求）
export interface KitComponentBase<P = Record<string, unknown>, S = Record<string, unknown>>
  extends KitBehaviorMethods,
    KitBehaviorGroups {}
