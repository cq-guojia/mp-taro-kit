# 20270101-1251-6fe9-无导航栏页下拉loading顶部空白过大: 无导航栏页下拉loading顶部空白过大

- **Tags**: 下拉刷新, kit-page, 安全区, 二楼
- **Status**: doing · 2027-01-01 14:29:27 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2027-01-01 12:51:16 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户收到消费端（神州车友会小程序）反馈并附截图：无导航栏（未传 kit NavBar、自定义导航）的页面在**下拉 loading 转圈期间**，顶部露出一大片空白，从屏幕顶一直空到胶囊行以下，视觉上像把「状态栏 + 导航栏」整条都让了出来。用户记忆中原来没让这么多，要求查清口径何时被改、是否消费端自己改的，并给出修正方向。

用户原话（2027-01-01 会话）：「当它没有头……我们默认是把导航栏和状态栏都让出来的，对吧？……我觉得不应该把导航栏也让出来，应该只让状态栏。因为 loading 本来就有一定的高度，只让状态栏就够了……导致上面特别白、特别大一片。」

## To Do

- ~~【回审待修 · Bug 1 / Bug 2 / 测试与格式】~~ 已完成（详见 Process §7）。
- ~~【新增需求】导航栏双击回顶（自定义 + 原生导航栏、可关、插槽、不新增文件）~~ 已完成并过门禁（详见 Process §7）。
- 【真机验收】待用户真机验收下拉几何与导航栏双击回顶（含原生导航栏 `enable-back-to-top` 在 WebView / Skyline 的实际表现）。
- 【提交范围提醒】`git status` 中混有 3 个非本任务改动（`src/divider/Divider.tsx`、`src/divider/style/index.scss`、`docs/api/divider.md`），提交本任务时勿混入同一 commit。
- 【待用户指令提交】未 commit；用户指令提交时再 `commit` + `push`（不自动 pull / rebase）。

## Next

- 待用户真机验收，确认无误后按用户指令提交（剥离无关 `divider` 改动，不自动 pull / rebase）。

## Process

### 1. 现状口径与 `6fc852d`（7.1.10）动机复核（已读源码与 git 实证）

- `src/kit-page/KitPage.tsx:1309-1315`：
  `leadingSafeTop = headerOverlay ? topAreaHeight : (isCustomNavigation ? Math.max(0, safeArea.statusBar - topAreaHeight) : 0)`；
  `effectiveRefreshSnap = leadingSafeTop + refreshThreshold`。
- `src/utils/safe-area.ts:32-36`：`safeArea.statusBar` 是纯状态栏高度；`safeArea.top`（状态栏+导航栏）只在有 `NavBar` 的首帧兜底参与（`KitPage.tsx:1305-1306`），无导航栏页面用不到。**代码只让了状态栏，未让导航栏**。
- `git show 6fc852d` 与 `tests/kit-page-scroll.test.mjs:3125-3240` 证实 `leadingSafeTop` 治的是**自定义导航栏下圆环/箭头撞进状态栏/灵动岛**以及单层画布/二楼安全区坐标系不一致问题：
  - `6fc852d` 将 4 处统一锚定到 `leadingSafeTop`：`effectiveRefreshSnap`（1315）、`secondFloorPreviewStart`（1356）、`PullRefreshSlot` `insetTop`（1978）、`twoLevelThreshold`（1990）。
  - **测试硬契约**：`rawDy <= statusBar` 时 `localDy = 0`、不显现圆环且不早于状态栏触发二楼预览；`rawDy > 0` 时反转波浪外形已存在（不闪现）。
  - **结论：不能简单把 `leadingSafeTop` 改回 `0`（原候选方案 A），那会直接把 7.1.10 修复的「圆环顶进状态栏/灵动岛」老 bug 放回来。**
- 视觉上「像让了导航栏、特别白一片」的真实原因：
  1. **概念混淆**：`leadingSafeTop` 把「不可见的悬浮遮挡层（`headerOverlay` 的 `topAreaHeight`）」和「完全可见的状态栏安全区（无 `NavBar` + `custom` 的 `statusBar`）」混成同一个数，并在 `statusBar` 后机械串行相加完整的 `threshold`（`47 + 45 = 92px`，灵动岛 `59 + 45 = 104px`；若业务配 `threshold: 80` 则飙到 `139px`！），恰好撞上 `状态栏 + 导航栏 ≈ 91~95px` 的高度观感。
  2. **魔法数重复与未居中**：`restHeight = Math.max(threshold, 56)` 重复硬编码在 `KitPage.tsx:761` 与 `ElasticWaveIndicator.tsx:309`；当默认 `threshold = 45 < 56` 时，圆环在 `56px` 槽内居中（`bottom: 0` 贴内容顶边），反而偏离 `45px` 可见区中心。
  3. **缺少显式契约**：业务对「无 `NavBar` 自定义页是否避让状态栏」没有任何一等配置入口，只能靠改 `threshold` 间接凑高度。

