# 对外契约

本库对外的静态契约由 `package.json#exports` 与 `dist/**/*.d.ts` 承载：参数、返回值与组件类型以 `.d.ts` 为真源。本文只写类型声明表达不了的出口形态、运行时约定与版本区间。控件的使用方法与效果展示见 `demo/` 小程序演示站。

## 出口清单

本版本对外 **63 条 export 键** = 60 个 `src` 入口 + `config/generated` + `plugin` + `package.json`。没有包根 `.` 聚合口：组件与能力各占一条按用途命名的顶层子路径。与业务、平台无关的通用基础工具另收进 `js-utils/` 域，域内仍按用途给细路径；`js-utils/` 是唯一的工具域，域内不设裸聚合出口。

```text
mp-taro-kit/
├── app/                          createKitApp 装配入口（Taro faces / 存储驱动）
├── js-utils/                     通用基础工具域（与业务 / 平台无关），域内按用途细路径
│   ├── delay/                    定时等待 delay(ms)
│   ├── result/                   统一返回对象 Result / ResultError、createResult / toResult
│   └── dayjs/                    Day.js 核心，插件 / 语言包按子路径按需引入
├── config/                       配置契约：defineKitConfig / setKitConfig / getKitConfig
│   └── generated/                HOST_KIT_CONFIG 虚拟模块，构建期内联
├── http/                         请求能力：createHttp / configureHttp / getHttp / bearerAuth / HttpError 等
├── router/                       页面跳转、页面栈与守卫
├── share/                        分享配置与透传：useShare、分享配置类型与点击求值入口（零 Taro）
├── countdown/                    倒计时：useCountdown（结束时刻 / 时长两种输入，每秒 tick）与纯函数（零 Taro）
├── frequency/                    通用频控底座：规则评估、记录与存储作用域（零 React / Taro）
├── motion-track/                 轴向运动轨道（Skyline Worklet / WebView 自动降级）
├── motion-scroll/                滚动联动容器（内部闭环 ScrollView + 双 handler 手势协商 + backdrop / leading / header / overlay / header-base / header-scrolled 具名槽）
├── motion-scale/                 双指缩放与单指平移
├── motion-press/                 按压四态（Tap / DoubleTap / LongPress / ForcePress）
├── scroll-section/               滚动 custom 模式混合流普通区块容器（ScrollSection）
├── grid-view/                    跨引擎网格（GridView：Skyline / WebView 原生 grid-view，H5 / 低版本 CSS 分栏）
├── list-view/                    跨引擎长列表（ListView：Skyline 原生 list-view，WebView / H5 普通列表）
├── behaviors/                    业务行为：注册、调度与宿主选择所用的类型（零 Taro / React）
├── platform/                     平台能力注入与读取：configure / getFaces / configureSafeArea
├── native                        （平铺文件）平台原生能力直通：call / callSync / callOn / callOnSync
├── design/                       设计常量：CONTROL_SIZE_DEFAULT / ControlSizeTier
├── theme/                        主题运行时：setThemeMode / getThemeSnapshot / useThemeDark
│   ├── light/                    固定明（CSS 出口）
│   ├── dark/                     固定暗（CSS 出口）
│   └── auto/                     跟随系统并支持运行时切换（CSS 出口）
├── storage/                      本地存储：createStorage 与全局读写
├── store/                        状态底座 createKitStore（默认兼容全量中间件，零 React 依赖）
│   ├── with-middleware/          兼容子入口（与 store 同实现，保留给已迁入宿主）
│   └── react/                    React 绑定：useKitStore / defineKitStore
├── testing/                      测试复位 resetKitForTests
├── button/                       按钮
├── card/                         卡片（Card / CardHead / CardContent 同口）
├── cell/                         单元格（Cell / CellGroup 同口）
├── divider/  badge/  tag/        分隔线 / 角标 / 标签
├── text/                         内联文本 Text 与双端内联混排 Span
├── icon/                         图标组件 + 全量 6 套注册表与逐包去重样式（零迁移兼容 v7.1.24）
│   ├── registry-all/             全量 6 套对外图标库注册表（兼容子入口）
│   ├── style-all/                全量 6 套对外图标库聚合样式（兼容子入口）
│   └── host-packs/               宿主自定义图标库注册表虚拟模块，构建期内联
├── switch/  segmented/           表单控件
├── toast/                        轻提示命令与 ToastHost
├── dialog/                       对话框命令、DialogHost 与声明式 Dialog
├── loading/                      等待命令、Loading / Loader / Spinner 与状态 hook
├── overlay/                      全库唯一遮罩、条目栈与生命周期
├── command-host/                 通用命令式弹窗宿主工厂 createCommandHost（零 Taro）
├── popup/                        基础弹层
├── close-glyph/                  自绘关闭叉
├── image-popup/                  图片查看弹层
├── content-popup/                内容弹层（头 / 体 / 底栏）
├── floating-action/              悬浮操作与回到顶部
├── drawer/  dropdown/            侧滑抽屉 / 下拉面板
├── nav-bar/                      导航栏 + 左侧返回 / 回首页策略 + 命名档案与滚动渐显配置
├── kit-page/                     每页外壳：KitPage、SafeArea、VisibilityProvider、usePageShare 分享回调桥接，以及页面 / 组件生命周期与可见性门控 hook（usePageLifecycle / useComponentLifecycle / usePageRoute / usePageParams / usePageLoad / useVisibleEffect / useVisibleUpdateEffect / useComponentVisible）
│   └── with-features/            KitPage 内置能力注册模块（默认已随 KitPage 自动装配；保留作兼容子入口）
├── plugin/                       Taro 构建插件
└── package.json                  包清单自身
```

树画的是出口结构，不是文件布局。看清三种节点：

- **目录出口**（如 `button/`）：拼到 `mp-taro-kit/` 后就是 import 路径，即 `mp-taro-kit/button`，不写 `/index`。
- **平铺文件出口**（`native`）：直接是 `mp-taro-kit/native`，没有子路径。
- **CSS 出口**（`theme/light` 等）：由 `package.json` 的 `default` 条件指向 `.css`，同目录带一份空模块 `.d.ts`。

所有组件出口的首行都 `import './style/index.css'`，**样式随组件出口自动带入**；本版没有任何组件 `style` 子路径。`icon` 出口默认直接带全部 6 套逐包去重字体样式（与 `v7.1.24` 行为一致，无需补引 `icon/style-all`），`theme/*` 是唯一的 CSS 全站基线。

### 运行时导出形态（默认门面 + 可摇树具名导出）

以下 18 个运行时出口都保留 default 门面对象兼容；其中 `js-utils/result`、`config`、`http`、`platform`、`native`、`store`、`store/with-middleware`、`router`、`theme`、`storage`、`frequency` 同时按成员提供具名导出，按需只引一个函数时可摇掉其余成员：

| 出口 | 默认门面成员 |
|---|---|
| `app` | `createKitApp`（另见下方具名集成 builder） |
| `js-utils/result` | `createResult` / `toResult` |
| `config` | `defineKitConfig` / `setKitConfig` / `getKitConfig` / `DEFAULT_KIT_CONFIG` |
| `http` | `createHttp` / `configureHttp` / `getHttp` / `bearerAuth` / `HttpError` / `normalizeError` / `isCancelled` / `RETRYABLE_METHODS` |
| `platform` | `configure` / `getFaces` / `configureSafeArea` / `getSafeAreaSnapshot` |
| `native` | `call` / `callSync` / `callOn` / `callOnSync`（默认导出即 `weapp` 对象） |
| `store` | `createKitStore` / `setDefaultPersistStorage` |
| `store/with-middleware` | `createKitStore` / `setDefaultPersistStorage`（含 immer / persist / selector） |
| `router` | `to` / `replace` / `reLaunch` / `switchTab` / `back` / `navigate` / `consumeParams` / `depth` / `stack` / `beforeEach` / `afterEach` / `extend` |
| `theme` | `setThemeMode` / `setSystemDark` / `getThemeSnapshot` / `themeState` |
| `storage` | `createStorage` / `setDefaultStorageDriver` / `hasDefaultStorageDriver` 等 27 个平铺运行时值 |
| `share` | `dispatchShare` / `hasPageShare` / `createShareHandler` |
| `countdown` | `splitCountdown` / `resolveCountdownTarget` |
| `frequency` | `check` / `tryAcquire` / `markShown` / `markCompleted` / `markDismissed` / `getRecord` / `reset` / `createFrequency` |
| `text` | `Text` / `Span` |
| `toast` | `showToast` / `hideToast` / `closeToast` / `clearToasts` / `setToastExpansion` / `releaseToastExpansion` / `getToastExpansion` / `subscribeToastExpansion` / `setToastConfig` / `getToastConfig` |
| `dialog` | `alert` / `confirm` |
| `loading` | `beginLoading` / `withLoading` |
| `image-popup` | `showImagePopup` / `hideImagePopup` |

具名例外（不进入默认对象，用哪个引哪个）：全部 TypeScript 类型、React hook（`useThemeSnapshot` / `useThemeDark` / `useShare` / `useCountdown` / `useLoadingState` 等）、组件与 Host（`ToastHost` / `Dialog` / `DialogHost` / `Loading` / `Loader` / `Spinner` / `ImagePopup` / `ImagePopupHost` 及纯组件出口）、Taro 适配器 `createTaroFaces` / `createTaroStorageDriver`，以及六个集成 builder `withHttp` / `withNavBar` / `withShare` / `withBehaviors` / `withPullDownRefresh` / `withSecondFloor`。组件与 hook 不进默认对象，避免只调命令时连带 React 与组件样式。`router` 的低层五函数与 `buildUrl` 已移出公开出口。上述 11 个基础域的默认成员同时有具名出口，标准 ESM 打包器可按单个函数裁剪；`frequency` 的默认客户端改为首次调用时才创建，import 期不再实例化。`router` 只具名导出 `router` 门面本身，低层五函数与 `buildUrl` 不进公开出口。`app` 的六个集成 builder（`withXxx` 命名）是具名导出，未 import 的可选域不进依赖图。

### 通用基础工具域 `js-utils/`

与业务、平台无关的工具从 `js-utils/` 域按用途细路径引，底层是 `js-utils-depot`，消费方不需要知道它的存在：

```ts
import { delay } from 'mp-taro-kit/js-utils/delay'   // await delay(1000)：定时等待，零运行时依赖
import result from 'mp-taro-kit/js-utils/result' // result.createResult / result.toResult：统一返回对象
import dayjs from 'mp-taro-kit/js-utils/dayjs'        // 时间核心；具名 dayjs 与 default 同一实例
import 'mp-taro-kit/js-utils/dayjs/plugin/overlaps'   // 用哪个插件引哪个，44 个子路径各占一条
import 'mp-taro-kit/js-utils/dayjs/locale/zh-cn'      // 语言包按需引入，默认英文
```

插件靠 `dayjs.extend()` 注册副作用，必须通过上面的子路径 import 才会生效；不引就不注册、不进 bundle。`js-utils/` 域只有细路径、没有裸聚合口；ESM 与 CJS 都走同一批子路径，各自有 `.js` / `.cjs` / `.d.ts` 三份产物。

### 怎么引一个组件（一行就够）

