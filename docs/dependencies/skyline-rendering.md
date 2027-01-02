# Skyline 渲染引擎

- 用途：`demo/` 演示站的渲染引擎，也是本库控件在开发者工具与真机上的实际渲染行为来源。本库不依赖 Skyline 的任何私有接口，只受它的样式与滚动约束。
- 适用版本：微信基础库 3.x（Skyline 要求 2.30.4+ / iOS 微信 8.0.34+）。
- 版本真源：`demo/app.config.ts` 的 `renderer` / `componentFramework` / `rendererOptions`；行为依据微信官方《Skyline 渲染引擎 · 从 WebView 迁移 · 起步》。
- 复核日期：2026-11-17（补 `scroll-view` 显式宽高约束：官方组件文档 + 开放社区官方回复 + WXSS 差异文档）

## 已核实行为

1. **不支持页面全局滚动。** 官方迁移文档第 4 条：页面须配 `"disableScroll": true`，滚动交给自己放的 `scroll-view`。底座 `KitPage` 在 `runtime.kitPage.scroll: true` 时用 `<MotionScroll>`（`mptk-motion-scroll` 原生组件内部闭环唯一 `scroll-view`：`type="custom"`、`flex: 1 1 0; height: 0`）统一提供固定视口高度外壳与滚动联动，业务页面不再自己套壳；`mp-taro-kit/plugin` 在全局 `renderer: 'skyline'` 时自动给未显式声明的页面 JSON 补 `disableScroll: true`（页面写 `false` 可退出，插件选项 `disableScroll: false` 可整体关闭）。内置滚动壳不再使用原生 `refresher-enabled` / `refresher-triggered`：下拉刷新与二楼统一走 `<MotionScroll>` 的 `overscroll` 位移通道（`damping: 1`），`leading` / `overlay` 具名槽走 Taro `<Slot>`（编译为原生 `slot="leading"` / `slot="overlay"`），`activeSnap` 负责刷新停驻与二楼展开；短内容不用 `scroll-view` 子节点的百分比高度，由 `bindviewport` 上报视口高度（`onViewport`）并写入确定 px 最小高度以保证顶部下拉手势。下拉越界超阈值后走双曲线橡胶阻尼（`softMax`，motion-core / 原生 Worklet / TS 同公式，永不硬撞硬停）；背景单一挂 `#mptk-backdrop`（原生 `_backdropStyle` 支持纵向渐变 `background-size` 与末色兜底），波浪统一为单层反转实色 SVG 唇边，已移除 `1600px` `.mptk-wave__bleed` 与 `mask-image` 双层路径（规避 Skyline 高分屏顶边渗线与双层渐变断层）；`mp-taro-kit/plugin` 汇总各页 `navigationStyle` 写入 `app.js` 全局只读映射供 `KitPage` 推导顶部避让几何（`resolvePullLeadingGeometry`：`leadingInset` 顶部避让，`safeTop` 只改起点不改停驻高度）。
2. **`scroll-view` 的 `type` 默认 `list`，官方标为必填。** `list` 对单个直接子节点会性能退化，整页布局（一个容器包标题 + 多个块）属于 `custom` 模式的场景。`KitPage` / `MotionScroll` 的 `scroll.mode: 'custom'` 分支把 `<scroll-view type="custom" enhanced>` 直接挂 `scroll.children`（原生组件内经 `<slot />` 透传，零中间 `<view>`），并在 WebView `wx:else` 分支同样启用 `type="custom"`；`flow` 分支结构保持原样，不给 `flow` 的 `wx:else` 加 `type="custom"`。
3. **`scroll-view` 需要确定高度**才产生滚动：外壳 `height: 100%`，滚动区 `flex-grow: 1` / `flex-basis: 0` / `height: 0` 吃掉剩余高度。外壳高度跟着 `page` 内容盒走——库的主题出口（`mp-taro-kit/theme/{light,dark,auto,runtime}`，编译期三选一或运行时热切换，均含页面基线）给 `page` 满屏高度；外壳保持满高、不给底部 `padding-bottom`，底色由外壳铺满（也不写在 `page` 上：`page` 的 padding 区在 Skyline 下不画背景，会露窗口白底）。底部安全区改作滚动内容自身的 `padding-bottom: env(safe-area-inset-bottom)`（内置滚动壳 `KitPage` 加在 `.mptk-kit-page__content--safe-bottom` 上并配 `box-sizing: border-box`，演示站关闭壳安全区、仍由 `.demo-page` 承担）：滚到底时内容能滑上去、横条区域可见，而不是把整个可视区截短一截、永远滚不到底，也不让短内容多出一段可滚高度。写 `100vh` 会顶破安全区、底部被裁。运行时热切换出口不在 `page` 上画底色：宿主在自己的 `app.config.ts` 开 `darkmode` 后，窗口底色由 `app.json` 的 `themeLocation` + `window.backgroundColor` 的 `@变量` 在页面创建前解析，转场首帧不依赖 React 挂载，也不靠后代节点遮盖；没开就保持宿主自己的窗口设置。
4. **字体图标（`::before` + 私有区字形）能正常渲染**，前提是承载它的 `text` 没被改成别的盒子。演示站导航栏的 logo 一直是裸 inline 写法，稳定显示。
5. **`color: currentColor` 写在承载字形的 `text` 上会让字形整个消失**（实测，核实时间见更新日志）。同一字体文件的其余字形正常，可排除字体加载失败；改回具体色值或干脆不写 color（继承父级）即恢复。

