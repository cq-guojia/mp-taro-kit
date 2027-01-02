# 架构总览

`mp-taro-kit` 是面向 Taro + React 小程序的基础库（kit），以单个 npm 包分发。它提供 UI 容器能力与跨项目通用的操作功能封装，业务内容与数据由宿主注入。

## 1. 系统上下文

| 外部系统 | 方向 | 协议 | 用途 |
|---|---|---|---|
| 宿主小程序 | 入站 | npm 子路径 import、CSS 变量 | 引入能力，注入平台函数与组件内容 |
| 微信客户端渲染引擎（Skyline / WebView） | 出站 | 组件渲染、CSS | 承载控件的实际渲染与换肤 |
| npm registry | 出站 | `pnpm publish` | 分发 `dist/` 编译产物 |

## 2. 模块与依赖

| 模块 | 职责 | 依赖 | 不能依赖 |
|---|---|---|---|
| `src/design` | `--mptk-*` 样式变量的编译期落点（`_tokens.scss` 由配置生成）；`index.ts` 导出配置常量 | 取值真源在项目根 `kit.config.mjs` | React、Taro、其他能力域 |
| `src/utils` | 跨副本单例（`createSingleton` / `nextGlobalSeq`）等共享基础设施；不出公开出口 | 无 | 其他能力域、DOM、宿主模块 |
| `src/js-utils` | 通用基础工具域：按用途细路径对外转发 `js-utils-depot` 的能力（`delay` / `result` / `dayjs` 等，与业务 / 平台无关）；裸目录不出聚合出口，域内细路径各自登记 | `js-utils-depot`（通用工具底座） | 业务、DOM、宿主模块 |
| `src/store` | 状态底座：轻量 `store` 出口只含 `zustand/vanilla` 核心（跨副本唯一、同值短路），`store/with-middleware` 按需带入 `persist` / `selector` / `immer` 中间件；跨副本单例直接从 `utils/singleton` 取 | `zustand/vanilla` + 按需状态中间件（纯 JS，非平台依赖）、`utils/singleton` | `platform`、`theme`、`http`、组件出口、`app`、宿主模块、Taro；`store` 与 `store/with-middleware` 零 React 依赖，仅 `store/react` 子路径依赖 React peer |
| `src/storage` | 本地存储底座：命名空间、TTL 信封、Result 四态、driver 抽象、`toStateStorage` 桥 | 自身叶子模块（`prefix` 只放默认字面量）；`store` 只取 `KitStateStorage` 类型（`to-state-storage.ts:6` 的 `import type`，编译后消失） | `platform`、`theme`、`http`、组件出口、`app`、宿主模块、Taro、React；前缀一律由 `createStorage({ prefix })` 传入，不由本层读配置 |
| `src/config` | 配置契约与生成物：`defineKitConfig` / `setKitConfig` / `getKitConfig` / `DEFAULT_KIT_CONFIG`，以及虚拟模块 `config/generated` | `utils` | React、Taro、其他能力域 |
| `src/platform` | 平台能力注入与读取：`configure` / `getFaces` / 安全区真值注入（默认值来自统一配置） | `config`、`utils` | React、Taro、`app` |
| `src/theme` | 主题状态机与 React 订阅桥（`theme.setThemeMode` / `getThemeSnapshot` / `useThemeDark`）；`theme/{light,dark,auto}.scss` 是三条 CSS 出口的源；`auto` 支持运行时切换 | `store`、`utils` | Taro、`app` |
| `src/hooks` | 跨出口共用的 hook 与上下文：`use-layer-lock`（闸门）/ `use-page-context` / `use-presence` / `use-async-change` / `visibility-context`（`VisibilityProvider` / `useComponentVisible`）；不出公开出口（`VisibilityProvider` 与 `useComponentVisible` 由 `kit-page` 再导出） | `utils`、React peer | 具体组件出口、`app` |
| `src/share` | 分享配置与透传：统一字段形状、逐层合并与 `false` 回平台默认、页面 / 组件注册表、点击时求值与当前页 URL 默认值；公开出口 `mp-taro-kit/share` 导出 `useShare`、点击求值入口（`dispatchShare` / `hasPageShare` / `createShareHandler`）与类型 | `utils`、`hooks`（仅 `useShare` 读页面上下文）、React peer（仅 `useShare`） | Taro、`kit-page`、`app`、组件出口、宿主业务模块 |
| `src/countdown` | 倒计时：`useCountdown` 按 `targetAt`（结束时刻 ms 时间戳）/ `duration`（时长 ms）每秒 tick 一次，给出天 / 时 / 分 / 秒与总秒数，支持 `onTick` / `onEnd` / `start` / `pause` / `reset`；纯函数 `splitCountdown` / `resolveCountdownTarget` 与 hook 同出口 `mp-taro-kit/countdown` | React peer（仅 `useCountdown`） | Taro、其他能力域、`app`、宿主业务模块 |
| `src/frequency` | 通用频控底座：规则评估（累计上限 / rolling 与 calendar-day 冷却 / 自然日窗口）、记录归一化与版本重置、存储作用域（local / session / always）、单 key 并发锁与钩子调度；公开出口 `mp-taro-kit/frequency` 导出默认门面（`check` / `tryAcquire` / `markShown` / `markCompleted` / `markDismissed` / `getRecord` / `reset` / `createFrequency`）与全部类型 | `utils`（跨副本单例）、`storage`（默认 local 存储）、`config`（读取 `runtime.storage.prefix`） | React、Taro、样式、`kit-page`、`app`、组件出口、宿主业务模块 |
| `src/behaviors` | 业务行为的类型与注册表：`createKitApp` 的 `behaviors: withBehaviors(...)` 一个集成按对象形状分单套 / 多套，多套默认调度清单由第二个参数 `{ default }` 提供（条目可混写组名字符串与 `[组名, 参数?]` 元组）；运行器按相位跑 `on*` → 宿主回调 → `after*`，钩子拿到固定 `{ route, params }` 快照（页面级 `context` 外壳只读、`ctx.params` 可写并立即生效；组件级 `context` 与 `params` 冻结只读）与解析后的选择参数，相位覆盖 `load` / `ready` / `show` / `hide` / `unload`；注册校验原子失败（旧表保持）、拒绝未识别字段并区分单套拼错钩子名与混用分组名，配置 / `methods` / 调度条目 / 默认参数写入时浅拷贝并冻结；宿主用 `behaviors` 选项跳过（`null`）、调度数组或覆盖默认参数对象，方法句柄随 hook 返回值给出（单套平铺 / 多套命名空间，多套无 `methods` 分组为 `undefined`），不注入宿主；公开出口 `mp-taro-kit/behaviors` 只出类型 | `utils`（跨副本单例） | React、Taro、`kit-page`、`app`、组件出口、宿主业务模块 |
| `src/http` / `src/router` / `src/native.ts` | 请求（`createHttp` 统一返回 `Result<T>`）、路由（导航统一返回 `Result<RouteOutcome>`）、平台原生能力直通（`weapp` 统一返回 `Result<T>`）（各占一条出口） | `config` / `platform` / `loading`（计数命令）/ `utils` / `js-utils-depot`（result 类型与构造） | `app`、组件出口（`nav-bar` 读页面栈）、宿主业务模块 |
| `src/overlay` | 全库唯一遮罩、条目栈与通用生命周期 | `dialog`（载荷类型）、`hooks`、`store`、`utils` | `app`、宿主业务模块 |
| `src/command-host` | 业务自绘命令式弹窗的通用宿主工厂 `createCommandHost`：页面归属、挂载登记、订阅、卸载结算与退场清理封在工厂内 | `overlay`（`useOverlayLifecycle` / 条目栈）、`hooks`（`PageKeyContext`）、`utils`（`host-mounts` / `page-route` / `singleton`）、React peer | Taro、`app`、宿主业务模块 |
| `src/motion-track` / `src/motion-scroll` / `src/motion-scale` / `src/motion-press` | A 类 Worklet 运动原语的 React 薄包装：渲染 `mptk-motion-*` 原生标签、拆分统一 detail 载荷；四个细粒度出口各引各的，不串兄弟原语 | `react` peer、`src/utils/motion.ts`（纯数学与 detail 拆包） | `app`、宿主业务模块、B 类 Skyline 独占容器 |
| `src/text` | 内联文本与混排：`Text` 用原生 `text` 承载多段纯文本与字号档（含 `4xs`，内联 `var(--mptk-font-*)` / `var(--mptk-line-*)`），`Span` 用 `Taro.getRenderer()` 分流 Skyline 原生 `span` / WebView `View + display: inline`；无独立 CSS 文件 | `design` 的 CSS 变量契约、`@tarojs/components`、`@tarojs/taro`（仅 `getRenderer`）、React peer | `app`、宿主业务模块 |
| `src/{button,card,cell,divider,badge,tag,icon,switch,segmented,toast,dialog,loading,popup,close-glyph,image-popup,content-popup,floating-action,drawer,dropdown,nav-bar}` | 每个组件目录一条出口，样式随出口带入；`nav-bar` 另读页面栈与回首页策略，并随页面显示重算 | `design` 的 CSS 变量契约、`utils` / `hooks` / `platform` / `overlay` / `router` 的共享实现 | `app`、宿主业务模块；可把别的组件当整体装配，但只从对方公开出口引入，不拿其内部零件 |
| `src/kit-page` | 每页外壳：`KitPage` / `SafeArea` / 内置等待角标，并在页面树里挂命令宿主；页面 / 组件生命周期走一组 hook——`usePageLifecycle` 把 `启动门 → load → ready → show` 串成一条链，`hide` / `unload` 作为页面事件排入同一队列，选项收 `onLoad` / `onReady` / `onShow` / `onHide` / `onUnload` / `onLifecycleStop` 与 `behaviors`，返回值给 `route` / `stop()` / `behaviors`；页面不调它时由 `KitPage` 内部驱动组件驱动同一套共享核心（`page-lifecycle-slot.ts` 按页面实例 / key 认领，hook 优先为 owner；多个 `KitPage` 用 driver token 认领，多个 `usePageLifecycle` 只认渲染顺序最早的认领者并告警一次；两者共存不重复触发），最后一个驱动卸载时延迟一拍收口；晚挂载跳过已错过的 `onLoad` / `onReady` 而不卡门；隐藏页晚挂优先按外层 `PageKeyContext` 归属本页（不被活跃实例误带）、无实例时用唯一临时 key 隔离并回前台认领真实 key，同一隐藏页内多驱动共享核心且不覆盖已有主作用域，认领后 `PageKeyContext` / 命令宿主 / 内置 loading / 分享桥接一起切到真实 key 并把真实 key 重新登记回共享槽；`useComponentLifecycle` 让子组件跟随页面相位并跑自己的一整套，组件内部按 `load → ready → show` 串行，`onShow` 跟随页面每次显示触发（隐藏页不提前补跑），`usePageRoute` 取本页路由快照；`usePageLoad` 等 `load` 相位兑现后执行一次，`useVisibleEffect` / `useVisibleUpdateEffect` 共用一份可见性门控调度器（有效可见 = 页面可见 && 组件祖先可见，可见立即执行、隐藏记 pending 等恢复可见补一次，单飞 + 尾随一次，失败保留 pending 不自动循环，`enabled` 关闭时不监听不记 pending，回调收 `{ signal }`（对齐 `RequestSignal`，缺失全局 `AbortController` 时退回最小实现）且仅卸载 / 页面停止时 abort，abort 后 reject 不记错误也不留 pending），`src/hooks/visibility-context.tsx` 的 `VisibilityProvider` / `useComponentVisible`（由 `kit-page` 公开再导出）以 `parent && visible` 提供不卸载子树的组件级可见性，由退场仍挂子节点的 `Popup` / `Dropdown` / `Drawer` 接入；下拉波浪指示器（`ElasticWaveIndicator`）、二楼视图层（`SecondFloorLayer`）、二楼入口引导（`useSecondFloorGuide`）与内置等待角标（`LoadingFollowCount`）经 `capability-slot.ts` 组织，并由 `KitPage` 默认引入 `kit-page/with-features` 自动装配（与 `v7.1.24` 零迁移兼容）；子组件的相位 / 路由经 `hooks/use-page-context` 的 `PageKeyContext` 绑本页作用域，隐藏页内动态挂载也跟本页、只有非空字符串 key 才绑本页作用域，`undefined` / `null` / 空串按栈顶兜底；页面作用域 `page-scope.ts` 经 `utils/page-route` 的注入口按页登记，保存 onLoad 时同步固定的本页路由与完整参数快照、可重复 `show` 事件、可见性订阅（`subscribeVisibility` 配合 `visibilityEpoch` 守卫防同拍 show→hide 乱序与 `showListeners` 误派发）与停止通知（`subscribeStop`）、不 import Taro；每个宿主按 `behaviors` 注册表在每个相位跑行为 `on*` → 宿主回调 → `after*`，行为钩子拿固定 `{ route, params }` 与选择参数，方法随 hook 返回值给出、不注入宿主；正常卸载先同步清本页资源并停止后续相位，再异步跑 `onUnload` 相位后收口；`stop()` 停后续相位并沿用 onLoad 固定的路由快照（不删作用域），页面停止时另清本页 loading，页面 `onLifecycleStop` 返回 `false` 时不执行顶层 `onLifecycleStop` 全局兜底；`useShare` 登记分享，`KitPage` 内唯一 `useShareAppMessage` 桥接负责页面分享回调；库不判断页面是否退出，跳转由业务负责 | 组件出口、`app` 的宿主注册表、`share` 注册表与类型、`behaviors` 注册表与类型、`utils/page-route` 的页面身份注入、`platform`、`theme`，`app` 的启动门（内部 `src/app/startup.ts`），React peer | 宿主业务模块 |
| `src/app` | 装配层：`app.createKitApp` 核心注入 faces / 存储 driver / 前缀 / 停止回调，登记命令宿主、窗口背景同步、页面身份 / 路由 / 当前页 URL 与 app 配置共享槽；http / share / navBar / behaviors 由 `src/app/integrations/*` 的 `withXxx` 按统一契约（`KIT_INTEGRATION` 品牌、跨副本排序、缺席 cleanup）与总指纹 / 独立指纹 / `install` / `always` 相位装配，core 不静态依赖这些可选实现；内部 `src/app/startup.ts` 管应用启动（`init` 阶段 + `background` 并行阶段，跨副本单例；`startStartup` 在宿主、身份 / 路由 / 共享槽、四相位集成、指纹提交与停止回调全部装配之后最后调用；进度与重试由业务在阶段内实现），仅内部引用 | 全部能力域 + `utils`（单例 / thenable 判定） | 宿主业务模块 |
| `demo/` | 仓库内的 Taro 小程序宿主目录，使用方法与效果展示的真源 | 本库全部能力域 | 无 |

