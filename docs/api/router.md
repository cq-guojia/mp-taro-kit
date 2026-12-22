# 路由操作

`mp-taro-kit/router` 提供页面跳转、页面栈治理、回栈更参与守卫槽位。内核零 Taro 依赖，页面栈读取通过 `PlatformFaces` 注入，见[平台能力注入](platform.md)。`mp-taro-kit/router` 保留 `navigateTo` / `redirectTo` / `switchTab` / `reLaunch` / `navigateBack` 作为低层出口，只有导航状态机与 URL 拼装、没有查重与守卫（`switchTab` 带参同样经参数信道送达目标页），且与高层共用状态机、不提供跳过开关；页面代码使用本模块。高 / 低层导航统一返回 `Promise<Result<RouteOutcome>>`：成功 `data` 带跳转结果，失败 `error.kind` 区分 `busy` / `depth` / `cancelled` / `guard` / `platform`，不抛平台错误。

## 接口 / 导出

```ts
import { router, navigateTo, redirectTo, switchTab, reLaunch, navigateBack } from 'mp-taro-kit/router'

router.to(path, params?, options?): Promise<Result<RouteOutcome>>
router.replace(path, params?, options?): Promise<Result<RouteOutcome>>
router.reLaunch(path, params?, { meta }?): Promise<Result<RouteOutcome>>
router.switchTab(path, params?, { meta }?): Promise<Result<RouteOutcome>>
router.back(delta?, params?, { meta }?): Promise<Result<RouteOutcome>>
router.navigate(target): Promise<Result<RouteOutcome>>
router.consumeParams(): RouteParams | null
router.depth(): number
router.stack(): readonly string[]
router.beforeEach(fn): () => void
router.afterEach(fn): () => void
router.extend(actions): void

navigateTo(options): Promise<Result<RouteOutcome>>
redirectTo(options): Promise<Result<RouteOutcome>>
switchTab(options): Promise<Result<RouteOutcome>>
reLaunch(options): Promise<Result<RouteOutcome>>
navigateBack(delta?): Promise<Result<RouteOutcome>>
```

`Result` / `ResultError` 来自 `mp-taro-kit/js-utils/result`，`RouteOutcome` 随本出口导出。

### 参数 / 输入

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `path` | `string` | 是 | 宿主页路径 | 内核统一补前导斜杠，查询串由 `params` 生成 |
| `params` | `RouteParams` | 否 | 值为 `string \| number \| boolean \| undefined` | `undefined` 键丢弃；`switchTab` 的参数经参数信道送达目标页，不进平台 URL |
| `options.meta` | `RouteMeta` | 否 | 默认 `{}` | 传给前后置钩子的元数据；不进 URL、不进目标页参数 |
| `options.force` | `boolean` | 否 | 默认 `false` | 跳过查重，强制新开实例 |
| `options.skipBefore` | `boolean` | 否 | 默认 `false` | 跳过全部前置守卫，后置仍执行 |
| `options.skipAfter` | `boolean` | 否 | 默认 `false` | 跳过全部后置守卫，前置不受影响 |
| `options.before` | `BeforeHook \| BeforeHook[]` | 否 | 本次前置守卫，可传单个或数组 | 排在全局 `beforeEach` 之后 |
| `options.after` | `AfterHook \| AfterHook[]` | 否 | 本次后置守卫，可传单个或数组 | 排在全局 `afterEach` 之后 |
| `delta` | `number` | 否 | 默认 `1` | 超出栈深时收敛为退到栈底并开发态告警 |
| `fn` | `BeforeHook \| AfterHook` | 是 | 可 async | 钩子按注册顺序执行；返回值是注销函数 |
| `options` | `RouteToOptions` | 否 | 仅 `to` / `replace` 支持全部字段 | `reLaunch` / `switchTab` / `back` 仅支持 `meta` |

### navigate 指令

`router.navigate(target)` 用于「跳转参数来自接口 / 配置数据」的场景：数据里不能放函数，所以用一个可序列化对象描述一次跳转，由库翻译成对应的一等方法调用。它**只做分发**，查重、导航状态机、守卫、参数信道全部沿用 `to` / `replace` 等原方法。

