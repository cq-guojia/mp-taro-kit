# 20261217-1254-7138-引入-js-utils-depot-并规划开放通道: 引入 js-utils-depot 并规划开放通道

- **Tags**: 依赖引入, 能力底座, 对外通道
- **Status**: done · 2026-12-17 13:53:19 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-17 12:54:35 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-17 13:53:19 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户要把自己做的 `js-utils-depot` 引入本库。该项目定位是语言级通用基础能力 depot，不限于本团队、任何用该语言的消费方都能用，所有「攻击类」能力都归它；用户先前明确 sleep 不必满足消费端需求，现在它已在 depot 里以 `delay` 子路径实现。本轮目标是把引入与开放方式规划清楚，当前不做时间相关功能，只在遇到 sleep 类需求时改用 depot 的 `delay`。后续使用规划两条：(1) 本库自用；(2) 做一条通道对外开放，让消费方引用本库时也能拿到这层底座——dayjs、包装过的日期处理、sleep 等都能直接用，甚至只把它当「鸡肋」随包带着也可以。

## To Do

- 无剩余待办。后续若要为 `js-utils/` 域加新工具（如字符串、浮点），按同样形态加细路径转发 + exports 登记 + 测试，无需再改规则。

## Next

- 结案。发版 tag `v1.0.0` 已推送，CI 会按 `.github/workflows` 发版；本任务无下一步动作。

## Process

- 核实 depot 现状：`/code/open-lab/js-utils-depot/package.json:15` 的 exports 只有 `./dayjs`、`./dayjs/locale/*`、`./dayjs/plugin/*`、`./delay`；`src/delay.ts:3` 是零依赖 `delay(ms): Promise<void>`；dayjs 锁 `1.11.23`。
- npm 上 `js-utils-depot@0.1.7` 已发布（本地 git tag `v0.1.7`），不是只能走本地路径依赖。
- 本库当前无 sleep 调用点；`src/` 下 12 处 `setTimeout` 全是带取消句柄 / 重试 / 到期语义的计时器（如 `src/hooks/use-presence.ts:52`、`src/toast/commands.ts:91`、`src/content-popup/ContentPopup.tsx:709`），不是裸等待，不能机械换成 `delay`。
- 本库构建走 `scripts/build.mjs` 双 emit（ESM + CJS 再改写 `.cjs`），而 depot 只出 ESM（`package.json` 无 `require` 条件），这是通道方案要处理的关键约束。
- depot 补 CJS 后实测 0.1.8（`pnpm add js-utils-depot@0.1.8`）：exports 每条含 `types`/`import`/`require`，sideEffects 含 `.cjs`；`delay` 的 import / require 均通过。
- 纠正此前误判：先测 `require('js-utils-depot/dayjs')` 得对象、报 `dayjs is not a function`，是拿错了层——那是 depot 内部产物的直接 require 形态，不是本库转发路径。模拟本库源码 `import dayjs from 'js-utils-depot/dayjs'` 再双 emit，走 `__importDefault` 拿到的是 function。
- 完整实测：本库转发路径下 CJS 出口 `default`/`dayjs` 均为 function，12 个自有插件静态方法（overlaps/monthCells/resolvePresetExpr/stepUnit/stepMax/clampUnit/partsOf/fromParts/isValidRange/monthCaption/dayCaption/weekdayLabels）全部挂上，zh-cn 语言包生效（`2026年12月`）。depot 0.1.8 足够，无需它再改。
- 消费方可见性实测：demo 目录能 import depot 是因 workspace 根级链接，外部消费方不可依赖传递依赖，必须走本库出口。
- 命名约束：`AGENTS.md:19` 与 `docs/api/exports.md:7` 禁 `ui/`/`core/`/`runtime/` 之类前缀层，`utils/` 同类；`scripts/check.mjs:18,50-55` 与 `tests/tree-shaking.test.mjs:101` 把 `utils`/`hooks` 出口硬编码为非法并强制 requiredExports 白名单——开任何新出口都得同步改这三处 + exports.md。
- 用户否决 `time`：理由是该域要装 depot 的全部基础工具（时间、字符串、浮点、等待等，与业务 / 小程序无关），`time` 太窄。这是「通用工具大口袋域」的诉求，与上面的前缀层禁令正面冲突。
- 落地域名 `js-utils`（用户拍板，比 `utils` 更像包名）：`src/js-utils/` 47 个转发文件，`src/utils/` 保留 13 个内部基建；4 条出口 `js-utils/delay`、`js-utils/dayjs`、`js-utils/dayjs/plugin/*`、`js-utils/dayjs/locale/*`。
- 规则放开：删掉过期的 `ui/core/runtime` 前缀层禁令（目录早不存在），保留仍由 `check.mjs:35-36` 守卫的包根禁令；`utils` 裸口与内部基建仍禁开。
- 验证：build（产物 741）→ demo `build:weapp` → `pnpm test` 775/775 → guard 全绿；ESM/CJS 端到端 delay/dayjs/插件/语言包均拿到 function 且语言包生效；pack 预览含 141 项 `dist/js-utils/` 产物；文档自检 32 篇全过。
- 发版：`package.json` 版本 1.0.0 早在 `920f99e`（页面底座 breaking change）就升好但从未打 tag，tag 停在 v0.0.24；本次按包版本打 `v1.0.0`，commit `81c62f1`，main 与 tag 均已 push。

