# 20261215-0045-3891-kitpagebase-与-kitcomponentbase-扩展-分享配置-卸: KitPageBase 与 KitComponentBase 扩展：分享配置、卸载逻辑、业务定制槽位

- **Tags**: 页面基类, 分享配置, 业务槽位, 配置收敛, 主题打包
- **Status**: done · 2026-12-16 03:38:24 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-15 00:45:04 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-16 03:38:24 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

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
- [x] 第 2 项·分享设置（已完成落码与全链路验证，待用户验收）：`mp-taro-kit/share` 细出口 + 注册表 + `KitPageBase` / `KitComponentBase` / `useShare` + `KitPage` 单一桥接 + 插件按页注入 + 文档与回归；库只做配置与透传，“分享到哪儿”由消费方在配置里定；不写 `share` 默认关闭，总配置只是默认值不是开关；class 页面/组件写 `share` 字段、函数页面/组件用 `useShare`，点击时求值，按钮 key 对应 `data-share-key` 并走 `triggers`；组件配置写在组件内，缺字段按 trigger → 组件顶层 → 页面顶层 → 总配置 → 平台默认继承，字段 `false` 回平台默认；首版只承诺微信，其他端字段透传。
- [x] 初始化配置入口收敛（用户拍板成熟实践写法，已完成落码与全链路验证，待用户验收）：`createKitApp` 新增 `hostConfig` 根选项，把插件生成的 `HOST_KIT_CONFIG` 从入口独立 `setKitConfig(...)` 调用收敛为根选项注入；保留 `config/index.js` 插件注册、`kit.config.mjs` 唯一差异文件、主题 CSS 编译期 import、`app.config.ts` 的 `darkmode`；不加 `defineKitAppConfig` / `platform.skin` / 新出口。演示站 foundation 页加「初始化配置项」一行一项总览。
- [x] 第 3 项·业务定制槽位（**已完成落码与全链路验证，待用户验收**；命名定为 `behaviors`，工厂方案已作废，见 Next 节「第 3 项·讨论后的方案」）：放弃 `createKitPageBase(behavior)` 工厂（等于让消费方再建一层基类）；改为 `createKitApp` 一处注册 + 页面/组件仍 extends 原基类 + 只写一个字段（`behaviors`）；单套全局注入、多套按页选择并传参；生命周期 `on*` / `after*`，基座机制最前、行为在宿主钩子前后；方法单套直接 `this.<方法>()`、多套 `this.<分组>.<方法>()`。权限只是示例。
- [x] 配置分区命名与入口收敛（2026-12-16 用户拍板并落码）：`createKitApp` 自动注入插件生成的 `HOST_KIT_CONFIG`（消费方不再 import / 传 `hostConfig`）；移除 `faces` / `core` / `storage` / `storagePrefix` / `themeConfig` / 窗口同步开关，`hosts` 改名 `commandHosts`，`theme.onDarkChange` 改名 `onThemeChange` 且保留 `theme` 对象层级；窗口底色始终按自身配置 `platform.weapp.window` 同步；`kit.config.mjs` 顶层新增构建期 `theme: 'auto' | 'light' | 'dark'`（由插件注入对应主题样式，`auto` 支持运行时切换，固定单色锁定运行时模式），`runtime.core` 拆为 `runtime.request { timeout, headers }` / `runtime.router { warn }` / `runtime.storage { prefix }`；`theme/runtime` 出口合并进 `theme/auto`；`configure(faces)` 只收平台实现，统一配置默认值不在其中重复。
- [x] 生命周期中途中止（已落码，待验收）：`stopLifecycle` 停后续相位、`onLifecycleStop` 页面善后、`kitPage.onLifecycleStop` 全局兜底；基类不判断页面是否退出、不告警、不自动跳转，路由由业务负责。
- [x] loading 按页归零：已确认 `KitPage.tsx:194-206` + `loading/state.ts` 处理完毕，不进本任务范围。

## Next

当前下一步：本任务已交付并结案（2026-12-16）。三项能力、初始化配置收敛、演示站与文档同步全部落码、过全部门禁并提交；下面的「第 3 项交接说明」与「讨论后的方案」保留为设计与决策依据，不再代表待办。

### 第 3 项交接说明（给新会话，**工厂方案已作废，以本节后面的「讨论后的方案」为准**）

**一、前因（为什么要做、用户到底要什么）**

- 源头是用户 2026-12-15 原话三问题里的第 3 个（见 Background:18）：现状要定制业务方式，只能自己写一个类继承底座、再让所有页面继承这个类，不优雅。用户要的是在**配置处注入业务行为**的「槽位」，页面仍继承 `KitPageBase`。用户列举的形态都要保留可能：大多数场景注册一个统一 base；特殊场景两个不同业务 base（通用函数 + 每页传参）；或继承时传参查找对应内容。
- **用户两次强调，别定死到权限上**：①「权限只是举例，不能把需求定死到这个例子上」；②第二轮复审明确纠正「消费方没需求所以不提供槽位」的判断——kit 要把能想到的扩展点都提供给消费方，老项目只是最小功能需求，写法不合理就重构（Process:62）。所以这是**通用业务注入能力**，不是权限功能，权限（每页判断能否进入、无权限跳哪、页面写一变量即生效）只是验证用的示例场景。
- 用户拍板三项按依赖排序（Process/Execution Log 01:10:50）：先相位表回收 → 再微信优先分享 → 最后业务定制槽位。第 1、2 项已落码验收/待验收，本项是最后一项，现在轮到它。

**二、为什么排最后、验收时它靠什么（后果与依赖）**

- 槽位要读「页面实例字段」，而这类字段只在相位钩子（`onWillMount` 起，微任务里）才初始化——这个坑正是第 1 项相位表回收时发现的（Process:60）。第 1 项的 `setPageGates` / `deletePageGates` 双身份回收、第 2 项的分享注册表 `key + token` 回收，都是本项可直接复用的基础设施。
- 必须守住（Process:77）：库零 Taro import；新能力给细粒度出口，不能只挂 `kit-page`/`app` 聚合出口；`createSingleton`（`src/utils/singleton.ts:9`）+ `currentPageKey()` 是槽位/注册表基础设施，新增注册表须进 `resetKitForTests`（`src/testing/reset.ts:29`）；相位表按 `currentPageKey()` 分表（`src/kit-page/page-gates.ts:36-60`），不是原生实例 WeakMap。

**三、怎么处理（已收敛的方案 + 待确认项）**

- 方案 C 已由架构专家推荐、两轮评审收敛（Process:60,66-69）：`createKitPageBase(behavior)` 工厂生成定制基类；**在相位钩子里读 `this`**，不在构造期读——`KitPageBase` 构造期同步段 `super → setPageGates → start()`（`src/kit-page/KitPageBase.tsx:50-76`），`start()` 里 `await getStartupReady()`（:87）把 `onWillMount`（:99）推到微任务，派生类字段在 `super()` 之后才初始化，所以构造期读不到、相位期读得到。
- 多业务形态：两套业务 = 两次工厂调用（不用全局单槽，那只能一套；页面级 static 配置没消除重复）。behavior 形态倾向「配置对象 + 函数、按页具名槽」，值在相位/点击时读而非注册时读；结构化字段替代魔术值。
- **待用户拍板后再做**：「拒绝即停」语义（无权限时停在该相位、后续相位不跑）用户说「按后续确认再加」——动手前先问清要不要这一版就做，别默认加。
- **明确不做/别踩**：`router.beforeEach` 不是权限闸门、可被 `skipBefore` 跳过（`docs/api/router.md:85`），不要拿它当拦截入口；不复用 app 级 `router.extend`（无注销、按页高频变化）；老项目的 `_inviter` / `_to` / `APPConfig.ShareConfig` 快照、具体权限键与 auth 页协议属业务专属，不进通用 kit。
- 动手时按项目铁律走：细出口登记 `package.json#exports` + `scripts/check.mjs`（当前 42 条出口）、`tests/tree-shaking.test.mjs` 探针；文档按 `koc-code-docwriter` 建/改并记 changelog；交付前按顺序 `pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test` → `pnpm run guard` → `pnpm pack --dry-run` → docwriter check → `koc-codelint`，并核对 `dist/` 产物。演示站显示页（`demo/src/pages/` 与 `demo/src/catalog.ts`）未经用户明确同意不得改。
- 老项目参考路径（只读核对过，供查证写法，非照搬）：`/code/koc/koc-weapp/koc-weapp-zuche-user` 的 `pagebase.ts:89-93,154-160,162-207,256-259`、`utils.ts:462-489,586-596,597-673`；迁移项目 `/code/koc/koc-weapp/koc-weapp-zuche` 的 `use-page-base.ts:187-241,313-325,466`、`componentbase.ts:22,67`。

