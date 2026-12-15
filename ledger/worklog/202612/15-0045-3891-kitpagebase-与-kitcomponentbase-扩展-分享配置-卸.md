# 20261215-0045-3891-kitpagebase-与-kitcomponentbase-扩展-分享配置-卸: KitPageBase 与 KitComponentBase 扩展：分享配置、卸载逻辑、业务定制槽位

- **Tags**: 调研, 设计, 页面基类, 分享配置, 业务槽位
- **Status**: doing · 2026-12-15 02:43:11 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-15 00:45:04 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户 2026-12-15 原话要点：`KitPageBase`（页面基类）与 `KitComponentBase`（子组件基类）已做好，但消费方还要定制业务方式，提出三个问题，要求先调研、建任务认领、组织专家讨论，再决定是否实现。**用户明确强调：权限只是举例，不能把需求定死到这个例子上。**

1. **分享配置**：分享是不是也由底座实现？提供开关与分享设置，避免每个三方平台各写一遍。用户定性：「对所有小程序来说，本质上是分享的**配置**，而不是分享的实现」——分享什么图、什么链接、什么页面；默认可能关闭，通过页面一个变量打开；并问 Taro 框架是否需要某种匹配。
2. **页面卸载逻辑**：老项目页面卸载时执行一些命令（用户印象是「处理弹窗是否要亮」），现在是否还要保留，需查原逻辑确认。
3. **业务定制**：现在要定制只能写自己的类继承底座、再让所有页面继承这个类，不优雅。希望开放「槽位」：在配置处注入业务行为，页面仍继承底座。用户想的几种形态都要保留可能：大多数场景注册一个统一配置 base；特殊场景两个不同业务 base，用通用函数 + 每页传参；或继承时传参查找对应内容。**权限场景（每页判断能否进入、无权限跳哪里、页面写一个变量即生效）只是示例，需求范围是通用业务注入能力。**

调研对象：`/code/open-lab/mp-taro-kit`（现网 kit）、`/code/koc/koc-weapp/koc-weapp-zuche-user`（老项目）、`/code/koc/koc-weapp/koc-weapp-zuche`（迁移项目）。三方只读核对，未改任何源码/文档/演示站。

> 🧠 **From Hindsight memory（kp-6ed5c75d766c484184052aa12a31d6d5）** — 参考项目为 `koc-weapp-zuche-user`、`koc-weapp-zuche`、`dsh-plugin-core`；方向是「构建标准而非搬运旧实现」，且宿主能力靠 `configure(faces)` 注入。另一个记忆页（kp-fba93b5d01fd4e30a1a01cfdb2e0fd9f）关于 `src/page-base/` 与 WeakMap 的说法经源码核对已过时，已单独写入 Correction 文档纠正。

## To Do

用户 2026-12-15 第二轮拍板：三项按依赖排序，**一项一项做，先做相位表回收**；分享先做微信端，其余端能匹配多少算多少（不承诺全端），配置槽位和代码要写清楚，不做「最小改动 + 随手扔文件」。

- [x] 第 1 项·相位表回收（用户已验收）：按登记 key + 门对象身份双重校验删除，卸载时 settle 未兑现门并置 `stopped`；不按卸载时的栈顶 key 删。单测与全链路门禁已过。
- [ ] 第 2 项·分享设置：库出零 Taro 的配置与拼装、app 层唯一 Taro 桥接；**首版只承诺微信**，`enableShareAppMessage` 逐页声明是硬成本；其余端按 Taro 能匹配的做，不写进承诺；默认值/函数配置形态在实现前再定。
- [ ] 第 3 项·业务定制槽位：`createKitPageBase(behavior)` 工厂生成定制基类，在相位钩子里读页面实例字段；两套业务 = 两次工厂调用；「拒绝即停」语义按用户后续确认再加。
- [x] loading 按页归零：已确认 `KitPage.tsx:194-206` + `loading/state.ts` 处理完毕，不进本任务范围。

## Next

第 2 项·分享设置：先由用户拍板下面 4 个问题，再按「库出零 Taro 配置/拼装 + app 层唯一 Taro 桥接、首版只承诺微信」落码。

**第 2 项实施步骤（规划，未落码）**：

