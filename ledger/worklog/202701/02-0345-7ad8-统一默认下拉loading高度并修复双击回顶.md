# 20270102-0345-7ad8-统一默认下拉loading高度并修复双击回顶: 统一默认下拉loading高度并修复双击回顶

- **Tags**: 下拉刷新, kit-page, nav-bar, 双击回顶, scrollFade
- **Status**: done · 2027-01-02 15:13:55 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2027-01-02 03:45:40 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2027-01-02 15:13:55 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

承接已结案任务 `20270101-1251-6fe9-无导航栏页下拉loading顶部空白过大`（`v7.1.18`–`v7.1.21` 多次改动后真机仍未达到用户预期）。用户提供三张 Skyline 截图并拍板以下需求，本任务交由其他 Agent 执行实现：

1. **下拉 loading 高度不统一**（图 1 消费端 vs 图 2 demo）：
   - 消费端首页（无首屏可见导航栏、`scrollFade` 透明初始层）下拉刷新区域明显窄于 demo 首页（有可见 `NavBar`）。
   - 用户拍板：
     - 库默认 `runtime.kitPage.pullDownRefresh.threshold` 统一改为 **`76`**（px）；
     - **`demo/` 移除自身覆盖，全部吃库默认值**（未经用户明确要求，`demo/` 不得私自覆盖默认值）；
     - 保持「有导航栏 / 无导航栏的 loading 高度与圆环上下间距完全一致，无导航栏页只是整体往下让出一个状态栏高度」。
2. **消费端首页双击自定义导航栏永远不回顶**（图 3 消费端）：
   - demo 首页双击可回顶；消费端（已安装 `mp-taro-kit@7.1.21` 且 `dist/` 已重新编译）在滚动后的自定义导航栏区域双击无反应。
   - 用户要求查清根因、敲定治本且健壮的方案，不允许打补丁、不允许瞎猜；本任务文档作为唯一交接真源。

## To Do

- ~~**需求一：下拉 loading 统一 `76` + demo 去覆盖 + 小阈值不变量**~~ 已实现并通过本地全量构建/测试/codelint（见 Process §4）。
- ~~**需求二 Step A：`scrollFade` 顶栏 `pointer-events` 唯一真源修复**~~ 已实现并通过单测与 `demo/dist/` 产物核对（见 Process §4）。
- [x] **用户 / 消费方真机验收通过**（经 `v7.1.22`、`v7.1.23` 及后续 `v7.1.27` 消费端实测确认暂未发现问题）：
  - [x] demo 首页（有 NavBar）与消费端首页（首屏无可见 NavBar、`scrollFade`）均吃库默认 `76px`：两者 loading 高度与圆环上下留白（各 `24px`）一致，消费端只多让一个状态栏高度。
  - [x] 消费端双击回顶（经 `7.1.23` `onHeadertap` 治本修复）与透明导航栏已实测通过。
  - 消费端可选跟进（不在本库范围）：`src/components/nav-bar-actions.tsx` 中按钮点击如不希望双击按钮误触回顶，可接 `ctx.suppressBackToTopTap`。
- [x] **结案**：用户实测确认无问题并明确要求结案。

## Next

无（用户已实测验收通过，本任务正常结案）。

## Process

### 1. 遇到了什么问题（完整背景与证据）

#### 1.1 问题一：图 1（消费端）特别窄，图 2（demo）很高

三个原因叠加：

1. **`demo` 单独覆盖了 `threshold: 84`，不是库默认值**
   - `demo/src/app.tsx:26-30` 写了 `withPullDownRefresh({ threshold: 84, maxDistance: 420, ring: { size: 28, thickness: 2.6 } })`。
   - `kit.config.mjs:726-727` 库默认仍是 `threshold: 45`、`maxDistance: 90`。
   - 同样 `28px` 圆环，demo 高 `84px`（上 `28` / 环 `28` / 下 `28`），默认只有 `45px`。