```tsx
import { Spinner } from 'mp-taro-kit/loading'

// 不写 variant 就是 circular：一根弧在转，颜色跟容器文字色
<Spinner />

// 写 chase：六个点排队转，size 跟字号走，color 可单独给
<Spinner variant="chase" size={24} color="#1677ff" />
```

`variant` 就两档：`circular`（默认，一根圆锥渐变弧加环形遮罩）和 `chase`（六点追逐）。它只决定“转圈长什么样”，不是加载开关——显示还是隐藏由宿主自己控制。转圈只用在没有内容占住的位置；按钮上已有文字时用按钮自己的 loading，不要再叠 Spinner。

**没有域聚合口，也没有 `style` 子路径**：要 Button 就 `mp-taro-kit/button`，要 Toast 就 `mp-taro-kit/toast`。CJS 同样走这些子路径——每个子路径各有 `.js` / `.cjs` / `.d.ts` 三份产物，CJS 不摇树时也不会被别的域连带。

### 组件与样式的对应关系

| 出口 | 自动带入的样式 |
|---|---|
| `button` | 自己的样式 + 图标字体 + 共享转圈几何 |
| `card` / `divider` | 各自的样式 |
| `cell` | 自己的样式 + `common.base` 图标字体（`isLink` 默认箭头） |
| `badge` / `tag` | 各自的样式 + 图标字体 |
| `icon` | 全部 6 套对外字体包的 `@font-face` 与类名（逐包 CSS 去重引入） |
| `switch` / `segmented` | 各自的样式（含共享转圈 / 呼吸片段） |
| `toast` | Toast + Button + 图标 + 关闭叉 |
| `dialog` | Dialog + ContentPopup + Overlay + Button + 图标 |
| `loading` | Loading / Loader / Spinner 样式 |
| `overlay` | 遮罩样式 |
| `close-glyph` | 自己的样式 |
| `popup` | Popup + Overlay 遮罩 + Button + 图标 + 关闭叉 |
| `image-popup` | ImagePopup + Popup 底座（含 Overlay 遮罩） |
| `content-popup` | ContentPopup + Popup + Overlay 遮罩 + 图标 + 按钮 |
| `floating-action` | 浮动按钮 + Button + 图标 |
| `drawer` / `dropdown` | 各自的样式 + Overlay 遮罩 |
| `nav-bar` | 自己的样式 + 图标字体声明（默认首页图标用 `common.base:home`） |
| `kit-page` | 页面底色、安全区、导航栏、Overlay 遮罩、内置等待角标与命令宿主所需样式 |
| `scroll-section` / `grid-view` / `list-view` | 各自的容器 / 子项样式（三出口互相独立，不串入） |

样式表按「引这个出口最终会带进哪些 CSS」写，含组件渲染时依赖的其他组件样式——只引一个出口就能完整显示，不必再补第二行。`tests/ui.test.mjs` 逐个出口断言样式链覆盖了它渲染的依赖组件。

### 各出口装了什么

