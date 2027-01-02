# 20270102-0345-7ad8-统一默认下拉loading高度并修复双击回顶: 统一默认下拉loading高度并修复双击回顶

- **Tags**: 下拉刷新, kit-page, nav-bar, 双击回顶, scrollFade
- **Status**: doing · 2027-01-02 03:49:17 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2027-01-02 03:45:40 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

承接已结案任务 `20270101-1251-6fe9-无导航栏页下拉loading顶部空白过大`（`v7.1.18`–`v7.1.21` 连续改动后真机仍不符合预期）。用户提供三张 Skyline 截图并拍板本次范围：

1. **下拉 loading 高度不统一**：消费端（无首屏可见导航栏、`scrollFade` 透明初始层）下拉刷新区域明显窄于 demo（有可见 `NavBar`）。用户决定：
   - 库默认 `pullDownRefresh.threshold` 统一改为 **`76`**（px）；
   - **`demo/` 移除自身覆盖，全部吃库默认值**（未特别强调时 demo 不得私自覆盖默认值）；
   - 保持「有导航栏 / 无导航栏的 loading 高度与圆环上下间距完全一致，无导航栏页只是整体往下让出状态栏高度」。
2. **消费端首页双击自定义导航栏永远不回顶**：demo 首页双击可回顶，但消费端（已安装 `mp-taro-kit@7.1.21` 并重新编译）在滚动后的自定义导航栏区域双击无反应。要求排查根因并敲定完整治本方案（本轮仅建任务与定方案，不改业务/库代码）。

## To Do

- [ ] **需求一（下拉 loading 高度统一到 `76` + 移除 demo 覆盖）**
  - [ ] 修改 `kit.config.mjs`：`runtime.kitPage.pullDownRefresh.threshold` `45 → 76`，`maxDistance` `90 → 152`（保持 `2 × threshold` 比例；确认是否需同步调整自定义指示器默认上限）
  - [ ] 跑 `pnpm run gen:config` 重新生成配置产物（禁止手改 `*.generated.ts` / `_tokens.scss` / `_keyframes.scss`）
  - [ ] 修改 `demo/src/app.tsx`：移除 `pullDownRefresh: withPullDownRefresh({ threshold: 84, maxDistance: 420, ring: { size: 28, thickness: 2.6 } })` 覆盖（`ring.size: 28` / `thickness: 2.6` 已与库默认完全一致），移除未用 import `withPullDownRefresh`
  - [ ] 修正 `threshold < 56` 的兜底不变量（防止业务显式传 `threshold: 45` 时圆环槽 `56px` 向上探出状态栏 `11px`，详见 Process §3.1）
  - [ ] 同步更新 `tests/kit-page-scroll.test.mjs`、`tests/fixtures/config-v1/*`（经 `UPDATE_GOLDEN=1` 如适用）与相关文档（`docs/api/config.md`、`docs/api/app.md`）
- [ ] **需求二（修复 `scrollFade` + Skyline 下 `#mptk-header-scrolled` 行内 `pointer-events: none` 锁定 bug + 双击回顶链路真机核验）**
  - [ ] 修改 `scripts/plugin/native/shared/motion-scroll-definition.js`：去掉 `_headerFadeStyles` 往 `_headerBaseStyle` / `_headerScrolledStyle` 写死的行内 `pointer-events: none/auto`，统一以 `.mptk-motion-scroll__passive` class（`_headerBaseHit` / `_headerScrolledHit`）作为 `pointer-events` 唯一真源（详见 Process §3.2）
  - [ ] 在 `demo/` 或定向用例覆盖 `scrollFade` + `scrollMode: 'custom'` + `NavBar` 双击回顶场景（注意：未获用户同意前不得擅改 `demo/src/pages/` 与 `demo/src/catalog.ts`，如需临时验证请先征得同意或用单测 + 消费端真机验证）
  - [ ] 消费端对照排查矩阵真机核验（详见 Process §2.2 与 §3.2）：确认 `handleNavBarTap` 触发、确认 `scrollToTopToken` observer 触发、确认 `scroll-view type="custom"` 下 `node.scrollTo({ top: 0, animated: true, duration })` 是否真实滚动
- [ ] **收口验收（交付阶段必跑）**
  - [ ] `pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp`（顺序固定），核对 `demo/dist/` 中 `threshold:76` / `maxDistance:152` 及 `motion-scroll-definition.js` 改动实际落入产物
  - [ ] 跑 `node scripts/test.mjs --fast`、`--heavy`、`codelint` 检查
  - [ ] 消费端建议跟进（不在本库范围）：检查 `src/components/nav-bar-actions.tsx` 中 `onItemClick` 是否需接入 `ctx.suppressBackToTopTap`，避免修复点击穿透后双击快捷按钮本身误触回顶

