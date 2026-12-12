# 20261212-0512-5672-消除-demo-skyline-控制台告警: 消除 demo Skyline 控制台告警

- **Tags**: Skyline, WXSS, 告警清理, 主题, 图标字体
- **Status**: doing · 2026-12-12 05:58:46 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-12 05:12:30 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户原话：「我第三方用了这个东西，我们的 demo 也是一堆警告，你好好查查哪些是属于正常的，哪些是需要消除的。这怎么这么多警告？不要拆啊，别改一次改不了」。触发材料是用户贴入的微信开发者工具控制台日志（Skyline 1.4.23，第三方宿主产物 `vendors.js` / `vendors.wxss`）；本任务要把全部告警逐条归责、一次修掉库侧确定项，剩下的留待用户看完 demo 后逐条处理。不擅自改 `demo/src/pages/` 与 `demo/src/catalog.ts`（AGENTS.md 约定）。

## To Do

- **已修（库侧）**：`Pseudo-elements should use double colons (::)` —— 生成器 `scripts/icons.mjs` 加 `normalizePseudoSelectors`（`:before`/`:after` → `::before`/`::after`，解析仍按平台原文），已重生成 6 对外包 + 2 demo 包；库 `dist/icon` 单冒号 0、双冒号 114。演示站侧仍单冒号，见第三条「构建链」。
- **已修（demo 配置）**：`glassEaselWebview: true` 已加进 `demo/app.config.ts` 的 `window`，`demo/dist/app.json` 实测 true，插件背景字段与 `themeLocation` 未被覆盖。
- **已修（demo 构建链）**：`-webkit-mask-*` / `-moz-column-gap` 由宿主 autoprefixer 默认目标补回。按微信开放社区与 Taro 社区口径，`demo/config/index.js:65-73` 给 `mini.postcss.autoprefixer` 配 `overrideBrowserslist: ['ios_saf >= 15.4', 'and_chr >= 120', 'chrome >= 120']`（iOS WKWebView 15.4+、Android XWeb 120+、工具链 Chromium 120+）；本地实测该目标下这些前缀不再生成，标准 `mask-*` / `column-gap` 保留。消费者各自构建链不受本仓库控制。
- **已修（构建链）**：`@charset "UTF-8"` 用 Sass 官方 `charset: false` 在两处关闭——库 `scripts/build.mjs:137` 的 `sass.compile` 选项、demo `mini.sassLoaderOption.charset`（Taro 会合并进 sass 配置）。实测 `dist` 与 `demo/dist` 两个 WXSS 均为 0，无正则补丁。
- **已修（构建链，有体积代价）**：demo `::before` 用 Taro 官方 `compiler.vitePlugins` 设 Vite `build.cssMinify: false`（esbuild issue #2871 明确按 CSS 规范把 `::before` 视为 `:before` 等价、无更细开关；Vite 文档确认 false 关 CSS 压缩）。实测 app-origin 双冒号 2 / 单冒号 0、common 双冒号 577 / 单冒号 0。代价：CSS 不压缩，common.wxss 约 96KB→426KB、app-origin 约 44KB→57KB，待用户决定是否接受或改成引入 lightningcss。
- **不动（非本仓库）**：`navigationStyle: custom` 下 window 四字段不生效的提示——`navigationBarTextStyle: '@navTxtStyle'` 是胶囊明暗跟随的契约（`tests/theme.test.mjs:112`、`docs/api/exports.md:294`），删了会丢功能且直接打破测试；线上最低基础库版本属于微信公众平台后台设置，仓库里改不了。
- **不动（调用方错）**：`[mp-taro-kit:icon] … iconfont-common icon-c-jiahao` 是第三方把别的项目 className 当 `name` 传；库告警是设计行为，不删。
- **待用户验收**：`@charset`、双冒号伪元素、autoprefixer 前缀三条构建链修复均已改完并重编；CSS 体积代价需用户拍板；任务保持 doing。

