# 文档索引

本目录维护本库的设计、对外契约、开发约定与外部依赖。控件的效果展示归 `demo/` 小程序演示站；组件的 props、组内行为与用法代码归 `api/` 下的组件文档，演示站不再展示代码。

## 目录

```text
docs/                                               # 项目文档库入口
├── architecture/                                   # 系统组成、分层与不可破的依赖约束
│   ├── demo-mapping.md                             # 演示站页分组、Taro 入口约定与库侧路径三层对应
│   ├── design-foundation.md                        # 基础色板、明暗对应与尺寸档位的设计依据
│   └── overview.md                                 # 能力域（含 store 底座）的分层、依赖方向、关键链路与不可破约束
├── guides/                                         # 具体操作步骤：接入、更新、排障
│   └── icon-update.md                              # 平台增删图标与宿主 icons.packs 注入后同步生成物与验证的操作步骤
├── api/                                            # 对外承诺的契约与导出
│   ├── app.md                                      # 应用级一条接入：app.createKitApp、应用启动 startup、按需命令宿主、集成 withXxx 与页面共享槽，以及 KitPage 页面壳（内置滚动壳、触底、下拉刷新、二楼入口引导 secondFloor.guide、header / overlay 槽）、页面 / 组件生命周期（KitPage 自动驱动、usePageLifecycle 可选、hide / unload 相位）、取数与可见性门控 hook（含 VisibilityProvider 组件级可见性）、登录与 401 的归属
│   ├── back-to-top.md                              # 阈值显隐的回顶按钮：一次节点命令回顶、duration 可配、阈值翻转才 setState
│   ├── badge.md                                    # 徽标的压角定位、红点尺寸档、字号、封顶、换色与独立展示契约
│   ├── behaviors.md                                # 业务行为：withBehaviors 注册与默认调度、页面覆盖 / 跳过、路由上下文、五个相位、方法句柄与类型扩展
│   ├── button.md                                   # Button 的四轴外观、品牌色派生、纯图标正方形与三档加载
│   ├── card.md                                     # Card 的竞品对比结论、槽位与设置契约、颜色双路、块组合规则
│   ├── cell.md                                     # Cell / CellGroup 的 props、组内行为与四类用法代码
│   ├── config.md                                   # 统一配置真源、生成链、Taro 插件一次性接入与全量可配项（含 runtime.kitPage 默认值与 icons.packs 宿主图标库注入）
│   ├── content-popup.md                            # ContentPopup 内容弹窗：三档头部、背景三作用域、按钮两轴与外伸徽标
│   ├── countdown.md                                # 倒计时：useCountdown 按结束时刻 / 时长每秒 tick，onTick / onEnd 与 start / pause / reset
│   ├── divider.md                                  # 分隔线的纯线形态、带文字形态与 contentPosition 契约
│   ├── exports.md                                  # exports 子路径形态（含按需子入口与可摇树具名导出）、挂载与注入约定、peer 版本区间
│   ├── floating-action.md                          # 常驻浮动按钮的两层拆分、位置档、受控显隐与进出场
│   ├── frequency.md                                # 通用频控底座：规则评估（累计 / 冷却 / 自然日窗口）、记录与存储作用域、并发互斥与钩子
│   ├── grid-view.md                                # 跨引擎网格：原生 grid-view / CSS 分栏、基础库版本门禁与安全区折算
│   ├── http.md                                     # 应用级命名实例（configureHttp / getHttp）、请求级字段表：JS 级 TTL 缓存（cacheFor / force / invalidates / invalidateCache）、平台 enableCache 透传与并发去重（稳定身份键）、beforeRequest / beforeSend 钩子分层、refreshOnExpired / retryOnExpired 过期刷新与重发、上传只刷新不重发、Result 返回与错误口径
│   ├── icons.md                                    # 平台项目与命名规则、默认轻量与全量按需入口、类名契约、宿主自定义库注入、多色行为与字体加载稳定性
│   ├── lifecycle-stop.md                           # 生命周期停止：stop() / onLifecycleStop 停后续相位、页面与全局善后、跳转由业务负责与边界
│   ├── list-view.md                                # 跨引擎长列表：Skyline 原生 list-view 与 WebView / H5 普通列表回退
│   ├── nav-bar.md                                  # NavBar 全量参数、回首页目标形态与错误收口
│   ├── overlay.md                                  # 遮罩与浮层底座：一份遮罩、一条层级链、进出场、通用命令式弹窗宿主与安全区注入
│   ├── platform.md                                 # 平台能力统一注入：三条 faces 通道、Taro 边界与新增能力流程
│   ├── popup.md                                    # Popup 五档与裸壳、关闭按钮三轴、ImagePopup 图片/多图与命令式弹窗
│   ├── router.md                                   # 路由五跳转 + 声明式 navigate、Result<RouteOutcome> 返回、参数消费与 switchTab 带参信道、页面栈治理、守卫钩子与业务方法扩展
│   ├── scroll-section.md                           # 滚动 custom 模式混合流普通区块容器（ScrollSection）
│   ├── segmented.md                                # Segmented 的 items 契约、指示器对象配置、文字间距、舒适区自动滚动与异步切换
│   ├── share.md                                    # 分享配置与透传：useShare / triggers、字段继承与 false 回平台默认、params 跨层合并与 paramsReplace、meta 透传与 transform 后置钩子、组件归属与微信桥接、插件 sharePages 白名单
│   ├── switch.md                                   # Switch 的两种形状、五档尺寸与异步切换
│   ├── tag.md                                      # 标签的高度刻度、底色形态、圆角档与图标规则，以及与 Badge 的边界
│   ├── text.md                                     # 内联文本 Text 与双端混排 Span：Skyline / WebView 一致的多段内联与字号档
│   └── toast.md                                    # Toast 命令式轻提示：可序列化载荷、scope 交接、平铺与折叠堆叠、多按钮逐配外观与事件
├── development/                                    # 本地开发、构建与验证约定
│   └── build-and-test.md                           # 构建与自检顺序、工程约定，以及实机验证不在这套自检内的边界
└── dependencies/                                   # 外部依赖的已核实行为与已知坑
    ├── compiler-toolchain.md                       # TypeScript / Sass / pnpm 的已核实行为、版本真源与已知限制
    └── skyline-rendering.md                        # 页面滚动与 disableScroll 自动注入、原生 refresher 约束、A 类 Worklet 原生桥 / B 类纯 React 双端分流规范，以及字体图标在 skyline 下的实测坑
```

