# 对外契约

本库对外的静态契约由 `package.json#exports` 与 `dist/**/*.d.ts` 承载：参数、返回值与组件类型以 `.d.ts` 为真源。本文只写类型声明表达不了的出口形态、运行时约定与版本下限。控件的使用方法与效果展示见 `demo/` 小程序演示站。

## 出口清单

| 子路径 | 类型条件 | ESM | CJS | 说明 |
|---|---|---|---|---|
| `mp-taro-kit` | `dist/index.d.ts` | `dist/index.js` | `dist/index.cjs` | design / runtime / core / ui 四个能力域的具名汇总出口；`store` 与 `testing` 是独立一级出口，不在此汇总 |
| `mp-taro-kit/design` | `dist/design/index.d.ts` | `dist/design/index.js` | `dist/design/index.cjs` | 设计层常量：`CONTROL_SIZE_DEFAULT` / `ControlSizeTier` |
| `mp-taro-kit/runtime` | `dist/runtime/index.d.ts` | `dist/runtime/index.js` | `dist/runtime/index.cjs` | 单例（真源在 `src/utils/singleton`，`runtime` / `store` 都是兼容转发）、覆盖层栈（含 `phase` 与 `markExiting/finishExiting`）、loading 槽（句柄按页归属，`getSnapshot` 全局 / `getScopeSnapshot(pageKey)` 分页、`clear(scope)` 回收）、主题与安全区状态、配置契约与页面身份 provider 的单点转发（独立 `./config` 出口保留） |
| `mp-taro-kit/store` | `dist/store/index.d.ts` | `dist/store/index.js` | `dist/store/index.cjs` | 状态底座：`createKitStore(initializer, { id, persist?, subscribeWithSelector?, immer? })` 工厂 + `KitInitializer` / `KitStateStorage` / `KitStore` / `KitStoreWithSelector` / `KitStorePersist` / `KitStoreOptions` / `KitPersistOptions` 类型；同 id 跨副本唯一，**同 id 但签名不一致直接抛错**（签名含 persist 的 name / version / skipHydration、partialize / migrate / storage 的有无，以及 selector / immer 开关；不含 migrate 实现与 allowVersionReset）；不导出 zustand 的 `StoreApi` / `StateCreator`；`id` 必填；`persist` 的落点默认用 `createKitApp` 注册的 Taro 存储（业务只写 `persist: { name }`），非 Taro 环境才显式传 `storage`；升 `version` 必须配 `migrate`（否则旧数据丢弃）或显式 `allowVersionReset: true`；水合读失败时默认 `console.warn` 并把错误交给 `persist.onRehydrateStorage`（不传该回调也不会静默）|
| `mp-taro-kit/store/react` | `dist/store/react.d.ts` | `dist/store/react.js` | `dist/store/react.cjs` | 状态底座的 React 绑定（依赖 React peer）：`useKitStore(store, selector?)` 订阅已有 store 的快照（等价于演示站的 `useX()` / `useX(s => s.field)`），`defineKitStore(initializer, options)` 定义 store 即返回 bound hook（store 方法挂在 hook 上），`UseBoundKitStore` 类型；不订阅时经 hook 上的 `getState()` 读取快照；对齐 zustand `useStore` / `create` 两件套，不 re-export 上游 `StoreApi` / `StateCreator`；selector 必须返回原始值或稳定引用（zustand 5 不内置浅比较）；`mp-taro-kit/store` 根出口仍零 React 依赖 |
| `mp-taro-kit/storage` | `dist/storage/index.d.ts` | `dist/storage/index.js` | `dist/storage/index.cjs` | 本地存储：`createStorage({ namespace, prefix?, ttlMs?, codec?, driver? })` 建实例，异步 / `*Sync` 读写统一返回 `StorageResult<T>`（`success/missing/expired/error+code`），`getMany/setMany` 返回 `ok/failed`（`getMany` 只回传读到值的条目：缺失与过期都不出现在 `ok` 也不在 `failed`，调用方按请求 key 差集判断；`setMany` 的单条失败进 `failed`）；`prefix` 是平台键前缀，不传用库内置默认值 `DEFAULT_STORAGE_PREFIX`（与 `kit.config.mjs` 的 `runtime.core.storagePrefix` 默认值同值，由自检核对），宿主自定义前缀时必须显式传，`createKitApp` 已把配置里的值注入库内 persist 实例；`toStateStorage(storage)` 给 `createKitStore(..., { persist })` 做 raw 适配，JSON 只序列化一次；`namespace` 不能含 `:`（与平台键分隔符同字符），建实例时直接抛 `invalid-key`；已有的 `order:legacy:*` 历史键 / 邻域键也不会被 `keys` / `clear` / `cleanup` 认领（业务 key 经 `encodeURIComponent`，裸 `:` 只可能是域分隔符）；值必须可 JSON 序列化，`undefined` / 函数 / Symbol 直接报 `encode`（信封的 `v` 会被 JSON 丢掉，不能谎报成功）；不传 `driver` 的实例在每次调用时读默认槽，`setDefaultStorageDriver` 可以晚于实例创建（模块加载期建实例、app 入口再注册也能用），显式传 `driver` 的实例永不被默认槽覆盖；细粒度出口 `./storage/driver`、`./storage/codec`、`./storage/ttl`、`./storage/namespace`、`./storage/result`。**不存在 `./storage/testing`**：复位只有一个出口 |
| `mp-taro-kit/testing` | `dist/testing/index.d.ts` | `dist/testing/index.js` | `dist/testing/index.cjs` | 测试复位唯一入口 `resetKitForTests()`；生产代码不得引用。只复位全局槽与单例，**不触碰已创建实例的闭包状态**（含 `createHttp` 的 JS 缓存），实例缓存需显式 `invalidateCache()` 或每例新建实例。只提供整包复位，不导出各域碎片（碎片会拼出半套复位，留下持有旧 store 的单例）。`src/testing/` 是唯一允许放测试辅助代码的位置，业务目录出现 `testing.ts` 由自检拦下 |
| `mp-taro-kit/config` | `dist/runtime/kit-config.d.ts` | `dist/runtime/kit-config.js` | `dist/runtime/kit-config.cjs` | 统一配置契约：`KitConfig` / `KitConfigDefaults` / `defineKitConfig` / `setKitConfig` / `getKitConfig` / `DEFAULT_KIT_CONFIG`；见[统一配置](config.md) |
| `mp-taro-kit/config/generated` | `dist/config/generated.d.ts` | `dist/config/generated.js` | `dist/config/generated.cjs` | 虚拟模块 `HOST_KIT_CONFIG` 的静态契约：运行时值由 `mp-taro-kit/plugin` 在构建期内联进 `app.js`，不落文件；两个 js/cjs 是空 stub，只为满足 exports 物理出口与 TS 解析。宿主入口 `import { HOST_KIT_CONFIG } from 'mp-taro-kit/config/generated'` 后 `setKitConfig()`，并把 `HOST_KIT_CONFIG.window` 传给 `createKitApp` 的 `theme.themeConfig` |
| `mp-taro-kit/plugin` | `dist/plugin/index.d.ts` | `dist/plugin/index.mjs` | `dist/plugin/index.cjs` | Taro 4 构建插件，把配置生成挂进编译链；包根另有 `plugin/index.js` 物理入口供 `resolve.sync` 解析；见[统一配置](config.md) |
| `mp-taro-kit/core` | `dist/core/index.d.ts` | `dist/core/index.js` | `dist/core/index.cjs` | `configure` 与注入式平台操作（`request` / `navigateTo` / `redirectTo` / `switchTab` / `reLaunch` / `navigateBack`），以及 `weapp` 与路由类型；`request` 返回 `HttpResult` 不抛，`createHttp` 在 `./core/http`、失败抛 `HttpError`——两套错误模型的分工见下方错误口径表 |
| `mp-taro-kit/core/weapp` | `dist/core/weapp.d.ts` | `dist/core/weapp.js` | `dist/core/weapp.cjs` | 微信能力统一入口：`weapp.call(name, ...args)` 走异步方法，返回 `Promise<WeappResult<T>>`；`weapp.callSync(name, ...args)` 走 `*Sync` 方法（参数按位置原样透传给 `Taro[name]`，`setStorageSync(key, data)` 这类多参 API 直接传），返回 `WeappResult<T>` = `{ success: true; data: T }` / `{ success: false; error: unknown }`。`call` / `callSync` 的 `success` 只表示「调用层没抛错、没 reject」，业务结果看 `data`；`data` 与 `error` 原样透传，不解析 `errMsg`、不分类、不枚举 API。`weapp.callOn(target, method, options?)` / `callOnSync(target, method, ...args)` 供「先拿对象再调对象上的方法」这类 API（如 `getUserCryptoManager().getLatestUserKey({ success })`、`getRandomValues`）：在接收对象自己的原型链上找方法（到 `Object.prototype` / `Function.prototype` 为止，类实例与自有属性都认），`callOn` 保留调用方 options 并接管 `success` / `fail`（不改写入参；调用方自己塞的同名回调不会被调用），`success` 表示平台 success 回调已触发或返回的 thenable 已 resolve，两者先到先得；方法缺失、接收对象为空、取值器抛错、方法名写成 `constructor` / `__proto__` 都落 `success:false`。两条限制：`callOn` 对既不回调也不返回 thenable 的方法会一直等待（无超时）；`callOnSync` 只接受确实同步返回结果的方法，命中 thenable 抛开发者错误，对回调式方法只能拿到 `data: undefined`。自检锁住：调用层抛错（含方法名不存在）、平台 reject 落进 `success: false`，同步 API 返回 `undefined` 落进 `data: undefined`，都不额外解释。开发者契约违例直接抛：`call` / `callSync` 未 `configure()` 或缺 `invoke`，`callSync` / `callOnSync` 命中 thenable；`callOn` / `callOnSync` 不依赖 `configure` / `invoke`（对象由调用方直接交出） |
| `mp-taro-kit/core/router` | `dist/core/router/index.d.ts` | `dist/core/router/index.js` | `dist/core/router/index.cjs` | 路由治理：五个跳转方法 + 参数消费 + 栈读取、查重回栈、参数信道、守卫、`router.extend` 扩展业务方法；契约见[路由操作](router.md) |
| `mp-taro-kit/core/http` | `dist/core/http/index.d.ts` | `dist/core/http/index.js` | `dist/core/http/index.cjs` | 网络请求内核：`createHttp` / `bearerAuth` / `HttpError` 与类型；一站点一实例，token/hooks 归实例；请求自动 ±1 全局等待计数：默认关，在网络请求层配置 `runtime.http.loading` 打开；实例 `createHttp({ loading })` 与单次 `api.get(url, { loading })` 按「单次 > 实例 > 配置」覆盖；本身只计数不画界面（显示由独立的 `runtime.loading.defaultUi` 控制），成功直接返回响应数据，失败抛 `HttpError`（对齐 ofetch / ky）。`bearerAuth(getToken, isExpired?, { header?, scheme? })` 默认发 `Authorization: Bearer <token>`，`scheme:'jwt'` 即 `Authorization: jwt <token>`；空 token（含只有空白）不发头，token 含 CR/LF/NUL 拒绝注入（先判注入再判空）；`isExpired` 不传按 401 判定。登录态失效统一抛 `kind:'auth'`（重取 token 失败也是 `auth`，原始错误在 `cause` 上），重取 token 后重发会再判一次失效；`isExpired` 的 `auth.refreshed` / `auth.exhausted` 有真实语义（重发后的判定 `refreshed:true`；不可重发通道首轮 `exhausted:true`，重发后的判定也 `exhausted:true`），判定必须只看响应，不能按 `request.attempt` 分支。`createHttp({ onExhausted })` 在「重取失败 / 重发后仍失效」时回调一次（实例级；只有真正带出鉴权头的 2xx 才复位——刷新本身不复位，刷新出非空头只让重发请求带上新头，旧 token 常被原样返回，不能据此判定会话恢复），并发请求不会重复触发。`api.upload(url, { filePath, name, formData?, onProgress?, ...其余覆盖项 })` 复用同一链路（鉴权 / hooks / 错误 / 等待计数）；`header` / `params` / `dataType` / `timeout` / `signal` / `loading` / `hooks` / `auth` 与 `request` 同义，不含 `data` / `responseType` / `retryOnAuth` / `enableCache` / `dedupe` / `cacheFor` / `force` / `invalidates`；401 不自动重发、不继承请求默认超时、`name` 必填、默认按 JSON 解析返回体（默认泛型 `unknown`，要字符串就 `upload<string>(url, { dataType: 'text' })`）；配了 auth 时 upload 的首轮 401 一律算失效（比 `request` 多认这个信号，即使自定义 `isExpired` 返回 false）；未配 auth 时 401 按普通 HTTP 错处理，与 `request` 同口径。两套请求 API 都透传平台缓存开关：`api.get(url, { enableCache: true })` 与 `core.request({ enableCache })`（upload 不支持），只对 weapp / tt 生效。request-level 字段表（含 `retryOnAuth` 默认值 / 方法白名单 / 显式覆盖 / 上传固定不重发 / 与普通网络 retry 的边界）见[HTTP 请求契约](http.md)。`createHttp` 默认开启并发去重（`runtime.http.dedupe` 默认 `true`）：同一实例里 transport 口径完全相同（方法、最终 URL（含 `params`）、`data`、请求头、`timeout`、`responseType` / `dataType` / `enableCache`）的 GET / HEAD 同时在飞时只发一次，后到者共享同一个 Promise 与响应对象（按只读对待），settle 即拆（不是缓存）；带 `signal` 的请求不参与，POST / PUT / PATCH / DELETE 与上传不合并；单次 `dedupe` > 实例 `createHttp({ dedupe })` > 配置，`false` 是有效覆盖；请求缓存：实例 `createHttp({ defaultCacheFor })` 只配默认时长（不默认开启缓存）；单次 `cacheFor`：不传不缓存，`true` 用 `defaultCacheFor`（未配则抛错），正数用指定时长（`0` / `false` / 负数按非法值抛错）；`cacheFor` 是写入时寿命（读取只看该条目自己的过期时间，不回看本次传的 TTL），`force: true` 跳过读、成功后按本次数字或实例默认时长回写且不参与在飞去重，写请求 `invalidates: ['/user/profile']` 在 2xx 后按 URL 前缀清，`api.invalidateCache(url?)` 手动兜底（不传清空实例全部）；缓存键组成（含 `responseType` / `dataType` 归一口径、参数键排序归一，不含 `beforeRequest` 易变头）见[HTTP 请求契约](http.md)；命中值与缓存共享引用（只读）；身份 scope 默认取鉴权头指纹（换 token 即换键），可用实例 `cacheScope` 覆盖；`maxCacheEntries` 默认 100；命中不重跑 `onResponse`，`beforeRequest` / 鉴权 / `onComplete` 照跑；只有成功响应落地，失败 / 取消 / hook 短路不写。 |
| `mp-taro-kit/ui` | `dist/ui/index.d.ts` | `dist/ui/index.js` | `dist/ui/index.cjs` | 纯逻辑、命令式 API 与类型，不 re-export 组件；命令汇总出口，要按需改用下面的子入口 |
| `mp-taro-kit/ui/commands/toast` / `.../dialog` / `.../loading` | 有 | 有 | 有 | 命令式 API 的按能力子入口：分别只带 toast / dialog / loading 命令，互不串入（按 ESM 导出粒度摇树；`tsc` 产出的 CJS 是整文件粒度，用 `require` 的宿主会带进同文件其余命令）；`toast` 与 `dialog` 同时导出各自宿主与载荷类型，API 与宿主同进口。`loading` 导出 `beginLoading({ key? })`（返回 `{ id, close() }`）/ `withLoading(task)`（自动收口）及 `BeginLoadingOptions` / `LoadingHandle` 类型 |
| `mp-taro-kit/ui/feedback/loading-follow-count` / `.../style` | 有 / 有 | 有 / 无 | 有 / 无 | 配置门控的内置等待 UI 细出口：`LoadingFollowCount` 与显隐状态机（`createFollowState` / `followOnActiveChange` / `followOnTimer` / `FOLLOW_DELAYS`）；出现与消失延迟各取一项（默认 120/120：`FOLLOW_DELAYS` 是库兜底值，组件层运行时读 `runtime.loading.showDelay` / `hideDelay` 传进来，第三方直接调状态机也可用第三参显式传）；由 `KitPage` 按 `runtime.loading.defaultUi` 自动挂载（样式也由 `KitPage` 带入），消费端不需要引；真要手工挂载就按全库契约另引 `/style` |
| `mp-taro-kit/ui/*` | `dist/ui/*/index.d.ts` | `dist/ui/*/index.js` | `dist/ui/*/index.cjs` | 子域出口；`*` 可穿透多段，组件级与图标包级细路径同走这条 |
| `mp-taro-kit/ui/infra/popup-lock` | 有 | 有 | 有 | 浮层闸门：`decideGate` 唯一判定、`mergeNestedLock` 嵌套例外合并、`useControlGate` 控件接入协议、`PopupLockContext` / `usePopupLock` 状态广播与兼容别名；`decide.ts` 为零平台依赖的纯判定，Node 自检可直接加载 |
| `mp-taro-kit/app` | `dist/app/index.d.ts` | `dist/app/index.js` | `dist/app/index.cjs` | `createKitApp` 装配入口，宿主唯一 Taro-aware 装配点；见 [createKitApp](app.md) |
| `mp-taro-kit/app/create-kit-app` | `dist/app/create-kit-app.d.ts` | `dist/app/create-kit-app.js` | `dist/app/create-kit-app.cjs` | `createKitApp` 精确出口，不连带 KitPage 与浮动列样式；CJS / 不摇树场景用它替代 `./app` barrel |
| `mp-taro-kit/app/kit-page` | `dist/app/kit-page.d.ts` | `dist/app/kit-page.js` | `dist/app/kit-page.cjs` | KitPage 精确出口，浮动列样式随它自带；ESM 摇树后只从 `./app` 引 `createKitApp` 不带这份样式，CJS 不会摇树须走 `./app/create-kit-app` |
| `mp-taro-kit/ui/actions/color-roles` | `dist/ui/actions/color-roles.d.ts` | `dist/ui/actions/color-roles.js` | `dist/ui/actions/color-roles.cjs` | 品牌色明暗角色纯函数：`deriveButtonRoles` / `onSolidInk` / `buttonColorPolicyFromKitConfig` / `channelsOf` / `relativeLuminance` / `contrastRatio` / `assertColorValue` / `isConcreteColor` / `knownColorHue` / `KNOWN_COLOR_VAR_HUES` / `DEFAULT_BUTTON_COLOR_POLICY` 与 `ButtonColorPolicy` / `ButtonColorRoles` / `SolidInkPolicy` / `KnownColorHue` 类型 |
| `mp-taro-kit/ui/actions/button-color` | `dist/ui/actions/button-color.d.ts` | `dist/ui/actions/button-color.js` | `dist/ui/actions/button-color.cjs` | 按钮色到行内 CSS 变量的派生与色变量归一：`resolveButtonColor` / `resolveButtonTypeOverride` / `ButtonColorStyle` / `ButtonType` / `ButtonVariant` |
| `mp-taro-kit/ui/*/style` | 有 | 无 | 无 | 字符串出口，`*` 可穿透多段，指向对应单元的 `style/index.css`；同目录另给空模块 `.d.ts`，供 TypeScript 7 的副作用导入解析 |
| `mp-taro-kit/ui/display/icon` | 有 | 有 | 有 | `Icon` 组件；出口同时带全量图标样式（`@font-face` 只声明不下载，字体按使用懒加载） |
| `mp-taro-kit/ui/icon/all` / `.../all/style` | 有 / 有 | 有 / 无 | 有 / 无 | 聚合入口：`库名:图标名` 解析与全量样式；`iconPacks` / `iconNamesByPack` / `iconClassNamesByPack`（含 `-dark` 变体）/ `iconClass`；组件出口用的就是它 |
| `mp-taro-kit/ui/icon/common/base` / `.../common/base/style` | 有 / 有 | 有 / 无 | 有 / 无 | 跨框架通用基础图标包的清单与样式；按需只引基础包时用 |
| `mp-taro-kit/ui/icon/<命名空间>/<库名>` / `.../style` | 有 / 有 | 有 / 无 | 有 / 无 | 每个对外图标包各自的清单与样式，用哪个引哪个；`*` 可穿透多段 |
| `mp-taro-kit/ui/icon` / `.../icon/style` | 有 / 有 | 有 / 无 | 有 / 无 | 旧出口，只转发到 `common.base`，保留兼容 |
| `mp-taro-kit/styles/theme-light` | 有 | 无 | 无 | **固定明**：只有明色值；宿主定制配色覆盖的都是明色，没有暗色变体 |
| `mp-taro-kit/styles/theme-dark` | 有 | 无 | 无 | **固定暗**：只写基线与暗色值，不铺明色、不做覆盖，不随系统变化 |
| `mp-taro-kit/styles/theme-auto` | 有 | 无 | 无 | **跟随系统**：暗色值包在 `prefers-color-scheme: dark` 媒体查询里 |
| `mp-taro-kit/styles/theme-runtime` | 有 | 无 | 无 | **运行时热切换**：明色为默认，`.mptk-dark` / `.mptk-light` 只覆盖颜色键，由 `setThemeMode` 随时切 |
| `mp-taro-kit/styles/tokens` | 有 | 无 | 无 | 旧出口，等价于固定明；新代码从上面几项里选一 |
| `mp-taro-kit/package.json` | 无 | 无 | 无 | 指向包清单自身 |