| `target` 字段 | 类型 | 适用 action | 说明 |
|---|---|---|---|
| `action` | `push \| replace \| reLaunch \| switchTab \| back` | 全部 | 缺省 `push`；取值即等价方法的动作名 |
| `path` | `string` | 除 `back` 外 | 纯页面路径，**不能带 `?` / `#`**，参数一律放 `params` |
| `params` | `RouteParams` | 全部 | `switchTab` 的参数同样经参数信道送达目标页，不进平台 URL |
| `meta` | `RouteMeta` | 全部 | 传给前后置钩子，不进 URL 与页面参数 |
| `force` | `boolean` | 仅 `push` / `replace` | 跳过查重；`reLaunch` 传了告警但不生效，`switchTab` / `back` 静默忽略 |
| `delta` | `number` | 仅 `back` | 正整数，默认 `1`；回退层数 |

```ts
// 接口/配置下发什么就直接喂什么
await router.navigate({ path: 'pages/order/detail/index', params: { id: 42 } })
await router.navigate({ action: 'replace', path: 'pages/login/index' })
await router.navigate({ action: 'switchTab', path: 'pages/home/index', params: { from: 'login' } })
await router.navigate({ action: 'back', delta: 2, params: { refresh: true } })
```

权限、拨号、订阅消息、小程序跳转、事件派发属于业务 / 平台协议，**不在此建模**，由宿主在调用前自行处理后只把「页面动作」交给 `navigate`。

`RouteHookContext` 含 `action`（`push` / `replace` / `reLaunch` / `switchTab` / `back`）、`to`、`from`（归一化纯路径，无前导斜杠与查询串）、`params`、`meta`。`RouteMeta` 默认允许任意字段；宿主可用 `declare module 'mp-taro-kit/router' { interface RouteMeta { ... } }` 补业务字段的类型。`RouteResult` 同样带 `meta`，前后置钩子读到同一份；字段口径见下节「后置钩子」。

`meta` 是**本次跳转载荷**，随调用传入、钩子读完即弃，页面不可读取；这与 vue-router 挂在路由表上、页面可用 `useRoute().meta` 读取的静态 `meta` 不同——本库按定稿不做全局路由表，故无法提供静态元数据。字段名与可扩展类型写法借鉴 vue-router，语义是 per-call 载荷。

### 返回 / 输出

| 方法 | 返回 | 说明 |
|---|---|---|
| 六个高层跳转方法（含 `navigate`）与五个低层出口 | `Promise<Result<RouteOutcome>>` | 成功 `success: true`，`data` 为 `RouteOutcome`；失败 `success: false`，`error.kind` 见「错误 / 抛出」 |
| `consumeParams` | `RouteParams \| null` | 一次性取出传给当前页的新参，取走即清除 |
| `depth` | `number` | 当前页面栈层数 |
| `stack` | `readonly string[]` | 当前页面栈纯路径快照，栈底在前 |
| `beforeEach` / `afterEach` | `() => void` | 注销函数：只摘注册时那一份，重复调用无副作用 |

成功时 `data`（`RouteOutcome`）的字段：

| 字段 | 说明 |
|---|---|
| `action` | 实际动作；低层出口按动作映射：`navigateTo` → `push`、`redirectTo` → `replace`、其余同名 |
| `to` | 归一化纯路径（无前导斜杠与查询串）；`back` 为实际退到的目标页，栈空或目标未知为空串 |
| `from` | 跳转前栈顶页的归一化纯路径，栈空为空串 |
| `meta` | 本次跳转的 `meta`；低层出口不接收 `meta`，恒为 `{}` |

### 跳转语义

| 方法 | 行为 |
|---|---|
| `to` | 先查重：命中栈内既有页则回栈复用、新参经参数信道送达；命中当前页则 `redirectTo` 重开本页；未命中则压栈；栈满 10 层时降级 `replace` 并开发态告警 |
| `replace` | 查重逻辑同 `to`；命中则回栈复用并更参；未命中或命中当前页则 `redirectTo` 替换栈顶 |
| `reLaunch` | 销毁全部页面后以目标页单页重开 |
| `switchTab` | 切换 tab 页；平台 URL 不能带 query，`params` 按目标路径暂存，交给目标页 `load` / 下次 `show` 读取 |
| `back` | 回退 `delta` 层，可经参数信道给目标页送参；栈仅剩一页时拒绝（`success: false`、`error.kind: 'cancelled'`），开发态告警 |
| `navigate` | 按 `target.action` 转调上表对应方法，语义与该方法完全一致，不另做查重或降级 |

