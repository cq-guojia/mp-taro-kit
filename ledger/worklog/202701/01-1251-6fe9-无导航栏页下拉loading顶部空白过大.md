# 20270101-1251-6fe9-无导航栏页下拉loading顶部空白过大: 无导航栏页下拉loading顶部空白过大

- **Tags**: 下拉刷新, kit-page, 安全区, 二楼
- **Status**: doing · 2027-01-01 13:18:46 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2027-01-01 12:51:16 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户收到消费端（神州车友会小程序）反馈并附截图：无导航栏（未传 kit NavBar、自定义导航）的页面在**下拉 loading 转圈期间**，顶部露出一大片空白，从屏幕顶一直空到胶囊行以下，视觉上像把「状态栏 + 导航栏」整条都让了出来。用户记忆中原来没让这么多，要求查清口径何时被改、是否消费端自己改的，并给出修正方向。

用户原话（2027-01-01 会话）：「当它没有头……我们默认是把导航栏和状态栏都让出来的，对吧？……我觉得不应该把导航栏也让出来，应该只让状态栏。因为 loading 本来就有一定的高度，只让状态栏就够了……导致上面特别白、特别大一片。」

## To Do

- 在 `src/kit-page/pull-down-policy.ts` 抽离单一纯函数 `resolvePullLeadingGeometry`，把混用的 `leadingSafeTop` 拆为 `occludedTop` / `safeTopInset` / `leadingInset` / `triggerThreshold` / `refreshRestHeight` / `refreshSnap` / `triggerSnap` / `secondFloorThreshold` / `secondFloorPreviewStart` 等正交字段，消除两处硬编码 `56`（`KitPage.tsx:761`、`ElasticWaveIndicator.tsx:309`）。
- 在 `PullDownRefreshPolicy` 与 `runtime.kitPage.pullDownRefresh` 新增 `safeTop?: 'auto' | 'status-bar' | 'none' | number`（与 `Popup.insetTop` 语义同族，三层字段级合并，仅在「无悬浮 `NavBar` + `navigationStyle: 'custom'` + `topAreaHeight < statusBar`」分支生效）。
- 同步配置校验与生成链：`scripts/lib/kit-config-shape.mjs:35-39`、`scripts/lib/kit-config.mjs:435-463,695-710`、`pnpm run gen:config`（重新生成 `src/config/kit-config.generated.ts`、`demo/src/kit-config.generated.ts` 及相关快照）。
- 改造 `src/kit-page/KitPage.tsx` 与 `src/kit-page/ElasticWaveIndicator.tsx` 消费 `resolvePullLeadingGeometry` 统一输出；修正 `ElasticWaveIndicator.tsx:318-327` 的 `drawRange` / `reachedRefresh` 按触发阈值 `state.threshold` 计算（不与 `restHeight` 混淆），同时保持 `slot` 容器高度与圆环居中按 `restHeight` 计算。
- 核查并对齐二楼与越界链路：`softMax`、`overscrollTopMax`、`backgroundHeight`、`handleMotionThreshold`、`handleMotionSettle`、`activeSnap`、`preRefreshSettling`、`effectiveSecondFloorThreshold`、`secondFloorPreviewStart`、`twoLevelThreshold`。
- 更新与补全测试 `tests/kit-page-scroll.test.mjs`（保留 `headerOverlay`、`default`、二楼与自定义 `indicator` 既有契约；按新语义核对 `1b)` 并新增 `safeTop: 'auto' / 'status-bar' / 'none' / number`、`threshold: 80` 默认圆环触发与停驻解耦、`ring.size` 放大跟随、`safeTop` 非法值告警回落、二楼阈值保底 `>= max(triggerSnap, refreshSnap) + 48` 等用例）。
- 跑验证：`pnpm run build`、`pnpm test`、`pnpm --filter mp-taro-kit-demo build:weapp`（如改动影响配置/导出则跑 `pnpm run guard`），核对 `demo/dist/` 实际产物。
- 同步更新文档：`docs/api/app.md`、`docs/api/config.md`、`docs/api/exports.md`、`docs/dependencies/skyline-rendering.md`。
- 交付前将 `safeTop` 默认值拍板结论一并回报用户审核（默认 `'auto'` 保安全不撞状态栏；如用户明确要求默认也不让状态栏、直接 `45px`，再单独改为 `'none'` 并记录风险）。

## Next

- 按 Process 中「正式改造方案」在 `/code/open-lab/mp-taro-kit` 依次实施：
  1. `src/kit-page/pull-down-policy.ts`（新增 `PullDownRefreshSafeTop` 类型、`PULL_REFRESH_MIN_REST_HEIGHT` / `DEFAULT_RING_VERTICAL_PADDING` 常量、`resolvePullLeadingGeometry` 纯函数，并在 `mergePullDownRefreshPolicy` 中合并 `safeTop`）；
  2. `scripts/lib/kit-config-shape.mjs` + `scripts/lib/kit-config.mjs` + `pnpm run gen:config`；
  3. `src/kit-page/KitPage.tsx`（接入 `resolvePullLeadingGeometry` 与 `restHeight` 透传）；
  4. `src/kit-page/ElasticWaveIndicator.tsx`（接收 `restHeight`，分离容器居中高度与 `drawRange` / `reachedRefresh` 触发进度）；
  5. `tests/kit-page-scroll.test.mjs` + `docs/` + build/test/demo 验证。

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

## Conclusion

已完成 `6fc852d`（7.1.10）动机复核与正式治本方案落盘，尚未实施代码修改。结论：

1. **禁止直接退回 `leadingSafeTop = 0`**（否则圆环重新顶进状态栏/灵动岛，回退 7.1.10 治本修复）。
2. **正式方案为四量解耦 + 单一真源 + 显式 `safeTop` 配置**：拆分 `occludedTop` / `safeTopInset` / `triggerSnap` / `refreshSnap`（含 `restHeight` 消除两处硬编码 `56`），抽纯函数 `resolvePullLeadingGeometry` 统一驱动刷新与二楼链路，并新增三层合并配置 `pullDownRefresh.safeTop?: 'auto' | 'status-bar' | 'none' | number`（默认 `'auto'` 保安全、`'none'` 供无栏紧凑页显式选用）。
3. **透明边界**：在 `'auto'` 默认避让状态栏下，物理下界为 `statusBar + ringSize + 呼吸距`（刘海屏 `91px`、灵动岛 `103px`），不可能小于 `statusBar + 28px`；方案重点治本解决 `threshold` 放大导致停驻高度膨胀、魔法数 `56` 居中偏移及缺乏显式配置入口三个根因。

待底座 Agent 按方案实施完成后回审（含 `demo/dist/` 与测试矩阵）；若用户明确拍板「默认无栏页也不避让状态栏」，再将 `safeTop` 默认值改为 `'none'`。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id <id> --note "...". -->
- 2027-01-01 12:51:58 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已登记前因后果与证据：现象源自 7.1.10(6fc852d) 把刷新停驻点改为 状态栏+threshold；方案 A/B/C 待用户拍板，下一步先读 6fc852d 确认修复动机
- 2027-01-01 13:18:46 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 复核 6fc852d 确认不可退回 leadingSafeTop=0；已将四量解耦（occludedTop/safeTopInset/triggerSnap/refreshSnap）+ resolvePullLeadingGeometry + safeTop 配置与完整改法/测试/文档清单写入过程文档，待底座 Agent 实施后回审