**引用单元是组件或图标包，不是子域**：小程序包体积受限，消费端用哪个就引哪个的 JS 与 `style` 出口。子域聚合出口仍在，但只作兼容过渡；`scripts/check.mjs` 会逐个对照 `src/ui` 下的 `index.ts` 与 `style/index.scss`，确保通配展开后的产物真实存在，避免解析成功却文件缺失的坏包。

`mp-taro-kit/ui/display` 是兼容 barrel，转发 `Cell` / `CellGroup` 与 `Divider` / `Badge` / `Tag`，不再作为推荐引用口。组件级 JS 出口分别是 `mp-taro-kit/ui/display/cell`、`.../divider`、`.../badge`、`.../tag`；`Cell` 另有自己的 `.../cell/style`，Divider / Badge / Tag 三者共用 `mp-taro-kit/ui/display/style`。Badge 的 props 与压角契约见 [Badge 徽标](badge.md)。

`mp-taro-kit/ui/card` + `/style` 是通用卡片容器的组件级单元，导出 `Card`、`CardHead`、`CardContent` 与 `CardVariant` / `CardRadius` / `CardSize` / `CardColor` 等枚举类型，`CardContent` 另给细路径 `mp-taro-kit/ui/card/content`，见 [Card 卡片](card.md)。卡片族后续成员并列放在同一子域下、各给自己的细路径，共用壳的类名与 `--mptk-c-card-*` 变量；`ui` 顶层仍不 re-export 组件。

