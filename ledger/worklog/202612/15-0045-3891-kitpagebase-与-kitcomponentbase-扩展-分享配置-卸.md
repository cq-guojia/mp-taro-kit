# 20261215-0045-3891-kitpagebase-与-kitcomponentbase-扩展-分享配置-卸: KitPageBase 与 KitComponentBase 扩展：分享配置、卸载逻辑、业务定制槽位

- **Tags**: 调研, 设计, 页面基类, 分享配置, 业务槽位
- **Status**: doing · 2026-12-15 03:34:58 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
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
- [ ] 第 2 项·分享设置：库只做配置与透传，「分享到哪儿」由消费方在配置里定、由用户选；默认关闭 = 未声明分享配置就保持小程序原生行为。内容必须在点击那一刻求值：静态对象 / 同步 resolver / 按钮 key 分流 / 具名槽位都要提供，异步素材先落 state 再同步读；首版只承诺微信，其他端字段透传。插件注入、hook owner 与 API 细节按下面「推荐契约」待用户确认后落码。
- [ ] 第 3 项·业务定制槽位：`createKitPageBase(behavior)` 工厂生成定制基类，在相位钩子里读页面实例字段；两套业务 = 两次工厂调用；「拒绝即停」语义按用户后续确认再加。
- [x] loading 按页归零：已确认 `KitPage.tsx:194-206` + `loading/state.ts` 处理完毕，不进本任务范围。

## Next

第 2 项·分享设置：专家复审后收敛为下面一套契约。**默认关闭、目的地由消费方定、动态点击求值、必须留扩展槽位**已是用户拍板，不再重问；下列 API 形态与插件注入范围仍需用户确认，确认前不落码。

**推荐契约（未落码）**：

1. 细出口 `mp-taro-kit/share`（零 Taro）：导出 `KitShareContent`（title / imageUrl / path / params）、`KitShareContext`（`from: 'menu' | 'button'` + `target.dataset` 透传）、`KitShareResolver` / `KitShareSource`、`resolveShare(ctx, pageSource)`、`registerShareSlot(key, source): dispose`、`useKitShare(source)`、`resetShareForTests()`。合并顺序：页面 source → 具名槽（后注册覆盖），无内容返回 `undefined` = 原生默认；不设计 async resolver，因为 `onShareAppMessage` 不等待 Promise。
2. 页面接线：class 页面只写 `share?: KitShareSource` 字段；`KitPageBase` 构造期登记的是「点按时读 `this.share` 的闭包」，不在基类定义 `onShareAppMessage` 方法（否则所有 class 页都会被 Taro 识别为可分享，破坏默认关闭），也不在构造期读派生类字段。函数组件用 `useKitShare` 在 effect 登记求值器闭包。菜单与按钮共用同一回调，按钮 `data-share-key` 选 `byKey` / 具名槽；`path` / `params` 只透传，不编码 `_inviter`、不硬编码业务落地页。
3. 唯一 hook owner：只有 `KitPage` 内挂一个 `Taro.useShareAppMessage` 桥接（组件出口 Taro 直连 5→6，同步 `docs/api/platform.md` 与 `app.md`）。Taro `safeExecute` 执行全部回调但只返回 `res[0]`，顺序不可靠，因此受支持路径禁止消费方再挂 hook；未配置返回 `undefined` 是显式结果，不是被吞。不用 `KitPage` 的页面需自己挂桥接，否则分享不生效。
4. 注册与回收：按页 key 沿用 `currentPageKey()`；`registerShareSlot` 捕获注册时的 key + token，`dispose` 按 key + token 双身份校验删除，和 `deletePageGates` 同口径，卸载时不重读栈顶 key；进 `resetKitForTests()`。
5. 插件注入（待授权范围确认）：只对「声明了 share 变量且未写 `useShareAppMessage` / `onShareAppMessage` 字面量」的页面，在微信产物注入 `enableShareAppMessage: true`；其他页面不动，非微信端不写 flag。上一轮那句「授权改」发生在解释含义之前，按摘要标记仍为未确认，不自动续期。
6. 出口与验证：`package.json#exports` 加 `./share`，`scripts/check.mjs` 必需清单、`tests/tree-shaking.test.mjs` 探针、`docs/api/share.md` / `exports.md` / `app.md` / `platform.md` / `docs/README.md` / `docs/architecture/overview.md` 同步；测试覆盖点击时求值、按页隔离、stale token 不误删、fallback 复位、无 Taro、唯一 hook；最后按门禁顺序 build → demo build（不改展示页）→ test → guard → pack → docwriter check → codelint，并核对 `dist/share/*` 产物。