- **design**：`CONTROL_SIZE_DEFAULT` / `ControlSizeTier`，控件默认尺寸的唯一来源。
- **theme**：默认对象收主题运行时（`theme.setThemeMode` / `theme.setSystemDark` / `theme.getThemeSnapshot` / `theme.themeState`），React 订阅桥 `useThemeSnapshot` / `useThemeDark` 具名导出；另带三条 CSS 出口 `theme/{light,dark,auto}`。
- **store**：默认 `createKitStore(initializer, { id, persist?, subscribeWithSelector?, immer? })` 工厂与配套类型，与 `v7.1.24` 完全一致（零迁移成本）；同 id 跨副本唯一，但签名不一致直接抛错；`id` 必填；不导出 zustand 的 `StoreApi` / `StateCreator`。
- **store/with-middleware**：兼容子入口，与 `store` 同实现（内部共用 `store/core.ts`）；`persist` 默认落在 `createKitApp` 注册的 Taro 存储上，升 `version` 必须配 `migrate` 或 `allowVersionReset: true`。`defineKitStore` 第三个参数也可显式传它。
- **store/react**：`useKitStore(store, selector?)` 订阅、`defineKitStore(initializer, options)` 定义即返回 hook；selector 必须返回原始值或稳定引用（zustand 5 不内置浅比较）。`store` 根出口仍零 React 依赖。
- **storage**：默认对象平铺 27 个运行时值：`createStorage({ namespace, prefix?, ttlMs?, codec?, driver? })`、全局 `get` / `set` / `remove` / `has`、`setDefaultStorageDriver` / `hasDefaultStorageDriver`、`toStateStorage`、`jsonCodec`、前缀与 TTL 辅助、结果构造器 `success` / `missing` / `expired` / `fail` 等，读写统一返回 `StorageResult<T>`；`namespace` 不能含 `:`；值必须可 JSON 序列化。`Codec` / `StorageDriver` / TTL / 命名空间 / 结果类型继续具名导出（类型-only）。**没有 `storage/testing`**，复位只有 `testing`。
- **config / config/generated / plugin**：配置契约见 [统一配置](config.md)。`config/generated` 是虚拟模块，运行时值由 plugin 在构建期内联进 `app.js`，两个 js/cjs 只是空 stub。`plugin` 另在 `generateBundle` 汇总页面实际 `navigationStyle`（页面覆盖 `app.json#window`）并写入 `app.js` 开头的 `globalThis.__MPTK_PAGE_NAVIGATION_STYLES__`，供 `KitPage` 推导 `leadingSafeTop`；缺失时运行时保守按 `navBar` 是否传入判定。
- **http / router / platform / native**：`http` 默认对象给 `createHttp`（动态实例，所有请求方法返回 `Result<T>`）、应用级命名实例入口 `configureHttp({ instances })` / `getHttp(name)`（跨副本共享注册表，按名取完整 `HttpInstance`，无默认实例 / 顶层散函数）、`bearerAuth`、`HttpError`、`normalizeError`、`isCancelled`、`RETRYABLE_METHODS`；鉴权失败原因类型 `AuthErrorReason` 具名导出（挂在 `HttpError.reason`）；平台原生 HTTP 由业务直接调 Taro，本库不再提供平台直通层，`joinUrl` 只留内部拼 URL。`router` 默认对象只给高层方法（`to` / `replace` / `reLaunch` / `switchTab` / `back` / `navigate` / `consumeParams` / `depth` / `stack` / `beforeEach` / `afterEach` / `extend`），返回 `Promise<Result<RouteOutcome>>`，失败 `error.kind` 为 `busy` / `depth` / `cancelled` / `guard` / `platform`；低层五函数与 `buildUrl` 已移出公开出口。`platform` 默认对象给 `configure` / `getFaces` 与安全区真值注入；`native` 默认导出 `weapp`，四个入口统一返回 `Result<T>`（失败 `error.kind: 'native'`，原始错误保留在 `cause`），`NativeMethods` 仍是具名类型供 `declare module` 增强。请求失败口径见下方《错误口径》，路由见 [路由操作](router.md)，平台注入见 [平台能力](platform.md)，命名实例见[请求能力](http.md#应用级命名实例)。
- **share**：`useShare(source)`、点击求值入口 `dispatchShare(pageKey, payload)` / `hasPageShare(pageKey)` / `createShareHandler(pageKey?)`（自定义分享接入）与 `KitShareConfig` / `KitShareSource` / `KitShareFields` / `KitShareTrigger` / `KitShareContext` / `KitShareDefaults` / `KitShareOptions` / `KitShareTransform` / `KitShareTransformContext` / `KitShareResult` 等类型；页面与组件共用同一套配置形状。只有配置与透传，不决定分享目的地；配置点击时同步求值，`triggers` 按按钮 `data-share-key` 归属组件按钮，字段逐层继承且 `false` 回平台默认，`params` 跨层合并并支持 `paramsReplace` 整层替换，`meta` 作为开放透传字段按第一层命中原样进入 `transform` 的 `fields.meta`；app 级配置（`KitShareOptions`）为 `{ defaults?, transform? }`，`defaults` 只补默认字段、不打开分享，`transform` 在求值后改写结果；公开出口零 Taro。完整契约见[分享配置与透传](share.md)。
- **countdown**：`useCountdown(options)` 按 `targetAt`（结束时刻 ms 时间戳）或 `duration`（时长 ms）二选一每秒 tick 一次，返回天 / 时 / 分 / 秒与 `totalSeconds`、`running`、`start()` / `pause()` / `reset()`；`onTick` 每秒回调、`onEnd` 到 0 触发一次；另导出零 React 纯函数 `splitCountdown` / `resolveCountdownTarget` 与 `CountdownParts` / `CountdownTargetInput` / `UseCountdownOptions` / `CountdownHandle` 类型。零 Taro，仅 hook 依赖 React peer；本地定时，零网络请求。完整契约见[倒计时](countdown.md)。
- **frequency**：默认对象给全局频控客户端的 `check` / `tryAcquire` / `markShown` / `markCompleted` / `markDismissed` / `getRecord` / `reset` 与工厂 `createFrequency`；规则支持 `scope`（`local` / `session` / `always`）、`version`、`userKey`、`maxCount`、`cooldown`（rolling / calendar-day）、`windowLimit`、`stopOnComplete` / `stopOnDismiss`，按「库默认 < `defaults` < `policies[key]` < `handle` 固定覆盖 < 单次调用」合并；同 key 并发 `tryAcquire` 返回 `busy` 互斥，写操作串行原子；钩子 `shouldShow` / `onShown` / `onComplete` / `onSkip`，存储失败降级不抛错；具名导出全部类型与同名运行时函数，默认客户端懒初始化。零 React / 零 Taro / 零样式。完整契约见[通用频控](frequency.md)。
- **behaviors**：只有类型，没有运行时函数。`KitBehaviorConfig` / `KitBehaviorHooks` / `KitBehaviorPageContext` / `KitBehaviorHookResult` / `KitBehaviorScope` / `KitBehaviorPhase` / `KitBehaviorMethodTable` / `KitBehaviorScheduleEntry` / `KitBehaviorSchedule` / `KitBehaviorHandles` / `KitBehaviorsOption` / `KitBehaviorsConfig` / `KitBehaviorSelection` / `KitBehaviorGroups`，以及两个扩展目标 `KitBehaviorsMap`（多套分组与参数）与 `KitBehaviorMethods`（单套方法）。注册走 `app.createKitApp` 的 `behaviors: withBehaviors(groups, { default })`，按对象形状分单套（一套配置）与多套（分组字典），多套默认调度由第二个参数提供；页面渲染 `<KitPage>` 自动驱动默认行为，hook 选项 `behaviors` 负责跳过（`null`）、调度数组或覆盖默认参数对象，返回值 `behaviors` 取方法；钩子拿到 `{ route, params }`（页面级 `params` 可写、组件级只读），相位覆盖 `load` / `ready` / `show` / `hide` / `unload`。公开出口零 Taro / React。完整契约见[业务行为](behaviors.md)。
- **app / kit-page**：`app` 默认对象只含 `createKitApp`，具名转出 `createTaroFaces` / `createTaroStorageDriver` 与六个集成 builder `withHttp` / `withNavBar` / `withShare` / `withBehaviors` / `withPullDownRefresh` / `withSecondFloor`，以及 `CreateKitAppOptions` / `LifecycleStopHandler` 等类型；`CreateKitAppOptions` 是普通可变对象，支持顶层平铺与分块赋值。`theme` / `commandHosts` / `startup` / `onLifecycleStop` 由 core 直接装配，可选能力由 `http: withHttp(...)` / `share: withShare(...)` / `navBar: withNavBar(...)` / `behaviors: withBehaviors(...)` / `pullDownRefresh: withPullDownRefresh(...)` / `secondFloor: withSecondFloor(...)` 显式带入依赖图；`onLifecycleStop` 是页面停止后的全局兜底，只对页面生效，不再有 `kitPage` 容器。`kit-page` 是每页外壳与页面行为，`navBar` 配置可按需装配导航栏，不再从 `app` 转发。`<KitPage>` 默认已自动装配下拉波浪指示器（`ElasticWaveIndicator`）、二楼视图层（`SecondFloorLayer`）、二楼引导频控（`useSecondFloorGuide`）与内置等待角标（`LoadingFollowCount`），无需消费方补引 `mp-taro-kit/kit-page/with-features`（该子入口保留作兼容与 `ElasticWaveIndicator` 导出）。页面生命周期由 `usePageLifecycle` 接管——页面相位（`load` / `ready` / `show` / `hide` / `unload`）+ 启动门 + 行为 + `stop()`，顺序固定为 `startup.init` → `load` → `ready` → `show`，`init` 失败则钩子都不调用；页面不调该 hook 时，`<KitPage>` 自动驱动同一核心，两者共存不重复触发；返回值另有 `route` 与 `behaviors`，生命周期钩子统一接收 `ctx = { route, params }`（页面 `ctx.params` 可写），停止语义见[生命周期停止](lifecycle-stop.md)。子组件用 `useComponentLifecycle(...)`：三个相位自动跟随页面，同时能跑自己的行为、单独停止；组件钩子同样接收只读 `ctx`（`ctx.params` 为冻结快照）；本页路由用 `usePageRoute()` 取，本页路由参数用 `usePageParams()` 取（`load` 兑现后返回页面级行为 / 页面钩子直接修改后的参数快照，后续修改通过订阅更新，返回类型 `PageParams` 同出口导出）。分享用 `useShare(...)` 登记：`<KitPage>` 只在「本页确实登记了页面分享」时挂一条 `useShareAppMessage` 回调（Taro 只取第一条，两条并存会互相顶掉）；不用 `<KitPage>` 壳的函数页调一次 `usePageShare()` 补同一条回调（壳内置桥接用的就是它，别与壳同时用）。取数时机另给三个 hook：`usePageLoad(callback)` 等页面 `load` 相位兑现后执行一次（语义是页面 load，不占 `usePageLifecycle` 首个 hook 的 owner；组件「首次显示加载」用 `useVisibleEffect(load, [])`，不用它）；`useVisibleEffect(effect, deps, options?)` 对齐 React `useEffect`（首次页面显示执行一次 + deps 变化执行），`useVisibleUpdateEffect(effect, deps, options?)` 对齐社区 `useUpdateEffect`（首次不执行，只处理 deps 变化）。两者有效可见 = 页面可见 && 组件祖先可见，默认无 Provider 时与页面可见一致；`<VisibilityProvider visible={boolean}>{children}</VisibilityProvider>` 由常驻挂载容器声明自身可见性（多层嵌套合并为 `parent && visible`，不卸载子树），`useComponentVisible()` 读取该有效值；`Popup` / `Dropdown` / `Drawer` 退场仍挂子节点期间已接入，派生自 `Popup` 的 `ContentPopup` / `Dialog` / `ImagePopup` 一并生效；Provider 只在「常驻挂载但隐藏」的容器边界包一次、子树继承，条件卸载无需 Provider，宿主自定义隐藏容器需自行包。可见时立即执行、隐藏时记 pending 等恢复可见后补一次，单飞 + 尾随一次，失败保留 pending 不自动循环重试，`options.enabled`（默认 true）为 false 时不监听 / 不执行 / 不记 pending，`false → true` 不自动触发；回调收 `{ signal }`（对齐 HTTP `RequestSignal`，缺失全局 `AbortController` 时自动退回最小实现），仅组件卸载 / 页面停止 / `enabled` 关闭时 abort，hide 不中止在途 effect；abort 后 reject 不记错误日志、不置 pending，真实错误仍记日志并保留 pending。类型 `UseVisibleEffectOptions` / `VisibleEffectContext` / `VisibleEffectCallback` / `VisibilityProviderProps` 同出口导出。三者均按本页作用域归属（`<KitPage>` 子树内取本页 key，不读栈顶），分享与生命周期之外不提供手动触发句柄。应用启动见[应用级接入](app.md#应用启动startup)，分享见[分享配置与透传](share.md)，业务行为见[业务行为](behaviors.md)。导航栏的返回 / 回首页策略归 `nav-bar` 自己：`NavBar` 读页面栈与 `createKitApp` 注入的全局策略，页面级 `navBar` 同名键覆盖；直接 `platform.configure` 的宿主用 `setNavBarHomePolicy` 注入，`getNavBarHomePolicy` / `resolveNavBarLeft` / `resolveHomeTarget` 与 `NavBarHomeTarget`（`{ path, params? }`）/ `NavBarHomePayload` 等类型同出口导出，供独立 `NavBar` 之外的场景复用判定；`nav-bar` 出口另导出命名档案 `setNavBarPresets` / `getNavBarPresets` / `resolveNavBarProps` / `resolveNavBarExtraHeight` / `NAV_BAR_SCROLL_FADE_DEFAULTS` 与 `NavBarPreset` / `NavBarPresetName` / `NavBarPresetMap` / `NavBarScrollFadeOptions` / `NavBarScrollFadeMode` / `NavBarSlot` / `NavBarSlotContext` 类型，`withNavBar({ presets })` 与 `KitPage navBar.preset` 走同一份共享单例；双击回顶以自定义 `NavBar`（含 `KitPage navBar`）为准，WebView / Skyline 共用 `NavBar` 双击（`<300ms`，`NavBarPreset` 的 `enableBackToTop` 默认 `true` / `onBackToTop`、页面级 `KitPage` `enableBackToTop`），`left` / `center` / `right` 自定义槽位容器都不整块阻断，槽内按钮用 `NavBarSlotContext.suppressBackToTopTap` 排除；原生导航栏页的 `<MotionScroll enableBackToTop>` → `scroll-view` `enable-back-to-top` 仅 WebView 平台能力，不在承诺范围。下拉刷新几何类型 `PullDownRefreshSafeTop`（`'auto' | 'status-bar' | 'none' | number`）随 `kit-page` 出口导出，供 `pullDownRefresh.safeTop` 与 `withPullDownRefresh({ safeTop })` 标注；`resolvePullLeadingGeometry` / `PULL_REFRESH_MIN_REST_HEIGHT` / `DEFAULT_RING_SIZE` / `DEFAULT_RING_VERTICAL_PADDING` 为库内几何真源，暂不单独出细路径（`PullDownRefreshSafeTop` 类型已入 barrel）。
- **close-glyph**：自绘关闭叉（View + CSS mask，颜色取 `currentColor`）；Popup 与 Toast 按整体装配，单独引这个出口也自带样式。
- **motion-track / motion-scroll / motion-scale / motion-press**：四个通用运动原语，各导出一个具名 React 组件与配套 `Motion*Props` / `Motion*Detail` 类型；组件渲染 `mptk-motion-*` 原生标签，由 `mp-taro-kit/plugin` 按引用情况按需 emit 原生四件套与共享核心，宿主业务页面零手工配置。`motion-track` 覆盖 `VerticalDrag` / `HorizontalDrag` / `Pan`（`axis` / `min` / `max` / `damping` / `snap-points` / `active-snap` / `thresholds` / `disabled`，事件 `onMove` / `onThreshold` / `onSettle`）；`motion-scroll` 覆盖 `ScrollView` + `VerticalDrag` 协商 + `worklet:onscrollupdate`（`scroll-y` / `bounces` / `show-scrollbar` / `lower-threshold` / `overscroll-top-max` / `overscroll-bottom-max` / `soft-max` / `damping` / `snap-points` / `active-snap` / `thresholds` / `progress-max` / `backdrop-background` / `backdrop-background-size` / `backdrop-fallback-color` / `scroll-to-top-token` / `scroll-duration` / `enable-back-to-top` / `header-offset-mode` / `header-height` / `header-collapsed` / `header-overlay` / `header-fade-enabled` / `header-fade-start` / `header-fade-end` / `header-fade-mode` / `header-bg-color` / `header-border-color` + 具名槽 `leading` / `header` / `header-base` / `header-scrolled` / `overlay`，事件 `onMove` / `onThreshold` / `onSettle` / `onScroll` / `onReachbottom` / `onViewport` / `onHeaderstatechange` / `onHeadertap`）；`motion-scale` 覆盖 `ScaleGestureHandler` + `PanGestureHandler`（`min-scale` / `max-scale` / `double-tap-scale` / `disabled`，事件 `onScale` / `onSettle`）；`motion-press` 覆盖 `Tap` / `DoubleTap` / `LongPress` / `ForcePress`（`press-scale` / `long-press-ms` / `enable-double-tap` / `enable-force` / `disabled`，事件 `onPress` / `onDoublepress` / `onLongpress` / `onForcepress`）。所有事件统一传 `detail` 载荷，Skyline Worklet 与 WebView touch 降级同名同载荷（`onSettle` 带 `cancelled: boolean` 区分正常松手与手势取消）；A/B 分流规范见[Skyline 渲染引擎](../dependencies/skyline-rendering.md#双端能力分流规范-a-类-worklet-原生桥--b-类纯-react)。
- **text**：`Text` / `Span` 与 `TextProps` / `TextSize` / `SpanProps` 类型；`Text` 用原生 `text` 承载多段内联文本与字号档（含 `4xs` 18px / `2xs` 22px），`Span` 按 `Taro.getRenderer()` 在 Skyline 用原生 `span`、WebView 用 `display: inline` 的 `view`，双端同一 API；字号档与 WebView inline 走内联变量，不依赖独立 CSS 文件。完整契约见[内联文本](text.md)。
- **组件出口**：每个组件目录一条出口；`toast` / `dialog` / `loading` / `image-popup` 的命令收在默认对象，组件与 Host 具名导出。`icon` 默认把组件、全量 6 套对外库类名解析与逐包去重样式收在同一出口（`icon/registry-all` 与 `icon/style-all` 保留作兼容子入口）；单个字体包不单独开口。`icon/host-packs` 与 `config/generated` 同为虚拟模块的物理空 stub，由宿主构建期插件替换，宿主不直接 import。
- **theme/**：主题三选一（见下方《样式基线》），没有 `styles/*` 旧前缀。

三条 CSS 出口的产物都是 `dist/theme/*.css`，与 `src/theme/*.scss` 一一对应；构建按文件名自动发现，不维护模式数组。`createKitApp` 的静态主题引用由插件按 `kit.config.mjs` 的 `theme` 自动解析，消费方不需要手写 import——仅限小程序：插件把主题拼进 `app-origin`，H5 产物没有该层，需宿主自己 `import 'mp-taro-kit/theme/light'`（或 `dark` / `auto`）。同目录另有 `dist/theme/*.rpx.css`：那是插件拼 `app-origin` 用的注入变体（晚于 pxtransform，必须自带 rpx），不是出口，消费方不要直接 import。

## 运行时约定

### 平台能力注入

宿主用 `app.createKitApp` 在 app 入口一次装配，内部调 `platform.configure(faces)`；直接调 `platform.configure` 是低层路径，仅用于不用 `app.createKitApp` 的场景。平台方法清单与分层边界见[平台能力注入](platform.md)。缺字段或非对象当场抛；未配置时 `platform.getFaces()` 每次抛带修复指引的 Error。配置槽是跨副本单例。

### 挂载点

推荐用 `app` 默认对象的 `app.createKitApp(App, options)` 在应用入口一条接入（configure + 安全区 + 主题 + 命令宿主，可选能力按 `withXxx` 显式挂载）；细节见 [应用级接入](app.md)。

命令式宿主按能力拆成独立组件，各自只挂需要的那份，与同域默认命令对象分别导入：`mp-taro-kit/toast` 的 `ToastHost`（轻提示，独立 lifecycle）、`mp-taro-kit/dialog` 的 `DialogHost`（带遮罩与动作闸门）、`mp-taro-kit/image-popup` 的 `ImagePopupHost`（图片弹窗，基于 Popup 遮罩）；没有兼容组合出口。`toast.showToast` / `dialog.alert` / `dialog.confirm` / `imagePopup.showImagePopup` **按能力**同步检查对应宿主是否已挂载；没挂就调对应 API 每次抛带修复指引的 Error（错误点名 `ToastHost` / `DialogHost` / `ImagePopupHost`）。`toast.hideToast` / `imagePopup.hideImagePopup` 不检查。Loading 计数：`loading.beginLoading` 写计数状态，`useLoadingState()` 订阅（同口 `mp-taro-kit/loading`）；命令式全屏 Loading 没有界面组件（声明式 `Loading` 仍在 `mp-taro-kit/loading`），库默认不参与渲染——只有 `runtime.loading.defaultUi` 打开时 `KitPage` 才挂一份内置提示（`src/kit-page/LoadingFollowCount.tsx`，无独立出口），它不进 `commandHosts`。`dialog.confirm` 以 Promise 解析出布尔值，`dialog.alert` 解析即关闭；`toast.showToast` 返回 number id，用 `toast.closeToast` / `toast.hideToast` 收口；`imagePopup.showImagePopup` 返回 `Promise<void>`，逻辑关闭时 resolve，`imagePopup.hideImagePopup()` 关最新一条且幂等。

浮层闸门是库内唯一判定（`src/utils/gate-decide.ts`）：`decideGate(state, key)` 对「blocked 且未被 `lockExceptions` 放行」给出 `locked`，Popup 广播的状态与命令式 Dialog 投影出的状态形状一致；嵌套浮层用 `mergeNestedLock` 合并：任意一层锁住即整体锁住，**只有锁住的层才施加例外约束**，两层都锁时例外取交集；内层没锁时不吃掉外层的例外，内层锁住但没声明例外时也不继承外层的放行。可交互控件统一用 `useGate(key?)`（`src/hooks/use-layer-lock.ts`）接入，把自己的 `disabled` 与裁决取或、例外时保留命中；`Button` / `Switch` / `Segmented` / `Cell` 已接入，新增控件须走同一协议，不得自建第二套 `blocked && !exceptions.includes(key)`。闸门与 hook 都不对外开口，宿主只通过控件行为感知。WebView 的 CSS 命中层为这四类控件的例外子树恢复 `pointer-events: auto`，Skyline 另由面板 `catchMove` 与控件逻辑门兜底，双端同口径。

**屏蔽与转圈是两回事**：闸门只决定「能不能点」，置灰是它的可见反馈；转圈只属于真的在跑异步的那个动作。命令式 Dialog 用 `activeRef` 按「弹窗 → key」记在飞行动作数，例外允许并发（含同 key 重入），只有最后一个动作 settle 才解锁整框；正在跑的按钮转圈并降透明度（与禁用同一档，按压无反应），其余被锁的按钮置灰不转圈，例外按钮保持常态。`onFailed` 在 reject / 显式 false 时回调且弹窗保持打开可重试；动作返回 `false` 即「闸门拒绝、保持打开」，不自动关闭。

`mp-taro-kit/overlay` 另导出通用浮层生命周期 `createOverlayLifecycle` 及 `OverlayLifecycle` / `OverlayScope` 等类型、栈工厂 `createOverlayStack`（生命周期要一个栈实例，工厂必须一起公开，否则宿主只能手写一份）、`OverlayPhase` 类型与 React 订阅桥 `useOverlayEntries()`（直接喂 `useSyncExternalStore`，不复制状态）；`useLoadingState(pageKey?)` 在 `mp-taro-kit/loading`。外部状态源驱动的浮层（命令弹窗等）统一走 `open → close（逻辑关闭，标 exiting 并结算一次）→ onExited → finish（物理清理）`；`dismiss` 做宿主卸载时的强制单项兜底，`clear` 做全局 reset 兜底，`isCurrent(id, seq)` 让异步回调在关闭或重开后作废。细则见[遮罩与浮层底座](overlay.md)。

`mp-taro-kit/command-host` 另给业务自绘命令式弹窗的通用工厂 `createCommandHost`（零 Taro，类型 `CommandHostViewProps` / `CreateCommandHostOptions` / `CommandHostHandle`）。业务只提供命令数据、`render({ command, open, close, finish })`、结果类型与 `fallbackResult`；页面归属、订阅、挂载登记、卸载结算与退场清理全由工厂复用上面的底座完成，不另公开 `useOverlayLifecycle` / `PageKeyContext` / host-mounts。默认 `exclusive: true` 顶掉同页旧命令（同 scope 的 `open` / `exiting` 旧条目立即物理移除，旧 `open` Promise 以 `fallbackResult` 结算，求值抛错则记日志并用 `undefined` 结算），`false` 允许并存；`kind` 必须非空且不含 `:`；同一个 `kind` 全局只定义一次且配置一致（同副本重复创建不一致始终抛错，函数按引用比较）。契约见[遮罩与浮层底座](overlay.md#通用命令式弹窗宿主)。

对话框命令的载荷是判别联合：`title` / 说明默认都进 `ContentPopup` 的 body，不碰 header 框；给了 `icon` 时，`title` / `note` / `icon` 改走 `ContentPopup` 的文字头，与 Popup 页共用同一套图标与字号渲染，body 只留说明。`actions` 的按钮文案、颜色与尺寸复用 Button 轴，尺寸默认 `md`（与 Popup 底栏按钮同型号），确定蓝 / 取消灰，`layout` 三档为 `spaced`（横排按内容宽 + `actionsAlign` 对齐，给 `ratios` 才按比例）/ `stack`（竖排）/ `joined`（竖线等分）。`position` / `width` / `closeable`（默认 `false`）/ `maskClosable`（默认 `false`，开启时映射为取消）/ `badge` / `headerImage` / `offsets` 都是数据化配置，不接 ReactNode。`onConfirm` / `onAction` 是可选的异步闸门：只有动作**返回 Promise（thenable）**才算在飞行动作并整框锁住、只有该动作按钮自己转圈，其余非例外按钮置灰可见（不是一起转圈），例外按钮保持常态；同步返回（`undefined` / `true` / `false` / 同步抛错）不登记活跃动作、不锁框、不转圈，按成功与否直接结算。例外允许并发，只有最后一个活跃动作结束才解锁。reject 或返回 `false` 保持打开可重试，其中 `false` 即「完成但留在原地」，不自动关闭；成功才走“逻辑关闭 → 退场完成 → 物理出栈”，Promise 在逻辑关闭时即结算，不延迟一个动画周期，退场期间保持 busy/lock 且忽略 `lockExceptions`，按钮转圈与文案不在动画里回退。`lockExceptions` 默认放行 `cancel`。动作分派：默认按钮集合的 `confirm` 走 `onConfirm`，自定义集合（含键为 `confirm` 的自定义按钮，`alert` 同样适用）走 `onAction`，不会被静默丢掉；任何成功动作都 `resolve(true)`，只有 `cancel` / 关闭叉 / 遮罩 `resolve(false)`。`resetKitForTests()`（测试专用出口 `mp-taro-kit/testing`）清栈时会把挂起的 Promise settle 掉。产物级断言在 `tests/tree-shaking.test.mjs`，只引对话框能力不会带进 Loading / FloatingAction。

### Cell / CellGroup 的组内行为

props 表、四类用法与代码示例见 [Cell 单元格](cell.md)。`.d.ts` 只表达 props 类型，以下几条由运行时保证：

- `CellGroup` 没有 `inset` / `frame`；`border`（`CellGroupBorder`，默认 `both`）只管组级上下外框线画不画，不提供卡片外观：独立列表默认通栏，要卡片外观就把它作为 `Card` 的顶层块，不带 Card 的弹窗内列表可用 `border="none"` 去掉上下线。卡片的块间线由 `Card` 按顶层顺序插入，组级上下线宽度由继承的 `--mptk-block-edge-w` 在卡片内归零，行内缩由 `--mptk-block-inset` 从 16px 切到 12px；Card 与 Cell 无 React context、无 symbol、无 cloneElement（完整线规则见 [Cell 单元格](cell.md)）。
- 行间线由 `CellGroup` 在相邻顶层行之间插入，数组与 Fragment 摊平后计数；独立使用的 `Cell` 不画线，也没有 `border` prop。
- 点击态由 `onClick` 派生（不暴露 `clickable`），`isLink` 只渲染箭头，`disabled` 短路回调与按压反馈。
- `value` 优先于 `children`，`rightIcon` 优先于 `isLink` 箭头；内容位均为 `ReactNode`。
- 本库不接路由：Vant 的 `url` / `link-type` 不做，跳转由宿主经 `onClick` 注入。

### Switch / Segmented 的异步切换

props 表与用法见 [Switch 开关](switch.md)、[Segmented 分段选择](segmented.md)。`.d.ts` 只表达 props 类型，以下几条由运行时保证：

- 两者共用 `src/hooks/use-async-change.ts`：回调返回 thenable 时**立刻锁点击进入等待态，界面位置不动**，成功后由宿主把新值传回来才切换；显式 `false` 与 rejected Promise 都算失败，失败只调 `onFailed`，不做回弹（对齐 Ant Design Mobile）。
- 宿主给回的 `checked` / `value` 始终是唯一真值，组件从不自己改它；因此没有临时显示值，原 `change-state.ts` 已删除。
- 禁用态包含整控件、段级 `disabled`、外部 `loading` 与等待中四种，任一成立都短路回调。
- 转圈统一由 `src/loading/Spinner.tsx` 自绘，不依赖图标字体包；只有光板 Switch 引 `Spinner` 本身（`mp-taro-kit/loading`），`Segmented` 不引（等待态走底色呼吸），都不引整条 `loading` 出口。等待失败的错误输出到控制台，不向页面抛出。

### 错误口径

| 类别 | 行为 |
|---|---|
| 开发者契约违例 | 每次抛带修复动作的 Error，不静默降级 |
| 运行时数据坏 | 按约定返回兜底值或结果对象（如 storage 的 `StorageResult<T>`），不抛给页面 |
| 平台调用（`weapp.call` / `callSync` / `callOn` / `callOnSync`） | 成功与失败都返回 `Result<T>`，不抛；失败 `error.kind` 为 `'native'`，`cause` 保留原始错误，`message` 依次取 `Error.message` / 对象 `errMsg` / `String(error)`；方法名不存在（含接收对象上没有该方法）、平台 reject、调用层同步抛错都落进 `success: false`。`callOn` 的方法既不回调也不返回 thenable 时会一直等待（无超时）。**开发者契约违例照抛**：`call` / `callSync` 未 `platform.configure()` 或缺 `invoke`，`callSync` / `callOnSync` 命中 thenable |
| 路由导航（`router.to` / `replace` / `reLaunch` / `switchTab` / `back` / `navigate`） | 成功与失败都返回 `Result<RouteOutcome>`，不抛；成功 `data` 为 `{ action, to, from, meta }`，失败 `error.kind` 为 `busy` / `depth` / `cancelled` / `guard` / `platform`（`platform` 与守卫抛错的 `guard` 在 `cause` 保留原始错误）；`afterEach` 收到的 `RouteResult.error` 同口径。**开发者契约违例照抛**：未 `platform.configure()`、`navigate()` 指令非法抛 `TypeError` |
| 平台异常、网络失败（`createHttp` 请求 / 上传） | 请求成败翻成 `Result<T>`，不抛 `HttpError`：2xx 且 hooks 未抛错为 `success: true`；其余为 `success: false`，`error.kind` 取 `HttpError.kind`（`network` / `timeout` / `cancelled` / `http` / `business` / `hook` / `auth`），`code` 仅 `statusCode > 0` 时写、`detail` 为 `err.data`、`cause` 为原 `HttpError`（含 `statusCode` / `header` / `request` / `cause`；鉴权失败另带 `reason: AuthErrorReason`）。参数非法 `TypeError` 等开发者缺陷照抛，不折成 `Result`；hooks 仍可抛 `HttpError` 作为失败原因 |

### resolve 但业务失败

微信 API 里有一类失败既不抛也不 reject：Promise 正常 resolve，业务结果放在返回值里。`weapp.call` 的 `success` 判断不了它们 —— `success: true` 只说明调用层没出事，必须继续看 `data`：

| 场景 | 返回表现 | 判断方式 |
|---|---|---|
| `showModal` 点取消 | resolve，`confirm: false` / `cancel: true` | 看 `data.confirm` |
| `requestSubscribeMessage` 用户拒绝 | resolve，对应模板值为 `'reject'` | 看 `data[模板 id]` |
| `getSetting` 未授权 | 恒 resolve，`authSetting[key] === false` | 看 `data.authSetting` |
| HTTP 4xx / 5xx | Taro request resolve，`statusCode >= 400` | 走 `createHttp` 时按 `error.kind: 'http'` 失败（`code` 为状态码）；直接调 Taro 时自己看 `statusCode` |

### 微信能力的类型映射

`weapp.call` / `callSync` 的 `name` 接受任意字符串，默认 `data` 是 `unknown`，要类型就手写泛型实参（`weapp.call<{ code: string }>('login')`）。宿主也可以在自己的 `.d.ts` 里补一份映射，调用点就不用再写尖括号：

```ts
import weapp from 'mp-taro-kit/native'

declare module 'mp-taro-kit/native' {
  interface NativeMethods {
    login: { code: string }
    getStorageSync: string | undefined
  }
}

const r = await weapp.call('login')            // data: { code: string }
const token = weapp.callSync('getStorageSync') // data: string | undefined
```

`NativeMethods` 在库内保持空接口、不枚举任何微信 API；没补过的方法照常可调，`data` 仍是 `unknown`。这一层只做类型推断，**不会**把拼错的方法名变成编译错误——`name` 必须继续接受任意字符串，否则“任意微信 API 都能走”的口子会被封掉，拼错只能在运行期表现为 `success: false`。

### 布尔结果统一 `success`

所有对外结果对象的布尔判别字段都叫 `success`：`Result.success`（`weapp` / `createHttp` / 路由导航共用）、`RouteResult.success`。storage 的 `StorageResult` 是四态 `status`（`success` / `missing` / `expired` / `error`），不能压成布尔；`BatchResult.ok` 是**数组**（装读取成功的条目），不是布尔判别字段，按非布尔项保留原名：`missing` 与 `expired` 该不该写默认值、`error` 该不该报错，是三种不同处置；`Codec.encode / decode` 的判别字段同样是 `success`。

### 样式基线（必需）

本库的值**只有一处真源**：项目根 `kit.config.mjs`（见[统一配置](config.md)）。构建前生成器把 `page` / `base` / `surface` / `light` / `dark` 五组声明写进 `src/design/_tokens.scss` 的五个 mixin（哨兵注释定位），再由 Sass 编成 `dist/theme/*.css`。这些都是生成物，头上带输入指纹，勿手改；改皮肤改配置。`src/<组件>/style` 只放控件自身样式，不放页面级规则；页面基线也不为它另开出口。

`base` 只承载布局基线与非颜色变量，**不含任何主题相关声明**：

| 内容 | 作用 |
|---|---|
| `page` mixin：`page { height: 100% }` + 页面默认正文 | 页面满屏底框与默认色 / 字号，接入方页面不必再写；由 `platform.page` 独占，不进 `base` |
| `--mptk-*` 变量 | 组件样式取值来源，取值由 `kit.config.mjs` 在构建期写入 |
| `surface` mixin | `page { background-color: var(--mptk-surface-base) }`，是否由 WXSS 画页面底色的出口策略 |

**页面底色是出口策略，不是基线**：固定单色 `light` / `dark` 都 include `surface`，变量值与声明落在同一个 `page` 选择器上，底色就是选定的那一套。`auto` 出口**不** include `surface`——它的暗色值挂在后代 `.mptk-dark` 上，若把底色写死在 `page`，祖先就恒取明色值，后代无从覆盖，转场首帧露白。此时页面底色交给微信官方窗口主题配置（`app.json` 的 `darkmode` + `themeLocation` + `window.backgroundColor` 的 `@变量`），由框架在页面创建前解析；`createKitApp` 运行时会按主题固定同步窗口底色。

底部安全区**不在 `page` 上让位**：Skyline 下 `page` 的 padding 区域不绘制背景，会露出窗口底色。改由页面根容器自己 `padding-bottom: env(safe-area-inset-bottom)` 并铺 `--mptk-surface-base`（或挂 `<SafeArea bottom />`），安全区背景才会跟随主题；这是内容区底色，不是首帧解法。Android 的系统手势条区域只认窗口背景色，宿主在 app 入口用 `Taro.setBackgroundColor` 按当前 mode 同步。

主题样式由插件按 `kit.config.mjs` 的顶层 `theme` 自动打包进产物，**消费方不需要手写主题 import**：

| `kit.config.mjs` 的 `theme` | 打包内容 | 能力 |
|---|---|---|
| `'auto'`（默认） | `theme/auto.css`（明暗两套） | 跟随系统 + 支持 `setThemeMode` 运行时切换 |
| `'light'` | `theme/light.css`（仅明色） | 固定明色，不可切，省约 10 KB |
| `'dark'` | `theme/dark.css`（仅暗色） | 固定暗色，不可切，省约 10 KB |

`theme/{light,dark,auto}` 仍作为低层 CSS 出口保留给不使用 `createKitApp` 的宿主；使用 `createKitApp` 时无需再引。组件样式只写 `var(--mptk-*)`、不自带兜底值，主题样式缺位则配色、字号、间距、圆角全部取不到值；因此 `kit.config.mjs` 的 `theme` 必有一个有效值（默认 `auto`）。

不需要这条基线的页面（自定义高度、贴底的全屏页），在宿主样式里覆盖同名属性即可，不要改本库文件。变量名、前缀与兜底值构成对外契约，改名需同步迁移步骤。

#### 明暗开关：构建期三选一

| 路径 | `kit.config.mjs` 的 `theme` | 行为 | 要不要 JS |
|---|---|---|---|
| 固定明 | `'light'` | 只有明色值，宿主定制配色全是明色 | 不要 |
| 固定暗 | `'dark'` | 只写基线与暗色值，不铺明色、不做覆盖，与系统设置无关 | 不要 |
| 跟随系统并可切换 | `'auto'`（默认） | 明色为基线，`.mptk-dark` / `.mptk-light` 只覆盖颜色键，由 `setThemeMode` 随时切，也可套在容器上局部反色 | 要，`createKitApp` 已装配 |

三份都由同一份配置生成的 `_tokens.scss` mixin 编译，颜色值只在配置里写一次，组件仍只写 `var(--mptk-*)`。选择固定单色时运行时会锁定在该模式，`setThemeMode` 不能切走；`auto` 同时支持 `light` / `dark` / `auto` 三态，窗口底色由 `createKitApp` 固定同步。`theme.mode` 只决定 `auto` 打包时的运行时初始模式，与 `theme` 的打包选择是两件事。

##### 运行时热切换的接入

标准接入走 `createKitApp` 的 `theme` 选项，主题回调与安全区真值由装配层生成，宿主不直接调下面两个 API。以下为低层形式，仅供不用 `createKitApp` 的消费端：平台能力全部由宿主注入，库侧主题层保持零平台依赖。

```tsx
import 'mp-taro-kit/theme/auto'
import theme from 'mp-taro-kit/theme'

theme.setThemeMode('auto', {
  systemDark: () => Taro.getAppBaseInfo().theme === 'dark',
  onSystemDarkChange: (notify) => {
    const onChange = ({ theme }) => notify(theme === 'dark')
    Taro.onThemeChange(onChange)
    return () => Taro.offThemeChange(onChange)
  },
  onThemeChange: (dark) => {
    // 业务副作用；窗口底色由消费方自行同步
  },
})
```

`theme.auto` 的明暗颜色来自统一配置的窗口字段与设计令牌，与 `app.json` 的 `@bgColor` 同源，色值不写第二份。开关里再调同一个 API 即全站热切换，不用刷新、不用通知任何页面：`theme.setThemeMode('dark')`，取值 `'light' | 'dark' | 'auto'`。

**顶部安全区真值**在 app 入口注入一次（`configureSafeArea`）。页面 `navigationStyle: 'custom'` 时 `fixed` 从屏幕顶起，而 `env()` 只给得出状态栏高度、给不出胶囊下沿，贴顶浮层必须用平台真值让位：

```ts
import Taro from '@tarojs/taro'
import platform from 'mp-taro-kit/platform'

const windowInfo = Taro.getWindowInfo()
const menuButton = Taro.getMenuButtonBoundingClientRect()
platform.configureSafeArea({
  statusBarHeight: windowInfo.statusBarHeight ?? 0,
  menuButton: { top: menuButton.top, height: menuButton.height },
})
```

平台层的 safe-area 单例（`src/utils/safe-area.ts`）零平台依赖，只存注入快照；Popup / Drawer 读快照，把目标位置内联成内容区 `padding-top`，面板保持贴边定位。未注入时不猜，走 CSS `env(safe-area-inset-top)` 兜底。详见[遮罩与浮层 API](overlay.md)。

**`auto` 出口不画页面底色，需要深色首帧时在 `app.config.ts` 写 `darkmode: true`**——这是窗口主题的唯一开关。不写，插件完全不碰 `app.json`，窗口保持宿主自己的设置（单明主题项目就属于这种，什么都不用配）；写了，插件在 `generateBundle` 补 `themeLocation` 与缺失的窗口背景字段，并从 `kit.config.mjs` 生成 `theme.json`：

```ts
// app.config.ts
export default {
  darkmode: true,
  window: {
    navigationBarTextStyle: '@navTxtStyle', // 导航栏字段由宿主自己声明
  },
}
```

`themeLocation` 不要写在这里：Taro 内置通道会去 `src` 读同名文件，与插件 emit 到 `dist` 的资产冲突，所以由插件在生成期补。窗口背景四项（`backgroundColor` / `backgroundColorTop` / `backgroundColorBottom` / `backgroundTextStyle`）只补缺失项，宿主显式写过的以宿主为准。导航栏字段（背景色 / 文字色）插件不代写：自定义导航栏项目不需要，使用原生导航栏的项目自己写；`theme.json` 里的 `navBgColor` / `navTxtStyle` 变量照常可用。

`theme.json` 内容按 `kit.config.mjs` 的 `platform.weapp.window` 两档算出：

```json
{
  "light": { "bgColor": "#f2f3f5", "bgTxtStyle": "light", "navBgColor": "#fff", "navTxtStyle": "black" },
  "dark":  { "bgColor": "#15181c", "bgTxtStyle": "dark",  "navBgColor": "#15181c", "navTxtStyle": "white" }
}
```

`darkmode: true` 同时是 `getSystemInfoSync().theme` / `onThemeChange` 有有效值的前提。`theme.json` 的 `bgColor` 两档必须与 `--mptk-surface-base` 的明暗值一致，发布守卫与回归测试会核对，不允许两处漂移。

页面**不用写主题代码**，但根容器要用库的 `<KitPage>` 替换原来的根 `<View />`（层级不增加，`KitPage` 不设 `height`，高度链仍由宿主自己的外壳类控制）：`<KitPage className="order-page">{children}</KitPage>`。命令宿主由 `KitPage` 挂在页面树里，它们自己读同一份主题状态挂标记，Dialog 一起换色。

`.mptk-dark` 只覆盖 `dark` mixin 的颜色键，`.mptk-light` 只覆盖 `light` mixin 的颜色键（套在容器上就是局部反色），其余基线变量继续从 `page` 继承。`page` 自身不能被后代 class 反向改色，所以本出口**不在 `page` 上声明底色**：首帧底色由上述官方窗口主题配置在页面创建前决定；`KitPage` 铺 `--mptk-surface-base` 是 Skyline 安全区要求的内容区底色，不承担首帧；回弹区与 Android 手势条由 `onThemeChange` 触发的 `setBackgroundColor`（或 `createKitApp` 的固定同步）保持一致。主题状态走 `theme` 层持有、`store` 底座存快照的跨副本单例，不新建 React Context；库自带的主题 / loading / 浮层状态冷启动重建、不做持久化，消费端要用 `mp-taro-kit/store` 的 `createKitStore(..., { persist })` 管自己的业务状态时才由自己决定 storage。

##### 边界与验证状态

已在演示站编译产物里核实：`app.json` 的 `@变量` 与 `themeLocation` 落盘、`theme.json` 自动进产物根、`auto` 出口的 `page` 规则不含 `background-color`、`light` / `dark` 出口仍自带底色、明色与暗色值各一份。但产物里有值不等于渲染生效：

- `theme/auto` 的运行时切换依赖 JS 监听系统主题，`createKitApp` 已装配；不使用 `createKitApp` 的低层宿主需要自行注入 `setThemeMode` 的平台能力。
- 官方窗口主题配置只跟随**系统**主题，微信没有「页面创建前覆盖系统主题」的开关。因此「跟随系统」模式首帧由 `theme.json` 定色；用户强制明 / 暗（覆盖系统）时，首帧色仍由系统给，只能由 `setBackgroundColor` 在 JS 执行后同步，这是平台边界。
- `.mptk-dark` 挂在后代节点后 CSS 变量继承是否生效、暗色字形切换、转场首帧是否还有残留白闪，均待 Skyline 与 WebView 双端实机验证。
- 多色图标的颜色固化在字体调色板里，不跟随明暗，需要变体字形，见[图标字体](icons.md)。

#### 整屏背景图

底部安全区由页面根容器 `padding-bottom` 让出，背景图铺在 `page` 或根容器上都能盖住安全区；按图的放法选：

| 放法 | 写法 | 说明 |
|---|---|---|
| `page` 背景图（推荐） | `background-image` + `background-size: cover` | `page` 没有安全区 padding，图直接铺到屏底；内容避让仍由根容器负责 |
| `<Image>` 子节点 | `position: fixed` + 四条边 0 | fixed 相对视口，图铺满屏，内容仍在安全区内 |
| 图贴底且不要安全区 | 根容器不写 `padding-bottom` | 内容会贴着 home indicator，慎用 |

图比屏短时，把 `--mptk-surface-base` 覆盖成图的主色，露出来的就是同色而非白边——这是底色走 token 而非写死白的原因。

`background-origin` 与 `background-image` 在 Skyline 下未实测（Skyline 的 CSS 是子集），WebView 端为标准行为。消费端若跑 Skyline，优先用 fixed 定位的 `<Image>`，它只依赖 `position: fixed`，两端都稳。

## 版本区间

| peer | 已验证区间 | 由谁提供 |
|---|---|---|
| `react` | `>=18.0.0 <19.0.0` | 宿主 |
| `@tarojs/taro` | `>=4.3.0 <5.0.0` | 宿主 |
| `@tarojs/components` | `>=4.3.0 <5.0.0` | 宿主 |

上限是实测边界，不是保守估计：React 19 在 Taro 4.3.x 启动即抛 `TypeError`，Taro 5 未验证。`devDependencies` 中的 `@types/react` 与 `@tarojs/components` 只服务本库编译期，不进入运行时，也不进入发布包。

## 相关

- 架构：[架构总览](../architecture/overview.md)

## 更新日志

- 2026-11-07 22:38:05：新建
- 2026-11-07 22:40:05：填实出口清单、运行时约定与版本下限
- 2026-11-08 20:23:41：补 ui/icon 出口，子域数量改为七个
- 2026-11-11 16:02:03：新增样式基线一节：通用样式唯一落点 styles/tokens、必需引用与覆盖方式
- 2026-11-11 16:07:04：补整屏背景图写法：background-origin、fixed 定位 Image 与底色兜底
- 2026-11-11 17:44:05：补组件级与图标包级细路径、通配展开校验、CJS 口径与明暗契约
- 2026-11-11 17:58:24：明暗改成一个 import 三选一：固定明 / 固定暗 / 跟随系统，宿主不再需要覆盖变量
- 2026-11-11 19:58:18：真源收敛到 design/_tokens.scss 的 mixin，固定暗零覆盖
- 2026-11-11 20:06:19：修正固定暗描述：只写基线与暗色值，零覆盖
- 2026-11-11 21:26:52：补演示站编译产物核实结论：三选一主题与基础图标包均真实进包，Skyline 实时重算仍待实机验证
- 2026-11-11 22:16:11：补首个组件级细路径实例与 Cell 组内运行时约定
- 2026-11-11 22:30:25：组内行为指向 Cell 用法文档
- 2026-11-11 22:50:04：字号档位统一为 12/14/15/17/22，禁止宿主与演示站整体覆盖
- 2026-11-11 23:01:08：底部安全区改由页面根容器让位，附窗口背景设置
- 2026-11-12 11:39:42：新增运行时热切换主题出口与接入契约，编译期三选一并存
- 2026-11-12 12:32:02：页面底色改为出口策略并接入官方 DarkMode 窗口主题配置
- 2026-11-12 14:53:57：补两个组件级细路径、控件高度三档与异步切换运行时约定
- 2026-11-12 15:43:19：补控件主色轴与业务色解耦、内置四色及自定义色值口径
- 2026-11-12 16:39:14：补基础色板、明暗键同名同数与派生档口径
- 2026-11-12 17:24:24：转圈改为自绘双色缺角环，去掉图标字体依赖
- 2026-11-12 18:22:33：转圈改为自绘 8 点圆点环，绕开 Skyline 单边边框让圆角失效
- 2026-11-12 20:42:05：转圈改为 TDesign circular 圆环与 SpinKit 六点追逐两形态，默认圆环
- 2026-11-12 20:49:51：环宽对齐 TDesign 实测比例（约 17% 直径），Loader/Loading 补 color，三形态统一默认主色
- 2026-11-12 20:56:53：加载圈五档改为跟字号一一对应，取字号的 1.6 倍（20/22/24/28/36）
- 2026-11-12 21:14:07：异步切换统一走 useAsyncChange，删掉 change-state 临时显示值
- 2026-11-12 21:14:30：默认色按组件区分，去掉已删除的 change-state 引用
- 2026-11-13 09:37:35：等待态改为按有无内容位分流：光板控件转圈，有内容的换底色呼吸
- 2026-11-13 09:55:46：呼吸改为只作用在选中滑块：周期快 5 倍到 280ms、谷值加深到 .2，演示站等待时长翻倍
- 2026-11-13 10:08:23：白滑块改为灰白换色呼吸（--mptk-control-thumb-dim 明暗各一支），彩色滑块仍走 opacity
- 2026-11-13 15:13:41：补 ui/card 组件级细路径与卡片族同子域并列规划
- 2026-11-13 16:42:48：补 ui/infra 卡片上下文；CellGroup 装在 Card 里自动派生 --in-card，消费方零参数
- 2026-11-13 18:43:59：运行时约定补贴边内容声明契约：Card 派生 --edge-content 关掉壳的上下留白
- 2026-11-13 23:24:15：图标出口行同步到命名空间分层路径
- 2026-11-13 23:51:56：补 ui/display/icon 与 ui/icon/all 出口
- 2026-11-14 01:24:34：design 出口补 CONTROL_SIZE_DEFAULT，控件默认档统一到这里
- 2026-11-14 01:31:50：运行时出口补 .mptk-light：只覆盖颜色键，可套容器局部反色
- 2026-11-14 12:12:20：控件默认档改 md（40）
- 2026-11-14 23:43:34：补 config / plugin 出口，样式真源翻改为 kit.config.mjs
- 2026-11-15 00:20:59：出口契约表改写真源
- 2026-11-15 15:46:45：Card 出口补 CardVariant
- 2026-11-15：控件高度出口由三档改五档，size 取值同步为 xs|sm|md|lg|xl
- 2026-11-15：刻度补 xxs（16）成六档；Tag 出口补 TagSize / TagRadius / TagVariant，Tag 取 xxs|xs|sm|md 子集
- 2026-11-15：16 档改名 3xs、空出的 xxs 给新增的 20px 档，刻度成七档；Tag 的 size 变为 3xs|xxs|xs|sm|md
- 2026-11-15 16:45:00：控件默认档 md → sm（32 / 14，对齐 WeUI mini）
- 2026-11-25 11:12:26：补命令式 API 三个按能力子入口与 app/kit-page 精确出口
- 2026-11-25 11:56:19：对话框子入口同出口提供 DialogHost 与载荷类型，补 Promise 闸门与产物级按需引入契约
- 2026-11-25：对话框按钮尺寸轴复用 Button，默认 md 与 Popup 底栏同型号
- 2026-11-21：补 ui/content-popup 组件级单元与 layout 转发出口
- 2026-11-25：`ui/card` 出口补 `CardHead` / `CardHeadProps`，与 Card 同单元；段头声明 `CARD_SECTION_HEAD` 进 `ui/infra`
- 2026-11-25 22:25:18：`ui/card` 的 `CardProps` 删除 `title` / `subtitle` / `extra` / `headerDivider`，标题统一走同单元的 `CardHead`，不再兼容老写法
- 2026-11-25 23:12:08：`ui/card` 结构类新增 `mptk-card__content`：body 恒满宽，普通内容的左右留白下沉到这一层，标题横线与 CellGroup 组级线都通到卡片边
- 2026-11-25 23:52:13：`ui/card` 标题类新增 `mptk-card-head--divider-top`，与 `--divider` 共用 `var(--mptk-border)` 线档；上下间距由标题的线类自带
- 2026-11-26 17:06:57：补浮层闸门单一判定：decideGate/mergeNestedLock 嵌套例外取交集、useGate 统一接入，屏蔽与转圈解耦（只有活跃动作转圈、其余置灰），例外并发按 key 集合结算
- 2026-11-26 17:36:12：修正嵌套合并：只有锁住的层施加例外约束；并发改为按弹窗+key 计数表；onAction 对 alert 与自定义 confirm 均生效，成功动作统一 resolve(true)
- 2026-11-26：Toast 重建，命令宿主恢复三件；出口清单与运行时约定补 `ui/commands/toast` 子入口及 Toast 命令口径
- 2026-11-29 12:10:00：更新 Card/Cell 细路径出口与运行时约定
- 2026-11-29 12:56:00：旧 card-context/--in-card/--edge-content/CardHead 段线口径作废：改为通用块变量与 Card 插块间线
- 2026-11-29：新增 `mp-taro-kit/store` 出口（createKitStore 工厂 + 自有类型，不导出 zustand 上游类型）；runtime 出口说明补 singleton 转发与主题/安全区状态
- 2026-11-30：`mp-taro-kit/runtime` 单点出口补齐配置契约（`defineKitConfig` / `setKitConfig` / `getKitConfig` / `DEFAULT_KIT_CONFIG` 及类型）与页面身份 provider（`setPageKeyProvider` / `currentPageKey`），独立 `./config` 出口保留
- 2026-11-30：新增 `ui/actions/color-roles` 与 `ui/actions/button-color` 细粒度出口；`app/kit-page` 登记；`ui/display/{divider,badge,tag}` 细路径补齐
- 2026-11-30：`mp-taro-kit/testing` 收敛为唯一复位入口，UI / core / runtime 不再导出旧 reset；负向 guard 禁止 `store/registry`、`testing/reset` 成为公开子路径
- 2026-11-30：store 同 id 但 options 签名不一致时直接抛错，避免跨副本静默串店
- 2026-11-30：新增 `./app/create-kit-app` 精确出口；`./app/kit-page` 口径区分 ESM 摇树与 CJS（barrel 在 CJS 下仍会带浮动列样式）；config 出口补 `KitConfigDefaults`
- 2026-12-01：新增 `./store/react` 出口（useKitStore / defineKitStore / UseBoundKitStore），对齐 zustand useStore / create；store 根出口保持零 React 依赖
- 2026-12-01：删除冗余出口 `./storage/testing`（复位只留 `./testing`，`./testing` 改为目录出口）；`createStorage` 新增 `prefix`，storage 层不再 import `runtime/kit-config`；`showLoading` 句柄按页归属、宿主按页校验并回收本页句柄
- 2026-12-01：loading 补 `withLoading` / `openLoading` / `ShowLoadingOptions.key` 页内幂等；`LoadingHost` 新增可选 `text`；`KitStorage` 不再暴露 `setDriverForTesting`，`./storage` 不再导出 `clearDefaultStorageDriver`
- 2026-12-01：storage 修正三处语义：不可序列化的值（`undefined` / 函数 / Symbol）报 `encode` 而不是写坏信封后报 `ok`；默认 driver 改为调用时读取，可晚于实例创建注册；`Date` 标记只认单键对象，业务数据带同名键不再被整只吞成 `Date`
- 2026-12-02：命名空间判定从「只看前缀」收紧为「业务键段不含裸 `:`」：已存在的 `order:legacy:*` 不再被 `order` 的 `keys` / `clear` / `cleanup` 认领误删
- 2026-12-02：`getMany` 单条非法 key 只让该条失败（保留 `invalid-key`），合法条目照常返回；`showToast` 在展开态新建的条目不单独计时，收起后按 `expiresAt` 续上；loading 空闲快照共用同一对象，不再随访问过的页面数缓存
- 2026-12-03 10:05:21：HTTP 内核改为成熟框架风格：成功直接返回数据、失败抛 HttpError，移除新内核 HttpResult
- 2026-12-03 16:10:45：平台注入口径改为引用 platform.md
- 2026-12-04：补 `./core/weapp` 出口（`weapp.call` / `callSync` + `NativeResult`），错误口径加平台调用一行，新增「resolve 但业务失败」表
- 2026-12-04：补 `persist.onRehydrateStorage` 与读失败告警、`getMany` 缺失/过期不出现在 `ok`/`failed` 的口径、`BatchResult.ok` 为数组例外、`core` 的 `request` 与 `createHttp` 两套错误模型对照
- 2026-12-05：移除命令式全屏界面 `LoadingHost`（声明式 `Loading` 保留；状态归 `useLoadingState()`）；开启入口收敛为 `beginLoading()`，删除 `showLoading` / `hideLoading` / `openLoading`；`createHttp` 新增 `loading` 开关（默认关，开启后请求前后自动 ±1）
- 2026-12-04：`invoke` / `weapp.call` / `callSync` 参数改为按位置透传；`StorageResult<T>` 名称写全；`request` 非 2xx 时 `error` 为 `HTTP <statusCode>`
- 2026-12-04：布尔判别字段统一为 `success`：`HttpResult.ok` / `RouteResult.ok` → `success`，storage 的 `status: 'ok'` → `'success'`，`Codec.encode` / `decode` 同步；新增 `NativeMethods` 类型映射小节
- 2026-12-04 16:05:09：删除 mp-taro-kit/utils 出口，主出口改四域汇总
- 2026-12-05 15:33:17：出口段补 Badge 徽标契约链接
- 2026-12-06：请求自动计数的默认开关落到 `runtime.http.loading`（默认关）；新增 `runtime.loading.defaultUi` 与细出口 `ui/feedback/loading-follow-count`（跟随计数槽的内置等待 UI）
- 2026-12-07 22:40:05：同步配置真源改七键作者树：档位与默认档改指 foundation / runtime.ui，tokens 落点补 page mixin
- 2026-12-08 10:51:36：登记色值边界 helper 与 Button 语义色映射出口
- 2026-12-08 11:36:10：登记 control-color 细路径并修正 Cell 用法数量
- 2026-12-08 11:46:55：新增 buttonColorPolicyFromKitConfig，统一控件字色派生的页面底来源
- 2026-12-08 12:25:07：CSS 副作用出口补 types 条件与空模块声明，适配 TypeScript 7
- 2026-12-08 15:07:15：运行时单例真源路径补全为 src/utils/singleton
- 2026-12-08：`CellGroup.border`（`CellGroupBorder`）回归细出口：只管组级上下外框线，默认 `both`；同步修正「CellGroup 没有 border」旧口径
- 2026-12-08：`./core/weapp` 增加 `callOn` / `callOnSync`（对象方法通道），`FOLLOW_DELAY_MS` 换成 `FOLLOW_DELAYS`（出现 / 消失两项，组件层取 `runtime.loading.showDelay` / `hideDelay`，常量自体是库兜底）
- 2026-12-08：`./core/http` 增加 `api.upload` 与 `onExhausted`；`bearerAuth` 支持 `header` / `scheme` 配置；登录态失效改抛 `ErrorKind:'auth'`，重发后仍失效会再判一次
- 2026-12-09：`./core/http` 与 `./core` 增加平台缓存透传 `enableCache`（仅 weapp / tt）；`createHttp` 增加并发去重（GET / HEAD 在飞共享 Promise，`runtime.http.dedupe` 默认开，单次 / 实例 / 配置三级覆盖）
- 2026-12-09 16:01:38：HTTP 出口补 request-level 字段表与 retryOnAuth 口径链接
- 2026-12-09：`./core/http` 增加请求级 TTL 缓存 `cacheFor` / `force` / `invalidates` / `invalidateCache` / `cacheScope` / `maxCacheEntries`；缓存键与去重键分离，不含 `beforeRequest` 注入的易变头
- 2026-12-09：请求缓存参数：实例 `defaultCacheFor` 只作默认时长、不隐式开启缓存；单次 `cacheFor` 不传不缓存、`true` 用默认、正数指定，不再接受 `0`；`force` 可单独用（按实例默认回写）；明确 `cacheFor` 是写入时寿命
- 2026-12-09 17:34:00：修正 `core/http` 行 `upload` 的排除字段清单，补 `cacheFor` / `force` / `invalidates`，与 `UploadOverrides` 的 Omit 保持一致
- 2026-12-09：缓存键口径改为指向 http.md 的短指针并补归一口径与只读契约；upload 排除字段在运行时按同一清单拒绝
- 2026-12-09 21:25:49：写清 resetKitForTests 不触碰已创建实例闭包状态
- 2026-12-10：窗口主题改由宿主 app.config.ts 的 darkmode 开启，插件不再无条件写 app.json；导航栏字段由宿主自行声明，theme.json 示例明档色值改为 #f2f3f5
- 2026-12-10 15:28:02：出口清单表格改为字符画树，树后补引用方法与各域说明，Spinner 给可复制示例
- 2026-12-10 15:55:22：出口树补 Loading/Loader/Dialog、Popup/Overlay/ImagePopup、Button、导航三件套与 card/head；组件出口改为自动带样式，引用说明改一行
- 2026-12-10 16:25:33：修正出口树的伪节点标注与样式对应表；补 infra 与命令宿主样式归属
- 2026-12-10 16:37:14：样式对应表按最终 CSS 依赖链重写，覆盖跨组件样式
- 2026-12-11：出口重划后 popup 样式链漏带 Overlay，现补回；content-popup / image-popup / dialog / kit-page 经 popup 传递带入，样式对应表同步
- 2026-12-11：关闭叉升为 `./close-glyph` 独立出口（Popup / Toast 不再跨组件拿内部零件）；`kit-page` 装配 NavBar 后样式链补导航栏
- 2026-12-12 01:15:35：nav-bar 出口补回首页策略与图标字体样式链
- 2026-12-12 02:10:13：nav-bar 策略函数与 `NavBarHomeTarget` / `NavBarHomePayload` 等类型登记到出口说明
- 2026-12-12 02:58:00：出口计数按 `package.json#exports` 校正为 41 条 / 38 个 `src` 入口
- 2026-12-14：新增应用启动（`createKitApp` 的 `startup` 选项）与页面生命周期 hook；hook 并入 `kit-page` 出口，出口仍 41 条
- 2026-12-14 17:47:58：应用启动命名与应用级接入文档锚点同步
- 2026-12-14 21:20:05：kit-page 出口补登记子组件生命周期能力：子组件等页面相位后跑自己的回调，出口数仍 41 条
- 2026-12-15 11:48:06：新增 ./share 出口：useShare 与分享类型（零 Taro），出口计数更新为 42 条 / 39 个 src 入口，补 share 说明与 kit-page 分享桥接
- 2026-12-15 15:22:22：运行时主题低层示例改从 HOST_KIT_CONFIG.window 取窗口色，不再假设 src/theme.json
- 2026-12-15 18:02:08：新增 ./behaviors 出口，出口计数更新为 43 条 / 40 个 src 入口
- 2026-12-15 20:15:51：behaviors 出口补 KitBehaviorsOption，注册描述改为单键两形状
- 2026-12-15 23:30:00：app 出口登记 `LifecycleStopHandler` 与 `kitPage.onLifecycleStop`；kit-page 条目补停止能力（`stop()` / 页面 `onLifecycleStop` / `route`，[生命周期停止](lifecycle-stop.md)）
- 2026-12-16 17:41:48：删除 `./theme/runtime` 出口，运行时层合并进 `./theme/auto`（明色基线 + `.mptk-dark` / `.mptk-light` 覆盖）；出口计数回到 42 条 / 39 个 src 入口，主题样式改由插件按 `kit.config.mjs` 的 `theme` 注入 `app-origin`
- 2026-12-16 17:41:48：共享底座缺陷修复：`./overlay` 补导 `createOverlayStack`（原只导类型，公开的 `createOverlayLifecycle` 无栈可用）；`./http` 去重键改为「调用方显式头 + 鉴权指纹 / `cacheScope`」，修正 12-09 那条「去重键不含易变头」实为缓存键口径的表述；`./store` 补 immer 的 recipe 重载（`KitImmerStore` / `KitImmerStoreSet` / `KitImmerStoreWithSelector` / `KitImmerInitializer`）
- 2026-12-16 17:41:48：消除同名不同契约：`./http` 的平台直通层改名 `platformRequest` / `platformGet` / `platformPost` / `platformPut` / `platformPatch` / `platformDelete`，类型改 `PlatformCallOptions` / `PlatformResult`（原 `request` / `get` 等与 `createHttp().request` 同名但语义相反）；`<KitPage>` 的页面分享桥接保留单条（构建期未注入开关时平台不会调用，故与插件判定同源、不会自行打开分享）；修正 `http` 平台直通层的同名歧义
- 2026-12-16 15:34:58：theme 出口说明补注入变体 dist/theme/*.rpx.css（插件专用，不是出口）
- 2026-12-16 16:11:32：主题出口说明补 H5 边界：插件只注入 app-origin，H5 需手动 import
- 2026-12-16 19:20:00：`kit-page` 出口补 `usePageShare`（不用 `<KitPage>` 壳的函数页自接分享回调）；`share` 的 `KitShareDefaults` 支持函数形态；出口计数仍为 42 条 / 39 个 `src` 入口
- 2026-12-16：`kit-page` 出口的生命周期能力改为函数底座：`usePageLifecycle` / `useComponentLifecycle` / `usePageRoute`，行为选择与句柄都经 hook
- 2026-12-17：`./http` 补 `configureHttp({ instances })` / `getHttp(name)` 应用级命名实例入口（无默认实例 / 门面 / 顶层散函数），出口计数仍为 42 条 / 39 个 `src` 入口；`./app` 的 `CreateKitAppOptions` 补顶层 `http` 选项
- 2026-12-17 21:52:00：新增 js-utils 通用工具域：delay / dayjs / 44 插件 / 语言包细粒度出口
- 2026-12-17 22:40:27：share 出口补点击求值入口（dispatchShare / hasPageShare / createShareHandler）说明
- 2026-12-17 23:15:51：新增 ./countdown 出口：useCountdown 与纯函数，出口计数 47 条 / 44 个 src 入口
- 2026-12-18：版本下限改版本区间：`react >=18.0.0 <19.0.0`、Taro `>=4.3.0 <5.0.0`（1.2.0）
- 2026-12-18：新增 `./js-utils/result` 出口（`Result` / `ResultError` / `createResult` / `toResult`），出口计数 48 条 / 45 个 `src` 入口；`./http` 的 `createHttp` 改为所有请求方法直接返回 `Result<T>`（不抛 `HttpError`，`HttpError` 作为 `error.cause` 保留），不新增并行入口
- 2026-12-18：底座统一 `Result`：`./native` 的 `weapp.call` / `callSync` / `callOn` / `callOnSync` 改为返回 `Result<T>`（失败 `error.kind: 'native'`，原始错误保留 `cause`，删除 `NativeResult`）；`./router` 高 / 低层导航改为返回 `Result<RouteOutcome>`（错误分类 `busy` / `depth` / `cancelled` / `guard` / `platform`，`RouteResult.error` 归一为 `ResultError`）；`./http` 删除平台直通层 `platformRequest` / `platformGet` / `platformPost` / `platformPut` / `platformPatch` / `platformDelete` 与 `PlatformResult` / `PlatformCallOptions`，`joinUrl` 收回内部（2.0.0）
- 2026-12-22：`share` 出口补 `KitShareOptions` / `KitShareTransform` / `KitShareTransformContext` 类型，`KitShareFields` 补 `paramsReplace`；`kitPage.share` 收敛为 `{ defaults?, transform? }`；`router.switchTab` 与 `navigate` 的 `switchTab` 支持带参（参数经信道不进 URL）；出口数量不变
- 2026-12-22：`KitShareFields` 补开放透传字段 `meta`；`share` 出口数量不变
- 2026-12-19 23:47:34：挂载点补 ImagePopupHost 与 showImagePopup Promise、hideImagePopup 幂等口径
- 2026-12-20 21:58:00：behaviors 出口补调度与上下文类型，app/kit-page 描述同步自动驱动与完整页面相位
- 2026-12-21 17:31:31：`kit-page` 新增 `usePageParams`（本页路由参数快照，含行为 onLoad 返回的参数补丁）
- 2026-12-21 21:30:51：kit-page 出口补 PageParams 类型说明
- 2026-12-21 22:55:18：behaviors / kit-page 出口说明同步：页面级 `ctx.params` 可写、组件级只读，移除参数补丁；生命周期钩子统一收 `ctx`；`usePageParams` 跟随后续修改更新
- 2026-12-23 12:46:52：16 个运行时出口收敛为单默认门面对象，登记具名例外与四个 withXxx 集成 builder
- 2026-12-23 13:19:06：修正 native 默认成员表述与 storage 结果构造器归属；补默认门面成员级摇树受限的已知取舍与 `app` withXxx 依赖图说明；平台注入段落同步默认点用
- 2026-12-23 14:45:03：theme 成员列表与导航策略低层宿主表述改默认对象点用
- 2026-12-24 09:56:38：HTTP 出口补 AuthErrorReason 与 HttpError.reason 口径
- 2026-12-24 23:56:43：kit-page 出口补三个 Hook 与 UseVisibleEffectOptions，出口键数量不变
- 2026-12-25 09:09:34：kit-page 出口补 VisibilityProvider / useComponentVisible 与相关类型，明确有效可见与 signal 契约
- 2026-12-25 10:52:36：补 Provider 边界语义、signal 最小实现与 abort 后 reject 口径
- 2026-12-25 16:15:50：新增 ./command-host 细粒度出口（createCommandHost 与配套类型），出口总数 48→49
- 2026-12-25 17:09:53：同步 command-host 的 exclusive 与同 kind 唯一口径
- 2026-12-25 17:33:28：同步 command-host 第二轮审查口径
- 2026-12-27：新增 `./icon/host-packs` 虚拟模块 stub 出口（宿主 `icons.packs` 构建期注入）
- 2026-12-27：新增 `./text` 出口（Text / Span，双端内联文本与混排），出口计数校正为 51 条 / 48 个 src 入口（含补登 12-27 的 icon/host-packs）；字号档位历史新增 `4xs` 18px / 26px
- 2026-12-28 23:19:16：text 出口说明补 2xs 22px 字号档
- 2026-12-29：新增 `./motion-track` / `./motion-scroll` / `./motion-scale` / `./motion-press` 四个细粒度出口，出口总数 51→55；四原语契约与 A/B 分流指针同步
- 2026-12-29：复审返修补记 `onSettle` 载荷带 `cancelled: boolean`；四原语固定 camelCase 属性与 Worklet SharedValue 铁律
- 2026-12-30 20:35:20：新增 `./frequency` 通用频控底座出口（默认门面 8 个成员 + 具名类型），出口总数 55→56；运行时出口 16→17
- 2026-12-31：app 出口新增 `withSecondFloor` 集成 builder，同步 `withPullDownRefresh` 与集成 builder 数量口径（六个）
- 2026-12-31：`nav-bar` 出口补命名档案（`presets` / `extends` / `NavBarPresetMap` 声明增强）与滚动渐显（`immersed` / `scrollFade` / `onScrollStateChange`）说明；`motion-scroll` 出口补分层渐显属性、`header-base` / `header-scrolled` 槽与 `onHeaderstatechange` 事件；出口总数不变
- 2026-12-31：补齐下拉刷新治本修复配套说明——`motion-scroll` 出口补 `soft-max` / `backdrop-background` / `backdrop-background-size` / `backdrop-fallback-color`；`plugin` 出口补页面 `navigationStyle` 元数据注入；出口总数不变
- 2026-12-31：`nav-bar` 出口补 `resolveNavBarExtraHeight`（`extraHeight` 归一化单一真源，NavBar 与 KitPage 共用）与 `NavBarPreset.extraHeight` 字段说明；出口总数不变
- 2026-12-31 23:35:24：出口清单补 scroll-section / grid-view / list-view 三个细粒度出口（59 条 export 键）
- 2027-01-01：`kit-page` 出口补 `PullDownRefreshSafeTop` 类型（`pullDownRefresh.safeTop` 避让模式，默认 `'auto'` 解耦触发与停驻）；出口总数不变（任务 20270101-1251-6fe9）
- 2027-01-01：`nav-bar` 出口补双击回顶 `enableBackToTop` / `onBackToTop` 说明，`kit-page` 补页面级 `enableBackToTop`，`motion-scroll` 属性清单补 `enable-back-to-top`；出口总数不变（任务 20270101-1251-6fe9）
- 2027-01-02 17:02:42：同步 63 条 export 键：store/with-middleware、icon/registry-all 与 style-all、kit-page/with-features 按需子入口及 11 个基础域可摇树具名导出（7.1.25）
- 2027-01-02 17:55:41：同步 SecondFloorLayer 并入 kit-page/with-features 按需能力槽
- 2027-01-02 18:10:00：恢复与 v7.1.24 零迁移兼容（7.1.26）：默认 store/icon/kit-page 均自动具备完整能力，with-middleware/registry-all/style-all/with-features 保留作兼容子入口；plugin 始终 emit 全部已引用滚动外壳并内联共享 WXSS