`Switch` 与 `Segmented` 同为组件级单元：`mp-taro-kit/ui/form/switch` + `/style`、`mp-taro-kit/ui/form/segmented` + `/style`；`mp-taro-kit/ui/form` 只作兼容 barrel。两个组件互不 import，共用 `src/ui/form/useAsyncChange.ts` 与细出口 `mp-taro-kit/ui/form/control-color`（`resolveControlColor` / `resolveControlInk` / `CONTROL_COLORS`）；引其中一个不会把另一个组件的代码与样式打进产物。

`mp-taro-kit/ui/layout/content-popup` + `/style` 是内容弹窗的组件级单元，导出 `ContentPopup` 及形态 / 位置 / 背景 / 按钮 / 徽标相关类型，见 [ContentPopup](content-popup.md)。它与 `mp-taro-kit/ui/layout` 下的 `ImagePopup` 是兄弟：都基于 `Popup` 底座，前者管通用内容组合，后者只管图片；`ui/layout` 同时转发 ContentPopup 出口作兼容。

自绘转圈是另一个组件级单元：`mp-taro-kit/ui/feedback/spinner` + `/style` 导出 `Spinner`，`variant` 两档 —— `circular`（默认，TDesign `t-loading theme="circular"` 的圆锥渐变弧 + 环形遮罩）与 `chase`（SpinKit `sk-chase` 的六点追逐）。转圈只用在「没有被内容占住」的等待态：`Loader` 的 `ring`、`Loading`、光板 `Switch`（`round` 且没给 `offContent` / `onContent`）共用这一份绘制，不用图标字体，也不给单边边框上色（Skyline 下单边边框上色会让 `border-radius` 失效，见[Skyline 渲染引擎](../dependencies/skyline-rendering.md)）。有内容位的控件不盖转圈，只让「选中那块滑块」呼吸（周期 `--mptk-dur-breathe`），轨道整块与文字不跟着闪，也不挤宽、不遮字。两支关键帧同在 `src/ui/form/_busy.scss`：`Segmented` 的彩色滑块走 `mptk-control-breathe`（`opacity 1 → .2 → 1`）；`Switch` 的白滑块走 `mptk-thumb-breathe`，在 `--mptk-control-thumb` 与 `--mptk-control-thumb-dim` 之间灰白换色 —— 明色下内衬也是白的，白滑块再淡也看不出来。颜色只取 `--mptk-c-spinner-active`，`light` / `dark` 各给一套；`Loader` / `Spinner` / `Loading` 都接受 `color`，不给时三种形态统一用这支主色（`blocks` 不再继承页面文字色），给了就内联覆盖容器 `color`、通过 `currentColor` 生效。圆环粗细对齐 TDesign 实测：原版 `mask: radial-gradient(transparent calc(50% - 1rpx), #fff 50%)` 的径向渐变默认 `farthest-corner`，环带约占直径 17%，这里用同一比例的环形 SVG 遮罩复刻。尺寸档跟字号一一对应，取字号的 1.6 倍（20 / 22 / 24 / 28 / 36），「圈 + 文字」并排时重心才对得上；比例同样来自 TDesign（它默认 20px 圈配 12px 文案）。