### 2. 必须提前算清的物理下界（禁止虚承诺）

若要求默认圆环（`size = 28px`）**完全不进入系统状态栏/灵动岛**（圆环顶边 `y ≥ statusBar`）：

| 机型 | `statusBar` | 现状停驻高（`statusBar + 45`） | `threshold: 80` 现状 | 纯圆环物理下界（`statusBar + 28`） | 紧凑圆环区（`statusBar + 44`，上下各 `8px` 呼吸距） |
|---|---:|---:|---:|---:|---:|
| Android / iPhone SE | `20px` | `65px` | `100px` | `48px` | `64px` |
| 刘海屏 iPhone | `47px` | `92px` | `127px` | `75px` | `91px` |
| 灵动岛 iPhone | `59px` | `104px` | `139px` | `87px` | `103px` |

- 因此：**在默认保安全（不撞状态栏）的前提下，刘海屏停驻高不可能降到 `45px`**；真正能治本消除的是：① `threshold` 调大时停驻高度被无意义放大（`139px → 103px`）；② `restHeight = 56` 魔法数导致的居中偏移与顶边溢出；③ 无 `NavBar` 页想主动贴顶 `45px` 时无正规入口（以前只能改库或靠负 `offsetY` 打补丁）。
- 如用户后续明确接受「圆环压进状态栏/灵动岛」以换取默认 `45px` 紧凑高度，只需把 `safeTop` 默认值由 `'auto'` 改为 `'none'` 即可，无需改动几何架构。

### 3. 正式改造方案（治本、正交、零回归）

#### 3.1 四量解耦与单一真源纯函数 `resolvePullLeadingGeometry`

在 `src/kit-page/pull-down-policy.ts` 新增纯函数 `resolvePullLeadingGeometry(input)`（`KitPage` / `PullRefreshSlot` / `ElasticWaveIndicator` / 二楼链路唯一真源），并导出相关类型：

- 常量（消除重复硬编码）：
  - `PULL_REFRESH_MIN_REST_HEIGHT = 56`（兼容既有带导航栏 / `default` / 自定义指示器行为）
  - `DEFAULT_RING_SIZE = 28`（与 `ElasticWaveIndicator.tsx:36` 对齐，单一来源）
  - `DEFAULT_RING_VERTICAL_PADDING = 8`（上下各 8px 呼吸距，`28 + 16 = 44px`）
- 新增类型：
  - `export type PullDownRefreshSafeTop = 'auto' | 'status-bar' | 'none' | number`
  - 在 `PullDownRefreshPolicy` 与 `PullDownRefreshRuntimeDefaults` 中新增 `safeTop?: PullDownRefreshSafeTop`（默认 `'auto'`），`mergePullDownRefreshPolicy` 走三层字段级合并：页面级 `pullDownRefresh.safeTop` > `withPullDownRefresh({ safeTop })` > `runtime.kitPage.pullDownRefresh.safeTop` > `'auto'`。
- 输入：
  ```ts
  {
    headerOverlay: boolean
    isCustomNavigation: boolean
    topAreaHeight: number
    statusBarHeight: number
    refreshThreshold: number
    safeTop?: PullDownRefreshSafeTop
    ringSize?: number
    hasCustomIndicator: boolean // indicator / content / pulling / loading 任一存在即为 true
    hasSecondFloor: boolean
    secondFloorThreshold: number
    secondFloorPreviewStart: number
    secondFloorMinGap?: number // 默认 48
  }
  ```
- 核心判定规则（四类页面严格隔离，互不误伤）：

