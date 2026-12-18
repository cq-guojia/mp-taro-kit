# 20261218-1303-debf-确认底座其他模块是否需要接入-result: 确认底座其他模块是否需要接入 result

- **Tags**: result, 返回对象, 底座
- **Status**: done · 2026-12-18 14:48:40 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-18 13:03:41 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-18 14:48:40 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

- 前置任务：`20261218-1215-0742-接入-result-统一返回对象并改造-http-结果式入口`（已结案）。该任务完成了 `js-utils-depot` 0.2.0 的 `./result` 子路径与底座 `mp-taro-kit` 的 HTTP 改造：`createHttp` 的 `request / get / post / put / patch / remove / head / upload` 全部直接返回 `Result<T>`，`HttpError` 作为 `error.cause` 保留，hooks 仍可抛 `HttpError`，`TypeError` 等开发者缺陷照抛；并新增 `mp-taro-kit/js-utils/result` 出口转发 `Result / ResultError / createResult / toResult`。
- 用户要求：确认底座除 HTTP 外还有哪些模块应该接入统一 `Result`；原则是「除了只返回 string / int 这类简单值的能力，只要有成败和错误信息的逻辑，都可以考虑用 `Result`」。本任务只做评估与确认，是否改造、改哪些由用户拍板后再执行。
- 底座现有非 HTTP 返回形态（初步盘点）：
  - `src/native.ts:9`：`NativeResult<T> = { success: true; data: T } | { success: false; error: unknown }`，`call / callSync / callOn / callOnSync` 四个入口。
  - `src/http/request.ts:16`：`PlatformResult<T> = { success; statusCode; data; error: string }`，`platformRequest / platformGet / ...` 平台直通层。
  - `src/storage/result.ts:17`：`StorageResult<T>` 四态 `success / missing / expired / error`；`BatchResult<T>` 批量结构；`src/storage/codec.ts:8` 私有槽位 `{ success, text/value, error: StorageError }`。
  - `src/router/low-level.ts`、`src/router/index.ts`：公开跳转返回 `Promise<boolean>`；`src/router/types.ts:28` 的 `RouteResult` 是 afterEach 钩子上下文（带 action / to / from / meta）。
  - `src/dialog/commands.ts:145`：`alert(): Promise<void>`、`confirm(): Promise<boolean>`；`src/loading/commands.ts:34`：`withLoading<T>(task): Promise<T>` 透传；`src/hooks/use-async-change.ts`：回调返回值按 `!== false` 判成功。

## To Do

- 已全部拍板，开始实施：
  - `native` 保留并统一迁 `Result<T>`（四个入口；失败 `ResultError` `kind:'native'`，`cause` 保留原始错误，开发者契约违例照抛）。
  - `http` 平台直通层 `platformRequest` 系列整套公开出口删除（不迁 `Result`，业务直接调 Taro），内部 `PlatformFaces.request` 保留给 `createHttp`；`joinUrl` 只留内部拼 URL，同步收回公开出口。
  - `router` 导航迁 `Result<RouteOutcome>`：成功 `data` 带 `{ action, to, from, meta }`；失败 `error.kind` 分 `busy` / `depth` / `cancelled` / `guard` / `platform`；`RouteResult.error` 归一为 `ResultError`；`navigate()` 参数错与未 `configure()` 仍抛。
- 实施并同步文档 / 测试 / 演示站：`docs/api/exports.md`、`docs/api/http.md`、`docs/api/router.md`、`docs/README.md`、`tests/core.test.mjs`、`tests/core-http.test.mjs`、`tests/router.test.mjs`、`tests/tree-shaking.test.mjs` 等；按约定刷新 `dist/` 并编译演示站产物。
- 注意：`demo/src/pages/navigation/index.tsx` 用了 `router.back().then((moved) => ...)`，改 Result 后需同步适配，属演示站显示页，动手前按项目约定向用户确认（已获授权并完成）。

## Next

- 已复查、修复、同步文档与演示站显示页，并完成 build / test / demo 编译 / codelint 复检；等待用户验收或提交。

## Process

