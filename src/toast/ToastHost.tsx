import { useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { View } from '@tarojs/components'
import type { CommonEventFunction } from '@tarojs/components'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { markHostMounted, markHostUnmounted } from '../utils/host-mounts.js'
import { closeToast, retargetToasts, sweepExpiredToasts, subscribeToastExpansion, isToastExpanded, releaseToastExpansion, setToastExpansion, getToastConfig } from './commands.js'
import { toastState } from './state.js'
import type { ToastPosition } from './state.js'
import { PageKeyContext, ToastBottomOffsetContext } from '../hooks/use-page-context.js'
import { getKitConfig } from '../config/kit-config.js'
import { hostMountScope } from '../utils/host-mounts.js'
import { safeAreaState } from '../utils/safe-area.js'
import { ToastView } from './ToastView.js'

export interface ToastHostProps {
  className?: string
}

type TouchPoint = { clientX?: number; clientY?: number }
type TouchLike = { touches?: TouchPoint[]; changedTouches?: TouchPoint[] }
type TouchEvent = Parameters<CommonEventFunction>[0]

function pointOf(event: TouchLike): TouchPoint | undefined {
  return event.touches?.[0] ?? event.changedTouches?.[0]
}

/** 位置固定顺序：同屏可能同时有 top / center / bottom 三种来源，DOM 顺序不能跟着到达顺序跳。 */
const POSITION_ORDER: ToastPosition[] = ['top', 'center', 'bottom']

/** 原版 use-toast-animations.ts：折叠只做 scaleX 横向收窄，不改布局宽度（避免文字重排）。
 *  离堆叠前端越远收得越多，下限 0.8。折叠时所有位置统一「新→旧」排列，index 0 即前端（最新、最宽）。 */
function stackScaleX(index: number, screenWidth: number, stackGap: number): number {
  const narrowAmount = stackGap * index * 2
  return Math.max(0.8, 1 - narrowAmount / screenWidth)
}

/**
 * 命令式 Toast 的渲染宿主：状态在模块级 store，宿主只画当前页 scope 的条目。
 * scope 是「显示权」而不是所有权：每次 page show 交给当前页，页面卸载不销毁条目；
 * 只有 expiresAt 到期、手动 close/clear 才结束。
 *
 * 位置按条目自己的 payload.position 分组：同屏可以同时有顶部、居中、底部三摞卡片，
 * 每摞各自锚定，不能拿第一条的位置去摆全部（否则后一条会画到屏幕外）。
 */
export function ToastHost({ className }: ToastHostProps) {
  const pageKey = useContext(PageKeyContext)
  // KitPage 下发的本页偏移；undefined（手动挂载 / 未传 prop）时在渲染处回落全局配置。
  const pageBottomOffset = useContext(ToastBottomOffsetContext)
  /** null = 拿不到页面身份；'' = 手动挂载的兜底宿主；其余是本页 id。 */
  const scope = hostMountScope(pageKey)
  const state = toastState()
  const lifecycle = state.lifecycle
  const subscribe = useCallback((listener: () => void) => lifecycle.subscribe(listener), [lifecycle])
  const getSnapshot = useCallback(() => lifecycle.getSnapshot(), [lifecycle])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const mounted = useRef(true)
  const getExpanded = useCallback(() => scope !== null && isToastExpanded(scope), [scope])
  const isExpanded = useSyncExternalStore(subscribeToastExpansion, getExpanded, getExpanded)
  const config = useSyncExternalStore(subscribeToastExpansion, getToastConfig, getToastConfig)
  const readWindowWidth = (): number => {
    try {
      const width = Taro.getWindowInfo?.()?.windowWidth
      return typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 375
    } catch {
      return 375
    }
  }
  const [screenWidth, setScreenWidth] = useState(readWindowWidth)
  const touches = useRef<Record<number, TouchPoint>>({})

  useEffect(() => {
    mounted.current = true
    // null = 在 KitPage 里但页面身份没准备好：不登记、不认领，与 DialogHost 同口径。
    // 登记成兜底宿主会让命令侧以为「有地方能画」，实际这条 toast 没有任何宿主认领。
    if (scope === null) return undefined
    markHostMounted('toast', scope || undefined)
    retargetToasts(scope)
    sweepExpiredToasts()
    return () => {
      mounted.current = false
      markHostUnmounted('toast', scope || undefined)
      // 页面卸载只摘挂载计数，不销毁 toast：返回/跳转后仍由新页宿主续显。
    }
  }, [scope, lifecycle])

  // 折叠收窄量按屏宽算；旋转 / 分屏后必须用新宽度，否则比例会偏。
  useEffect(() => {
    if (typeof Taro.onWindowResize !== 'function') return undefined
    const onResize = (): void => {
      const width = readWindowWidth()
      if (width > 0) setScreenWidth(width)
    }
    Taro.onWindowResize(onResize)
    return () => {
      if (typeof Taro.offWindowResize === 'function') Taro.offWindowResize(onResize)
    }
  }, [])

  useDidShow(() => {
    if (scope === null) return
    retargetToasts(scope)
    sweepExpiredToasts()
  })

  // 离开页面时收起本页的展开视图；纯显示层，条目照常按 expiresAt 计时。
  useDidHide(() => {
    if (scope !== null) releaseToastExpansion(scope)
  })

  const scoped = scope === null
    ? []
    : snapshot.filter((entry) => {
      const entryScope = lifecycle.scopeOf(entry.id)
      return scope === '' ? entryScope === undefined || entryScope === '' : entryScope === scope
    })

  // enableStacking / visibleToasts 是 Toaster 级配置；expanded 是交互态。
  // 折叠只是表现形式，点开后就是平铺：所有「当前怎么画」的决策统一认 stacked 这一个派生量。
  const {
    enableStacking: foldingEnabled,
    visibleToasts: limit,
    stackGap,
    edgeInset,
    estimatedHeight,
  } = config
  const stacked = foldingEnabled && !isExpanded
  const groups = POSITION_ORDER
    .map((position) => {
      const items = scoped.filter((entry) => entry.payload.position === position)
      // 平铺：top / center 新→旧向下长；bottom 旧→新向上长（最后一条贴底）。
      const ordered = position === 'bottom' ? items : [...items].reverse()
      // 折叠统一「新→旧」：index 0 最新、最宽、在最上层；visibleToasts 每摞各自裁剪，不是全屏总数。
      const visible = stacked ? [...items].reverse().slice(0, Math.max(1, limit)) : ordered
      return { position, visible }
    })
    .filter((group) => group.visible.length > 0)
  const rendered = groups.flatMap((group) => group.visible)

  /* 卡片高度由内容决定（标题 / 描述 / action 按钮），固定档高会让带 action 的卡片重叠；
     按 sonner-native 的 allToastHeights 实测，首帧兜底取配置的 estimatedHeight，量到后重算 y。
     一次查询量全部可见卡片，结果按查询顺序回填，避免每摞单独查询时序号错位。 */
  const [heights, setHeights] = useState<Readonly<Record<number, number>>>({})
  const measureKey = rendered.map((entry) => entry.id).join(',')
  useEffect(() => {
    if (rendered.length === 0) {
      setHeights((prev) => (Object.keys(prev).length === 0 ? prev : {}))
      return undefined
    }
    let cancelled = false
    const query = Taro.createSelectorQuery()
    for (const entry of rendered) query.select(`#mptk-toast-${String(entry.id)}`).boundingClientRect()
    query.exec((res) => {
      if (cancelled || !mounted.current) return
      const next: Record<number, number> = {}
      rendered.forEach((entry, index) => {
        const rect = res[index] as { height?: number } | null
        if (rect !== null && typeof rect?.height === 'number' && rect.height > 0) next[entry.id] = rect.height
      })
      if (Object.keys(next).length === 0) return
      setHeights(next)
    })
    return () => { cancelled = true }
    // measureKey 随可见条目变化触发重测；可见条目 payload 不变时高度不会变。
  }, [measureKey])

  const toggle = (): void => {
    if (scope === null) return
    setToastExpansion(!isExpanded, scope)
  }

  const onAction = (id: number, seq: number, key: string): void => {
    if (!mounted.current || !lifecycle.isCurrent(id, seq)) return
    state.callbacks.get(id)?.(key)
    closeToast(id)
  }

  const onTouchStart = (id: number, event: TouchEvent): void => {
    const point = pointOf(event as unknown as TouchLike)
    if (point !== undefined) touches.current[id] = point
  }

  const onTouchEnd = (id: number, event: TouchEvent): void => {
    const start = touches.current[id]
    const end = pointOf(event as unknown as TouchLike)
    delete touches.current[id]
    if (start === undefined || end === undefined) return
    const dx = (end.clientX ?? 0) - (start.clientX ?? 0)
    const dy = (end.clientY ?? 0) - (start.clientY ?? 0)
    const threshold = 24
    if (Math.abs(dx) >= threshold || Math.abs(dy) >= threshold) closeToast(id)
  }

  const safeStore = safeAreaState()
  const safe = useSyncExternalStore(safeStore.subscribe, safeStore.getSnapshot, safeStore.getSnapshot)
  // 页面 prop 优先：undefined 才算没传、回落全局 runtime.toast.bottomOffset，显式 0 压过全局。
  const requestedBottomOffset = pageBottomOffset === undefined
    ? getKitConfig().runtime.toast.bottomOffset
    : pageBottomOffset
  // NaN / Infinity / 负数统一按 0 收口：非法值拼进 calc 会让整条 padding-bottom 声明失效，Toast 反而贴到屏幕底。
  const bottomOffsetRpx = Number.isFinite(requestedBottomOffset) && requestedBottomOffset > 0
    ? requestedBottomOffset
    : 0

  return (
    <View className={['mptk-toast-host', className].filter(Boolean).join(' ')}>
      {isExpanded && foldingEnabled ? <View className="mptk-toast-outside" catchMove={false} onClick={toggle} /> : null}
      {groups.map(({ position, visible }) => {
        // bottomOffset 是「从屏幕底算起的 tabBar/圆钮高度（750 稿 rpx）」，与系统底部横条 safe.bottom 是重叠关系，
        // 两者取 max 后再加 edgeInset 呼吸距，避免全面屏上把 safe.bottom 与 bottomOffset 叠加两遍。
        const effectiveScreenWidth = Number.isFinite(screenWidth) && screenWidth > 0 ? screenWidth : 375
        const bottomOffsetPx = bottomOffsetRpx > 0 ? (bottomOffsetRpx * effectiveScreenWidth) / 750 : 0
        const bottomBase = bottomOffsetRpx > 0 ? Math.max(safe.bottom, bottomOffsetPx) : safe.bottom
        const inset = (position === 'top' ? safe.top : position === 'bottom' ? bottomBase : 0) + edgeInset
        const layerStyle = position === 'top'
          ? { paddingTop: `${String(inset)}px` }
          : position === 'bottom'
            ? { paddingBottom: `${String(inset)}px` }
            : {}
        return (
          <View key={position} className={`mptk-toast-layer mptk-toast-layer--${position}`} style={layerStyle}>
            <View className={['mptk-toast-track', stacked ? 'mptk-toast-track--stack' : '', isExpanded && foldingEnabled ? 'mptk-toast-track--expanded' : '', `mptk-toast-track--${position}`].filter(Boolean).join(' ')}>
              {visible.map((entry, index) => {
                const seq = lifecycle.seqOf(entry.id)
                const scale = stacked ? stackScaleX(index, screenWidth, stackGap) : 1
                // 实测高度参与 y 计算（sonner-native position-utils 的 allToastHeights）。
                const h = (id: number): number => heights[id] ?? estimatedHeight
                let y: number
                if (stacked) {
                  // 折叠统一「新→旧」，前端 index 0（最新、最宽）贴锚点；top / center y 为正、bottom y 为负。
                  const frontHeight = h(visible[0]?.id ?? entry.id)
                  const offset = frontHeight + index * stackGap - h(entry.id)
                  y = position === 'bottom' ? -offset : offset
                } else if (position === 'bottom') {
                  y = 0
                  for (let i = visible.length - 1; i > index; i -= 1) y -= h(visible[i]?.id ?? entry.id) + stackGap
                } else {
                  // top / center 都从锚点向下排；center 的锚点是屏幕中线。
                  y = 0
                  for (let i = 0; i < index; i += 1) y += h(visible[i]?.id ?? entry.id) + stackGap
                }
                return (
                  <ToastView
                    key={entry.id}
                    payload={entry.payload}
                    exiting={entry.phase === 'exiting'}
                    scale={scale}
                    y={y}
                    domId={`mptk-toast-${String(entry.id)}`}
                    zIndex={stacked ? visible.length - index : 1}
                    onOpen={foldingEnabled ? toggle : undefined}
                    onClose={() => closeToast(entry.id)}
                    onAction={(key) => onAction(entry.id, seq, key)}
                    onTouchStart={(event) => onTouchStart(entry.id, event)}
                    onTouchEnd={(event) => onTouchEnd(entry.id, event)}
                  />
                )
              })}
            </View>
          </View>
        )
      })}
    </View>
  )
}