依赖方向固定为 `utils → config / store / storage → platform / theme / hooks → share / countdown / frequency / behaviors / http / router / overlay → 组件出口 → kit-page → app → 宿主`，禁止反向；既定例外写在表里：`overlay` 只从 `dialog` 取载荷类型，`kit-page` 从 `app` 取宿主注册表、停止回调、经 `utils/page-route` 注入口取页面身份与路由、取 `share` 与 `behaviors` 注册表与类型、取 `loading` 槽清本页等待，并取内部启动门（`src/app/startup.ts`，零 Taro），`app` 装配层向 `share` 注入总配置与当前页 URL 读取器、向 `behaviors` 重设注册表、内部启动门只依赖 `utils`。`store` 是底层有状态底座，`theme` / `overlay` / `toast` / `dialog` 的快照存在 store，faces 与回调留闭包单例；跨副本单例真源统一在 `src/utils/singleton.ts`。`storage` 与 `store` 平级：它只认自己叶子模块里的默认前缀字面量，宿主的 `runtime.storage.prefix` 由 `createKitApp` 装配时作为 `createStorage({ prefix })` 参数注入，本层不读配置；对 `store` 只有一处 `import type`（`toStateStorage` 的返回值形状），编译后不产生运行时依赖。`app` 是唯一生成 Taro 默认 faces / 存储驱动的装配入口（组件出口另有 6 处运行时直连，见[平台能力](../api/platform.md)），负责装配与 React 接线，不含业务逻辑。`utils` / `store` / `storage` / `config` / `platform` 零平台依赖（不 import Taro / React / DOM；`hooks`、`share`（仅 `useShare`）、`countdown`（仅 `useCountdown`）与组件出口依赖 React peer），zustand 是纯 JS 状态库、不算平台依赖。没有包根出口，也没有 `src/index.ts` 汇总口；组件与能力一律走 `package.json#exports` 的按用途子路径。