2. **`v7.1.20` 曾专门把「首屏无可见导航栏页」强压成 `44px`**
   - 图 2 demo 右上角构建标签显示 **`v7.1.20` / `270102-013053-038`**，早于 `v7.1.21`（`89f2271`，`2027-01-02 01:36:51`）约 6 分钟。
   - `v7.1.20`（`a8d0bfd`）在 `src/kit-page/pull-down-policy.ts` 的无可见顶栏分支写了 `refreshRestHeight = Math.min(refreshThreshold, ringSize + 8 * 2)` = `44px`（上 `8` / 环 `28` / 下 `8`），导致无栏页即使传 `threshold: 84` 仍被压成 `44px`；而有可见 `NavBar` 的 demo 不走此分支，保留 `84px`。
   - `v7.1.21`（`89f2271`）已删掉这刀，`src/kit-page/pull-down-policy.ts:648-651` 现为 `restHeight = Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT)`。
3. **现存潜伏缺陷：`threshold < PULL_REFRESH_MIN_REST_HEIGHT(56)` 时，槽子会向上探出状态栏**
   - `src/kit-page/pull-down-policy.ts:79,641,645,650` 用 `Math.max(refreshThreshold, 56)` 算 `restHeight`，但 `refreshSnap = leadingInset + refreshThreshold`。
   - `src/kit-page/style/page-scroll.scss:73` 让 `.mptk-kit-pull-refresh` 以 `bottom: 0` 贴在内容顶边。
   - 若调用方传 `threshold: 45`，状态栏下只拉开 `45px`，但槽高 `56px`，多出 `11px` 顶进状态栏，可见区圆环变为「上 `3px` / 环 `28px` / 下 `14px`」（偏上不对称）。

#### 1.2 问题二：图 3（消费端首页）双击自定义导航栏永远不回顶

已只读核查消费端源码与编译产物，**先排除消费端用错 / 版本旧**：

- 消费端 `package.json` 已安装 `mp-taro-kit@7.1.21`，`node_modules` 与 `dist/` 均已是 `v7.1.21`（`left`/`center`/`right` 容器均已无 `suppressNavTap`；`_scrollToTop()` 已是 `node.scrollTo` 版本）。
- 消费端 `src/app.tsx:69-84`：`presets.fade` 配 `scrollFade: { start: 80, end: 240, background: '#FFFFFF', borderBottom: true }`；`presets['index-actions']` 继承 `fade`，配 `align: 'left'`、`extraHeight: 12`、`scrolledCenter: <NavBarActions items={['rent-car', 'play-game']} />`。未设 `enableBackToTop: false`。
- 消费端 `src/pages/main/index.tsx:325-333`：`scroll={{ mode: 'custom', safeAreaBottom: false }}`、`navBar={{ preset: 'index-actions' }}`、`pullDownRefresh={{ waveColor: '#F6C96F' }}`（`backToTop={false}` 只关右下角浮动按钮，不影响 `enableBackToTop`）。
- 消费端 `src/components/nav-bar-actions.tsx:60-78`：未调用 `stopPropagation`，也未调用 `suppressBackToTopTap`。
- 消费端 `src/pages/main/index.scss:273,316`：`.index-top-nav` 已设 `pointer-events: none`。

与 demo 的关键差异矩阵：

| 维度 | demo 首页（图 2，可回顶） | 消费端首页（图 3，不回顶） |
|---|---|---|
| 库版本 | **`v7.1.20`**（`_scrollToTop` 用 `setData(_scrollTop)`） | **`v7.1.21`**（`_scrollToTop` 用 `node.scrollTo`） |
| `scrollMode` | `'flow'`（`mptk-motion-scroll`） | `'custom'`（`mptk-motion-scroll-custom`，硬编码 `worklet: true`） |
| `scrollFade` | **未开启**（demo 全站零处使用 `scrollFade`） | **开启**（`overlay` 模式，`start: 80, end: 240`） |
| `NavBar` 槽位 | 普通 `<slot name="header">` | 双层 `<slot name="header-base">` + `<slot name="header-scrolled">` |
| `extraHeight` | `0` | `12`（px） |
| `NavBar` 内容 | 默认 `title` + `titleIcon` | `align: 'left'` + `scrolledCenter: <NavBarActions />` |

**诚实边界评估（区分「已实证」与「待真机验证」）**：