**用户 2026-12-15 追问后的表达要求**：不要在问答控件里逐项追问，改为在对话里一个一个讲；用户确认后仍**不直接落码**，先把消费端最小用法示例给他看，确认用法再决定实现。朋友圈按用户口径只透传字段，不实现、不承诺。

**仍待用户确认（对话里逐项讲，不用问答控件）**：①是否按「单一 hook owner + 同步 resolver + 具名槽位」契约落码；②是否授权插件按第 5 点的限定范围注入 `enableShareAppMessage`；③是否接受 `KitPageBase` 增加 `share` 字段并在构造期登记「点击时读 `this.share`」的闭包（不在基类定义 `onShareAppMessage` 方法，仍零 Taro import）。

**用户 2026-12-15 对示例的反馈与 API 收敛方向（讨论稿，未确认、未落码）**：用户指出 `byKey`、`registerShareSlot`、`useKitShare` 三套写法混乱，要求组件与页面使用同一套配置。收敛方向：

1. 映射名待用户选择：`overrides` 因不体现“动作触发”被用户否掉，撤回；已调研成熟用法并给候选，推荐 `triggers`（被按钮/动作触发时取对应配置），其余候选 `actions` / `on` / `byTrigger` / `triggerOverrides`。以下暂用 `triggers`：`share.triggers.invite` 的 key 对应按钮上的 `data-share-key`；里面可写多个，每项是对象或函数；缺的字段按字段继承，显式 `false` 回到平台默认。
2. 去掉 `registerShareSlot` 这层槽位概念；组件配置必须写在组件内部，不回到页面写。页面与组件配置形状统一：class 写 `share = {...}` 字段，函数组件/函数页面用 `useShare({...})`；函数组件因为没有类字段，才需要 hook，不是第二套配置。组件顶层字段是组件内公共默认（5 个按钮共用），`triggers` 是各按钮的自定义；组件配置只服务组件内分享按钮，不污染页面默认，不靠层级猜；组件不写配置时按钮走页面默认。
3. 总配置只是默认值，不是开关：初始化总配置不打开任何页面分享，页面/组件仍须显式声明 `share: true` 或配置对象才开；不写 `share` 默认就是关，写 `share: false` 效果相同，文档不单列。页面 `share: true` 用总配置/平台默认；页面对象逐字段覆盖总配置。
4. 继承顺序：按钮 `triggers[key]` → 组件顶层默认 → 页面顶层默认 → 总配置 → 平台默认；字段不写按此顺序继承，字段写 `false` 跳过总配置回平台默认。平台默认：`title` 当前页标题、`imageUrl` 页面截图、`path` 当前页完整路径（含当前参数）、`params` 不追加。
5. 总配置位置：`app.tsx` 的 `createKitApp(App, { share: {...} })` 选项里配一次（现有消费入口见 `demo/src/app.tsx:30-33`、`docs/api/app.md:7-16`）；页面/组件只写自己的覆盖项。动态内容仍是点击时求值，按钮覆盖同样按字段合并。
6. 组件里的分享按钮不配置 `path` 时：先继承组件默认/页面默认/总配置的 `path`，都没有才用当前页面 URL（组件没有自己的页面 URL）。分享只由按钮触发，不按“打开组件再分享”的层级推断，按钮 key 决定取哪份覆盖。
7. 老项目核对：`pagebase.ts:162-207,241-259` 的 `onShareApp = true` 表示当前页含参分享、`imageUrl` 注释「不传默认配置图片 / null 当前页截图」、全局 `ShareConfig` 提供 Title/Page/Image_Url；迁移版 `use-page-base.ts:192-240` 的 `true` 也是当前页含参。新契约保留这些默认语义，但把 `null`/`'true'`/魔术值换成明确字段与 `false`。