组件样式不随 JS 自动生效：宿主需显式引入对应单元的 `style` 出口。`sideEffects` 白名单为 `**/*.css`，保证 CSS 副作用导入不被摇掉。所有 CSS 出口都带一份空模块 `.d.ts`（`export {}`），`exports` 的 `types` 条件指向它，供 TypeScript 7 的副作用导入解析，不需要 `ignoreDeprecations`。CJS 路径下 `require()` 不做摇树，必须用组件级细路径，不要 `require` 子域 barrel。

`styles/theme-*` 的字号与行高成对，档位值全部取自[统一配置](config.md)的 `foundation.typography`；生成器会校验档位严格递增，宿主可在差异文件里逐档覆盖，没有「不许整体覆盖」的限制。演示站沿用库默认，不另立一套。

高度刻度七档（16 / 20 / 24 / 32 / 40 / 48 / 56）与默认档同样取自配置的 `foundation.size` / `runtime.ui.controlSizeDefault`；可点控件用 `size="xs|sm|md|lg|xl"` 选档（不开放 `3xs` / `xxs`），Tag 用 `size="3xs|xxs|xs|sm|md"`，同名档同高，调用点不自定义高度。`tests/controls.test.mjs` 断言 Switch 与 Segmented 可点五档总高逐档等于生效值，并锁住「可点控件不含 3xs / xxs、标签不含 lg / xl」这条子集契约。不传 `size` 时取 `mp-taro-kit/design` 导出的 `CONTROL_SIZE_DEFAULT`（由生成器写成字面量），Button / Switch / Segmented 与将来的输入类控件共用它。

