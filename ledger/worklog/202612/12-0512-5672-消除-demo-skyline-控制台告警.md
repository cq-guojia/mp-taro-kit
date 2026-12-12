# 20261212-0512-5672-消除-demo-skyline-控制台告警: 消除 demo Skyline 控制台告警

- **Tags**: Skyline, WXSS, 告警清理, 主题, 图标字体
- **Status**: doing · 2026-12-12 05:19:44 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-12 05:12:30 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户原话：「我第三方用了这个东西，我们的 demo 也是一堆警告，你好好查查哪些是属于正常的，哪些是需要消除的。这怎么这么多警告？不要拆啊，别改一次改不了」。触发材料是用户贴入的微信开发者工具控制台日志（Skyline 1.4.23，第三方宿主产物 `vendors.js` / `vendors.wxss`）；本任务要把全部告警逐条归责、一次修掉库侧确定项，剩下的留待用户看完 demo 后逐条处理。不擅自改 `demo/src/pages/` 与 `demo/src/catalog.ts`（AGENTS.md 约定）。

## To Do

- **可改，等用户点单（库侧）**：`Pseudo-elements should use double colons (::)` —— 生成器 `scripts/icons.mjs:63-74` 原样抄 iconfont 平台的 `:before`（对外包源文件 57 处、demo 包 3 处，发布 CSS 里 114 处）。在解析器之后加 `:before`/`:after` → `::before`/`::after` 变换并重生成即可；`docs/api/icons.md:240` 已实测 Skyline 支持 `::before`。
- **可改，等用户点单（demo 配置）**：开发者工具建议开 `glassEaselWebview: true`。落点 `demo/app.config.ts:13-16` 的 `window`；插件 `applyWindowTheme` 只补背景四项、保留宿主已有窗口字段（`tests/theme.test.mjs:192,201,204-205` 已覆盖）。
- **可改但要评估**：`-webkit-mask-*` / `-moz-column-gap` 由宿主 autoprefixer 补回。`demo/config/index.js` 的 `mini.postcss.autoprefixer` 可配（Taro 默认 `enable: true`、`config: { flexbox: 'no-2009' }`，见 `node_modules/.pnpm/@tarojs+vite-runner.../dist/defaultConfig/defaultConfig.mini.js:27-32`）；关掉或限定前必须评估 WebView 兼容，且消费者各自构建链不受本仓库控制。
- **可改但要评估**：`@charset "UTF-8"` 由 `scripts/build.mjs:137` 的 sass expanded 输出，发布 CSS 每个首行都有；demo 的 `app-origin.wxss` 同样首行。要在两条 sass/postcss 链上剥，不能只改源码。
- **不动（非本仓库）**：`navigationStyle: custom` 下 window 四字段不生效的提示——`navigationBarTextStyle: '@navTxtStyle'` 是胶囊明暗跟随的契约（`tests/theme.test.mjs:112`、`docs/api/exports.md:294`），删了会丢功能且直接打破测试；线上最低基础库版本属于微信公众平台后台设置，仓库里改不了。
- **不动（调用方错）**：`[mp-taro-kit:icon] … iconfont-common icon-c-jiahao` 是第三方把别的项目 className 当 `name` 传；库告警是设计行为，不删。
- **待用户验收**：用户问「哪些能改」，本轮只判定不改码；任务保持 doing。

## Next

用户点单后按以下顺序逐条处理（不要合并成大改）：
1. `scripts/icons.mjs`：加 `stripSingleColonPseudo`（`:before`/`:after` → `::before`/`::after`），`pnpm run icons` 重生成 6 对外包 + 2 demo 包 + 聚合入口，`pnpm run build` → demo build，核对 `demo/dist/app-origin.wxss` / `common.wxss` 双冒号与测试断言。
2. `demo/app.config.ts:13-16`：在 `window` 加 `glassEaselWebview: true`，确认 `demo/dist/app.json` 透传且背景字段没被插件覆盖。
3. `demo/config/index.js` 的 `mini.postcss.autoprefixer`：评估只针对 mask / column-gap 去前缀的最小改法。
4. `scripts/build.mjs:137` 与 demo 侧 sass：评估剥 `@charset`。
5. 第三方接入错误不属于本仓库，提供 `库名:图标名` 迁移说明即可。