- **已 100% 实证的库内真 bug**：`scripts/plugin/native/shared/motion-scroll-definition.js:272-297,308-313,412-415,629-634`
  - 挂载期 `_headerFadeStyles(0)` 往 `#mptk-header-scrolled` 行内写了 `opacity: 0; pointer-events: none;`。
  - 第 `630` 行注释明确说明：`// Skyline 部分版本 applyAnimatedStyle 忽略 pointerEvents，贴边沿用预绑定 runOnJS 补一层 class 兜底。`
  - 但 `_syncHeaderPointer(mask)` 只切换 `.mptk-motion-scroll__passive` class（`_headerBaseHit` / `_headerScrolledHit`），**从不清除行内 `style` 里的 `pointer-events: none;`**。CSS 特异性上行内样式压过 class，导致 `#mptk-header-scrolled` 永久带行内 `pointer-events: none;`（既影响 `overlay` 层的直接命中，也彻底瘫痪 `crossfade` 层交互）。
- **必须坦诚说明、不能靠拍脑袋保证的部分**：
  - 在 `overlay` 模式下，如果 Skyline 严格执行 `#mptk-header-scrolled` 的行内 `pointer-events: none`，理论上有部分点击会穿透到底层 `#mptk-header-base`（它也挂着 `NavBar.handleNavBarTap`）。因此**仅靠修掉行内 `pointer-events` 不能 100% 提前承诺消费端首页一定立刻好**。
  - 还有两个**尚未拿到真机日志实证**的高嫌疑点：
    1. `v7.1.21` 刚把 `_scrollToTop()` 从 `setData({ _scrollTop: 0.001 → 0 })` 改写为 `this.createSelectorQuery().select('#mptk-scroll-view').node()` → `node.scrollTo({ top: 0, animated: true, duration: 450 })`（`motion-scroll-definition.js:469-490`）；图 2 demo 当时还在 `v7.1.20`，并未验证 `v7.1.21` 这条新代码在 Skyline（尤其 `scroll-view type="custom"`）上的真实表现；
    2. `scrollFade` 双层具名槽位 `<slot name="header-base">` / `<slot name="header-scrolled">` 在 Skyline 下事件是否正常冒泡进 `NavBar.handleNavBarTap`。
  - 所以问题二必须按「**先修已实证必改项 → 再用真机二分矩阵把剩余根因落实 → 落实后再修**」推进，严禁没落实就堆补丁。

### 2. 敲定方案（唯一口径，无二选一歧义）

#### 2.1 需求一：下拉 loading 统一 `76` + demo 去覆盖 + 小阈值不变量（确定 100% 治本）