| 页面场景 | `occludedTop` | `safeTopInset` | `leadingInset` | `refreshRestHeight` | `triggerSnap`（手势触发） | `refreshSnap`（刷新停驻） |
|---|---|---|---|---|---|---|
| 原生导航栏（`!headerOverlay && !isCustomNavigation`） | `0` | `0` | `0` | `max(threshold, 56)` | `threshold` | `threshold` |
| 有 `NavBar` 非沉浸（`!headerOverlay && topAreaHeight >= statusBar`） | `0` | `0` | `0` | `max(threshold, 56)` | `threshold` | `threshold` |
| 有 `NavBar` 沉浸/`scrollFade`（`headerOverlay === true`） | `topAreaHeight` | `0` | `topAreaHeight` | `max(threshold, 56)` | `topAreaHeight + threshold` | `topAreaHeight + threshold` |
| 无遮挡 `custom` 页（`!headerOverlay && isCustomNavigation && topAreaHeight < statusBar`），`safeTop: 'auto'`（默认）+ **默认圆环** | `0` | `statusBarGap` | `statusBarGap` | `ringSize + 16`（默认 `44px`，放大 `ring.size` 自动跟随） | `statusBarGap + threshold`（防误触触发距离零变化） | `statusBarGap + refreshRestHeight`（紧凑居中包裹圆环，不随大 `threshold` 膨胀） |
| 无遮挡 `custom` 页，`safeTop: 'auto'` + **自定义指示器** | `0` | `statusBarGap` | `statusBarGap` | `max(threshold, 56)`（不猜自定义节点高度，防裁切） | `statusBarGap + threshold` | `statusBarGap + threshold` |
| 无遮挡 `custom` 页，`safeTop: 'status-bar'` | `0` | `statusBarGap` | `statusBarGap` | `max(threshold, 56)` | `statusBarGap + threshold` | `statusBarGap + threshold`（100% 兼容 7.1.10 旧行为） |
| 无遮挡 `custom` 页，`safeTop: 'none'` | `0` | `0` | `0` | `max(threshold, 56)` | `threshold` | `threshold`（显式紧凑停驻） |
| 无遮挡 `custom` 页，`safeTop: number`（有限且 `>= 0`） | `0` | `safeTop` | `safeTop` | 若为默认圆环同 `'auto'`，否则 `max(threshold, 56)` | `safeTop + threshold` | `safeTop + refreshRestHeight` |

  注：`statusBarGap = Math.max(0, statusBarHeight - topAreaHeight)`；`safeTop` 若为负数、`NaN`、`Infinity` 或非法字符串，开发期 `console.warn` 并回落 `'auto'`（与 `resolveFiniteNumber` / `resolvePositiveNumber` 告警风格一致）。

- 边界保护：
  - 当 `safeTop === 'auto'` 且默认圆环时，若业务把 `refreshThreshold` 配得比 `ringSize + 16` 更小（例如 `30px`），仍以 `Math.max(refreshThreshold, ringSize + 12)`? 注意：若 `triggerSnap < refreshSnap` 会导致松手触发后反而往下撑大，因此统一钉死不变量：**`refreshRestHeight` 在「触发与停驻解耦」分支取 `Math.min(Math.max(refreshThreshold, ringSize + 16), Math.max(refreshThreshold, 56))` 不够，正确表达是**：
    - `custom` 无遮挡 `'auto'` 默认圆环分支：`refreshRestHeight = Math.min(refreshThreshold, ringSize + 16)`；但若 `refreshThreshold < ringSize` 则抬至 `ringSize + 12` 以防圆环被压扁，并同步保证 `effectiveTriggerSnap = Math.max(leadingInset + refreshThreshold, leadingInset + refreshRestHeight)`。
    - 更直观的默认表：默认 `threshold = 45`、`ringSize = 28` → `ringSize + 16 = 44 ≤ 45` → `refreshRestHeight = 44`、`triggerSnap = statusBar + 45`、`refreshSnap = statusBar + 44`（完美满足 `refreshSnap <= triggerSnap`）；`threshold = 80` → `refreshRestHeight = 44`、`triggerSnap = statusBar + 80`、`refreshSnap = statusBar + 44`。
  - **二楼防反转不变量**：
    - `effectiveSecondFloorThreshold = hasSecondFloor ? Math.max(secondFloorThreshold, Math.max(triggerSnap, refreshSnap) + minGap) : secondFloorThreshold`
    - `secondFloorPreviewStart = Math.max(secondFloorPreview.previewStart, leadingInset)`
    - `twoLevelIndicatorThreshold = Math.max(effectiveSecondFloorThreshold - leadingInset, 0)`

#### 3.2 `KitPage.tsx` 链路对齐清单