- 2026-12-18 建任务并认领；初步盘点见 Background，尚未修改代码。
- 初步判断（待深入核实）：`native.ts` 的 `NativeResult<T>` 与 `Result<T>` 语义最接近，是最明确的候选，但错误目前是原始 `unknown`，需要设计原生错误归一成 `ResultError`（如 `kind: 'native'`，`message` 取 `errMsg` / `message`，原始值放 `cause` / `detail`）；`PlatformResult` 成功时也带 `statusCode`，需先决定该字段去留；`StorageResult` 四态不能压成二态；router 的 `boolean`、dialog 的 `Promise<void>/boolean`、`withLoading` 透传、`useAsyncChange` 的 `!== false` 都属于简单结果，初步倾向保持不动。
- 2026-12-18 逐模块核查完成（判据：返回值只表达操作成败 → `Result`；返回值本身是业务数据 / 状态 / 句柄 / 控制信号 → 保持）：
  - 需改：`native.ts:9` `NativeResult<T>`（成败标志 + 错误原样 `unknown`）→ `Result<T>`，错误归一成 `ResultError`（`kind:'native'`，原始值 `cause`），`native.ts:48/71/186/221` 四个入口同步；
  - 需改：`http/request.ts:16` `PlatformResult<T>`（与 `createHttp` 同域却两套结果形状，`error` 为 string）→ `Result<T>`；待拍板 `statusCode` 放在 `Result` 扩展字段还是仅在失败时进 `error.code`；
  - 需改（建议一起收口）：`router/index.ts:71-76` 与 `router/low-level.ts:22-38` 的 `Promise<boolean>` 是成败标志而非业务值，busy / depth / 守卫拒绝 / 守卫抛错 / 平台失败原因目前除 afterEach 外不可见 → `Promise<Result<...>>`；需定义 error.kind，且 `RouteResult.error`（`router/types.ts:35`）同步归一；
  - 不改：`StorageResult<T>` 四态（`missing`/`expired` 非错误，二态会丢语义）、`BatchResult` 批量聚合、`Codec` 插件契约绑 `StorageErrorCode`、`raw*`/driver 需保留抛错给 zustand；`confirm(): Promise<boolean>` 的布尔是用户选择，`alert` 为 `void`；`withLoading` 透传任务结果；`showToast` 返回 id、`beginLoading` 返回句柄、`overlay` 的 boolean 是幂等状态迁移信号；`dispatchShare` 返回分享载荷 `KitShareResult|undefined`（不是成败）；`persist.rehydrate/clearStorage` 沿用 zustand 契约；`delay`、`countdown`、`nav-bar` 策略、`theme` setter、`platform` 注入/读取、`startup`、生命周期/守卫/behavior 钩子的 `boolean|void` 控制信号与 `Promise<void>` 均为简单值或控制流，不折 `Result`；组件事件回调（`onClick`/`onChange`/`onConfirm`/`onAction`）是宿主回调协议，保持 `false`/reject 判失败；
  - 未改代码。