## Process

**告警归责表（日志逐条定位，均已在源码/产物核对；「本轮处理」列是最终结果）**

| 日志告警 | 来源 | 性质 | 本轮处理 |
|---|---|---|---|
| `wx.getSystemInfoSync is deprecated` | `src/app/create-kit-app.tsx:157`；栈中 `systemDark @ vendors.js:1` 即该箭头函数 | 库用废弃 API | **已修**：换 `getAppBaseInfo`（`node_modules/@tarojs/taro/types/api/base/system.d.ts:468` 确认有 `theme`）；`demo/dist/app.js` 调用数 0 |
| `-webkit-mask-image/-repeat/-size`（多组） | 库源码 `src/design/_spinner.scss:50-55`、`src/close-glyph/style/index.scss:12-17` 原有前缀副本；清掉后由宿主 autoprefixer 在产物阶段补回 | 双重来源：库冗余 + 构建链补前缀 | **部分修**：库 `dist/` 已清零；`demo/dist/common.wxss` 仍有 45 处 `-webkit-mask`，归后续构建链处理 |
| `-webkit-font-smoothing` / `-moz-osx-font-smoothing`（6 组） | iconfont 平台 CSS 原文，经 `scripts/icons.mjs:63-74` 原样抄入 6 个字体包 + 聚合入口 | 库生成物引入 | **已修**：生成器加 `stripFontSmoothing` 并 `pnpm run icons` 重生成；`demo/dist/common.wxss` 计数 0 |
| `max-width:none` | `src/content-popup/style/index.scss:246` | Skyline 不支持该值且默认值即 none | **已修**：删声明；`demo/dist/common.wxss` 计数 0 |
| `Unsupported @charset block` | `scripts/build.mjs:137`（sass expanded），`dist/**/*.css` 首行 | 构建产物，源码未写，无功能影响 | 不动，列后续 |
| `-moz-column-gap` | 源码只写标准 `column-gap`（`src/content-popup/style/index.scss:146,317,331`、`src/image-popup/style/index.scss:78`）；`dist/` 无 `-moz-`，宿主 autoprefixer 补回 | 宿主 autoprefixer 产物 | 不动，归后续构建链处理；`demo/dist/common.wxss` 仍 4 处 |
| `[mp-taro-kit:icon] … iconfont-common icon-c-jiahao` | `src/icon/registry.ts:55` 的 `warnOnce` | 调用方传错格式（`库名:图标名`） | 不动，归第三方接入 |
| `[skyline] skyline 版本号: 1.4.23…` | 微信开发者工具 | 信息日志非告警 | 不动 |

**为什么刷屏（证据）**：第三方是 Webpack（`vendors.wxss`），demo 是 Vite（`demo/dist/common.wxss`），同一份库 CSS 按引用子路径重复进包。`dist/` 中 `-webkit-mask-image` 原本分布在 11 个 CSS 文件共 18 处；`demo/dist/common.wxss` 原有 15 处 `-webkit-mask-image`、6 处 font-smoothing、4 处 -moz-column-gap、1 处 max-width:none。日志条数 ≈ 重复份数，不是独立问题数。

**版本/配置核对**：`demo/app.config.ts:17` renderer 为 skyline；`docs/dependencies/skyline-rendering.md:19` 已记 Skyline mask 只认 `url()`。补防回归断言时发现 `tests/layout.test.mjs:555` 原本**确实**断言了 `max-width:none`（初查用转义正则漏检），已改成 `doesNotMatch`；另在 `tests/spinner.test.mjs`、`tests/layout.test.mjs` 加 `-webkit-mask` 断言，`tests/ui.test.mjs` 加 `font-smoothing` 与 `stripFontSmoothing` 断言。