## Next

实施 Agent 按以下顺序开工（动手前确认工作区干净）：
1. 改 `kit.config.mjs:726-727`（`threshold: 76`、`maxDistance: 152`）并执行 `pnpm run gen:config`；
2. 改 `demo/src/app.tsx:2,25-30`（删除 `withPullDownRefresh` 覆盖与未用导入）；
3. 改 `src/kit-page/pull-down-policy.ts:639-652`（落实 `threshold < PULL_REFRESH_MIN_REST_HEIGHT` 的不变量，保证槽高不越出 `leadingInset`）；
4. 改 `scripts/plugin/native/shared/motion-scroll-definition.js:272-297,308-313`（移除 `_headerBaseStyle` / `_headerScrolledStyle` 行内 `pointer-events`，统一由 `_headerBaseHit` / `_headerScrolledHit` 控制 `.mptk-motion-scroll__passive` class）；
5. 更新测试（`tests/kit-page-scroll.test.mjs`、`tests/motion.test.mjs`、必要时重生成 config fixture）与文档（`docs/api/config.md`、`docs/api/app.md`），先 `pnpm run build` 再 `pnpm --filter mp-taro-kit-demo build:weapp`，核对 `demo/dist/` 实际值并在真机验证 `scrollFade` + `scrollMode: 'custom'` 双击回顶。

## Process

### 1. 问题一（下拉 loading 高度不一致）完整根因

已核对本库源码、git 历史与截图标签，三个原因叠加导致「图 1 特别窄、图 2 很宽」：

1. **`demo` 私自覆盖了 `threshold: 84`，不是库默认值**
   - `demo/src/app.tsx:26-30`：`withPullDownRefresh({ threshold: 84, maxDistance: 420, ring: { size: 28, thickness: 2.6 } })`。
   - `kit.config.mjs:726-727`：库默认值仍是 `threshold: 45`、`maxDistance: 90`。
   - 所以同样 `28px` 圆环下，demo 可见区高 `84px`（上 `28` / 环 `28` / 下 `28`），消费端默认只有 `45px`。
2. **`v7.1.20` 曾专门给「首屏无可见导航栏页」写死收紧到 `44px`（截图里 demo 标签正是 `v7.1.20` / `270102-013053-038`，早于 `v7.1.21` 提交 `89f2271` 约 6 分钟）**
   - `v7.1.20`（`a8d0bfd`）在 `src/kit-page/pull-down-policy.ts` 的无可见顶栏分支写了 `refreshRestHeight = Math.min(refreshThreshold, ringSize + 8 * 2)` = `44px`（上 `8` / 环 `28` / 下 `8`）。
   - 该分支导致即使消费端传了更大 `threshold`，无栏页仍被压成 `44px`，而有可见 `NavBar` 的 demo 不走此分支，保留 `84px`。
   - `v7.1.21`（`89f2271`）已删掉 `44px` 强压逻辑，现行 `pull-down-policy.ts:648-651` 统一返回 `restHeight = Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT)`。
3. **现存潜伏 bug：当 `threshold < PULL_REFRESH_MIN_REST_HEIGHT(56)`（如旧默认 `45`）时，槽子向上探出状态栏 `11px`**
   - `src/kit-page/pull-down-policy.ts:79,641,645,650`：`restHeight = max(threshold, 56)`，但 `refreshSnap = leadingInset + threshold`。
   - `src/kit-page/style/page-scroll.scss:73`：`.mptk-kit-pull-refresh` 以 `bottom: 0` 贴在内容顶边。
   - 若 `threshold = 45`，状态栏下只露出 `45px`，而槽高 `56px`，多出的 `11px` 会插入状态栏区域，圆环在可见区变为「上 `3px` / 环 `28px` / 下 `14px`」，视觉偏上不对称。
   - **改为 `threshold: 76` 后**：`76 > 56`，默认态下圆环上下各 `24px`（`(76 - 28) / 2 = 24px`），严格居中且不会越出状态栏；同时仍需修复 `threshold < 56` 的通用不变量，防止消费方主动调低阈值时再次出现顶出状态栏。

### 2. 问题二（消费端双击自定义导航栏不回顶）排查证据