| 位置（当前行号） | 改前 | 改后 | 理由 |
|---|---|---|---|
| `KitPage.tsx:761` | `const restHeight = Math.max(threshold, 56)` | 由 props 传入 `restHeight`（来自 `pullGeometry.refreshRestHeight`） | 消除重复魔法数，停驻槽高与可见停驻区严格相等 |
| `KitPage.tsx:1312-1315` | `leadingSafeTop` / `effectiveRefreshSnap` 内联计算 | 调 `resolvePullLeadingGeometry(...)` | 单一真源，四类页面正交隔离 |
| `KitPage.tsx:1318`（`gradientHeight`） | 默认对齐 `effectiveRefreshSnap` | 默认对齐 `Math.max(pullGeometry.triggerSnap, pullGeometry.refreshSnap)`（无解耦分支等价 `refreshSnap`） | 1:1 拖拽到触发阈值全程无渐变接缝，超拉区由 `fallbackColor` 无缝承接 |
| `KitPage.tsx:1349,1356` | 基于 `effectiveRefreshSnap` / `leadingSafeTop` | 基于 `pullGeometry.effectiveSecondFloorThreshold` / `pullGeometry.secondFloorPreviewStart` | 保证二楼阈值 `>= max(triggerSnap, refreshSnap) + 48` 不反转 |
| `KitPage.tsx:1402-1416` | `defaultRefreshOverscroll` / `softMax` / `motionThresholds` 全用 `effectiveRefreshSnap` | 全部改为 **`pullGeometry.triggerSnap`** | 保持 1:1 跟手阻尼边界与震动阈值严格对应真实手势触发点 |
| `KitPage.tsx:1754,1800` | `handleMotionThreshold` / `handleMotionSettle` 判断 `effectiveRefreshSnap` | 判断 **`pullGeometry.triggerSnap`** | 防止触发手感被 `refreshSnap` 提前篡改 |
| `KitPage.tsx:1884,2015` | `activeSnap`（刷新停驻）与 `settlingTargetHeight` 用 `effectiveRefreshSnap` | 改为 **`pullGeometry.refreshSnap`** | 触发后平滑停驻在紧凑的 `refreshSnap` |
| `KitPage.tsx:1978,1990` | `insetTop={leadingSafeTop}`、`twoLevelThreshold` | 传入 `insetTop={pullGeometry.leadingInset}`、`restHeight={pullGeometry.refreshRestHeight}`、`twoLevelThreshold={pullGeometry.twoLevelIndicatorThreshold}` | 与 `PullRefreshSlot` / `ElasticWaveIndicator` 完全对齐 |

注：`PullRefreshSlot` 中 `state.dy` 在 `triggered === true` 时保持 `Math.max(dy, threshold)`（让 `status === 'refreshing'` 下 `progress = 1` 与圆环满圈），非触发态 `localDy = Math.max(0, rawDy - insetTop)` 语义不变。

#### 3.3 `ElasticWaveIndicator.tsx` 进度与居中解耦

- 新增可选 prop `restHeight?: number`（未传时兼容兜底 `Math.max(state.threshold, PULL_REFRESH_MIN_REST_HEIGHT)`）。
- `ElasticWaveIndicator.tsx:309-327`：
  - 容器高（`.mptk-wave` 与 `.mptk-wave__slot`）与 `bottomClearance` 使用 **`resolvedRestHeight`** → 刷新停驻时圆环在 `leadingInset .. refreshSnap` 可见区**严格垂直居中**；
  - `drawRange = Math.max(state.threshold - ringStartOffset, 1)`、`reachedRefresh` 最后一项改为 `state.dy >= state.threshold` → 避免 `restHeight (44) < threshold (80)` 时圆环提前画满 360° 却未达触发阈值。
  - 若 `ringStartOffset >= state.threshold`（极端小阈值 + 大圆环），`Math.max(..., 1)` 兜底避免除零。

#### 3.4 统一配置链同步

- `scripts/lib/kit-config-shape.mjs:35-39`：`runtimeKitPagePullDownRefresh` 增加 `'safeTop'`。
- `scripts/lib/kit-config.mjs:435-463`：校验 `safeTop` 仅允许 `'auto' | 'status-bar' | 'none'` 或有限非负数（`px`）。
- `scripts/lib/kit-config.mjs:695-710`：`KitConfigGenerated` TS 类型补 `safeTop: 'auto' | 'status-bar' | 'none' | number`。
- `defaults.mjs` / `src/config/kit-config.generated.ts` 经 `pnpm run gen:config` 重新生成，不手改生成物。
- 注意：`kit-config` 若要避免无意义破坏既有宿主配置校验，须确保 `safeTop` 有默认值 `'auto'`，未声明的宿主自动继承。

#### 3.5 测试与验收矩阵

在 `tests/kit-page-scroll.test.mjs` 核对/补充：

