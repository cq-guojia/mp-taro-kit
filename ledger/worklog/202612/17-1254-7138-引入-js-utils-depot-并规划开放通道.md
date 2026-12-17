# 20261217-1254-7138-引入-js-utils-depot-并规划开放通道: 引入 js-utils-depot 并规划开放通道

- **Tags**: 依赖引入, 能力底座, 对外通道
- **Status**: doing · 2026-12-17 13:14:48 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-17 12:54:35 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户要把自己做的 `js-utils-depot` 引入本库。该项目定位是语言级通用基础能力 depot，不限于本团队、任何用该语言的消费方都能用，所有「攻击类」能力都归它；用户先前明确 sleep 不必满足消费端需求，现在它已在 depot 里以 `delay` 子路径实现。本轮目标是把引入与开放方式规划清楚，当前不做时间相关功能，只在遇到 sleep 类需求时改用 depot 的 `delay`。后续使用规划两条：(1) 本库自用；(2) 做一条通道对外开放，让消费方引用本库时也能拿到这层底座——dayjs、包装过的日期处理、sleep 等都能直接用，甚至只把它当「鸡肋」随包带着也可以。

## To Do

- 用户已拍板：通道出口要同时给 ESM 与 CJS 两种格式；缺口在 depot 的 exports 无 require 条件，由 depot 补 CJS 产物并发新版。
- 等 depot 补好后，本库 `package.json` 加 `js-utils-depot` 依赖、落地细粒度出口，按约定自检并编译演示站。

## Next

- 把给 depot 的改动说明交给用户转发（双 emit、exports 补 require、sideEffects 补 .cjs、验收 require）。

## Process

- 核实 depot 现状：`/code/open-lab/js-utils-depot/package.json:15` 的 exports 只有 `./dayjs`、`./dayjs/locale/*`、`./dayjs/plugin/*`、`./delay`；`src/delay.ts:3` 是零依赖 `delay(ms): Promise<void>`；dayjs 锁 `1.11.23`。
- npm 上 `js-utils-depot@0.1.7` 已发布（本地 git tag `v0.1.7`），不是只能走本地路径依赖。
- 本库当前无 sleep 调用点；`src/` 下 12 处 `setTimeout` 全是带取消句柄 / 重试 / 到期语义的计时器（如 `src/hooks/use-presence.ts:52`、`src/toast/commands.ts:91`、`src/content-popup/ContentPopup.tsx:709`），不是裸等待，不能机械换成 `delay`。
- 本库构建走 `scripts/build.mjs` 双 emit（ESM + CJS 再改写 `.cjs`），而 depot 只出 ESM（`package.json` 无 `require` 条件），这是通道方案要处理的关键约束。

## Conclusion

用户拍板：通道出口按本库惯例同时给 ESM 与 CJS，不接受只给 ESM 的破例。depot 的 exports 只有 `types`/`import`（`package.json:15-32`）是缺口，需由 depot 补 CJS；非本库写错，也非必须改。本轮已产出给 depot 的改动说明，未动本库源码。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261217-1254-7138-引入-js-utils-depot-并规划开放通道 --note "...". -->
- 2026-12-17 12:54:35 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-17 12:55:10 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 背景与现状核实已落 worklog：depot 0.1.7 已发 npm，仅 ESM 出口；本库 12 处 setTimeout 均非裸 sleep；方案待用户拍板
- 2026-12-17 13:06:28 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户拍板：通道出口双格式 ESM+CJS，不接受破例；缺口在 depot exports 无 require，产出改动说明交用户转发，未动本库源码
- 2026-12-17 13:14:48 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 实测 depot 0.1.8：delay 双格式通过；dayjs CJS 导出为 {dayjs,default} 对象而非函数，require('.../dayjs') 直接调用失败；CJS 插件经 .default 挂载可用但 require 形态与 ESM 不一致，已取新版验证未落地出口