查重键为去前导斜杠与查询串后的页面路径。`to` 命中当前页、`replace` 未命中、`replace` 命中当前页与 `reLaunch` 都会销毁重建对应页面，只有“命中栈内下方既有页”这一路复用实例。

参数信道分两种载体：

- **回栈复用（`to` / `replace` 命中栈内既存页、`back`）**：以页面对象为键存一次性参数，回栈前同步写入，目标页 `onShow` 调 `consumeParams()` 消费；回退失败时撤销已写入的参数。页面不消费则参数不会被其它实例误读，也不会自动进 `onLoad` 的 URL 参数。
- **`switchTab` 带参**：目标页对象调用时可能还不存在，参数按规范化路径暂存；平台调用失败立即清除，不传 / 空 `params` 时清掉该路径旧待取项，成功后被目标页生命周期核心一次性取走。目标页是**首次加载**时，在 `load` 相位用这份参数整份替换本页 `ctx.params`；目标页**已经加载过**（微信回到已存在的 tab 页只触发 `show` 不重走 `load`）时，在下一次 `show` 相位整份替换本页 `ctx.params`，随后 `onShow` 钩子、behaviors 与 `usePageParams()` 都读到新参数。不带参数的 `switchTab` 不改变目标页已有参数。待取参数不做定时过期，靠消费即删与同路径再次 `switchTab` 覆盖 / 空参清除收口。

全站共用一个导航状态机：同一时刻只有一个 active 导航，分 `guarding`（前置守卫执行中）与 `dispatching`（平台路由调用在飞）两段相位。新导航到来时按当前相位裁决：

| 当前 active | 新导航行为 |
|---|---|
| 无 | 新建导航，进入 `guarding` |
| `guarding` | 取消旧导航（旧调用立即失败、`error.kind: 'cancelled'`、不发送平台调用、不跑后置钩子），新导航继承深度 +1 并从守卫开头完整重跑；守卫链深度超过 10 层则取消当前导航、告警「守卫内跳转嵌套超过上限 10 层，已中止本次跳转」，本次失败（`error.kind: 'depth'`）。低层出口不跑守卫、不进入守卫链，因此不受此上限约束 |
| `dispatching` | 本次被丢弃，失败（`error.kind: 'busy'`）、开发态告警（防连点），不跑后置钩子 |

任何出口（平台 settle、守卫返回 `false` / 抛错、被取消、改跳执行完毕）都按票对象身份清空 active，旧调用的收尾不会误清新导航；状态由真实路由事件与守卫 Promise 决定，不使用定时器防抖。

### 守卫钩子

前置钩子按注册顺序串行执行，可 `await` 宿主自己的弹窗；后置钩子在跳转结束后按注册顺序执行：

| 前置返回 | 行为 |
|---|---|
| `true` 或不写 return | 继续下一个守卫 |
| `false` | 取消本次跳转，后置钩子不执行，调用方得到 `success: false`、`error.kind: 'guard'` |
| 路径字符串或 `{ to, params?, mode? }` | 取消原目标，改跳指定页；`mode` 取 `push` / `replace` / `reLaunch`，默认 `replace`；改跳不再过守卫、不重复取票，执行完毕后进入后置钩子。`push` 模式直连 `navigateTo`，不参与查重与 10 层降级——改跳是纠正目标，不再做业务查重 |
| 抛错 | 取消本次跳转，后置钩子不执行，调用方得到 `success: false`、`error.kind: 'guard'`，`error.cause` 保留原始错误 |

后置钩子收到 `{ success, action, to, from, meta, error? }`，平台失败与改跳都会执行，`to` 为最终目标（`back()` 成功退栈时回填实际退到的页，失败时为归一化后的空串）。`error` 为 `ResultError`：平台路由调用抛错时 `kind: 'platform'`、`cause` 为原始错误；`back()` 因栈仅剩一页被拒时 `kind: 'cancelled'`。守卫抛错与守卫返回 `false` 一样失败且不跑后置钩子。后置返回 `false` 只终止后续后置钩子，**不能撤销已经发生的跳转**。

`beforeEach` / `afterEach` 返回**注销函数**：页面或模块卸载时调一次即可摘掉自己那份，避免守卫随路由生命周期累积、重复执行。同一函数注册两次会得到两个注销函数，各摘各的；注销函数重复调用无副作用。

