# 20261229-1203-d858-skyline手势与worklet能力封装: Skyline手势与Worklet能力封装

- **Tags**: Skyline, Worklet, 手势, 底座
- **Status**: doing · 2026-12-29 12:28:56 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-29 12:03:07 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

为 `mp-taro-kit` 建立**全库统一的 Skyline 优先、双端自适应（WebView 自动降级）运动与手势能力层**，由底座消化所有微信原生/Worklet 差异，**消费端业务页面一行不改、零手工配置**。

起因与关联任务：在推进 [`20261226-0206-1233-kitpage-下拉上二楼能力`](26-0206-1233-kitpage-下拉上二楼能力.md) 时，真机实测确认继续挂在微信原生 `<ScrollView refresherEnabled>` 上已走到物理死胡同（备份点 `d887fe9` 已推送 `origin/main`）：
1. 微信原生 `refresher` 硬编码约 `0.4~0.5x` 阻尼且不开放阻尼属性，回拉阻尼/滞后更重；
2. Skyline 下 `onRefresherPulling` 上报的 `detail.dy` 为阻尼滞后值，手指未松手回拉时无法 1:1 正反对称还原；
3. 原生 `refresherTwoLevelEnabled` 仅支持 Skyline 全屏，迫使 `KitPage.tsx` 维持双套分叉底层。

用户明确拍板：
- **单独建任务封装 Skyline 手势与 Worklet 能力**（本任务），完成后再回头在「下拉上二楼」任务中接入 `<MotionScroll>`；
- **绝不只为下拉二楼做半套**，全面覆盖微信官方全部 8 种手势 + 滚动联动；
- **消费端绝对零负担**：业务页面代码与项目配置零手工改动，WebView 自动降级在本层内部消化。

## To Do