## 限制 / 坑

- 字体图标控件的字形节点只留图标类 + 字号，不要在同一节点上写 `display` / `color` / `animation`。要旋转或定尺寸，一律套外层 `View`，字形保持裸 inline —— 这是第 4、5 条的直接推论。`Loader` 的 `ring` 已改为自绘圆环（`Spinner`），不再受这两条约束；真正承载 `::before` 字形的图标（如演示站导航 logo）仍按此办理。
- **`custom` 滚动模式的真机约束（Phase 0 待真机核实项）**：`MotionScroll` 的 `scroll-mode` 已在 `manifest.cjs` 登记并由 Taro `base.wxml` 透传（`demo/dist/base.wxml` 产物已核对 `scroll-mode="{{i.scrollMode}}"`）；`custom` 外壳把位移层外移到包裹 `leading` + 手势组件 + `<scroll-view>` 的 `#mptk-surface-track`，由 `applyAnimatedStyle('#mptk-surface-track')` 驱动，`#mptk-scroll-view` 直接放 `<slot />`。`2026-12-31` 排查消费端整页 `#C3C3C3` 灰屏时确认一处违规结构并已修正：官方《手势系统》要求「手势组件仅能含有一个直接子节点」，`native-view="scroll-view"` 示例中 `<scroll-view>` 是手势组件的直接子节点；此前 `#mptk-surface-track` 插在手势组件与 `<scroll-view>` 之间，已提到手势组件外层，`native-view="scroll-view"` 手势的直接子节点恢复为 `<scroll-view>`。以下 5 项必须用微信开发者工具 + 真机在交付前核实，本仓库当前环境无真机 / 开发者工具，以下均**未实测**：
  1. `<Slot>` 透传的 `ScrollSection` / `GridView` / `ListView`（含 Fragment 平铺）是 Skyline 认可的 `<scroll-view type="custom">` 直接子节点，WebView 下 `<grid-view type="masonry">` 兼容实现与 `ScrollSection` 混排正常；
  2. `#mptk-surface-track` 作为外层容器（不再夹在手势组件与 `<scroll-view>` 之间）时 `vertical-drag-gesture-handler(native-view="scroll-view")` 仍绑定惯性滚动，下拉刷新跟手 / 回弹无 2 倍速、二楼展开收起与点击命中无回归；
  3. `headerOverlay: false / true` 双态下页面底色完整遮住 `#mptk-backdrop`、反转波浪唇边叠压 `<scroll-view>` 顶边无平切 / 异常横带，二楼 `fullOpenSnap` 与 `panel` 模式 `shieldTop` 对齐无偏移；
  4. `scrollToTopToken`、`onReachBottom`、点击一楼内容区冒泡到 `.mptk-kit-page__scroll` 收起引导均正常；
  5. WebView `wx:else` 的 `_fallbackFrozen` 切 `scroll-y` 不重置滚动位置、不触发 `<grid-view type="masonry">` 重排；基础库 `< 3.0.0` 下 `<grid-view>` `padding` 行为确认（当前实现已统一降级 CSS，`>= 3.0.0` 才走原生 WebView 兼容）。