1. **原有不回归**：
   - `navigationStyle: 'default'` → `leadingInset = 0`、`triggerSnap = refreshSnap = threshold`；
   - `headerOverlay = true`（`navBar` + `scrollFade`/`immersed`）→ `leadingInset = topAreaHeight`、`triggerSnap = refreshSnap = topAreaHeight + threshold`；
   - `custom` 无栏 + **自定义 `indicator`**（现有用例 `1)`，line 3141）→ 仍保持 `139px` 与 `localDy = 0` 不显现；
   - `custom` 无栏 + 二楼（现有用例 `4)`，line 3210）→ 核对 `thresholds`、`softMax`、预览不早于 `leadingInset`、`full` 展开仍真全屏。
2. **核心新行为**：
   - `custom` 无栏 + 默认圆环 + `safeTop: 'auto'`（`statusBar = 59`、`threshold = 80`、`ring.size = 28`）→ `triggerSnap = 139`（`thresholds = [139]`、`softMax = 139`）、`refreshSnap = 103`（`activeSnap = 103`）、`restHeight = 44px`；且 `rawDy = 59` 时仍不显圆环，`rawDy = 100` 时圆环未提前画满（`progress < 1`），`rawDy = 139` 时画满并触发刷新停驻到 `103`；
   - `safeTop: 'auto'` + `ring.size = 36` → `refreshRestHeight = 52`、`refreshSnap = 59 + 52 = 111`；
   - `safeTop: 'status-bar'` + `threshold = 80` → `triggerSnap = refreshSnap = 139`、`restHeight = 80`；
   - `safeTop: 'none'` + `threshold = 45` → `leadingInset = 0`、`triggerSnap = refreshSnap = 45`；
   - `safeTop: 24`（显式 px）→ `leadingInset = 24`、`triggerSnap = 24 + threshold`；
   - `safeTop: -10` / `NaN` / `'bad'` → 告警并回落 `'auto'`；
   - 二楼阈值保底：`threshold = 80`、`secondFloor.threshold = 100` → `effectiveSecondFloorThreshold >= max(triggerSnap, refreshSnap) + 48`（不反转）；
   - `headerOverlay = true` 时即使传 `safeTop: 'none'` 仍强制走 `occludedTop = topAreaHeight`（不被误伤）。
3. **注意现有断言变更点**：`tests/kit-page-scroll.test.mjs:3160`（用例 `1b)`，默认圆环、`threshold = 80`）的 `activeSnap` 会从 `139` 收敛为 `103`；这是有意为之的新契约，须同步更新断言并补一条 `safeTop: 'status-bar'` 用例锁住旧行为。

#### 3.6 文档同步清单

- `docs/api/app.md`（KitPage 节：`pullDownRefresh.safeTop` 与「触发阈值 / 停驻高度」解耦口径）
- `docs/api/config.md`（`runtime.kitPage.pullDownRefresh.safeTop` 字段说明与变更记录）
- `docs/api/exports.md`（新增导出 `PullDownRefreshSafeTop` / `resolvePullLeadingGeometry` 口径）
- `docs/dependencies/skyline-rendering.md`（`leadingSafeTop` 描述同步为 `occludedTop / safeTopInset` 分层模型）

### 4. 其他已排除项

- 早期疑似的「无头页面让出 statusBar+navbar」不成立：`resolvePullBackdrop` 的 `hasNavBar` 只影响底板回落色（`pull-down-policy.ts:471`），不影响几何；`pull-down-policy.ts` 内无任何导航栏高度参与阈值计算。
- Hindsight 记忆页检索无此决策的专门记载，口径以代码与 git 为准。

### 5. 实施落地（本轮完成）