- 2026-12-18 用户拍板：`native` 保留，统一返回 `Result<T>`；`http` 平台直通层（`platformRequest` / `platformGet` / ... 及 `PlatformCallOptions` / `PlatformResult`）不封装、整套删除，业务要调平台原生请求直接走 Taro；`router` 暂未拍板。
- 2026-12-18 用户确认 `router` 方案并授权开始落代码：导航改 `Result<RouteOutcome>`，失败分类 `busy` / `depth` / `cancelled` / `guard` / `platform`，成功 `data` 带 `{ action, to, from, meta }`，`afterEach` 的 `RouteResult.error` 归一为 `ResultError`；开发者契约错误照抛。全部决策已定，进入实现阶段。
- 2026-12-18 完成代码实施：`src/native.ts` 四入口迁 `Result<T>`（删除 `NativeResult`，失败 `kind:'native'`、`cause` 保留原始错误）；删除 `src/http/request.ts` 并从 `src/http/index.ts` 移除平台直通层与 `joinUrl` 导出；`src/router/types.ts` 增 `RouteOutcome` 并归一 `RouteResult.error`，新增内部 `src/router/outcome.ts`，`low-level.ts` / `index.ts` 导航改返回 `Result<RouteOutcome>`；`src/nav-bar/NavBar.tsx` 默认动作同步检查 `Result`；同步 `tests/core.test.mjs` / `core-http.test.mjs` / `router.test.mjs`、`demo/src/type-checks.ts` 与 docs（exports / http / router / nav-bar / README / overview）。`pnpm run build`、`pnpm test`（含 demo tsc）、`pnpm --filter mp-taro-kit-demo build:weapp` 全过，codelint 通过。
- 2026-12-18 待用户确认：`demo/src/pages/navigation/index.tsx:40-41` 仍为 `if (!moved)`（Result 对象恒真，回退被拒时不会 reLaunch 首页）；`demo/src/pages/router/index.tsx:44` 仍写「返回值 Promise<boolean>」；两者属演示站显示页，未获授权未改。
- 2026-12-18 复查与修复：低层 `go` / `navigateBack` 改为先取导航票、再在 try 内读页面栈；高层 `run` 的配置检查改用 `getFaces()`，平台 `getPageStack` 抛错统一归 `platform` 失败而不是 reject；补 `tests/core.test.mjs` 回归。同步补齐文档：`docs/README.md` / `docs/architecture/overview.md` / `docs/development/build-and-test.md` / `docs/api/platform.md` / `docs/architecture/demo-mapping.md` 及更新日志。
- 2026-12-18 经用户授权调整演示站显示页：`demo/src/pages/navigation/index.tsx:41` 改判 `result.success`；`demo/src/pages/router/index.tsx:44` 返回值改 `Promise<Result<RouteOutcome>>`、`L74` 后置说明区分平台失败。重新执行 `pnpm run build`、`pnpm test`、`pnpm --filter mp-taro-kit-demo build:weapp` 与 codelint 全过，并核对 `demo/dist` 中 navigation 已编译为 `e.success||reLaunch`、router 页返回值文案与新错误逻辑均已落产物。

## Conclusion

- 评估结论：需要接入 `Result` 的是 `native`、`http` 平台直通层（`platformRequest` 系列）、`router` 导航三处；其余模块因返回值为业务数据 / 四态状态 / 句柄 / 控制信号 / 第三方契约，保持原形。
- 最终拍板（2026-12-18）：`native` 保留并统一迁 `Result<T>`；`platformRequest` 平台直通层整套公开出口删除（不迁 `Result`）；`router` 导航迁 `Result<RouteOutcome>`（错误分类 `busy` / `depth` / `cancelled` / `guard` / `platform`，`RouteResult.error` 归一为 `ResultError`）；`joinUrl` 收回内部。其余模块保持原形。已按此完成改造、复查修复、文档同步与演示站显示页适配，并通过 build / test / demo 编译 / codelint 复检。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261218-1303-debf-确认底座其他模块是否需要接入-result --note "...". -->
- 2026-12-18 13:03:41 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-18 13:04:08 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 建任务并认领，写入背景与初步盘点；下一步逐模块核实并给出改造结论，未改代码
- 2026-12-18 13:04:16 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 建任务并认领，写入背景与初步盘点；下一步逐模块核实并给出改造结论，未改代码
- 2026-12-18 13:14:03 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 完成底座全模块逐项评估：需改 native / platformRequest / router 导航，其余保持；结论已写入过程文档，未改代码，待用户拍板
- 2026-12-18 13:51:53 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户拍板：native 保留并统一迁 Result；platformRequest 平台直通层整套删除（不迁 Result）；router 待定，未改代码
- 2026-12-18 14:18:26 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户确认 router 方案并授权开始落代码；全部决策已定（native 迁 Result、platformRequest 整套删除、router 迁 Result、joinUrl 收回内部），进入实现阶段
- 2026-12-18 14:28:07 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 完成 native→Result、删除 http 平台直通层与 joinUrl 公开出口、router→Result<RouteOutcome>、NavBar 适配及测试/文档；build、pnpm test、demo 编译、codelint 全过；待用户确认 demo 显示页两处适配
- 2026-12-18 14:33:31 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 复查并修复低层/高层 getPageStack 平台异常归 platform；补齐文档与更新日志；获授权调整 demo navigation/router 显示页；build + pnpm test + demo build:weapp + codelint 全过并核对 demo/dist
- 2026-12-18 14:48:40 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: native 迁 Result<T>；删除 http 平台直通层与公开 joinUrl；router 高低层导航迁 Result<RouteOutcome>；NavBar / 测试 / 文档 / demo 同步，build、test、demo 编译与 codelint 全过
