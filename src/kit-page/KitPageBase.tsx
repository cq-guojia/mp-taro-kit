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
 */
import { Component } from 'react'
import type { ReactNode } from 'react'
import { getStartupReady } from '../app/startup.js'
import { createBehaviorRunner } from '../behaviors/runner.js'
import type { KitBehaviorGroups, KitBehaviorMethods, KitBehaviorSelection } from '../behaviors/index.js'
import { setPageGates, deletePageGates, type PageGates } from './page-gates.js'
import { runHostPhase } from './behavior-phase.js'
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

  private readonly willMount = phase()
  private readonly didMount = phase()
  private readonly didShow = phase()
  private readonly behaviorRunner = createBehaviorRunner(this, 'page')
  private started = false
  private stopped = false
  private registeredKey = ''
  private registeredGates: PageGates | null = null
  private shareRegistration: ShareRegistration | null = null

  constructor(props: P) {
    super(props)
    // 相位表在构造期登记：子组件挂载晚于页面构造，取到的就是本页这张表。
    // 记下 key 与表对象：卸载时按这两个身份回收，不能用那时的栈顶身份。
    const gates: PageGates = {
      willMount: this.willMount.promise,
      didMount: this.didMount.promise,
      didShow: this.didShow.promise,
      stopped: () => this.stopped,
    }
    this.registeredKey = setPageGates(gates)
    this.registeredGates = gates
    // 登记点击时读 this.share 的闭包（派生类字段在 super 之后才初始化）；不在原型定义 onShareAppMessage，
    // 否则 Taro 会把所有 KitPageBase 页面都识别成可分享，破坏默认关闭。
    this.shareRegistration = registerPageShare(this.registeredKey, () => this.share)
    const proto = Object.getPrototypeOf(this) as { onShareAppMessage?: unknown } | null
    if (proto === null || typeof proto.onShareAppMessage !== 'function') {
      ;(this as unknown as { onShareAppMessage: (payload: unknown) => unknown }).onShareAppMessage = (
        payload: unknown,
      ) => {
        if (this.stopped) return undefined
        return dispatchShare(this.registeredKey, payload)
      }
    }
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
      // 卸载发生在 init 等待期间：门已由 componentWillUnmount 兑现，别再调页面钩子。
      if (this.stopped) return
      try {
        await runHostPhase(this.behaviorRunner, 'willMount', this, '[kit-page-base]')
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
    if (this.registeredGates !== null) {
      deletePageGates(this.registeredKey, this.registeredGates)
      this.registeredGates = null
    }
    if (this.shareRegistration !== null) {
      releaseShare(this.shareRegistration)
      this.shareRegistration = null
    }
  }

  componentDidMount(): void {
    void (async () => {
      await this.willMount.promise
      if (this.stopped || this.behaviorRunner.halted()) {
        this.didMount.resolve()
        return
      }
      try {
        await runHostPhase(this.behaviorRunner, 'didMount', this, '[kit-page-base]')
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
      if (this.stopped || this.behaviorRunner.halted()) {
        this.didShow.resolve()
        return
      }
      try {
        await runHostPhase(this.behaviorRunner, 'didShow', this, '[kit-page-base]')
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

/**
 * 行为方法按类型合并到页面实例：单套平铺 `this.<方法>()`，多套挂 `this.<分组>.<方法>()`。
 * 类型由消费方 `declare module 'mp-taro-kit/behaviors'` 扩展；运行时只在选中分组时注入。
 */
// biome-ignore lint/correctness/noUnusedVariables: 与类声明的类型参数必须完全一致（类型合并要求）
export interface KitPageBase<P = Record<string, unknown>, S = Record<string, unknown>>
  extends KitBehaviorMethods,
    KitBehaviorGroups {}