- `src/kit-page/pull-down-policy.ts`：新增 `PullDownRefreshSafeTop` 类型、`PULL_REFRESH_MIN_REST_HEIGHT(56)` / `DEFAULT_RING_SIZE(28)` / `DEFAULT_RING_VERTICAL_PADDING(8)` 常量、`resolvePullLeadingGeometry` 纯函数（四类页面正交 + safeTop 五种模式 + 二楼保底换算，非法值告警回落 `'auto'`）；`mergePullDownRefreshPolicy` 合并 `safeTop`。
- `src/kit-page/ElasticWaveIndicator.tsx`：新增 `restHeight` 入参（未传回落旧行为），容器高 / 圆环居中用 `restHeight`，`drawRange` / `reachedRefresh` 改按触发阈值 `state.threshold`；`DEFAULT_RING_SIZE` 改从 policy 导入（消除双份魔法数）。
- `src/kit-page/KitPage.tsx`：`PullRefreshSlot` 改收 `restHeight`；`leadingSafeTop` / `effectiveRefreshSnap` 内联计算整体替换为 `resolvePullLeadingGeometry`（二楼原始阈值前移）；`softMax` / `motionThresholds` / `defaultRefreshOverscroll` / `refreshOverscrollTopMax` / 触发与震动判定锚 `triggerSnap`，`activeSnap` / `settlingTargetHeight` 锚 `refreshSnap`，`gradientHeight` 默认 `max(triggerSnap, refreshSnap)`；`insetTop` / `twoLevelThreshold` 取几何输出。
- 配置链：`kit-config-shape.mjs` 白名单加 `safeTop`；`kit-config.mjs` 校验 + 生成 TS 类型补 `safeTop`；`kit.config.mjs` 默认 `"safeTop": "auto"`；`pnpm run gen:config` 重生成（golden 经 `UPDATE_GOLDEN=1` 重铺，diff 仅 safeTop 三处）。
- 测试：默认表断言补 `safeTop: 'auto'`；既有 `1b)` 更新（触发 139 不变、停驻 139→103、补环出现时机 67/68）；新增 safeTop 专项用例（纯函数 9 种模式 + status-bar / none / auto+ring36 三个挂载级停驻断言）。
- 文档：`docs/api/app.md`（字段清单、停驻语义、safeTop 段、二楼组合口径、变更记录）、`docs/api/config.md`（默认表 3 行 + 总述 + 变更记录）、`docs/api/exports.md`（`PullDownRefreshSafeTop` 登记 + 变更记录）、`docs/dependencies/skyline-rendering.md`（几何真源改名 + 变更记录）。
- 验证：`pnpm run build` ✓、`node scripts/test.mjs --fast` 806/806 ✓、`--heavy` 332/332 ✓（含 check.mjs 与 demo tsc）、`pnpm --filter mp-taro-kit-demo build:weapp` ✓（`demo/dist/common.js` 核实含 `safeTop:"auto"` 与校验逻辑）、`codelint.py` 六层全过。

### 6. 回审发现（2027-01-01，待底座 Agent 修复）

审核结论：核心架构、`resolvePullLeadingGeometry` 四量解耦、`ElasticWaveIndicator` 进度/居中分离、配置链（含 `demo/dist/app.js` `"safeTop":"auto"`）、文档同步均已到位，复跑 `node scripts/test.mjs --only kit-page-scroll` 通过（`66 pass / 0 fail`）。但查出 **2 个边界 bug + 2 个小项**：

| 级别 | 位置 | 现象与根因 | 修法 |
|---|---|---|---|
| **Bug 1** | `src/kit-page/pull-down-policy.ts:654-658` + `src/kit-page/KitPage.tsx:1996` | `threshold < ringSize`（如 `threshold: 20, ring.size: 28, safeTop: 'auto'`）时，`resolvePullLeadingGeometry` 将 `refreshRestHeight` 与 `triggerThreshold` 抬到 `40`（`triggerSnap = inset + 40`），但 `KitPage.tsx:1996` 仍给 `PullRefreshSlot` 传 `threshold={refreshThreshold}`（`20`）。`ElasticWaveIndicator.tsx:328,334` 据此在 `localDy = 20` 就画满 360° 并切 `'ready'`，而手势要拉到 `localDy = 40` 才触发震动与刷新 | `KitPage.tsx:1996` 改为 `threshold={pullGeometry.triggerThreshold}`；同时核对 `effectiveMaxDistance >= pullGeometry.triggerThreshold` |
| **Bug 2** | `src/kit-page/KitPage.tsx:1342` → `src/kit-page/pull-down-policy.ts:589` | `KitPage` 透传 `ringSize: mergedPull.ring?.size`，`resolvePullLeadingGeometry` 仅做默认值 `ringSize = DEFAULT_RING_SIZE`，未像 `ElasticWaveIndicator.tsx:289-291` 那样做 `Number.isFinite(size) && size > 0` 归一化。误传 `0 / -10 / NaN` 会算出 `refreshRestHeight = 16 / 6 / NaN` 并污染 `refreshSnap` / `triggerSnap` / `softMax` / `overscrollTopMax` | 在 `resolvePullLeadingGeometry` 入口对 `ringSize` 做有限正数归一化，非法值回落 `DEFAULT_RING_SIZE` |
| 格式 | `tests/kit-page-scroll.test.mjs:3387` | `)    // 二楼保底换算到 max(triggerSnap, refreshSnap) + 48` 缺换行 | 补换行 |
| 测试覆盖 | `tests/kit-page-scroll.test.mjs` | 未锁定 `ElasticWaveIndicator` 中间态不提前满圈、`threshold < ringSize` 挂载级触发与圆环一致、非法 `ringSize` 归一化三条边界 | 补：`1b)` 在 `rawDy = 100` 校验未满圈/未 `'ready'`；新增 `threshold: 20, ring.size: 28` 挂载级用例；纯函数测 `ringSize: 0 / -10 / NaN` |