- **灰屏与二楼关闭按钮失效的定稿修法（Skyline / glass-easel 首帧结构定型）**：
  - **现象与证据**：`KitPage scroll={{ mode: 'custom' }}` 下 React 与接口正常、无报错，但滚动内容区整块灰屏（本仓 demo 采样 `#B6B6B7`），`.index` / `grid-view` 页级查询为 `null`；原生组件内 `[diag:motion] ready` 显示 `mode: 'custom'`、`worklet: true`、`#mptk-surface-track 393×852 @ top0`、`#mptk-scroll-view 393×758 @ top94`，几何完全正确；仅把初始 data 改为首帧即 custom + worklet，同一页面内容即正常显示。首帧可见后下拉展开二楼，点击底部关闭按钮无反应，上滑可关。
  - **白屏根因**：单组件 `motion-scroll` 初始 data 为 `_scrollMode: 'flow'`、`_worklet: false`，`attached()` 后才 `setData` 切换 `wx:if` 结构分支新建含 `<slot />` 的 `<scroll-view>`；Skyline / glass-easel 下 slot 未随新节点重新投影。否决 `glass-easel propertyEarlyInit: true` + `observer` 内 `setData`（observer 阶段 `setData` 不保证首帧模板应用前同步生效，且 `propertyEarlyInit` 仅 glass-easel 生效、`exparser` 忽略），改为结构上把 `custom` 拆出独立原生外壳 `mptk-motion-scroll-custom` / `mptk-motion-scroll-custom-fallback`，与 `mptk-motion-scroll` 共享 `motion-scroll-definition.js` + `motion-core.js`；`React` 侧按 `scrollMode` 与 `resolveMotionWorklet()` 首帧直选标签，彻底消除挂载后跨分支切槽。
  - **二楼关闭失效根因**：custom 的 `openSnap = 852 - 94 = 758`，`#mptk-surface-track` 高 `852` 且 `padding-top: 94px`，位移 758 后底部残留 94px padding 条带；`.mptk-motion-scroll__track` `z-index: 1` 高于 backdrop `z-index: 0`，`backdropInteractive` 只给手势与 scroll-view 加 `.mptk-motion-scroll__passive`，漏了 track 自身，点击被吞；上滑走 `SecondFloorPanel` 根节点触摸处理（起手不在底部条带内）故仍可关。修法为二楼展开时给 `#mptk-surface-track` 整层加 passive，使一楼滚动层整体不参与命中，而非局部补热区；同时清理 `6cda3c6` 带回的空类名 `mptk-motion-scroll__leading--custom`。
  - **待真机核实**：首帧显示与 `flow` 零回归、二楼关闭按钮点击（含底部 94px 区域起手上滑）、关闭后一楼交互恢复、`panel` 模式遮罩点击、`hideNavBar` 展开/收起；本仓已完成源码、构建与单测门禁，双端实机尚未执行。