1. 定契约：`src/share/` 新增细出口，导出 `ShareConfig`（title / imageUrl / path / params）、纯函数 `buildShareContent(config, ctx)`、按页注册表 `setShareConfig/getShareConfig`（key 用 `currentPageKey()`，与 loading/toast 同一身份口径），不 import Taro。
2. 定开关：页面用变量声明分享配置；默认关闭。Taro 侧每页 config 必须写 `enableShareAppMessage: true`，库无法代劳——要消除这笔逐页成本只能改 `scripts/plugin/index.cjs` 在构建期按约定注入，需用户单独授权。
3. 桥接：实测 Taro 4.3.2 的 `createTaroHook` 用 React `PageContext` 取页面 id，hook 必须在页面 React 树里调用才挂到本页（`@tarojs/plugin-framework-react/dist/runtime.js:45-90`）；App 根节点不投影成页面树，放 app 层会挂到 `HOOKS_APP_ID` 而失效。改为在 `KitPage` 内挂唯一的 `Taro.useShareAppMessage` 桥接（组件出口 Taro 直连 5→6 处，同步 `docs/api/platform.md` 与 `app.md`），回调期按当前页注册表 → `buildShareContent` → 返回；同页只允许一个分享 hook（`safeExecute` 只取 `res[0]`），没用 `KitPage` 的页面分享不生效，写进契约。
4. 接线与回收：页面配置在构造/相位期登记，`componentWillUnmount` 按第 1 项的 key + 身份口径删分享注册表项；`resetKitForTests()` 补复位。
5. 注册出口：`package.json#exports` 加 `./share`，`scripts/check.mjs` 必需清单、`tests/tree-shaking.test.mjs` 探针、`docs/api/exports.md` 计数、`docs/README.md` 索引、`docs/api/share.md` 新文档、`docs/architecture/overview.md` 能力域。
6. 验证：纯函数拼装/系统参数剔除/未配置返回 undefined、按页隔离、卸载回收、app 桥接只挂一个 hook；再按门禁顺序 build → demo build → test → guard → pack → docwriter check → codelint。

**待用户拍板的 4 个问题**：①「默认关闭」是菜单里没有转发项，还是有转发项但走微信默认截图？②首版只做发给好友，还是同时做朋友圈（iOS 不支持、开发者工具看不到，不承诺）？③配置是否允许函数形态（依赖异步数据 / button dataset）？④是否授权改 Taro 插件在构建期注入 `enableShareAppMessage`，省掉消费方逐页写 config？另需知悉一项硬约束：分享桥接必须在页面树内，故只在用了 `KitPage` 的页面生效，不用 `KitPage` 的页面需自己挂 hook。

## Process

**三方专家只读评审（2026-12-15）结论汇总：**

| 问题 | 平台专家 | 架构专家 | 迁移专家 |
|---|---|---|---|
| 分享 | Taro 默认**不注册**分享钩子：页面 config 的 `enableShareAppMessage: true` 或页面源码出现 `onShareAppMessage`/`useShareAppMessage` 字面量才挂载（`node_modules/@tarojs/runtime/dist/runtime.esm.js:4493-4513`）；hook 在提交期注册、回调在点击时求值；`safeExecute` 对多 hook 只取 `res[0]`。推荐库出零 Taro 的类型/纯函数/页级注册表，app 层唯一桥接调 `Taro.useShareAppMessage`，每页 config 显式开 flag。 | faces 注入分享注册**不可行**（hook 只能在提交期调，`configure()` 是初始化期）；分享若需平台调用应加可选 face 且保持库零 Taro（`docs/api/platform.md:81-86`）。 | 老 `PageBase.onShareAppMessage`（`pagebase.ts:162-207`）+ 全局 `APPConfig.ShareConfig`（`utils.ts:586-587`）是底座集中实现、页面只写变量；迁移项目保留为 `buildShareContent`（`use-page-base.ts:187-241`），砍掉组件级 sharekey（零消费）。「默认关闭」表述不准：库侧默认开，真正开关是页面 config。 |
| 卸载 | Taro 卸载顺序 `useUnload → React componentWillUnmount → removePageInstance`（`@tarojs/plugin-framework-react/dist/runtime.js:667-687`）。现有功能不会坏，但 `page-gates.ts:43-48` 的 `byPage` Map 随每次导航无界增长是真泄漏；加分享注册表必须配套清理。Loading / dialog 已由各自 effect 回收，Toast 跨页交接不能依赖卸载清。 | `KitPageBase.start()` 相位悬挂时闭包持有页面；需在卸载时 resolve 未兑现相位并置 `stopped`。 | 老 `componentWillUnmount`（`pagebase.ts:154-160`）清的是三相轮询标志（`PageState.Pre('DELETE')`）、`PageStore` 整槽（全局事件/分享函数/防连击）、`LoadingP(0)`、业务钩子。业务 `onWillUnmount` 全为空，「弹窗是否亮」印象不成立；最接近的是 LoadingP/PageStoreClear 的遮罩与回调注销。迁移项目改为 settle + gate 删除 + mountedRef，更优。Kit 缺按页 gate 删除、卸载钩子、超时与失败护栏。 |
| 业务定制 | — | 构造时序坑：`KitPageBase` 构造函数同步段 `super → setPageGates → start()`（`KitPageBase.tsx:42-53`），但 `start()` 里 `await getStartupReady()`（:64）把 `onWillMount` 推到微任务，所以**构造期读不到页面实例字段，相位期读得到**。推荐方案 C：`createKitPageBase(behavior)` 工厂，在相位里读 `this`；两套业务 = 两次工厂调用。全局单槽只能一套业务，页面级 static 配置没消除重复。现有 `router.beforeEach` 明示不是权限闸门（`docs/api/router.md:85`）。 | 老 `pagePermission → Utils.Permission('R',{Next}) → auth 页 + Next 回跳`（`pagebase.ts:89-93`, `utils.ts:462-489,597-673`）；迁移拆成 `permission 变量 → ensure → setPagePermissionDeniedHandler`（`use-page-base.ts:313-325`），但两个 handler 当前未装配、跳转链路未接通。`_inviter`、Init `_to`、`APPConfig.ShareConfig` 快照、具体权限键与 auth 页协议属业务专属，不进通用 kit。 |