**构建链补充证据**：`pnpm run build` 后 `dist/` 四类声明（`font-smoothing` / `-webkit-mask` / `max-width: none` / `getSystemInfoSync`）全部为 0，标准 `mask-image` 保留 11 个文件；但 `pnpm --filter mp-taro-kit-demo build:weapp` 之后 `demo/dist/common.wxss` 的 `-webkit-mask` 变回 45、`-moz-column-gap` 4，且前缀紧跟标准声明（`-webkit-mask-image` 在 `mask-image` 前、`-moz-column-gap` 在 `column-gap` 前），构建链装有 `autoprefixer@10.6.2`。结论：这两组前缀由宿主构建补入，库侧源码清理无法根除。

**第二轮日志（用户 2026-12-12 13:17 贴入，读自 `/tmp/codebuddy-dropped-files/aac180b7-ee67-490f-8870-e67e58e43dc7/pasted-text-1797052688171.txt`）**

| 日志 | 来源 | 能不能改 |
|---|---|---|
| `navigationStyle: custom` 下 window 四字段不生效 | `demo/src/pages/**/index.config.ts` 都写了 custom；`demo/app.config.ts:13-16` 留下 `navigationBarTitleText` / `navigationBarTextStyle: '@navTxtStyle'` | 不改。`@navTxtStyle` 管胶囊明暗，是契约（`tests/theme.test.mjs:112`），删了功能与测试都坏；删 title 也消不掉这条通用提示 |
| `[system] WeChatLib…/Subpackages: N/A/LazyCodeLoading: true/Lazy code loading is enabled` | 开发者工具启动信息 | 不改，正常日志 |
| `Pseudo-elements should use double colons (::)` `.mptk-i-demo-c-*:before`（app-origin.wxss） | iconfont 平台 CSS 原文，由 `scripts/icons.mjs:63-74` 抄入；对外包源文件 57 处、demo 包 3 处、发布 CSS 114 处，全部单冒号 | **可改**：生成器加变换后重生成；`docs/api/icons.md:240` 已验证 Skyline 认 `::before` |
| `Unsupported @charset block`（app-origin.wxss 与 common.wxss） | 两条 sass 链输出，库侧 `scripts/build.mjs:137` 已定位 | 可改但要评估，属构建链 |
| `-webkit-mask-*` / `-moz-column-gap`（common.wxss） | 宿主 autoprefixer 补回，库 `dist/` 已清零 | 可改但要评估，属构建链 |
| Skyline 2.29.2+ / 未设置线上最低基础库版本 / 两种渲染模式 | 微信公众平台后台设置 + 开发者工具提示 | 不改，仓库里没有这个开关 |
| 建议 `glassEaselWebview: true` | 开发者工具建议，插件不代写该字段（`tests/theme.test.mjs:192,201`） | **可改**：`demo/app.config.ts` 的 `window` 顶层加 true |
| 日志末尾在 `Unsupported Property. Style Text: -m` 处截断 | 粘贴文本不完整 | 未判定；需要用户补发尾部 |

提交：`388090a 20261212：清理 Skyline 控制台告警的库侧来源`（18 文件，已 push）。

## Conclusion

已一次改完库侧确定项并验证：`pnpm test` 613/613 通过；`pnpm run build` 与 `pnpm --filter mp-taro-kit-demo build:weapp` 均成功；`koc-codelint` 六层 18 文件全过。实测 `demo/dist/`：`font-smoothing` 0、`max-width:none` 0、`app.js` 中 `getSystemInfoSync` 0。未消除：`-webkit-mask` 45 处、`-moz-column-gap` 4 处、`@charset` 1 处，均为宿主构建链产物；图标告警为第三方调用错误。任务保持 doing，等用户看 demo 后逐条处理。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261212-0512-5672-消除-demo-skyline-控制台告警 --note "...". -->
- 2026-12-12 05:12:30 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-12 05:13:05 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已把 8 类告警的逐条归责、重复机制与剩余项写入过程文档前五节；开始一次性修库侧确定项
- 2026-12-12 05:16:17 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 库侧确定项已一次改完并验证：613 测试 / demo 编译 / codelint 全过；autoprefixer 补回前缀的新发现与剩余项已写入过程文档，交付待用户验收
- 2026-12-12 05:19:44 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第二轮 demo 日志已逐条判定：:before 与 glassEaselWebview 确定可改，autoprefixer/charset 需评估，navigationStyle 与最低基础库版本不改；代码已提交推送 388090a