**提交范围提醒**：当前 `git status` 中混有 3 个非本任务改动（`src/divider/Divider.tsx`、`src/divider/style/index.scss`、`docs/api/divider.md`），提交本任务时须拆分、勿混入同一 commit。

### 7. 回审修复 + 导航栏双击回顶实施（2027-01-01，本轮完成）

**回审 2 个 bug + 2 个小项修复**：

- `src/kit-page/KitPage.tsx`：`PullRefreshSlot` 改传 `threshold={pullGeometry.triggerThreshold}`；`maxDistanceFloor` 改为 `Math.max(refreshThreshold, pullGeometry.triggerThreshold)` 且告警移到 `pullGeometry` 之后；`effectiveMaxDistance = resolveEffectiveMaxDistance(Math.max(refreshMaxDistance, pullGeometry.triggerThreshold), ...)`。
- `src/kit-page/pull-down-policy.ts`：`resolvePullLeadingGeometry` 入口对 `ringSize` 做有限正数归一化（`<= 0` / `NaN` / `Infinity` 回落 `DEFAULT_RING_SIZE`）。
- `tests/kit-page-scroll.test.mjs`：补换行、`1b)` `rawDy = 100` 中间态断言（未提前满圈 / 未切 `'ready'`）、`threshold: 20, ring.size: 28` 挂载级触发与圆环一致用例、`ring.size: 0 / -10 / NaN` 纯函数归一化断言；`scroll={false}` 兼容用例补注入断言。

**导航栏双击回顶**（用户新增需求，架构：`NavBar` 自持 300ms 双击 + 冒泡阶段 `stopPropagation` 排除按钮，零新文件）：

- `src/nav-bar/preset.ts` / `NavBar.tsx` / `src/nav-bar/style/index.scss`：`NavBarPreset` 新增 `enableBackToTop`（默认 `true`）/ `onBackToTop` / `backToTop` 槽位；根 `.mptk-navbar` 挂 `onClick` 用 `Date.now()` 判定 300ms 双击（`NAV_BAR_DOUBLE_TAP_MS`）；内置返回 / 首页键、`left` / `center` / `right` 自定义槽位容器挂 `suppressNavTap`（`stopPropagation` + 重置计时），默认标题区不阻断；`backToTop` 槽渲染在 `.mptk-navbar__right` 内（`right` 槽前、胶囊避让区内），点击即 `suppressNavTap` + `invokeCallback('onBackToTop')`；`hasRight` 参与胶囊右侧 padding 判定；`overlay` scrolled 层不沿用 `backToTop`（与 `center` 同口径）。未用 `MotionPress`（双击与子节点点击 / Skyline gesture vs WebView touch 降级不一致，需补丁绕过）。
- `src/kit-page/KitPage.tsx`：新增页面级 `enableBackToTop = true`；`runtimeNavBarProps` 注入 `enableBackToTop: navBarProps.enableBackToTop ?? enableBackToTop` 与 `onBackToTop: navBarProps.onBackToTop ?? handleBack`（复用浮动回顶同动作与 `duration`）；原生导航栏页（`!isCustomNavigation`）`nativeBackToTop = enableBackToTop && !isCustomNavigation` 传给内置 `<MotionScroll enableBackToTop>` 与 `scroll={false}` 注入路径；`topAreaNode` / `fadeHeaderBase` / `fadeHeaderScrolled` / 非内置滚动 `<NavBar>` 全部改吃 `runtimeNavBarProps`。
- `src/kit-page/scroll-inject.ts`：`ScrollViewInjection` 新增 `enableBackToTop?: boolean`，仅 `true` 时给认领的第一个 ScrollView 注入。
- `src/motion-scroll/index.tsx` + 原生插件链：`MotionScrollProps` 新增 `enableBackToTop?: boolean`；`scripts/plugin/native/manifest.cjs` `SCROLL_PROPS` 加 `'enable-back-to-top'`；`scripts/plugin/native/shared/motion-scroll-definition.js` 加 `enableBackToTop` 属性；`motion-scroll` / `motion-scroll-custom` / `motion-scroll-custom-fallback` 三个 wxml 的 `<scroll-view>` 加 `enable-back-to-top="{{enableBackToTop}}"`。
- 测试：`tests/render.test.mjs` 新增 NavBar 双击回顶专项（mock `Date.now`：单击不触发 / 300ms 双击触发 / 关闭 / 返回键与自定义槽位 `stopPropagation` 且重置计时 / 默认标题区不阻断 / `backToTop` 槽位置与点击 / 回调抛错告警）；`tests/nav-bar-preset.test.mjs` 新增 `enableBackToTop` / `onBackToTop` / `backToTop` 沿 `extends` 链路字段级合并与页面覆盖；`tests/kit-page-scroll.test.mjs` 新增自定义导航栏双击 → `scrollToTopToken` 递增且 `MotionScroll.enableBackToTop === false`、`navBar.enableBackToTop: false` / 页面 `enableBackToTop: false` 关闭、原生页 `enableBackToTop` 透传与关闭、`scroll={false}` 注入开关。
- 文档：`docs/api/nav-bar.md`（参数表 + 「双击回顶」节 + 命名档案段 + 变更记录）、`docs/api/app.md`（`enableBackToTop` 参数行 + 导航栏双击回顶口径段 + 变更记录）、`docs/api/exports.md`（`nav-bar` / `kit-page` / `motion-scroll` 属性与变更记录）、`docs/api/back-to-top.md`（相关链接 + 变更记录）。

