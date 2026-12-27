# 演示站页与能力域映射

`demo/` 是仓库内的 Taro 小程序宿主，用于效果展示与使用方法说明。本篇只写页面分组的设计约束与理由；运行时页面、示例、菜单分组与用法数据的真源是 `demo/src/catalog.ts`，出口与 import 形态见 [对外契约](../api/exports.md)，构建与自检见 [开发](../development/build-and-test.md)。

## 1. 为什么单独成篇

演示站的页面清单随控件与能力增长；[架构总览](overview.md) 只描述系统组成与不可破约束，保持稳定，不承载逐页清单。两者分开，新增演示内容不会让总览膨胀，也不会把使用说明混进结构描述。

## 2. 目录树

小程序是线性页面栈，没有网页常驻侧栏，目录必须单独成页；展示端按能力域分页，便于 Skyline 与 WebView 逐页对照。共 1 个索引页 + 32 个展示页；基础规范组下的主题配置、设计基础与尺寸各成一页，不共用一个展示页，也不对应单个组件出口；运行时底座也独立成页，不再塞进 foundation。应用启动归基础能力组，独立成页且只做静态说明，演示站 app 入口保持原样；页面生命周期同组独立成页，页面侧为实时演示、子组件与停止为静态说明。常用函数（`js-utils/`）与倒计时（`countdown` hook）同归基础能力组，各占一页；Toast 独立成页；Loader 并入 Loading 页。

以下是约定的目录结构，每个节点后的备注说明该路径的职责与对应的库侧能力域；骨架屏只在 `catalog.ts` 预留 id，树中不生成节点。

```text
demo/                                               # 仓库内的 Taro 小程序宿主
├── package.json                                    # 演示站清单：mp-taro-kit 用 workspace:*，并装宿主 peer 与 Taro Vite 编译链
├── app.config.ts                                   # 页面路由真源：pages 共 33 项，由 src/app.config.ts 转发给 Taro；darkmode 开关决定插件是否生成窗口主题
├── project.config.json                             # 微信开发者工具工程配置：工程名 / appid / 编译设置；不含 renderer
├── tsconfig.json                                   # 演示站 TS 配置：jsx 用 react-jsx、target 用 es2020
├── babel.config.js                                 # Taro React + Vite 的 babel 预设，编译期使用
├── kit.config.mjs                                  # 演示站差异配置：只写与库默认表不同的键，其余吃库默认
├── config/                                         # Taro 4 工程配置文件所在目录
│   └── index.js                                    # Taro 4 工程配置：sourceRoot 固定 src、framework react、compiler vite，并挂 mp-taro-kit/plugin
├── types/                                          # 全局类型声明目录
│   └── global.d.ts                                 # 样式与图片模块声明，供 TS 解析 app.scss
└── src/                                            # 演示站源码根：入口、目录数据、样式与页面
    ├── app.config.ts                               # Taro 入口配置：转发根目录 app.config.ts，满足 sourceRoot 约定
    ├── app.tsx                                     # 宿主入口：app.createKitApp 自动注入配置，装配平台 faces/安全区/主题/命令宿主；主题样式按 kit.config.mjs 的 theme 自动打包
    ├── catalog.ts                                  # 单一事实源：32 个展示页 + 9 组菜单；页含 id / path / summary / examples，菜单条目含 label / status / pageId
    ├── app.scss                                    # 演示站全局样式：只写 var(--mptk-*)，不硬编码颜色
    ├── kit-config.generated.ts                     # 配置元数据表（键 / 中文名 / 分组 / 单位 / 当前值），由 --demo-assets 生成，勿手改
    ├── kit-swatches.generated.scss                 # 色板类名与颜色 token 映射，由 --demo-assets 生成，勿手改
    ├── settings.ts                                 # 站级设置读写：Taro 同步存储 + useSyncExternalStore 快照
    ├── settings-core.ts                            # 设置缓存解析与枚举校验（非法值回默认）
    ├── type-checks.ts                              # 类型契约守门：仅由 demo tsc 检查，不参与小程序打包
    ├── icons/                                      # 图标字体与类名资源：两套命名空间 mp-taro-kit.demo 与 mp-taro-kit.demo.color（路径 mp-taro-kit/demo 与 mp-taro-kit/demo/color）
    ├── components/                                 # 演示站共用组件：页面外壳与示例块；导航由 KitPage 装配
    │   ├── DemoBlock.tsx                           # 单个示例外壳；另导出 DemoPage 页壳，按 catalog 铺块并把正文交给 DemoShell
    │   ├── DemoSettings.tsx                        # 站级设置面板：底部裸壳 Popup（高度按内容撑开），单组 CellGroup 放明暗模式 / 菜单显示 / 编译模式 / 当前版本；由 DemoShell 每页挂载
    │   └── DemoShell.tsx                           # 页面外壳：navBar 透传给 KitPage，右侧列常驻设置入口，滚动区仍是 KitPage 直接子节点
    └── pages/                                      # 演示站页面：1 个索引页 + 32 个展示页
        ├── index/index.tsx                         # 目录页：主题三态与 menu 分组都用 Card 壳，页面级卡片统一挂 .demo-card 拿左右与纵向留白
        ├── theme-config/index.tsx                  # 主题配置：四张 Card（基础配置 / 颜色配置 / 默认值 / 可配分组）用 CardHead 做标题、列表是不带标题的 CellGroup，色条上写色板名字；页面级卡片同样挂 .demo-card
        ├── design-foundation/index.tsx             # 设计基础：中性灰阶、色相与明暗两套，独立成页
        ├── sizing/index.tsx                        # 尺寸：高度刻度七档与其余档位，独立成页
        ├── infra/index.tsx                         # src/kit-page/：SafeArea 的顶部与底部避让说明
        ├── actions/index.tsx                       # src/button/：Button
        ├── form/index.tsx                          # src/switch/：Switch，一页只放一个组件
        ├── segmented/index.tsx                     # src/segmented/：Segmented，与 Switch 各占一页
        ├── icon/index.tsx                          # src/icon/：按命名空间分组铺出各图标库的 glyph 与类名
        ├── toast/index.tsx                         # src/toast/：命令式轻提示，基础 / 折叠堆叠 / 操作按钮
        ├── loading/index.tsx                       # src/loading/：Loader 图标与 Loading 文案同页，先看尺寸/形态/颜色再看用法
        ├── display/index.tsx                       # src/cell/：只放 Cell / CellGroup；组裸放、自己铺白底，卡内多组那块才套 Card（左右 16）
        ├── badge/index.tsx                         # src/badge/：Badge，独立成页
        ├── tag/index.tsx                           # src/tag/：Tag，独立成页
        ├── divider/index.tsx                       # src/divider/：Divider，独立成页
        ├── card/index.tsx                          # src/card/：Card 通用卡片容器，只列自身能力与宿主手搓内容
        ├── kit-page/index.tsx                      # src/kit-page/：导航栏与悬浮栏两组配置入口，分别跳转对应设置页
        ├── navigation/index.tsx                    # src/nav-bar/：导航经 KitPage.navBar 配置，四个按钮切标题 / logo / 返回键 / 返回图标
        ├── layout/index.tsx                        # src/floating-action/：常驻浮动按钮，四档位置与阈值回顶
        ├── overlay/index.tsx                       # src/overlay/：Overlay 一份遮罩，只演自己，不演使用者
        ├── popup/index.tsx                         # src/popup/：顶部统一配置 + 位置档 + 关闭按钮位置
        ├── dialog/index.tsx                        # 命令式 alert / confirm 共用 ContentPopup 视觉，顶部配置驱动
        ├── runtime/index.tsx                       # 运行时底座：本地存储 / 状态底座（含库内订阅）/ 主题模式 API（theme.setThemeMode 等运行时调用）
        ├── startup/index.tsx                       # 应用启动时序：src/app/startup.ts 的启动门与页面相位（静态说明）
        ├── lifecycle-base/index.tsx                # src/kit-page/：usePageLifecycle / useComponentLifecycle / stop 的用法（页面相位实时演示，子组件与停止静态说明）
        ├── global-loading/index.tsx                # 全局 Loading：顶部配置区（内置等待 UI 开关 / 角标样式 / 颜色预设）写 runtime.loading，下方两个按钮实演计数（withLoading 累加 / 同 key 连点不叠加）
        ├── foundation/index.tsx                    # 初始化配置：两卡——四处配置总览 + createKitApp 顶层选项按三类铺 7 行
        ├── request/index.tsx                       # 网络请求：全局配置、请求实例、鉴权与 hook；缓存按组放在基本用法内
        ├── weapp/index.tsx                         # 微信能力：调用（call / callSync / callOn 写法）与返回值（success / data），对象方法与真机确认说明见 MD 文档
        ├── router/index.tsx                        # 路由操作：五跳转、声明式 navigate、页面栈治理、守卫与业务方法扩展
        ├── utils/index.tsx                         # js-utils/：delay 与 dayjs 的出口、写法与按需引入说明
        ├── countdown/index.tsx                     # src/countdown/：useCountdown 10 秒一轮循环，每秒刷新剩余秒数
        └── text/index.tsx                          # src/text/：Text 多段内联与 4xs 字号档，Span 文本 + 图片混排（双端分流）
```

