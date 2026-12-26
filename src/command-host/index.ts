import { createElement, useContext, useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { View } from '@tarojs/components'
import './style/index.css'
import { PageKeyContext } from '../hooks/use-page-context.js'
import { useOverlayLifecycle } from '../overlay/use-overlay-lifecycle.js'
import { commandHostState } from './state.js'
import type { CommandHostConfig } from './state.js'
import {
  commandScopeOf,
  hostMountScope,
  isHostMounted,
  markHostMounted,
  markHostUnmounted,
} from '../utils/host-mounts.js'
import { currentPageKey } from '../utils/page-route.js'
import { nextGlobalSeq } from '../utils/singleton.js'

/** 业务渲染一份命令弹窗所需的全部上下文：只管内容与结果，不碰订阅 / 归属 / 结算。 */
export interface CommandHostViewProps<TCommand, TResult> {
  /** 命令打开时给的数据 */
  command: TCommand
  /** 视觉显隐：逻辑关闭即 false，退场动画期间节点仍挂载，直到 finish 才物理清理 */
  open: boolean
  /** 逻辑关闭：立即以 result 结算对应 Promise，随后由退场动画驱动 finish */
  close: (result: TResult) => void
  /** 退场动画完成（onExited）时调用，物理清理条目；重复 / 迟到调用无效 */
  finish: () => void
}

export interface CreateCommandHostOptions<TCommand, TResult> {
  /** 命令与宿主的唯一标识：非空（不可纯空白）、不含 ":"，同一 kind 全局只定义一次且配置一致 */
  kind: string
  /** 弹窗外观与交互，由工厂包进 Host 按条渲染；须为稳定引用 */
  render: ComponentType<CommandHostViewProps<TCommand, TResult>>
  /**
   * 被覆盖 / 宿主卸载时的兜底结果；传函数则每次结算时求值。
   * 函数应纯、稳定引用且不抛错；TResult 不要是函数类型（会被当成工厂调用）。
   */
  fallbackResult: TResult | (() => TResult)
  /** true（默认）：同页新命令顶掉旧命令（旧弹窗立即消失，旧 Promise 以 fallbackResult 结算）；false：允许并存 */
  exclusive?: boolean
}

export interface CommandHostHandle<TCommand, TResult> {
  /** 挂在页面（或 app.createKitApp 的 commandHosts）的宿主组件；渲染统一宿主层，兼容 className */
  Host: ComponentType<{ className?: string }>
  /** 打开一条命令；Promise 在 close / 被覆盖 / 宿主卸载时结算 */
  open: (command: TCommand) => Promise<TResult>
  /** 关闭当前页最新一条仍打开的命令；幂等，返回是否真的关掉 */
  close: (result: TResult) => boolean
}

/** 每个 JS 副本一份 token：只在同一副本内校验同 kind 配置一致性，跨副本不做函数引用比较。 */
const copyToken: object = {}

/**
 * 通用命令式弹窗宿主工厂：把页面归属、订阅、挂载登记、卸载结算与退场清理收进底座。
 *
 * 命令归属调用时的当前页（`currentPageKey()` 取调用时栈顶页）：页面 hide 不迁移归属也不结算；宿主卸载（reLaunch / redirectTo）时
 * 仍打开的 Promise 以 fallbackResult 结算，不会永久悬挂。业务若需要「hide 即关闭」，
 * 自行在页面 hide 时调 close / 由内容组件调 close。
 */
export function createCommandHost<TCommand, TResult>(
  options: CreateCommandHostOptions<TCommand, TResult>,
): CommandHostHandle<TCommand, TResult> {
  const { kind, render, exclusive = true, fallbackResult } = options
  if (typeof kind !== 'string' || kind.trim().length === 0 || kind.includes(':')) {
    throw new Error(
      '[mp-taro-kit] createCommandHost 的 kind 必须非空（不可纯空白）且不含 ":"；'
      + 'host-mounts 用 kind 与 scope 以冒号拼接键，含 ":" 会与别的 kind/scope 碰撞',
    )
  }
  const state = commandHostState(kind)
  const config: CommandHostConfig = { render, fallbackResult, exclusive }
  const previous = state.configsByCopy.get(copyToken)
  if (previous === undefined) {
    state.configsByCopy.set(copyToken, config)
  } else if (
    !Object.is(previous.render, config.render)
    || !Object.is(previous.fallbackResult, config.fallbackResult)
    || !Object.is(previous.exclusive, config.exclusive)
  ) {
    throw new Error(
      `[mp-taro-kit] 同 kind <${kind}> 在同一 JS 副本重复创建且配置不一致；`
      + '同一个 kind 全局只定义一次，render / fallbackResult / exclusive 必须一致（主包与分包共用同一份定义）',
    )
  }
  // 兜底求值失败时记录错误并用 undefined 结算，保证每条 Promise 一定落地、清理循环不中断。
  const safeFallback = (): TResult => {
    try {
      return typeof fallbackResult === 'function'
        ? (fallbackResult as () => TResult)()
        : fallbackResult
    } catch (error) {
      console.error('[mp-taro-kit/command-host] fallbackResult 求值失败，改用 undefined 结算', error)
      return undefined as TResult
    }
  }
  const settleFallback = (resolve: (result: unknown) => void): void => {
    resolve(safeFallback())
  }

  const scopeOfCurrent = (): string => commandScopeOf(kind, currentPageKey())

  const closeById = (id: number, result: TResult): boolean =>
    state.lifecycle.close(id, (payload) => payload.resolve(result))

  const open = (command: TCommand): Promise<TResult> => {
    const scope = scopeOfCurrent()
    // 没挂宿主就直接报：否则载荷入栈后没人认领，Promise 会永久悬挂。
    if (!isHostMounted(kind, scope)) {
      throw new Error(
        `[mp-taro-kit] 未挂载命令宿主（kind: <${kind}>）；请在发起页挂一次对应 Host 组件，`
        + '或放进 app.createKitApp(App, { commandHosts: [...] })',
      )
    }
    if (exclusive) {
      for (const entry of state.lifecycle.getSnapshot()) {
        // 覆盖是顶掉而非退场：同 scope 的 open / exiting 条目都物理移除，旧弹窗立刻消失。
        if (state.lifecycle.scopeOf(entry.id) !== scope) continue
        const payload = state.lifecycle.dismiss(entry.id)
        // exiting 已在 close 时结算，不重复 resolve。
        if (entry.phase === 'open' && payload !== undefined) settleFallback(payload.resolve)
      }
    }
    return new Promise<TResult>((resolve) => {
      state.lifecycle.open({ command, resolve: resolve as (result: unknown) => void }, scope)
    })
  }

  const close = (result: TResult): boolean => {
    const scope = scopeOfCurrent()
    const opened = state.lifecycle.getSnapshot().filter(
      (entry) => entry.phase === 'open' && state.lifecycle.scopeOf(entry.id) === scope,
    )
    const top = opened[opened.length - 1]
    return top !== undefined && closeById(top.id, result)
  }

  const Host: ComponentType<{ className?: string }> = ({ className }) => {
    const pageKey = useContext(PageKeyContext)
    const scope = hostMountScope(pageKey)
    const [token] = useState(() => `${kind}-host-${String(nextGlobalSeq('command-host-host'))}`)
    const { entries } = useOverlayLifecycle(state.lifecycle, { token, scope: pageKey })
    const alive = useRef(false)
    const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

    useEffect(() => {
      if (scope === null) return undefined
      alive.current = true
      if (settleTimer.current !== undefined) {
        clearTimeout(settleTimer.current)
        settleTimer.current = undefined
      }
      markHostMounted(kind, scope || undefined)
      return () => {
        alive.current = false
        markHostUnmounted(kind, scope || undefined)
        // StrictMode 的模拟卸载会立刻复挂：延后一拍再结算，免得把本页仍打开的 Promise 误收掉。
        settleTimer.current = setTimeout(() => {
          if (alive.current) return
          settleTimer.current = undefined
          const snapshot = state.lifecycle.getSnapshot()
          for (const id of state.lifecycle.release(token)) {
            const payload = state.lifecycle.dismiss(id)
            if (payload !== undefined && snapshot.find((entry) => entry.id === id)?.phase === 'open') {
              settleFallback(payload.resolve)
            }
          }
          if (!isHostMounted(kind)) {
            state.lifecycle.clear((payload) => settleFallback(payload.resolve))
          }
        }, 0)
      }
    }, [token, scope])

    const visible = entries.filter((entry) => state.lifecycle.owns(entry.id, token))
    if (visible.length === 0) return null
    return createElement(
      View,
      { className: ['mptk-command-host', className].filter(Boolean).join(' ') },
      ...visible.map((entry) => createElement(
        View,
        { key: entry.id, className: 'mptk-command-host__item' },
        createElement(render, {
          command: entry.payload.command as TCommand,
          open: entry.phase === 'open',
          close: (result: TResult) => closeById(entry.id, result),
          finish: () => { state.lifecycle.finish(entry.id) },
        }),
      )),
    )
  }

  return { Host, open, close }
}