## Process

**三方专家只读评审（2026-12-15）结论汇总：**

| 问题 | 平台专家 | 架构专家 | 迁移专家 |
|---|---|---|---|
| 分享 | Taro 默认**不注册**分享钩子：页面 config 的 `enableShareAppMessage: true` 或页面源码出现 `onShareAppMessage`/`useShareAppMessage` 字面量才挂载（`node_modules/@tarojs/runtime/dist/runtime.esm.js:4493-4513`）；hook 在提交期注册、回调在点击时求值；`safeExecute` 对多 hook 只取 `res[0]`。推荐库出零 Taro 的类型/纯函数/页级注册表，app 层唯一桥接调 `Taro.useShareAppMessage`，每页 config 显式开 flag。 | faces 注入分享注册**不可行**（hook 只能在提交期调，`configure()` 是初始化期）；分享若需平台调用应加可选 face 且保持库零 Taro（`docs/api/platform.md:81-86`）。 | 老 `PageBase.onShareAppMessage`（`pagebase.ts:162-207`）+ 全局 `APPConfig.ShareConfig`（`utils.ts:586-587`）是底座集中实现、页面只写变量；迁移项目保留为 `buildShareContent`（`use-page-base.ts:187-241`），砍掉组件级 sharekey（零消费）。「默认关闭」表述不准：库侧默认开，真正开关是页面 config。 |
| 卸载 | Taro 卸载顺序 `useUnload → React componentWillUnmount → removePageInstance`（`@tarojs/plugin-framework-react/dist/runtime.js:667-687`）。现有功能不会坏，但 `page-gates.ts:43-48` 的 `byPage` Map 随每次导航无界增长是真泄漏；加分享注册表必须配套清理。Loading / dialog 已由各自 effect 回收，Toast 跨页交接不能依赖卸载清。 | `KitPageBase.start()` 相位悬挂时闭包持有页面；需在卸载时 resolve 未兑现相位并置 `stopped`。 | 老 `componentWillUnmount`（`pagebase.ts:154-160`）清的是三相轮询标志（`PageState.Pre('DELETE')`）、`PageStore` 整槽（全局事件/分享函数/防连击）、`LoadingP(0)`、业务钩子。业务 `onWillUnmount` 全为空，「弹窗是否亮」印象不成立；最接近的是 LoadingP/PageStoreClear 的遮罩与回调注销。迁移项目改为 settle + gate 删除 + mountedRef，更优。Kit 缺按页 gate 删除、卸载钩子、超时与失败护栏。 |
| 业务定制 | — | 构造时序坑：`KitPageBase` 构造函数同步段 `super → setPageGates → start()`（`KitPageBase.tsx:42-53`），但 `start()` 里 `await getStartupReady()`（:64）把 `onWillMount` 推到微任务，所以**构造期读不到页面实例字段，相位期读得到**。推荐方案 C：`createKitPageBase(behavior)` 工厂，在相位里读 `this`；两套业务 = 两次工厂调用。全局单槽只能一套业务，页面级 static 配置没消除重复。现有 `router.beforeEach` 明示不是权限闸门（`docs/api/router.md:85`）。 | 老 `pagePermission → Utils.Permission('R',{Next}) → auth 页 + Next 回跳`（`pagebase.ts:89-93`, `utils.ts:462-489,597-673`）；迁移拆成 `permission 变量 → ensure → setPagePermissionDeniedHandler`（`use-page-base.ts:313-325`），但两个 handler 当前未装配、跳转链路未接通。`_inviter`、Init `_to`、`APPConfig.ShareConfig` 快照、具体权限键与 auth 页协议属业务专属，不进通用 kit。 |

