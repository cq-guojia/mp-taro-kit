# 20261212-0512-5672-消除-demo-skyline-控制台告警: 消除 demo Skyline 控制台告警

- **Tags**: Skyline, WXSS, 告警清理, 主题, 图标字体
- **Status**: doing · 2026-12-12 05:13:05 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-12 05:12:30 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户原话：「我第三方用了这个东西，我们的 demo 也是一堆警告，你好好查查哪些是属于正常的，哪些是需要消除的。这怎么这么多警告？不要拆啊，别改一次改不了」。触发材料是用户贴入的微信开发者工具控制台日志（Skyline 1.4.23，第三方宿主产物 `vendors.js` / `vendors.wxss`）；本任务要把全部告警逐条归责、一次修掉库侧确定项，剩下的留待用户看完 demo 后逐条处理。不擅自改 `demo/src/pages/` 与 `demo/src/catalog.ts`（AGENTS.md 约定）。

## To Do

- **本轮不动（非库侧）**：`-moz-column-gap` 由第三方宿主 autoprefixer 加到标准 `column-gap` 上，我们 `dist/` 无 `-moz-`，要消得改宿主 browserslist/autoprefixer。
- **本轮不动（调用方错）**：`[mp-taro-kit:icon] 图标名要写成 库名:图标名： iconfont-common icon-c-jiahao` 是第三方把别的项目 className 当 `name` 传；`jiahao` 不在我们 6 个包里。库告警是设计行为（`src/icon/registry.ts:55`、`docs/guides/icon-update.md:47`），不删。
- **本轮不动（可选噪声）**：`@charset "UTF-8"` 由 `scripts/build.mjs:137` 的 sass expanded 输出，我们每个发布 CSS 首行都有；Skyline 报 unsupported 但无功能影响，留待后续决定是否剥。
- **待用户验收**：用户看 demo 后逐条处理剩余比较麻烦的问题；本任务保持 doing，不结案。

## Next

1. `src/app/create-kit-app.tsx:157`：`Taro.getSystemInfoSync().theme` → `Taro.getAppBaseInfo().theme`；同步 `tests/render.test.mjs:90` 桩与 `docs/api/exports.md:252` 示例。
2. `src/design/_spinner.scss:50-55`、`src/close-glyph/style/index.scss:12-17`：删 6 行 `-webkit-mask-*` 前缀声明，保留标准 `mask-*`。
3. `src/content-popup/style/index.scss:246`：删冗余 `max-width: none` 及其悬空注释。
4. `scripts/icons.mjs:63-74`：仿 `stripBaseFontSize` 剥离平台 CSS 的 `-webkit-font-smoothing` / `-moz-osx-font-smoothing`，重跑 `pnpm run icons` 刷新生成物。
5. 验证：`pnpm test`；按 AGENTS.md 固定顺序 `pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp`；核对 `demo/dist/common.wxss` 里 mask / font-smoothing / max-width:none 的实际条数。
6. 交付前调用 `koc-codelint` skill 过基础检查，记 `log --note "已交付待验收：…"`，等用户看 demo 反馈。

## Process

**告警归责表（日志逐条定位，均已在源码/产物核对）**

| 日志告警 | 来源 | 性质 | 本轮处理 |
|---|---|---|---|
| `wx.getSystemInfoSync is deprecated` | `src/app/create-kit-app.tsx:157`；栈中 `systemDark @ vendors.js:1` 即该箭头函数 | 库用废弃 API | 修：换 `getAppBaseInfo`（`node_modules/@tarojs/taro/types/api/base/system.d.ts:468` 确认有 `theme`） |
| `-webkit-mask-image/-repeat/-size`（多组） | `src/design/_spinner.scss:50-55`、`src/close-glyph/style/index.scss:12-17` | 库多写 Skyline 不认的前缀副本，标准 `mask-*` 同在 | 修：删前缀 6 行 |
| `-webkit-font-smoothing` / `-moz-osx-font-smoothing`（6 组） | iconfont 平台 CSS 原文，经 `scripts/icons.mjs:63-74` 原样抄入 6 个字体包 + 聚合入口 | 库生成物引入 | 修：生成器剥离 + 重跑 icons |
| `max-width:none` | `src/content-popup/style/index.scss:246` | Skyline 不支持该值且默认值即 none | 修：删声明 |
| `Unsupported @charset block` | `scripts/build.mjs:137`（sass expanded），`dist/**/*.css` 首行 | 构建产物，源码未写，无功能影响 | 不动，列后续 |
| `-moz-column-gap` | 源码只写标准 `column-gap`（`src/content-popup/style/index.scss:146,317,331`、`src/image-popup/style/index.scss:78`）；`dist/` 无 `-moz-` | 宿主 autoprefixer 产物 | 不动，归第三方构建配置 |
| `[mp-taro-kit:icon] … iconfont-common icon-c-jiahao` | `src/icon/registry.ts:55` 的 `warnOnce` | 调用方传错格式（`库名:图标名`） | 不动，归第三方接入 |
| `[skyline] skyline 版本号: 1.4.23…` | 微信开发者工具 | 信息日志非告警 | 不动 |

**为什么刷屏（证据）**：第三方是 Webpack（`vendors.wxss`），demo 是 Vite（`demo/dist/common.wxss`），同一份库 CSS 按引用子路径重复进包。`dist/` 中 `-webkit-mask-image` 分布在 11 个 CSS 文件共 18 处；`demo/dist/common.wxss` 实测 15 处 mask、6 处 font-smoothing、4 处 -moz-column-gap、1 处 max-width:none。日志条数 ≈ 重复份数，不是独立问题数。

**版本/配置核对**：`demo/app.config.ts:17` renderer 为 skyline；`docs/dependencies/skyline-rendering.md:19` 已记 Skyline mask 只认 `url()`；`tests/spinner.test.mjs:67`、`tests/layout.test.mjs:632-633` 只断言标准 `mask-*`，现有测试未断言 `-webkit-mask-*`、`max-width: none`、`font-smoothing`（已 grep 确认），删除不会直接打破断言。

## Conclusion

分类已完成；修复与验证待收工时补写。本任务保持 doing，用户看完 demo 后再逐条处理剩余问题。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261212-0512-5672-消除-demo-skyline-控制台告警 --note "...". -->
- 2026-12-12 05:12:30 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-12 05:13:05 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已把 8 类告警的逐条归责、重复机制与剩余项写入过程文档前五节；开始一次性修库侧确定项
