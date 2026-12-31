import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDidHide, useDidShow } from '@tarojs/taro'
import frequency from '../frequency/index.js'
import type { FrequencyCallOptions, FrequencyHooks } from '../frequency/types.js'
import {
  resolveSecondFloorGuideDelayMs,
  resolveSecondFloorGuidePeekOffsetPx,
  resolveSecondFloorGuideStepDuration,
  SECOND_FLOOR_TRANSITION_MS,
} from './second-floor.js'
import type {
  KitPageSecondFloorGuideInterruptReason,
  KitPageSecondFloorGuideOptions,
} from './second-floor-guide-types.js'

type SecondFloorGuidePhase = 'idle' | 'delay' | 'checking' | 'peek' | 'retract'

interface SecondFloorGuideRuntime {
  phase: SecondFloorGuidePhase
  snap: number | null
  peekHeight: number
}

const IDLE_GUIDE_RUNTIME: SecondFloorGuideRuntime = {
  phase: 'idle',
  snap: null,
  peekHeight: 0,
}

export interface UseSecondFloorGuideOptions {
  /** `secondFloor.guide` 配置；未配置时完全关闭、零读写零渲染。 */
  guide?: KitPageSecondFloorGuideOptions
  /** 是否允许启动（内置滚动开启且配置了 secondFloor）。 */
  enabled: boolean
  /** 当前滚动视口高度（px），用于解析百分比 offset。 */
  viewportHeight: number
  /** 引导收回动画时长（ms），默认跟随 secondFloor.transition.durationMs / 320。 */
  retractMs?: number
  /** 启动前的页面状态校验：顶部区未展开、刷新中/回缩中、用户已有手势位移等返回 false。 */
  canStart: () => boolean
}

export interface UseSecondFloorGuideResult {
  /** 当前引导状态机阶段。 */
  phase: SecondFloorGuidePhase
  /** 传给 `<MotionScroll activeSnap>` 的引导吸附高度；空闲为 null。 */
  snap: number | null
  /** 引导露出高度（px）；> 0 即 guidePeekActive（含收回过渡期间）。 */
  peekHeight: number
  /** 引导 peek 预览态是否激活。 */
  peekActive: boolean
  /** 二楼下缘指示内容：undefined 用默认细双下箭头，false 隐藏，其余自定义节点。 */
  indicator?: ReactNode | false
  /** 轻点一楼或上滑收回引导：保留内容平滑 320ms 收回至 0 后归 idle；retract 阶段重复调用忽略。 */
  dismiss: (reason: KitPageSecondFloorGuideInterruptReason) => void
  /** 用户明确继续往下拉时交出控制权：清掉引导定时并置 snap=null，不播收回动画。 */
  releaseForPull: () => void
  /** MotionScroll 真实下拉位移（dy > 0）时调用：仅 delay/checking 期静默取消，peek/retract 由手势层判定。 */
  notifyMove: (dy: number) => void
  /** MotionScroll 滚动时调用：平滑收回引导。 */
  notifyScroll: () => void
  /** 用户真正拉进二楼触发 onOpen 时调用：按 stopOnOpen 决定完成或中断。 */
  notifyOpen: () => void
  /** MotionScroll 松手未进二楼时调用：把等待中的 stopOnOpen=false 手势中断按普通触摸回调收口。 */
  notifySettle: () => void
}

function resolveGuideHooks(guide: KitPageSecondFloorGuideOptions): FrequencyHooks {
  const hooks: FrequencyHooks = {}
  if (guide.shouldShow !== undefined) hooks.shouldShow = guide.shouldShow
  if (guide.onShown !== undefined) hooks.onShown = guide.onShown
  if (guide.onComplete !== undefined) hooks.onComplete = guide.onComplete
  if (guide.onSkip !== undefined) hooks.onSkip = guide.onSkip
  return hooks
}

function resolveGuideCallOptions(guide: KitPageSecondFloorGuideOptions): FrequencyCallOptions {
  const hooks = resolveGuideHooks(guide)
  if (guide.handle !== undefined) return hooks
  const options: FrequencyCallOptions = { ...(guide.rule ?? {}), ...hooks }
  if (guide.store !== undefined) options.store = guide.store
  return options
}

async function checkGuideFrequency(guide: KitPageSecondFloorGuideOptions): Promise<boolean> {
  try {
    const options = resolveGuideCallOptions(guide)
    const decision = guide.handle !== undefined
      ? await guide.handle.check(options)
      : await frequency.check(guide.id, options)
    return decision.allowed
  } catch (error) {
    console.warn('[mp-taro-kit/kit-page] secondFloor.guide 频控检查失败，已跳过本次引导：', error)
    return false
  }
}

async function markGuideShown(guide: KitPageSecondFloorGuideOptions): Promise<void> {
  try {
    const options = resolveGuideCallOptions(guide)
    if (guide.handle !== undefined) await guide.handle.markShown(options)
    else await frequency.markShown(guide.id, options)
  } catch (error) {
    console.warn('[mp-taro-kit/kit-page] secondFloor.guide 记录引导展示失败：', error)
  }
}