## Next

按用户点单逐条做：
1. [x] `scripts/icons.mjs` 加 `normalizePseudoSelectors` + 重生成；`pnpm test` 614/614、demo build 通过；库 `dist/icon` 双冒号 114 / 单冒号 0。
2. [x] `demo/app.config.ts` 的 `window` 加 `glassEaselWebview: true`；`demo/dist/app.json` 实测 true，背景字段与 `themeLocation` 未被覆盖；补 `tests/theme.test.mjs` 断言。
3. [x] `@charset`：Sass 官方 `charset: false` 两处关闭；615 测试全过，产物 0 处。
4. [x] 双冒号伪元素：Taro `compiler.vitePlugins` + Vite `build.cssMinify: false`；产物 579 处双冒号、0 单冒号。**待用户决定**：接受 CSS 体积增长，还是授权新增 lightningcss 依赖以保留压缩。
5. [x] `demo/config/index.js` 的 `mini.postcss.autoprefixer`：用 Taro 官方 `config.overrideBrowserslist` 对齐当前微信 WebView 内核；demo 重编后 WXSS 供应商前缀 0，616 测试全过。
6. 第三方接入错误不属于本仓库，提供 `库名:图标名` 迁移说明即可。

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

**第三轮修复 · 第 1 条：图标伪元素（已改并验证）**

- 改动：`scripts/icons.mjs` 新增 `normalizePseudoSelectors`，用 `(?<!:):(before|after)\b` 只匹配单冒号（避免 `::before` 被二次替换），在 `buildPack` 写盘前套在 `stripFontSmoothing(stripBaseFontSize(...))` 外层；解析器仍吃平台原文 `:before`，`tests/icons*.mjs` 的输入夹具不受影响。
- 重生成：`pnpm run icons` 八包全生成；`pnpm run build` 536 产物；`pnpm test` 614/614（新增 `tests/ui.test.mjs` 断言：所有生成 SCSS 与发布 CSS 无单冒号、有 `::before`，生成器含 `normalizePseudoSelectors`）。
- 产物核对：`dist/icon` 单冒号 0 / 双冒号 114；`demo/dist/common.wxss` 仍单冒号 64、`app-origin.wxss` 2，双冒号 0。定位原因：Taro demo 构建用 esbuild CSS minify，实测 `esbuild.transformSync('.x::before{...}', { loader:'css', minify:true })` 输出 `.x:before{...}`。库侧修正完成，demo 侧归构建链待评估。

**第三轮修复 · 第 2 条：glassEaselWebview（已改并验证）**

- 改动：`demo/app.config.ts` 的 `window` 加 `glassEaselWebview: true`，注释同步说明它是 WebView 回退时走 Glass-Easel 的开关；`tests/theme.test.mjs` 加断言 `appJson.window.glassEaselWebview === true`。
- 按 AGENTS.md 顺序 `pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`，614/614 通过。
- 产物核对：`demo/dist/app.json` 的 `glassEaselWebview: true`、`navigationBarTextStyle: '@navTxtStyle'`、`themeLocation: 'theme.json'`、`backgroundColor: '@bgColor'` 同在，插件未覆盖宿主字段。

**第四轮修复 · 第 3 条：@charset（已改并验证）**

- 文档依据：Sass JS API `Options.charset` 官方说明——`false` 时编译器绝不输出 `@charset`/BOM，适合“输出要被拼接”的场景，输出仍是 UTF-8。
- 改动：库 `scripts/build.mjs:137` 的 `sass.compile` 加 `charset: false`；demo `demo/config/index.js` 的 `mini.sassLoaderOption` 加 `charset: false`（`vite-runner/dist/mini/config.js:127` 会把 `sassLoaderOption` 合并进 sass 配置）。没有用输出层正则剥离。
- 验证：`pnpm run build` → demo build → `pnpm test` 615/615；`dist/icon/fonts/common-base/style/index.css`、`demo/dist/app-origin.wxss`、`demo/dist/common.wxss` 的 `@charset` 均为 0；`tests/theme.test.mjs` 加产物断言。

