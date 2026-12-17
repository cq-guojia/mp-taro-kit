# 倒计时

按「结束时刻」或「时长」两种输入每秒 tick 一次，给出剩余天 / 时 / 分 / 秒与总秒数；消费方在每秒更新或 `onTick` 回调里格式化文字、执行操作，到 0 自动停表并触发一次 `onEnd`。纯前端本地定时，零网络请求、零 Taro 依赖，仅 hook 依赖 React peer。

## 接口 / 导出

出口：`mp-taro-kit/countdown`

```ts
function useCountdown(options?: UseCountdownOptions): CountdownHandle
function splitCountdown(ms: number): CountdownParts
function resolveCountdownTarget(input: CountdownTargetInput, now: number): number | null
```

- 组件顶层调用（不在条件或循环里），返回 `CountdownParts` 与 `running` / `start` / `pause` / `reset`；不传有效输入时恒为 0、不建定时器。
- 两种输入二选一：`targetAt`（结束时刻，ms 时间戳）或 `duration`（时长，ms）；同时传时以 `targetAt` 为准。
- 每秒按「目标时刻 − 当前时间」重算，不靠 `setInterval` 累减，切后台再回来也准；到 0 自动停表、`running` 变 `false`；输入变更重建；组件卸载清理定时器。
- `onTick` 在启动时立即给一次当前值，之后每秒 tick 一次（归零那次也给）；`onEnd` 只在从大于 0 走到 0 时触发一次，初始即 0 不触发。
- `pause()` 保留当前剩余并停表，`start()` 从暂停值接着倒数；`reset()` 回到初始展示值且不运行，需再调 `start()`。
- `splitCountdown` / `resolveCountdownTarget` 为零 React / 零 Taro 纯函数，非 hook 场景可直接用。

### 参数 / 输入

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `options.targetAt` | `number \| null` | 否 | 与 `duration` 二选一；ms 时间戳 | 目标结束时刻；优先于 `duration`；`null` / 非有限数视为未传 |
| `options.duration` | `number` | 否 | 与 `targetAt` 二选一；> 0 的 ms | 倒计时时长，从启动时刻起算 |
| `options.onTick` | `(parts: CountdownParts) => void` | 否 | 同步函数 | 启动时与每秒 tick 时调用，拿到当前剩余时间 |
| `options.onEnd` | `() => void` | 否 | 同步函数 | 从大于 0 走到 0 时触发一次 |
| `options.autoStart` | `boolean` | 否 | 默认 `true` | `false` 时不自动开始，等 `start()` |
| `splitCountdown(ms)` | `number` | — | 剩余毫秒 | 小于等于 0 / 非有限数按 0 处理；不足 1 秒向上取整为 1 秒 |
| `resolveCountdownTarget(input, now)` | `CountdownTargetInput, number` | — | `now` 为当前 ms 时间戳 | 返回本轮目标时刻（ms）；`targetAt` 有效直接用，否则 `duration` 有效按 `now + duration`，都没有返回 `null` |

### 返回 / 输出

`useCountdown` 返回 `CountdownHandle`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `totalSeconds` | `number` | 剩余总秒数（向上取整到整秒，到达即 0） |
| `days` | `number` | 剩余天数 |
| `hours` | `number` | 剩余小时数（0–23） |
| `minutes` | `number` | 剩余分钟数（0–59） |
| `seconds` | `number` | 剩余秒数（0–59） |
| `running` | `boolean` | 是否运行中 |
| `start()` | `() => void` | 开始 / 从暂停值继续；已结束或未开始时重新按输入起算 |
| `pause()` | `() => void` | 暂停并保留剩余；未运行时不做事 |
| `reset()` | `() => void` | 回到初始展示值且不运行 |

### 示例

```tsx
import { Text } from '@tarojs/components'
import { useCountdown } from 'mp-taro-kit/countdown'

// 活动倒计时：给结束时刻，每秒刷新天 / 时 / 分 / 秒
const { days, hours, minutes, seconds } = useCountdown({
  targetAt: campaignEndAt,
  onTick: ({ hours, minutes, seconds }) => {
    // 每秒跳一次，可在这里改文案或执行操作
  },
  onEnd: () => reloadConfig(),
})

// 验证码倒计时：给时长，点按钮后 start()
const { totalSeconds, running, start } = useCountdown({
  duration: 60_000,
  autoStart: false,
})
// 渲染：running ? `(${totalSeconds}s)后重新获取` : '获取短信验证码'
```

### 相关

- [分享配置与透传](share.md)
- [对外出口清单](exports.md)

## 更新日志

- 2026-12-17 23:15:50：新建倒计时契约：useCountdown 两种输入与每秒 tick，splitCountdown / resolveCountdownTarget 纯函数