已只读核查消费端代码与编译产物（`package.json` 已安装 `mp-taro-kit@7.1.21`，`node_modules` 与 `dist/` 均已包含 `v7.1.21` 的 `NavBar.js`、`KitPage.js`、`motion-scroll-definition.js`）：

#### 2.1 已排除项（消费端并未用错）

- 消费端 `package.json`：`mp-taro-kit: "7.1.21"`；`dist/` 构建产物已含 `v7.1.21` 改动（`left`/`center`/`right` 槽位容器均无 `suppressNavTap`，`_scrollToTop()` 已走 `node.scrollTo`）。
- 消费端 `src/app.tsx:69-84`：`presets.fade` 配 `scrollFade: { start: 80, end: 240, background: '#FFFFFF', borderBottom: true }`；`presets['index-actions']` 继承 `fade`，配 `align: 'left'`、`extraHeight: 12`、`scrolledCenter: <NavBarActions items={['rent-car', 'play-game']} />`。未传 `enableBackToTop: false`。
- 消费端 `src/pages/main/index.tsx:325-333`：`scroll={{ mode: 'custom', safeAreaBottom: false }}`、`navBar={{ preset: 'index-actions' }}`、`pullDownRefresh={{ waveColor: '#F6C96F' }}`（`backToTop={false}` 只关右下角浮动按钮，不影响 `enableBackToTop`）。
- 消费端 `src/components/nav-bar-actions.tsx:60-78`：未调用 `stopPropagation`，也未调用 `suppressBackToTopTap`。
- 消费端 `src/pages/main/index.scss:273,316`：`.index-top-nav` 已设 `pointer-events: none`，不会遮挡导航栏点击。

#### 2.2 与 demo 的结构差异 & 已定位的真实 bug

| 维度 | demo 首页（双击生效） | 消费端首页（双击无效） |
|---|---|---|
| `scrollMode` | `'flow'`（`mptk-motion-scroll`） | `'custom'`（`mptk-motion-scroll-custom`，硬编码 `worklet: true`） |
| `scrollFade` | **未开启**（demo 全站零处使用 `scrollFade`） | **开启**（`start: 80, end: 240`） |
| `NavBar` 槽位 | 普通 `<slot name="header">` | 双层 `<slot name="header-base">` + `<slot name="header-scrolled">` |
| `extraHeight` | `0` | `12`（px） |
| `NavBar` 内容 | 默认 `title` + `titleIcon` | `align: 'left'` + `scrolledCenter: <NavBarActions />` |

**已实证的库内真实 bug：`scripts/plugin/native/shared/motion-scroll-definition.js` 行内 `pointer-events: none` 从未清除**

- 挂载期（`_applyConfig` → `_headerFadeStyles(0)`，`motion-scroll-definition.js:272-297,412-415`）往 WXML 行内写入：
  - `_headerScrolledStyle: 'opacity: 0; pointer-events: none;'`
  - `_headerScrolledHit: false`
- 滚动期间（`onScrollUpdateWorklet`，`motion-scroll-definition.js:629-634`）：
  - 代码注释已自述：`// Skyline 部分版本 applyAnimatedStyle 忽略 pointerEvents，贴边沿用预绑定 runOnJS 补一层 class 兜底。`
  - 但 `_syncHeaderPointer(mask)`（`motion-scroll-definition.js:308-313`）**只更新 `_headerBaseHit` / `_headerScrolledHit` 去切 class `.mptk-motion-scroll__passive`，从未清除 `_headerScrolledStyle` 里的行内 `pointer-events: none;`**。
- CSS 特异性上行内样式压过 class 选择器，且在忽略 `applyAnimatedStyle.pointerEvents` 的 Skyline 版本下，`#mptk-header-scrolled` 的 `opacity` 被动画拉到 `1`（视觉可见），但**行内 `pointer-events: none` 永久残留**。
- 此外，demo 中**没有任何页面使用 `scrollFade` 或同时组合 `scrollMode: 'custom' + scrollFade`**，因此该组合（含 `mptk-motion-scroll-custom` 内 `scroll-view type="custom"` 的 `node.scrollTo({ top: 0, animated: true, duration })` 行为）此前从未在 demo 侧被端到端验证。

**需在实现阶段一并真机定位的次级嫌疑（不凭空猜测）**：

