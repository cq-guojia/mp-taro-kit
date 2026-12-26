# 20261226-0206-c3fd-kitpage-内置页面滚动与下拉刷新: KitPage 内置页面滚动与下拉刷新

- **Tags**: KitPage, 页面滚动, 下拉刷新, 底座
- **Status**: doing · 2026-12-26 02:51:15 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-26 02:06:17 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

宿主项目 `koc-weapp-zuche`（Taro 4.3.3 + React 18 + TypeScript + pnpm + Skyline）出现“首页和我的页都不能滚动”的问题，排查结论是：

- `koc-weapp-zuche/src/app.config.ts` 全局开启 `renderer: 'skyline'`。Skyline 不支持页面全局滚动，页面必须使用固定视口高度 + 唯一 `scroll-view`，页面配置要 `disableScroll: true`；Taro 的 `useReachBottom` 监听页面滚动，对内部 `scroll-view` 不生效。
- 底座 `KitPage` 当前只渲染导航栏、children、回顶浮动列、命令宿主，不提供滚动壳；回顶注入 `src/kit-page/scroll-inject.ts` 只认直接子节点里的第一个 `ScrollView`。
- 宿主项目因此在业务侧临时加了 `src/components/page-shell.tsx`（`KitPage` + `ScrollView`），底座 demo 里也有私有 `demo/src/components/DemoShell.tsx`，属于同一个壳重复造两遍。
- 用户明确反对业务侧再套一层：“这个东西是不是应该由底座的 kit 配置去搞定？为什么你这边又要套一层呢……你这里面又套了个 kit page，下面套了个 scroll view……不要再改代码了……应该要适配各种情况，包括：1. 触到底部的响应；2. 短的不出滚动条，长的自动出滚动条等各种便利功能；3. 有导航栏和没导航栏的情况；4. 甚至包括拉下来上二楼的情况，以及拉下来刷新的情况。”
- 用户拍板：内置滚动壳、触底、下拉刷新及下拉样式由底座 `KitPage` + kit 配置统一提供；“上二楼”另建任务慢慢做，不塞进本任务。

目标：

1. 由底座 `KitPage` 统一提供 Skyline 页面滚动壳，业务项目不再包 `PageShell`，demo 不再保留 `DemoShell`。
2. 用 kit 配置给默认值，普通页面零配置即有正确滚动；全屏不滚页可显式关闭。
3. 覆盖触底响应、短/长内容、有/无导航栏、浮层隔离、下拉刷新及内置样式。

范围与边界：

- 只改底座仓库 `/code/open-lab/mp-taro-kit`（源码、demo、测试、文档）；宿主 `koc-weapp-zuche` 的迁移等底座发版后由另一任务执行（届时删除 `src/components/page-shell.tsx` / `.scss`，页面直接回到 `KitPage`）。
- “下拉上二楼”见独立任务 `20261226-0206-1233-kitpage-下拉上二楼能力`，本任务不实现二楼，但要把滚动壳的扩展点留清楚，避免后面再改壳结构。
- 不改变现有 `DialogHost` / `ToastHost` / `Loading` / 命令式弹窗宿主的行为；不破坏 `scroll={false}` 旧用法的回顶注入。
- 参考：`koc-weapp-zuche-user/src/pages/main/index-main.tsx` 与 `index-user.tsx` 的 `ScrollView scrollY type='custom' onScrollToLower`；底座 `docs/dependencies/skyline-rendering.md`；微信 `scroll-view` 的 `refresher-enabled / refresher-triggered / refresher-default-style / refresher-threshold / refresher-max-distance / bindrefresherrefresh / bindrefresherpulling / bindrefresherrestore / bindrefresherabort`；Taro `onPullDownRefresh` / `usePullDownRefresh`；Vant `PullRefresh`、Ant Design Mobile `PullToRefresh`、TDesign `PullDownRefresh` 的命名与交互。

## To Do