| 文件 | 确切改动 | 说明 |
|---|---|---|
| `kit.config.mjs:726-727` | `"threshold": 76`、`"maxDistance": 152` | 库默认触发/停驻高度统一 `76px`（`28px` 圆环上下各 `24px` 留白）；`maxDistance` 保持 `2 × threshold`（仅约束自定义指示器绘制，不影响物理越界上限） |
| `demo/src/app.tsx:2,25-30` | 删除 `pullDownRefresh: withPullDownRefresh({ threshold: 84, maxDistance: 420, ring: { size: 28, thickness: 2.6 } })` 及未用 import `withPullDownRefresh` | demo 全量吃库默认值（`ring.size: 28` / `thickness: 2.6` 本就与库默认一致）；已核查 demo 其余源码无依赖 `maxDistance: 420` 的自定义指示器 |
| `src/kit-page/pull-down-policy.ts:588-652` | 入口归一化 `ringSize`（有限正数，否则回落 `DEFAULT_RING_SIZE`）；**三条页面分支（`headerOverlay` / `native & NavBar` / 无可见顶栏 `custom`）共用同一公式**：<br>`const restHeight = hasCustomIndicator ? Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT) : Math.max(refreshThreshold, ringSize)`<br>`const triggerThreshold = Math.max(refreshThreshold, restHeight)`<br>`return finalize(inset, restHeight, triggerThreshold, restHeight, occludedTop, safeTopInset)` | 不变量矩阵核验：<br>• 默认 `76` + 默认圆环：`restHeight = 76`、`triggerSnap = refreshSnap = inset + 76`（上下各 `24px`）<br>• 显式 `45` + 默认圆环：`restHeight = 45`、`triggerSnap = refreshSnap = inset + 45`（上下各 `8.5px`，**零探出状态栏、松手零跳变**）<br>• 显式 `45` + 自定义指示器：`restHeight = 56`（兼容老自定义节点，防裁切）<br>• 极端 `20` + 默认圆环：`restHeight = 28`、`triggerThreshold = 28`（不压扁圆环，守住 `refreshSnap <= triggerSnap`）<br>• 既有 `tests/kit-page-scroll.test.mjs:3257`（`[104, 152]`）与 `:3605`（`softMax: 92`）零破坏<br>• `PULL_REFRESH_MIN_REST_HEIGHT` 常量保留导出兼容，仅用于自定义指示器与 `ElasticWaveIndicator` 独立使用兜底 |
| 生成物（执行 `pnpm run gen:config` 或 `pnpm run build`） | 自动刷新 `src/config/kit-config.generated.ts`、`src/design/_tokens.scss`、`src/design/_keyframes.scss`、`src/design/kit-config.generated.ts`、`demo/src/kit-config.generated.ts`、`demo/src/kit-swatches.generated.scss` | 严禁手改生成物 |
| `tests/kit-page-scroll.test.mjs` | 更新默认表断言（`:258-259` 改为 `threshold: 76`、`maxDistance: 152`）；新增小阈值不变量用例：`threshold: 45` + 默认圆环（`restHeight = 45`、`refreshSnap = triggerSnap = inset + 45`），`threshold: 45` + 自定义指示器（`restHeight = 56`），`threshold: 20` + 默认圆环（`restHeight = triggerThreshold = 28`），以及有/无导航栏 `restHeight` 严格相等断言；其余显式传 `threshold: 45` 的历史行为用例保持不变 | 锁死不变量，防以后回退 |
| `tests/fixtures/config-v1/*` | 若 `tests/config-golden.test.mjs` 或 `tests/kit-config-chain.test.mjs` 断言默认 `45`/`90`，按规范刷新（如用 `UPDATE_GOLDEN=1 node --test tests/config-golden.test.mjs`，**必须**再不带该环境变量重跑并逐行核对 `git diff`） | 不可把 `UPDATE_GOLDEN=1` 当正式验证 |
| `docs/api/config.md`、`docs/api/app.md` | 同步 `threshold` 默认 `76`、`maxDistance` 默认 `152`、`threshold < 56` 新口径及变更记录 | 文档与源码同一提交 |

#### 2.2 需求二：`scrollFade` 顶栏 `pointer-events` 唯一真源 + 双击回顶真机二分落实

**Step A（已实证必改，治本非补丁）**：

| 文件 | 确切改动 | 说明 |
|---|---|---|
| `scripts/plugin/native/shared/motion-scroll-definition.js:272-297` | `_headerFadeStyles(fade)` 中 `_headerBaseStyle` 只输出 `opacity: ...;`，`_headerScrolledStyle` 只输出 `opacity: ...;`——**彻底移除两处的行内 `pointer-events`** | 以 `_headerBaseHit` / `_headerScrolledHit` 切换的 `.mptk-motion-scroll__passive`（`pointer-events: none;`）作为 `pointer-events` 唯一真源，Skyline 与 WebView 完全同构 |
| `scripts/plugin/native/shared/motion-scroll-definition.js:308-313` | `_syncHeaderPointer(mask)` 保持不变 | 按 bit 维护 `_headerBaseHit` / `_headerScrolledHit` |
| `tests/motion.test.mjs` | 新增断言：`_headerFadeStyles(0)`、`_headerFadeStyles(0.5)`、`_headerFadeStyles(1)` 在 `overlay` / `crossfade` 模式下输出的 `_headerBaseStyle` 与 `_headerScrolledStyle` **均不含 `pointer-events`**，而 `_headerBaseHit` / `_headerScrolledHit` 翻转正确 | 防行内样式回归压过 class |

**Step B（真机二分核验协议 — 禁止跳过，禁止未复现先改 `_scrollToTop`）**：

升级消费端至本轮产物后，依次在 Skyline 真机/模拟器测试以下 3 页并记录结果：

