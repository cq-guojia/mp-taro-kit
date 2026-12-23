// 倒计时：目标时刻 / 时长两种输入，每秒 tick 一次并给出剩余时间（零 Taro）。
export { useCountdown } from './use-countdown.js'
export type { CountdownHandle, UseCountdownOptions } from './use-countdown.js'
import { splitCountdown, resolveCountdownTarget } from './parts.js'
export type { CountdownParts, CountdownTargetInput } from './parts.js'
export default { splitCountdown, resolveCountdownTarget }