## 3. 关键链路

### 3.1 构建与分发

1. `pnpm run build` 先跑 `gen:config --lib` 刷新 `_tokens.scss` / `_keyframes.scss` / `*.generated.ts`，再跑 `--demo-assets` 刷新演示站展示数据；宿主三件套不落盘，由 Taro 插件经 `--host --print` 在构建期以内存产物、虚拟模块与 emit 提供；之后才清空并重建 `dist/`，保证编译不会读到旧配置。
2. 第一轮 TypeScript emit 产出 ESM `.js` 与 `.d.ts`；第二轮产出 CJS，并把相对 `require('*.js')` 重写为 `.cjs`。
3. 把 `scripts/plugin/native/`（清单、共享核心与四原语四件套）随插件复制到 `dist/plugin/native/`；复制源码 `.css`、把每个 `.scss` 编译成同名 `.css`；`src/design/_tokens.scss` 的 mixin 编译出 `dist/theme/{light,dark,auto}.css`，一份主题真源只留这一处产物。同一次构建把生成器 CLI、默认表与 Taro 插件复制进 `dist/config`、`dist/plugin`。
4. `pnpm --filter mp-taro-kit-demo build:weapp` 消费同一个 `dist/` 编译演示站；随后 `pnpm test` 跑包清单自检与 `tests/*.test.mjs` 全量 Node 断言（含 Card / Cell 组合契约专项自检）；`pnpm run guard` 校验 `dist/` 非空、`http/cache` 三件套与统一配置 / 插件发布产物齐全，否则拒绝发版；`pnpm pack --dry-run` 预览包内容。
5. 推送 `v*` tag 触发 CI，按安装、构建、测试、guard、预览、发布顺序执行 `pnpm publish`。
6. 任一轮 TypeScript 报错即中止构建；`dist/` 不入库，只在 CI 现场生成并随包分发。