### 第 3 项·讨论后的方案（2026-12-15，命名已定为 `behaviors`）

**方向（替换上面的工厂方案）**

- 不做第二层基类：`createKitPageBase(behavior)` 工厂作废。`createKitApp` 一处注册，页面/组件仍 `extends KitPageBase` / `KitComponentBase`，只多写一个字段（暂名 `behaviors`）。
- 单套：`createKitApp({ behavior: {...} })` 全局注入页面和组件，宿主不写选择字段，行为自己读宿主业务字段。
- 多套：`createKitApp({ behaviors: { order: {...}, marketing: {...} } })`，宿主写 `behaviors = { order: { ... }, marketing: {} }` 选择并传参；单套与多套不混用。
- 生命周期：`onWillMount` / `onDidMount` / `onDidShow` + `afterWillMount` / `afterDidMount` / `afterDidShow`；顺序 = 基座机制 → 行为 `on*`（按宿主 `behaviors` 声明序）→ 宿主自己的 `on*` → 行为 `after*` → 兑现相位门。
- `on*` 返回 `false` 中止当前及后续相位；`after*` 返回 `false` 停止后续相位；每个 behavior 单独 try/catch，日志带 behavior 名。
- 方法：多套 `this.<分组>.<方法>()`（如 `this.order.can()`），单套直接 `this.<方法>()`；不合并成无命名空间的 `this.can()`，避免两套同名冲突；分组名是宿主实例上的保留命名空间。
- `this.state` / `this.setState`：行为钩子和方法里的 `this` 是宿主实例，可用；页面 `onWillMount` 可能尚未挂载，不要依赖 `setState`，写普通字段；`setState` 异步，`after*` 读刚 set 的值可能是旧值。
- after 传值：不透传生命周期返回值；页面把计算结果写普通字段让 after 读，或页面调用方法显式传值；`behaviors` 参数每个相位重新读，页面在自身钩子里更新参数后 `after*` 能看到新值。
- 类型：消费方用 `declare module 'mp-taro-kit/kit-page'` 扩展 `KitBehaviorsMap`（params / methods / scope）；单套/多套的键与参数受约束。
- 组件：同一套机制。组件的 `onWillMount` 等的是页面对应相位完成，不是组件自己挂载前；组件侧现有三相位未串联（`src/kit-page/KitComponentBase.tsx:35-37` 三个独立 `then`），落码前必须先补成 will → did → show 链，并处理重复挂载、挂载瞬间快照页面身份与钩子。
- 边界：不接 `router.beforeEach`（不是权限闸门，`docs/api/router.md:85`）；不是安全边界，权限服务端兜底；不加卸载钩子（沿用第 2 项结论）；纯逻辑方法不走注册表，直接导出。
- 注册/回收：注册表跨副本单例，每次 `createKitApp` 重设，不进配置指纹；`resetKitForTests` 复位；HMR 后已挂载页面只有后续相位用新实现。

**命名来源与候选（待用户选）**

| 候选 | 出处 | 语义 | 风险 |
|---|---|---|---|
| `behaviors`（暂定） | 微信小程序 Component/Page `behaviors`（Page 需基础库 2.9.2+） | 生命周期 + 方法 + 数据合并，宿主引用 | 英文观感抽象；和微信平台词同名但能力不等价 |
| `mixins` / `pageMixins` | Vue 2 `mixins`、Mpx `injectMixins`、wepy | 生命周期和方法混入，混入先于宿主 | React 圈对 mixin 有负面印象；Vue 官方列了命名冲突问题 |
| `plugins` / `pagePlugins` | Vue `app.use`、Nuxt `plugins/` | 一次性注册，注入全局能力 | 插件通常是全局安装，不是按页选择；Taro 插件是编译期 |
| `middleware` / `pageMiddleware` | React Router middleware | 导航前后置链，可中止/改跳 | 中间件通常是单条 next 链，不是方法集合 |
| `extensions` / `pageExtensions` | VS Code / 浏览器扩展 | 扩展能力包 | 太泛，没有生命周期/按页选择语义 |

**已拍板 / 落码口径（2026-12-15）**

1. 最终命名：`behaviors`（用户确认）。
2. `scope` 默认 `'both'`：定义了默认页面和组件都生效；只给页面用写 `scope: 'page'`，只给组件用写 `scope: 'component'`。
3. `after*` 三对钩子本版全做。
4. 方法调用：单套直接 `this.<方法>()`；多套 `this.<分组>.<方法>()`。
5. 单套用 `behaviors` 的一套配置形状，多套用 `behaviors` 的分组字典形状；**2026-12-15 追加纠正：原 `behavior` / `behaviors` 双键方案已作废，见 Process「注册选项统一为单键」**。

第 2 项·分享设置：用户 2026-12-15 确认 `triggers` 命名与流程，按下面契约落码（不再重问已拍板项）。

**已确认契约**：

1. 细出口 `mp-taro-kit/share`（零 Taro）：统一配置形状 `KitShareConfig` —— `title` / `imageUrl` / `path` / `params` + `triggers: Record<key, 对象 | 点击时同步函数>`；class 页面/组件写 `share = true | {...}`（或函数逃生口），函数页面/组件用 `useShare(...)`。不写 `share` 或 `share = false` 即关闭（两者等价，文档只教不写）；总配置只是默认值，不打开任何页面。
2. 总配置放 `app.tsx` 的 `createKitApp(App, { share: {...} })`；页面/组件只写自己的覆盖项。字段继承：按钮 trigger 项 → 组件顶层默认 → 页面顶层默认 → 总配置 → 平台默认；组件按钮按 `data-share-key` 匹配 `triggers`，组件配置只服务组件自己的按钮，不污染页面默认；组件不写配置时按钮走页面默认。字段写 `false` 跳过总配置回平台默认。
3. 平台默认：`title` 当前页标题（返回时不传让微信兜底）、`imageUrl` 页面截图（不传）、`path` 当前页完整 URL（含当前参数，剔除 `$taro*` 系统参数）、`params` 不追加。配置 `params` 按 sync 方式编码追加到解析后的 `path`。`triggers` 函数与配置函数在点击分享时求值，不做异步 resolver。朋友圈只透传字段，不实现、不承诺。
4. 页面桥接：唯一 hook owner 是 `KitPage` 内单一 `useShareAppMessage` 桥接；类页面 `KitPageBase` 在构造期登记“点击时读 `this.share`”的闭包并挂实例自身 `onShareAppMessage`（不在原型上定义，保持默认关闭且不破坏 Taro 页面注册），卸载按登记 key + token 回收；`KitComponentBase` 在挂载期登记组件配置闭包，卸载回收。按 `currentPageKey()` 分页隔离；`KitComponentBase` 仍零 Taro import；`mp-taro-kit/share` 也零 Taro import，React hook 仅用 React。
5. 插件注入：仅微信端构建，且只对页面（含其本地依赖）确实声明了 `share` / `useShare`、并且没有手写 `onShareAppMessage` / `useShareAppMessage` 字面量的页面，在页面加载模块注入 `enableShareAppMessage`；其他页面不动，非微信端不写。未声明分享的页面保持原生默认。
6. 出口与验证：`package.json#exports` 加 `./share`；`scripts/check.mjs` 必需清单/出口计数（42 条 = 39 src 入口 + 3）、`tests/tree-shaking.test.mjs` 探针、`tests/startup.test.mjs` 计数断言、Taro 测试桩补 `useShareAppMessage`、`src/testing/reset.ts` 加 `resetShareForTests` + 删除 share 单例；新增 `docs/api/share.md`，同步 `exports.md` / `app.md` / `platform.md` / `docs/README.md` / `architecture/overview.md`。测试覆盖点击时求值、字段继承与 `false` 回平台默认、总配置不启用、组件隔离、按钮 key、按页隔离、token 严格回收、无 Taro、唯一 hook；最后按顺序 build → demo build（不改展示页）→ test → guard → pack → docwriter check → codelint，并核对 `dist/share/*` 与插件产物。

**落码中的实现决定（按用户确认契约细化）**：组件配置以 `triggers` 的 key 归属组件自己的按钮；组件没匹配到 key 的按钮回页面默认；`useShare` 依据是否在 `<KitPage>` 内区分页面级与组件级（分享桥接要求页面用 `KitPage`）；页面/组件都走同一套字段合并与 `resolveShare` 纯函数。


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

