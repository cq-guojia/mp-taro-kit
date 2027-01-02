/**
 * 页面生命周期入口：把本页的 Taro 生命周期接到页面核心上。
 *
 * 页面不调用它时，只要渲染了 `<KitPage>`，由 `<KitPage>` 内部自动驱动同一套核心；
 * 两者同时存在时共用同一核心，不会重复执行相位。同一页重复调用时只有首个认领的 hook
 * 生效（更新选项与驱动事件），其余共享核心并告警一次。
 *
 * 返回值整体保留为常量（不解构），`route` 是 getter：`onLoad` 认领身份时固定，
 * 解构会立刻求值成空串，之后不会更新。
 * 内部模块，不单独作为公开子路径。
 */
import { useEffect, useRef, useState } from 'react'
import { useDidHide, useDidShow, useLoad, useReady, useUnload } from '@tarojs/taro'
import { usePageKey } from '../hooks/use-page-context.js'
import { nextGlobalSeq } from '../utils/singleton.js'
import type { PageLifecycleCore, PageLifecycleHandle, PageLifecycleOptions } from './lifecycle-core.js'
import { createPageLifecycle } from './lifecycle-core.js'
import { hasPageReadyPassed, resolveCurrentPageIdentity, resolvePageLifecycleHost } from './page-lifecycle-host.js'
import {
  bindPageLifecycleIdentity,
  createPageLifecycleEntry,
  getPageLifecycleEntry,
  isPageLifecycleHookOwner,
  ownsPageLifecycleDriver,
  registerPageLifecycleHookDriver,
  releasePageLifecycleEntry,
  setPageLifecycleEntry,
  subscribePageLifecycleOwner,
  unregisterPageLifecycleDriver,
  type PageLifecycleHost,
} from './page-lifecycle-slot.js'

export type { PageLifecycleHandle, PageLifecycleOptions }

export interface UseBindPageLifecycleEventsOptions {
  host: PageLifecycleHost
  token: object
  owner: 'hook' | 'kit-page'
  readCore: () => PageLifecycleCore | null
  onAdopted?: (core: PageLifecycleCore, previous: PageLifecycleCore) => void
}

/**
 * 共享页面生命周期事件绑定：`usePageLifecycle` 与 `KitPage` 内置 `PageLifecycleDriver`
 * 复用同一套认领、隐藏页身份合并微任务保序、晚挂载补齐与 5 个 Taro 钩子绑定。
 */