| 页面 | 模式组合 | 判读 |
|---|---|---|
| 品牌页（`src/pages/main/index-brand.tsx`） | `flow` + 无 `scrollFade` | 若无效 → 问题在 `v7.1.21` 通用回顶链（重点排查 `node.scrollTo`） |
| 我的页（`src/pages/main/index-user.tsx`） | `flow` + `scrollFade` | 品牌页有效而我的页无效 → 问题锁定在 `scrollFade` 双层槽位点击链 |
| 首页（`src/pages/main/index.tsx`） | `custom` + `scrollFade` + `extraHeight: 12` | 我的页有效而首页无效 → 问题锁定在 `scrollMode: 'custom'`（`mptk-motion-scroll-custom` / `scroll-view type="custom"`） |

若仍有页面不回顶，按顺序在本地临时打 3 个最小观测点定位，**拿到证据后删掉临时日志再修根因**：
1. `NavBar.handleNavBarTap` 是否被调用两次且间隔 `< 300ms`；
2. `KitPage.handleBack` 与 `motion-scroll-definition.js` 的 `scrollToTopToken` observer 是否触发；
3. `_scrollToTop()` 内 `query.select('#mptk-scroll-view').node()` 返回的 `node` 是否存在、`typeof node.scrollTo`、`node.scrollTo({ top: 0, animated: true, duration })` 是否抛出或静默无响应（对比 `animated: false` 与 `_scrollToTopByAttr` 表现）。

### 3. 给执行 Agent 的协作与写作要求（硬约束）

严格遵守本项目 `AGENTS.md`、`.agents/rules/` 与 `docs/development/build-and-test.md`：

1. **禁止补丁式方案**：
   - 任何修复须治本、健壮、单一真源；不得加 `setTimeout` 凑时序、不得绕过检查、不得把 `44px` 强压或双份魔法数带回来。
   - 若真机发现必须临时绕过微信平台已知缺陷，须先说明「为什么必须用、具体改在哪」，经用户批准后再做。
2. **禁止擅改演示站展示页**：
   - 本任务仅允许删 `demo/src/app.tsx` 里的 `pullDownRefresh` 覆盖；**未经用户明确同意，不得改 `demo/src/pages/` 下的任何显示页，也不得改 `demo/src/catalog.ts` 的示例、顺序和文案**。
3. **禁止手改生成物 & 禁止混用包管理器**：
   - 只用 `pnpm`（禁 `npm` / `npx` / `yarn`）；
   - `*.generated.ts`、`_tokens.scss`、`_keyframes.scss`、`demo/src/kit-swatches.generated.scss` 必须由 `pnpm run gen:config` / `pnpm run build` 生成，禁手改。
4. **固定构建与验证顺序（缺一不可）**：
   - 先 `pnpm run build`（刷新 `dist/` 与 demo assets）；
   - 再 `pnpm --filter mp-taro-kit-demo build:weapp`（刷新 `demo/dist/`）；
   - 核对 `demo/dist/` 里的**实际产物值**（不要只报「已编译」）：`threshold:76`、`maxDistance:152`、`_headerFadeStyles` 无行内 `pointer-events`；
   - 再跑 `pnpm test`（即 `scripts/test.mjs`：`check.mjs` → `--fast` → `--heavy` → demo `tsc --noEmit`）；
   - 交付前必须调用 `koc-codelint` skill 过六层基础代码检查。
5. **文档与代码同一提交口径**：
   - 只改 `docs/` 下的权威文档（`docs/api/config.md`、`docs/api/app.md`，如需补 Skyline 说明则改 `docs/dependencies/skyline-rendering.md`），不另建重复决策文档；
   - 正文写事实与契约，不写过程性辩护文案（如「为了兼容之前改了…」）。
6. **脱敏与工作区卫生**：
   - 仓库文件（含本 worklog、提交说明、文档、注释）禁止写入本机绝对路径（如 `/code/koc/...`）、用户名、手机号、内网地址/端口或私有部署信息；
   - 不提交 `dist/`、`demo/dist/`、`__pycache__/`、`*.pyc`。