async function markGuideCompleted(guide: KitPageSecondFloorGuideOptions): Promise<void> {
  try {
    const options = resolveGuideCallOptions(guide)
    if (guide.handle !== undefined) await guide.handle.markCompleted(options)
    else await frequency.markCompleted(guide.id, options)
  } catch (error) {
    console.warn('[mp-taro-kit/kit-page] secondFloor.guide 记录二楼转化失败：', error)
  }
}

/** 二楼入口单次水滴预览引导：延迟 → 频控 → 露出 → 收回；全部状态机与清理集中在这里。 */
export function useSecondFloorGuide({
  guide,
  enabled,
  viewportHeight,
  retractMs,
  canStart,
}: UseSecondFloorGuideOptions): UseSecondFloorGuideResult {
  const missingIdentity = guide !== undefined
    && guide.handle === undefined
    && (typeof guide.id !== 'string' || guide.id.trim() === '')
  const invalid = enabled && missingIdentity
  const active = enabled && guide !== undefined && !invalid

  const [runtime, setRuntimeState] = useState<SecondFloorGuideRuntime>(IDLE_GUIDE_RUNTIME)
  const runtimeRef = useRef<SecondFloorGuideRuntime>(IDLE_GUIDE_RUNTIME)
  const configRef = useRef<KitPageSecondFloorGuideOptions | null>(null)
  configRef.current = active && guide !== undefined ? guide : null
  const canStartRef = useRef(canStart)
  canStartRef.current = canStart
  const viewportRef = useRef(viewportHeight)
  viewportRef.current = viewportHeight
  const retractMsRef = useRef(retractMs)
  retractMsRef.current = retractMs

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const runRef = useRef(0)
  const visibleRef = useRef(true)
  const cycleArmedRef = useRef(false)
  const completedRef = useRef(false)
  const pendingGestureRef = useRef<KitPageSecondFloorGuideInterruptReason | null>(null)
  const mountedRef = useRef(true)
  const warnedInvalidRef = useRef(false)

  useEffect(() => {
    if (!invalid) return
    if (warnedInvalidRef.current) return
    warnedInvalidRef.current = true
    console.warn('[mp-taro-kit/kit-page] secondFloor.guide 需要提供非空 id 或 handle，已跳过引导')
  }, [invalid])

  const clearTimer = (): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }
  const setRuntime = (next: SecondFloorGuideRuntime): void => {
    runtimeRef.current = next
    setRuntimeState(next)
  }
  const notifyInterrupt = (reason: KitPageSecondFloorGuideInterruptReason): void => {
    try {
      configRef.current?.onInterrupt?.(reason)
    } catch (error) {
      console.warn('[mp-taro-kit/kit-page] secondFloor.guide.onInterrupt 抛错：', error)
    }
  }
  const resetToIdle = (): void => {
    clearTimer()
    cycleArmedRef.current = false
    pendingGestureRef.current = null
    setRuntime(IDLE_GUIDE_RUNTIME)
  }
  const abandon = (): void => {
    if (runtimeRef.current.phase === 'idle') return
    runRef.current += 1
    resetToIdle()
  }
  const interrupt = (reason: KitPageSecondFloorGuideInterruptReason): void => {
    const current = runtimeRef.current
    if (current.phase === 'idle') return
    if (current.phase === 'delay' || current.phase === 'checking') {
      abandon()
      return
    }
    runRef.current += 1
    resetToIdle()
    notifyInterrupt(reason)
  }
  const isStartable = (): boolean => visibleRef.current && canStartRef.current()

  const startRetract = (runId: number, peekHeight: number): void => {
    setRuntime({ phase: 'retract', snap: 0, peekHeight })
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      if (!mountedRef.current || runRef.current !== runId) return
      runRef.current += 1
      resetToIdle()
    }, typeof retractMsRef.current === 'number' && Number.isFinite(retractMsRef.current) && retractMsRef.current > 0
      ? retractMsRef.current
      : SECOND_FLOOR_TRANSITION_MS)
  }
  const dismiss = (reason: KitPageSecondFloorGuideInterruptReason): void => {
    const current = runtimeRef.current
    if (current.phase === 'idle' || current.phase === 'retract') return
    if (current.phase === 'delay' || current.phase === 'checking') {
      abandon()
      return
    }
    const runId = runRef.current + 1
    runRef.current = runId
    clearTimer()
    pendingGestureRef.current = null
    startRetract(runId, current.peekHeight)
    notifyInterrupt(reason)
  }
  const releaseForPull = (): void => {
    const current = runtimeRef.current
    if (current.phase === 'idle') return
    if (current.phase === 'delay' || current.phase === 'checking') {
      abandon()
      return
    }
    runRef.current += 1
    resetToIdle()
    if (current.phase === 'peek') {
      if (configRef.current?.stopOnOpen === false) pendingGestureRef.current = 'touch'
      else notifyInterrupt('touch')
    } else if (current.phase === 'retract') {
      notifyInterrupt('touch')
    }
  }
  const startPeek = (runId: number): void => {
    const config = configRef.current
    if (config === null || runRef.current !== runId) return
    if (!mountedRef.current || !isStartable()) {
      runRef.current += 1
      resetToIdle()
      return
    }
    const offsetPx = resolveSecondFloorGuidePeekOffsetPx(config.offset, viewportRef.current)
    if (offsetPx <= 0) {
      resetToIdle()
      return
    }
    const duration = resolveSecondFloorGuideStepDuration(config.duration)
    setRuntime({ phase: 'peek', snap: offsetPx, peekHeight: offsetPx })
    void markGuideShown(config)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      if (!mountedRef.current || runRef.current !== runId) return
      startRetract(runId, offsetPx)
    }, duration)
  }
  const startSchedule = async (runId: number): Promise<void> => {
    const config = configRef.current
    if (config === null || runRef.current !== runId) return
    if (!mountedRef.current || !isStartable()) {
      runRef.current += 1
      resetToIdle()
      return
    }
    setRuntime({ phase: 'checking', snap: null, peekHeight: 0 })
    const allowed = await checkGuideFrequency(config)
    if (!mountedRef.current || runRef.current !== runId) return
    if (!allowed || configRef.current === null || !isStartable()) {
      runRef.current += 1
      resetToIdle()
      return
    }
    startPeek(runId)
  }
  const armGuide = (): void => {
    const config = configRef.current
    if (config === null) return
    const runId = runRef.current + 1
    runRef.current = runId
    clearTimer()
    visibleRef.current = true
    completedRef.current = false
    cycleArmedRef.current = true
    setRuntime({ phase: 'delay', snap: null, peekHeight: 0 })
    const delayMs = resolveSecondFloorGuideDelayMs(config.delayMs)
    if (delayMs === 0) {
      void startSchedule(runId)
      return
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      if (!mountedRef.current || runRef.current !== runId) return
      void startSchedule(runId)
    }, delayMs)
  }
  const notifyMove = (dy: number): void => {
    if (!(typeof dy === 'number' && Number.isFinite(dy) && dy > 0)) return
    const phase = runtimeRef.current.phase
    if (phase === 'idle') return
    if (phase === 'delay' || phase === 'checking') abandon()
  }
  const notifyScroll = (): void => {
    const pending = pendingGestureRef.current
    if (pending !== null) {
      pendingGestureRef.current = null
      notifyInterrupt(pending)
    }
    const phase = runtimeRef.current.phase
    if (phase === 'idle' || phase === 'retract') return
    if (phase === 'delay' || phase === 'checking') {
      abandon()
      return
    }
    dismiss('scroll')
  }
  const notifyOpen = (): void => {
    const config = configRef.current
    if (config === null) return
    const phase = runtimeRef.current.phase
    if (config.stopOnOpen !== false) {
      pendingGestureRef.current = null
      if (phase !== 'idle') {
        runRef.current += 1
        resetToIdle()
      }
      if (!completedRef.current) {
        completedRef.current = true
        void markGuideCompleted(config)
      }
      return
    }
    const pending = pendingGestureRef.current
    if (pending !== null) {
      pendingGestureRef.current = null
      notifyInterrupt('open')
      return
    }
    if (phase === 'peek' || phase === 'retract') interrupt('open')
    else if (phase !== 'idle') abandon()
  }
  const notifySettle = (): void => {
    const pending = pendingGestureRef.current
    if (pending === null) return
    pendingGestureRef.current = null
    notifyInterrupt(pending)
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      runRef.current += 1
      clearTimer()
      cycleArmedRef.current = false
    }
  }, [])
  useEffect(() => {
    if (!active) return
    armGuide()
    return () => {
      runRef.current += 1
      clearTimer()
      cycleArmedRef.current = false
      if (mountedRef.current) {
        runtimeRef.current = IDLE_GUIDE_RUNTIME
        setRuntimeState(IDLE_GUIDE_RUNTIME)
      }
    }
  }, [active])
  useDidHide(() => {
    visibleRef.current = false
    const phase = runtimeRef.current.phase
    if (phase === 'idle') return
    if (phase === 'delay' || phase === 'checking') abandon()
    else interrupt('hide')
  })
  useDidShow(() => {
    visibleRef.current = true
    if (!active) return
    // 挂载 effect 已 arm 或本轮引导尚未结束：跳过首帧重复 arm；结束后再进入页面才重新 arm。
    if (cycleArmedRef.current) return
    armGuide()
  })

  return {
    phase: active ? runtime.phase : 'idle',
    snap: active ? runtime.snap : null,
    peekHeight: active ? runtime.peekHeight : 0,
    peekActive: active && runtime.peekHeight > 0,
    indicator: active && guide !== undefined ? guide.indicator : undefined,
    dismiss,
    releaseForPull,
    notifyMove,
    notifyScroll,
    notifyOpen,
    notifySettle,
  }
}
