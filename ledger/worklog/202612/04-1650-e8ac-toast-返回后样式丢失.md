# 20261204-1650-e8ac-toast-返回后样式丢失: Toast 返回后样式丢失

- **Tags**: Toast, 全局样式, 跨页, 核心库
- **Status**: doing · 2026-12-04 16:50:43 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-04 16:50:16 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户反馈：demo 的 Toast 页点开任意 toast，返回首页后 toast 仍在，但样式全部消失。用户预期 Toast 是全局的，返回后应正常存在；当前现象说明状态跨页生效、样式没跨页。

## To Do

- Toast 卡片样式改为库的全局命令样式入口，不再依赖调用页 import。
- 对齐文档：`navigateBack` 改为保留 toast，不再承诺清理旧页条目。
- 补测试：返回后保留、首页 WXSS 含 toast 卡片规则、卸载宿主不再清理。
- 验证 Skyline / WebView 双端与计时连续。

## Next

先确认是否按“样式全局化 + 去掉宿主卸载清理 + 文档/测试同步”三处动手；确认后从 `src/ui/infra/style/index.scss` 与 `src/ui/infra/ToastHost.tsx:62-70` 开始。

## Process

- 根因一：toast 卡片样式只由 `demo/src/pages/toast/index.tsx:12` 引入，编译进 `pages/toast/index.wxss`；app 只引 `src/ui/infra/style`，该文件 `:36` 明确卡片样式在别处。首页无该页 WXSS，节点在但样式不在。
- 根因二：`src/ui/infra/ToastHost.tsx:73-77` 新页 `onShow` 无条件 `retargetToasts`；`:62-70` 旧页卸载按 scope 清理，条目已被改挂，清理漏掉。用户预期保留，旧文档 `docs/api/toast.md:35-39` 却写 `navigateBack` 清理，契约需反转。
- 原方向（全局状态 + 每页宿主 + scope 交接）不需要推翻；只需要样式归属和清理语义修正。

## Conclusion

待实施。诊断已完成：属于样式归属 + 生命周期契约问题，不是架构重来。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261204-1650-e8ac-toast-返回后样式丢失 --note "...". -->
- 2026-12-04 16:50:16 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-04 16:50:43 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 诊断落档：样式只在 pages/toast/index.wxss（demo/src/pages/toast/index.tsx:12），首页无；ToastHost.tsx:62-70 卸载清理与 :73-77 交接冲突。方向不变，待确认后改样式入口与清理语义。