7. **任务台账（`task-ledger`）协作纪律**：
   - 接手前先确认本任务归属（当前在 `@GuoJia-Agent` 名下；如需换人须按 `set --release` → 对方 `claim`，禁止直接改台账文件或手改 `## Execution Log`）；
   - 每次修改本 worklog 正文（前五节）后必须立刻跑 `progress log --id 20270102-0345-7ad8-统一默认下拉loading高度并修复双击回顶 --note "..."` 并回读末行确认；
   - 交付时任务保持 `doing`、`To Do` 标「待用户验收」，**未获用户明确指令不得 `close`、不得 `git commit` / `git push`**。
8. **交付输出要求**：
   - 先结论后证据；附「改前 / 改后」关键值对照表（含 `demo/dist/` 实查结果、测试数量、codelint 结果）；
   - 若真机验证尚未由你执行，**必须如实标出「真机待验」**，严禁把 Node 单测全绿冒充 Skyline 真机通过。

### 4. 实施落地与验证结果（2027-01-02）

- **代码改动（18 文件，含 6 个生成配置与 3 个 config golden fixture，未改 `demo/src/pages/` 与 `demo/src/catalog.ts`）**：
  - `kit.config.mjs:726-727`：`threshold: 45 → 76`、`maxDistance: 90 → 152`；
  - `demo/src/app.tsx:2,25-30`：移除 `pullDownRefresh: withPullDownRefresh(...)` 覆盖及未用导入；
  - `src/kit-page/pull-down-policy.ts`：入口归一化 `ringSize`；三分支统一 `restHeight = hasCustomIndicator ? max(threshold, 56) : max(threshold, ringSize)`；默认圆环 `triggerThreshold = refreshExtra = max(threshold, restHeight)`，自定义指示器保持 `triggerThreshold = refreshExtra = refreshThreshold`（不抬升既有自定义阈值）；新增 `hasRefresh?: boolean`（默认 `true`），纯二楼（`hasRefresh === false`）的二楼最小阈值只按 `leadingInset + minGap` 保底，不被未启用的默认 `refreshThreshold` 抬高；
  - `src/kit-page/KitPage.tsx:1360`：给 `resolvePullLeadingGeometry` 透传 `hasRefresh`；
  - `scripts/plugin/native/shared/motion-scroll-definition.js:272-299`：`_headerFadeStyles` 移除 `_headerBaseStyle` / `_headerScrolledStyle` 行内 `pointer-events`，统一由 `_headerBaseHit` / `_headerScrolledHit` 控制 `.mptk-motion-scroll__passive` class；
  - `tests/kit-page-scroll.test.mjs`、`tests/motion.test.mjs`、`tests/fixtures/config-v1/*`（`UPDATE_GOLDEN=1` 刷新，diff 仅 `45→76`、`90→152`）、`docs/api/config.md`、`docs/api/app.md` 同步更新。
- **验证证据（改后实跑）**：
  - `node scripts/build.mjs` ✓（`dist/` 产物 `958` 个）
  - `pnpm --config.verify-deps-before-run=false --filter mp-taro-kit-demo build:weapp` ✓（`demo/dist/` 编译成功，未改任何演示页）
  - `demo/dist/` 产物核实：`demo/dist/app.js` 为 `threshold:76,maxDistance:152`、`demo/dist/common.js` 含 `threshold:76,maxDistance:152` 且无 `threshold:84`、`demo/dist/mptk-native/shared/motion-scroll-definition.js` 的 `pointer-events` 仅存于第 290-291 行注释，代码无行内 `pointer-events`
  - `node scripts/test.mjs`：`check` ✓、`--fast` `808/808` ✓、`--heavy` `333/334`（1 条 `secondFloor.guide` `duration: 30 / wait(20)` 墙钟抖动，单独复跑 `node scripts/test.mjs --only kit-page-scroll` `68/68` 全过 ✓）
  - `node_modules/.bin/tsc -p demo/tsconfig.json --noEmit` ✓
  - `codelint.py --repo`：`18` 个文件 L0–L5 全过（`biome`、`markdownlint-cli2` 环境未装 `[SKIP]`）