前置钩子在 `guarding` 相位执行，此时调用 `router.to` / `replace` / `back` / `switchTab` / `reLaunch` / `navigate` 会取消当前导航并发起一次完整的新导航（重新走全部前置守卫，有自己的返回值与后置钩子），原调用失败（`error.kind: 'cancelled'`）且不跑后置钩子；不 `await` 也不会二次 dispatch。守卫等待期间来自弹窗等外部并发跳转同样按「最后意图为准」取代旧导航——被取代的守卫在 `await` 之后的业务代码仍会执行，只是结果被忽略，提示 / 弹窗等副作用需业务留意。无条件重定向的守卫可能由此形成循环，由 10 层上限兜底，建议对登录页放行或改用返回目标。

需要改跳且不想重跑守卫时仍用上表的返回目标协议，该协议完全不变：同一次导航改目标、不重跑守卫、不重复取票、改跳执行完只跑一次后置钩子。低层出口不跑守卫：`guarding` 阶段直接取代当前导航并发送（不进入守卫链，不受 10 层守卫嵌套上限约束），`dispatching` 阶段静默失败（`error.kind: 'busy'`，不告警）。需要弹窗拦截时，在钩子里 `await` 宿主弹窗，返回 `true` 或 `false`。系统返回、侧滑与直接调用 Taro 路由不经过守卫。

`force` 只跳过查重；`skipBefore` 跳过全部前置（含全局与本次 `before`），`skipAfter` 跳过全部后置（含全局与本次 `after`），三者互不替代。

守卫只做交互拦截，**不是权限闸门**：调用方可用 `skipBefore` 跳过、低层 `navigateTo` 与系统返回也不过守卫。权限校验必须在页面或服务端兜底，不能只依赖全局前置守卫。

### 扩展业务方法

库提供供宿主扩充的 `RouteActions` 接口（带一个不参与运行的标记字段）。类型声明、实现与注册写在同一个文件，app 入口只引入该文件一次；不另设注册选项：

```ts
// src/router-actions.ts
import { router } from 'mp-taro-kit/router'
import { requireAuth } from './auth'

declare module 'mp-taro-kit/router' {
  interface RouteActions {
    toAuth(scope?: string): Promise<Result<RouteOutcome>>
    toOrderDetail(id: string): Promise<Result<RouteOutcome>>
  }
}

const actions = {
  toAuth: (scope?: string) => router.to('/pages/auth/index', { scope }, { before: requireAuth() }),
  toOrderDetail: (id: string) => router.to('/pages/order/detail', { id }),
} satisfies RouteActions

router.extend(actions)
```

之后调用方直接使用扩展方法：

```ts
router.toAuth('phone')
router.toOrderDetail('42')
```

`extend` 禁止覆盖核心方法名，同名扩展键允许重注册以兼容 HMR。只声明类型而未注册时，运行时方法为 `undefined`；注册必须与初始化放在同一处。

### 示例

```ts
declare module 'mp-taro-kit/router' {
  interface RouteMeta {
    permission?: string
  }
}

router.beforeEach(({ meta }) => {
  if (!meta.permission) return
  return can(meta.permission)
})

const result = await router.to('/pages/order/detail', { id: '42' }, { meta: { permission: 'order.read' } })
if (!result.success) return

const params = router.consumeParams()
```

### 错误 / 抛出

| 场景 | 行为 |
|---|---|
| 未初始化 `createKitApp` 或 `configure` | 抛带修复指引的 Error（在取导航票之前抛，不会被当成失败 Result 吞掉） |
| `extend` 覆盖核心方法名 | 当场抛错 |
| `navigate` 指令非法（未知 `action`、空 `path`、`path` 带查询串、`delta` 非正整数） | 抛 `TypeError`，在调用一等方法之前抛，不占导航票、不发平台调用 |
| 平台路由调用失败 | 返回失败 `Result`，`error.kind: 'platform'`，`error.cause` 为原始错误，不抛错 |
| `dispatching` 阶段并发调用被丢弃 | 返回失败 `Result`，`error.kind: 'busy'`，按项目告警通道提示，`after` 钩子不执行 |
| 守卫内跳转嵌套超过 10 层 | 取消当前导航、告警「守卫内跳转嵌套超过上限 10 层，已中止本次跳转」，本次失败 `error.kind: 'depth'` |
| 前置守卫返回 `false` | 返回失败 `Result`，`error.kind: 'guard'`，不 dispatch、不跑后置 |
| 前置守卫抛错 | 返回失败 `Result`，`error.kind: 'guard'`，`error.cause` 保留原始错误；告警「前置守卫抛错」，不 dispatch、不跑后置 |
| 导航被更新的导航取代 | 旧调用返回失败 `Result`，`error.kind: 'cancelled'`，不 dispatch、不跑后置 |
| `back()` 栈仅剩一页 | 返回失败 `Result`，`error.kind: 'cancelled'`，开发态告警 |

