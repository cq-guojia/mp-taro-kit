/**
 * 应用启动：两个函数槽位。
 *
 * - init：必须全部完成才放行页面生命周期；失败时页面停在启动页。
 * - background：init 成功后启动，与页面流程并行；失败记录日志。
 *
 * 跨两个阶段传值的 session 由业务闭包持有。
 * 这里只做「一次」调度：重复调用 createKitApp / 多副本加载都只跑一轮（跨副本单例）。
 */
import { createSingleton, deleteSingleton } from '../utils/singleton.js'
import { isThenable } from '../utils/thenable.js'
import { sharedLoadingSlot } from '../loading/state.js'

export interface StartupHooks {
  /** 必须全部完成才放行页面生命周期；抛错则页面停在启动页。 */
  init?: () => void | Promise<void>
  /** init 成功后自动开始一次；库不 await / 不监控 / 不管进度，抛错只打日志。 */
  background?: () => void | Promise<void>
}

interface StartupSlot {
  /** init 的阶段 promise；还没配置 startup 时是 null。 */
  init: Promise<void> | null
  /** 已经调度过一轮（含「没有任何 hook」的空轮），防止重复启动 background。 */
  started: boolean
}

function slot(): StartupSlot {
  return createSingleton<StartupSlot>('startup', () => ({ init: null, started: false }))
}

function invoke(hook: (() => void | Promise<void>) | undefined): Promise<void> {
  if (hook === undefined) return Promise.resolve()
  try {
    const out = hook()
    return isThenable(out) ? Promise.resolve(out).then(() => undefined) : Promise.resolve()
  } catch (error) {
    return Promise.reject(error)
  }
}

/**
 * 注册并启动一轮应用启动。由 createKitApp 在装配末尾调用一次。
 *
 * init 立即起跑；background 挂在 init 的成功分支后触发，不进返回链。
 * 幂等：跨副本 / 多次 createKitApp 只有第一次注册生效。
 */
export function startStartup(hooks: StartupHooks | undefined): void {
  const state = slot()
  if (state.started) return
  state.started = true

  const init = invoke(hooks?.init)
  state.init = init

  void init.then(
    () => {
      const background = hooks?.background
      if (background === undefined) return
      void invoke(background).catch((error) => {
        console.error('[startup] background 执行失败（不影响页面）', error)
      })
    },
    (error) => {
      // init 失败：不启动 background。启动层记一次；页面层只停下相位，不重复打日志。
      // 启动阶段页面栈为空时开的 loading 记在无页面归属的空 scope 桶里，页面核心按约定不回收空桶；
      // 由启动层在失败时统一回收，避免全局等待态常亮。
      sharedLoadingSlot().clear('')
      console.error('[startup] init 失败，页面生命周期不继续', error)
    },
  )
}

/**
 * 页面生命周期核心等待的启动门。没配 startup 时立即兑现；init 抛错时原样 reject，
 * 由页面核心决定「停在启动页」。
 */
export function getStartupReady(): Promise<void> {
  return slot().init ?? Promise.resolve()
}

/** 仅供 resetKitForTests 使用：丢弃整轮调度，让下一个用例重新注册。 */
export function resetStartupForTests(): void {
  deleteSingleton('startup')
}