**第 3 项·第三轮专家复审（2026-12-15，业务定制槽位）**：用户否掉工厂基类（等于让消费方再继承一层），改为 app 一处注册 + 宿主保持原基类 + 只写一个字段；页面/组件都要支持；追问 after 生命周期、算出来的值怎么传、自定义方法注册在哪。三方只读复审结论：一套注册表 + `scope` 区分 page/component（微信 `Page`/`Component` 共用 behaviors、Mpx `injectMixins` 的 types 先例）；行为 `on*` 在宿主钩子前、`after*` 在后；不透传生命周期返回值（Vue/微信都是 after 读 `this`，且 `setState` 异步）；自定义方法用分组命名空间 `this.<分组>.<方法>()`，不合并成 `this.can()`（Vue 官方把 mixin 方法合并的命名冲突列为主要问题）；`this.state`/`setState` 可用，但页面 `onWillMount` 不依赖 `setState`。平台补充：Taro 4 React 页面不支持 `Page.behaviors`（`createPageConfig` 不复制），只能在基类实现；`KitComponentBase` 三相位目前是三个独立 `then`（`KitComponentBase.tsx:35-37`），落码前必须先串成 will → did → show。

**第 1 项实现与验证（2026-12-15）**：`page-gates.ts` 的 `setPageGates` 改为返回登记 key，新增 `deletePageGates(key, gates)` 按 key + 门对象身份双重校验删除（空身份放回 `OPEN_PAGE_GATES`）；`KitPageBase` 构造期记下 key/门对象，新增 `componentWillUnmount` 先置 `stopped`、兑现三相再注销本页表，`start()` 在 init await 后补 stopped 检查防卸载后调钩子；`tests/startup.test.mjs` 补四组断言（两页互不误删 / 严格模式重登记 / init 期卸载兑现 / fallback 回收）。产物核对：`dist/kit-page/page-gates.js:50` 有 `deletePageGates`，`dist/kit-page/KitPageBase.js:87` 调用它。演示站 `lifecycle-base` 页只在文案里提到基类、未 import，故 `demo/dist/` 无基类代码可核，demo 编译本身通过（12.77s，产物齐全）。

门禁：`pnpm run build`（548 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（641/641 通过）→ `pnpm run guard` → `pnpm pack --dry-run` 全过；`docwriter check` 29 篇通过（68 条既存 WARN）；`koc-codelint` 4 个改动文件六层全过。

**必须守住的项目约束**：库零 Taro import；组件出口仅 5 处 Taro 直连（`docs/api/platform.md:48-53`）；新能力按用途给细粒度出口，不能只挂 `kit-page`/`app`（`AGENTS.md:17-21`、`docs/api/exports.md`）；`createSingleton` 是槽位基础设施（`src/utils/singleton.ts:9-22`），新增注册表须进 `resetKitForTests`；相位表按 `currentPageKey()` 分表（`src/kit-page/page-gates.ts:30-54`），不是按原生实例 WeakMap。

**第 2 项实现与验证（2026-12-15）**：
- 新增 `src/share/`：`types.ts` 公开类型、`resolve.ts` 纯字段合并/求值（`triggers`、`false` 回平台默认、params 追加、错误只记日志降级）、`context.ts` 规整事件与 `data-share-key`（兼容 `shareKey` / `share-key` / `sharekey`）、`platform.ts` 当前页 URL 注入槽、`registry.ts` 按页注册表（页面单槽 + 组件列表、点击时读闭包、key + token 双重回收、事件对象弱缓存去重）、`use-share.ts` 区分页面 / 组件登记、`index.ts` 只导出 `useShare` 与类型；公开出口零 Taro。
- 集成：`KitPageBase` 构造期登记点击时读 `this.share` 的闭包并只在子类原型没有 `onShareAppMessage` 时挂实例自身方法，卸载按登记身份回收；`KitComponentBase` 挂载/卸载登记回收组件闭包，仍零 Taro；`KitPage` 内唯一 `useShareAppMessage` 桥接按页分派；`createKitApp` 新增 `share` 总配置（计入指纹，只当默认）与会话外重绑的当前页 URL 读取器（`src/app/current-page-url.ts`，读 `getCurrentInstance().router` / 页面栈，剥 `$taro*` 系统参数）；`resetKitForTests` 复位分享槽并删对应单例。
- 插件：`scripts/plugin/index.cjs` 新增 `analyzePageShare` / `applyEnableShareAppMessage`，仅 `TARO_ENV === 'weapp'` 且页面（含本地 import 依赖图）声明 `share` / `useShare`、未手写 `onShareAppMessage` / `useShareAppMessage` 时注入 `component.enableShareAppMessage = true`，普通页面与其他端不动；导出辅助函数供单测。
- 出口与测试：`package.json#exports` 增 `./share`（42 条 = 39 个 `src` 入口 + 3）；`scripts/check.mjs` 必需清单同步；`tests/share.test.mjs` 新增 14 条覆盖；`tests/tree-shaking.test.mjs` 增 share 零 Taro 探针与基类零 Taro 断言；`tests/startup.test.mjs` 计数 41→42；`tests/render.test.mjs` 桩补 `useShareAppMessage`。
- 文档：新增 `docs/api/share.md`；同步 `docs/README.md`、`docs/api/exports.md`（42 条 / 39 个 `src` 入口与 share 说明）、`docs/api/app.md`（createKitApp 步骤、`share` 参数、分享配置一节）、`docs/api/platform.md`（分层补 share、组件直连仍 5 处并补分享回调用途）、`docs/architecture/overview.md`（模块、依赖链、能力域补 share）、`docs/development/build-and-test.md`（测试表）。
- 核对修正：源码实际统计组件出口直接 import `@tarojs/taro` 仍为 5 个文件（`ToastHost` / `ContentPopup` / `Segmented` / `KitPage` / `NavBar`），`KitPage` 原本已计入，新增 `useShareAppMessage` 只是同文件内新增回调用途，因此文档保持 5 处并补用途说明，不虚增为 6。
- 最终门禁（清理末尾空白后按顺序重跑）：`pnpm run build` 572 产物 → `pnpm --filter mp-taro-kit-demo build:weapp` 成功（16.18s）→ `pnpm test` 656/656 通过 → `pnpm run guard` 通过 → `pnpm pack --dry-run` 包含 `dist/share/*` 与 `dist/plugin/index.cjs` → `docwriter check` 30 篇通过（69 条既存 WARN，含 exports 树既有 WARN）→ `koc-codelint` 28 个文件六层全过。中途中修掉两条 L1：`src/share/resolve.ts` 的 `hasOwnProperty.call` 改 `Object.getOwnPropertyDescriptor`（ES2020 兼容且过 biome），`scripts/plugin/index.cjs` 的 while 赋值表达式改 `matchAll`。产物核对：`dist/share/*` 齐全，`dist/kit-page/KitPage.js` 有 `useShareAppMessage`，`demo/dist/common.js` 含 share 注册表与桥接，`dist/plugin/index.cjs` 含分享分析与注入逻辑。
- 已知边界（交付说明需如实告知）：未做真机验证；演示站没有声明分享的页面，所以插件 `enableShareAppMessage` 注入只在单测验证分析器/注入函数，未在真实演示站页面走通；首版只承诺微信 `onShareAppMessage`，不实现也不保证 `onShareTimeline`；函数式页面分享回调需用 `<KitPage>` 包一层。

**第 2 项复查与演示站补充（2026-12-15）**：
- 代码复查修复：`KitPage` 将 `PageKeyContext.Provider` 扩到 navBar / 页面子节点 / 浮动列，组件内 `useShare` 能按组件登记，且 `useLoadingState` 在子树内拿到本页；`src/share/resolve.ts` 收紧 `isPlainObject` 只认普通对象，resolver 返回 Promise / Date 等不再误启用分享，`path` 拼接后再次归一带前导 `/`；插件 `shareField` 正则收敛，避免页面本地变量 `share =` 误判，兼容 `public share` 与 `!` 定值。
- 回归测试：`tests/share.test.mjs` 补 Promise / 非普通对象与插件局部变量 / 修饰符用例；`tests/render.test.mjs` 补 `KitPage` 子节点 `usePageKey()` 拿到页面身份用例；总数 656 → 658 全过。
- 演示站：`demo/src/pages/lifecycle-base/index.tsx` 保留原两张卡片与原有列表，每张卡片内新增 `CardHead` 标题「分享」及静态简介（KitPageBase 写法/按钮/继承/开关；KitComponentBase 写法/归属/落回/继承）；`demo/src/catalog.ts` 同步 renderNotes；`docs/architecture/demo-mapping.md` 同步目录说明。演示站 `demo/dist/pages/lifecycle-base/index.js` 已核对含两个 `mptk-card__title` 的「分享」与对应文案（unicode 转义）。
- 文档：`docs/api/share.md` 把 `KitShareResult` 从“内部类型”改为公开类型、错误表明确非普通对象 / Promise；`docs/api/platform.md` 参数表补指向 `app.md` 的 `navBar` / `startup` / `share` 入口并记 changelog。
- 本轮门禁：`pnpm run build` 572 产物 → `pnpm --filter mp-taro-kit-demo build:weapp` 成功（1m24s）→ `pnpm test` 658/658 → `pnpm run guard` → `pnpm pack --dry-run`（含 `dist/share/*`）→ `docwriter check` 30 篇通过（69 条既存 WARN）→ `koc-codelint` 31 个文件六层全过。
- 遗留待用户拍板：初始化默认配置在 demo 的落点建议（用户问是否放到菜单「初始化配置」对应的 foundation 页做简介；本轮只给建议未改该页）。