**第 1 项实现与验证（2026-12-15）**：`page-gates.ts` 的 `setPageGates` 改为返回登记 key，新增 `deletePageGates(key, gates)` 按 key + 门对象身份双重校验删除（空身份放回 `OPEN_PAGE_GATES`）；`KitPageBase` 构造期记下 key/门对象，新增 `componentWillUnmount` 先置 `stopped`、兑现三相再注销本页表，`start()` 在 init await 后补 stopped 检查防卸载后调钩子；`tests/startup.test.mjs` 补四组断言（两页互不误删 / 严格模式重登记 / init 期卸载兑现 / fallback 回收）。产物核对：`dist/kit-page/page-gates.js:50` 有 `deletePageGates`，`dist/kit-page/KitPageBase.js:87` 调用它。演示站 `lifecycle-base` 页只在文案里提到基类、未 import，故 `demo/dist/` 无基类代码可核，demo 编译本身通过（12.77s，产物齐全）。

门禁：`pnpm run build`（548 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（641/641 通过）→ `pnpm run guard` → `pnpm pack --dry-run` 全过；`docwriter check` 29 篇通过（68 条既存 WARN）；`koc-codelint` 4 个改动文件六层全过。

**必须守住的项目约束**：库零 Taro import；组件出口仅 5 处 Taro 直连（`docs/api/platform.md:48-53`）；新能力按用途给细粒度出口，不能只挂 `kit-page`/`app`（`AGENTS.md:17-21`、`docs/api/exports.md`）；`createSingleton` 是槽位基础设施（`src/utils/singleton.ts:9-22`），新增注册表须进 `resetKitForTests`；相位表按 `currentPageKey()` 分表（`src/kit-page/page-gates.ts:30-54`），不是按原生实例 WeakMap。

## Conclusion

调研与专家讨论完成，用户已拍板方向，当前进入第 1 项实现。三项结论：

1. 分享：能做，首版微信端做扎实，其他端按 Taro 能匹配的做、不承诺；库出配置与拼装、app 层唯一 Taro 桥接，页面 config 显式开 `enableShareAppMessage`。
2. 卸载：业务卸载钩子不做（老项目业务 `onWillUnmount` 全空）；loading 按页归零已由 KitPage 处理；唯一要补的是相位表按登记身份回收 + 卸载时 settle 门，防止表项无界增长与子组件悬挂。
3. 槽位：`createKitPageBase(behavior)` 工厂生成定制基类，页面仍继承底座、只多写一个工厂调用；权限只是示例，需求不锁死在权限上。

已纠正一条过时 Hindsight 记忆（基类目录 / WeakMap 相位表）。三项按 1 → 2 → 3 顺序交付：第 1 项已落码并过全部门禁，待用户验收；第 2、3 项按 Next 继续。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261215-0045-3891-kitpagebase-与-kitcomponentbase-扩展-分享配置-卸 --note "...". -->
- 2026-12-15 00:45:04 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created
- 2026-12-15 00:45:20 · claim · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · claimed → doing
- 2026-12-15 00:45:35 · claim · @8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · claimed (cleanup after a partial run)
- 2026-12-15 00:50:37 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 调研完成并落 process 文档：三方只读核对老/迁移/kit 源码，组织 Taro 平台、kit 架构、迁移三位专家评审；结论为分享需逐页 enableShareAppMessage+app 层桥接、卸载缺按页 gate 删除、业务定制推荐 createKitPageBase(behavior) 工厂；5 个开放问题待用户拍板，未改任何源码
- 2026-12-15 01:10:50 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户拍板三项顺序：先相位表回收、再微信优先分享、最后业务定制槽位；已写入 worklog 的 To Do/Next/Conclusion，开始第 1 项实现
- 2026-12-15 01:14:36 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已交付待验收：第 1 项相位表回收落码（deletePageGates 双身份校验 + KitPageBase.componentWillUnmount settle/注销 + 4 组回归），docs/api/app.md 同步；build/demo build/test 641/guard/pack/docwriter check/codelint 全过，worklog 已写过程与证据
- 2026-12-15 02:42:28 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 1 项用户已验收；worklog 补第 2 项六步实施规划与 4 个待拍板问题（默认关闭语义/朋友圈范围/配置函数形态/是否改插件免逐页 config），未落码
- 2026-12-15 02:43:11 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 复核 Taro 4.3.2 运行时：createTaroHook 用 React PageContext 取页面 id，分享 hook 必须在页面树内调用；纠正第 2 项桥接落点为 KitPage 而非 createKitApp，组件直连 5→6 需同步文档，已更新 worklog