控件主色轴默认指向 `--mptk-control-blue`，内置蓝 / 绿 / 橙 / 红四色；`Switch` 在组件样式里把默认值覆盖成绿（对齐微信原生开关），`Segmented` 仍用蓝；滑轨、滑块、选中文字各有独立颜色键。这组变量写在 `light` / `dark` mixin，与 `--mptk-business` 等语义色解耦：宿主定制业务色不会改变控件默认外观，明色下滑轨与滑块也不会双双为白。组件的 `color` 可传内置色名（走类名切变量）或任意 CSS 色值（走显式内联上色，不依赖 WXML 行内自定义属性）；`tests/controls.test.mjs` 核对四份主题产物都带全这组键，并断言组件不引用业务色。

`styles/theme-*` 另带一套基础色板：8 级中性灰阶（`--mptk-gray-1` 至 `-8`，编号表示层级，明暗方向相反）与 8 支色相（蓝 / 绿 / 橙 / 红 / 紫 / 青 / 粉 / 蓝绿），每支有 `-hover` / `-active` / `-soft` 三档派生。`light` 与 `dark` 的颜色键同名同数，新增颜色必须同时给两档；宿主可覆盖同名变量整体换色，组件不感知主题。分档依据与不可破约束见[设计基础](../architecture/design-foundation.md)。

## 运行时约定

### 平台能力注入

宿主用 `createKitApp` 在 app 入口一次装配，内部调 `configure(faces, options?)`；直接调 `configure` 是低层路径，仅用于不用 `createKitApp` 的场景。平台方法清单与分层边界见[平台能力注入](platform.md)。缺字段或非对象当场抛；未配置时 `getFaces()` 与 `getConfig()` 每次抛带修复指引的 Error。配置槽是跨副本单例。

### 挂载点

推荐用 `app` 出口的 `createKitApp(App, options)` 在应用入口一条接入（configure + 安全区 + 主题 + 命令宿主）；细节见 [应用级接入](app.md)。

命令式宿主按能力拆成两件独立组件，各自只挂需要的那份：`ToastHost`（轻提示，独立 lifecycle）、`DialogHost`（唯一带遮罩）。`<OverlayHost />` 是两件的兼容组合出口，新代码不必用。`showToast` / `alert` / `confirm` **按能力**同步检查对应宿主是否已挂载；没挂就调对应 API 每次抛带修复指引的 Error（错误点名 `ToastHost` / `DialogHost`）。`hideToast` 不检查。Loading 计数：`beginLoading` 写计数状态，`useLoadingState()` 订阅；命令式全屏 Loading 没有界面组件（声明式 `Loading` 仍在 `mp-taro-kit/ui/feedback`），库默认不参与渲染——只有 `runtime.loading.defaultUi` 打开时 `KitPage` 才挂一份内置提示（细出口 `ui/feedback/loading-follow-count`），它不进 `hosts`。`confirm` 以 Promise 解析出布尔值，`alert` 解析即关闭；`showToast` 返回 number id，用 `closeToast` / `hideToast` 收口。`ToastHost` 与 `DialogHost` 同时可从各自 `mp-taro-kit/ui/commands/{toast,dialog}` 子入口取得，不必再从 `mp-taro-kit/app` 翻宿主。

浮层闸门（`mp-taro-kit/ui/infra/popup-lock`）是全库唯一判定：`decideGate(state, key)` 对「blocked 且未被 `lockExceptions` 放行」给出 `locked`，Popup 广播的状态与命令式 Dialog 投影出的状态形状一致；嵌套浮层用 `mergeNestedLock` 合并：任意一层锁住即整体锁住，**只有锁住的层才施加例外约束**，两层都锁时例外取交集；内层没锁时不吃掉外层的例外，内层锁住但没声明例外时也不继承外层的放行。可交互控件统一用 `useControlGate(key?)` 接入，把自己的 `disabled` 与裁决取或、例外时保留命中；`Button` / `Switch` / `Segmented` / `Cell` 已接入，新增控件须走同一协议，不得自建第二套 `blocked && !exceptions.includes(key)`。WebView 的 CSS 命中层为这四类控件的例外子树恢复 `pointer-events: auto`，Skyline 另由面板 `catchMove` 与控件逻辑门兜底，双端同口径。