### 边界与限制

- 页面栈上限为微信官方硬上限 10 层，不做配置项。
- tab 页各自独立页面栈，跨 tab 查重不可行；回到已加载的 tab 页只触发 `show`，带参 `switchTab` 的整份替换在下次 `show` 生效。
- `switchTab` 参数需目标页接入 `<KitPage>` 或 `usePageLifecycle` 才会被自动取走；不走页面生命周期的页面不会消费待取参数。
- 系统返回与侧滑无法拦截；需要自定义返回行为时使用自定义导航栏。
- H5 端页面栈为 Taro 模拟结构，跨端前需单独回归；React Native 不支持。
- 不使用 `routeType` 或自定义转场：Skyline 下存在黑屏问题。

### 相关

[平台能力注入](platform.md)、[应用接入](app.md)、[Cell 单元格](cell.md)

## 更新日志

- 2026-12-03 16:14:34：修正复核意见：锁释放、后置语义、改跳模式、边界与示例类型
- 2026-12-03 16:16:17：修正复核：false 归因补守卫抛错
- 2026-12-16 19:20:00：`beforeEach` / `afterEach` 改为返回注销函数（只摘自己那份，可重复调用）
- 2026-12-03 16:52:38：before/after 支持单个或数组，本次钩子排在对应全局钩子之后
- 2026-12-03 17:00:14：新增 skipAfter 与 skipBefore 成对，demo 守卫文案精简
- 2026-12-03 17:02:07：新增 skipAfter 与 skipBefore 成对，demo 守卫文案精简
- 2026-12-03 17:14:59：新增 RouteMeta：跳转 option.meta 传给前后置钩子，不进 URL 与页面参数
- 2026-12-03 17:28:32：三角色审查后修复：拆分 RouteToOptions/RouteOptions 类型、meta 共享引用、参数适用范围
- 2026-12-04：`RouteResult.ok` → `success`；未 `configure()` 在取导航票前抛（不再被吞成 `false`）；在途丢弃补告警；`back()` 的 `RouteResult.to` 回填目标页
- 2026-12-03 17:36:14：参数规范命名：guard/afterGuard/skipGuard/skipAfterGuard → before/after/skipBefore/skipAfter；meta 定性为 per-call 载荷
- 2026-12-16：新增 `router.navigate(target)` 与 `RouteTarget`：数据驱动的跳转分发（`action` / `path` / `params` / `meta` / `force` / `delta`），只转调一等方法；非法指令抛 `TypeError`；`navigate` 进核心方法表，`extend` 不能覆盖
- 2026-12-17：B8 守卫内再导航：布尔在途锁改为导航状态机（`guarding` → `dispatching`），守卫阶段新导航取消旧导航并完整重跑（上限 10 层）、平台在飞仍丢弃告警；守卫内 `router.*` 与低层统一接入，redirect-return 协议与公开 API 不变
- 2026-12-17：补口径：10 层上限只约束守卫链，低层出口在 `guarding` 阶段直接取代并发送、不进入守卫链，不受该上限约束
- 2026-12-18：高低层导航统一改返回 `Result<RouteOutcome>`：成功 `data` 为 `{ action, to, from, meta }`；失败 `error.kind` 分 `busy` / `depth` / `cancelled` / `guard` / `platform`（最后两类抛错时 `cause` 保留原始错误）；`RouteResult.error` 归一为 `ResultError`；开发者契约错误（未 `configure()`、`navigate()` 指令非法）照抛
- 2026-12-22：`router.switchTab` 签名改为 `(path, params?, options?)`，`navigate` 的 `switchTab` 分支与低层 `switchTab` 同步支持 `params`；参数不进平台 URL，按路径暂存并由页面生命周期在首次 `load` 或已加载页下次 `show` 整份替换 `ctx.params`；失败 / 空参清理待取参数