演示页只引组件出口，组件样式随出口自动带入；本版没有 `style` 子路径。

## 3. 不可破的约束

- Taro 4 按 `sourceRoot: 'src'` 定位入口，`demo/src/app.tsx` 与 `demo/src/app.config.ts` 必须在该目录下；根目录 `demo/app.config.ts` 是 pages 真源，由 `demo/src/app.config.ts` 转发。编译器用 esbuild bundle 求值配置，因此 `pages` 可由 `demo/src/catalog.ts` 动态派生。
- `pnpm-workspace.yaml` 的 `publicHoistPattern` 必须提升 `@tarojs/plugin-platform-weapp`：主库 `dist` 位于工作区根，Taro 把其中的 `@tarojs/components` 重写成该插件的裸包名，不提升则跨目录解析失败。
- 展示页与库侧路径大体对应：一页承载一块能力（`foundation` 承载入口接入装配），路由由 `pages` 派生；命令 API 不再单设页，`dialog.alert` / `dialog.confirm` 归 dialog、`toast.showToast` 归 toast、等待计数归独立「全局 Loading」页。新增能力先在本树定位，再改 `demo/src/catalog.ts`；`demo/app.config.ts` 的 `pages` 由 `appPages` 派生，不手改。应用启动与页面生命周期各单独成页，演示站 app 入口保持原样。
- 已实现的多个组件各占一页，不混排：Switch、Segmented、Cell / CellGroup、Badge、Divider 各自成页，Loader 并入 Loading 页；`card` 通用卡片容器单独成页，业务向商品卡片占位改名 `ProductCard` 让出通用名；菜单条目通过 `pageId` 各自指向自己的页，点进去只看到这一件内容。`tests/ui.test.mjs` 断言 `ready` 条目指向真实展示页，并断言 Cell / Badge / Divider 三条菜单各指自己、Cell 页示例不混入别的内容。
- 演示内容之间必须留空隙，组件不许一个个贴在一起：横排用 `.demo-row`、纵向多段用 `.demo-stack`，其中的组件一律带 `.demo-item`（只带右侧外边距，取值 `--mptk-space-3`）。不用 `gap` —— 老 WebView 内核不支持，Skyline 与 WebView 会呈现两种结果。
- **纵向节奏只有四层，每层只负责自己那一道**：页 `padding-top: --mptk-space-4`（16，页不再加 padding-bottom）→ 页头 `margin-bottom: --mptk-space-4`（16）→ 块与块 `--mptk-space-3`（12）→ 卡片与卡片 `--mptk-space-3`（12）。裸块（`bare`，无底色）不贡献垂直留白（`padding-top/bottom: 0`、`margin: 0`），块间距由块自己的 `margin-bottom` 给，因此「卡片之间」和「块与块」是同一个 12。块内留白由块自身（`CardHead` / `CardContent` / `mptk-card__footer`）的四向 `var(--mptk-c-card-spacing)` 给，Card 壳四向 padding 恒为 0，不在内容项上叠第二份。禁止在块上再叠一层 margin「看起来保险」——三层相加会得到 28 / 56 这种没人能解释的数。**间距只有一个来源，结构与留白分离**：`.demo-item` 只带右距、不带垂直外边距；纵向间距一律由容器 `.demo-stack` 的相邻兄弟 `margin-top` 给（写成 `> view/text/scroll-view/button:not(:first-child)`，不能用通配符）。多按钮组在页面里显式拆成多个 `.demo-row`、再用 stack 串成多行，`wrap` 只作窄屏兜底。块底因此只剩块自身的 `padding-bottom`，不叠第二份 —— demo 不覆盖这些块的 `padding-bottom`；演示外壳 `DemoBlock` 也不把 `CellGroup` 等块再包进 `CardContent`。
- **页面级卡片的左右与纵向间距统一收口到 `.demo-card`**：首页 menu / 主题模式、主题配置页、Card 页这类直接铺在页面底色上的 Card，一律挂 `.demo-card`，其左右与底部 `margin` 都取 `--mptk-space-4`（16），最后一张卡的尾距就是页尾留白，不再用额外的 `.demo-cards` 包裹层给左右 padding。好处是间距只有一处真源：换留白档只改 `.demo-card` 里的 token，全站页面级卡片一起变；宿主项目要自己的节奏就自己包一层、用同一批 `--mptk-space-*` token，库侧不为此新增 Space 抽象。裸块内部的 Card 组合（如 Cell 页「与 Card 组合」）不挂 `.demo-card`——块壳已给左右留白，多张之间用 `.demo-stack demo-stack--fill` 按上面的 12 串，避免双重缩进。