**屏蔽与转圈是两回事**：闸门只决定「能不能点」，置灰是它的可见反馈；转圈只属于真的在跑异步的那个动作。命令式 Dialog 用 `activeRef` 按「弹窗 → key」记在飞行动作数，例外允许并发（含同 key 重入），只有最后一个动作 settle 才解锁整框；正在跑的按钮转圈并降透明度（与禁用同一档，按压无反应），其余被锁的按钮置灰不转圈，例外按钮保持常态。`onFailed` 在 reject / 显式 false 时回调且弹窗保持打开可重试；动作返回 `false` 即「闸门拒绝、保持打开」，不自动关闭。

`mp-taro-kit/ui/infra` 另导出通用浮层生命周期 `createOverlayLifecycle` / `useOverlayLifecycle` 及 `OverlayLifecycle` 等类型，以及 React 订阅桥 `useLoadingState(pageKey?)` / `useOverlayEntries()`（直接喂 `useSyncExternalStore`，不复制状态）；`mp-taro-kit/runtime` 导出 `OverlayPhase` 类型。外部状态源驱动的浮层（命令弹窗等）统一走 `open → close（逻辑关闭，标 exiting 并结算一次）→ onExited → finish（物理清理）`；`dismiss` 做宿主卸载时的强制单项兜底，`clear` 做全局 reset 兜底，`isCurrent(id, seq)` 让异步回调在关闭或重开后作废。细则见[遮罩与浮层底座](overlay.md)。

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

- 两者共用 `src/ui/form/useAsyncChange.ts`：回调返回 thenable 时**立刻锁点击进入等待态，界面位置不动**，成功后由宿主把新值传回来才切换；显式 `false` 与 rejected Promise 都算失败，失败只调 `onFailed`，不做回弹（对齐 Ant Design Mobile）。
- 宿主给回的 `checked` / `value` 始终是唯一真值，组件从不自己改它；因此没有临时显示值，原 `change-state.ts` 已删除。
- 禁用态包含整控件、段级 `disabled`、外部 `loading` 与等待中四种，任一成立都短路回调。
- 转圈统一由组件级单元 `ui/feedback/spinner` 自绘，不依赖图标字体包；只有光板 Switch 引 `Spinner` 本身，`Segmented` 不引（等待态走底色呼吸），都不引 feedback 子域 barrel。等待失败的错误输出到控制台，不向页面抛出。

### 错误口径

| 类别 | 行为 |
|---|---|
| 开发者契约违例 | 每次抛带修复动作的 Error，不静默降级 |
| 运行时数据坏 | 按约定返回兜底值或结果对象（如 storage 的 `StorageResult<T>`），不抛给页面 |
| 平台调用（`weapp.call` / `callSync` / `callOn` / `callOnSync`） | 成功与失败都返回 `WeappResult`，不抛；方法名不存在（含接收对象上没有该方法）、平台 reject、调用层同步抛错都落进 `success: false`，`error` 原样透传。`callOn` 的方法既不回调也不返回 thenable 时会一直等待（无超时）。**开发者契约违例照抛**：`call` / `callSync` 未 `configure()` 或缺 `invoke`，`callSync` / `callOnSync` 命中 thenable |
| 平台调用（`core` 的 `request`） | 返回 `HttpResult`，不抛；非 2xx 时 `success: false` 且 `error` 为 `HTTP <statusCode>`，失败原因也可看 `statusCode` |
| 平台异常、网络失败（HTTP 内核 `createHttp`） | 抛 `HttpError`，带 `kind` / `statusCode` / `data` / `header` / `request`，由调用方 catch；成功则直接返回响应数据，对齐 ofetch / ky。`kind` 取值：`network` / `timeout` / `cancelled` / `http` / `business` / `hook` / `auth`——`auth` 表示登录态问题：不可重发的通道首轮即失效、重取 token 失败、重取后重发仍失效；重取 token 本身失败时，原始错误挂在 `cause` 上 |

### resolve 但业务失败

微信 API 里有一类失败既不抛也不 reject：Promise 正常 resolve，业务结果放在返回值里。`weapp.call` 的 `success` 判断不了它们 —— `success: true` 只说明调用层没出事，必须继续看 `data`：

| 场景 | 返回表现 | 判断方式 |
|---|---|---|
| `showModal` 点取消 | resolve，`confirm: false` / `cancel: true` | 看 `data.confirm` |
| `requestSubscribeMessage` 用户拒绝 | resolve，对应模板值为 `'reject'` | 看 `data[模板 id]` |
| `getSetting` 未授权 | 恒 resolve，`authSetting[key] === false` | 看 `data.authSetting` |
| HTTP 4xx / 5xx | Taro request resolve，`statusCode >= 400`，`error` 为 `HTTP <statusCode>` | 不走 `weapp`，用 `request` 的 `success` / `statusCode` |

### 微信能力的类型映射

`weapp.call` / `callSync` 的 `name` 接受任意字符串，默认 `data` 是 `unknown`，要类型就手写泛型实参（`weapp.call<{ code: string }>('login')`）。宿主也可以在自己的 `.d.ts` 里补一份映射，调用点就不用再写尖括号：

```ts
import 'mp-taro-kit/core/weapp'

declare module 'mp-taro-kit/core/weapp' {
  interface WeappMethods {
    login: { code: string }
    getStorageSync: string | undefined
  }
}

const r = await weapp.call('login')            // data: { code: string }
const token = weapp.callSync('getStorageSync') // data: string | undefined
```

`WeappMethods` 在库内保持空接口、不枚举任何微信 API；没补过的方法照常可调，`data` 仍是 `unknown`。这一层只做类型推断，**不会**把拼错的方法名变成编译错误——`name` 必须继续接受任意字符串，否则“任意微信 API 都能走”的口子会被封掉，拼错只能在运行期表现为 `success: false`。

### 布尔结果统一 `success`

所有对外结果对象的布尔判别字段都叫 `success`：`HttpResult.success`、`RouteResult.success`、`WeappResult.success`，`createHttp` 不返回结果对象（失败直接抛 `HttpError`）。storage 的 `StorageResult` 是四态 `status`（`success` / `missing` / `expired` / `error`），不能压成布尔；`BatchResult.ok` 是**数组**（装读取成功的条目），不是布尔判别字段，按非布尔项保留原名：`missing` 与 `expired` 该不该写默认值、`error` 该不该报错，是三种不同处置；`Codec.encode / decode` 的判别字段同样是 `success`。

### 样式基线（必需）

本库的值**只有一处真源**：项目根 `kit.config.mjs`（见[统一配置](config.md)）。构建前生成器把 `page` / `base` / `surface` / `light` / `dark` 五组声明写进 `src/design/_tokens.scss` 的五个 mixin（哨兵注释定位），再由 Sass 编成 `dist/styles/theme-*.css` 与 `dist/styles/tokens.css`。这两层都是生成物，头上带输入指纹，勿手改；改皮肤改配置。`ui/*/style` 只放控件自身样式，不放页面级规则；页面基线也不为它另开出口。