**初始化配置入口收敛：hostConfig 根选项（2026-12-15）**：
- 用户拍板按成熟实践收敛，先调研再定写法，否决自制 API。查证结论：配置对象作根 Provider / 入口 API 的参数是成熟模式；CSS 皮肤走编译期 import、Taro/WeChat `darkmode` 留 `app.config.ts`，样板由 starter / 模板处理而非核心里塞 hack。据此不加 `defineKitAppConfig`、不加 `platform.skin`、不加 `mp-taro-kit/app-config` 出口，只把 `setKitConfig(HOST_KIT_CONFIG)` 收敛为 `createKitApp` 的根选项。
- 落码：`src/app/create-kit-app.tsx` 的 `CreateKitAppOptions` 加 `hostConfig?: KitConfig`，`createKitApp` 在任何配置读取前 `if (options.hostConfig !== undefined) setKitConfig(options.hostConfig)`；`src/config/kit-config.ts` 注释改为推荐 `createKitApp({ hostConfig })`、`setKitConfig` 保留高级 API；`scripts/lib/kit-config.mjs` 注释同步（该注释改动使生成器输入指纹 `corePath` 变化，六个生成物头部 `@mptk-inputs` hash 刷新、内容逐字未变）。
- 演示站：`demo/src/app.tsx` 删独立 `setKitConfig`，改传 `hostConfig: HOST_KIT_CONFIG`、`themeConfig: HOST_KIT_CONFIG.window`；`demo/src/catalog.ts` 与 `demo/src/pages/foundation/index.tsx` 落「初始化配置项」一行一项静态总览（用户拍板的落点）。演示站显示页文案里「统一配置」仍写 `setKitConfig(HOST_KIT_CONFIG)`，因该 API 仍有效且显示页受 `AGENTS.md` 保护未擅改，已在交付说明中提示用户。
- 测试：`tests/app.test.mjs` 断言 hostConfig 注入早于主题 / 指纹装配；`tests/kit-config-chain.test.mjs` 入口断言改 `hostConfig: HOST_KIT_CONFIG`；`tests/render.test.mjs` 补 `getKitConfig` 断言 `createKitApp({ hostConfig })` 先写配置槽。
- 文档：`docs/api/app.md`（入口示例、内部步骤、参数表、启动示例、场景示例均改 hostConfig，修正 `theme.json` 旧说法）、`docs/api/config.md`、`docs/api/exports.md`（低层主题示例改 `HOST_KIT_CONFIG.window`）、`docs/architecture/demo-mapping.md`、`README.md` 同步并各加 changelog。
- 门禁（改后全链路）：`pnpm run build` 572 产物 → `pnpm --filter mp-taro-kit-demo build:weapp` 成功（仅 Sass legacy-js-api 警告）→ `pnpm test` 659/659 → `pnpm run guard` 通过 → `docwriter check` 30 篇全过（69 条既存 WARN、无 FAIL）→ `koc-codelint` 20 文件六层全过（中途修 `tests/app.test.mjs` 一处 biome 正则空格警告）。产物核对：`demo/dist/app.js` 含 hostConfig 装配流，`init-options` 在 `demo/dist/common.js` 与 `demo/dist/pages/foundation/index.js`（unicode 转义）。未做真机验证。

**初始化配置页 share 行加分享说明跳转（2026-12-15）**：
- 用户要求给 share 也加一个相应 icon，链接到「页面与子组件基类」页，那里有专门的分享配置说明。核对该页：`demo/src/pages/lifecycle-base/index.tsx:19-27`「分享配置」（页面基类用法）与 `:40-48`「分享」（组件基类用法）两节已在，无需另建分享页（页面壳与导航加分享页用户先前说「先不管」）。
- 落码：`demo/src/pages/foundation/index.tsx:38` 的 share 行由 `<Cell title="share" value="全站分享默认内容" />` 加 `isLink onClick={() => open('lifecycle-base')}`，复用与 startup / navBar 相同的 `pagePathOf` + `Taro.navigateTo` 通道；不引入自造图标，沿用 Cell 内置右箭头。初始化配置页仍只保留一行全站默认总览，分享详情留在 lifecycle-base。
- 断言与文档：`tests/ui.test.mjs:936` 把 isLink+open 计数从 2（startup / navBar）改 3（含 share），并加 `:937` 断言 share 跳 `open('lifecycle-base')`；`docs/architecture/demo-mapping.md` 变更日志加一条。
- 门禁（改后全链路）：`pnpm run build` 572 产物 → `pnpm --filter mp-taro-kit-demo build:weapp` 成功（15.91s，仅 Sass legacy-js-api 警告）→ `pnpm test` 659/659 → `pnpm run guard` 通过 → `pnpm pack --dry-run` 通过 → `docwriter check` 30 篇全过（69 条既存 WARN、无 FAIL）→ `koc-codelint` 3 文件六层全过。产物核对：`demo/dist/pages/foundation/index.js` 的 share 行带 `isLink` + `open('lifecycle-base')`（经 `pagePathOf`），三行右箭头齐全；箭头样式属库侧既有 CSS，本轮未改。未做真机验证。

**第 3 项实现与验证（2026-12-15）**：
- 新增 `src/behaviors/`：`index.ts` 公开类型（`KitBehaviorConfig` / `KitBehaviorHooks` / `KitBehaviorHookResult` / `KitBehaviorScope` / `KitBehaviorMethodTable` / `KitBehaviorsConfig` / `KitBehaviorSelection` / `KitBehaviorGroups`；扩展目标 `KitBehaviorsMap` / `KitBehaviorMethods` 必须声明在公开模块里，`declare module` 才能合并，转发声明不生效）；`registry.ts` 跨副本单例（`createSingleton('behaviors')`、单套/多套二选一、hook/method/scope 形状校验、每次 `createKitApp` 整体重设）；`runner.ts` 每宿主一个执行器（相位顺序 `on*` → 宿主钩子 → `after*`、返回 `false` 中止、每个行为独立 try/catch、方法在首个相位注入且宿主同名成员优先）。公开出口零 Taro / React。
- 基类接入：`KitPageBase` 三相位改走新增内部 `src/kit-page/behavior-phase.ts` 的 `runHostPhase`，will 相位挂在 `startup` 门之后；中止后后续相位不再跑钩子但相位门照常兑现；新增 `behaviors` 字段与 `after*` 三对。`KitComponentBase` 三相位由三个独立 `then` 串成 will → did → show 一条链（落码前置），同样接行为执行器。方法类型用类 / 接口合并把 `this.<方法>()` 与 `this.<分组>.<方法>()` 暴露给消费方；`behaviors` 字段只在相位期读取（构造期读不到派生类字段）。
- 装配与复位：`createKitApp` 新增 `behavior` / `behaviors` 选项，在配置指纹之外每次调用 `setBehaviorRegistry`（不传即清空），两者同给当场抛；`resetKitForTests` 复位注册表并删 `behaviors` 单例。
- 出口与测试：`package.json#exports` 增 `./behaviors`（43 条 = 40 个 `src` 入口 + 3），`scripts/check.mjs` 必需清单与计数同步；`tests/behaviors.test.mjs` 10 条（单套顺序与平铺方法、多套声明序与 params 重读、scope、`on*`/`after*` 中止、抛错降级、宿主同名优先、注册校验、复位、createKitApp 接线）；`tests/startup.test.mjs` 出口计数 42→43，组件相位断言改成「子组件三相位串行 + 各自不早于页面同名相位」（页面 show 与子组件 did 的相对顺序不是契约）；`tests/tree-shaking.test.mjs` 增 behaviors 零 Taro / React 探针；总 670/670。
- 类型扩展验证：用临时 tsc 探针跑过 `declare module 'mp-taro-kit/behaviors'` 扩 `KitBehaviorMethods` / `KitBehaviorsMap` 后 `this.can('edit')`、`this.order.mark(2)`、`this.behaviors?.order?.editable` 与 `createKitApp` 的 `params` 上下文推断均成立（探针已删）。
- 文档：新增 `docs/api/behaviors.md`（注册、参数、执行顺序、中止、方法注入、类型扩展、边界），同步 `docs/api/app.md`（步骤 11、两个选项、基类段落里的入口）、`docs/api/exports.md`（43 / 40 与出口树、出口说明）、`docs/README.md`、`docs/architecture/overview.md`（模块表、依赖链、能力域）。
- 门禁：`pnpm run build` 584 产物 → `pnpm --filter mp-taro-kit-demo build:weapp`（17.02s）→ `pnpm test` 670/670 → `pnpm run guard` → `pnpm pack --dry-run`（含 `dist/behaviors/*`）→ `docwriter check` 31 篇全过（70 条既存 WARN、无 FAIL）→ `koc-codelint`：本轮改动全过，仅剩 3 条 `.trae/` 规则与 skill 文件的历史问题（markdownlint MD036 ×2、`docwriter.py` 无执行位），不在本次改动范围，未擅改规则文件。
- 产物核对：`dist/behaviors/{index,registry,runner}.{js,cjs,d.ts}` 齐全；`dist/kit-page/KitComponentBase.js` 有 will → did → show 串行调用；`dist/app/create-kit-app.js` 有 `setBehaviorRegistry`。未做真机验证；演示站未注册行为，demo 编译只验证不回归。