**第四轮修复 · 第 4 条：双冒号伪元素（已改并验证，有体积代价）**

- 文档依据：esbuild issue #2871 作者明确 `::before` → `:before` 是按 CSS 规范（Level 2 伪元素允许单冒号）的等价简写，没有保留双冒号的细粒度开关；Vite Build Options 官方 `build.cssMinify` 可取 `false` 关闭 CSS 压缩。lightningcss 是另一选项，但本工作区未安装，新增依赖需另行授权。
- 路径纠正：最初按 `modifyViteConfig` 配置无效（产物仍单冒号），改用 Taro 官方扩展点 `compiler.vitePlugins`（`vite-runner/dist/index.mini.js:38-46` 在 Taro 自带插件之后 push），其 `config` 钩子设 `viteConfig.build.cssMinify = false`；重编后生效。
- 验证：demo build 成功，`app-origin.wxss` 双冒号 2 / 单冒号 0，`common.wxss` 双冒号 577 / 单冒号 0；`pnpm test` 615/615；`tests/theme.test.mjs` 加产物断言。
- 代价：CSS 不再压缩，`common.wxss` 约 96KB→426KB、`app-origin.wxss` 约 44KB→57KB，注释也保留。已写入 To Do 等用户拍板：接受体积，还是授权新增 lightningcss 依赖以保留压缩。

**第五轮修复 · 第 5 条：autoprefixer 私有前缀（已改并验证）**

- 社区/文档依据：微信开放社区「skyline 渲染引擎不支持带浏览器私有前缀的 css 属性值吗?」把问题归到官方 WXSS 支持属性表；Taro 用户在同一帖明确答复要关/调 `postcss` 的 autoprefixer。Taro 编译配置文档确认 `mini.postcss.autoprefixer.enable/config` 是官方入口；autoprefixer 官方 issue #1229 指定用 `browserslist` 或 `overrideBrowserslist` 控制目标，而不是手写产物补丁。
- 本地实测：autoprefixer 10.6.2 在默认目标下对 `.a{mask-image:url(x);mask-repeat:no-repeat;mask-size:cover;column-gap:4px}` 输出 3 条 `-webkit-mask-*` 与 1 条 `-moz-column-gap`；用 `overrideBrowserslist: ['ios_saf >= 15.4', 'and_chr >= 120', 'chrome >= 120']` 后只剩标准属性。当前 2026 安卓 XWeb 已在 Chromium 138/150 一代，iOS 15.4 是 WKWebView 原生支持 `mask-image` 的分界。
- 改动：`demo/config/index.js:65-73` 在 `mini.postcss` 显式加 `autoprefixer.enable: true` 与上述 `overrideBrowserslist`；`tests/theme.test.mjs` 加配置契约与 `app-origin.wxss` / `common.wxss` 前缀产物断言，并确认标准 `mask-image` / `column-gap` 仍在。
- 验证：`pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test` 616/616 → `pnpm run guard` 全过；`koc-codelint` 14 个改动文件 L0-L5 全过。产物核对：`demo/dist` WXSS 中 `-webkit-mask-image/repeat/size` 与 `-moz-column-gap` 全部为 0；标准 `mask-image` 15、`mask-repeat` 15、`mask-size` 15、`column-gap` 7。
- 代价：iOS 15.4 以下 / Android XWeb 120 以下的旧 WebView 不再拿到这些前缀兜底；用户已明确表示不用坚持特别老的微信和 iOS。

## Conclusion