1. 修完行内 `pointer-events` 后，若消费端首页仍不回顶，立刻对比消费端另外两个 tab 页定位层级：
   - 品牌页（`src/pages/main/index-brand.tsx`）：`flow` + 无 `scrollFade` → 若生效，排除 `NavBar` 本身和基础点击链；
   - 我的页（`src/pages/main/index-user.tsx`）：`flow` + `scrollFade` → 若生效而首页不生效，锁定在 `scrollMode: 'custom'`（`mptk-motion-scroll-custom` / `scroll-view type="custom"` 的 `node.scrollTo` 行为）；
   - 若我的页也不生效，锁定在 `scrollFade` 双层 `header-base`/`header-scrolled` 槽位点击链路（`handleNavBarTap` 是否进入 / `setScrollTopToken` 是否触发 / `scrollToTopToken` observer 是否触发）。
2. 检查 Skyline 下 `scroll-view type="custom"` 对 `node.scrollTo({ top: 0, animated: true, duration })`（`motion-scroll-definition.js:479-485`）的实测表现：若 `animated: true` 或 `duration` 参数在 `custom` 模式静默无效，再按真机实证决定修复方式（严禁未复现先改 fallback）。
3. 消费端 `src/pages/main/index.tsx` 之外的 `src/components/nav-bar-actions.tsx:74` 若后续发现双击按钮本身误触回顶，由消费端接 `ctx.suppressBackToTopTap` 排除（属消费端优化，不阻塞本库修复）。

### 3. 敲定修复方案

#### 3.1 下拉 loading 高度统一（`76px`）+ demo 去覆盖 + 小阈值不变量

| 文件 | 改动 | 说明 |
|---|---|---|
| `kit.config.mjs:726-727` | `"threshold": 76`、`"maxDistance": 152` | 库默认触发与停驻高度统一 `76px`（`28px` 圆环上下各 `24px` 留白）；`maxDistance` 维持 `2 × threshold`（仅约束自定义指示器绘制） |
| 生成物（执行 `pnpm run gen:config`） | 自动刷新 `src/config/kit-config.generated.ts`、`src/design/*`、`demo/src/kit-config.generated.ts` 等 | 严禁手改生成物 |
| `demo/src/app.tsx:2,25-30` | 移除 `pullDownRefresh: withPullDownRefresh(...)` 及未用导入 `withPullDownRefresh` | demo 全量吃库默认值（`threshold: 76`、`maxDistance: 152`、`ring: { size: 28, thickness: 2.6 }`）；确认 demo 中无其它依赖 `maxDistance: 420` 的自定义指示器页面 |
| `src/kit-page/pull-down-policy.ts:639-652` | 保持 `safeTop` 只改 `leadingInset`、不压低 `restHeight`；针对 `refreshThreshold < PULL_REFRESH_MIN_REST_HEIGHT` 的边界：把 `refreshSnap` 与 `restHeight` 对齐（`refreshExtra = restHeight`，即停驻时不让 `56px` 槽高向上探出 `leadingInset`），并确保 `triggerSnap` 仍按 `leadingInset + refreshThreshold` 或同步不低于 `refreshSnap`（若选择不抬触发点，则在 `refreshThreshold < 56` 分支改让 `restHeight = refreshThreshold` 以保持 `refreshSnap === triggerSnap === leadingInset + refreshThreshold` 且圆环严格居中） | **推荐口径**：`restHeight = Math.max(refreshThreshold, PULL_REFRESH_MIN_REST_HEIGHT)` 不变、`refreshSnap = leadingInset + restHeight`（或明确只改 `restHeight`）；实施前在 `tests/kit-page-scroll.test.mjs` 核对现有 `threshold: 45` 用例预期（如 `line 3257` `thresholds: [104, 152]` 与 `line 3605` `softMax: 92` 锁的是触发点，**建议让 `triggerThreshold = refreshThreshold`、若要零越出状态栏则优先核对是否让 `restHeight` 在默认圆环时严格 `<= refreshThreshold`，避免触发后往下多弹 11px**；在 `threshold: 76` 下两者完全相等：`restHeight = triggerThreshold = 76`）。实施时须二选一并写清断言注释，禁止混用 |
| `tests/kit-page-scroll.test.mjs` | 更新默认表断言（`:258-259` `threshold: 76, maxDistance: 152`）；核对其余硬编码 `threshold: 45` 的行为测试保持显式传参 | 只改默认表断言与新不变量测试，避免无意义改动无关历史用例 |
| `tests/fixtures/config-v1/*` | 若 config golden/fixture 校验默认表，按项目既有脚本刷新 | 检查 `scripts/test.mjs --heavy` 结果 |
| `docs/api/config.md`、`docs/api/app.md` | 同步默认值 `76` / `152` 及 `threshold < 56` 边界说明 | 文档与源码同一提交 |

