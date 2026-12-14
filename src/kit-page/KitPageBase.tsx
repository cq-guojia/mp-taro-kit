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
 */
import { Component } from 'react'
import type { ReactNode } from 'react'
import { getStartupReady } from '../app/startup.js'
import { setPageGates } from './page-gates.js'

type Phase = { promise: Promise<void>; resolve: () => void }

function phase(): Phase {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

export class KitPageBase<P = Record<string, unknown>, S = Record<string, unknown>> extends Component<P, S> {
  /** 装载前：init 兑现后调用。 */
  onWillMount?(): void | Promise<void>
  /** 装载：等 onWillMount 相位结束再调用。 */
  onDidMount?(): void | Promise<void>
  /** 每次显示：等前两个相位结束再调用。 */
  onDidShow?(): void | Promise<void>

  private readonly willMount = phase()
  private readonly didMount = phase()
  private readonly didShow = phase()
  private started = false
  private stopped = false

  constructor(props: P) {
    super(props)
    // 相位表在构造期登记：子组件挂载晚于页面构造，取到的就是本页这张表。
    setPageGates({
      willMount: this.willMount.promise,
      didMount: this.didMount.promise,
      didShow: this.didShow.promise,
      stopped: () => this.stopped,
    })
    // 构造期先起跑，保证 onWillMount 之前 init 已在等待中；componentWillMount 再调是空操作。
    this.start()
  }

  componentWillMount(): void {
    this.start()
  }

  private start(): void {
    if (this.started) return
    this.started = true
    void (async () => {
      try {
        await getStartupReady()
      } catch {
        // init 失败：启动层已记日志，这里只负责停下页面相位。
        this.stopped = true
        this.willMount.resolve()
        this.didMount.resolve()
        this.didShow.resolve()
        return
      }
      try {
        await this.onWillMount?.()
      } catch (error) {
        console.error('[kit-page-base] onWillMount', error)
      } finally {
        this.willMount.resolve()
      }
    })()
  }

  componentDidMount(): void {
    void (async () => {
      await this.willMount.promise
      if (this.stopped) return
      try {
        await this.onDidMount?.()
      } catch (error) {
        console.error('[kit-page-base] onDidMount', error)
      } finally {
        this.didMount.resolve()
      }
    })()
  }

  componentDidShow(): void {
    void (async () => {
      await this.willMount.promise
      await this.didMount.promise
      if (this.stopped) return
      try {
        await this.onDidShow?.()
      } catch (error) {
        console.error('[kit-page-base] onDidShow', error)
      } finally {
        this.didShow.resolve()
      }
    })()
  }

  render(): ReactNode {
    return null
  }
}
