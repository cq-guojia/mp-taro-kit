/**
 * 子组件基类：消费方只继承本类并实现 onWillMount / onDidMount / onDidShow，
 * 不写任何 await / hook，也不要求页面用 <KitPage> 包一层。
 *
 * 相位表按「当前页身份」取（见内部 page-gates.ts），挂载时订阅三个相位；
 * 兑现且未卸载、启动门未失败时才调用同名方法。页面没继承 KitPageBase 时门全已兑现。
 * 等待 = await Promise，不阻塞主线程；子组件方法抛错只记日志，不影响其他组件。
 */
import { Component } from 'react'
import type { ReactNode } from 'react'
import { getPageGates, type PageGates } from './page-gates.js'
import { currentPageKey } from '../utils/page-route.js'
import { registerComponentShare, releaseShare, type ShareRegistration } from '../share/registry.js'
import type { KitShareSource } from '../share/types.js'

type HookName = 'onWillMount' | 'onDidMount' | 'onDidShow'

export class KitComponentBase<P = Record<string, unknown>, S = Record<string, unknown>> extends Component<P, S> {
  /** 页面 onWillMount 完成后调用。 */
  onWillMount?(): void | Promise<void>
  /** 页面 onDidMount 完成后调用。 */
  onDidMount?(): void | Promise<void>
  /** 页面 onDidShow 完成后调用。 */
  onDidShow?(): void | Promise<void>
  /** 组件分享配置：顶层是组件内按钮默认，triggers 按 data-share-key 覆盖。 */
  share?: KitShareSource

  private mounted = false
  private shareRegistration: ShareRegistration | null = null

  componentDidMount(): void {
    this.mounted = true
    this.shareRegistration = registerComponentShare(currentPageKey(), () => this.share)
    const gates: PageGates = getPageGates()
    this.watch(gates, 'onWillMount', gates.willMount)
    this.watch(gates, 'onDidMount', gates.didMount)
    this.watch(gates, 'onDidShow', gates.didShow)
  }

  componentWillUnmount(): void {
    this.mounted = false
    if (this.shareRegistration !== null) {
      releaseShare(this.shareRegistration)
      this.shareRegistration = null
    }
  }

  private watch(gates: PageGates, name: HookName, gate: Promise<void>): void {
    const hook = this[name]
    if (typeof hook !== 'function') return
    void gate.then(async () => {
      if (!this.mounted || gates.stopped()) return
      try {
        await hook.call(this)
      } catch (error) {
        console.error(`[kit-component-base] ${name}`, error)
      }
    })
  }

  render(): ReactNode {
    return null
  }
}