## 更新日志

- 2026-11-10 12:27:34：索引按 1.2.0 规范改为字符画树
- 2026-11-11 22:30:26：索引补 cell.md 说明，用法代码改归 docs/api
- 2026-11-12 14:53:57：索引补 switch.md 与 segmented.md
- 2026-11-12 16:39:13：索引补 design-foundation.md 说明
- 2026-11-13 13:40:27：cell.md 补外框同色同宽契约，demo-mapping 同步 Cell 展示页拆分
- 2026-11-13 14:02:01：cell.md 改内线默认更浅并给出变量覆盖设置；design-foundation 补新语义键
- 2026-11-13 14:20:55：cell.md 收口三个控件级设置到 props（dividerTone 枚举、dividerInset、frame）；design-foundation 同步措辞
- 2026-11-13 14:36:07：demo-mapping 补示例分组与顺序判据，Cell 展示页按四组重排
- 2026-11-13 15:13:41：索引补 card.md；Card 契约、设计语义键、演示站映射与 Cell 组合同步
- 2026-11-13 16:42:48：Card 与 Cell 组合改为零参数契约，card.md / cell.md / exports.md / demo-mapping 同步
- 2026-11-13 18:43:59：Card / Cell / exports / design-foundation 同步贴边留白归属：改为 Card 侧归零
- 2026-11-13 19:09:20：演示站展示顺序同步：组合示例归引用方 Cell 页末组，Card 页不再向下引用 Cell
- 2026-11-13 23:24:16：图标分层改造同步：契约、出口、更新指南与映射说明
- 2026-11-13 23:51:56：图标文档补 Icon 组件与全量入口说明
- 2026-11-14 01:24:34：design-foundation 补站点级覆盖与控件默认尺寸，demo-mapping 同步主题配置页
- 2026-11-14 01:31:50：design-foundation 补 .mptk-light 局部明色，exports 同步运行时出口
- 2026-11-14 01:45:00：demo-mapping 补主题配置页四组清单与三页职责边界
- 2026-11-14 11:23:22：配置页改回 Cell 并标出明暗色值，cell/card 文档补卡片内左右内收
- 2026-11-14 11:37:33：分隔线默认内缩并删开关，配置页改用 Card 与色条写值
- 2026-11-14 11:45:51：配置页三张卡片即三块，去掉示例块外层的卡片套卡片
- 2026-11-14 12:12:20：默认控件档改 md，演示站清掉写死尺寸与圆角
- 2026-11-14 12:26:40：色板补 white / ink 命名，配置页色条写名字而非色值
- 2026-11-14 12:37:19：卡片默认圆角改 md，首页主题块改用 Card
- 2026-11-14：图标尺寸并入字号体系（icons / design-foundation 同步），补图标尺寸档示例
- 2026-11-14：Card 头部默认带分隔线、说明字号降到 xs；主题配置页三块统一用 Card 标题
- 2026-11-14：Cell 默认垂直居中、`center={false}` 顶部对齐；主题配置页英文别名改走注释字号
- 2026-11-14 23:43:34：索引补 api/config.md
- 2026-11-15 14:18:54：索引补 api/tag.md
- 2026-11-15 14:51:31：索引补 api/divider.md
- 2026-11-15 15:35:00：索引补 api/button.md
- 2026-11-15 16:45:00：控件默认档 md → sm（32 / 14，对齐 WeUI mini）
- 2026-11-16：索引补 api/overlay.md（遮罩收一份、层级收一条链）
- 2026-11-19：overlay.md 描述补 Popup / ImagePopup，索引与文档实际内容对齐
- 2026-11-19：索引补 api/popup.md（Popup / ImagePopup 组件契约从 overlay.md 拆出）
- 2026-11-19：索引补 api/floating-action.md（常驻浮动按钮的两层拆分与受控显隐）
- 2026-11-20 14:23:46：索引补 api/back-to-top.md（阈值回顶、一次节点命令、滚动受控喂入）
- 2026-11-20：索引补 api/app.md（createKitApp 一条接入、三件按需宿主、KitPage 页面壳、登录窗注册口）；back-to-top 描述同步为一次节点命令
- 2026-11-21：索引补 api/content-popup.md（ContentPopup 内容弹窗：三档头部、背景三作用域、按钮两轴与外伸徽标）
- 2026-11-24 11:10:13：索引按字典序归位 api/content-popup.md
- 2026-11-26：索引补 api/toast.md（命令式轻提示：可序列化载荷、独立 lifecycle、scope 交接、平铺与折叠堆叠）
- 2026-11-28：toast.md 描述补多按钮按 key 回调，并校正按钮外观当前固定的口径
- 2026-11-29 12:56:00：索引描述同步新契约；旧 frame/分隔线删开关/Card 头部带线等历史条目由 2026-11-29 条目覆盖
- 2026-11-30：索引同步 Button 品牌色明暗派生、配置运行时补丁（HOST_KIT_CONFIG）、store 同 id 冲突报错与 testing 唯一复位出口
- 2026-12-01：索引同步 `store/react` 出口（React 绑定层）
- 2026-12-01：删冗余出口 `./storage/testing`（复位只留 `./testing`）；`storage` 升为独立能力域，前缀改由 `createStorage({ prefix })` 注入；loading 句柄按页归属、页面卸载回收；`UIState` 去掉只写不读的 `toasts`，storage 公开出口不再带测试钩子；loading 补 `withLoading` / `openLoading` / 幂等 key
- 2026-12-03 16:10:45：索引补 api/platform.md 与 api/router.md
- 2026-12-05：Toast 跨页改为显示权交接（`navigateBack` 保留），命令宿主样式统一走 `ui/infra/style`；展开视图按显示页归属、切页/平铺时自动收起，形态切换不影响计时；索引同步 toast.md / app.md
- 2026-12-05 15:33:08：索引补 api/badge.md（压角定位、封顶、换色与独立展示）
- 2026-12-05 16:25:27：徽标索引补字号
- 2026-12-05：demo-mapping 同步 Card 展示页重构（四块平铺、整页裸展示）；卡片页并入 `.demo-card` 与 `bare` 页示例，页壳与 dialog / popup 的源码行号引用改为函数名引用，避免改动后失效；divider.md 用途段同步现状并补「线属于内容之间」的演示口径；tag.md 补「跟在文字后面」行内用法与演示页六块重排
- 2026-12-06：请求自动计数默认开关落到网络请求层 `runtime.http.loading`（默认关，只计数不画界面），app.md / exports.md / config.md 同步三级覆盖口径
- 2026-12-06：新增配置门控的内置等待 UI `runtime.loading.defaultUi`（默认关；`KitPage` 挂载全透明拦截 + 左下角角标，点击演弹珠三下）与外观两项 `runtime.loading.variant` / `color`，细出口 `ui/feedback/loading-follow-count`；app.md / config.md / exports.md / overview.md / overlay.md / demo-mapping.md / build-and-test.md 同步
- 2026-12-05：Loading 去宿主化：删命令式全屏界面 `LoadingHost`（声明式 `Loading` 保留），状态保留、界面归消费端；开启入口收敛为 `beginLoading()`（返回 `{ id, close() }`）；`createHttp` 增 `loading` 开关；app.md / exports.md / overview.md / overlay.md / platform.md / demo-mapping.md 同步
- 2026-12-07 22:40:12：配置体系收口：config.md 重写为七键作者树与派生规则，design-foundation 同步五 mixin 与逐色相字色；exports / overview / popup / overlay / tag / button / badge / build-and-test 同步新公共名、分组路径与测试清单
- 2026-12-08：八项拍板同步索引：删 `fg-on-accent` 改深中性实心底；Toast tone 用自有色板且 `error` 改 `danger`；色值边界只收已知变量与具体色值；裸 `--host` 默认读 `demo/kit.config.mjs`；`visibleToasts` 写清每摞上限；平台文档补无障碍边界；`calc()` 两处保留
- 2026-12-08 11:54:15：同步专家复审后的配置、对比度与构建口径
- 2026-12-09：请求层增加平台缓存透传 `enableCache`（仅 weapp / tt）与并发去重（`runtime.http.dedupe` 默认开；GET / HEAD 在飞共享，单次 / 实例 / 配置三级覆盖），exports.md / config.md / platform.md / overview.md 同步
- 2026-12-09 16:01:38：索引补 api/http.md：请求级字段表、retryOnAuth 覆盖语义与抛错口径
- 2026-12-09：索引 http.md 说明补 JS 级 TTL 缓存（cacheFor / force / invalidates / invalidateCache），并同步平台缓存透传与并发去重口径
- 2026-12-09 21:25:48：索引 http.md 说明补全 invalidateCache、enableCache 与并发去重
- 2026-12-10 11:57:08：索引同步主题覆盖层注入位置变更
- 2026-12-11：出口重划后索引同步：app.md 说明去掉登录窗注册口，改为登录与 401 的归属；api 文档全量对齐新子路径（`theme/*`、`kit-page`、`toast` / `dialog` / `loading` / `overlay` 等），overview 的能力域与依赖方向按现有目录重写
- 2026-12-11：索引同步 `KitPage.navBar`：页面壳可按需装配导航栏；`exports.md` 补 `close-glyph` 独立出口说明
- 2026-12-12 00:41:45：app.md 补导航栏回首页策略与 createKitApp 的 navBar 选项
- 2026-12-12 01:15:35：索引说明补回首页策略；exports.md 补 nav-bar 策略出口与图标字体样式链，overview.md 依赖表补 `nav-bar` 读 `router`
- 2026-12-12 02:10:13：nav-bar 策略函数与类型登记到出口说明，app.md 补 `{ path, params }` 目标形态，overview 补 app 装配层职责
- 2026-12-12 02:32:01：索引同步 nav-bar 页面显示重算左键（app.md / overview.md）
- 2026-12-12 02:38:00：索引同步组件出口 Taro 运行时直连数量（5 处，含 `NavBar`）
- 2026-12-12 02:50:08：app.md 导航栏回首页独立成节，构建文档同步 render 测试覆盖
- 2026-12-12 02:58:00：exports.md 出口计数校正、app.md 步骤顺序对齐
- 2026-12-12 11:13:19：索引补 api/nav-bar.md：NavBar 全量参数与回首页目标契约
- 2026-12-12 16:05:00：http.md 钩子抛错语义对齐 ky / ofetch / axios：`HttpError` 原样透传、普通 Error 保留 message 与 cause，补信封拆壳示例
- 2026-12-14：索引同步 app.md 应用启动 startup 与页面生命周期 hook（随 kit-page 出口，不另设顶层目录）
- 2026-12-14 17:47:58：索引同步应用启动命名
- 2026-12-14 23:05:11：索引 app.md 说明补子组件相位订阅
- 2026-12-15 11:48:06：索引补 api/share.md（分享配置与透传）
- 2026-12-15 18:02:08：索引补 api/behaviors.md
- 2026-12-15 21:40:00：`createKitApp` 选项收敛为 `kitPage` 容器（share / navBar / behaviors），app.md / share.md / behaviors.md / nav-bar.md / exports.md / overview.md 同步
- 2026-12-15 22:10:00：索引补 api/lifecycle-stop.md（生命周期停止与停止回调）
- 2026-12-16：router.md 补 `navigate` 声明式跳转（`RouteTarget` 指令、非法指令抛错），索引说明与 demo-mapping 同步
- 2026-12-16 15:34:58：索引同步注入层单位规则（px 主产物 + rpx 注入变体）与 H5 边界
- 2026-12-16 17:41:48：底座缺陷修复同步 share.md（分享判定只看页面自身 + `sharePages` 白名单）、http.md（去重键用稳定身份、失效清在飞去重）、lifecycle-stop.md（停止与全局兜底口径）、overlay.md（补导 `createOverlayStack`）、config.md（插件 `sharePages` 选项）、exports.md（补导与口径修正）
- 2026-12-16 19:20:00：B 组第一批同步：router.md（`beforeEach` / `afterEach` 返回注销函数）、share.md（`usePageShare` 桥接与 `KitShareDefaults` 函数形态）、exports.md（kit-page 出口补 usePageShare 与默认 render 告警）
- 2026-12-16 19:40:00：app.md 补 `usePageShare` 接入与全局默认值函数形态；demo 两页各补一行新能力说明
- 2026-12-16：索引同步函数生命周期底座：app.md / behaviors.md / lifecycle-stop.md / share.md 改为 `usePageLifecycle` / `useComponentLifecycle` / `usePageRoute` 的现行写法
- 2026-12-17：索引 http.md 补应用级命名实例（configureHttp / getHttp）；app.md / exports.md / config.md 同步顶层 http 选项与配置作用域
- 2026-12-17 23:15:50：索引补 api/countdown.md（倒计时：结束时刻 / 时长两种输入，每秒 tick 与 onEnd）
- 2026-12-18：exports.md 索引说明改 peer 版本区间（1.2.0 收紧 Taro / React 上限）
- 2026-12-18：底座统一 Result 同步文档：exports.md / http.md / router.md / nav-bar.md / platform.md / overview.md 更新，索引 router.md 说明补 `Result<RouteOutcome>` 返回
- 2026-12-19 23:47:34：popup.md 索引说明补命令式图片弹窗
- 2026-12-20 21:58:01：behaviors 索引说明同步默认调度、页面覆盖/跳过、路由上下文与五个相位
- 2026-12-20 22:03:40：app.md 索引说明补 KitPage 自动驱动、usePageLifecycle 可选与 hide / unload 相位
- 2026-12-22：share.md 索引说明补 params 跨层合并 / paramsReplace / transform 后置钩子；router.md 索引说明补 switchTab 带参信道；同步 app.md / exports.md / build-and-test.md
- 2026-12-22：share.md 索引说明补 `meta` 透传；app.md / exports.md / build-and-test.md 同步
- 2026-12-23 12:46:52：出口形态收敛：索引同步 withBehaviors 与 withXxx 口径
- 2026-12-24 09:56:38：索引 http.md 说明同步 beforeSend 与 refreshOnExpired / retryOnExpired
- 2026-12-24 23:56:42：索引 app.md 说明补取数与可见性门控 hook
- 2026-12-25 09:09:34：索引 app.md 说明补 VisibilityProvider 组件级可见性
- 2026-12-25 16:15:50：overlay.md 说明补通用命令式弹窗宿主
- 2026-12-26 10:48:40：索引同步 KitPage 内置滚动与下拉刷新、runtime.kitPage 与 Skyline disableScroll 自动注入
- 2026-12-27：索引同步宿主自定义图标库注入（icons.packs / icon/host-packs）；图标、配置、更新指南与出口文档同步
- 2026-12-27：索引补 api/text.md（内联文本 Text / Span 双端分流与 4xs 字号档）；组件出口直连数量同步 6 处
- 2026-12-28 11:36:04：索引同步 Toast 底部偏移：runtime.toast.bottomOffset 全局配置与 KitPage toastBottomOffset 页面级槽位（默认 0，仅 bottom 位置生效）
- 2026-12-28：索引同步配置作者树去掉 runtime.ui 中间层（schemaVersion 4，controlSizeDefault / toast 直接挂 runtime.*）
- 2026-12-28：`cell.md` 同步 `isLink` 默认箭头改用内置 `common.base:move-*` 图标及 `rightIcon` 固定正方形居中槽位（7.1.3）
- 2026-12-28：`toast.md` 与 `content-popup.md` 同步 `bottomOffset` 与 `safe.bottom` 取 max 不重复叠加、`joined` 主操作/语义按钮默认 `font-weight: 600`（7.1.4）
- 2026-12-28 22:14:55：索引同步 badge.md 红点尺寸档
- 2026-12-29：索引同步 segmented.md 判别联合指示器配置、独立字号、间距与 `scroll` + `align`
- 2026-12-29：新增四个 `motion-*` 细粒度出口与 A 类 Worklet 原生桥 / B 类纯 React 分流规范；`skyline-rendering.md` 描述同步
- 2026-12-30：索引同步 `app.md` `secondFloor` 新增 `hideNavBar`（布尔）顶部固定区收起联动、统一 `320ms` 开合缓动与 `KitPageSecondFloorState` 新增只读字段；`skyline-rendering.md` 同步 `header` 槽与 `0 < 1 < 2 < 3` 层级链
- 2026-12-30 20:35:20：索引补 `api/frequency.md`（通用频控底座）
- 2026-12-30 21:32:31：索引同步 `app.md` `secondFloor.guide` 二楼入口引导（`peek` / `hint` 步骤、一次性频控、打断与 `stopOnOpen` 转化口径）
- 2026-12-30 21:46:17：`app.md` 同步 `secondFloor.guide` 每次页面重新显示重新 arm（频控放行可每次进入播放）及 demo「下拉设置」引导/提示滑块说明
- 2026-12-30 22:14:57：`app.md` 按第二期 v2 重写 `secondFloor.guide`（单次水滴预览 + 默认细双下箭头 + 水滴遮罩、独立 hook / 类型文件、`offset` 76、手势与 `stopOnOpen` 口径），并清理旧步骤 API 文案；demo 下拉设置收敛为单一「引导提示」滑块
- 2026-12-31：索引同步 `app.md` 新增 `withSecondFloor` 与下拉刷新 / 二楼全量槽位（三层字段级合并、配置项与兼容键口径）；`config.md` 补 `runtime.kitPage` 全量表；`exports.md` 集成 builder 数改六个
- 2026-12-31：返修同步 `app.md`（`damping` 纯二楼链、`closeButton` 布尔/对象合并、`guide.handle` 互斥与类型改名 `SecondFloorStateSnapshot`）
- 2026-12-31：`skyline-rendering.md` 补 worklet 编译后 `applyAnimatedStyle` 回调不得依赖组件 `this` 的约束与修复说明（7.1.8）
- 2026-12-31：`app.md`/`config.md`/`exports.md`/`skyline-rendering.md` 同步下拉刷新几何、单层露出画布与二楼安全区治本修复，新增 `maxOverscroll`/`backgroundHeight` 配置与 `softMax` 阻尼口径（7.1.10）
- 2026-12-31：`app.md` / `config.md` 同步二期下拉治本（默认物理上限余量与 `maxDistance` 解耦、`pullDownRefresh.waveColor` 与 `background` / `panelCornerBackground` 正交解耦）
- 2026-12-31 23:35:24：索引补 scroll-section.md / grid-view.md / list-view.md
- 2027-01-02 17:02:42：同步 exports.md、icons.md、segmented.md 索引说明与 7.1.25 底座按需分层/缺陷收口契约
