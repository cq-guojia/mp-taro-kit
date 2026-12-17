/**
 * 倒计时纯函数：剩余毫秒拆成天 / 时 / 分 / 秒，以及目标时刻换算。
 * 内部模块，零 React / Taro，Node 单测可直接驱动。
 */

/** 剩余时间拆解结果：天 / 时 / 分 / 秒与剩余总秒数。 */
export interface CountdownParts {
  /** 剩余总秒数：向上取整到整秒，到达即 0。 */
  totalSeconds: number
  days: number
  hours: number
  minutes: number
  seconds: number
}

/** 把剩余毫秒拆成天 / 时 / 分 / 秒；小于等于 0 按 0 处理，不足 1 秒按 1 秒（向上取整）。 */
export function splitCountdown(ms: number): CountdownParts {
  const totalSeconds = Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return { totalSeconds, days, hours, minutes, seconds }
}

export interface CountdownTargetInput {
  /** 目标结束时刻（ms 时间戳）；优先于 duration。 */
  targetAt?: number | null
  /** 倒计时时长（ms）；targetAt 无效时按 now + duration 起算。 */
  duration?: number
}

/**
 * 换算本轮目标时刻（ms）：`targetAt` 有效直接用；否则 `duration` 有效按 `now + duration`；
 * 都没有返回 `null`（无倒计时态，不建定时器）。
 */
export function resolveCountdownTarget(input: CountdownTargetInput, now: number): number | null {
  if (typeof input.targetAt === 'number' && Number.isFinite(input.targetAt)) return input.targetAt
  if (typeof input.duration === 'number' && Number.isFinite(input.duration) && input.duration > 0) {
    return now + input.duration
  }
  return null
}