#### 3.2 修复 `scrollFade` 顶栏 `pointer-events` 唯一真源

| 文件 | 改动 | 说明 |
|---|---|---|
| `scripts/plugin/native/shared/motion-scroll-definition.js:272-297` | `_headerFadeStyles(fade)` 中 `_headerBaseStyle` 只写 `opacity: ...;`，`_headerScrolledStyle` 只写 `opacity: ...;`——**移除两处的行内 `pointer-events: ...`** | 统一以 `_headerBaseHit` / `_headerScrolledHit` 控制的 `.mptk-motion-scroll__passive`（`pointer-events: none;`）作为唯一真源，Skyline 与 WebView 行为一致，彻底消除行内样式压过 class 的永久不可点 bug |
| `scripts/plugin/native/shared/motion-scroll-definition.js:308-313` | `_syncHeaderPointer(mask)` 保持按 bit 切换 `_headerBaseHit` / `_headerScrolledHit` | 如后续在某版本 Skyline 验证 `class` 切换仍不足，再基于实测日志追加排查；不盲加补丁 |
| `tests/motion.test.mjs` | 补断言：`_headerFadeStyles(0)` 与 `_headerFadeStyles(1)` 输出的 `_headerBaseStyle` / `_headerScrolledStyle` 不含 `pointer-events`；`_headerBaseHit` / `_headerScrolledHit` 在 `overlay` / `crossfade` 模式下正确翻转 | 锁死唯一真源，防回退 |

#### 3.3 验收清单（交接必过）

1. **构建与产物核对**：先 `pnpm run build`，再 `pnpm --filter mp-taro-kit-demo build:weapp`；核实 `demo/dist/` 中生效值为 `threshold: 76`、`maxDistance: 152`，且 `demo/dist/mptk-native/shared/motion-scroll-definition.js` 中 `_headerFadeStyles` 已无行内 `pointer-events`。
2. **测试与检查**：`node scripts/test.mjs --fast`、`node scripts/test.mjs --heavy`（含 `check.mjs` 与 demo `tsc`）全绿，`codelint` 全过。
3. **真机 / 模拟器验收**：
   - demo 首页（有 NavBar）与消费端首页（首屏无可见 NavBar、`scrollFade`）均吃库默认 `76px`：两者 loading 高度与圆环上下间距（各 `24px`）视觉完全一致，消费端只是整体往下让出一个状态栏高度。
   - 消费端分别在首页（`custom` + `scrollFade`）、我的页（`flow` + `scrollFade`）、品牌页（`flow` + 无 `scrollFade`）双击导航栏空白区确认均能带动画回顶；若首页仍异常，按 §2.2 的二分矩阵记录命中的确切环节（点击未进 `handleNavBarTap` / `scrollToTopToken` 未触发 / `node.scrollTo` 无响应）再继续处理。

## Conclusion

已完成问题定性、消费端源码与编译产物核查，并敲定完整修复方案（待交接实施，本轮未改任何源码与配置）。

- 问题一：demo 单独覆盖了 `threshold: 84`（库默认 `45`），且 `v7.1.20` 曾对无栏页强压 `44px`（`v7.1.21` 已移除）；统一库默认为 `76`（`maxDistance: 152`）并去掉 demo 覆盖、补齐 `threshold < 56` 不变量即可彻底对齐。
- 问题二：消费端已装 `mp-taro-kit@7.1.21` 且未阻断冒泡，排查出库内 `motion-scroll-definition.js` 的 `_headerFadeStyles` 在行内写死 `pointer-events: none` 而 `_syncHeaderPointer` 只切 class 从未清行内样式（demo 零 `scrollFade` 页面故未暴露）；同时列出 `scrollMode: 'custom'` 下 `node.scrollTo` 与消费端三个 tab 页的二分核验步骤，确保治本不瞎猜。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20270102-0345-7ad8-统一默认下拉loading高度并修复双击回顶 --note "...". -->
- 2027-01-02 03:45:40 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2027-01-02 03:49:17 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已查清两端根因并写入完整修复方案（未改源码）：1) 库默认 threshold 45→76 / maxDistance 90→152、demo/src/app.tsx 去覆盖、补 threshold<56 不变量；2) 消费端已升 7.1.21 且未阻断冒泡，定位 motion-scroll-definition.js:272-313 行内 pointer-events:none 压过 class 兜底，并附三 tab 页二分真机核验清单