export function useBindPageLifecycleEvents({
  host,
  token,
  owner,
  readCore,
  onAdopted,
}: UseBindPageLifecycleEventsOptions): void {
  const readCoreRef = useRef(readCore)
  readCoreRef.current = readCore
  const onAdoptedRef = useRef(onAdopted)
  onAdoptedRef.current = onAdopted
  // 隐藏页合并 show 被延后到微任务期间，同拍紧接的 hide 必须同样延后，
  // 否则 hide() 同步调用会先于延后的 show() 入队，相位顺序颠倒。
  const pendingMergedShowRef = useRef(false)

  // 晚挂载兜底：下一拍仍未收到 onLoad 时跳过 load；页面实例已过 onReady 才一并跳过 ready。
  // 正常小程序顺序 onLoad → onShow → onReady，不能因 onShow 先到就跳过 ready。
  useEffect(() => {
    const timer = setTimeout(() => {
      const active = readCoreRef.current()
      if (active !== null) active.settleMissedPhases(hasPageReadyPassed(host))
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [host])

  const owns = (): boolean => {
    const active = readCoreRef.current()
    return active !== null && ownsPageLifecycleDriver(host, active, token, owner)
  }
  const adoptIdentity = (): PageLifecycleCore | null => {
    if (!host.deferredIdentity) return null
    const active = readCoreRef.current()
    if (active === null) return null
    const binding = bindPageLifecycleIdentity(host, active, resolveCurrentPageIdentity())
    if (binding === null) return null
    onAdoptedRef.current?.(binding.core, active)
    return binding.core
  }

  useLoad((params) => {
    if (!owns()) return
    readCoreRef.current()?.load(params)
  })
  useReady(() => {
    if (!owns()) return
    readCoreRef.current()?.ready()
  })
  useDidShow(() => {
    if (host.deferredIdentity) {
      const adopted = adoptIdentity()
      if (adopted !== null) {
        // 同一次页面事件会同步派发给本页所有驱动：等全部临时驱动完成合并与驱动选举后，
        // 再由唯一认领者跑一次 show，避免同页多个顶层驱动重复执行页面行为。
        // 标记 pendingMergedShow：hide 分支据此决定是否需要延后一拍。
        pendingMergedShowRef.current = true
        void Promise.resolve().then(() => {
          pendingMergedShowRef.current = false
          if (!owns()) return
          const active = readCoreRef.current()
          if (active === null) return
          active.settleMissedPhases(hasPageReadyPassed(host))
          active.show()
        })
        return
      }
    }
    if (!owns()) return
    const active = readCoreRef.current()
    if (active === null) return
    active.settleMissedPhases(hasPageReadyPassed(host))
    active.show()
  })
  useDidHide(() => {
    if (!owns()) return
    const run = () => {
      const active = readCoreRef.current()
      if (active === null) return
      active.settleMissedPhases(hasPageReadyPassed(host))
      active.hide()
    }
    // 隐藏页合并 show 仍在微任务队列中时，hide 必须等它执行完再入队，
    // 否则 hide() 同步先入队、show() 后入队，相位顺序颠倒。
    if (pendingMergedShowRef.current) {
      void Promise.resolve().then(run)
      return
    }
    run()
  })
  useUnload(() => {
    if (!owns()) return
    const active = readCoreRef.current()
    if (active === null) return
    active.unload()
    releasePageLifecycleEntry(host, active)
  })
}

/**
 * 页面生命周期 hook：相位按 `load → ready → show` 串行，`onShow` 会等 `onReady` 结束。
 * 每个相位先跑行为 `on*`、再跑宿主回调、最后跑 `after*`；返回 `false` 中止后续相位。
 * `hide` / `unload` 同样接入行为与页面回调；正常卸载会先执行 `onUnload` 相位再收口。
 *
 * @param options 页面生命周期回调、停止善后与行为调度选择。
 * @returns 含 `route` / `stop` / `behaviors` 的常量句柄；不需要 `stop` 时可以忽略返回值。
 */
export function usePageLifecycle(options: PageLifecycleOptions = {}): PageLifecycleHandle {
  const contextPageKey = usePageKey()
  const hostRef = useRef<PageLifecycleHost | null>(null)
  if (hostRef.current === null) hostRef.current = resolvePageLifecycleHost(contextPageKey)
  const host = hostRef.current
  const tokenRef = useRef<{ order: number } | null>(null)
  if (tokenRef.current === null) {
    tokenRef.current = { order: nextGlobalSeq('page-lifecycle-hook') }
  }
  const token = tokenRef.current
  const optionsRef = useRef(options)
  optionsRef.current = options
  const coreRef = useRef<PageLifecycleCore | null>(null)
  // handleRef：缓存同一个 handle 对象跨 render，保持引用稳定。
  // handle 里所有 getter/setter 都读 coreRef.current，所以 hidden page 合并时 coreRef 变了也自动跟新 core 走。
  const handleRef = useRef<PageLifecycleHandle | null>(null)
  if (coreRef.current === null) {
    const existing = getPageLifecycleEntry(host)
    if (existing !== undefined) {
      if (existing.owner !== 'hook') {
        existing.owner = 'hook'
        existing.driver = null
        existing.core.update(options)
      }
      // 渲染期先把本 hook 登记为驱动候选：首个渲染的 hook 立即成为 owner，
      // 后续 hook 的属性赋值 setter 才能在首次渲染就判断出自己不是认领者。
      if (existing.driver === null) existing.driver = token
      coreRef.current = existing.core
    } else {
      const core = createPageLifecycle(
        options,
        host.instance === null ? host.key : undefined,
        host.deferredIdentity,
      )
      coreRef.current = core
      const entry = createPageLifecycleEntry(core, 'hook')
      entry.driver = token
      setPageLifecycleEntry(host, entry)
    }
  }
  const warnedNonOwnerAttrRef = useRef(false)
  // 属性赋值写核心；非 owner 写入忽略并告警一次，保持「同页仅首个 hook 生效」约定。
  const writeAttributeHook = (apply: (active: PageLifecycleCore) => void): void => {
    const active = coreRef.current
    if (active === null) return
    if (!isPageLifecycleHookOwner(host, active, token)) {
      if (!warnedNonOwnerAttrRef.current) {
        warnedNonOwnerAttrRef.current = true
        console.warn(
          '[mp-taro-kit/kit-page] 非首个 usePageLifecycle 的属性赋值不会生效（仅首个认领的 hook 生效）',
        )
      }
      return
    }
    apply(active)
  }
  // handle 缓存进 handleRef，跨 render 保持引用稳定。
  // getter/setter 都走 coreRef.current（不是闭包到某个 core 变量），
  // 这样 hidden page 合并 / 身份认领时 coreRef.current 被换掉，handle 仍能自动跟新 core 走。
  if (handleRef.current === null) {
    handleRef.current = {
      get route() {
        return coreRef.current?.route ?? ''
      },
      stop(payload?: unknown) {
        coreRef.current?.stop(payload)
      },
      get behaviors() {
        return coreRef.current?.behaviors ?? ({} as PageLifecycleHandle['behaviors'])
      },
      get onLoad() { return coreRef.current?.onLoad },
      set onLoad(v) { writeAttributeHook((active) => { active.onLoad = v }) },
      get onReady() { return coreRef.current?.onReady },
      set onReady(v) { writeAttributeHook((active) => { active.onReady = v }) },
      get onShow() { return coreRef.current?.onShow },
      set onShow(v) { writeAttributeHook((active) => { active.onShow = v }) },
      get onHide() { return coreRef.current?.onHide },
      set onHide(v) { writeAttributeHook((active) => { active.onHide = v }) },
      get onUnload() { return coreRef.current?.onUnload },
      set onUnload(v) { writeAttributeHook((active) => { active.onUnload = v }) },
      get onRefresh() { return coreRef.current?.onRefresh },
      set onRefresh(v) { writeAttributeHook((active) => { active.onRefresh = v }) },
      get onLifecycleStop() { return coreRef.current?.onLifecycleStop },
      set onLifecycleStop(v) { writeAttributeHook((active) => { active.onLifecycleStop = v }) },
    }
  }
  const core = coreRef.current
  // 只有认领者把入参选项同步到核心；属性赋值走 handle setter 直接写 attrHooks，不受这里影响。
  if (isPageLifecycleHookOwner(host, core, token)) core.update(options)
  core.publish()
  const [, setCoreVersion] = useState(0)

  // 隐藏页多个临时驱动合并时，本驱动可能被并入别的核心：订阅后切到现核心并重渲染。
  useEffect(() => {
    if (!host.deferredIdentity) return
    return subscribePageLifecycleOwner(host, core, () => {
      const latest = getPageLifecycleEntry(host)
      if (latest === undefined || latest.core === coreRef.current) return
      coreRef.current = latest.core
      setCoreVersion((value) => value + 1)
    })
  }, [host, core])

  useEffect(() => {
    registerPageLifecycleHookDriver(host, core, token, token.order, () => {
      const active = coreRef.current
      if (active !== null) active.update(optionsRef.current)
    })
    return () => {
      unregisterPageLifecycleDriver(host, core, token, 'hook')
    }
  }, [host, core, token])

  useBindPageLifecycleEvents({
    host,
    token,
    owner: 'hook',
    readCore: () => coreRef.current,
    onAdopted: (adopted, previous) => {
      if (adopted !== previous) {
        coreRef.current = adopted
        setCoreVersion((value) => value + 1)
      }
      registerPageLifecycleHookDriver(host, adopted, token, token.order, () => {
        const current = coreRef.current
        if (current !== null) current.update(optionsRef.current)
      })
    },
  })

  return handleRef.current!
}