### 3.2 平台能力注入

1. 宿主用 `app.createKitApp` 在 app 入口一次装配（内部自动注入配置并调用 `platform.configure(faces)`），注入平台方法（清单见 [PlatformFaces](../api/platform.md)）；直接调 `platform.configure` 是低层路径，storage driver 由 `app.createKitApp` 注册。
2. 配置槽走跨副本单例，`platform` / `http` / `router` / `native` 的调用点通过 `platform.getFaces()` 取平台实现、通过 `config.getKitConfig()` 取统一配置。
3. 缺字段或非对象当场抛；未配置时每次调用抛带修复指引的 Error。可选 `invoke(name, ...args)` 是库调用任意 Taro 方法的唯一泛型通道（参数按位置透传），只有用 `weapp.call` / `weapp.callSync` 的宿主才需要（`createKitApp` 默认提供）；没注入时这两个入口每次调用都抛，不降级。对象上的方法（`getUserCryptoManager().getLatestUserKey` 这类）走 `weapp.callOn` / `callOnSync`：不需要宿主注入，调用方把对象交进来即可。可选 `upload(options)` 由 `HttpInstance.upload` 使用，返回 `{ task, response }`，未注入时上传调用抛带修复指引的 Error。
4. 平台异常与脏数据：storage 等按约定返回兜底值或结果对象；`weapp` 把调用层抛错与 reject 折成 `Result<T>` 的失败（`error.kind: 'native'`，原始错误放 `cause`，`message` 取 `Error.message` / 对象 `errMsg` / `String(error)`，不解析业务语义）；路由导航同口径翻成 `Result<RouteOutcome>`（错误分类见路由文档）；HTTP 内核 `createHttp` 的请求与上传共用同一条链路（`beforeRequest` → 鉴权 → 缓存 / 去重 → `beforeSend` → 发送 → 过期处理（`refreshOnExpired` / `retryOnExpired`）→ hooks），发送层对 transport 口径完全相同的 GET / HEAD 做在飞去重（`runtime.http.dedupe`，默认开），请求成败统一翻成 `Result<T>`（`HttpError` → `ResultError`，非 `HttpError` 缺陷照抛），不解析业务信封。