- 若上述第 1 / 2 项被真机证伪（微信或 Taro 运行时阻断跨自定义组件 `<slot>` 作为直接子节点或 track 阻断 `native-view="scroll-view"` 绑定），禁止 hack 硬绕：实查 `demo/dist/base.wxml` 中 Taro 4.3.3 未给 `<scroll-view>` 绑定 `worklet:onscrollupdate` 且 Taro JS chunk 在插件写入的 `setting.babelSetting.ignore` 内，不存在「Taro React 侧渲染 `<ScrollView type="custom">` 同时无损复用 UI 线程 Worklet」的备选路径，必须明确二选一：放弃自定义 Worklet 刷新 / 二楼（退回原生 `refresher-enabled` / JS `onScroll`），或设计独立原生页面壳方案。
- **单边 `border` 上色会让 `border-radius` 整个失效**（微信开放社区置顶帖，官方回复「单边 border + border-radius 暂时还不支持」）：`border: 2px solid gray` 配 `border-top-color: blue` 再配 `border-radius: 50%`，Skyline 下画出来是旋转的方框，圆角改百分比或超大值都救不回来。本库自绘转圈因此不给单边边框上色：`circular` 用 `conic-gradient` 画弧 + 环形遮罩挖空（`mask` 只写 `url()`，Skyline 不认渐变遮罩），`chase` 用六点追逐；`tests/spinner.test.mjs` 断言产物里不出现 `border-top-color`。
- 演示站构建存在 `.swc` 转换缓存：只改 `demo/src/components/*` 这类被多页共享的模块时，共享 chunk 可能沿用旧转换结果，现象是页面布局没变。处理方式是删 `demo/.swc` 后重建 `pnpm --filter mp-taro-kit-demo build:weapp`。
- **Skyline 下 `scroll-view` 必须显式宽高，横向滚动也一样。** 官方 `scroll-view` 文档只写明「竖向滚动要设 height」，但微信开放社区官方回复明确：Skyline 下横向滚动同样要固定高度、不会随内容撑高；官方 WXSS 差异文档也写「Under Skyline, scroll-view requires explicit width and height specifications」；社区另有「`scroll-view` 子节点的百分比暂时还不支持」。所以一个按内容取宽的祖先（`Cell` 值位那种 `flex: 0 1 auto`）里塞 `scroll-view`，开发者工具会把它算成 0、整块消失，真机宽松才看得到。判据：同页同组件、只差宽度来源，值位那几个空白、定宽父级（如直接放进 `Card`）的正常，即可确认。修法不是给 `scroll-view` 补定宽，而是按场景选容器：确有横滚溢出（`Segmented` 的 `ratio` / `equal`，轨道 100%）才用 `ScrollView` 且父级确定宽；底片宽 = 各段之和、本无可滚溢出量的 `fit` 改用普通 `View` 按内容宽，从根上不受这条约束。
- **多段文本内联：Skyline 用 `text` / `span`，不用 `view`，双端统一走 `mp-taro-kit/text`。** 官方 WXSS 差异：Inline 布局开发中，`display` 仅支持 `none / flex / block`；官方迁移兼容文档写明「多段文本无法内联……需改成 flex 布局实现，或者使用 `text` 组件包裹多段文本，而不是用 `view` 组件包裹，也可以使用 `span` 组件包裹 `text` 和 `image` 混合内联」。所以 `text { display: inline }` 这类写法无效，业务页逐处 `display: flex; flex-direction: row; white-space: nowrap` 也不可持续（还会锁死换行）。底座 `Text` 渲染原生 `text` 承载多段纯文本，根 `Text` 补 `display: block` 让 `text-align` / `margin` / `height` 在 WebView（原生 `text` 为 inline）与 Skyline 一致，嵌套 `Text` 与 `Span` 内保持内联；`Span` 按 `Taro.getRenderer()` 分流：Skyline 渲染原生 `span`（官方要求最新 Nightly 开发者工具，未标最低基础库版本），WebView 渲染 `View` + `display: inline`（微信官方「根据不同 renderer 兼容」路径，WebView 无 `span` 组件，Taro H5 的 `taro-span-core` 直接 `notSupport`）。宿主 `defaultDisplayBlock: true` 时同样按此约定，不关该配置、不打 flex 补丁；图标 + 文本等复合行仍用 flex 布局。契约见[内联文本](../api/text.md)。
- **开发者工具里「靠内容收缩取宽」的盒子会整块变空白。** 上一条的具体表现：`display: inline-flex` 这类按内容定宽的盒子，内部放一个 `flex: 1 1 0` 的 `scroll-view` 时，开发者工具把宽度算成 0 —— 组件只剩一块空白占位，一个像素都不画；同页里显式 `width: 100%` 的同款组件正常，真机也正常。`2026-11-13` 曾把 `Segmented` 根节点改成 `display:flex; width:100%` 并把底色下移 track 来规避；但那对 `Cell` 值位这种**不定宽父级**无效（`width:100%` 失去参照仍算成 0），`2026-11-17` 最终按上一条分场景处理：`fit` 不用 `scroll-view`。
- **`@keyframes` 里不能写 `var()`。** WXSS 在编译期就把关键帧固化成静态表，带 `var()` 的声明会被整条丢掉：动画既不报错也不生效，元素静静停在初始态（转圈看上去就是一圈不动的弧，很容易被当成「颜色配错了」）。所有 `@keyframes` 内的数值一律写字面量，取值与 `kit.config.mjs` 同名项一一对应，由 `tests/controls.test.mjs` 的「关键帧里不许出现 var()」断言防漂移；`animation` 简写同样拆成长写（`animation-name` / `-duration` / `-timing-function` / `-iteration-count`），只让 `duration` 保留 `var()`（普通属性值不受此限）。唯一保留 `var()` 的是 `mptk-thumb-breathe`：滑块底色是每实例算出来的，无法字面量化，Skyline 下这条呼吸不动，由 Switch 的转圈兜底。
- **带 fallback 的 `var(--x, 0px)` 会让整条声明失效**（`var()` 的第二参数，不只关键帧里）：`calc(var(--base) + var(--offset, 0px))` 这种写法在编译后的 WXSS 里 `right:` / `top:` 整条被丢弃、无报错，absolute 元素退回 static position，表现是「所有关闭叉都跑偏、只有从下面弹出来那个看着还对」。正确分层：基线变量与最终定位都留在 WXSS 档位类里、只写**裸 `var()`**；调用方数值以行内 CSS 变量传入（Overlay 的 `--mptk-overlay-alpha` 是仓内可用先例），由档位 `calc(基线 + 正向 - 反向)` 消费，零默认值在公共类里给 `0px`。行内自定义属性可承载数值；不能用 `var(--x, 0px)` 兜底。
- **`calc()` 里不能混入无单位零**：`--mptk-s-zero` 的值是 `0`（无单位），`calc(var(--mptk-s-zero) + 10px)` 属于「number 加 length」的无效表达式，整条声明被丢弃且无报错。凡是进入 `calc()` 的零基线必须写 `0px` 字面量；`top: 0` 这种直接赋值不受影响。`tests/layout.test.mjs` 逐档断言零基线带单位、定位用 calc、没有带 fallback 的 `var()`。
- Skyline 页面不显示滚动条属正常表现，不能用「没有滚动条」判断页面是否可滚。