**注册选项统一为单键（2026-12-15，用户否决双名）**：
- 用户指出 `behavior` / `behaviors` 只差一个 S，太容易混，要求同一个名字、换别的方式判断。改法：`createKitApp` 只留 `behaviors` 一个键，可传 `KitBehaviorConfig`（一套配置）或 `KitBehaviorsConfig`（分组字典），联合类型 `KitBehaviorsOption`。
- 判别只认键名：对象里出现 `scope` / `methods` / 六个钩子名任一即单套，否则按键为分组名的字典（`{}` 按空字典）。同一对象里既有一套字段又出现别的分组名，`setBehaviorRegistry` 当场抛，不静默忽略一半；多套分组名因此不能与这些保留键重名。
- 同步：registry 去掉双键互斥分支、加形状判别与保留键报错；`create-kit-app` 只透传 `behaviors`；测试改用单键（10 条，含保留键冲突、空对象、形状判别）；`docs/api/behaviors.md` / `app.md` / `exports.md` / `architecture/overview.md` 同步。临时 tsc 探针验证两种形状在同一个键下都能推断（`params` 上下文类型、`this.can()` / `this.order.mark()`），探针已删。
- 门禁重跑：build 584 → demo build 21.25s → test 670/670 → guard → pack（含 `dist/behaviors/*`）→ docwriter 31 篇全过（70 条既存 WARN）。

**自查与收尾（2026-12-15）**：
- 代码自查：相位顺序、中止、门兑现、单套 / 多套判别、方法注入与宿主优先、注册表重设语义与文档一致。补两处「静默失败」：①多套已注册但宿主 `behaviors` 写成非对象 → 每个宿主告警一次，不再完全静默；②注入冲突告警文案补「行为方法未注入」。
- 测试 10 → 15 条：多套未选择不跑不注入不告警、宿主 `behaviors` 类型写错只告警一次、单套忽略宿主选择、组件方法注入 `this` 绑定、重设注册表对新旧实例的影响（旧实例保留旧方法）。
- 文档补边界：启动失败行为不跑、卸载后不再跑、`render` / 构造期不可用、分组与方法命名冲突、`behaviors` 类型写错的告警；补钩子与 `methods` 必须普通函数写法的说明。
- 终态门禁：build 584 → demo build 19.28s → test 675/675 → guard → pack（含 `dist/behaviors/*`）→ docwriter 31 篇全过（70 条既存 WARN）→ codelint 本轮改动全过，仅剩 3 条 `.trae/` 历史问题。

**配置归属收敛（2026-12-15，`kitPage` 容器）**：
- 用户反馈两轮：①顶层 `behaviors` 看不出只作用于 `KitPageBase` / `KitComponentBase`；②只给 `behaviors` 套 `kitPage` 一层又太深（容器只有一个成员），且 `configureKitPage` 要消费方多 import 一次、多调一次，违背「一个入口搞定」。
- 最终方案：同属 kit-page 域的三项 `share` / `navBar` / `behaviors` 收进 `kitPage` 容器，容器有 3 个成员，不是为一个选项硬加层；顶层从 10 项降到 8 项。架构评审同意，判据是「消费方在 kit-page 域且页面级可覆盖」；`startup`（装配期一次）、`theme`（全库共用、进指纹）、`hosts`（无页面级覆盖）留顶层。
- 落码：`CreateKitAppOptions` 删三项、加 `kitPage?: KitPageDefaults`；四处读取改 `options.kitPage?.x`（指纹 / `setGlobalShareDefaults` / `setBehaviorRegistry` / navBar）；`src/app/index.ts` 导出 `KitPageDefaults`；类型只从 `mp-taro-kit/app` 出，叶子类型仍在各自出口，不新增子路径（出口仍 43 条）。
- 测试：share / behaviors 接线断言改 `kitPage`；`tests/app.test.mjs` 的「app 出口不得出现 KitPage」正则由 `/KitPage/` 收到 `/\bKitPage\b/`，避免误伤同域类型名 `KitPageDefaults`（意图不变，仍禁组件导出）。
- 文档：app.md（选项表 + `kitPage` 子表、步骤 5/9/11、navBar 示例、基类段）、share.md、behaviors.md、nav-bar.md、exports.md、overview.md、README 索引同步。
- 门禁：build 584 → demo build → test 675/675 → guard → pack → docwriter 31 篇全过 → codelint 12 个文件全过。
- 未做：`demo/src/pages/foundation` 的 `createKitApp` 选项总览仍是旧结构（显示页受保护，需用户明确同意才改）。

**demo 同步（2026-12-15，用户已授权）**：
- `demo/src/pages/foundation/index.tsx`：分组由「基础配置 / 分享 / 应用启动 / 导航栏」改为「基础配置 / 应用启动 / kitPage」；`share`、`navBar` 两行移入 `kitPage` 组，新增 `behaviors` 行（值：页面 / 组件基类的钩子与方法，不带跳转，因 demo 暂无行为演示页）；`createKitApp` 展示行 9 → 10。
- `demo/src/catalog.ts:962`：初始化配置卡 hint 「9 项按职责分基础配置 / 分享 / 应用启动 / 导航栏四类」→「10 项按职责分基础配置 / 应用启动 / kitPage 三类」。
- `tests/ui.test.mjs:927-935`：选项清单加 `startup` / `kitPage` / `behaviors`，分组断言改三组，Cell / title / value 计数 13 → 14。
- 门禁：build 584 → demo build 通过 → test 675/675 → 产物核对（foundation bundle 含 `kitPage` / `behaviors` 与新文案，`common.js` 含新 hint）。demo 改动未提交。