**第二轮专家复审（动态分享与扩展槽位，2026-12-15）**：用户追加确认「图片可能在用户操作后生成」「点按钮后分享语不一样」，并明确纠正「消费方没有需求所以不提供槽位」的判断——kit 要把能想到的扩展点都提供给消费方，老项目只是最小功能需求，写法不合理就重构。三位专家重新只读评审后收敛：

| 问题 | Taro 平台专家 | kit 架构专家 | 迁移重构专家 |
|---|---|---|---|
| 形态 | 配置对象 + 函数为主、按页具名槽为辅；`buildShareContent(config, trigger, slots)` 在点击回调里求值，按钮 `dataset.shareKey` 选 `byKey`。 | 新增细出口 `mp-taro-kit/share`：`KitShareSource = KitShareContent \| KitShareResolver`，`registerShareSlot(key, source): dispose`、`useKitShare(source)`；核心是「值在点击时读」而非注册时读。 | 老项目真实价值只有「点击时求值 + 按来源分流」（`pagebase.ts:162-207,256-259`）；`Share.tsx` 不是内容源。应保留该内核，换掉 `true/'true'/null` 魔术值、`pageID:name` 全局字符串表和写死的 `_inviter` / `_to` / `APPConfig` 快照。 |
| hook 冲突 | `createTaroHook` 在 `useLayoutEffect` 把回调 append 到页面数组、id 取 `React.useContext(PageContext)`（`@tarojs/plugin-framework-react/dist/runtime.js:48,54-72,113`）；`safeExecute` 跑全部但只 `return res[0]`（`@tarojs/runtime/dist/runtime.esm.js:4271-4285`），注册顺序不可靠。唯一解法是库桥接独占 hook，消费方走配置/槽位，不靠顺序。 | 不在 faces/app 层注入：`configure()` 是初始化期，hook 是提交期；`KitPage` 内单一 `ShareBridge` 是唯一 owner。 | 页面级 `onShareAppCustom` 与组件级 `ShareConfigCustomKey`（`componentbase.ts:22,67`、`utils.ts:589-596`）两套 API 合成一套类型化具名槽即可，老项目组件级通道实际零消费，但「零消费」只能驱动重构写法，不能驱动删能力。 |
| 槽位与回收 | `useShareSlot(key, provider)` 与 `byKey` 共用按页 key 空间，卸载按 key 回收；比老 `PageStore` 全局表干净。 | 复用 `createSingleton('share')` + `currentPageKey()`，注册时捕获 key + token，`dispose` 双身份校验，照 `page-gates.ts:63-75`；不新增 ShareContext，不复用 app 级 `router.extend`（无注销、按页高频变化）。 | 结构化字段替代魔术值；业务身份/落地页/活动配置改为业务在 resolver 里现取，kit 只提供合并与规范化。 |
| 边界 | 微信按钮 `res.target.dataset` 由 runtime 补齐（`runtime.esm.js:4502-4508`）；`@supported weapp`（`taro.hooks.d.ts:41-45`）。其他端只透传字段，不承诺 flag/dataset/朋友圈。 | class 派生字段在 `super()` 后才初始化（`KitPageBase.tsx:45-89`），所以基类不在构造期捕获 `this.share`，只在点击时读；异步素材先落 state。 | 迁移项目 `share: (res) => content`（`use-page-base.ts:187-241,466`）已证明单函数 + 点击求值 + 来源分流可行；补回类型化组件槽与可注入兜底即可。 |

该轮结论纠正了此前「没看到需求就不提供槽位」的倾向：保留能力、重构写法。全程只读，未改源码/文档/演示站；上面 Next 的推荐契约即据此收敛。

**第 1 项实现与验证（2026-12-15）**：`page-gates.ts` 的 `setPageGates` 改为返回登记 key，新增 `deletePageGates(key, gates)` 按 key + 门对象身份双重校验删除（空身份放回 `OPEN_PAGE_GATES`）；`KitPageBase` 构造期记下 key/门对象，新增 `componentWillUnmount` 先置 `stopped`、兑现三相再注销本页表，`start()` 在 init await 后补 stopped 检查防卸载后调钩子；`tests/startup.test.mjs` 补四组断言（两页互不误删 / 严格模式重登记 / init 期卸载兑现 / fallback 回收）。产物核对：`dist/kit-page/page-gates.js:50` 有 `deletePageGates`，`dist/kit-page/KitPageBase.js:87` 调用它。演示站 `lifecycle-base` 页只在文案里提到基类、未 import，故 `demo/dist/` 无基类代码可核，demo 编译本身通过（12.77s，产物齐全）。

