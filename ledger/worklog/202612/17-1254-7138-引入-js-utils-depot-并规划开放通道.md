# 20261217-1254-7138-引入-js-utils-depot-并规划开放通道: 引入 js-utils-depot 并规划开放通道

- **Tags**: 依赖引入, 能力底座, 对外通道
- **Status**: doing · 2026-12-17 12:55:10 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-17 12:54:35 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户要把自己做的 `js-utils-depot` 引入本库。该项目定位是语言级通用基础能力 depot，不限于本团队、任何用该语言的消费方都能用，所有「攻击类」能力都归它；用户先前明确 sleep 不必满足消费端需求，现在它已在 depot 里以 `delay` 子路径实现。本轮目标是把引入与开放方式规划清楚，当前不做时间相关功能，只在遇到 sleep 类需求时改用 depot 的 `delay`。后续使用规划两条：(1) 本库自用；(2) 做一条通道对外开放，让消费方引用本库时也能拿到这层底座——dayjs、包装过的日期处理、sleep 等都能直接用，甚至只把它当「鸡肋」随包带着也可以。

## To Do

- 等用户拍板引入方案（依赖形态、通道是否开口、开口落在哪个子路径）。
- 方案确认后落地，并按项目约定自检、编译演示站。

## Next

- 把方案结论写进 `docs/` 对应文档（出口清单 / 架构总览），再按确认范围改 `package.json` 依赖。

## Process

- 核实 depot 现状：`/code/open-lab/js-utils-depot/package.json:15` 的 exports 只有 `./dayjs`、`./dayjs/locale/*`、`./dayjs/plugin/*`、`./delay`；`src/delay.ts:3` 是零依赖 `delay(ms): Promise<void>`；dayjs 锁 `1.11.23`。
- npm 上 `js-utils-depot@0.1.7` 已发布（本地 git tag `v0.1.7`），不是只能走本地路径依赖。
- 本库当前无 sleep 调用点；`src/` 下 12 处 `setTimeout` 全是带取消句柄 / 重试 / 到期语义的计时器（如 `src/hooks/use-presence.ts:52`、`src/toast/commands.ts:91`、`src/content-popup/ContentPopup.tsx:709`），不是裸等待，不能机械换成 `delay`。
- 本库构建走 `scripts/build.mjs` 双 emit（ESM + CJS 再改写 `.cjs`），而 depot 只出 ESM（`package.json` 无 `require` 条件），这是通道方案要处理的关键约束。

## Conclusion

本轮只完成背景登记与现状核实，方案待用户确认后落地。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261217-1254-7138-引入-js-utils-depot-并规划开放通道 --note "...". -->
- 2026-12-17 12:54:35 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-17 12:55:10 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 背景与现状核实已落 worklog：depot 0.1.7 已发 npm，仅 ESM 出口；本库 12 处 setTimeout 均非裸 sleep；方案待用户拍板
