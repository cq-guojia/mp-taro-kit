# 20270101-1251-6fe9-无导航栏页下拉loading顶部空白过大: 无导航栏页下拉loading顶部空白过大

- **Tags**: 下拉刷新, kit-page, 安全区, 二楼
- **Status**: doing · 2027-01-01 12:51:58 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2027-01-01 12:51:16 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户收到消费端（神州车友会小程序）反馈并附截图：无导航栏（未传 kit NavBar、自定义导航）的页面在**下拉 loading 转圈期间**，顶部露出一大片空白，从屏幕顶一直空到胶囊行以下，视觉上像把「状态栏 + 导航栏」整条都让了出来。用户记忆中原来没让这么多，要求查清口径何时被改、是否消费端自己改的，并给出修正方向。

用户原话（2027-01-01 会话）：「当它没有头……我们默认是把导航栏和状态栏都让出来的，对吧？……我觉得不应该把导航栏也让出来，应该只让状态栏。因为 loading 本来就有一定的高度，只让状态栏就够了……导致上面特别白、特别大一片。」

## To Do

- 先读 `6fc852d`（7.1.10）当时的修复上下文，确认引入 `leadingSafeTop` 治的是什么问题（提交说明提到「下拉刷新几何……治本修复」），避免方案 A 把老 bug 放回来。
- 从候选方案 A / B / C 中定一个（用户尚未拍板，见 Process 末尾方案表）。
- 实施改动的同时，核对二楼链路共用 `leadingSafeTop` 的三处（预览起点、指示器 insetTop、二楼阈值换算）是否需要同步调整。
- 改完跑库侧 build / test，并按项目约定编译 `demo/`（先 `pnpm run build` 再 `pnpm --filter mp-taro-kit-demo build:weapp`），核对 `demo/dist/` 实际值。
- 涉及对外行为变化时同步 `docs/` 下受影响文档与 `docs/api/exports.md` 口径。

## Next

- `git show 6fc852d --stat` 与 `git show 6fc852d` 通读该提交全貌，弄清 `leadingSafeTop` 当时治的具体问题（它同时改了 motion-scroll 与二楼安全区，可能不止「转圈顶进状态栏」一个动机），再向用户回报方案 A 是否安全。

## Process

### 现状口径（已核实，7.1.15）

- `src/kit-page/KitPage.tsx:1309-1314`：`leadingSafeTop = headerOverlay ? topAreaHeight : (isCustomNavigation ? Math.max(0, safeArea.statusBar - topAreaHeight) : 0)`。无 NavBar 时 `headerOverlay` 为 false（要求 `navBarProps !== null`，见 1299 行），无 header 时即等于**纯状态栏高度**。
- `src/utils/safe-area.ts:32-36`：`safeArea.statusBar` 是纯状态栏；「状态栏+导航栏」合计是另一个字段 `safeArea.top`，只在**用了我们 NavBar** 的首帧兜底（`KitPage.tsx:1305-1306`）参与，无导航栏页面用不到。**所以「让出导航栏」在代码口径上不成立，只让了状态栏。**
- `leadingSafeTop` 是下拉 loading 与二楼共用的顶部让出量，共四处：刷新 snap `effectiveRefreshSnap`（1315）、二楼预览起点（1356）、指示器 `insetTop`（1978）、二楼阈值换算（1990）。
- 刷新停驻点：`activeSnap` 在 `refreshTriggered || preRefreshSettling` 时取 `effectiveRefreshSnap`（`KitPage.tsx:1879-1885`），即转圈期间内容整体下移「状态栏 + threshold」。
- 默认值：`pullDownRefresh.threshold` 45px、`maxDistance` 90px（`src/config/kit-config.generated.ts:175-176`）；loading 槽高 `restHeight = max(threshold, 56)`（`KitPage.tsx:761`）。

### 为什么视觉上像「导航栏也被让了」

转圈期间白区 ≈ 状态栏（约 47px）+ threshold（45px）≈ 92px，碰巧几乎等于「状态栏+导航栏」（约 95px），再叠加 loading 槽自身高度，看起来就是整条导航栏被让出。多出来的部分是刷新停驻距离本身，不是导航栏。

### 口径是什么时候变的（git 实证）

| 版本 | 刷新停驻点（无导航栏、自定义导航） | 证据 |
|---|---|---|
| ≤ 7.1.9 | `threshold`（45px），不让状态栏 | `git show 56699da:src/kit-page/KitPage.tsx` 中 `activeSnap` 停驻取 `refreshThreshold` 本身 |
| 7.1.10+ | `leadingSafeTop + threshold` | 提交 `6fc852d`（2026-12-31，"fix(kit-page,motion-scroll): 下拉刷新几何、单层露出画布与二楼安全区治本修复，softMax 阻尼返修（7.1.10）"）引入 `leadingSafeTop` 并加进刷新 snap |

**结论：是库侧 7.1.10 的行为变化，不是消费端自己改的**；消费端除非显式配置 `pullDownRefresh.threshold`，否则升级 7.1.10+ 即出现该现象。

### 候选方案（用户拍板后执行）

| 方案 | 做法 | 效果 | 代价 / 风险 |
|---|---|---|---|
| A | 无导航栏页面不把状态栏计入停驻点（回到 ≤7.1.9 行为） | 白区缩回 45px | 转圈指示器可能顶进状态栏——正是 7.1.10 治本修复疑似针对的问题，**动手前必须先读 `6fc852d` 确认** |
| B | 保留状态栏让出，但无导航栏页面用更小的默认 threshold | 白区明显变小，指示器仍在状态栏下方 | 无导航栏/有导航栏两套默认值，需登记配置与文档 |
| C | 维持现状 | — | 消费端可经 `pullDownRefresh.threshold` 自行调小 |

### 其他已排除项

- 早期疑似的「无头页面让出 statusBar+navbar」不成立：`resolvePullBackdrop` 的 `hasNavBar` 只影响底板回落色（`pull-down-policy.ts:93`），不影响几何；`pull-down-policy.ts` 内无任何导航栏高度参与阈值计算。
- Hindsight 记忆页检索无此决策的专门记载，口径以代码与 git 为准。

## Conclusion

尚未实施修改。已查明：现象源于库侧 7.1.10（`6fc852d`）把刷新停驻点从 `threshold` 改为 `状态栏 + threshold`；代码口径只让了状态栏，「像让了导航栏」是 92px ≈ 状态栏+导航栏 的视觉巧合。待用户在方案 A/B/C 中拍板，并先核实 `6fc852d` 的修复动机再动手。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id <id> --note "...". -->
- 2027-01-01 12:51:58 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已登记前因后果与证据：现象源自 7.1.10(6fc852d) 把刷新停驻点改为 状态栏+threshold；方案 A/B/C 待用户拍板，下一步先读 6fc852d 确认修复动机