## 双端能力分流规范：A 类 Worklet 原生桥 / B 类纯 React

Skyline 独占或双端行为有差异的能力分两条正交路线，不得混用：

| 类别 | 判定条件 | 实现通道 | 现有出口 |
|---|---|---|---|
| **A 类** | 带 `worklet:*` UI 线程回调的手势、滚动联动与 120fps 动画 | `scripts/plugin/native/` 原生四件套 + `src/motion-*` React 薄包装 + `mp-taro-kit/plugin` 按需 emit；四原语内闭环 Skyline Worklet 与 WebView touch 降级 | `motion-track` / `motion-scroll` / `motion-scale` / `motion-press` |
| **B 类** | 不带 `worklet:*` 的 Skyline 独占布局 / 转场容器（`ListView`、`GridView`、`StickyHeader`、`StickySection`、`ShareElement`、`OpenContainer`） | 不走原生桥，沿用 `src/text/Span.tsx` 纯 React 双端分流模式（`resolveRenderer()` 判定后渲染不同 Taro 组件） | `grid-view` / `list-view`（另 `scroll-section` 为双端同形单块容器；`ScrollSection` 无平台分支） |

A 类通道由底座消化全部微信原生/Worklet 差异，消费端业务页面零 `compileMode` / `behaviors` / `usingComponents` 手工配置：