五类写法禁用：**gap**（老 WebView 内核不支持，两端不一致）、**负外边距**（Skyline 丢弃，间距随浮层显隐反复跳）、**`:last-child` 收尾**（浮层挂载就失效）、**通配符选择器**（wxss 整条丢弃，`> * + *`、`+ *` 都实测过）、**calc 乘法**（WebView 支持不一致）。裸块没有卡片壳，不受影响。

- 每个示例块只有一层标题：顶部主标题（`title`）+ 副标题（`hint`）。块内不再放备注小字，组标题里也不写解释——规则全部并进副标题，组标题只留名词或档位名（如「账号设置」「默认」「match」）。
- 一页内示例较多时可按 `section` 分组：`CatalogExample.section` 是页内分组标题，`DemoPage` 只在分组首块前插一个标题，未标 `section` 的页行为不变。分组判据按「使用者看效果的顺序」，不按库侧目录。Cell 与 Card 两页都不设分组：各块带标题平铺，块标题已经承担分界，不再叠一层带横线的小字；新增示例插到语义相邻位置，顺序仍是「默认值 → 可枚举档位 → 设置开关 → 槽位 → 交互状态」。`tests/ui.test.mjs` 与 `tests/card.test.mjs` 断言这两页全部示例无 `section`，其他未标 `section` 的页不受影响。
- **组合示例按引用方向归属，只向上引用、不向下引用**：通用容器不知道自己会被谁装，`Card` 页只列自身能力与宿主手搓的内容（`Text` / `View` / `Image` + 自身槽位），不列举具体子组件的组合；`Cell` 与 `Card` 的组合归引用方 `Cell` 页展示，并放在该页自身能力之后。展示顺序固定为「先看默认值 → 再看可枚举档位 → 再看设置开关 → 再看槽位与内容 → 再看交互状态 → 最后看与其他组件的组合」。`tests/card.test.mjs` 断言 Card 与 Cell 在代码层零耦合（无 Context / symbol / clone），`tests/ui.test.mjs` 断言 Cell 页示例全部以 `cell-` 开头、不混入其他组件。
- 有尺寸轴的组件，页面第一块固定是「尺寸」示例：逐档铺开并标出档位，其余示例不再兼差当尺寸表；「尺寸」页给的是 token 级标尺与像素，两者分工不冲突。除这一块之外，演示一律走默认档（不传 `size`，即 `sm`），不写死 `md` / `lg`：同一形态有多个实例、或一页有多个形态时口径一致，尺寸混用会被读成形态差异，形态之间也就没法横向比较；宿主看到的就是不配参数时的样子。`tests/ui.test.mjs` 按示例块断言后两条。Card 的 `size` 只换分区间距，属配置项而非尺寸轴，页内不单设尺寸示例。
- 打开后的页面标题只认首页菜单文字，不在页面里自造：`demo/src/catalog.ts` 的 `pageTitleOf(pageId)` 要求每个展示页恰好有一个 `ready` 入口并取该入口的 `label`，`DemoBlock` 统一用它传给 `DemoShell`；多入口或缺入口视为契约错误直接抛错，不再用 `X` 占位。菜单原文一律保留，不降级、不丢条目。`menu` 的 `ready` 条目必须带 `pageId` 且指向真实展示页，`planned` 条目不带 `pageId`、不绑跳转；`tests/ui.test.mjs` 断言这几条。
- 菜单分组固定为九组：首组「基础规范」（Foundations）收纳颜色、尺寸等设计依据，中间七组是 Vant Weapp 六类（基础 / 表单 / 反馈 / 展示 / 导航 / 业务）加本库独有的「浮层与弹出」，末组是「基础能力」。顺序固定；基础规范组首条固定为「主题配置」——使用者先拿到总配置与覆盖写法，再看具体色板与档位；基础组件组首条固定为「Icon 图标」——按名字取类名、不依赖控件状态，排在按钮等控件之前；其余新条目追加到该组末尾，不插入既有条目之间、不重排。`planned` 只是占位，不是待办清单。
- Vant Weapp 六类只借分组名，不照搬组件清单：本库没做的组件用 `planned` 占位，Vant 有而本库架构不采用的条目不收，已有真实展示位的重复条目也不另设菜单。`ConfigProvider 全局配置` 与 `Style 内置样式` 均已删除——全局配置由「主题配置与设计令牌」页（`kit.config.mjs` + `setKitConfig`）承担，平台能力注入归「初始化配置」（`platform` 的 `platform.configure(faces)`）；内置样式出口（`theme/*` 三档 CSS）在主题配置页与[对外契约](../api/exports.md)讲清，菜单不另设入口；命令式 API 的默认值走跨副本单例，不走 React Context，因此没有 Provider 类组件可演示。
- 基础规范组按「使用者查规范」的场景归类，不按 `src/` 的组件目录归类；「主题配置」「设计基础」与「尺寸」各指向自己的展示页，一页只装一件事，不把几块内容并回同页。三页各有自己的示例块，路由由 `pages` 派生；`tests/foundations.test.mjs` 断言各页独立、内容不串页。取值依据见[设计基础](design-foundation.md)，演示站不复制正文。
- 三页职责固定：「主题配置」是**配置项清单**（基础配置 / 颜色配置 / 默认值 / 可配分组，颜色给出明暗色值与标准色相名），回答「默认值是什么、在哪改」；「设计基础」是**取值依据**（灰阶层级与色相分档的理由）；「尺寸」是**档位标尺**（逐档铺开看比例）。配置页只列**不传时真有默认值**的项，必须由调用方传的项不列；同一条取值允许在配置页出现一次，但只列值与档位名，不重复讲理由。
- **同一能力按时态归唯一页面，不按名词堆到多页**：编译期定死的（构建期 `theme` 三选一与色板档位）归「主题配置」；入口装配一次的（`createKitApp` 的 `theme` / `commandHosts` / `onLifecycleStop` / `startup` 与 `withXxx`，其中 `theme.mode` 是启动默认）归「初始化配置」；静态配置键随所属域页面点名——`runtime.request` / `runtime.http` 在网络请求页、`runtime.storage.prefix` 在运行时底座的存储块；应用跑起来后随时调用的 API（`theme.setThemeMode`/`useThemeSnapshot`、`storage.createStorage` 读写、`store/react` 的 `defineKitStore`）归「运行时底座」。因此初始化配置页只列顶层四处根选项（`theme` / `commandHosts` / `onLifecycleStop` / `startup`）与三个集成字段（`share` / `navBar` / `behaviors`），共 7 行；运行时底座的主题块明确叫「主题模式 API」，编译期出口只在主题配置页讲；同一能力不在两页各讲一遍。
- 页面外壳归属只看 `page.bare`，判据一张表：

