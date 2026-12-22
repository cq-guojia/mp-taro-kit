# 20261221-1450-bdfe-behaviors-参数改为直接修改-ctx-params: behaviors 参数改为直接修改 ctx.params

- **Tags**: behaviors, 生命周期, 参数
- **Status**: done · 2026-12-22 09:30:14 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-21 14:50:15 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-22 09:30:14 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

消费方反馈 behaviors.onLoad 只能 return 补丁、不能直接改 ctx.params，使用不便；确认改为页面级 behaviors 与页面钩子全生命周期直接修改 ctx.params 立即生效，移除 return 补丁，并统一页面 / 组件生命周期与 behaviors 回调为 ctx 参数（页面可写、组件只读）。同时要求文档与推荐代码使用属性赋值写法 `const comp = useComponentLifecycle(); comp.onLoad = () => {}`。

## To Do

- 无（用户已验收，已提交并发布 4.0.0）。

## Next

- 无；任务结案。

## Process

- 页面参数在 `src/kit-page/lifecycle-core.ts` 改为唯一可变源 `paramsSource` + 可写 Proxy `paramsView` + 每次变更重新冻结的 `paramsSnapshot`；危险键写入 / 删除跳过，原始参数拷贝不走 `Object.assign`，避免 `__proto__` 触发原型 setter。
- `src/behaviors/runner.ts` 删除补丁收集与 `executedPhases` 去重；`src/behaviors/index.ts` 的 `KitBehaviorPageContext.params` 改为可写类型、`KitBehaviorHookResult` 去掉普通对象补丁。
- 页面 / 组件生命周期钩子统一接收 `ctx = { route, params }`：页面级可写，组件级冻结只读；`src/kit-page/page-scope.ts` 增加内部 `subscribeParams`，`src/kit-page/use-page-params.ts` 订阅后续相位修改。
- 文档 `app.md` / `behaviors.md` / `lifecycle-stop.md` / `exports.md` / `build-and-test.md` 同步新契约，推荐示例改用属性赋值写法。
- 验证：`pnpm run build`、`pnpm test`（全量通过）、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm run guard`、`pnpm pack --dry-run`、`koc-codelint` 全过；`docwriter check` 退出 0（仅既有 WARN）。`demo/dist/common.js` 已核对包含 `subscribeParams` / `params listener`，不再包含 `UNSAFE_PARAM_PATCH_KEYS`。

## Conclusion

已实现页面级 behaviors / 页面钩子直接修改 `ctx.params` 立即生效、`usePageParams()` 跟随后续相位更新、组件级只读、移除 return 补丁；页面 / 组件生命周期与 behaviors 统一收 `ctx`；文档与推荐代码已改为属性赋值写法。全量构建、测试（866/866）、演示站编译、release guard、codelint 与文档自检通过；用户已验收，按破坏性变更升版 4.0.0，已提交 commit `9e471df` 并推送 tag `v4.0.0`。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261221-1450-bdfe-behaviors-参数改为直接修改-ctx-params --note "...". -->
- 2026-12-21 14:50:15 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-21 14:59:17 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已完成：页面级 behaviors/页面钩子直接改 ctx.params 立即生效并移除 return 补丁，统一页面/组件钩子收 ctx，文档示例改属性赋值；build/test/demo/guard/codelint/docwriter check 全过，待用户验收
- 2026-12-21 15:01:50 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户验收通过；文档与 worklog 已同步，升版 4.0.0，准备提交并打 tag v4.0.0
- 2026-12-21 15:02:39 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已提交 9e471df 并推送 main 与 tag v4.0.0，触发 CI 发布；文档与 worklog 已同步
- 2026-12-22 09:30:10 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 核对提交 9e471df 与 tag v4.0.0、构建产物与 866 项测试结论，任务已完成并验收，正文收尾后结案
- 2026-12-22 09:30:14 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: behaviors/页面钩子改为直接修改 ctx.params、统一 ctx 回调与文档更新均已完成，用户验收通过，commit 9e471df、tag v4.0.0 已发布
