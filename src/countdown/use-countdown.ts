/**
 * 倒计时 hook：按结束时刻或时长每秒 tick 一次。
 *
 * 每秒按「目标时刻 - 当前时间」重算（不靠 setInterval 累减，切后台回来也准），
 * 到 0 停表并触发一次 `onEnd`；输入变更重建、组件卸载清理。
 * 两种输入：`targetAt`（结束时刻 ms 时间戳）与 `duration`（时长 ms），同时传时 `targetAt` 优先。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  resolveCountdownTarget,
  splitCountdown,
  type CountdownParts,
  type CountdownTargetInput,
} from './parts.js'

export interface UseCountdownOptions extends CountdownTargetInput {
  /** 每秒 tick 一次，拿到当前剩余时间（启动时也会立即给一次当前值）。 */
  onTick?: (parts: CountdownParts) => void
  /** 倒计时从大于 0 走到 0 时触发一次；初始即 0 不触发。 */
  onEnd?: () => void
  /** 是否自动开始，默认 true；false 时等 `start()` 再跑。 */
  autoStart?: boolean
}

export interface CountdownHandle extends CountdownParts {
  running: boolean
  start(): void
  pause(): void
  reset(): void
}

/** 初始展示值：`targetAt` 型算到目标时刻，`duration` 型显示完整时长。 */
function initialPartsOf(input: CountdownTargetInput, now: number): CountdownParts {
  if (typeof input.targetAt === 'number' && Number.isFinite(input.targetAt)) {
    return splitCountdown(input.targetAt - now)
  }
  if (typeof input.duration === 'number' && Number.isFinite(input.duration) && input.duration > 0) {
    return splitCountdown(input.duration)
  }
  return splitCountdown(0)
}

export function useCountdown(options: UseCountdownOptions = {}): CountdownHandle {
  const { targetAt, duration, autoStart = true } = options
  const inputRef = useRef<CountdownTargetInput>({ targetAt, duration })
  inputRef.current = { targetAt, duration }
  const onTickRef = useRef(options.onTick)
  onTickRef.current = options.onTick
  const onEndRef = useRef(options.onEnd)
  onEndRef.current = options.onEnd

  const [parts, setParts] = useState<CountdownParts>(() => initialPartsOf({ targetAt, duration }, Date.now()))
  const [running, setRunning] = useState(false)
  const runningRef = useRef(false)
  const deadlineRef = useRef<number | null>(null)
  const pausedMsRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const endedRef = useRef(false)

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const setRunningBoth = useCallback((next: boolean) => {
    runningRef.current = next
    setRunning(next)
  }, [])

  const tick = useCallback(() => {
    const deadline = deadlineRef.current
    if (deadline === null) return
    const remaining = deadline - Date.now()
    const next = splitCountdown(remaining)
    setParts(next)
    onTickRef.current?.(next)
    if (remaining <= 0) {
      stopTimer()
      setRunningBoth(false)
      if (!endedRef.current) {
        endedRef.current = true
        onEndRef.current?.()
      }
    }
  }, [stopTimer, setRunningBoth])

  /** 启动一轮：展示初始值并起定时器；初始即 0 时只落到 0，不运行、不触发 onEnd。 */
  const begin = useCallback((deadline: number, initial: CountdownParts) => {
    deadlineRef.current = deadline
    endedRef.current = false
    setParts(initial)
    if (initial.totalSeconds <= 0) {
      stopTimer()
      setRunningBoth(false)
      return
    }
    stopTimer()
    setRunningBoth(true)
    onTickRef.current?.(initial)
    timerRef.current = setInterval(tick, 1000)
  }, [stopTimer, setRunningBoth, tick])

  const start = useCallback(() => {
    if (runningRef.current) return
    const now = Date.now()
    const paused = pausedMsRef.current
    if (paused !== null) {
      pausedMsRef.current = null
      begin(now + paused, splitCountdown(paused))
      return
    }
    const target = resolveCountdownTarget(inputRef.current, now)
    if (target === null) return
    begin(target, initialPartsOf(inputRef.current, now))
  }, [begin])

  const pause = useCallback(() => {
    if (!runningRef.current) return
    stopTimer()
    const deadline = deadlineRef.current
    const remaining = deadline === null ? 0 : Math.max(0, deadline - Date.now())
    pausedMsRef.current = remaining
    setRunningBoth(false)
    setParts(splitCountdown(remaining))
  }, [stopTimer, setRunningBoth])

  const reset = useCallback(() => {
    stopTimer()
    pausedMsRef.current = null
    endedRef.current = false
    setRunningBoth(false)
    const now = Date.now()
    const input = inputRef.current
    deadlineRef.current = resolveCountdownTarget(input, now)
    setParts(initialPartsOf(input, now))
  }, [stopTimer, setRunningBoth])

  // 输入变化：按新输入重建（自动开始时立即启动）；卸载清理定时器。
  useEffect(() => {
    stopTimer()
    pausedMsRef.current = null
    endedRef.current = false
    const now = Date.now()
    const input = { targetAt, duration }
    const target = resolveCountdownTarget(input, now)
    deadlineRef.current = target
    const initial = initialPartsOf(input, now)
    setParts(initial)
    if (target === null || autoStart === false || initial.totalSeconds <= 0) {
      setRunningBoth(false)
      return
    }
    setRunningBoth(true)
    onTickRef.current?.(initial)
    timerRef.current = setInterval(tick, 1000)
    return () => stopTimer()
  }, [targetAt, duration, autoStart, stopTimer, setRunningBoth, tick])

  return { ...parts, running, start, pause, reset }
}