`base` 只承载布局基线与非颜色变量，**不含任何主题相关声明**：

| 内容 | 作用 |
|---|---|
| `page` mixin：`page { height: 100% }` + 页面默认正文 | 页面满屏底框与默认色 / 字号，接入方页面不必再写；由 `platform.page` 独占，不进 `base` |
| `--mptk-*` 变量 | 组件样式取值来源，取值由 `kit.config.mjs` 在构建期写入 |
| `surface` mixin | `page { background-color: var(--mptk-surface-base) }`，是否由 WXSS 画页面底色的出口策略 |

**页面底色是出口策略，不是基线**：编译期三选一都 include `surface`，变量值与声明落在同一个 `page` 选择器上（或由媒体查询覆盖），底色自然跟着明暗走。运行时热切换出口**不** include `surface`——它的暗色值挂在后代 `.mptk-dark` 上，若把底色写死在 `page`，祖先就恒取明色值，后代无从覆盖，转场首帧露白。此时页面底色交给微信官方窗口主题配置（`app.json` 的 `darkmode` + `themeLocation` + `window.backgroundColor` 的 `@变量`），由框架在页面创建前解析。

底部安全区**不在 `page` 上让位**：Skyline 下 `page` 的 padding 区域不绘制背景，会露出窗口底色。改由页面根容器自己 `padding-bottom: env(safe-area-inset-bottom)` 并铺 `--mptk-surface-base`（或挂 `<SafeArea bottom />`），安全区背景才会跟随主题；这是内容区底色，不是首帧解法。Android 的系统手势条区域只认窗口背景色，宿主在 app 入口用 `Taro.setBackgroundColor` 按当前 mode 同步。

宿主在 app 入口**从下面几种模式里引一个**即全站所有页面生效，页面不需要逐个引：

```js
import 'mp-taro-kit/styles/theme-light' // 固定明
// import 'mp-taro-kit/styles/theme-dark'     // 固定暗
// import 'mp-taro-kit/styles/theme-auto'     // 跟随系统（纯 CSS）
// import 'mp-taro-kit/styles/theme-runtime'  // 运行时热切换（需一次配置，见下）
```

**必须引一个，不是可选**：组件样式只写 `var(--mptk-*)`、不自带兜底值，不引则配色、字号、间距、圆角全部取不到值（属性回退继承 / 初始值），页面结构还在但完全没样式。每份都自带页面基线与明色值，差别只在暗色值怎么处理；编译期三选一切换模式只改这一行 import，不需要覆盖任何变量。

不需要这条基线的页面（自定义高度、贴底的全屏页），在宿主样式里覆盖同名属性即可，不要改本库文件。变量名、前缀与兜底值构成对外契约，改名需同步迁移步骤。

#### 明暗开关：编译期三选一 与 运行时热切换并存

明暗有两条互不影响的路，按项目是否要在运行期切换来选：

| 路径 | 引哪个 | 行为 | 要不要 JS |
|---|---|---|---|
| 固定明 | `mp-taro-kit/styles/theme-light` | 只有明色值，宿主定制配色全是明色 | 不要 |
| 固定暗 | `mp-taro-kit/styles/theme-dark` | 只写基线与暗色值，不铺明色、不做覆盖，与系统设置无关 | 不要 |
| 跟随系统 | `mp-taro-kit/styles/theme-auto` | 暗色值包在 `@media (prefers-color-scheme: dark)` 里 | 不要 |
| 运行时热切换 | `mp-taro-kit/styles/theme-runtime` | 明色为默认，`.mptk-dark` / `.mptk-light` 只覆盖颜色键，由 `setThemeMode` 随时切，也可套在容器上局部反色 | 要，见下 |

前三条是**编译期三选一**，一行 import 定死，不需要 JS、`faces` 注入或根容器标记。第四条是并存的另一种模式，**不改动前三条**：已接入宿主的一行 import 一个字不用改；`dist/styles/tokens.css` 仍是固定明的兼容副本。四份都由同一份配置生成的 `_tokens.scss` mixin 编译，颜色值只在配置里写一次，组件仍只写 `var(--mptk-*)`。

编译期三选一的落点是全局 `page`，页面内容与 App 层的 `<OverlayHost />` 在同一棵变量树里，暗色一起生效；不想要明暗就引 `theme-light`，要定制配色再在自己样式里覆盖 `--mptk-*`（后引入者胜）。

##### 运行时热切换的接入

标准接入走 `createKitApp` 的 `theme` 选项，主题回调与安全区真值由装配层生成，宿主不直接调下面两个 API。以下为低层形式，仅供不用 `createKitApp` 的消费端：平台能力全部由宿主注入，库侧 `runtime` 保持零平台依赖。

```tsx
import 'mp-taro-kit/styles/theme-runtime'
import { setThemeMode } from 'mp-taro-kit/runtime'
import themeConfig from './theme.json'

setThemeMode('auto', {
  systemDark: () => Taro.getSystemInfoSync().theme === 'dark',
  onSystemDarkChange: (notify) => {
    const onChange = ({ theme }) => notify(theme === 'dark')
    Taro.onThemeChange(onChange)
    return () => Taro.offThemeChange(onChange)
  },
  onDarkChange: (dark) => {
    const backgroundColor = dark ? themeConfig.dark.bgColor : themeConfig.light.bgColor
    void Taro.setBackgroundColor({
      backgroundColor,
      backgroundColorTop: backgroundColor,
      backgroundColorBottom: backgroundColor,
    })
  },
})
```

`themeConfig` 与 `app.json` 的 `@bgColor` 同源，色值不写第二份。开关里再调同一个 API 即全站热切换，不用刷新、不用通知任何页面：`setThemeMode('dark')`，取值 `'light' | 'dark' | 'auto'`。

**顶部安全区真值**在 app 入口注入一次（`configureSafeArea`）。页面 `navigationStyle: 'custom'` 时 `fixed` 从屏幕顶起，而 `env()` 只给得出状态栏高度、给不出胶囊下沿，贴顶浮层必须用平台真值让位：

```ts
import Taro from '@tarojs/taro'
import { configureSafeArea } from 'mp-taro-kit/runtime'

const windowInfo = Taro.getWindowInfo()
const menuButton = Taro.getMenuButtonBoundingClientRect()
configureSafeArea({
  statusBarHeight: windowInfo.statusBarHeight ?? 0,
  menuButton: { top: menuButton.top, height: menuButton.height },
})
```

