# 通用频控

按 key 控制「是否允许展示 / 已展示几次 / 是否已完成或关闭」，支持累计上限、滚动冷却、自然日窗口与多账号隔离。零 React、零 Taro、零样式，默认经 `storage` 底座持久化；公开出口 `mp-taro-kit/frequency` 只导出一个默认门面对象与全部类型。

## 接口 / 导出

出口：`mp-taro-kit/frequency`

```ts
import frequency from 'mp-taro-kit/frequency'

const { check, tryAcquire, markShown, markCompleted, markDismissed, getRecord, reset, createFrequency } = frequency
function createFrequency(config?: FrequencyConfig): FrequencyClient
```

| 成员 | 签名 | 说明 |
|---|---|---|
| `check(key, options?)` | `Promise<FrequencyDecision>` | 只判定是否允许展示，**不写记录、不计次** |
| `tryAcquire(key, options?)` | `Promise<FrequencyDecision>` | 原子「判定并计次」；允许时写入一次展示记录，写入成功后触发 `onShown`（`scope: 'always'` 放行时同样触发）；同 key 并发时第二个直接返回 `{ allowed: false, reason: 'busy' }` |
| `markShown(key, options?)` | `Promise<FrequencyRecord>` | 记录一次真实展示（`shownCount` / 窗口计数原子递增），写入成功后触发 `onShown`（`scope: 'always'` 返回内存临时记录并触发） |
| `markCompleted(key, options?)` | `Promise<FrequencyRecord>` | 标记当前版本完成（`completed` / `completedAt`），写入成功后触发 `onComplete` |
| `markDismissed(key, options?)` | `Promise<FrequencyRecord>` | 标记当前版本被关闭（`dismissed` / `dismissedAt`） |
| `getRecord(key, options?)` | `Promise<FrequencyRecord \| null>` | 读取归一化后的记录；不存在返回 `null`，旧版本 / 脏数据按空记录读 |
| `reset(key, options?)` | `Promise<void>` | 删除记录（自定义 store 无 `remove` 时回写空记录） |
| `createFrequency(config?)` | `FrequencyClient` | 创建独立实例，提供与上面同名的方法及 `of(key, overrides?)` 返回单 key 句柄 |

默认对象不含 `of`；需要固定 key 与规则覆盖时用 `createFrequency().of(key, overrides)`。

### check / markShown / tryAcquire 分工

- **延迟展示**（判定后还要等待、播放或确认真正展示）：先用 `check` 判是否允许（只读、不计次，可重复调用），到真正开始展示时再调 `markShown` 计次；期间被打断不会消耗额度。
- **直接展示**（允许即展示）：用 `tryAcquire` 一步完成判定并计次，允许即写入；写失败仍返回允许与内存记录，但不触发 `onShown`。
- `tryAcquire` 成功即消耗一次额度；不要与 `markShown` 对同一次展示重复调用。

### 规则字段

`FrequencyRule`（`options` / `config.defaults` / `config.policies[key]` / `handle` 固定覆盖共用）：

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `scope` | `'local' \| 'session' \| 'always'` | `'local'` | `local` 持久化到 storage；`session` 仅本次进程内存（跨副本共享，`resetKitForTests` 清空）；`always` 不读写任何存储、始终放行（仍执行 `shouldShow`） |
| `version` | `string` | `'v1'` | 存入记录；仅接受非空字符串（空串回退 `'v1'`）；读取时版本不一致视同全新空记录，写入自动覆盖同 key，不堆积废键 |
| `userKey` | `string` | — | 同设备多账号隔离键；非空时 `storageKey` 编码为 `u:${encodeURIComponent(userKey)}:${encodeURIComponent(key)}`，否则为 `encodeURIComponent(key)` |
| `maxCount` | `number` | `1` | 当前版本累计展示上限；`Infinity` 不限；`NaN` / 负数按 `0`，有限正数向下取整 |
| `cooldown` | `FrequencyCooldown` | — | `{ type: 'rolling', ms }` 滚动冷却；`{ type: 'calendar-day', days?, tzOffsetMinutes? }` 跨自然零点冷却（`days` 默认 1，`<= 0` / `NaN` 无冷却，有限正数向下取整，`Infinity` 永久冷却）；`ms` 负数 / `NaN` 按 0 |
| `windowLimit` | `{ type: 'calendar-day'; maxCount; tzOffsetMinutes? }` | — | 单自然日周期上限，可与累计上限组合（如每天 2 次、累计 4 次） |
| `stopOnComplete` | `boolean` | `true` | 完成后是否禁止展示 |
| `stopOnDismiss` | `boolean` | `true` | 关闭后是否禁止展示 |
| `store` | `FrequencyStore` | — | 仅 `FrequencyCallOptions` / `FrequencyConfig` 提供，覆盖存储适配器 |

