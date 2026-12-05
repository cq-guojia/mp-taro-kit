# 20261204-1650-e8ac-toast-返回后样式丢失: Toast 返回后样式丢失

- **Tags**: Toast, 全局样式, 跨页, 核心库
- **Status**: done · 2026-12-05 16:01:02 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-04 16:50:16 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-05 16:01:02 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户反馈：demo 的 Toast 页点开任意 toast，返回首页后 toast 仍在，但样式全部消失。用户预期 Toast 是全局的，返回后应正常存在；当前现象说明状态跨页生效、样式没跨页。

## To Do

- Skyline / WebView 双端真机验证返回后的样式、计时与关闭。
- 用户查看 demo 后确认交互。

## Next

请用户在开发者工具/真机重点走：堆叠模式点开 Toast → 返回首页 → 确认自动收起；堆叠切回平铺 → 确认计时恢复；再验证普通 toast 跨页样式与计时。

## Process

- 根因一：toast 卡片样式只由 `demo/src/pages/toast/index.tsx:12` 引入，编译进 `pages/toast/index.wxss`；app 只引 `src/ui/infra/style`，该文件 `:36` 明确卡片样式在别处。首页无该页 WXSS，节点在但样式不在。
- 根因二：`src/ui/infra/ToastHost.tsx:73-77` 新页 `onShow` 无条件 `retargetToasts`；`:62-70` 旧页卸载按 scope 清理，条目已被改挂，清理漏掉。用户预期保留，旧文档 `docs/api/toast.md:35-39` 却写 `navigateBack` 清理，契约需反转。
- 原方向（全局状态 + 每页宿主 + scope 交接）不需要推翻；只需要样式归属和清理语义修正。
- 已实施：`ui/feedback/toast/style` 自带 Button / 基础图标依赖；`ui/infra/style` 聚合 toast 样式；`ToastHost` 卸载只摘挂载计数；demo 去掉页面级 toast/actions 样式 import；文档与测试同步。
- 产物核对：`demo/dist/common.wxss` 含 `.mptk-toast__body` / `.mptk-btn` / `koc-i-common-base`；`pages/toast/index.wxss` 与 `pages/index/index.wxss` 均不再生成，`app.wxss` 只 import `app-origin.wxss` + `common.wxss`。
- 追加根因：`expanded` 是无主全局开关，展开会清空所有 timer；切页 / 切回平铺后它仍是 true，`sweepExpiredToasts` 直接 return，导致永不自动消失。
- 模型改造：`ToastExpansionSnapshot` 增加 `expandedScope`，只有当前显示页能暂停；新增 `syncToastTimers` 作为唯一幂等同步器（暂停清 timer、未暂停按 `expiresAt` 补齐、到期关闭）；`showToast` / `setToastExpansion` / `setToastConfig` / `retargetToasts` / `sweepExpiredToasts` / `closeToast` 统一走它；`ToastHost` 用 `isToastExpanded(scope)`，`useDidHide` 释放本页展开。
- 行为核对：展开后 `retargetToasts('page-b')` 会补回 timer 并到期关闭；`setToastConfig({ enableStacking: false })` 会释放展开并恢复计时。
- 门禁：build=0（499 产物）、test=413/413、guard=0、codelint 9 文件全过、demo build:weapp=0。

## Conclusion

已修复并编译演示站。样式问题在样式归属（调用页 WXSS）；计时问题在展开态无主 + 计时调度分散。现改为“展开带显示页归属 + 单一计时同步器”，不改全局 store / 每页宿主架构。剩余 Skyline / WebView 真机验证。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261204-1650-e8ac-toast-返回后样式丢失 --note "...". -->
- 2026-12-04 16:50:16 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-04 16:50:43 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 诊断落档：样式只在 pages/toast/index.wxss（demo/src/pages/toast/index.tsx:12），首页无；ToastHost.tsx:62-70 卸载清理与 :73-77 交接冲突。方向不变，待确认后改样式入口与清理语义。
- 2026-12-04 17:08:02 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已实施：toast style 自带 Button/基础图标依赖，ui/infra/style 全局聚合；ToastHost 卸载不再清 toast；demo 去掉页面级样式 import；文档/测试同步。门禁 build=0、test=410/410、guard=0、codelint 9 文件全过、demo build=0；common.wxss 已含 toast 卡片规则，toast/index.wxss 不再生成。
- 2026-12-05 02:33:56 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 健壮模型已实施：expanded 带 expandedScope，只有当前显示页能暂停；syncToastTimers 统一按 expiresAt 重排；ToastHost 用 isToastExpanded(scope) + useDidHide 释放；切平铺重置展开。验证：展开后 retarget 到新页会补 timer 并到期关闭；切平铺恢复计时。build=0、test=413/413、guard=0、codelint 全过、demo build=0。
- 2026-12-05 16:01:02 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: Toast 跨页样式与计时已修：样式归属移入 ui/infra/style 全局聚合、toast style 自带 Button/图标依赖；展开态带 expandedScope，syncToastTimers 成为唯一计时同步器；宿主卸载只摘挂载计数。门禁 build / test(413) / guard / demo build 全过。
