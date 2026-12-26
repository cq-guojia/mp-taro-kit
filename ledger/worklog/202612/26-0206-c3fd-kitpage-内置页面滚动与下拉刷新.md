# 20261226-0206-c3fd-kitpage-内置页面滚动与下拉刷新: KitPage 内置页面滚动与下拉刷新

- **Tags**: KitPage, 页面滚动, 下拉刷新, 底座
- **Status**: doing · 2026-12-26 02:26:53 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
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

- [ ] **kit 配置默认值**：在 `kit.config.mjs` / 配置类型中新增 `runtime.kitPage`（名字可结合现有配置命名规范定稿），至少包含：`scroll`（默认是否启用内置滚动壳）、`lowerThreshold`（触底阈值）、`showScrollbar`（滚动条策略）、`safeAreaBottom`（底部安全区是否加在滚动内容末尾）、`pullDownRefresh`（默认样式、阈值、最大下拉距离）。保持未配置时向后兼容（6.x 默认 `scroll: false`，由宿主配置开启；下一大版本再评估默认 `true`）。
- [ ] **`KitPage` 内置滚动壳**：在 `src/kit-page/KitPage.tsx` 增加内置滚动模式。根容器 flex 纵向、`height: 100%`；`NavBar` 在流内占自身高度；滚动区 `ScrollView type='custom' scrollY`，`flex: 1 1 0`、`height: 0`、`width: 100%`；children 放在滚动区内；底部安全区作为滚动内容尾距，不截短外壳；浮动列与命令宿主保持 fixed 在滚动区外。
- [ ] **有/无导航栏**：`navBar` 有配置时滚动区自动吃“视口减导航栏”的高度；`navBar={false}` 时滚动区占满整屏。保留自绘头部能力：要跟着滚的头部放 children（如我的页黄色头部），要固定的自绘头提供新增 `header` 槽放在滚动区上方。
- [ ] **短/长内容与滚动条**：内容自然高度，短内容不出现可滚溢出，长内容自动可滚；不要求页面写 `min-height: 100vh`。滚动条策略走配置（Skyline 本身不显示滚动条；WebView 用 `showScrollbar` 控制），默认短不滚、长自动滚。
- [ ] **触底响应**：`KitPage` 新增 `onReachBottom?: () => void`，内部转发到 `ScrollView` 的 `onScrollToLower`；阈值来自配置/页面覆盖。文档写明内部滚动区场景不再使用 Taro `useReachBottom`，页面自行用 loading/done 防重入。
- [ ] **浮层隔离**：新增 `overlay?: ReactNode` 槽，渲染在滚动区外的恒定容器里，供 `TabBarMenu`、页面内弹窗等使用；不要条件挂载/卸载与滚动区同级的浮层节点，避免原生 `scroll-view` 重建导致滚动位置归零。
- [ ] **全屏不滚页与兼容**：`scroll={false}` 时保持现有行为（页面自管布局，回顶仍走原 `injectFirstScrollView` 路径）；内置滚动开启时若检测到 children 里有直接子 `ScrollView`，开发期报错/警告防止嵌套滚动；`scroll` 同时支持布尔值与对象覆盖（如 `{ lowerThreshold, showScrollbar }`）。
- [ ] **下拉刷新能力**：`KitPage` 新增 `pullDownRefresh` 配置（推荐命名，见 Process 命名表），如 `pullDownRefresh={{ onRefresh: () => Promise<void>, style?: 'native' | 'base', indicator?: ReactNode | ((state) => ReactNode), threshold?, maxDistance? }}`。内部用 `scroll-view` 原生 refresher：开启 `refresher-enabled`，受控 `refresher-triggered`，处理 `onRefresherRefresh / onRefresherPulling / onRefresherRestore / onRefresherAbort`；`onRefresh` 返回 Promise，期间防重复触发，成功/失败都自动复位 `triggered`；业务错误由页面自行 toast，底座不吞错但必须复位。短内容也能下拉（若 Skyline 需要最小高度/overscroll 兜底，由底座内部处理）。
- [ ] **下拉刷新样式**：由底座提供内置样式并允许配置：至少覆盖原生黑/白风格和底座统一风格（具体样式清单在实现时结合设计变量定稿），支持页面级自定义指示器（render/slot）；样式参数走 `runtime.kitPage.pullDownRefresh` 默认值 + 页面覆盖。真机验证 Skyline 下刷新指示器渲染与收起动画。
- [ ] **Skyline 页面配置便利化**：评估由底座 Taro 插件在全局 `renderer: 'skyline'` 时自动给页面 JSON 注入 `disableScroll: true`（允许页面显式关闭该自动行为）；若插件注入不可行，至少在文档和模板里统一说明，避免每页手写。
- [ ] **demo 更新**：删除 `demo/src/components/DemoShell.tsx`，demo 页面直接使用 `KitPage` 内置滚动；补演示页覆盖：短内容/长内容、有导航栏/无导航栏、触底加载、下拉刷新（至少两种样式）、overlay 弹窗开合后滚动位置不丢、`scroll={false}` 全屏页。
- [ ] **测试与门禁**：补 Node 测试覆盖配置默认值、内置滚动渲染、有/无导航栏高度结构、`onReachBottom` 转发、`pullDownRefresh` 状态机（防重入、Promise 成功/失败复位、restore/abort）、overlay 稳定容器、嵌套 ScrollView 开发期拦截、`scroll={false}` 兼容；跑 `pnpm run build`、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm test`、`pnpm run guard`、`koc-codelint`、`docwriter check`。
- [ ] **文档与发版**：更新 `docs/api/app.md`（或 KitPage 对应 API 文档）、`docs/dependencies/skyline-rendering.md`、配置文档、迁移说明（DemoShell / 宿主 PageShell 如何删）；按底座流程升版本并发版，在任务结论里给宿主升级/迁移清单。

## Next

- 底座执行者第一步先读：`src/kit-page/KitPage.tsx`（当前渲染壳约 381-406 行）、`src/kit-page/scroll-inject.ts`、`src/kit-page/index.ts`、`docs/dependencies/skyline-rendering.md`、`demo/src/components/DemoShell.tsx`、`demo/src/pages/` 下已有页面、配置相关源码与文档（`kit.config.mjs` 类型/默认值/校验），确认内置滚动壳插入位置与配置命名。
- 第二步定稿 API 与配置字段（按 Process 里的命名表核对，有冲突先记原因），先实现 `scroll` 内置壳、`overlay`、`header`、`onReachBottom`，再实现 `pullDownRefresh` 状态机与内置样式。
- 第三步更新 demo（删除 DemoShell，补滚动/触底/刷新/overlay 演示页）与测试，再补文档，跑全量门禁。
- 第四步在 Skyline 真机/开发者工具验证：短内容不滚、长内容滚动、有/无导航栏高度、触底触发、下拉刷新各样式、短内容下拉、overlay 开合不丢滚动位置；有问题先修再发版。
- 完成后在 `## Conclusion` 写清：最终 API/配置名、版本号、验证结果、宿主 `koc-weapp-zuche` 迁移步骤（删除 `PageShell`、改 `overlay`/`onReachBottom`/`pullDownRefresh`）。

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