合并优先级：库默认值 < `config.defaults` < `config.policies[key]` < `handle` 固定 overrides < 单次调用 `options`；`cooldown` / `windowLimit` 按完整对象覆盖，仅 `undefined` 回退上层。

`createFrequency` 额外配置：`namespace`（默认 `'frequency'`，不可含 `':'`）、`prefix`（不传时动态读 `getKitConfig().runtime.storage.prefix` → `DEFAULT_STORAGE_PREFIX`）、`getUserKey()`（显式 `userKey` 优先）、`store`、`defaults`、`policies`、`hooks`、`now()`（时钟注入，默认 `Date.now`，用于单测自然日与冷却）。

> 提示：`storage` 外层会再编码一次 `storageKey`，直接查看原始平台缓存键时看到 `%25` 属预期，不要据此调整 `storageKey` 编码。

### 判定与钩子

判定顺序固定：`completed` → `dismissed` → `max-count` → `window-limit` → `cooldown` → `shouldShow`；被拒绝分支触发 `onSkip(reason, record, ctx)`。自然日按 `tzOffsetMinutes`（缺省取当前时区）偏移后以 UTC 日期计算 `YYYY-MM-DD` 窗口键；`calendar-day` 冷却用偏移后的自然日序号差判断。

`FrequencyHooks`：

| 钩子 | 签名 | 说明 |
|---|---|---|
| `shouldShow` | `(ctx, record) => boolean \| Promise<boolean>` | 规则通过后的最后一道拦截；返回 `false` 记为 `blocked-by-hook` |
| `onShown` | `(record, ctx) => void` | `markShown` / `tryAcquire` 写入成功后触发（`scope: 'always'` 放行时同样触发） |
| `onComplete` | `(record, ctx) => void` | `markCompleted` 写入成功后触发 |
| `onSkip` | `(reason, record, ctx) => void` | 任意拒绝分支触发（含 `busy`） |

`shouldShow` 返回 `false` 时判定为 `blocked-by-hook`；`onSkip` 在所有拒绝分支触发（含 `busy`）。钩子参数与 `ctx` 为 `{ key, storageKey, version, userKey?, scope, now }`。钩子抛错不打断流程或吞掉判定结果（安全告警）；存储读写失败按空记录 / 写入失败降级，不抛未捕获异常，写失败时不触发 `onShown` / `onComplete`。

### 示例

```ts
import frequency from 'mp-taro-kit/frequency'

const guide = frequency.createFrequency({
  getUserKey: () => currentUserId,
  policies: {
    'second-floor-guide': {
      maxCount: 3,
      cooldown: { type: 'rolling', ms: 24 * 60 * 60 * 1000 },
    },
  },
})

// 延迟展示：进页判定，允许且未被打断、真正开始时再记一次展示
const decision = await guide.check('second-floor-guide')
if (decision.allowed) {
  await guide.markShown('second-floor-guide')
}

// 直接展示：一步判定并计次
const acquired = await guide.tryAcquire('promo-card')
if (acquired.allowed) {
  showPromoCard()
}

// 用户真正拉进二楼后完成闭环
await guide.markCompleted('second-floor-guide')
```

### 相关

- [对外出口清单](exports.md)
- [应用级接入](app.md)

## 更新日志

- 2026-12-30 20:35:20：新建通用频控底座契约：规则字段与合并优先级、判定顺序、三类存储作用域、并发 busy、钩子与失败降级
- 2026-12-30 21:00:56：补充 `check` / `markShown` / `tryAcquire` 分工、`onShown` 触发口径、`tryAcquire` 示例、`storageKey` 二次编码提示与异常数值归一化口径