**生命周期停止（2026-12-15，已落码待验收）**：
- API：页面 / 组件 `stopLifecycle(payload?)`；`onLifecycleStop(payload)` 返回 `false` 表示自行接管；全局 `kitPage.onLifecycleStop(payload, { route })` 只对页面生效；顺序「页面 → 全局」；payload 引用直传（原始值改不了）；`route` 构造期快照。
- 内部：独立 `lifecycleStopped`，不动 `stopped`（分享仍只看卸载）；停止只 settle 三门、**不删相位表**；`gates.stopped()` 同时认两者；停本页行为链与 loading；组件 stop 只影响自己。
- 不判断页面是否退出、不告警：异步导航没有可靠的「已发起」信号，宏任务时栈可能还没更新，任何自动判断都会误报；按用户“不能 100% 准就不报”的要求删除自动告警，跳转由 `onLifecycleStop` 负责。
- StrictMode：不再依赖「后构造者胜」；`componentWillMount` 按当前身份重新登记相位表并迁移分享注册、清掉旧 key，保证真正挂载的实例最后写入。
- 文件：`src/app/lifecycle-stop.ts`（新）、`src/utils/page-route.ts` 路由 provider、`src/app/current-page.ts` 路由读取、`src/app/create-kit-app.tsx`、两个基类、`runner.halt`、`testing/reset.ts`、`tests/lifecycle-stop.test.mjs`（8 条）、`docs/api/lifecycle-stop.md`（新）+ app / exports / overview / README 索引。
- 门禁：build 587 → demo build → test 692/692 → guard → pack（含 `dist/app/lifecycle-stop.*`）→ docwriter 32 篇 → codelint 18 文件全过。未提交。
- 三轮审查（4 专家 → 修复 → 2 专家 → 修复 → 终审）修复：被覆盖旧实例不再清新实例 loading / 触发全局；StrictMode 下改为挂载时重登记，活实例胜出；全局回调在 await 前取 route、空路由补取且不漂移；`onLifecycleStop` 返回类型放宽为 `unknown`（void 兼容）；page-route provider 抛错降级；组件卸载后 stop 忽略；删除无法 100% 准确的“页面未退出”自动告警；测试补 did/show 停止、行为 on* 停止、回调抛错/卸载、同 key 旧实例、挂载重登记、route 补取；文档同步。
- 第四轮审查修复：`componentWillMount` 迁移身份时无条件 `deletePageGates(previousKey, gates)`——空身份也要回收 fallback，否则 `deletePageGates('')` 分支永不执行、空身份门会一直指向被丢弃的旧实例；`docs/development/build-and-test.md` 测试表去掉「整栈告警」、`tests/lifecycle-stop.test.mjs` 头注释改为「不告警，跳转由业务负责」；`docs/api/app.md` 步骤 5/6 按代码真实顺序对调（`setThemeMode` 在前、`setGlobalShareDefaults` 在后），步骤 2 补 `setDefaultPersistStorage`。门禁重跑：build 587 → demo build → test 692/692 → guard → pack → docwriter 32 篇无 FAIL → codelint 18 文件全过。未提交。
- 演示站补「生命周期停止」静态卡（用户确认）：`demo/src/catalog.ts` 在 lifecycle-base 页新增 `lifecycle-stop` 示例，`demo/src/pages/lifecycle-base/index.tsx` 加对应 CellGroup；内容为调用 `stopLifecycle`、停止范围、页面 / 全局两个善后回调与执行顺序，不做交互演示。build → demo build → 产物核对（`pages/lifecycle-base/index.js` 与 `common.js` 均含新卡）→ test 692/692 → codelint 20 文件全过。
- 初始化配置页 kitPage 组补 `onLifecycleStop` 行（Cell `isLink` 右箭头经 `pagePathOf` 跳 lifecycle-base），createKitApp 配置总览改为 11 项；`tests/ui.test.mjs` 计数与选项清单同步（Cell 15 行、isLink 4 处），`docs/architecture/demo-mapping.md` 目录说明与更新日志同步。全门禁重跑：build 587 → demo build → test 692/692 → guard → pack → docwriter 32 篇无 FAIL → codelint 23 文件全过。

### createKitApp 配置分区重构与审查修复（2026-12-16）

用户最终拍板的消费方契约：

- `app.tsx` 只写 `createKitApp(App, options?)`；`HOST_KIT_CONFIG` 由库内部自动读取虚拟模块并注入，消费方不再 import / 传 `hostConfig`。
- `CreateKitAppOptions` 只剩四项：`theme: { mode, onThemeChange }`、`commandHosts`、`startup`、`kitPage`（`share` / `navBar` / `behaviors` / `onLifecycleStop`）。`theme` 保留对象层级；窗口底色固定按自身配置同步，不再有 `themeConfig` / `syncWindowBackground`。
- `kit.config.mjs` 顶层新增构建期 `theme: 'auto' | 'light' | 'dark'`（默认 `'auto'`），插件按它把对应 `dist/theme/*.css` 前插到 `app-origin`，`auto` 同时支持运行时三态切换；固定单色时运行时锁定对应模式，不能按系统或 `setThemeMode` 切走。
- `runtime.core` 拆成 `runtime.request { timeout, headers }`、`runtime.router { warn }`、`runtime.storage { prefix }`；`headers` 在配置合并与 `setKitConfig` 中均为整表覆盖。
- `configure(faces)` 只注入平台动作；`getConfig` / `CoreConfig` 及 `getConfigure*Override` 移除，`http` / `router` 直接读统一配置；`hosts` → `commandHosts`，`theme.onDarkChange` → `onThemeChange`（含 `ThemeFaces`）。
- `theme/runtime` 删除并合并进 `theme/auto`（明色基线 + `.mptk-dark` / `.mptk-light`）；exports 收敛为 42 条（39 个 src 入口 + config/generated + plugin + package.json）。

落码与同步：

- 代码：`src/app/create-kit-app.tsx`、`src/config/kit-config.ts`、`src/platform/configure.ts`、`src/platform/index.ts`、`src/http/request.ts`、`src/http/client.ts`、`src/router/index.ts`、`src/theme/theme.ts`、`src/theme/auto.scss`（删 `runtime.scss`）、`scripts/lib/kit-config-shape.mjs`、`scripts/lib/kit-config.mjs`、`scripts/gen-kit-config.mjs`、`scripts/plugin/index.cjs`、`scripts/check.mjs`、`scripts/build.mjs`；删除过时 `src/runtime/kit-config.generated.ts`。
- 演示站：`demo/src/app.tsx` 去掉配置 / 主题 import 与旧选项；`settings.ts` 前缀路径改 `runtime.storage.prefix`；初始化配置页收敛为 `theme` / `commandHosts` / `startup` / `kitPage` 7 行；主题配置页改三选一（`theme/light` / `dark` / `auto`）；请求页全局配置改 `runtime.request`；`demo/kit.config.mjs` 注释同步。
- 文档与夹具：`docs/api/app.md`、`config.md`、`platform.md`、`exports.md`、`toast.md`、`docs/architecture/overview.md`、`design-foundation.md`、`demo-mapping.md`、`docs/development/build-and-test.md`、`README.md` 及 config-golden 夹具同步。
- 新增回归：config 校验 `theme` 取值、覆盖文件不写 `theme` 保留默认、`headers` 整表覆盖（`resolveConfig` + `setKitConfig`）、插件 `generateBundle` 注入 light 主题且不含暗色值、运行时主题锁定。

第一轮专家团排查发现并修复：

1. 固定 `light` / `dark` 构建时运行时仍按系统 auto 走：`HOST_KIT_CONFIG` 增加 `theme`，`createKitApp` 据此强制模式并调用 `setThemeLock`；`theme.ts` 增加构建期锁定，`setThemeMode` 不得越锁。
2. 默认 `runtime.request.headers` 为空对象导致生成器拒绝任意宿主请求头：`mergeConfig` 对 `kit.config.runtime.request.headers` 整表覆盖并校验值为字符串；`setKitConfig` 同步整表替换，空表可清旧键。
3. 覆盖文件不写 `theme` 被 `toCanonicalIR` 强制成 `auto`：改为仅在显式提供时写入，保留库默认。
4. `scripts/check.mjs` 回退正则在读旧 `storagePrefix`：改读 `runtime.storage.prefix`。
5. `createKitApp` 静态 import CSS 破坏 CJS 与 Node `require`：改为插件 `generateBundle` 读取主题产物并前插 `app-origin`；移除 `bundle.css` 与 CSS `resolveId`；mini 产物缺 `app-origin` 时显式抛错，主题文件缺失也显式抛错。
6. 主题注入顺序：基础主题前插，宿主差异 `themeCss` 后插；宿主 `app.scss` 可覆盖库默认，`kit.config.mjs` 差异最终胜出。
7. 清理过时产物与文档旧口径：删除 `src/runtime/kit-config.generated.ts`，修正 `src/config/kit-config.generated.ts` 路径；同步 toast / exports / design-foundation / demo request 与 catalog 的旧 `configure(faces, options)`、`hosts`、四选一、`app-theme.scss` 描述。

验证：`pnpm gen:config` → `pnpm run build`（582 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp`（产物含 `mptk-dark`、`theme:"auto"`；临时 `theme: 'light'` 构建实测 `#15181c` 计数 0、`theme:"light"` 后恢复）→ `pnpm test` 697/697 → `pnpm run guard` → `pnpm pack --dry-run` → docwriter check 退出 0（72 条历史 WARN / 0 FAIL）→ codelint 重跑。

### 演示站与文档跟随配置重构（2026-12-16 第二轮排查与收尾）