- `mp-taro-kit/plugin` 在 `onBuildStart` 幂等写入宿主 `project.config.json` 的 `setting.compileWorklet = true`、`setting.es6 = true`、`setting.enhance = true`（微信工具要求三者协同开启「将 JS 编译成 ES5」，否则 worklet 不响应；文件缺失或只读只 warn，不中断构建）；在 `ctx.modifyComponentConfig` 把清单中的标签与 `Set(['class', 'style', ...kebabProps, ...onEvents])` 注册进 `componentConfig.thirdPartyComponents`，让 Taro `base.wxml` 产出 `tmpl_0_mptk-motion-*` 与完整属性 / `bind*` 事件绑定；在 `generateBundle` 仅按 JS chunk 实际引用的标签 emit `mptk-native/<name>/` 四件套与 `mptk-native/shared/motion-core.js`（`asset` 不经 Terser，`'worklet'` 指令 100% 保留），全局注册 `app.json#usingComponents`，并自动把所有**非 `mptk-native/`** 的已构建 `.js` 产物增量合并进 `setting.babelSetting.ignore`（同步刷新 `dist/project.config.json`，跳过微信二次 Babel 转译导致的 `const`/`var` 提升冲突，同时保留 `mptk-native/` 参与 worklet 编译）。注意：`setting.babelSetting.ignore` 会一并跳过微信侧压缩，生产包应由 Taro（默认 Terser）压缩；被排除产物保持 ES6（与 `@tarojs/vite-runner` 的 `target: 'es6'` 一致）。
- 四原语覆盖微信官方全部 8 种手势（`tap` / `double-tap` / `long-press` / `force-press` / `pan` / `vertical-drag` / `horizontal-drag` / `scale` gesture handler）与 `scroll-view` 的 `worklet:onscrollupdate`。`mptk-motion-scroll` 用 Skyline 双 `vertical-drag-gesture-handler` 协商：外层 `mptk-pan` 在 UI 线程 1:1 驱动越界位移，内层 `mptk-scroll`（`native-view="scroll-view"`）由 `shouldScrollResponseWorklet` 在 `offset > 0` 与顶部下拉起点冻结原生滚动，消除回拉 2 倍速。`detectWorklet(wx, renderer)` 只在 `renderer === 'skyline'`（缺失时 `getSkylineInfoSync().isSupported === true`）且 `wx.worklet` 可用时启用 Worklet；WebView 3.17.5 虽暴露 `wx.worklet` 仍走同组件的 `touch` + CSS `transition` 降级并冻结 `scroll-y`，复用同一份 `motion-core.js`，同名同载荷事件不变（`onMove` / `onThreshold` / `onSettle` / `onScroll` / `onReachbottom` / `onViewport` / `onScale` / `onPress` / `onDoublepress` / `onLongpress` / `onForcepress`）。
- Shadow 边界：`createSelectorQuery()` 跨不出组件 Shadow Tree，因此 `mptk-motion-scroll` 内部闭环 `<scroll-view>`，通过 `scroll-to-top-token` 触发回顶、通过 `bindviewport` 上报视口高度；非滚动位移走独立的 `mptk-motion-track`。UI 线程用 `this.applyAnimatedStyle` 直驱 `transform` / `opacity`，`threshold` 仅边沿触发 `runOnJS`，连续进度按 1px 量化上报。`backdrop` / `leading` / `header` / `overlay` 具名槽按 `z-index: 0 < 1 < 2 < 3` 排布（`header` 脱离滚动流，由 UI 线程统一驱动 `translate3d`，只在 `collapse` 模式读收起位移），`backdropInteractive` 在一楼让位后放行底层交互。
- **滚动渐显通道在 Shadow Tree 内闭环**：`#mptk-header` 内用 `mptk-motion-scroll__header-fade-box`（相对流容器，高度只由 base 层导航栏撑起）包住受控节点 `#mptk-header-bg`（绝对铺满、`pointer-events: none`、`z-index: 0`，默认 `background-color: var(--mptk-surface-1)`）与双态层 `#mptk-header-base`（相对流，`header-base` 槽）/ `#mptk-header-scrolled`（绝对叠层，`header-scrolled` 槽），`<slot name="header" />` 放在 fade-box 下方正常文档流，不与渐显层叠压；由 `applyAnimatedStyle` 在 UI 线程按 `header-fade-start` / `header-fade-end` 用同一公式驱动 `opacity` 与 `pointer-events`（`overlay` 保持 base，`crossfade` 淡出 base 并过半后放开 scrolled 点击），并在跨越 `0.5` 边沿时经预绑定 `runOnJS` 同步 `_headerBaseHit` / `_headerScrolledHit` 的 `mptk-motion-scroll__passive` class 作为 `pointerEvents` 兜底；`onHeaderstatechange` 仅在进度到 0/1 边沿翻转时经预绑定 `runOnJS` 触发一次，程序回顶与 `_syncConfig` 改阈值后按当前 `scrollTop` 同步重算 SharedValue / 行内样式与边沿。`header-overlay: true` 时内容不写 `padding-top`、`leading` 锚回 `y = 0` 让全屏头图真正顶到 `y = 0`；`header-offset-mode: collapse` 的位移仍挂在外层 `#mptk-header`，与内层渐显正交。未开启 `header-fade-enabled` 时背景层与 scrolled 层透明且不挡点击，原 `header` 槽零改动。**注：Skyline `applyAnimatedStyle` 对 `pointerEvents` 的支持与 class 兜底切换需真机确认。**
- 双线程铁律：`observers` 键名一律用 `properties` 的 camelCase；Worklet 函数只读 `SharedValue`（配置统一放 `this._sharedCfg.value`，`_syncConfig()` 同步更新）；**`applyAnimatedStyle` 的 worklet 回调内不得使用 `this`**——未开启 worklet 编译时它只是 JS 线程普通闭包、`this` 仍是组件实例，真正编译到 UI 线程后回调不带组件实例 `this`（为 `undefined`），会立刻抛读取共享值失败；绑定前必须先把用到的 `SharedValue` 取成局部变量，再由闭包捕获进回调；禁止 `.bind()`，`runOnJS` 只传 `attached()` 预绑定的 `this._jsEmit*`；取消态 `state === 4` 结算带 `cancelled: true`，`MotionScroll` 的 `backdrop` / `leading` / `overlay` 具名槽走 Taro `<Slot>`。