### 3.3 命令式反馈

1. 宿主在 app 入口按需把 `ToastHost` / `DialogHost` / `ImagePopupHost` 配进 `app.createKitApp` 的 `commandHosts`，业务自绘命令式弹窗用 `createCommandHost`（`mp-taro-kit/command-host`）产出的 `Host` 也配进同一数组；由 `KitPage` 在每页页面树渲染。挂载标记在宿主 `useEffect` 里置、卸载时清（渲染期写全局表会触发 React 的「渲染中更新外部状态」告警），因此页面 `onLoad` 阶段调用 toast / dialog / image-popup 属于时序未定义，应在首帧之后调用。Loading 只有计数：`loading.beginLoading` 写计数状态（零依赖，不挂 store），消费端用 `useLoadingState()` 订阅；库默认不参与渲染，只有 `runtime.loading.defaultUi` 打开时才由 `KitPage` 挂一份内置等待提示（不占 `hosts`，见[应用级接入](../api/app.md)）。
2. `toast.showToast` / `dialog.alert` / `dialog.confirm` / `imagePopup.showImagePopup` 先同步检查对应宿主挂载状态，再向模块级栈推入载荷；未挂载时每次调用抛带修复指引的 Error。`toast.hideToast` / `imagePopup.hideImagePopup` 不检查。四个命令统一按 `pageKey` 校验：本页有宿主、或存在无页身份的兜底宿主才算可用，别页挂着宿主不算本页可用。Loading 不参与挂载校验。
3. 宿主订阅全局状态并渲染反馈组件；`dialog.confirm` 由操作 resolve 出布尔值，`dialog.alert` 解析即关闭；`toast.showToast` 返回 id，`toast.closeToast` 逻辑关闭；`imagePopup.showImagePopup` 返回 `Promise<void>`，逻辑关闭时 resolve，`imagePopup.hideImagePopup()` 关最新一条。Loading 默认入口是 `loading.withLoading(task)`：库在 `finally` 里关句柄，任务抛错也不会把计数留在页面上；关的时机在别的回调里时用 `loading.beginLoading()` 拿 `{ id, close() }`，`beginLoading({ key })` 提供页内幂等。
4. Dialog 走自己的 `dialogLifecycle`（`overlay-stack` 底座），ImagePopup 走独立的 `imagePopupState`（同样是 `overlay-stack` + 通用生命周期），Toast 走 `toastLifecycle`（`createOverlayLifecycle` 底座），Loading 不排队、只按句柄计数——四者状态互不共用。Toast 载荷只放可序列化 descriptor，Dialog / ImagePopup 的操作回调留在内存载荷；`expiresAt` 是 Toast 唯一时间真值。`navigateTo` 后仍在有效期的 Toast 按 scope 交接给新栈顶页，避免退出页面把提示一起带走。
5. 四者归属策略：Dialog 与 ImagePopup 的 owner 固定在发起页（`id` 认领）；Toast 的 owner 随当前页 scope 交接（见 [Toast 轻提示](../api/toast.md)）；Loading 的句柄记在发起页名下，消费端用 `useLoadingState(pageKey?)` 读取：`KitPage` 子树内不传参就按本页读（页身份来自 Context），显式传 id 只读那一页，子树外退回全局快照；页面核心卸载时统一回收本页句柄（`uiState().loading.clear(本页 id)`，空 scope 的共用桶不清），避免请求没回来页面就没了、计数永久挂在全局。

## 4. 部署

| 组件 | 形态 | 副本 | 端口 |
|---|---|---|---|
| `mp-taro-kit` | npm 单包，`files` 只含 `dist`、`plugin` 与 README | 每模块 ESM `.js`、CJS `.cjs`、`.d.ts`、`.css` 各一份 | 不适用 |
| `dist/` | git 排除，CI 现场构建 | 每次构建重建 | 不适用 |
| `demo/` | 仓库内 Taro 小程序宿主 | 单份 | 不适用 |

## 5. 不可破的约束