- 三方只读复查（前端 / 架构 / UX）列出的问题按「必修 / 建议 / 需拍板」分档，行号逐条核对后落码：8 个页面、25 处可见改动，另有 5 页只改元数据（`imports`）。
- 页面改动：初始化配置（副标题「11 项」→ 四项 / 7 行、`kit.config.mjs` 差异键 `window` → `platform`、`theme` 用正式子项名）；主题配置（配置文件示例改作者树 `semantic.light.palette`、链路表补「局部反色」「样式注入」、副标题补固定单色锁定、可配分组补作者树八键）；网络请求（`configure(faces)`、配置来源补标题、补 `runtime.http.dedupe` / `loading`、`runtime.router.warn` 移出、`ErrorKind` 补 `business`）；路由操作（补调用形式与「各跳转的差别」分组、查重块补「基本用法」一行）；页面与子组件基类（`share` 补标题与「字段 false」「useShare」两行、`behaviors` 两形状与方法调用、子组件「前提」改为「未继承时门默认已兑现」）；运行时底座（补 `runtime.storage.prefix`、主题默认值补锁定说明）；Button 按钮（「右上角」→ 右侧浮动列）；首页（主题副标题改中文档名）。用户随后把 `behaviors` 行与 `EXPORT_ROWS` 文案再收紧，保留其改法。
- 覆盖补齐（按现有卡片加行，不新增卡片、不改菜单结构）：`theme/auto` 的 `.mptk-dark` / `.mptk-light` 局部反色、插件注入说明、`theme.mode` 仅 `auto` 生效、`runtime.http.*`、`behaviors` 单套 / 多套、`share` 字段 `false` 与 `useShare`、作者树八键。
- 清理与文档：删 `demo/src/pages/` 下 `commands` / `feedback` / `mask` / `storage` 四个空目录；`docs/api/exports.md` 计数改 42 条 / 39 个 `src` 入口并补「删除 `./theme/runtime`」变更记录；`docs/architecture/demo-mapping.md` 同步四张卡、7 行、DemoSettings 四项与时态归页口径。两条写死旧文案的测试断言同步（`${SAMPLE.alias}` → 作者树路径 + `${GRAY1_ALIAS}`、`ErrorKind` 补 `business`）。
- 用户截图反馈「单屏样式全变了」：定位为主题样式改插件 `generateBundle` 注入后晚于 Taro 的 `pxtransform`，`app-origin.wxss` 里 `--mptk-font-sm: 28px` 按物理像素渲染、整站放大一倍；`scripts/plugin/index.cjs` 增加 `pxToRpx`（750 稿 `1px → 1rpx`），基线层与宿主差异层都换一遍，并加断言锁住「注入层不许残留 `px`、`--mptk-font-sm` 必须是 `28rpx`」。产物复测：`app-origin.wxss` 已无 `px`，token 为 `28rpx` / `80rpx`。
- 验证：`pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test` 697/697 → `pnpm run guard`（582 产物、42 出口）→ `pnpm pack --dry-run` → docwriter 32 篇（72 条历史 WARN / 0 FAIL）→ codelint 15 文件六层全过。

## Conclusion

调研与专家讨论完成，三项能力（相位表回收、分享设置、业务定制槽位）与初始化配置收敛、演示站同步均已落码、过全部门禁并交付；2026-12-16 用户确认收尾后结案。三项结论：

1. 分享：能做，首版微信端做扎实，其他端只透传字段、不承诺；库只出配置与点击时求值，目的地由消费方定，默认不开分享。用户已确认统一 API（`share` / `useShare` + `triggers`）、字段继承、全局默认与流程；`KitPage` 内单一 Taro 桥接负责页面回调，组件配置写在组件内，按 key 归属按钮。已新增 `mp-taro-kit/share` 出口（42 条 = 39 个 `src` 入口 + 3）、插件按页注入与回归测试。
2. 卸载：业务卸载钩子不做（老项目业务 `onWillUnmount` 全空）；loading 按页归零已由 KitPage 处理；唯一要补的是相位表按登记身份回收 + 卸载时 settle 门，防止表项无界增长与子组件悬挂。
3. 槽位（已完成落码，待用户验收）：放弃工厂基类，改为 `createKitApp` 一处注册 + 页面/组件 extends 原基类 + 只写一个字段；单套全局注入，多套按页选择并传参；生命周期 `on*`/`after*`；方法单套直接 `this.<方法>()`、多套 `this.<分组>.<方法>()`；`this.state`/`this.setState` 可用但页面 `onWillMount` 不依赖 `setState`；不透传生命周期返回值。命名定为 `behaviors`，`scope` 默认 `'both'`，`after*` 三对全做；组件侧三相位串联是落码前置。本任务保持 doing、不结案。

已纠正一条过时 Hindsight 记忆（基类目录 / WeakMap 相位表），并纠正一轮「没需求就不给槽位」的错误倾向。三项按 1 → 2 → 3 顺序交付：第 1 项已落码、过全部门禁且用户已验收；第 2 项已落码、过全部门禁，待用户验收；第 3 项已落码、过全部门禁，待用户验收。

另：初始化配置入口收敛（hostConfig）按用户拍板的成熟实践实现并过全链路门禁，与第 2 项一并待用户验收、准备提交；未引入自制 API，未改 demo 显示页受保护文案。

再：初始化配置页 share 行按用户要求补 Cell 内置右箭头跳 lifecycle-base 的分享配置说明（页面/组件基类两节已在），初始化配置页仍只留一行全站默认总览、不另建分享页；全链路门禁重跑全过，产物核对三行右箭头齐全、share 跳 `lifecycle-base` 生效，待用户验收。