## 更新日志

- 2026-11-08 22:40:51：新建，记录页面滚动约束与字体图标在 skyline 下的两个实测坑
- 2026-11-08 22:53:30：正文去掉实测日期，改由更新日志承载
- 2026-11-11 16:02:03：外壳高度改为 100%，跟随页面基线让出底部安全区
- 2026-11-11 20:06:19：页面基线来源改为三选一主题出口
- 2026-11-11 23:01:08：page 不再承载安全区 padding，改由页面外壳铺背景
- 2026-11-12 11:39:43：页面基线来源补运行时热切换出口
- 2026-11-12 12:32:02：补运行时出口首帧底色由官方窗口主题配置解析
- 2026-11-12 17:24:24：转圈改为自绘双色缺角环，去掉图标字体依赖
- 2026-11-12 17:26:23：页面数不再写死，改述为演示站每个页面都带 disableScroll
- 2026-11-12 18:22:34：转圈改为自绘 8 点圆点环，绕开 Skyline 单边边框让圆角失效
- 2026-11-12 20:42:06：转圈改为 TDesign circular 圆环与 SpinKit 六点追逐两形态，默认圆环
- 2026-11-13 09:08:43：补开发者工具下收缩取宽塌成 0 宽的坑与判据
- 2026-11-15 16:20:00：补 `@keyframes` 里写 `var()` 会让动画静默失效，全部关键帧改字面量并加断言
- 2026-11-17：补 Skyline `scroll-view` 必须显式宽高（横向也一样、子节点百分比不支持），并更正「收缩取宽塌成 0」修法：定宽根节点只解决确定宽父级，`Cell` 值位那种不定宽父级要按场景换容器
- 2026-11-21 00:31:40：底部安全区从外壳截短改为滚动内容尾距，可视区保持满高
- 2026-11-24：补「带 fallback 的 `var()` 令整条定位声明失效」——所有关闭叉错位的根因，并给出档位基线变量 + 裸 `var()` + 内联标准属性偏移的正确分层