已一次改完库侧确定项并验证：`pnpm test` 613/613 通过；`pnpm run build` 与 `pnpm --filter mp-taro-kit-demo build:weapp` 均成功；`koc-codelint` 六层 18 文件全过。实测 `demo/dist/`：`font-smoothing` 0、`max-width:none` 0、`app.js` 中 `getSystemInfoSync` 0。未消除：`-webkit-mask` 45 处、`-moz-column-gap` 4 处、`@charset` 1 处，均为宿主构建链产物；图标告警为第三方调用错误。

第三轮按用户点单又修两条并验证：① 图标生成器规范化伪元素，614 测试全过，库 `dist/icon` 双冒号 114 / 单冒号 0（demo 侧 esbuild minify 会压回单冒号，归构建链）；② demo `window.glassEaselWebview: true` 已透传到 `app.json`。本轮代码未提交（上一轮已 push `388090a`），等用户测试后再决定。任务保持 doing。

第四轮按用户要求“查文档、不用补丁”又修两条：`@charset` 用 Sass 官方 `charset:false` 两处关闭；双冒号伪元素用 Taro `compiler.vitePlugins` + Vite 官方 `build.cssMinify:false`，产物实测目标告警清零、615 测试全过。代价是 demo CSS 体积明显增大，是否接受或改为 lightningcss 由用户决定。autoprefixer 前缀仍未处理；`navigationStyle` 提示与最低基础库版本不归仓库；第三方图标告警归调用方。本轮代码未提交。

第五轮按用户确认“不用坚持特别老的微信和 iOS”修掉 autoprefixer 前缀：`demo/config/index.js` 用 Taro 官方 `mini.postcss.autoprefixer.config.overrideBrowserslist` 对齐当前微信 WebView 内核，不手删产物；616 测试、guard、codelint 全过，`demo/dist` WXSS 供应商前缀 0，标准 `mask-*` / `column-gap` 保留。剩余待确认：CSS 不压缩带来的体积增长是否接受；`navigationStyle` 提示、最低基础库版本、第三方图标告警仍不归本仓库。任务保持 doing，待用户在开发者工具确认告警清零后再结案。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261212-0512-5672-消除-demo-skyline-控制台告警 --note "...". -->
- 2026-12-12 05:12:30 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-12 05:13:05 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已把 8 类告警的逐条归责、重复机制与剩余项写入过程文档前五节；开始一次性修库侧确定项
- 2026-12-12 05:16:17 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 库侧确定项已一次改完并验证：613 测试 / demo 编译 / codelint 全过；autoprefixer 补回前缀的新发现与剩余项已写入过程文档，交付待用户验收
- 2026-12-12 05:19:44 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第二轮 demo 日志已逐条判定：:before 与 glassEaselWebview 确定可改，autoprefixer/charset 需评估，navigationStyle 与最低基础库版本不改；代码已提交推送 388090a
- 2026-12-12 05:25:58 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 1 条已改：生成器加 normalizePseudoSelectors 并重生成，614 测试全过，库 dist/icon 双冒号 114/单冒号 0；demo 侧 esbuild minify 会压回单冒号，已归入构建链待评估
- 2026-12-12 05:26:19 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 2 条已改并记档：demo window 加 glassEaselWebview:true，app.json 实测透传且插件字段未覆盖，614 测试全过；两条修复与剩余构建链项已写入 Conclusion
- 2026-12-12 05:36:31 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 3 条已改：Sass 官方 charset:false 关掉库构建与 demo sass 的 @charset，产物 0 处，615 测试全过，未用正则补丁
- 2026-12-12 05:36:40 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 4 条已改：Taro compiler.vitePlugins 设 Vite build.cssMinify:false，demo 双冒号 579/单冒号 0，615 测试全过；CSS 体积增长已记入 To Do 待用户拍板
- 2026-12-12 05:58:46 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 5 条已改并记档：demo/config/index.js:65-73 用 Taro 官方 overrideBrowserslist 对齐微信 WebView 内核；demo/dist WXSS 供应商前缀 0，616 测试与 guard 全过，任务保持 doing 待用户验收