- 禁止把 `react`、`@tarojs/taro`、`@tarojs/components` 打进产物：它们是 `peerDependencies`，由宿主提供，否则同页会出现两份运行时实例。
- `devDependencies` 里的类型包必须只服务编译期；`files` 只能是 `dist`、`plugin` 与 README，否则发布包会混入开发依赖（`plugin` 是 Taro `resolve.sync` 的物理入口，不能删）。
- 组件样式必须只写 `var(--mptk-*)` 且不自带兜底值；默认值唯一真源是项目根 `kit.config.mjs`（见[统一配置](../api/config.md)），`_tokens.scss` 的 `box-sizing` / `page` / `base` / `surface` / `light` / `dark` 六个 mixin 是构建期生成物；关键帧百分比是 CSS 选择器，由生成器写成 `_keyframes.scss` 的 Sass 变量再插值。改前缀会让所有已接入宿主的换肤同时失效。
- 禁止组件 import 宿主业务侧的 router / store / constants（那是宿主的实现）；库内能力域按依赖方向可正常使用，如 `nav-bar` 读 `src/router` 的页面栈。内容一律走 `children`、props 与回调注入。
- 组件可以装配组件，但只能按**整体**装配：源码内引入的是对方组件的本体文件（如 `../button/Button.js` 的 `Button`）及其公开 props 类型，或它自己的公开出口，不是该目录下的其他文件。禁止跨组件拿内部零件——未从对方出口导出的子组件、私有方法、私有样式分片一律不许直接 import（`Sass` 的 `@use` 同样算）；这类代码要么随所属组件的公开出口提供，要么升为独立组件并开细粒度出口。跨组件共享的无状态实现下沉到 `utils` / `hooks` / `overlay` / `design`。
- 样式必须用长写属性、不得依赖 Skyline 独占手势 API：Skyline 是主路径，WebView 必须可用，简写属性内的 `var()` 不生效。
- 所有 exports 目标必须在 `dist/` 下（`./package.json` 指向包根，是唯一例外），CSS 以外出口必须同时给出 `types` / `import` / `require` 三个条件；禁止 `miniprogram` 字段与 `./skyline` 出口。
- 宿主必须在 `createKitApp` 的 `commandHosts` 里按需挂上要用的命令宿主（`ToastHost` / `DialogHost` / `ImagePopupHost`，分别从 `mp-taro-kit/toast` / `mp-taro-kit/dialog` / `mp-taro-kit/image-popup` 引；业务自绘命令宿主由 `mp-taro-kit/command-host` 的 `createCommandHost` 产出）；缺哪个就调哪个 API 会当场抛错。Loading 默认只有计数与句柄；`runtime.loading.defaultUi` 打开时由 `KitPage` 自动挂内置等待提示，不进 `hosts`。
- 包管理器必须只用 pnpm，锁文件只保留 `pnpm-lock.yaml`。

## 6. 术语

| 术语 | 含义 | 别称 |
|---|---|---|
| kit | UI 容器能力 + 通用操作功能封装，能力域开放 | 基础库；不写成 UI 基础库 |
| 宿主 | import 本库的 Taro 小程序 | 接入方、消费端 |
| 能力域 | `src/` 下的顶层目录（design / utils / hooks / config / platform / theme / share / countdown / behaviors / http / router / overlay / command-host / store / storage / 各组件目录 / kit-page / app；另有 testing 复位入口） | 层 |
| token | `--mptk-*` 样式变量 | 样式变量 |
| 命令式 API | `alert` / `confirm` 等无需 JSX 的调用 | 无 |

## 更新日志