## Conclusion

通道落地为 `mp-taro-kit/js-utils/*` 细粒度出口，消费方不暴露 `js-utils-depot` 名字。depot 0.1.8 补齐 CJS 后本库正常 TS 转发即可，无需它再改、无需 workaround。规则、源码、出口、文档、自检、演示站全部同步并通过；已提交并打 `v1.0.0` 发版。本任务结案。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261217-1254-7138-引入-js-utils-depot-并规划开放通道 --note "...". -->
- 2026-12-17 12:54:35 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-17 12:55:10 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 背景与现状核实已落 worklog：depot 0.1.7 已发 npm，仅 ESM 出口；本库 12 处 setTimeout 均非裸 sleep；方案待用户拍板
- 2026-12-17 13:06:28 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户拍板：通道出口双格式 ESM+CJS，不接受破例；缺口在 depot exports 无 require，产出改动说明交用户转发，未动本库源码
- 2026-12-17 13:14:48 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 实测 depot 0.1.8：delay 双格式通过；dayjs CJS 导出为 {dayjs,default} 对象而非函数，require('.../dayjs') 直接调用失败；CJS 插件经 .default 挂载可用但 require 形态与 ESM 不一致，已取新版验证未落地出口
- 2026-12-17 13:25:22 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 纠正误判：depot 0.1.8 足够，本库正常 TS 转发 CJS/ESM 均得 function+12插件+zh-cn，无需它再改也无需 workaround；剩余决策为出口域名按用途命名取哪个
- 2026-12-17 13:28:57 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户否决 time（装不下全部基础工具）；核实真正障碍是通用工具域撞前缀层禁令（AGENTS.md:19、check.mjs:18/50-55、tree-shaking:101），非单纯命名；待用户在平铺/开域两条路拍板
- 2026-12-17 13:32:37 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户拍板不平铺、开通用工具域，域名 utils，旧断言系扁平化遗留已过期；已翻转四文件：AGENTS.md:19、check.mjs(注释/禁清单/顶层遍历)、tree-shaking.test.mjs:100、exports.md:7+出口树、overview.md:18；node check.mjs 通过
- 2026-12-17 13:33:36 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户要求重写 AGENTS.md:19：恢复原文措辞，末尾仅加一句「通用基础工具统一收进 utils/ 域，域内按用途给细路径」，删掉所有举例与冗余展开；check.mjs 通过
- 2026-12-17 13:37:47 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 核实 core/ui 目录不存在、runtime 空目录且非出口，ui/core/runtime 前缀层禁令系过期文字；按用户要求删掉该半句（AGENTS.md:19、exports.md:7、check.mjs:18），保留仍由 check.mjs:35-36 守卫的包根禁令；自检通过
- 2026-12-17 13:45:53 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第一批出口落地完成：src/utils/{delay.ts,dayjs/index.ts,44插件,zh-cn} 转发 js-utils-depot；package.json 加 4 条 utils/* 出口 + sideEffects 白名单，check.mjs 登记，tree-shaking 加 2 条独立引用断言，exports.md/overview.md 同步；ESM/CJS 端到端实测通过；build→demo build:weapp→pnpm test 775/775→guard 全绿，pack 预览含新产物
- 2026-12-17 13:50:51 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户拍板域名 utils→js-utils（更像包名）；源码目录 src/utils→src/js-utils（47转发文件），src/utils 保留13个内部基建；package.json 4条出口键与sideEffects、check.mjs白名单、tree-shaking断言、AGENTS.md/exports.md/overview.md 全量改域名；build→demo→test 775/775→guard 全绿，ESM/CJS 新域端到端通过，pack 含141项新域产物
- 2026-12-17 13:53:12 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 结案前填实 worklog：To Do/Next 清空、Process 补落地与发版证据、Conclusion 改为已完成；随后 close
- 2026-12-17 13:53:19 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: 引入 js-utils-depot@0.1.8，开放 mp-taro-kit/js-utils/* 通用工具域（delay/dayjs/44插件/语言包）；规则、源码、出口、文档、自检、演示站全同步，775 测试全绿；提交 81c62f1 并打 v1.0.0 发版