门禁：`pnpm run build`（548 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（641/641 通过）→ `pnpm run guard` → `pnpm pack --dry-run` 全过；`docwriter check` 29 篇通过（68 条既存 WARN）；`koc-codelint` 4 个改动文件六层全过。

**必须守住的项目约束**：库零 Taro import；组件出口仅 5 处 Taro 直连（`docs/api/platform.md:48-53`）；新能力按用途给细粒度出口，不能只挂 `kit-page`/`app`（`AGENTS.md:17-21`、`docs/api/exports.md`）；`createSingleton` 是槽位基础设施（`src/utils/singleton.ts:9-22`），新增注册表须进 `resetKitForTests`；相位表按 `currentPageKey()` 分表（`src/kit-page/page-gates.ts:30-54`），不是按原生实例 WeakMap。

## Conclusion

调研与专家讨论完成，用户已拍板方向，当前进入第 1 项实现。三项结论：

1. 分享：能做，首版微信端做扎实，其他端只透传字段、不承诺；库只出配置与点击时求值，目的地由消费方定，默认不开分享。`KitPage` 内单一 Taro 桥接独占 res[0]；静态对象、同步 resolver、按钮 key 分流、具名槽位都必须提供，不能因「目前零消费」删扩展点。插件注入范围仍待确认，不按上一轮解释前的「授权改」自动生效。
2. 卸载：业务卸载钩子不做（老项目业务 `onWillUnmount` 全空）；loading 按页归零已由 KitPage 处理；唯一要补的是相位表按登记身份回收 + 卸载时 settle 门，防止表项无界增长与子组件悬挂。
3. 槽位：`createKitPageBase(behavior)` 工厂生成定制基类，页面仍继承底座、只多写一个工厂调用；权限只是示例，需求不锁死在权限上。

已纠正一条过时 Hindsight 记忆（基类目录 / WeakMap 相位表），并纠正一轮「没需求就不给槽位」的错误倾向。三项按 1 → 2 → 3 顺序交付：第 1 项已落码、过全部门禁且用户已验收；第 2 项按 Next 等用户确认推荐契约后落码，第 3 项随后继续。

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
- 2026-12-15 02:58:12 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 补录第二轮专家复审结论：分享改为点击时求值+单一hook owner+具名槽位，纠正无需求不给槽位的判断；Next 收敛为细出口 mp-taro-kit/share 与 3 项待确认，未改源码
- 2026-12-15 03:04:08 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户要求改为对话逐项说明、确认后先给消费端最小用法再落码；纠正基类方案：不在 KitPageBase 定义 onShareAppMessage，改构造期登记点击时读 this.share 的闭包，避免默认关闭被破坏
- 2026-12-15 03:19:14 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户反馈收敛分享 API 讨论稿：去 byKey/registerShareSlot/useKitShare，统一 share/useShare + buttons；补全局默认、true/false、字段继承与 false 回平台默认语义；核对老项目默认行为，未落码
- 2026-12-15 03:24:55 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户澄清修正讨论稿：总配置只当默认不启用分享；命名推荐 variants；配置位置 app.tsx 的 createKitApp share 选项；组件按按钮 key 选变体而非层级猜，缺 path 用当前页 URL
- 2026-12-15 03:31:49 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户反馈再收敛讨论稿：映射命名推荐 overrides；组件配置写在组件内、不写 share 默认即关；明确 overrides→组件→页面→总配置→平台默认继承顺序；未落码
- 2026-12-15 03:34:58 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户否掉 overrides（未体现动作触发），调研成熟命名后给候选并将工作稿暂改 triggers，待用户选定；未落码
