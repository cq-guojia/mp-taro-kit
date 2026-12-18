# 20261218-1303-debf-确认底座其他模块是否需要接入-result: 确认底座其他模块是否需要接入 result

- **Tags**: result, 返回对象, 底座
- **Status**: doing · 2026-12-18 13:04:16 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-18 13:03:41 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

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

- 逐模块确认是否接入 `Result`（native、PlatformResult、storage / codec、router、dialog、loading、useAsyncChange 及其他异步入口），给出明确改 / 不改结论与理由。
- 给出需要改造的模块的影响面、迁移方案（是否 breaking、版本策略）与文档 / 测试更新清单。
- 等用户确认后，再按拍板结果实施改造；未确认前不改代码。

## Next

- 通读 `src/native.ts`、`src/http/request.ts`、`src/storage/*`、`src/router/*`、`src/dialog/commands.ts`、`src/loading/commands.ts`、`src/hooks/use-async-change.ts` 及相关测试 / 文档，形成逐模块结论表与改造方案，交用户确认。

## Process

- 2026-12-18 建任务并认领；初步盘点见 Background，尚未修改代码。
- 初步判断（待深入核实）：`native.ts` 的 `NativeResult<T>` 与 `Result<T>` 语义最接近，是最明确的候选，但错误目前是原始 `unknown`，需要设计原生错误归一成 `ResultError`（如 `kind: 'native'`，`message` 取 `errMsg` / `message`，原始值放 `cause` / `detail`）；`PlatformResult` 成功时也带 `statusCode`，需先决定该字段去留；`StorageResult` 四态不能压成二态；router 的 `boolean`、dialog 的 `Promise<void>/boolean`、`withLoading` 透传、`useAsyncChange` 的 `!== false` 都属于简单结果，初步倾向保持不动。

## Conclusion

- 任务已建并认领，处于评估阶段；代码尚未改动。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261218-1303-debf-确认底座其他模块是否需要接入-result --note "...". -->
- 2026-12-18 13:03:41 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-18 13:04:08 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 建任务并认领，写入背景与初步盘点；下一步逐模块核实并给出改造结论，未改代码
- 2026-12-18 13:04:16 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 建任务并认领，写入背景与初步盘点；下一步逐模块核实并给出改造结论，未改代码