- 2026-11-07 22:38:05：新建
- 2026-11-07 22:40:05：填实能力域依赖、关键链路与不可破约束
- 2026-11-08 20:23:41：ui 子域加入 icon
- 2026-11-11 19:58:19：构建与真源说明同步到 _tokens.scss
- 2026-11-11 20:06:19：补全真源源码路径
- 2026-11-13 15:13:41：ui 子域清单按源码列全并补 card，不再写死数量
- 2026-11-15 00:20:59：架构表、构建步骤与样式约定改写真源反转
- 2026-11-26：命令式反馈链路补 Toast 独立 lifecycle / 可序列化载荷 / scope 交接；装配口径改为按需宿主（三件 Host，OverlayHost 仅兼容组合）
- 2026-11-29 12:56:00：测试说明改为 tests/*.test.mjs 全量断言，含 Card/Cell 组合契约专项自检
- 2026-11-29：新增 store 一级能力域（zustand/vanilla 底座 + createKitStore 工厂），runtime 的覆盖层栈 / loading / 主题状态迁至 store；singleton 真源搬入 store、runtime 兼容转发；依赖链改为 utils/store/runtime/design → {core,ui} → 宿主
- 2026-12-01：新增 `store/react` 子路径依赖 React peer，store 根出口零 React 依赖的边界写明
- 2026-12-03 12:44:43：修正错误口径：storage 兜底与 HTTP 内核抛 HttpError 分开表述
- 2026-12-03 16:10:45：平台注入数量改为引用 PlatformFaces
- 2026-12-04：`invoke` 改为按位置透传；`ui` 子域补 `commands`；平台注入链路补可选 `invoke` 与 `weapp` 的 `success/data` 折返口径
- 2026-12-04 16:05:09：utils 域收敛为内部单例基建，删日期 / 字符串 / 数值 / 路径 / i18n 纯函数与公开出口
- 2026-12-05：Loading 去掉界面宿主，改为纯计数（`beginLoading` / `useLoadingState(pageKey)`），`KitPage` 卸载回收本页句柄；`createHttp` 增 `loading` 开关（默认关）
- 2026-12-06：新增配置门控的内置等待 UI（`runtime.loading.defaultUi`，由 `KitPage` 挂载，不进 `hosts`）；3.3 节与约束节的「Loading 不渲染」改为「默认不渲染、显式打开才渲染」；`files` 口径补 `plugin`
- 2026-12-07 22:40:05：tokens 落点补 page mixin（共五个）
- 2026-12-08 11:54:15：构建链路按 build.mjs 重排，补演示站构建与 theme-runtime.css
- 2026-12-16：配置重构：`configure` 只收 faces，统一配置自动注入；主题出口合并为 `light` / `dark` / `auto`（`auto` 支持运行时切换），主题样式按 `kit.config.mjs` 的 `theme` 自动打包
- 2026-12-08 15:07:15：单例真源路径补全为 src/utils/singleton.ts
- 2026-12-08：补 `weapp.callOn` / `callOnSync` 的对象方法通道（对象由调用方交出，不走 `invoke`）与可选 `faces.upload`；`createHttp` 的 request / upload 共用一条 dispatch（hooks → 鉴权 → 发送 → 失效处理 → hooks），上传不继承请求超时、不自动重发
- 2026-12-09：请求层增加平台缓存透传 `enableCache` 与发送层并发去重（GET / HEAD 在飞共享 Promise，默认开，可配置关闭）
- 2026-12-09 22:37:00：构建链路补演示资产独立入口
- 2026-12-11：出口按用途重划后同步架构：`runtime` / `core` / `ui` 三级目录与 `src/index.ts` 汇总口均已删除，模块表改为 config / platform / theme / hooks / http / router / native / overlay / 组件出口 / kit-page / app；依赖链、能力域定义与样式产物（不再有 `dist/styles/tokens.css`）同步；兼容组合 `OverlayHost` 删除
- 2026-12-11：组件边界改写为「允许整体装配、禁止跨组件拿内部零件」；原「组件出口之间不得互相 import 具体组件」与 `Popup` / `ImagePopup` / `FloatingAction` 装配 `Button` 的源码冲突
- 2026-12-12 01:15:35：组件依赖补 router：nav-bar 读页面栈做左侧按钮判定
- 2026-12-12 02:10:13：app 装配层补导航栏全局策略注入与 app 配置懒读
- 2026-12-12 02:32:01：nav-bar 随页面显示重算左键
- 2026-12-12 02:38:00：组件出口 Taro 运行时直连数量同步为 5 处（含 `NavBar`）
- 2026-12-14：新增应用启动（内部 `src/app/startup.ts`）与页面生命周期 hook（随 `kit-page` 出口）；两者复用既有顶层域，不新建目录；依赖链、模块表与能力域清单同步，`app` 装配末尾调用 `startStartup`
- 2026-12-14 17:47:58：应用启动命名与正向职责口径同步
- 2026-12-14 21:33:00：kit-page 模块表补子组件相位订阅与按页分表依赖；例外说明点名 current-page.ts
- 2026-12-14 21:34:57：相位表按页分表走 page-route 注入口，不 import Taro；模块表与例外说明同步
- 2026-12-15 11:48:07：模块与依赖表补 src/share（配置透传与注册表），kit-page / app 补分享登记、桥接与注入职责，能力域清单同步
- 2026-12-15 18:02:08：模块与依赖表补 src/behaviors，kit-page / app 补行为执行与注册职责
- 2026-12-15 20:15:51：behaviors 模块描述改为单键按形状分单套 / 多套
- 2026-12-16：kit-page 模块改为函数底座：生命周期由 `usePageLifecycle` / `useComponentLifecycle` / `usePageRoute` 承担，行为方法随 hook 返回值给出
- 2026-12-17：相位表重构为页面作用域 `page-scope.ts`：保存 onLoad 同步固定的路由快照与可重复 `show` 事件，`stop()` 沿用该快照
- 2026-12-17：`src/app` 装配职责补应用级命名 http 实例表（`http.instances`，独立指纹，跨副本注册表）；依赖方向不变（http 仍只依赖 config / platform / loading / utils）
- 2026-12-17：kit-page 模块描述补子组件按 `PageKeyContext` 绑本页作用域（隐藏页动态挂载也跟本页、无 context 按栈顶兜底）；依赖方向不变
- 2026-12-17：失效口径补规范化：invalidateCache / invalidates 前缀与缓存记录 / 在飞匹配共用 canonicalUrl，不改实际发送 URL
- 2026-12-17：补齐 kit-page context 兜底口径：只有非空字符串 key 绑本页作用域，`undefined` / `null` / 空串均按栈顶兜底
- 2026-12-17 21:52:00：新增 src/js-utils 通用工具域转发 js-utils-depot，src/utils 保留内部基建
- 2026-12-17 22:40:27：src/share 公开出口描述同步点击求值入口
- 2026-12-17 23:10:00：新增 src/countdown 倒计时能力域（useCountdown + 纯函数），模块表、依赖方向与能力域清单同步
- 2026-12-18：src/js-utils 补 result 域；src/http 的 createHttp 改为请求方法统一返回 Result（不抛 HttpError，HttpError 作为 error.cause），模块表与异常处理口径同步
- 2026-12-18：底座统一 Result：src/native 的 weapp 四入口返回 Result<T>；src/router 高低层导航返回 Result<RouteOutcome>；src/http 删除平台直通层与公开 joinUrl；模块表与异常口径同步
- 2026-12-19 23:47:34：命令式反馈链路补 ImagePopup 独立栈、挂载与归属口径
- 2026-12-20 21:58:00：behaviors 与 kit-page 模块描述同步默认调度、路由参数快照、hide/unload 相位与共享核心自动驱动
- 2026-12-20 22:37:54：behaviors 补 params 浅冻结与未知字段校验；kit-page 补多 KitPage driver token 去重
- 2026-12-21 01:03:09：消费方反馈修正：behaviors 注册原子失败与配置/methods/调度/参数/context 冻结、错误分类；kit-page 组件串行、晚挂载跳过、最后驱动延迟收口、多 hook 去重告警、隐藏页临时身份共享核心与真实 key 分享桥接；startStartup 最后装配；loading 句柄由页面核心统一回收
- 2026-12-21 01:17:12：审查修正：隐藏页晚挂优先按 PageKeyContext 归属本页、认领真实 key 后 Context / 命令宿主 / loading / 分享统一切真实 key 并重登记共享槽
- 2026-12-21 12:00:00：复核修正：隐藏页临时身份取消栈 route 快照缓存，改为同页多驱动在回前台 show 时按真实身份合并、临时作用域作别名随卸载撤销；startup.init 失败由启动层回收无页面归属 loading
- 2026-12-23 12:46:53：app 装配层与 behaviors 默认调度同步 withXxx 契约
- 2026-12-23 13:19:06：同步共享平台槽（当前页 URL / app 配置）与集成四相位 / 缺席 cleanup / 指纹提交顺序；清理 kitPage 旧回调名，命令与平台调用改默认对象点用
- 2026-12-23 14:45:03：主题状态机说明改 theme.setThemeMode
- 2026-12-23 15:36:07：同步 behaviors 页面级 params 可写口径与构建链：gen:config 分段执行、宿主三件套不落盘、guard 校验 http/cache 三件套与配置/插件产物
- 2026-12-24 09:56:38：HTTP 链路补 beforeRequest / beforeSend 与过期处理
- 2026-12-24 23:56:43：kit-page 模块表补 PageScope 可见性订阅与三个取数 / 可见性门控 Hook
- 2026-12-25 09:09:35：kit-page 模块表补 subscribeStop、组件级可见性上下文与 Popup / Dropdown / Drawer 接入
- 2026-12-25 10:52:36：kit-page 模块表补 RequestSignal 兜底与 abort reject 收尾
- 2026-12-25 17:49:00：模块表与命令式反馈链路补 src/command-host 通用命令宿主工厂
- 2026-12-27：新增 `src/text` 内联文本能力域（Text / Span 双端分流）与 `4xs` 字号档；组件出口 Taro 运行时直连增至 6 处（`Span` 读 `Taro.getRenderer()`）
- 2026-12-29：新增 A 类 Worklet 原生桥：`scripts/plugin/native/` 四原语模板与 `src/motion-*` 四条细粒度出口；插件自动补 `compileWorklet`、注册 `thirdPartyComponents`、按需 emit 原生四件套与共享核心；A/B 分流规范见[Skyline 渲染引擎](../dependencies/skyline-rendering.md#双端能力分流规范-a-类-worklet-原生桥--b-类纯-react)
- 2026-12-30 20:35:20：新增 `src/frequency` 通用频控底座（`mp-taro-kit/frequency`），依赖仅 `utils` / `storage` / `config`，零 React / Taro / 样式；能力域与依赖链同步
- 2027-01-02 17:02:42：同步轻量 store 与 with-middleware 分层、visibility-context 归位 hooks、kit-page/with-features 能力槽解耦与删除 store/singleton.ts（7.1.25）
- 2027-01-02 17:55:41：同步 SecondFloorLayer 并入 kit-page/with-features 按需能力槽
- 2027-01-02 18:10:00：修复 v7.1.25 消费端回归并恢复与 v7.1.24 零迁移兼容（7.1.26）：emitMotionAssets 不再误过滤 custom 滚动壳并内联共享 WXSS、KitPage/icon/store 默认恢复全量行为