- 2026-11-24：补「内联偏移边与档位锚点错配」坑——写了档位未使用的 `top`/`right` 时，内联 `calc(var(--mptk-popup-close-base-*))` 引用未定义基线，声明被静默丢弃且无报错；正确做法是维护档位→锚边映射，把任意方向的增量换算到生效边，并逐档校验映射与 CSS 一致。
- 2026-11-24 11:22:04：补 calc 混入无单位零会让声明失效；更正行内 CSS 变量可用（Overlay 先例）
- 2026-12-26 10:48:41：正文改为 KitPage 内置滚动壳，补插件自动注入 disableScroll 与 refresher 约束
- 2026-12-26 11:20:18：短内容兜底从子节点百分比高度改为 KitPage 量滚动区实高写 px；refresher 插槽明确走 Taro Slot
- 2026-12-26 11:55:00：底部安全区明确为内容容器 padding（计入 min-height），不另起 spacer
- 2026-12-27：补「多段文本内联」——Skyline 仅支持 text / span 内联，底座 mp-taro-kit/text 按 Taro.getRenderer() 双端分流，禁止 View 包多段文本与逐页 flex-row 补丁
- 2026-12-27 23:22:27：复审返修：补根 Text 块级语义与 Span Nightly 工具门槛
- 2026-12-29：复审返修——四原语 `observers` 全 camelCase、Worklet 全走 `SharedValue` 与预绑定回调、取消态 `cancelled` 语义、`motion-scale` 读 `evt.touches`、`MotionScroll` 具名槽改 Taro `Slot`、回顶分 tick 重触发、连续进度 1px 量化对称上报
- 2026-12-29：KitPage 内置滚动壳迁入 `<MotionScroll>` 单轨：不再走原生 refresher，`leading` / `overlay` 具名槽与 `bindviewport` 上报视口高度替代旧 `slot="refresher"` 与实高量测主路径
- 2026-12-29：真机回归修复——`detectWorklet` 加渲染引擎真源判定、Skyline 双 handler 冻结 scroll-view 消除回拉 2 倍速、`backdrop` 底层物理遮挡与 `backdropInteractive` 点击穿透
- 2026-12-30：补 `motion-scroll` `header` 槽（UI 线程驱动顶部固定区位移），槽层级更新为 `0 < 1 < 2 < 3`
- 2026-12-31：补 `motion-scroll` 滚动渐显通道（`header-base` / `header-scrolled` 槽、`#mptk-header-bg`、`header-overlay`、`header-fade-*` 与 `onHeaderstatechange` 边沿事件）的 Shadow Tree 分层与双端约束；返修补 `header-fade-box` 与 `header` 槽分离布局、跨 `0.5` 边沿 `runOnJS` pointer class 兜底（需真机确认）与回顶/改阈值同步刷新
- 2026-12-31：补 worklet 编译后的 `this` 捕获坑——`applyAnimatedStyle` 回调不得引用组件实例 `this`，共享值须在绑定时先取局部变量；四原语同步修复并加静态约束（7.1.8）
- 2026-12-31：同步插件自动补齐 `compileWorklet / es6 / enhance = true` 与 `setting.babelSetting.ignore` 增量排除非 `mptk-native/` JS 产物的机制与边界（跳过微信侧二次转译与压缩，生产包依赖 Taro 压缩）（7.1.9）
- 2026-12-31：下拉刷新/二楼统一 `leadingSafeTop` 与单层露出画布：移除 `1600px` `.mptk-wave__bleed` 与 `mask-image` 正向波浪（改单层反转实色 SVG），原生 `#mptk-backdrop` 支持 top-anchored 纵向渐变 `background-size` + 末色兜底，越界采用 `softMax` 双曲线橡胶阻尼（Worklet / WebView / core 同公式），插件注入页面 `navigationStyle` 元数据
- 2027-01-01：无导航栏自定义页下拉几何解耦（任务 20270101-1251-6fe9）：`safeTop`（默认 `'auto'`）下触发点 = 状态栏 + threshold、停驻点 = 状态栏 + 圆环停驻区（`ring.size + 16`），圆环进度按触发阈值画满，刷新停驻白区不再随大 `threshold` 膨胀；越界 / 阻尼 / 震动阈值统一改锚手势触发点，二楼阈值保底与预览起点口径不变
- 2026-12-31 23:35:24：补 custom 滚动模式结构、直接子节点生态与 Phase 0 待真机核实清单
- 2027-01-01 00:52:15：排查消费端整页 #C3C3C3 灰屏：移出夹在手势组件与 scroll-view 之间的 #mptk-surface-track（违反 native-view 手势直接子节点约定），native-view 直接子节点恢复为 scroll-view
- 2027-01-01：灰屏与二楼关闭失效治本修复——拆出 `mptk-motion-scroll-custom` / `mptk-motion-scroll-custom-fallback` 首帧定型外壳，与 flow 壳共享 `motion-scroll-definition.js`；React 侧按 `scrollMode` 与 `resolveMotionWorklet()` 直选标签，消除挂载后切分支重建含 slot 的 scroll-view；`#mptk-surface-track` 随 `backdropInteractive` 整层 `pointer-events: none` 并清理 `leading--custom` 空类名
- 2027-01-02：原生 `MotionScroll` 程序回顶改用组件内 `createSelectorQuery().select('#mptk-scroll-view').node()` 调 `ScrollViewContext.scrollTo({ top, animated, duration })`（与浮动回顶同一命令与时长；`duration <= 0` 走 `animated: false`），无法取节点时降级两 tick 写 `scroll-top`；无栏 custom 页 `safeTop` 收敛为只改顶部避让起点、不改停驻槽高（`max(threshold, 56)`）
- 2027-01-02：实测确认 Skyline 下 `scrollFade` 透明 `<NavBar managedBg>` 空白处点击穿透至原生 `#mptk-header-base` / `#mptk-header-scrolled`（`target.id` 为原生壳 id，`NavBar` 未收到 `bindtap`）；在三个原生模板两层壳加 `bindtap="onHeaderLayerTap"` 并严格限定 `headerFadeEnabled && target.id === currentTarget.id` 派发 `onHeadertap`，`KitPage` 与 `NavBar` 共用 `triggerNavBarDoubleTap` 与同一计时 ref（7.1.23）
