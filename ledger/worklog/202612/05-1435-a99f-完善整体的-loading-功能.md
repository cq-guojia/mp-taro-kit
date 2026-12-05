# 20261205-1435-a99f-完善整体的-loading-功能: 完善整体的 loading 功能

- **Tags**: 全局加载, HTTP, 配置开关, 宿主
- **Status**: doing · 2026-12-05 15:38:48 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-05 14:35:57 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

<!-- What this is for: the words that triggered it / the symptom / a link -->

## To Do

<!-- Not done yet, not verified, waiting on somebody -->

## Next

<!-- The next concrete action (file:line level), never "keep going" -->

## Process

<!-- Pitfalls and evidence: with revision + file:line or symbol names -->

## Conclusion

<!-- What got done, what got left behind -->

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261205-1435-a99f-完善整体的-loading-功能 --note "...". -->
- 2026-12-05 14:35:57 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created
- 2026-12-05 14:46:38 · claim · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · claimed → doing
- 2026-12-05 14:50:40 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 库内 Loading 界面（LoadingHost）已删、showLoading 不再校验宿主、createHttp 增 loading 开关（默认关）；tsc 与 demo tsc 通过，待重新构建 dist 后跑测试
- 2026-12-05 15:38:48 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · API 收敛为 beginLoading/withLoading/useLoadingState；loading 槽改零依赖并修快照通知顺序；KitPage 卸载回收改为延迟一拍且只清本页；两轮专家审查问题已修；tsc/check 通过，build 仍被 safe-delete 批量守卫拦，测试未跑