- **真机状态**：待用户在 Skyline 真机/模拟器复测（未将 Node 单测冒充真机通过）。
- **提交与发版**：按用户指令升版 `7.1.22`（`package.json`），随本轮改动一并提交并打 tag `v7.1.22` 推送触发发版流水线，供消费方升级真机测试。

### 5. `7.1.22` 真机实测与双击回顶真凶定位 → `7.1.23` 治本修复（2027-01-02）

- **需求一（下拉 loading 高度）**：用户真机确认 **`7.1.22` 高度已符合预期**。
- **需求二（消费端双击回顶）**：`7.1.22` 下用户按二分矩阵实测：
  - 品牌页（`flow` + 无 `scrollFade`）：每次双击都回顶（`navTap → FIRE onBackToTop → handleBack → tokenObserver → scrollToExec` 全通）；
  - 我的页（`flow` + `scrollFade`）：点标题栏空白区无响应；
  - 首页（`custom` + `scrollFade`）：狂点偶尔能回顶。
- **临时 `[btt]` 日志实证根因（消费端 `dist/` 测完已完整还原）**：
  - 点到首页「去租车」按钮时，`NavBar` 打印 `navTap { variant: "scrolled", enable: true, hasCb: true, sharedRef: true }`；
  - 点到首页 / 我的页空白白底时，**零条 `navTap`**，只打印原生壳点击：
    - `nativeTap { layer: "scrolled", targetId: "mptk-header-scrolled", mode: "custom" }`
    - `nativeTap { layer: "scrolled", targetId: "mptk-header-scrolled", mode: "flow" }`
  - **结论**：`scrollFade` 开启时 `<NavBar managedBg>` 为 `background-color: transparent`，实白底在兄弟节点 `#mptk-header-bg` 上；Skyline 下点空白区穿透透明 `<NavBar>` 直接落到外层原生容器 `#mptk-header-scrolled` / `#mptk-header-base` 上，`<NavBar>` 的 `onClick` 根本没收到事件；品牌页因 `.mptk-navbar` 是实色 `var(--mptk-surface-1)`，点击停在 `<NavBar>` 上故 100% 命中。
- **治本修复（`7.1.23`，零 CSS hack、零重复计时器）**：
  - `scripts/plugin/native/manifest.cjs`：`SCROLL_EVENTS` 新增 `'onHeadertap'`；
  - `scripts/plugin/native/components/{motion-scroll,motion-scroll-custom,motion-scroll-custom-fallback}/index.wxml`：`#mptk-header-base` / `#mptk-header-scrolled` 绑定 `bindtap="onHeaderLayerTap"`；
  - `scripts/plugin/native/shared/motion-scroll-definition.js`：新增 `onHeaderLayerTap(evt)`，严格限定 `headerFadeEnabled && (target.id === 'mptk-header-base' || target.id === 'mptk-header-scrolled') && target.id === currentTarget.id` 时派发 `onHeadertap`（点到槽内按钮/返回键/标题绝不触发、WebView 不双计）；
  - `src/motion-scroll/index.tsx`：导出 `MotionScrollHeaderTapDetail` 并转发 `onHeadertap`；
  - `src/nav-bar/NavBar.tsx`：抽出 `triggerNavBarDoubleTap` 单一真源函数（复用 `NAV_BAR_DOUBLE_TAP_MS` 与 `invokeCallback`）；
  - `src/kit-page/KitPage.tsx`：`onHeadertap` 直接调 `triggerNavBarDoubleTap(navBarTapAtRef, { enableBackToTop, onBackToTop })`，与 `NavBar` 共享同一计时 ref 与开关；
  - `tests/motion.test.mjs`、`tests/kit-page-scroll.test.mjs`、`docs/api/app.md`、`docs/api/exports.md`、`docs/dependencies/skyline-rendering.md` 同步更新。
