import { useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { View } from '@tarojs/components'
import type { CommonEventFunction } from '@tarojs/components'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { markHostMounted, markHostUnmounted, closeToast, retargetToasts, sweepExpiredToasts, subscribeToastExpansion, isToastExpanded, releaseToastExpansion, setToastExpansion, getToastConfig } from '../commands.js'
import { uiState } from '../state.js'
import type { ToastPosition } from '../state.js'
import { KitPageKeyContext } from './page-key-context.js'
import { hostMountScope } from './host-scope.js'
import { safeAreaState } from '../../runtime/safe-area.js'
import { ToastView } from '../feedback/toast/index.js'

export interface ToastHostProps {
  className?: string
}

type TouchPoint = { clientX?: number; clientY?: number }
type TouchLike = { touches?: TouchPoint[]; changedTouches?: TouchPoint[] }
type TouchEvent = Parameters<CommonEventFunction>[0]

function pointOf(event: TouchLike): TouchPoint | undefined {
  return event.touches?.[0] ?? event.changedTouches?.[0]
}

/** sonner-native constants.ts：折叠时每层露出的边。 */
const STACK_GAP = 8

/** 原版 use-toast-animations.ts：折叠只做 scaleX 横向收窄，不改布局宽度（避免文字重排）。
 *  离堆叠前端越远收得越多，下限 0.8。折叠时所有位置统一「新→旧」排列，index 0 即前端（最新、最宽）。 */
function stackScaleX(index: number, screenWidth: number): number {
  const narrowAmount = STACK_GAP * index * 2
  return Math.max(0.8, 1 - narrowAmount / screenWidth)
}

/**
 * 命令式 Toast 的渲染宿主：状态在模块级 store，宿主只画当前页 scope 的条目。
 * scope 是「显示权」而不是所有权：每次 page show 交给当前页，页面卸载不销毁条目；
 * 只有 expiresAt 到期、手动 close/clear 才结束。
 */
export function ToastHost({ className }: ToastHostProps) {
  const pageKey = useContext(KitPageKeyContext)
  /** null = 拿不到页面身份；'' = 手动挂载的兜底宿主；其余是本页 id。 */
  const scope = hostMountScope(pageKey)
  const state = uiState()
  const lifecycle = state.toastLifecycle
  const subscribe = useCallback((listener: () => void) => lifecycle.subscribe(listener), [lifecycle])
  const getSnapshot = useCallback(() => lifecycle.getSnapshot(), [lifecycle])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const mounted = useRef(true)
  const getExpanded = useCallback(() => scope !== null && isToastExpanded(scope), [scope])
  const isExpanded = useSyncExternalStore(subscribeToastExpansion, getExpanded, getExpanded)
  const config = useSyncExternalStore(subscribeToastExpansion, getToastConfig, getToastConfig)
  const [screenWidth] = useState(() => Taro.getWindowInfo().windowWidth)
  const touches = useRef<Record<number, TouchPoint>>({})

  useEffect(() => {
    mounted.current = true
    // null = 在 KitPage 里但页面身份没准备好：不登记、不认领，与 DialogHost / LoadingHost 同口径。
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

  const position: ToastPosition = scoped[0]?.payload.position ?? 'bottom'
  // enableStacking / visibleToasts 是 Toaster 级配置；expanded 是交互态。
  // 折叠只是表现形式，点开后就是平铺：所有「当前怎么画」的决策统一认 stacked 这一个派生量。
  const { enableStacking: foldingEnabled, visibleToasts: limit } = config
  const stacked = foldingEnabled && !isExpanded
  const ordered = position === 'top' ? [...scoped].reverse() : scoped
  // 折叠时所有位置统一「新→旧」：index 0 最新、最宽、在最上层；越往下越旧越窄。
  // 平铺保持各位置自己的进出方向（top 新→旧贴顶，bottom 旧→新贴底），不受影响。
  const stackOrder = [...scoped].reverse()
  // visibleToasts 只在真正堆叠时裁剪；展开后按平铺逻辑显示所有条。
  const visible = stacked ? stackOrder.slice(0, Math.max(1, limit)) : ordered

  /* 卡片高度由内容决定（标题 / 描述 / action 按钮），固定档高会让带 action 的卡片重叠；
     按 sonner-native 的 allToastHeights 实测，首帧兜底 70，量到后重算 y。 */
  const [heights, setHeights] = useState<Readonly<Record<number, number>>>({})
  const measureKey = visible.map((entry) => entry.id).join(',')
  useEffect(() => {
    if (visible.length === 0) return
    const query = Taro.createSelectorQuery()
    for (const entry of visible) query.select(`#mptk-toast-${String(entry.id)}`).boundingClientRect()
    query.exec((res) => {
      const next: Record<number, number> = {}
      visible.forEach((entry, index) => {
        const rect = res[index] as { height?: number } | null
        if (rect !== null && typeof rect?.height === 'number' && rect.height > 0) next[entry.id] = rect.height
      })
      if (Object.keys(next).length === 0) return
      setHeights(next)
    })
    // measureKey 随可见条目变化触发重测；visible 里 payload 不变时高度不会变。
  }, [measureKey])

  const toggle = (): void => {
    if (scope === null) return
    setToastExpansion(!isExpanded, scope)
  }

  const onAction = (id: number, seq: number, key: string): void => {
    if (!mounted.current || !lifecycle.isCurrent(id, seq)) return
    state.toastCallbacks.get(id)?.(key)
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

  const safe = safeAreaState().getSnapshot()
  const edge = 16
  const inset = (position === 'top' ? safe.top : position === 'bottom' ? safe.bottom : 0) + edge
  const style = position === 'top'
    ? { paddingTop: `${String(inset)}px` }
    : position === 'bottom'
      ? { paddingBottom: `${String(inset)}px` }
      : {}

  return (
    <View className={['mptk-toast-host', `mptk-toast-host--${position}`, className].filter(Boolean).join(' ')} style={style}>
      {isExpanded && foldingEnabled ? <View className="mptk-toast-outside" catchMove={false} onClick={toggle} /> : null}
      <View className={['mptk-toast-track', stacked ? 'mptk-toast-track--stack' : '', isExpanded && foldingEnabled ? 'mptk-toast-track--expanded' : '', `mptk-toast-track--${position}`].filter(Boolean).join(' ')}>
        {visible.map((entry, index) => {
          const seq = lifecycle.seqOf(entry.id)
          const scale = stacked ? stackScaleX(index, screenWidth) : 1
          // 实测高度参与 y 计算（sonner-native position-utils 的 allToastHeights）。
          const h = (id: number): number => heights[id] ?? 70
          const gap = 8
          let y: number
          if (stacked) {
            // 折叠统一「新→旧」，前端 index 0（最新、最宽）贴锚点；top y 为正、bottom y 为负。
            const frontHeight = h(visible[0]?.id ?? entry.id)
            const offset = frontHeight + index * STACK_GAP - h(entry.id)
            y = position === 'top' ? offset : -offset
          } else if (position === 'top') {
            y = 0
            for (let i = 0; i < index; i += 1) y += h(visible[i]?.id ?? entry.id) + gap
          } else {
            y = 0
            for (let i = visible.length - 1; i > index; i -= 1) y -= h(visible[i]?.id ?? entry.id) + gap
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
}