- [x] **kit 配置默认值**：`runtime.kitPage` 落地于 `kit.config.mjs` / `scripts/lib/kit-config-shape.mjs` / `scripts/lib/kit-config.mjs` / `src/config/kit-config.generated.ts`，含 `scroll`（6.x 默认 `false`）、`lowerThreshold`、`showScrollbar`、`safeAreaBottom`、`pullDownRefresh`（`style` / `threshold` / `maxDistance`）。
- [x] **`KitPage` 内置滚动壳**：`src/kit-page/KitPage.tsx` + `src/kit-page/style/page-scroll.scss`；根容器 flex 纵向 `height: 100%`，`NavBar` 在流内，滚动区 `ScrollView type="custom" scrollY enhanced` 吃剩余高度，children 在滚动区内，底部安全区作为尾距，浮动列与命令宿主仍在滚动区外。
- [x] **有/无导航栏**：`navBar` 按自身高度占位，`navBar={false}` 占满整屏；固定自绘头走 `header` 槽，跟滚头部放 children。
- [x] **短/长内容与滚动条**：内容自然高度，内部 `.mptk-kit-page__content` 设 `min-height: 100%` 兜底短内容下拉；`showScrollbar` 仅 WebView 生效（Skyline 不显示滚动条）。
- [x] **触底响应**：`onReachBottom` 转发 `onScrollToLower`，阈值取 `runtime.kitPage.lowerThreshold` 或页面 `scroll.lowerThreshold`；文档写明不再用 Taro `useReachBottom`。
- [x] **浮层隔离**：`overlay` 槽在内置滚动模式下恒定渲染在滚动区外；demo 设置面板与交互浮层都挂在稳定容器内。
- [x] **全屏不滚页与兼容**：`scroll={false}` 保留 `injectFirstScrollView` 路径；`hasDirectScrollView` 检测内置滚动下的直接子 `ScrollView` 并当场报错；`scroll` 支持布尔与对象覆盖。
- [x] **下拉刷新能力**：`src/kit-page/pull-down-refresh.ts` 纯状态机 + `usePullDownRefresh`；受控 `refresher-triggered`，处理 `onRefresherPulling / onRefresherStatusChange / onRefresherRefresh / onRefresherRestore / onRefresherAbort`，在飞闸门防重入，成功 / reject 均复位且不吞错。
- [x] **下拉刷新样式**：三档 `base`（底座统一指示器，走 `slot="refresher"` + 主题变量与 Spinner）、`native-black`、`native-white`；支持 `indicator` 自定义指示器（节点或状态函数）。
- [x] **Skyline 页面配置便利化**：`scripts/plugin/index.cjs` 的 `applyDisableScroll` 在全局 `renderer: 'skyline'` 时给未显式声明的页面 JSON 补 `disableScroll: true`，页面写 `false` 或插件选项 `disableScroll: false` 可退出。
- [x] **demo 更新**：删除 `demo/src/components/DemoShell.tsx`，`DemoPage` 直接消费 `KitPage` 内置滚动；`demo/src/pages/kit-page/index.tsx` 补短/长内容、有/无导航栏、触底加载、两种刷新样式、稳定 overlay 浮层交互演示；`layout` 页保留 `scroll={false}` 兼容路径。
- [x] **测试与门禁**：新增 `tests/kit-page-scroll.test.mjs`（7 个用例）并更新受影响的 5 个测试文件与 3 份 golden；`pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（975/975）→ `pnpm run guard` → `koc-codelint` → `docwriter check` 全过。
- [ ] **文档与发版**：文档已更新（app / config / skyline-rendering / demo-mapping / build-and-test / README）；发版需按底座流程打 `v*` tag 由 CI 执行，当前未打 tag，宿主升级待发版后执行。

## Next

- Skyline 真机 / 开发者工具验证待宿主环境实机确认：`short content 下拉`、`base` 与 `native-white` 指示器渲染与收起动画、overlay 开合不丢 `scrollTop`。
- 打 `v*` tag 发版后，宿主 `koc-weapp-zuche` 按下面迁移清单升级。

## Process

- 配置链落地：`kit.config.mjs` `runtime.kitPage` + `scripts/lib/kit-config-shape.mjs` 白名单 + `scripts/lib/kit-config.mjs` 校验与 `renderRuntimeGenerated` 接口；`demo/kit.config.mjs` 打开 `scroll: true` 并设 `safeAreaBottom: false`（demo `.demo-page` 已有尾距，避免双份）。
- 命名差异：Process 原建议 `style?: 'native' | 'base'`，因微信原生样式有黑/白两档，定稿为 `'base' | 'native-black' | 'native-white'`；`maxDistance` 只约束自定义指示器位移上限（微信 `scroll-view` 无 `refresher-max-distance` 属性）；`safeAreaBottom` 默认 `true`。
- 内置滚动壳：`src/kit-page/KitPage.tsx` 在 `builtInScroll` 分支自持 `ScrollView` 并注入 `id` / `enhanced` / `onScroll`；`scroll={false}` 仍走 `injectFirstScrollView`；联调时发现 Taro `ViewProps` 未声明 `slot`，自定义 refresher 节点以 `{...({ slot: 'refresher' } as Record<string, unknown>)}` 透传。
- 下拉刷新状态机：`src/kit-page/pull-down-refresh.ts` 的 `triggered` 同时作在飞闸门，`refresh()` 在 `finally` 复位并原样透传 reject；`onRefresherStatusChange` 的 `dy` 驱动 `base` 指示器高度与状态文案。
- 插件：`scripts/plugin/index.cjs` 的 `applyDisableScroll` 只在 `app.json.renderer === 'skyline'` 时补 `disableScroll: true`，保留页面显式值。
- 演示站产物核对：`demo/dist/app.js` 含 `kitPage:{scroll:!0,lowerThreshold:50,showScrollbar:!0,safeAreaBottom:!1,pullDownRefresh:{style:"base",threshold:45,maxDistance:90}}`；`demo/dist/common.wxss` 含 `.mptk-page-shell--scroll` 与 `.mptk-kit-pull-refresh`；`demo/dist/pages/*/index.json` 均含 `disableScroll: true`。

## Conclusion

- 最终 API：配置 `runtime.kitPage.{scroll,lowerThreshold,showScrollbar,safeAreaBottom,pullDownRefresh.{style,threshold,maxDistance}}`（6.x 库默认 `scroll: false`）；`KitPage` props `scroll?: boolean | KitPageScrollOptions`、`onReachBottom`、`header`、`overlay`、`pullDownRefresh?: { onRefresh, style?, indicator?, threshold?, maxDistance? }`；`mp-taro-kit/kit-page` 出口补导对应类型。
- 扩展点（供二楼任务）：`KitPage` 内置 `ScrollView` 的 refresher 分支与 `src/kit-page/pull-down-refresh.ts` 状态机、`header` / `overlay` 槽即为可复用滚动区扩展点；二楼与 `pullDownRefresh` 应互斥，不复用同一刷新状态机。
- 验证：`pnpm run build`（819 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（975/975，含新增 7 个内置滚动/下拉刷新用例，demo `tsc --noEmit` 通过）→ `pnpm run guard` → `koc-codelint`（37 文件全过）→ `docwriter check`（33 篇全过）。Skyline 真机/开发者工具效果未在本次自动门禁内验证。
- 版本：代码落在 `main`（当前 `package.json` 仍为 `6.4.2`），发版由 `v*` tag 触发 CI，未擅自打 tag / 升版本。
- 宿主 `koc-weapp-zuche` 迁移清单（发版后执行）：升级 `mp-taro-kit` 到新版本；在宿主 `kit.config.mjs` 的 `runtime.kitPage` 设 `scroll: true`（若页面已自行加底部安全区尾距则设 `safeAreaBottom: false`）；删除 `src/components/page-shell.tsx` 与 `.scss`，页面直接 `<KitPage>`；原 `ScrollView onScrollToLower` 改 `KitPage onReachBottom`，`TabBarMenu` 等浮层改 `KitPage overlay`，页面下拉刷新改 `KitPage pullDownRefresh={{ onRefresh }}`；页面 JSON 的 `disableScroll: true` 可由插件自动补，无需手写。

## Process

### 现状证据（文件:行号）

- 宿主 Skyline 全局配置：`koc-weapp-zuche/src/app.config.ts` 中 `renderer: 'skyline'`；宿主各页面原来只有普通 `View`，所以内容超屏滚不动。
- 宿主临时壳：`koc-weapp-zuche/src/components/page-shell.tsx`（`KitPage` 外层再包 `ScrollView`，本轮新增，属错误分层，待底座能力落地后删除）；`page-shell.scss` 用 `display: flex; flex-direction: column; height: 100%`，滚动区 `flex: 1 1 0; height: 0`。
- 底座 demo 私有壳：`demo/src/components/DemoShell.tsx`（注释写明“Skyline 不支持页面全局滚动，滚动必须由 scroll-view 承担”；已有稳定浮层隔离容器的注释）。
- 底座回顶注入：`src/kit-page/scroll-inject.ts` 的 `injectFirstScrollView` 只认 `KitPage` 直接子节点里的第一个 `ScrollView`，自己写了 id 就尊重，只补 `enhanced` / `onScroll`。
- 底座目录规划：`demo/src/catalog.ts` 的 `pull-refresh`（PullRefresh 下拉刷新）状态为 `planned`，尚无实现。
- 旧项目参考：`koc-weapp-zuche-user/src/pages/main/index-user.tsx:185` 使用 `ScrollView scrollY type='custom' enableBackToTop className='tmain t-main-index-user' onScrollToLower={() => this.fnPageData()}`；`index-main.tsx` 同样直接放 `ScrollView`。
- Skyline 文档约束：`docs/dependencies/skyline-rendering.md` 写明不支持页面全局滚动、页面需固定视口 + 唯一 `scroll-view`、`scroll-view` 子节点百分比暂不支持、写 `100vh` 会顶破安全区。

### 命名建议（需底座实现时复核）

| 名字 | 建议用途 | 理由 / 参考 |
|---|---|---|
| `runtime.kitPage` | kit 配置里的页面默认项 | 与 `runtime.*` 其他运行时配置同级，明确归属 KitPage，不和 `platform.page`（样式/几何）混淆 |
| `scroll` | `KitPage` 内置滚动开关/配置：`false` 关闭，`true` 用默认，对象覆盖 `lowerThreshold` / `showScrollbar` 等 | 短、与现有 `backToTop` 同级；`scroll={false}` 直观表达全屏不滚页 |
| `onReachBottom` | 触底回调 | 与微信页面事件、Taro `useReachBottom` 同名，业务迁移认知成本最低 |
| `pullDownRefresh` | 下拉刷新配置对象，如 `{ onRefresh, style, indicator, threshold, maxDistance }` | 对齐微信 `enablePullDownRefresh` / `onPullDownRefresh` 与 Taro `usePullDownRefresh` 术语；不单叫 `onRefresh`，因为样式/阈值等配置也归它 |
| `lowerThreshold` | 触底触发阈值 | 直接沿用 `scroll-view` 原生属性名 |
| `overlay` | 滚动区外浮层槽 | 底座已有 `overlay` 目录与“浮层”术语；不叫 `fixed` / `portal`，避免误导为定位容器 |
| `header` | 滚动区上方的固定自绘头槽 | 与 `navBar` 区分：`navBar` 是底座导航栏，`header` 是页面自定义固定头 |
| `secondFloor`（另任务） | 下拉二楼配置 | 见二楼任务命名说明；本任务只预留滚动壳扩展点，不实现 |

### 关键语义（实现时必须明确）

- 内置滚动壳的滚动区必须作为 `KitPage` 直接子节点，回顶不再依赖“页面自己放 ScrollView 再注入”，而是 KitPage 自己持有 ScrollView；`scroll={false}` 时保留旧 `injectFirstScrollView` 路径。
- `overlay` 是稳定容器，不随浮层开关增删容器本身；否则同级节点变化会让原生 `scroll-view` 重建、滚动位置归零。
- 短内容与下拉刷新：内容不满屏时也要能下拉（需在 Skyline 验证 scroll-view 原生 refresher 在短内容下的表现；不行则由底座内部补最小高度/overscroll，不交给页面写 `min-height`）。
- 下拉刷新 `refresher-triggered` 必须受控：`onRefresh` 返回 Promise，结束（含 reject）后复位；刷新中重复触发不重复调用。
- 二楼与下拉刷新互斥：后续二楼任务会复用本任务的滚动壳扩展点，本任务不要在 `KitPage` 里写死只支持刷新的手势逻辑。
- 内置滚动默认值在 6.x 保持关闭以兼容现有页面；宿主在 `kit.config.mjs` 打开后全页生效，特殊页用 `scroll={false}`。下一大版本是否默认开启由底座评估。
- 平台差异：Skyline 不显示滚动条，WebView 按 `showScrollbar` 生效；文档写清，不要承诺两端完全一致。

## Conclusion

待底座执行。完成后在此补可验证结论：最终 API/配置名、版本号、测试与真机验证结果、宿主 `koc-weapp-zuche` 迁移步骤（删 `PageShell`、改用 `KitPage` 内置滚动 / `overlay` / `onReachBottom` / `pullDownRefresh`）。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261226-0206-c3fd-kitpage-内置页面滚动与下拉刷新 --note "...". -->
- 2026-12-26 02:06:17 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created
- 2026-12-26 02:26:53 · claim · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · claimed → doing
- 2026-12-26 02:51:15 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已交付待验收：KitPage 内置滚动壳 + onReachBottom + pullDownRefresh 三档样式 + header/overlay 槽 + runtime.kitPage 配置 + 插件 disableScroll 注入；删 DemoShell，975 测试与全部门禁通过，详见 Conclusion