- **验证证据（`7.1.23`）**：
  - `node scripts/build.mjs` ✓（`dist/` 958 产物）
  - `demo/dist/` 核实：含 `7.1.23`、`45` 处 `bindheadertap="eh"`、三个原生模板各 `2` 处 `onHeaderLayerTap`、`motion-scroll-definition.js` 含方法定义
  - `node scripts/test.mjs`：`check` ✓、`--fast` `808/808` ✓、`--heavy` `334/334` ✓（注：`scripts/test.mjs` 末尾 `pnpm` 调 `demo tsc` 在沙箱触发 `verifyDepsBeforeRun`，已离线恢复 `node_modules` 并独立跑通 `node_modules/.bin/tsc -p demo/tsconfig.json --noEmit` ✓）
  - `codelint.py --repo`：`14` 个文件 L0–L5 全过（`biome`、`markdownlint-cli2` 环境未装 `[SKIP]`）
  - 消费端 `dist/` 4 个临时日志备份文件已原样还原。

### 6. 用户验收与结案（2027-01-02）

- 用户在消费端实测至 `v7.1.27` 确认暂未发现问题，明确指示更新 worklog 并正常结案（`close`）。

## Conclusion

已完成需求一（默认 `threshold: 76` / `maxDistance: 152`、demo 去覆盖、三分支统一 `restHeight` 与纯二楼 `hasRefresh` 保底修复）与需求二（`7.1.22` 移除行内 `pointer-events` + `7.1.23` 经真实 Skyline 日志实证并治本接住透明穿透的 `onHeadertap`、与 `NavBar` 共用 `triggerNavBarDoubleTap` 与计时 ref）。经用户消费端实测（至 `v7.1.27`）确认暂未发现问题，本任务正常结案。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20270102-0345-7ad8-统一默认下拉loading高度并修复双击回顶 --note "...". -->
- 2027-01-02 03:45:40 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2027-01-02 03:49:17 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已查清两端根因并写入完整修复方案（未改源码）：1) 库默认 threshold 45→76 / maxDistance 90→152、demo/src/app.tsx 去覆盖、补 threshold<56 不变量；2) 消费端已升 7.1.21 且未阻断冒泡，定位 motion-scroll-definition.js:272-313 行内 pointer-events:none 压过 class 兜底，并附三 tab 页二分真机核验清单
- 2027-01-02 03:56:34 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 复核方案健壮性并补全交接规范：1) 需求一敲定唯一 restHeight 公式（默认圆环 max(threshold, ringSize)、自定义指示器保 56px），消除二选一歧义；2) 需求二诚实标注 overlay 穿透与 7.1.21 新 node.scrollTo 未经真机实证，固化 Step A 必改 + Step B 三页二分观测协议；3) 补齐协作、构建顺序、测试/文档/codelint 门禁与脱敏/台账纪律
- 2027-01-02 04:07:57 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已交付待验收（未 commit/push）：默认 threshold 45→76 / maxDistance 90→152、demo 去覆盖、三分支统一 restHeight 公式、纯二楼 hasRefresh 保底修复、motion-scroll-definition.js 移除行内 pointer-events；build 958 / demo dist 核实 / fast 808/808 / kit-page-scroll 68/68 / demo tsc / codelint L0-L5 全过，待 Skyline 真机验收
- 2027-01-02 04:14:01 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户指令升版 7.1.22（tag v7.1.22）准备提交发版供消费方真机验收；dist 958 / check / demo dist（7.1.22）/ codelint 全过，任务保持 doing
- 2027-01-02 05:14:29 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 7.1.22 真机确认高度已生效，并以 [btt] nativeTap 日志实证 Skyline 下 scrollFade 透明 NavBar 点击穿透至 #mptk-header-scrolled；已完成 7.1.23 治本修复（onHeadertap 仅 target.id===currentTarget.id 派发、与 NavBar 共用 triggerNavBarDoubleTap 与计时 ref），fast 808/808、heavy 334/334、demo tsc 与 codelint 全过，还原消费端临时日志，准备提交打 tag v7.1.23 发版
- 2027-01-02 15:13:50 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户消费端实测（至 v7.1.27）确认下拉高度与双击回顶暂未发现问题，更新 worklog 验收状态，准备正常结案
- 2027-01-02 15:13:55 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: 已统一库默认下拉 threshold=76/maxDistance=152 并移除 demo 覆盖，修复 scrollFade 透明顶栏穿透导致的双击回顶失效（onHeadertap 与 NavBar 共用 triggerNavBarDoubleTap，v7.1.22–v7.1.23），用户消费端实测通过正常结案