结案（2026-12-16）：配置入口与主题打包收敛已提交推送（`c65e762`）；演示站文案、路由用法、主题注入 `pxToRpx` 修复与文档计数随结案一并提交。库侧契约、演示站、文档与测试四处一致，门禁全绿。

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
- 2026-12-15 03:42:07 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户确认 triggers 命名并按流程落码；worklog 已收敛为既定契约（统一 share/useShare + triggers、字段继承与 false 回平台默认、总配置仅默认、点击求值、KitPage 单一桥接、按页 key+token 回收、插件仅微信按页面声明注入），开始实现第 2 项
- 2026-12-15 03:54:27 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 2 项分享设置已落码并过全部门禁：新增 ./share 出口（42=39 src+3）、src/share 注册表+resolve+useShare、KitPageBase/KitComponentBase/KitPage/createKitApp 集成、插件按页注入；tests/share.test.mjs 14 条、总 656/656；build 572、demo build、guard、pack、docwriter 30 篇、codelint 28 文件全过；docs 新增 share.md 并同步；待用户验收，第 3 项未开始
- 2026-12-15 04:09:06 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 2 项复查完成：修复 KitPage 子节点上下文（组件内 useShare 正确登记）、resolver 忽略 Promise/非普通对象、插件 share 字段识别收敛；补 2 条回归测试 658/658；lifecycle-base 两个 Card 内补「分享」静态简介并同步 catalog/docs；build 572、demo build、guard、pack、docwriter、codelint 全过；初始化默认配置演示落点仅给建议待拍板
- 2026-12-15 07:32:50 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 初始化配置入口收敛落码并过全链路门禁：createKitApp 新增 hostConfig 根选项注入 HOST_KIT_CONFIG，setKitConfig 保留高级 API，不加 defineKitAppConfig/platform.skin/新出口；demo 入口与 foundation 初始化配置项总览、docs/README 同步；build 572/demo build/test 659/guard/docwriter 30 篇/codelint 20 文件全过；worklog 前五节已写，准备提交，第 3 项未开始
- 2026-12-15 07:58:09 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户拍板重排初始化配置/运行时底座两页展示（菜单名与顺序不变）：foundation 删换肤色块、core-configure 改三步接入链并改 hostConfig 口径；runtime 删空泛的平台底座块，保留存储/状态/主题；catalog 同步 examples 与 summary，demo-mapping 同步职责，ui.test.mjs 加块结构断言。codelint 5 文件全过；build 572→demo build→test 659→guard→pack→docwriter 30 篇全过；产物核对 hostConfig 口径入 common.js/page js、空块已删；待用户验收
- 2026-12-15 08:24:43 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户'主题/存储两页混沌'反馈，按时态定唯一归属消歧（编译期→主题配置页、启动默认→初始化配置页、运行时API→运行时底座页）：初始化配置页删 theme/runtime import 行、主题/存储两行改「主题启动默认/存储装配」；运行时底座 cap-theme 改「主题模式 API」补 useThemeSnapshot；主题配置页 theme-flow 副标题明确编译期四选一；catalog/ui.test/demo-mapping 同步。codelint 6 文件/build 572/demo build/test 659/guard/pack/docwriter 全过；产物核对主题三层无重叠、含混「主题设置」已消失；待用户验收
- 2026-12-15 08:31:34 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户体验专家+消费端工程师评审砍初始化配置页：setup 四行砍到三行（单列 hostConfig 并入入口装配），可选项 11 行砍到 faces/core/主题/存储四行（删重复项与不属于 createKitApp 的 runtime.* 事实错误），每行改单列一行文本无标题值两列、去口水话；catalog/ui.test/demo-mapping 同步并加 7 行断言。codelint 5 文件/build 572/demo build/test 659/guard/pack/docwriter 全过；产物核对 7 行在、口水话全删；待用户验收
- 2026-12-15 08:41:41 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按负责人两卡片设想重构初始化配置页（三路专家UX/架构/消费端打磨）：第一卡「初始化配置事项」列四处文件（config/index.js、kit.config.mjs、app.config.ts、app.tsx），第二卡「createKitApp 配置」把 9 项按基础配置(hostConfig/faces/core/storage/theme/hosts)/分享/Startup/NavBar 四类分组，每行单列文本；catalog/ui.test/demo-mapping 同步。codelint 4 文件/build 572/demo build/test 659/guard/pack/docwriter 全过；产物核对两卡标题+四处文件+9选项+四分组全在；待用户验收
- 2026-12-15 08:45:04 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按负责人格式要求把初始化配置页每行改成标题|怎么做两列：13 项每项一标题对应一句 10-20 字说明（四处文件+createKitApp 9 项四类），分组标题保留；catalog/ui.test/demo-mapping 同步并把断言改为 13 行配对。codelint 4 文件/build 572/demo build/test 659/guard/pack/docwriter 全过；产物核对 13/13 标题说明配对；分享详情移到页面壳与导航加分享页暂不动，待用户验收
- 2026-12-15 08:52:49 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户要求：createKitApp 分组标题中文化（Startup→应用启动、NavBar→导航栏，左边选项名保留英文）；startup/navBar 行右加「详细」按钮经 Taro.navigateTo+pagePathOf 跳专门页（照 display/kit-page 现有模式）；去口水话：share 改全站分享默认内容、storage 改存储驱动配置、hosts 改命令宿主按需挂载，删「不开分享/不传用默认/默认空」。catalog/ui.test/demo-mapping 同步。codelint 4 文件/build 572/demo build/test 659/guard/pack/docwriter 全过；产物核对中文分组+详细按钮+书面语在、口水话全删；分享详情页（页面壳与导航组加页）按用户说先不动
- 2026-12-15 08:55:12 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · startup/navBar 跳转入口从文字「详细」改成 Cell 内置 isLink 向右箭头（mptk-cell__arrow--right，纯视觉+onClick），去掉 Text 导入；ui.test 断言改锁 isLink+open 两处。codelint 3 文件/build 572/demo build/test 659/guard/pack/docwriter 全过；产物核对 page js isLink:!0+onClick、箭头样式在 common.js、详细文字已消失；待用户验收
- 2026-12-15 09:02:02 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户要求给初始化配置页 share 行加 Cell 内置右箭头跳 lifecycle-base 的分享配置说明（页面/组件基类两节已在，不另建分享页）：foundation/index.tsx:38 加 isLink+open('lifecycle-base')，ui.test 断言计数 2→3 并锁 lifecycle-base，demo-mapping 补变更日志；worklog 前五节已写。codelint 3 文件/build 572/demo build/test 659/guard/pack/docwriter 30 篇全过；产物核对 share 行 isLink+open('lifecycle-base') 生效、三行右箭头齐全；本轮提交后待验收，第 3 项仍未开始
- 2026-12-15 09:05:54 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户要求把第 3 项业务定制槽位写成新会话可接手的交接说明：To Do 第3项标注留新会话、Next 加「第3项交接说明」（前因=用户原话三问题/权限只是举例/纠正没需求就不给槽位；依赖=相位表与分享注册表基础设施、构造期读不到实例字段；做法=方案C createKitPageBase(behavior) 工厂相位里读 this、多业务两次工厂调用、拒绝即停待拍板、router.beforeEach 不是权限闸门、细出口与门禁清单）并核对当前源码行号 KitPageBase:50/82/87/99/108、page-gates:36-60、router.md:85、singleton.ts:9、reset.ts:29；任务仍 doing 不结案，用户开新会话处理第3项
- 2026-12-15 09:48:59 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 3 项讨论结论写入 worklog：放弃 createKitPageBase 工厂，改为 createKitApp 一处注册 + 宿主 extends 原基类 + 只写一个字段；单套全局注入、多套按页选择并传参；on*/after* 顺序与中止语义、组件同机制、方法命名空间、this.state/setState 口径已定；命名待用户在 behaviors/mixins/plugins/middleware/extensions 中选定
- 2026-12-15 09:53:34 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 命名定为 behaviors，开始落码；worklog 已更新：scope 默认 both、after* 三对全做、单套 behavior/多套 behaviors、方法单套 this.<方法>()/多套 this.<分组>.<方法>()
- 2026-12-15 10:06:56 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第 3 项业务行为 behaviors 已落码并过全链路门禁：新增 mp-taro-kit/behaviors 类型出口与注册表/执行器（单套 behavior、多套 behaviors、on*/after* 顺序与 false 中止、方法在首相位注入且宿主同名优先）、两个基类接入并串联组件三相位；测试 670/670，build 584、demo build 17.02s、guard、pack、docwriter 31 篇全过；codelint 仅剩 3 条 .trae 历史问题；待用户验收
- 2026-12-15 12:16:11 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户要求把 behavior / behaviors 双键统一为 behaviors 单键，改由对象形状判别：含 scope/methods/钩子键即单套，否则按分组字典；同一对象既有单套字段又有分组名当场抛；新增 KitBehaviorsOption 联合类型，测试与四篇文档同步，670/670、guard、pack、docwriter 全过
- 2026-12-15 13:31:50 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · createKitApp 选项收敛为用户拍板的 kitPage 容器（share/navBar/behaviors），新增 KitPageDefaults；test 675/675、docwriter 31 篇、codelint 全过；demo foundation 旧结构待用户同意后改
- 2026-12-15 13:38:11 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已提交 aad98ca：kitPage 容器收敛（12 文件）；demo 同步 foundation 分组/behaviors 行、catalog hint、ui.test 计数，demo build 与 test 675/675 全过，demo 改动待用户查看
- 2026-12-15 15:10:44 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 生命周期停止落码：stopLifecycle / onLifecycleStop / kitPage.onLifecycleStop，独立 lifecycleStopped 保住分享，未退出只告警；test 683/683、docwriter 32 篇、codelint 15 文件全过，未提交
- 2026-12-15 15:26:45 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 生命周期停止经三轮审查并修复：旧实例身份校验、整栈告警、route 先取后补、返回类型 unknown、provider 降级；test 692/692、docwriter 32、codelint 18 全过，未提交
- 2026-12-15 15:31:17 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户要求删除“页面未退出”自动告警（异步导航无法 100% 准确）；StrictMode 改挂载时重登记；test 692/692、docwriter 32、codelint 18 全过，未提交
- 2026-12-15 15:36:45 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第四轮审查修复：空身份迁移回收 fallback（KitPageBase.tsx:117-124）；app.md 步骤 5/6 按代码对调并补 setDefaultPersistStorage；build 587 / demo / test 692 / guard / pack / docwriter / codelint 全过，未提交
- 2026-12-15 15:44:17 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 演示站 lifecycle-base 补「生命周期停止」静态卡：调用 stopLifecycle、停止范围、页面/全局善后与顺序；demo build 产物核对通过，test 692/692、codelint 20 文件全过，未提交
- 2026-12-15 15:51:44 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 初始化配置页 kitPage 补 onLifecycleStop 行与 isLink 跳转；createKitApp 总览 11 项；ui 测试计数同步、demo-mapping 文档同步；build/demo/test 692/guard/pack/docwriter/codelint 全过，准备提交
- 2026-12-16 01:55:31 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · createKitApp 配置分区重构已落码：自动注入 HOST_KIT_CONFIG、theme 构建期打包与锁定、runtime.core 拆分、移除 faces/core/storagePrefix；测试 697 通过，待第二轮专家复查与最终门禁
- 2026-12-16 02:36:41 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 在当前未提交工作树上重跑全部门禁全绿：build/demo build/test 697 过/guard（582 产物、42 出口）/pack 含 dist/behaviors；dist/theme 已无 runtime.css、auto.css 含明暗基线；docwriter 32 篇过、codelint 65 文件六层全过
- 2026-12-16 02:54:04 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · demo 跟随配置重构：7 个菜单页 + 首页共 25 处可见文案/条目修正（主题作者树示例、runtime.router.warn 归路由页、runtime.http 两行、behaviors 两形状、storage.prefix、share false/useShare）；clean 四个空页面目录；exports.md 计数 42/39、demo-mapping 计数同步；build/demo/test 697/guard/pack/docwriter/codelint 全过
- 2026-12-16 03:19:48 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 修复主题注入丢 pxtransform：scripts/plugin/index.cjs 新增 pxToRpx，注入 app-origin 前把 750 稿 px 换 rpx（1:1），否则字号间距翻倍；demo 产物 app-origin 已无 px、--mptk-font-sm 输出 28rpx；补断言，test 697/guard/codelint 全过
- 2026-12-16 03:38:24 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: 三项能力（相位表回收、分享设置、behaviors 业务槽位）与 createKitApp 配置分区收敛全部交付；主题改构建期三档由插件注入并补 pxToRpx 修复缩放；演示站 8 页 25 处文案/归属纠正与文档计数同步；build/demo build/test 697/guard/pack/docwriter/codelint 全过