runtime 的 safe-area 单例零平台依赖，只存注入快照；Popup / Drawer 读快照，把目标位置内联成内容区 `padding-top`，面板保持贴边定位。未注入时不猜，走 CSS `env(safe-area-inset-top)` 兜底。详见[遮罩与浮层 API](overlay.md)。

**运行时出口不画页面底色，需要深色首帧时在 `app.config.ts` 写 `darkmode: true`**——这是窗口主题的唯一开关。不写，插件完全不碰 `app.json`，窗口保持宿主自己的设置（单明主题项目就属于这种，什么都不用配）；写了，插件在 `generateBundle` 补 `themeLocation` 与缺失的窗口背景字段，并从 `kit.config.mjs` 生成 `theme.json`：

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

页面**不用写主题代码**，但根容器要用库的 `<PageShell />` 替换原来的根 `<View />`（层级不增加，`PageShell` 不设 `height`，高度链仍由宿主自己的外壳类控制）：`<PageShell className="order-page">{children}</PageShell>`。`<OverlayHost />` 与页面内容是兄弟节点，它自己读同一份主题状态挂标记，Dialog 一起换色。

`.mptk-dark` 只覆盖 `dark` mixin 的颜色键，`.mptk-light` 只覆盖 `light` mixin 的颜色键（套在容器上就是局部反色），其余基线变量继续从 `page` 继承。`page` 自身不能被后代 class 反向改色，所以本出口**不在 `page` 上声明底色**：首帧底色由上述官方窗口主题配置在页面创建前决定；`PageShell` 铺 `--mptk-surface-base` 是 Skyline 安全区要求的内容区底色，不承担首帧；回弹区与 Android 手势条由 `onDarkChange` 里的 `setBackgroundColor` 同步。主题状态走 `runtime` 层持有、`store` 底座存快照的跨副本单例，不新建 React Context；库自带的主题 / loading / 浮层状态冷启动重建、不做持久化，消费端要用 `mp-taro-kit/store` 的 `createKitStore(..., { persist })` 管自己的业务状态时才由自己决定 storage。

##### 边界与验证状态

已在演示站编译产物里核实：`app.json` 的 `@变量` 与 `themeLocation` 落盘、`theme.json` 自动进产物根、运行时出口的 `page` 规则不含 `background-color`、三条编译期出口仍自带底色、明色与暗色值各一份。但产物里有值不等于渲染生效：

- `theme-auto` 的 `prefers-color-scheme` 在 Skyline 下实时重算**未实机验证**；引擎不支持时表现为固定明，可改用 `theme-runtime`。运行时模式不依赖媒体查询。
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

## 版本下限

| peer | 下限 | 由谁提供 |
|---|---|---|
| `react` | `>=18.0.0` | 宿主 |
| `@tarojs/taro` | `>=4.0.0` | 宿主 |
| `@tarojs/components` | `>=4.0.0` | 宿主 |

`devDependencies` 中的 `@types/react` 与 `@tarojs/components` 只服务本库编译期，不进入运行时，也不进入发布包。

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
- 2026-11-21：补 ui/content-popup 组件级单元与 layout 转发出口
- 2026-11-15：控件高度出口由三档改五档，size 取值同步为 xs|sm|md|lg|xl
- 2026-11-15：刻度补 xxs（16）成六档；Tag 出口补 TagSize / TagRadius / TagVariant，Tag 取 xxs|xs|sm|md 子集
- 2026-11-15：16 档改名 3xs、空出的 xxs 给新增的 20px 档，刻度成七档；Tag 的 size 变为 3xs|xxs|xs|sm|md
- 2026-11-15 16:45:00：控件默认档 md → sm（32 / 14，对齐 WeUI mini）
- 2026-11-25 11:12:26：补命令式 API 三个按能力子入口与 app/kit-page 精确出口
- 2026-11-25 11:56:19：对话框子入口同出口提供 DialogHost 与载荷类型，补 Promise 闸门与产物级按需引入契约
- 2026-11-25：对话框按钮尺寸轴复用 Button，默认 md 与 Popup 底栏同型号
- 2026-11-25：`ui/card` 出口补 `CardHead` / `CardHeadProps`，与 Card 同单元；段头声明 `CARD_SECTION_HEAD` 进 `ui/infra`
- 2026-11-25 22:25:18：`ui/card` 的 `CardProps` 删除 `title` / `subtitle` / `extra` / `headerDivider`，标题统一走同单元的 `CardHead`，不再兼容老写法
- 2026-11-25 23:12:08：`ui/card` 结构类新增 `mptk-card__content`：body 恒满宽，普通内容的左右留白下沉到这一层，标题横线与 CellGroup 组级线都通到卡片边
- 2026-11-25 23:52:13：`ui/card` 标题类新增 `mptk-card-head--divider-top`，与 `--divider` 共用 `var(--mptk-border)` 线档；上下间距由标题的线类自带
- 2026-11-26 17:06:57：补浮层闸门单一判定：decideGate/mergeNestedLock 嵌套例外取交集、useControlGate 统一接入，屏蔽与转圈解耦（只有活跃动作转圈、其余置灰），例外并发按 key 集合结算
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
- 2026-12-04：补 `./core/weapp` 出口（`weapp.call` / `callSync` + `WeappResult`），错误口径加平台调用一行，新增「resolve 但业务失败」表
- 2026-12-04：补 `persist.onRehydrateStorage` 与读失败告警、`getMany` 缺失/过期不出现在 `ok`/`failed` 的口径、`BatchResult.ok` 为数组例外、`core` 的 `request` 与 `createHttp` 两套错误模型对照
- 2026-12-05：移除命令式全屏界面 `LoadingHost`（声明式 `Loading` 保留；状态归 `useLoadingState()`）；开启入口收敛为 `beginLoading()`，删除 `showLoading` / `hideLoading` / `openLoading`；`createHttp` 新增 `loading` 开关（默认关，开启后请求前后自动 ±1）
- 2026-12-04：`invoke` / `weapp.call` / `callSync` 参数改为按位置透传；`StorageResult<T>` 名称写全；`request` 非 2xx 时 `error` 为 `HTTP <statusCode>`
- 2026-12-04：布尔判别字段统一为 `success`：`HttpResult.ok` / `RouteResult.ok` → `success`，storage 的 `status: 'ok'` → `'success'`，`Codec.encode` / `decode` 同步；新增 `WeappMethods` 类型映射小节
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