- [x] **阶段 1：打通插件全自动零负担通道**：落地 `scripts/plugin/native/manifest.cjs`、`shared/motion-core.js`、`src/utils/motion.ts`；改造 `scripts/plugin/index.cjs`（`onBuildStart` 自动补齐 `project.config.json` 的 `setting.compileWorklet = true`、`ctx.modifyComponentConfig` 注册 `thirdPartyComponents`、`generateBundle` 按需 emit 原生组件与 `app.json#usingComponents`）、`scripts/build.mjs`、`scripts/check.mjs`、`scripts/lib/dist-freshness.mjs`。
- [x] **阶段 2：落地四大通用 `motion-*` 原语与细粒度出口**：完成 `motion-track`、`motion-scroll`、`motion-scale`、`motion-press`（原生四件套 + `src/motion-*/` React 薄包装 + `package.json#exports`），每个原语内闭环 Skyline Worklet 120fps 与 WebView 自动降级；新增 `tests/motion.test.mjs` 与 `tests/tree-shaking.test.mjs` 按需体积校验。
- [x] **阶段 3：文档同步与全量门禁**：同步 `docs/README.md`、`docs/architecture/overview.md`、`docs/api/exports.md`、`docs/dependencies/skyline-rendering.md`（写清 A 类 Worklet 原生桥与 B 类纯 React 双端分流规范）；跑通 `pnpm run build`、`pnpm run guard`、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm test`、`koc-codelint`。
- [x] **阶段 4：回归审查 & 交付下游**：按下方验收核对清单逐条验收通过后，交回 [`20261226-0206-1233-kitpage-下拉上二楼能力`](26-0206-1233-kitpage-下拉上二楼能力.md) 迁移 `KitPage` 至 `<MotionScroll>`。

## Next

- 本任务 8 项验收已全绿，待用户验收/结案后，交回 [`20261226-0206-1233-kitpage-下拉上二楼能力`](26-0206-1233-kitpage-下拉上二楼能力.md) 把 `KitPage` 迁移到 `<MotionScroll>`。

## Process

### 1. 两条正交路线（A 类 Worklet 手势 + B 类纯 React Skyline 容器）

- **A 类（全部带 `worklet:*` UI 线程回调的手势与联动，本任务核心范围）**：Taro 4.3.3 编译表（`components.d.ts:497-504`）对 8 个 `GestureHandler` 属性定义全为空 `{}` 且漏掉 `worklet:*` 绑定。统一由 `scripts/plugin/native/` 原生运动原语层 + `src/motion-*` 细粒度出口封装**全部 8 种官方手势 + 滚动/抽屉 Worklet 联动**，去业务化命名为 `motion` 体系。
- **B 类（不带 `worklet:*` 的 Skyline 独占布局/转场容器：`ListView`、`GridView`、`StickyHeader`、`StickySection`、`ShareElement`、`OpenContainer`）**：Taro 4.3.3 已内置模板，但仅 Skyline 支持（如 `ListView.d.ts:13`）。规范约定：**不走 `scripts/plugin/native/` 原生桥**，后续封装一律沿用 `src/text/Span.tsx` 纯 React 双端分流模式（本任务只在文档中固化规范）。

### 2. 已核实的 5 条底层硬约束（执行时严禁踩坑）

1. **Taro 4.3.3 `base.wxml` 不扫库内 `dist/*.js`**：`@tarojs/vite-runner/dist/mini/native-support.js:90` 只扫描宿主 `*.[jt]sx`。`scripts/plugin/index.cjs` 必须通过 `ctx.modifyComponentConfig` 将 `manifest.cjs` 中的 `mptk-motion-*` 标签及其 `Set(['class', 'style', ...kebabProps, ...onEvents])` 注入 `componentConfig.thirdPartyComponents`。
2. **事件与插槽铁律**：React 单字驼峰事件（`onMove`/`onSettle`/`onThreshold`/`onViewport`/`onScroll`/`onReachbottom`/`onScale`/`onPress`）在 Taro `@tarojs/shared/dist/template.js:1002-1010` 中自动生成无冒号 `bind*`；原生组件内 `this.triggerEvent('move', detail)` 即可命中。具名插槽走 `options: { multipleSlots: true, styleIsolation: 'apply-shared' }`，Taro `<Slot name="xxx">` 已验证编译为直接子节点 `<view slot="xxx">`（`demo/dist/base.wxml:84-88`）。
3. **消费端 0 手工配置 + 按需 0 冗余体积**：
   - `onBuildStart` 检查宿主 `project.config.json` 并幂等写入 `setting.compileWorklet = true`（文件不存在或只读时 warn，不中断构建）。
   - `generateBundle` 仅在 JS chunk 实际包含某个 `mptk-motion-*` 标签字符串时，才 `this.emitFile({ type: 'asset', ... })` 吐出该组件四件套及 `shared/motion-core.js` 到 `mptk-native/`，并向 `app.json#usingComponents` 写入 `"/mptk-native/<name>/index"`。`asset` 产物不经 Terser 混淆，`'worklet'` 指令 100% 保留。
4. **Shadow 边界与 120fps 分层**：
   - 外部 `createSelectorQuery().select('#id')` 跨不出 Shadow Tree，因此 `mptk-motion-scroll` 内部闭环 `<scroll-view>`，通过 `scroll-to-top-token` 触发回顶并通过 `bindviewport` 上报视口高度；非滚动场景走独立的 `mptk-motion-track`。
   - UI 线程用 `this.applyAnimatedStyle` 120fps 直驱 `transform`/`opacity`；`threshold` 仅边沿触发 `runOnJS`；连续进度步进量化上报；WebView 或未开 `compileWorklet` 时由 `detectWorklet()` 安全判定后退回同组件 `touch` + CSS `transition`，复用同一份 `motion-core.js`。
5. **仓库门禁与细粒度出口（`AGENTS.md` + `scripts/check.mjs`）**：
   - `scripts/lib/dist-freshness.mjs` 的 `SOURCE_INPUTS` 必须纳入 `'scripts/plugin/native'`。
   - `package.json#exports` 与 `scripts/check.mjs#requiredExports` 同步登记：`./motion-track`、`./motion-scroll`、`./motion-scale`、`./motion-press`，并校验 `dist/plugin/native/` 四件套齐全。
   - 不擅改 `demo/src/pages/` 展示文案与 `demo/src/catalog.ts`。

### 3. 四大通用原语契约

| 细粒度出口 | 原生标签 | 封装的微信官方能力 | 核心属性（kebab ↔ camel） | 统一输出事件（单字名） | WebView 自动降级 |
| --- | --- | --- | --- | --- | --- |
| `mp-taro-kit/motion-track` | `mptk-motion-track` | `VerticalDrag` / `HorizontalDrag` / `Pan` | `axis`（`'y'\|'x'\|'xy'`）、`min`、`max`、`damping`（默认 `1`）、`snap-points`、`active-snap`、`thresholds`、`disabled` | `onMove`、`onThreshold`、`onSettle` | `touch` 真实 `delta` → `motion-core` → `translate3d` + CSS `transition` |
| `mp-taro-kit/motion-scroll` | `mptk-motion-scroll` | `ScrollView` + `VerticalDrag` 手势协商 + `worklet:onscrollupdate` | `scroll-y`、`bounces`、`show-scrollbar`、`lower-threshold`、`overscroll-top-max`、`overscroll-bottom-max`、`damping`（默认 `1`）、`snap-points`、`active-snap`、`thresholds`、`progress-max`、`scroll-to-top-token`、`scroll-duration` + 具名槽 `leading` / `overlay` | `onMove`、`onThreshold`、`onSettle`、`onScroll`、`onReachbottom`、`onViewport` | `<scroll-view>` 常规滚动；越界/展开态上推由 `touch` 接管驱动轨道 |
| `mp-taro-kit/motion-scale` | `mptk-motion-scale` | `ScaleGestureHandler` + `PanGestureHandler` | `min-scale`（默认 `1`）、`max-scale`（默认 `3`）、`double-tap-scale`、`disabled` | `onScale`、`onSettle` | 双指触点距离与中心点计算 `scale` / `translate3d` |
| `mp-taro-kit/motion-press` | `mptk-motion-press` | `Tap` / `DoubleTap` / `LongPress` / `ForcePress` | `press-scale`（默认 `0.96`）、`long-press-ms`（默认 `350`）、`enable-double-tap`、`enable-force`、`disabled` | `onPress`、`onDoublepress`、`onLongpress`、`onForcepress` | `touchstart/end/cancel` + 定时器 + CSS `transform: scale(...)` |

### 4. 验收核对清单

1. **零业务命名污染**：`scripts/plugin/native/` 与 `src/motion-*/` 内无 `pullDown` / `secondFloor` / `twoLevel` 业务词。
2. **四大原语全覆盖**：`motion-track` / `motion-scroll` / `motion-scale` / `motion-press` 四件套与细出口齐全，覆盖全部 8 种官方手势 + 滚动联动。
3. **消费方零负担**：插件自动补齐 `project.config.json` 的 `setting.compileWorklet: true`；宿主业务页零 `compileMode` / `behaviors` 改动。
4. **`base.wxml` 模板真落地**：引用原语时 `base.wxml` 确有对应 `tmpl_0_mptk-motion-*` 与完整属性/事件绑定。
5. **按需打包零冗余**：未引用的原语不进入宿主 `dist/mptk-native/` 与 `app.json#usingComponents`，`tests/tree-shaking.test.mjs` 通过。
6. **数学正反 100% 对称**：单测验证 `motion-core.js` / `src/utils/motion.ts` 任意正推与反退轨迹结果完全一致。
7. **WebView 无感降级**：在 `wx.worklet === undefined` 下四原语不抛错，正常发出同名同载荷事件。
8. **文档与全量门禁全绿**：`docs/README.md`、`overview.md`、`exports.md`、`skyline-rendering.md` 已同步；`pnpm run build`、`pnpm run guard`、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm test`、`koc-codelint` 全部 0 错误。

## Conclusion

四阶段全部落码并通过 8 项验收：

- `scripts/plugin/native/`（manifest + `shared/motion-core.js` + 四原语四件套）与 `src/motion-*/` 共 4 条细粒度出口（`/motion-track`、`/motion-scroll`、`/motion-scale`、`/motion-press`），`package.json#exports` 55 键；零业务命名污染。
- 消费端零负担：`demo/project.config.json:13` 由插件自动写入 `compileWorklet: true`；`demo/dist/base.wxml` 生成 4 个 `tmpl_0_mptk-motion-*` 模板及完整属性/事件绑定；未引用原语时 `demo/dist/app.json#usingComponents` 为空且 `demo/dist/mptk-native/` 不 emit。临时宿主副本验证引用后仅按需 emit 命中的两件套 + `shared/motion-core.js`，`'worklet'` 指令完整保留。
- 门禁实测：`pnpm run build`、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm test`（1039/1039）、`pnpm run guard`（892 产物）、`koc-codelint`（43 文件全过）0 错误。

可解锁 [`20261226-0206-1233-kitpage-下拉上二楼能力`](26-0206-1233-kitpage-下拉上二楼能力.md) 的 `<MotionScroll>` 迁移。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261229-1203-d858-skyline手势与worklet能力封装 --note "...". -->
- 2026-12-29 12:03:07 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created
- 2026-12-29 12:07:20 · claim · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · claimed → doing
- 2026-12-29 12:28:56 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 四阶段全部完成：motion 四原语与插件零负担通道落地，8 项验收全绿（1039 测试、guard、demo build:weapp、codelint），可交回下游 KitPage 迁移