**验证（本轮全量）**：`pnpm run build` ✓（dist 958 产物）、`node scripts/test.mjs --fast` 808/808 ✓、`--heavy` 333/333 ✓、`pnpm --filter mp-taro-kit-demo build:weapp` ✓（核实 `demo/dist/base.wxml` 含 `enable-back-to-top="{{i.enableBackToTop}}"`、`mptk-native/shared/motion-scroll-definition.js` 含 `enableBackToTop`、`common.js` 含 `enableBackToTop`）、`codelint.py --repo` 六层全过（38 文件）。未 commit。

## Conclusion

本任务两项工作均已落地并通过全量门禁：① 下拉 loading 几何治本（`resolvePullLeadingGeometry` 四量解耦 + `safeTop` 默认 `'auto'` + 圆环进度按触发阈值）及回审 2 个边界 bug / 测试格式修复；② 新增导航栏双击回顶（自定义导航栏 `NavBar` 300ms 双击 + 按钮/槽位冒泡排除 + `backToTop` 槽位 + `enableBackToTop` 开关；原生导航栏页经 `MotionScroll.enableBackToTop` → `scroll-view` `enable-back-to-top`；`KitPage` 自动注入回顶）。`fast` 808 / `heavy` 333 全过、demo 编译核实、`codelint` 六层过、四篇文档同步。未 commit、未 close，待用户真机验收与提交指令。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id <id> --note "...". -->
- 2027-01-01 12:51:58 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已登记前因后果与证据：现象源自 7.1.10(6fc852d) 把刷新停驻点改为 状态栏+threshold；方案 A/B/C 待用户拍板，下一步先读 6fc852d 确认修复动机
- 2027-01-01 13:18:46 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 复核 6fc852d 确认不可退回 leadingSafeTop=0；已将四量解耦（occludedTop/safeTopInset/triggerSnap/refreshSnap）+ resolvePullLeadingGeometry + safeTop 配置与完整改法/测试/文档清单写入过程文档，待底座 Agent 实施后回审
- 2027-01-01 13:50:43 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 方案已实施：resolvePullLeadingGeometry 纯函数 + safeTop 配置（默认 auto，停驻区收紧到 ring+16）+ 圆环进度按触发阈值；fast 806/heavy 332 全过、demo 编译核实、codelint 六层过；未提交，待验收
- 2027-01-01 13:55:44 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 回审发现 2 个边界 bug（KitPage.tsx:1996 仍传 refreshThreshold 而非 triggerThreshold、pull-down-policy.ts:589 未对 ringSize 做有限正数归一化）及 2 个测试/格式小项，已写入 Process §6 与 To Do/Next，待底座 Agent 修复后复核
- 2027-01-01 14:29:27 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 回审 2 bug + 测试/格式已修；新增导航栏双击回顶（NavBar 300ms 双击 + 按钮/槽位冒泡排除 + backToTop 槽 + enableBackToTop；KitPage 注入 + 原生 enable-back-to-top）；文档 4 篇同步；build/fast 808/heavy 333/demo 编译/codelint 六层全过；未 commit，待真机验收