| `page.bare` | `DemoBlock` 出壳 | `render()` 返回值 | `CellGroup` |
|---|---|---|---|
| `false`（默认） | `Card` + `CardHead`（`DemoBlock.tsx` 的非 `bare` 分支） | 裸 `CellGroup` 或 `View`，不自建 `Card` | 作为 Card 的顶层块，零形态参数 |
| `true` | 无卡，只有标题区 | 页面自己建 `Card` 或直接铺内容 | 独立通栏列表 |

- `dialog` / `popup` 是 `false` 的标准写法：`render()` 直接返回裸 `CellGroup`，自定义内容塞 `Cell` 的 `value`。`theme-config` 与 `card` 是 `true` 的标准写法：页面自己建 `Card`，示例块不再套第二层壳。
- `Card` 内部 `mptk-card__body` 装着顶层块与块间线是组件固定 DOM，不是套娃；要避免的是页面里再包一层 `Card`。组合契约的唯一真源见 [Card 与 Cell 组合](../api/card.md#与-cell-组合)，本篇不复制。
- 分组判据按「使用者找组件时的场景」，不按 `src/` 的组件目录；库侧每个组件各占一条子路径（如 `mp-taro-kit/toast` / `mp-taro-kit/popup`），目录不反向约束 exports。浮层类按「用户要做什么」收进「浮层与弹出」组，组内四档顺序固定：通用容器（`Popup`，内容是消费方塞的）→ 确认对话（`Dialog`，问一个二选一）→ 操作面板（`ActionSheet` / `DropdownMenu`，给一组候选挑一个）→ 轻提示（`Toast` / `Loading`，只告知不用回应；`Loader` 作为 `Loading` 页的加载图标前置说明）。`ShareSheet`、`Popover`、`Notify` 已从菜单移除：分享渠道属业务、Vant Weapp 无 Popover、Notify 与 Toast 能力重合。`Overlay` 遮罩归基础组件——它是下拉 / 气泡 / Popup 共用的底层能力，不是弹窗专属；`Drawer` 已提供 `mp-taro-kit/drawer` 细路径，但演示站未单设抽屉页，侧滑由 `Popup` 的左右档承担。命令式 `dialog.alert` / `dialog.confirm` 在 Dialog 页演示，与组件式按调用方式分开；全局等待计数在「基础能力」组末尾的「全局 Loading」页演示（顶部配置区改 `runtime.loading.defaultUi` / `variant` / `color`，开关关闭时样式与颜色两项不显示；下方只列计数并触发真实等待）；`toast.showToast` 以组件式轻提示页演示，命令 API 见 [Toast 轻提示](../api/toast.md)。
- **演示按使用者分页，被引用的下层只演自己**：遮罩不知道谁会用它，所以遮罩页只演示压暗、浓度、底色、点击策略，不出现 Popup / Dialog；Popup 用它做出来的成品归 Popup 页，下拉不再单设演示页，Loading 归自己的页。Dialog 单独成页，以 `alert` / `confirm` 命令为展示主体，沿用 Popup 页「顶部配置统一控制下方演示」的写法；声明式 `Dialog` 不另起菜单。抽屉已提供库侧细路径，演示站未单设抽屉页（侧滑由 Popup 左右档承担）。`tests/layout.test.mjs` 断言遮罩页不出现使用者。
- 每个页面走 `DemoPage`（`demo/src/components/DemoBlock.tsx`）→ `KitPage` 内置滚动壳：演示站 `kit.config.mjs` 打开 `runtime.kitPage.scroll: true`，页面 json 配 `disableScroll: true`（全局 Skyline 下插件也会自动补）。Skyline 不支持页面全局滚动，绕开外壳写普通容器会让超屏内容滚不到；平台依据见 [Skyline 渲染引擎](../dependencies/skyline-rendering.md)。仅演示底层浮动轴各参数的 `layout` 页传 `scrollViewId` 走 `scroll={false}` 兼容路径。
- 演示站所有页的导航统一走 `DemoShell` 传给 `KitPage.navBar`，不再单独渲染 `DemoNav`：几何与安全区由 `createKitApp` + `KitPage` 注入。`navigation` 页用四个按钮切标题 / logo / 返回键与三态图标，点击返回走库路由并弹 toast；`kit-page` 页是导航栏与悬浮栏两组配置入口，导航参数不重复。
- 站级设置入口由 `DemoShell` 每页固定挂进右侧浮动列（id `demo-settings`），不并入页面 `actions`、不受 `hideActions` 屏蔽；面板 `DemoSettings` 用底部 `Popup` 默认 `panel` 档（高度由四行内容撑开），单组 `CellGroup` 无标题、Cell 无副标题，分隔线不内缩（`dividerInset={false}`），组级上下线用 `border="none"` 关掉（面板里不套 Card），放明暗模式 / 菜单显示 / 编译模式 / 当前版本四项；关闭按钮用核心默认位置（外上中，`above-center`）。这是 demo 自己的调试能力，不进 `catalog.ts` 演示页。编译模式如实标注：`renderer` 是 `app.config.ts` 的编译期配置，运行时无切换 API；confirm 后只重启运行环境，真正切引擎靠开发者工具「开发调试 → Switch Render」或改配置重编译。
- 菜单显隐只取 `demo/src/catalog.ts` 的 `status`：默认「仅已开发」只渲染 `ready` 条目并隐藏空分组，「显示全部」才把 `planned` 作为不可点占位放出来；不另建第二份状态文件。`demo/src/settings-core.ts` 负责缓存解析与枚举校验（非法值回默认），`demo/src/settings.ts` 用 Taro 同步存储读写 `mptk:demo-settings`，入口在 `createKitApp` 前读回主题、两处主题开关与菜单开关统一经该模块写入。持久化归消费端，库侧契约不变。
- 控件的效果展示归演示站；props、组内行为与用法代码归 `docs/api/<组件>.md`（如 [Cell 单元格](../api/cell.md)、[Switch 开关](../api/switch.md)、[Segmented 分段选择](../api/segmented.md)），演示站不展示代码。演示站不反向引用 `docs/`，因为消费端看不到仓库内部文档。
- 组件出口自动带自己的样式，演示页引组件即可；没有 `style` 子路径，也没有子域聚合口。icon 出口没有独立组件样式，样式即字体声明与类名。出口清单以 `docs/api/exports.md` 为准，文档不写死数量。
- 骨架屏尚未实现、归属 `feedback` / `display` 未定：目录数据预留 `skeleton` id，不生成页面。
- Skyline 是主路径、WebView 必须可用；页面不为双端分叉，每页只用两端共有子集，差异由目录数据的 `renderNotes` 逐页记录。
- `design` / `theme` / `platform` / 各组件出口必须有展示位置，演示站不得只覆盖组件；公开的 `js-utils/` 通用工具域与 `countdown` 等无 UI 的能力域同样要有展示位，归「基础能力」组（「常用函数」页与「倒计时」页）；「展示组件」组的 `CountDown 倒计时` 是 Vant UI 组件占位，本库只提供 hook、不提供 UI 组件，占位保持 `planned`；`src/utils` / `src/hooks` 是内部共享实现，不做展示。

## 4. 真源分层

- 本篇：页面分组与菜单分类的设计约束与理由。
- `demo/src/catalog.ts`：运行时页面、示例、菜单分组、用法与双端记录数据。
- [对外契约](../api/exports.md)：exports 子路径与 import 形态。
- 台账 worklog：过程摘要与指向，不复制以上正文。

## 更新日志

- 2026-11-08 00:23:20：新建
- 2026-11-08 00:24:28：填实页面结构、不可破约束与真源分层
- 2026-11-08 00:38:10：页面结构表与真源分层表改为带逐节点备注的目录树
- 2026-11-08 01:32:55：按 docwriter 1.1.0 重整：补记 9 页目录树同步、Taro sourceRoot 与平台插件提升两条约束
- 2026-11-08 20:23:41：加图标展示页：目录树、页数与 ui 子域数量同步
- 2026-11-08 20:44:50：目录树补 DemoNav：标题 logo 与返回/回首页
- 2026-11-08 20:55:46：返回键改为页面显式声明入口页：home 页不出返回键与房子
- 2026-11-08 22:53:30：目录树补 DemoShell、示例页补 Loader，约束补页面外壳必须走 scroll-view
- 2026-11-08 22:57:27：目录树备注分隔符由 # 统一为 —，对齐 skill 的「树 + 每行 — 备注」
- 2026-11-10 16:14:41：菜单改为 Vant 六类 + 基础能力 + 命令式 API 的固定八组，条目分 ready / planned；补多对一映射与占位约束，navigation 页补 NavBar
- 2026-11-10 16:29:25：按 1.2.0 树格式重排：说明改用 # 并对齐第 53 列，补文件夹行说明，正文相对路径改为可从仓库根解析
- 2026-11-11 19:58:19：演示站入口改为 theme-auto
- 2026-11-11 22:16:11：补 Cell 组件级细路径与首页 CellGroup 装配
- 2026-11-11 22:30:25：演示站不再展示代码，用法与代码示例归 docs/api/cell.md
- 2026-11-12 11:39:43：入口说明改为 theme-runtime 与 setThemeMode
- 2026-11-12 12:32:02：补 theme.json 官方主题变量配置
- 2026-11-12 14:53:57：新增 form 展示页，页数与 ui 子域数同步，补组尾追加条目约束
- 2026-11-12 16:39:13：新增基础规范组与展示页，菜单改固定九组
- 2026-11-12 16:59:29：设计基础与尺寸拆成两个独立展示页，页数与菜单映射同步
- 2026-11-12 21:40:06：Switch 与 Segmented 拆成两页（form 只放 Switch），页数、路由与目录树同步，补「一页只放一个组件」约束
- 2026-11-12 21:48:05：补「演示内容之间必须留空隙」约束：横排 demo-row、纵向 demo-stack，组件带 demo-item，不用 gap
- 2026-11-13 09:25:13：补演示尺寸口径：首块逐档铺开尺寸，其余示例一律 md 档并用断言守住
- 2026-11-13 13:40:27：Cell 展示页只留 Cell，Badge / Divider 各拆一页（共 16 个展示页、16 条路由），三条菜单各指自己；卡片外框与分隔线同色同宽；约束明确不动全站多对一
- 2026-11-13 14:36:07：Cell 展示页按四组重排示例并补分组标题，不贯穿对照改通栏；补示例分组与顺序判据约束
- 2026-11-13 15:13:41：新增 Card 展示页（16 个展示页 / 17 条路由），补卡片族分组判据与 Cell 组合示例；子域数量不再写死
- 2026-11-13 16:42:48：两处 Card 组合示例改零参数，Card 页「装 Cell」示例改名 card-cell
- 2026-11-13 19:09:20：组合示例按引用方向归属：Card 页删掉装 Cell 示例，Cell 页新增末组「与 Card 组合」；补向上引用与展示顺序约束
- 2026-11-13 23:24:15：图标页说明改为按命名空间分组
- 2026-11-14 01:24:34：新增「主题配置」页并固定为基础规范首条，页数与路由同步
- 2026-11-14 01:31:50：主题配置页改为设置列表：颜色分列明暗、尺寸单列，末尾给覆盖写法
- 2026-11-14 01:45:00：主题配置页按四类重排（基础配置 / 颜色规范 / 空间属性 / Icon 规范），补三页职责边界
- 2026-11-14 11:23:22：配置页改回 Cell 列表并标出明暗色值，只列不传时有默认值的项
- 2026-11-14 11:37:33：配置页三组标题提到页面级、块体改用 Card，色值直接写在色条上
- 2026-11-14 11:45:51：配置页改为三张卡片即三块（不再套示例块卡片），补 bare 页规则
- 2026-11-14 12:12:20：演示站除尺寸块外一律走默认档，不写死 size
- 2026-11-14 12:37:19：首页主题块改用 Card；配置页说明走 Card subtitle
- 2026-11-14：配置页三块标题改用 Card 的 title（CellGroup 不再当卡片标题），配置文件块的标题与说明只留在卡片里
- 2026-11-14：定死演示站纵向节奏（页 16 / 页头 16 / 块 16 / 卡 16，裸块不长垂直留白），删掉块 padding 与 body margin 的叠加
- 2026-11-15 16:45:00：控件默认档 md → sm（32 / 14，对齐 WeUI mini）
- 2026-11-16：遮罩页目录 `mask` → `overlay`（组件 `Mask` 改名 `Overlay`，删掉重名的内部定位容器）
- 2026-11-16：卡片体内最后一项的 `.demo-item` 尾距归零，修掉块底部比顶部厚一档的双份留白
- 2026-11-16 13:48:23：卡片内行距与块尾距分开：末行用等量负外边距抵掉，末项不清下外边距防错位
- 2026-11-16 14:03:01：块尾抵距不再用 :last-child（浮层挂载会让它失效），改成相邻兄弟选择器补回；写明 wxss 不支持通配符与 text 需 display: block
- 2026-11-16 14:16:36：块尾规则限定到 __content 直接子，不穿透浮层；calc 乘法改减法
- 2026-11-16 14:21:29：块底留白改成卡片壳 padding-bottom 归零、内容末项自带一档；禁用负外边距等四类写法
- 2026-11-16 14:28:41：间距结构化为 stack 相邻兄弟给、item 不叠垂直外边距；显式分行，五类失效写法禁用
- 2026-11-20 21:11:16：目录树补 DemoSettings，约束补站级设置入口与编译模式如实标注，修正 renderer 配置真源
- 2026-11-20 21:34:15：设置面板改裸壳按内容撑高、关闭按钮用默认、单组无标题无副标题三项
- 2026-11-20 21:57:03：设置面板关闭按钮改用 above-right 外置右上
- 2026-11-20 22:16:12：设置面板改回panel档与核心默认右上关闭位
- 2026-11-20 22:26:58：设置面板 CellGroup 去外框线、分隔线不内缩，关闭位外右上
- 2026-11-22：页面级卡片间距统一收口到 .demo-card（左右与底部均取 --mptk-space-4），删除 .demo-cards 包裹层；首页主题块与 menu、主题配置页按此对齐，Cell 页块内组合 Card 改用 .demo-stack 避免双重缩进
- 2026-11-25 12:10:47：Dialog 独立成页并以 alert / confirm 为展示主体，沿用 Popup 页配置驱动写法
- 2026-11-25：菜单原文一律保留；页面标题由 pageTitleOf 按唯一 ready 入口取菜单 label，多入口显示 X；删掉全站多对一的旧口径
- 2026-11-26：Toast 从反馈页拆出独立展示页（基础 / 折叠堆叠 / 操作按钮三例）；展示页 22、路由 23、菜单 10 组按 catalog 真值同步，目录树补齐 toast / tag / layout / dialog 节点
- 2026-11-27 18:01:54：设置面板补菜单显隐项，明确 catalog 单真源与本地缓存持久化
- 2026-11-29 12:10:00：演示站外壳约定改为零形态参数的 CellGroup 组合
- 2026-11-29 12:56:00：留白归属改为块自身持有，Card 壳四向 padding 恒 0；DemoBlock 不再包 CellGroup
- 2026-12-03 21:02:22：同步路由与网络请求演示页，修正展示页数为 25
- 2026-12-04：演示站统一去掉 `Cell` 的 `valueSize="sm"`（12 处），右侧字号回到默认 `xs`；`display` 页的「右侧值字号」对照示例随之删除
- 2026-12-04：`weapp` 页收敛成「调用 / 返回值」一段；`runtime` 页描述补齐为五块；新增微信能力展示页（`weapp`），目录树补节点、页数同步为 26（索引页 + 26，`pages` 27 项）；菜单「微信能力」从基础能力页改指本页
- 2026-12-04 16:05:09：foundation 页收敛为 design + core 两域，utils 不再做展示
- 2026-12-04：Button 页重排为尺寸 / 语义色 / 填充方式 / 圆角 / 自定义颜色 / 图标 / 加载 / 状态八块：按钮统一走 `.demo-btn-cell` 等宽格（只给 `min-width`，一排四颗；多排拆成多个 `.demo-row` 再用 `.demo-stack--fill` 串——行必须满宽，否则 `flex-start` 让行收缩、百分比失真；不靠 flex 自动换行，换行后两排之间没有间距）；宽度演示删除；加载改成三行 Cell，规则只留块尾一行小字；自定义颜色去掉页内并排的暗底面板与近黑色值
- 2026-12-04：Cell 页重构为 6 个示例块（一行内容位 / 常见行型 / 箭头 / 尺寸与状态 / 行线两档 / 卡内多组），并取消 `bare`：整页由演示卡片出壳，白底与左右 16px 间距都由 `Card` 给，组保持透明、只透卡面，不再直接铺在页底色上；`bare` 仅配置页保留，配套改 `tests/ui.test.mjs` 与 `tests/card.test.mjs` 断言
- 2026-12-04：上面那条的整页卡片化作废 —— Cell 页恢复 `bare` 通栏，组裸放；`CellGroup` 独立使用时铺一级面（新增 `--mptk-c-cell-group-bg`，明暗各一份；Card 与弹窗面板把该变量覆盖成 `transparent`），只有「卡内多组」一块套 `Card`（`.demo-card` 给左右 16）；裸块底距由 `.demo-cell-block` 的 `margin-bottom` 给
- 2026-12-04：Cell 页取消 `section` 分组，去掉带横线的小字二级标题 —— 块标题已经分界；同时删掉组标题下的结构线（`mptk-cell-group__title-divider`），`CellGroup` 只画上下线。`tests/ui.test.mjs` 改为断言六块平铺且全部无 `section`
- 2026-12-04：Cell 页收敛标题体系：每块只留主标题 + 副标题，删掉块底 `demo-note` 与组标题里的解释句，规则并进 `hint`；示例数据换成真实收货信息
- 2026-12-04：Cell 右侧内容位（值 / extra / rightIcon）改为共用一档：档位绑在行根 `--mptk-c-cell-trailing-*`，`valueSize="sm"` 整组生效，消除值灰小字与图标黑大字不一致
- 2026-12-04：删「基础组件」组的 ConfigProvider 全局配置占位条目；菜单分组只借 Vant 分类名，不保留无实现的组件项；全局配置展示归主题配置页与初始化配置
- 2026-12-04：Icon 提到基础组件组首位、分组标题只留命名空间；图标清单分组标题改用可重复 CardHead，删掉 Divider 横线；回顶演示占位改为单个定高 View
- 2026-12-04：删「基础组件」组的 Style 内置样式占位条目；内置样式出口归主题配置页与对外契约，菜单不另设入口
- 2026-12-04：infra 页收敛为安全区说明、菜单去掉「全局状态」，useOverlayEntries / useLoadingState 的说明移到运行时底座页状态底座块
- 2026-12-04 23:34:34：feedback 页重排为尺寸 / 形态 / 颜色 / 加载文案四块，块内不再堆说明
- 2026-12-04 23:39:53：feedback 页颜色块改三种自定义色并标名；Loading 拆独立页，两个页面标题各取菜单文字
- 2026-12-04 23:51:40：Loader 并入 Loading 页，单卡先讲加载图标再讲用法，删除独立反馈页
- 2026-12-05：Card 页重构为四块平铺、整页裸展示：基础卡片（两段标题 + 正文 + footer）/ 封面图（真实图片）/ 形态与颜色（surface / filled / outline 各一张）/ 交互状态（点击 / 禁用 / 等待）；取消 section 分组与示例外壳卡片，删掉 size、radius 与 footerDivider 的单独演示（并进说明），示例内容换成订单、活动卡这类真实数据，不再把 prop 名当卡片正文；补 Card 的 size 不按尺寸轴演
- 2026-12-05：Loading 去宿主化同步：删 `commands` 演示页（`alert` / `confirm` 归 dialog、`showToast` 归 toast、等待计数归 runtime 并由演示站自绘），页数回到 25 展示页 / `pages` 26 项 / 菜单 9 组；`request` 页补 `loading` 自动等待计数，`runtime` 页「全局 Loading」改为可交互
- 2026-12-06：全局 Loading 从运行时底座迁出，独立成「基础能力」末页；删除演示站手搓的全局转圈浮层，页面只列全局计数（同日下条补了顶部配置区，计数块保留）
- 2026-12-06：全局 Loading 页补顶部配置区（内置等待 UI 开关 + 角标样式 + 颜色三档），三项直接写 `runtime.loading`；开关关闭时样式与颜色不渲染，颜色只按颜色名列灰 / 蓝 / 绿（默认灰，取色来自生成表），其它颜色也必须是 `#rgb` / `#rrggbb` / `rgb()` / `rgba()` 之一，由宿主自己写配置
- 2026-12-08：设置面板 `CellGroup` 显式 `border="none"` 关掉组级上下外框线（面板不套 Card），分隔线仍不内缩
- 2026-12-08：navigation 页不再在滚动区卡片里画第二条 NavBar；`DemoPage.nav` 覆盖 `DemoShell` 默认头部，把 NavBar 放回页面顶部真实位置，卡内只留标题 / 返回键 / logo 切换
- 2026-12-08：navigation 页删掉抽屉 / 下拉演示，DropdownMenu 菜单回到 planned；返回图标改用统一 `Icon`，点击返回不再拦截，走真实返回并弹 toast「已点击返回」
- 2026-12-08：删掉导航页下拉演示后，多入口 `X` 标题分支成为死代码；`pageTitleOf` 改为要求每页恰好一个 ready 入口，缺入口 / 多入口直接抛错
- 2026-12-08：navigation 页卡内删掉块底说明（卡片标题与 `hint` 已说清），切换控件显式拆成两行 `.demo-row` 并用 `.demo-stack` 串：标题与 logo 一行，返回键单独一行，按钮不再被挤到折行
- 2026-12-08：navigation 页的返回键切换默认打开，进页即能看到 NavBar 的返回键形态，不需要先点一次开关
- 2026-12-09 16:43:29：同步 weapp 演示页目录说明：补对象方法 callOn 可执行演示与 getLatestUserKey 真机确认入口
- 2026-12-09：同步 request 演示页目录说明：补 JS 级 TTL 缓存与主动失效、enableCache 透传与并发去重
- 2026-12-10 15:24:45：weapp 演示页收敛为调用与返回值两段，对象方法与真机确认说明移出演示页
- 2026-12-10 15:44:06：request 演示页删第五个缓存示例，缓存说明压成使用组一行
- 2026-12-10：request 演示页收敛为全局配置与基本用法两例，鉴权、hook、缓存、错误细节移给 API 文档
- 2026-12-10：按对照需要，request 演示页恢复为 12-08 历史版本（四示例，无缓存示例）
- 2026-12-10 16:03:40：组件出口自动带样式后，同步去掉消费方需显式引 style 的旧说法
- 2026-12-10：request 演示页沿用 12-08 四例结构，备注压短；错误类型 auth 替 business，缓存按组补进基本用法
- 2026-12-10 16:25:33：清掉 demo-mapping 里逐页引 style 的旧判据
- 2026-12-11：出口重划后同步：`foundation` 页承载 design + platform（原 design + core）；展示页与出口一一对应、无 `style` 子路径；Cell / Card 组合的契约改按现有测试口径描述
- 2026-12-12 11:13:19：演示站导航统一走 KitPage.navBar，新增 kit-page 展示页
- 2026-12-12 11:51:15：导航页按钮文案与三态图标收敛，页面壳页改为两组配置入口
- 2026-12-12 12:00:09：页面壳展示页改为单卡片总览，导航图标三态同时作用于返回键与首页键
- 2026-12-12 12:04:39：页面壳总卡片改为背景、最小示例与两组设置入口四段
- 2026-12-12 12:08:36：页面壳展示页改为 catalog 分块：标题与说明由外层卡片提供，块内只放示例与按钮
- 2026-12-12 12:51:06：页面壳总览块改为 CellGroup 能力对照，演示站不再画代码块
- 2026-12-14 17:36:52：新增基础能力组的应用启动展示页：静态说明，不动 app 入口
- 2026-12-14 17:47:58：演示页改称应用启动并移到运行时底座与网络请求之间
- 2026-12-14 22:26:36：基础能力组新增页面生命周期静态展示页，页数与菜单映射同步
- 2026-12-15 12:04:04：页面生命周期页补分享使用简介，同步目录说明
- 2026-12-15 14:22:10：初始化配置页新增一行一项的可配面总览，细节留在 API 文档
- 2026-12-15 15:22:23：演示站入口映射同步 hostConfig 注入与主题皮肤 import
- 2026-12-16：配置重构：演示站入口不再手动 import 配置 / 主题；初始化配置页选项收敛为 theme / commandHosts / startup / kitPage
- 2026-12-15 16:10:00：初始化配置页删换肤色块、core-configure 改三步接入链；运行时底座页删空泛的平台底座块，两页只重排内容、菜单名与顺序不变
- 2026-12-15 16:40:00：按时态定归属消混沌——主题编译期出口只在主题配置页、启动默认在初始化配置页、运行时 API 在运行时底座页；初始化配置页删「主题样式 import」行并把主题/存储两行改「主题启动默认/存储装配」，运行时底座 cap-theme 改「主题模式 API」并补订阅 API
- 2026-12-15 17:10:00：初始化配置页砍重复与口水话——setup 三步去掉单列 hostConfig 行并入入口装配，可选项从 11 行砍到 faces/core/主题/存储 4 行（删插件/统一配置等重复项与不属于 createKitApp 的 runtime.*），每行改成单列一行文本无标题值两列
- 2026-12-15 17:40:00：初始化配置页改两卡结构——第一卡「初始化配置事项」列四处文件（config/index.js、kit.config.mjs、app.config.ts、app.tsx），第二卡「createKitApp 配置」把 9 项按基础配置/分享/Startup/NavBar 四类分组，每组一行单列文本
- 2026-12-15 18:00:00：初始化配置页每行改成「标题｜怎么做」两列，每项一标题对应一句 10-20 字说明
- 2026-12-15 18:20:00：createKitApp 分组标题中文化（应用启动 / 导航栏），startup 与 navBar 行加 isLink 向右箭头经 pagePathOf 跳专门页，去掉「不开分享 / 不传用默认 / 默认空」等口水话改书面语
- 2026-12-15 18:35:00：startup / navBar 跳转入口从「详细」文字改成 Cell 内置 isLink 右箭头图标
- 2026-12-15 18:50:00：share 行也加 Cell 内置 isLink 右箭头，经 pagePathOf 跳 lifecycle-base（页面生命周期）页的分享配置说明；分享详情仍留该页，初始化配置页只留一行默认内容总览
- 2026-12-15 23:50:24：页面生命周期页补「生命周期停止」静态卡（调用 / 停止范围 / 页面与全局善后 / 执行顺序）；初始化配置页 kitPage 组补 onLifecycleStop 行与 isLink 右箭头，跳 lifecycle-base 页；createKitApp 配置总览 11 项
- 2026-12-16：lifecycle-base 改为函数底座演示：页面侧用 usePageLifecycle 实时记录 load / ready / show 与当前路由，子组件用 useComponentLifecycle 等 ready；菜单与索引统一叫「页面生命周期」
- 2026-12-16：应用启动页的映射说明改为启动门与页面相位（生命周期已改为函数底座）
- 2026-12-17 23:22:36：展示位约束区分内部 utils / hooks 与公开 js-utils / countdown 能力域：常用函数页归基础能力组、倒计时页归展示组件组
- 2026-12-17 23:23:40：修正倒计时归属：useCountdown 是 hook 无 UI，归基础能力组倒计时页；展示组件组 CountDown 占位保持 planned
- 2026-12-17 23:27:07：新增常用函数与倒计时两个展示页：页数 29→31、路由 30→32，目录树补 utils / countdown 节点
- 2026-12-18：同步路由 Result 返回：router 展示页返回值写 `Promise<Result<RouteOutcome>>`、后置说明区分平台失败；navigation 展示页返回判断改看 `result.success`
- 2026-12-23 12:46:53：演示站配置总览分组同步 withXxx
- 2026-12-23 13:19:06：命令式 API 描述同步 `dialog.alert` / `dialog.confirm` / `toast.showToast` 默认对象点用
- 2026-12-23 13:19:06：平台能力注入表述同步 `platform.configure`
- 2026-12-23 14:45:03：目录树 app 入口与运行时底座说明改 app.createKitApp、theme.setThemeMode
- 2026-12-23 15:36:08：目录树同步真实节点（kit.config.mjs、settings、生成物、icons），移除不存在的主题配置并改关闭位为外上中
- 2026-12-23 16:02:05：修正 icons 目录为 mp-taro-kit/demo 与 demo/color 两套命名空间
- 2026-12-23 16:34:09：修正图标命名空间与 store 出口写法
- 2026-12-26 10:48:41：演示站外壳改走 DemoPage → KitPage 内置滚动，layout 页保留 scroll={false}
- 2026-12-27：新增 `src/text/` 内联文本展示页（页数 31→32、路由 32→33），基础组件组末尾追加 Text 入口；尺寸页字号档随生成表自动展示 4xs
