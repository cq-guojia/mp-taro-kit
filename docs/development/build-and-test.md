# 本地开发与验证

本库的产物由 `scripts/build.mjs` 生成，自检直接读取 `dist/`，所以任何测试前都必须先构建。

## 环境

| 组件 | 版本 | 用途 |
|---|---|---|
| Node.js | 24（CI 固定） | 运行构建脚本与 Node 内置 test runner |
| pnpm | 12.29.0（`pnpm/action-setup` 固定） | 安装依赖、执行脚本、打包预览与发布 |
| TypeScript | 7.1.x CLI + `@typescript/typescript6` 6.0.x API | CLI 做类型检查，API 兼容包两遍编译产出 ESM / CJS / `.d.ts` |
| Sass | 2.x（库构建） | 把 `.scss` 编译为 `.css`；`demo/` 侧仍是 1.x，Taro 的 Vite 4 只用 legacy API |
| 微信开发者工具 | 随宿主环境 | Skyline 与 WebView 双端实机验证 |

## 构建与运行

```bash
pnpm install --frozen-lockfile
pnpm run build
pnpm --filter mp-taro-kit-demo build:weapp
pnpm test
pnpm run guard
pnpm pack --dry-run
```

`pnpm run build` 的第一步是 `gen:config --lib`：把 `kit.config.mjs` 算成 `_tokens.scss` / `_keyframes.scss` 与 `*.generated.ts`，再清空重建 `dist/`，做 TS 双遍编译、Sass 编译，并把生成器 CLI、纯函数依赖、默认表与 Taro 插件复制进发布产物；同一次构建还会跑 `--demo-assets` 刷新演示站专用的 `kit-config.generated.ts` / `kit-swatches.generated.scss`。主题另出注入变体 `dist/theme/*.rpx.css`（`scripts/lib/css-units.mjs` 的 `pxToRpx` 1:1 换算，注释 / 引号串 / `url()` 不动），供插件拼 `app-origin`；主产物仍写 px，H5 靠它原样保留才会显示，规则见[设计基础](../architecture/design-foundation.md)。演示站的宿主三件套（主题覆盖层 / `theme.json` / 运行时配置）不再落 `demo/src`，由 Taro 插件在 `build:weapp` 时生成。契约见[统一配置](../api/config.md)。

`pnpm test` 走 `scripts/test.mjs` 分层入口：先跑 `scripts/check.mjs` 的包清单自检（其中对 `--lib` / `--host` / `--demo-assets` 各跑一次 `gen:config --check`：独立重算期望、输入指纹与变异测试；并把构建输入集的源码内容指纹与 `dist/.source-manifest.json` 比对，任一输入漂移或清单缺失就直接失败——测试读的是 `dist/`，旧产物只会给出假绿；判定与 mtime 无关），再按「轻量并发 2 → 重型串行 1」跑全部 `tests/*.test.mjs`，最后对 demo 执行 `tsc --noEmit`；其中 `tests/card-cell-composition.test.mjs` 专测 Card / Cell 的顶层块插线、数组与 `Fragment` 摊平，以及 `--mptk-block-*` 变量收敛。`pnpm run guard` 走 `--release`，追加校验 `dist/` 非空、`http/cache` 三件套（ESM / CJS / 类型）与统一配置 / 插件发布产物齐全。演示站构建消费同一个 `dist/`，必须排在 `build` 之后；又因 `tests/demo-settings.test.mjs` 读 `demo/dist/common.js` 做产物断言、而 `demo/dist/` 不入库，构建还必须排在 `test` 之前，否则干净环境（含 CI）必然失败。演示站的 `taro build` 由 `plugins: ['mp-taro-kit/plugin']` 自动触发宿主三件套，不需要额外命令；演示资产 `kit-config.generated.ts` / `kit-swatches.generated.scss` 由 `pnpm run build` 的 `--demo-assets` 生成，所以库构建必须排在演示站构建之前。

`UPDATE_GOLDEN=1 node --test tests/config-golden.test.mjs` 只用于重铺 golden 基线：该分支写完 fixture 后提前返回，跳过逐字节一致与注册表计数这两条断言，其余断言仍会执行，**不能把它当正式验证**。正式验证必须不带该环境变量重跑，并用 `git diff` 复核 golden 变化。

## 测试

真实渲染分两套：`tests/render.test.mjs` 用 `react-dom/server` 做 SSR 断言；`tests/render-hooks.test.mjs` 用 `jsdom` + `react-dom/client` + `act` 跑 effect / 卸载清理 / Taro 页面 hook 回调。`jsdom` 只进 root `devDependencies`，不进发布产物；两份文件各自安装自己的 Taro 桩，分开运行避免全局 DOM 与桩状态互相污染。

| 文件 | 覆盖 |
|---|---|
| `tests/app.test.mjs` | `app` 出口边界、`createKitApp` 指纹 guard 与按需宿主、生成配置先于统一配置读取、启动装配顺序、KitPage 窗口色重刷、页面身份与宿主 scope（首帧身份固定，拿不到不重读执行上下文、不做无效重试）、取消失效（`linkAbort`：中止即取消、任务结束摘监听、已中止立即取消） |
| `tests/app-integrations.test.mjs` | 可选集成契约与 app 装配语义：`KIT_INTEGRATION` 跨副本品牌、`defineKitIntegration` / `collectIntegrations` 校验 / 排序 / 重名、`fingerprintValue` 对象键排序与 Date / RegExp / Map / Set / BigInt / Symbol / NaN / 循环 / undefined 稳定序列化、`runIntegrationPhase` 四相位与 replay、createKitApp 参数校验 / 相位顺序 / 缺席 cleanup / 抛错不提交指纹，以及 `withHttp` / `withShare` / `withNavBar` / `withBehaviors` / `withSecondFloor` / `onLifecycleStop` 的运行时重放与清理 |
| `tests/exports-shape.test.mjs` | 17 个运行时出口的表驱动形态门禁：直接 import dist 校验默认对象成员集合精确匹配、顶层具名只允许 hook / 组件 / Host / 适配器 / 六个集成 builder 例外 |
| `tests/build-gate.test.mjs` | 产物过期门禁：清单 v2 同时记录源码与产物 sha256，源码漂移、产物被改、新增删除输入都要拦，mtime 变化但内容不变不误报；`check.mjs` 双指纹接线与缓存模块 CJS / 类型出口也有断言 |
| `tests/card-cell-composition.test.mjs` | Card 顶层块之间的线、数组 / `Fragment` 摊平、CellGroup 相邻行插线、`--mptk-block-*` 通用变量收敛 |
| `tests/card.test.mjs` | Card 组件级出口 / 样式、形态、颜色、点击与等待态、CardContent 细路径 |
| `tests/config-golden.test.mjs` | 9 个生成物与 golden 逐字节一致、产物入口分层（宿主恰好 3 份 / 演示资产恰好 2 份）、公共名注册表计数、变异敏感性、`var(--mptk-*)` 可溯源、派生字色对比度、色相四档派生方向、Switch 五档比例、旧九组形状拒绝 |
| `tests/controls.test.mjs` | Button / Switch / Segmented / Tag 高度刻度、品牌色明暗 WCAG、WXSS 层叠与 Spinner 跟随字色 |
| `tests/countdown.test.mjs` | 倒计时：`splitCountdown` / `resolveCountdownTarget` 纯函数、`duration` 型（初始完整时长、`autoStart`、`start` / `pause` / 继续 / `reset`）、`targetAt` 型每秒重算与到 0 停表、`onTick` / `onEnd` 触发口径、无输入与已过目标恒 0、卸载清理定时器、输入变更重建 |
| `tests/frequency.test.mjs` | 通用频控底座：默认 `maxCount`、`tryAcquire` 计次与并发 `busy` 互斥、rolling / calendar-day 冷却（自然零点、`days`、`tzOffsetMinutes`）、`windowLimit` + `maxCount` 组合、版本重置与覆盖不增废键、`userKey` 隔离、session 跨实例共享与复位清空、always 零存储、`markCompleted` / `markDismissed` 与停止开关、自定义异步 store 与钩子、`defaults` / `policies` / `handle` / 单次覆盖优先级、脏数据与存储失败兜底、`reset`、key 校验与 `storageKey` / prefix 解析 |
| `tests/css-units.test.mjs` | 注入层单位链：`pxToRpx` 1:1 且幂等、注释 / 引号串 / `url()` / 属性名 / 大写 `PX` 不动；`dist/theme/*.rpx.css` 等于主产物换算且无残留 px；插件守卫对 px 报错；`app-origin` 最终形态全 rpx |
| `tests/core.test.mjs` | 注入校验；`weapp.call` / `callSync` 四类调用形态（同步值、Promise、同步抛、reject）、失败归一 `ResultError`（`kind: 'native'`、`message` 优先级、`cause` 原样保留）、方法名不存在与 `undefined` 的落点、`name` / 位置参数原样透传、缺 `invoke` 抛错、`callSync` 命中 rejecting thenable 不留未处理拒绝；`callOn` / `callOnSync` 的回调与 Promise 两态、this 绑定、options 不被改写、原型链边界（`toString` / `bind` / `constructor` / `__proto__` 不算方法）、取值器抛错落 `success:false`；`resolveTaroMethod` 只认自有函数；`NativeMethods` 类型映射两态探针（未声明时 `data` 是 `unknown`、`declare module` 后自动推断、聚合出口引入同样生效，并用反证确认探针不是空转）；高层 router 走 `router.to` / 内部 `url.js` 的 `buildUrl` 序列化，平台异常归 `platform` |
| `tests/core-http.test.mjs` | `createHttp` 内核：baseURL / query / 鉴权与 header 合并、超时与网络失败、成功直出数据、拦截器短路、`beforeRequest` / `beforeSend` 分层（首发与过期重发各执行一次、鉴权后读最终头、缓存命中与去重合并方不执行）、`bearerAuth`（`header` / `scheme` / 空 token / CR-LF-NUL 拒绝）、过期处理（`refreshOnExpired` 默认 `true`、`retryOnExpired` 白名单与上传禁传、只刷新不重发、刷新失败与同凭证判定、`onExhausted` 一轮一次与复位条件、重发后再判）、`upload` 复用鉴权 / hooks / 计数且不继承请求超时、取消与 JSON / text 解析；请求缓存：`cacheFor` 不传不缓存、`true` 用实例 `defaultCacheFor`、数字指定、`0` 非法、写入时 TTL 归属、`force` 跳读仍回写（本次数字或实例默认）、`invalidates` 与 `invalidateCache` 前缀失效、换 token 身份隔离、hook 易变头不进键、命中不重跑 `onResponse` 与 `beforeSend`、LRU 上限、飞行中失效不回填；平台缓存透传 `enableCache`（weapp / tt）与并发去重（GET / HEAD 在飞只发一次、口径不同不合并、settle 后重发、单次 / 实例 / 配置三级覆盖）、按发送序与 URL 前缀裁决回写（断言经 Result 解包到 HttpError cause） |
| `tests/http-result.test.mjs` | `createHttp` 返回 `Result` 契约：2xx 成功返回 `success: true` 与 `data`、HTTP 非 2xx 映射 `kind:'http'` / `code` / `detail` / `cause`、网络与超时 `kind` 且不写 `code: 0`、取消归一 `cancelled`、鉴权失败 `auth` 与状态码及 `cause.reason`（`token-expired` / `token-refreshed` / `refresh-failed` / `still-expired`）、hook 抛 `HttpError` 原样保留 `kind` / `message` / `data`、参数非法 `TypeError` 原样抛出、`upload` 同口径、`invalidateCache` 透传 |
| `tests/router.test.mjs` | 五跳转派发、查重与 `force`、参数信道与消费、守卫槽位与 `meta`、守卫注销函数（只摘自己那份）、高层导航统一返回 `Result<RouteOutcome>`（成功 `data`、五类失败分类、`RouteResult.error` 归一）、回退 `to` 回填、页面栈治理与 `router.extend`；导航状态机（同票并发丢弃、守卫阶段最新胜出、发送阶段在飞丢弃、守卫链 10 层上限、未 configure 不占票）、守卫内导航取代与后置 `afterEach` 仍可导航、`redirect-return` 协议、取消哨兵幂等与复位取消在飞票；`switchTab` 带参按路径暂存、首次 `load` 与已加载页下次 `show` 整份替换 `ctx.params`、路径隔离、失败 / 空参清理、`router.navigate` 与 `router.switchTab` 带参 |
| `tests/http-registry.test.mjs` | 应用级命名实例：出口只有默认门面对象、没有顶层散函数或默认实例，未配名报错列可用名、按名取用与请求 / 上传 / 进度 / 失效、各实例去重 / 鉴权 / 缓存隔离、失效只清目标、原子替换与非法 options / 容器保留旧表、旧实例在飞不污染新表、跨副本共享、复位清空、`baseURL` 非字符串 TypeError |
| `tests/http-registry-app.test.mjs` | `createKitApp` 顶层 `http` 的运行语义（Taro / React 桩）：独立指纹（同配置与主题变化不重建、http 变化整体重建、不传不碰注册表）、`startup.init` 里即可按名取用 |
| `tests/share.test.mjs` | 分享配置：总配置不启用页面、默认值函数（点击求值一次、返回 null / 抛错降级、不替页面打开分享）、平台默认与当前页 URL、字段继承与 `false` 回平台默认、`params` 跨层合并（同名覆盖、`undefined` / `null` 单键删除、`params: false` 截断、`paramsReplace` 整层替换、trigger 层参与）、`transform` 后置改写（`meta` 透传、自定义字段、异常 / 空返回降级、组件 trigger）、`triggers` 按钮归属与组件隔离、点击时求值、按页隔离与 token 回收、公开出口求值与自定义接入（`dispatchShare` / `hasPageShare` / `createShareHandler`）、`usePageShare` 桥接与唯一 hook、插件按页面声明注入 |
| `tests/behaviors.test.mjs` | 业务行为：单套/多套、默认调度三种条目写法与默认调度、页面覆盖对象浅合并、调度数组完整替换、`null` 跳过、`params` 每相位重读、固定 `{ route, params }` 快照与每相位 `context` / `params` 顶层浅冻结、`scope`、`on*` / `after*` 中止、`hide` / `unload` 相位、行为抛错降级、注册校验（多套分组未知字段拒绝、单套拼错钩子名与混用分组名区分、失败原子保留旧表）、配置 / `methods` / 调度条目 / 默认参数浅拷贝冻结、无 `methods` 分组为 `undefined` 与复位、`createKitApp` 接线 |
| `tests/lifecycle-stop.test.mjs` | 生命周期停止：load / ready / show 三处停止、行为 `on*` 内停止、页面回调与全局回调时序及 `false` 覆盖、回调抛错降级、回调内卸载、组件卸载停行为执行器与复挂恢复、组件相位串行与模拟卸载复挂门重置、晚挂载跳过已错过相位、停止后 `load()` 保护、`PageScope` 可见状态、组件隔离、loading 清理、停止后卸载不跑卸载相位 |
| `tests/demo-settings-storage.test.mjs` | 设置缓存脏值 / 缺失 / 字符串解析、入口与开关的持久化接线 |
| `tests/demo-settings.test.mjs` | 设置面板四项入口与结构、编译模式真实性、演示站产物文案 |
| `tests/foundations.test.mjs` | 三份主题基础色板、灰阶与色相档位、token 与主题出口一致性、`app.wxss` 纯 `@import` 入口与覆盖层追加顺序 |
| `tests/gate.test.mjs` | 浮层闸门 `decideGate` 唯一判定、嵌套例外合并 |
| `tests/icons-aggregate.test.mjs` | 聚合图标入口覆盖全部对外库、不含演示站自有库 |
| `tests/icons-host.test.mjs` | 宿主 `icons.packs` 注入：形状白名单、重名 / 非法 source / prefix、旧 iconfont 前缀与彩色 / 变体解析、固定字号剥离、拉取与校验报错、`--print` 与插件虚拟模块 / `app-origin` 注入 |
| `tests/icons-registry.test.mjs` | 图标注册表记录自洽、public / demo 边界与产物 |
| `tests/icons.test.mjs` | 图标名解析、基础类前缀与生成物 |
| `tests/kit-config-chain.test.mjs` | 配置真源全量锚点、别名与合并、库 / 宿主 / 演示资产三模式产物、`--check` 三模式门禁与模式互斥、变异敏感性、运行时补丁与宿主入口注入 |
| `tests/layout.test.mjs` | 层级链、Popup / Drawer / NavBar / 浮层几何与定位 |
| `tests/loading-follow-count.test.mjs` | 内置等待 UI：显隐延迟状态机的竞态（默认 120/120，可经 `runtime.loading.showDelay` / `hideDelay` 覆盖；短请求不闪、隐藏窗口内重开不二次闪、token 过期不生效）、产物里的全透明拦截、角标半透明底衬 / 纯白图标与形态圆角、弹珠三下的峰值 / 落地压扁 / 上升与下落速度单调、动画时长与 JS 同源、计数命令不带 UI |
| `tests/overlay-lifecycle.test.mjs` | 覆盖层生命周期、`exiting` / `finish`、scope 交接与快照刷新 |
| `tests/command-host.test.mjs` | 通用命令式弹窗宿主：多页只由发起页认领、hide / 切页不迁移归属也不结算、退场期间保留与 `finish` 清理、宿主卸载兜底、`exclusive` 覆盖与并存、跨副本共享、StrictMode / 晚挂载、无命令不渲染 |
| `tests/render.test.mjs` | React SSR 真实节点：Card / Cell 组合、Popup 关闭按钮、Button 自定义色、Badge 红点尺寸档与 750 稿数字（压角 / 独立两形态）、`createKitApp` 重配、命令宿主归属（含 ImagePopupHost）、KitPage 导航栏默认关与注入几何、NavBar 自动左键（栈深 / tabBar / `isRoot` / `showBack` 三态）、回首页两级解析与注册首页回退、默认 `router.back` / `router.reLaunch` 与回调异常收口 |
| `tests/render-hooks.test.mjs` | `jsdom` + `createRoot` + `act` 真实渲染：KitPage 卸载延迟清本页 loading（不误清别页 / 空 scope）、StrictMode 复挂保留首帧句柄、`useUnload` 同步清本页、两条身份漂移（按首帧实例 / 认领 `pageKey` 清理，不读当前栈顶）；`usePageRoute` onLoad 前空串 / 后本页路由、栈顶漂移不串页、隐藏页子组件走 `PageKeyContext`、无 `<KitPage>` 按栈顶兜底；KitPage 自动驱动 behaviors（不调 hook 也跑单套 / 默认调度、`hide` / `unload` 相位、同页多个 KitPage 只驱动一次、与 `usePageLifecycle` 共存不重复、`behaviors: null` 跳过、子组件拿所属页面路由上下文）；多 `usePageLifecycle` 去重告警、KitPage 存活期卸载最后驱动延迟收口、晚挂载跳过与 Taro 真实顺序 `onLoad → onShow → onReady`、隐藏页临时身份共享核心且不覆盖主作用域、同路由多实例临时 key 不碰撞、隐藏页顶层多驱动回前台 show 合并只跑一次且临时作用域别名随卸载撤销、handover 窗口内不执行旧 hook、整页卸载保留 hook `onUnload`、隐藏 / 可见页晚挂子组件 `onShow`；behaviors 直接修改 `ctx.params` 与传 `ctx` 给 helper、页面 / 组件生命周期钩子统一收 `ctx`（页面可写、组件只读）、属性赋值推荐写法、`usePageParams` 跟随 `onShow` 后续修改、直接写入危险键拦截、`usePageLifecycle` 返回值引用跨渲染稳定；隐藏页合并迁移属性赋值 `onShow`、重复 hook 非首个属性赋值忽略并告警；`PageScope` 可见性订阅与同拍乱序守卫、`usePageLoad` 启动门 / StrictMode / 多实例 / 不抢 owner、`useVisibleEffect` 与 `useVisibleUpdateEffect` 共用调度器（首次语义、隐藏 pending 合并、show 补执行、单飞尾随、失败保留 pending、`enabled`、晚挂载与页面停止）、初始 scope 带 key、同拍乱序 show→hide、`VisibilityProvider` 组件级可见性、Popup 退场集成与 AbortSignal |
| `tests/kit-page-scroll.test.mjs` | `KitPage` 内置滚动壳与下拉刷新：`runtime.kitPage` 默认值 / 校验 / 形状白名单 / 生成表同源、纯状态机（单一 triggered 闸门、防重入与 runId 竞态、restore/abort 返回值、成功与失败复位、阈值与位移上限工具）、真实 DOM 挂载的结构与有/无导航栏、触底转发、`pullDownRefresh` 三档样式与自定义指示器、稳定 overlay 容器、嵌套 ScrollView 拦截、`scroll={false}` 兼容与回顶只读回执、插件 `disableScroll` 自动注入、内置样式与演示站产物契约；第二/三/四轮审查回归：WXML slot 产物、测量 px 兜底、安全区 padding 计入内容盒、onWindowResize 注册与清理及内联 header 不重绑、onRefresh 异常收口、指示器子树隔离与 settle 同批复位、低于阈值 abort/restore 复位与在飞重复 refresh 忽略、页面级非法数值回落、缺 dy 保护、子包/深层路径 disableScroll、scroll={false} 与 maxDistance 告警；`secondFloor.hideNavBar` 开关顶部区几何、`activeSnap` / `overlay.top` / 预览承载台顶边、统一 `320ms` 开合倒带、`full` 展开高度按开关适配与内层滚动、`panel` 遮罩点击关闭、内层滚动区与一楼遮罩上滑关闭、`closeText` 2xs 字号及 `KitPageSecondFloorState` 只读字段 |
| `tests/runtime.test.mjs` | thenable 判定、跨副本单例、覆盖层栈、loading 句柄、配置契约与页面身份 provider（内部 `utils/page-route`） |
| `tests/spinner.test.mjs` | 自绘 Spinner、禁止图标字体转圈、关键帧不写 `var()` |
| `tests/startup.test.mjs` | 应用启动：`startStartup` 在宿主、身份 / 路由 / 共享槽、四相位集成、指纹提交、停止回调全部装配之后最后调用（严格递增顺序断言）、`init` 先于 `background`、background 不阻塞页面且失败只记日志、页面三相位挂在 APP init 之后、跨副本只跑一轮、init 失败回收空 scope 的无页面归属 loading 且不误清页面句柄 |
| `tests/storage.test.mjs` | 存储底座：命名空间与前缀域隔离（同 namespace 不同 prefix 互不误删）、TTL 信封与非法 TTL、Result 四态、批量读写单条失败、编码抛错折成 Result、不可序列化值报 `encode`、driver 晚注册与显式 driver 不被覆盖、Date 标记不吞普通对象、批量平台失败保留单条错误码、批量读取单条非法 key 隔离、邻域键不被 `keys`/`clear` 认领、`__proto__` 自有键往返不丢字段、公开出口不带测试钩子 |
| `tests/store.test.mjs` | store 底座：id 隔离 / 跨副本同实例、同 id 配置冲突抛错、同值不通知与引用稳定（含外部 setState、函数 updater、immer）、selector 精准订阅、persist migrate / adapter / 读失败告警与 `onRehydrateStorage`、命中共享注册表时不要求本副本有存储、React / Taro 零依赖 |
| `tests/store-react.test.mjs` | store React 绑定：产物桥接与类型不泄漏 zustand；defineKitStore bound hook 读值 / 同 id 复用注册表 / store 方法与 persist 描述符挂载；useKitStore selector 读值 |
| `tests/testing.test.mjs` | 统一复位入口 `resetKitForTests()`：清掉持有旧 store 的单例、消除 split-brain、配置槽与登录窗挂起 Promise、全局序列不归零 |
| `tests/motion.test.mjs` | A 类 Worklet 原生桥：清单与 8 种官方手势覆盖、Taro `base.wxml` 模板落地、`compileWorklet` 幂等补齐、`babelSetting.ignore` 增量合并与不忽略 `mptk-native/`、按需 emit 与 `app.json#usingComponents`、原生 `motion-core.js` / React 侧数学正反对称、WebView 与 Worklet 双路同名同载荷事件、顶部固定区 `header` 槽 / 属性与安全 `Easing` 兜底 |
| `tests/text.test.mjs` | 内联文本：`Text` 原生 `text` 节点与 `size` 成对档位双端同构、`Span` 按 `Taro.getRenderer()` 分流 Skyline `span` / WebView `inline view`、样式与 `./text` 出口、演示站示例登记 |
| `tests/theme.test.mjs` | 主题三选一、运行时切换只覆盖颜色键、安全区状态 |
| `tests/tree-shaking.test.mjs` | 按平台解析 esbuild、细粒度出口不串入（含 js-utils 的 delay / result / dayjs 各自独立转发）、存在性断言查实现特征而非模板标识符（`function ...` / 专属类名）、app 默认入口只带 core 且各集成 builder 各自按需带入互不串入、无静默 skip |
| `tests/ui.test.mjs` | 挂载契约、命令式 API（含 showImagePopup / hideImagePopup）、ESM / CJS 双端、组件 `.d.ts` 真类型零诊断、样式不硬编码颜色、组件级出口与 Cell 状态机、跨组件整体装配边界与样式链、演示站菜单与示例渲染分支、演示站不渲染代码、演示外壳不制造第二档缩进 |

断言全部读取 `dist/` 产物、`kit.config.mjs` 与 `demo/` 源码，期望值取自配置而非写死默认值，无外部服务依赖。

### 测试分层与共享辅助

`scripts/test.mjs` 是唯一测试入口，保持全量门禁覆盖不变，同时把重型用例隔离开来，避免多个高 RSS 探针并发把开发机打进 swap：

| 命令 | 范围 | 用途 |
|---|---|---|
| `pnpm test` | `check` → 轻量（并发 2）→ 重型（串行 1）→ demo `tsc --noEmit` | 完整门禁 |
| `pnpm run test:fast` | 仅轻量单测 | 改单模块时的秒级反馈 |
| `pnpm run test:heavy` | 仅重型单测（TS 真类型探针 / jsdom 真挂载 / esbuild 打包 / CLI 端到端 / Toast 计时） | 定向复测重型段 |
| `node scripts/test.mjs --only <子串>` | 文件名命中的单测 | 单点复现 |

共享辅助收口重复开销：`tests/register-css.mjs` 用 Node 24 同步 `registerHooks`（`tests/css-loader.mjs` 先走 `nextResolve` 再拦截 `.css`，不额外起 loader worker 线程）；`tests/helpers/typecheck.mjs` 共享 tsconfig 解析与不可变 `.d.ts` 的 `SourceFile` 缓存、每个探针独立 Program 防 `declare module` 串味；`tests/helpers/catalog.mjs` 按源码缓存 `demo/src/catalog.ts` 的转译与求值；`tests/tree-shaking.test.mjs` 用 esbuild 常驻 JS API `build()` 替代逐次 CLI 冷启；`tests/motion.test.mjs` 用 `vm.Script` 做进程内语法校验；`tests/countdown.test.mjs` 用 `mock.timers` 假时钟替代真实壁钟等待；`tests/helpers/dom.mjs` 的 `assertAbsent(container, selector)` 只把布尔值交给断言，避免失败时 `node:assert` 递归 inspect 带 React fiber 环的 jsdom 节点撑爆内存。`tests/app.test.mjs` 的 `current-page.ts` 仅一次转译，保留原地写法。`kit-config-chain.test.mjs` 的 5 组 `spawnSync` 全部断言 CLI 退出码 / stdout / stderr / 输入指纹隔离，属于协议级端到端用例，保留真实子进程。

本仓库自检不覆盖 Skyline 与 WebView 的实机渲染：样式变量的 `page` 挂载、px 单位、简写属性内的 `var()`、跨副本是否出现两份模块实例，都必须在 `demo/` 宿主小程序里单独验证。只通过构建、类型检查与 Node 断言，不等于双端验证通过。

## 约定

- 禁止使用 npm、npx、yarn；锁文件只保留 `pnpm-lock.yaml`，CI 安装必须带 `--frozen-lockfile`。
- 禁止把 `dist/` 提交进仓库；发布包的 `files` 包含 `dist`、`plugin` 与 README——包根 `plugin/index.js` 是 Taro `resolve.sync` 的物理入口，不能删。
- 新增能力域出口时，必须同步 `package.json#exports`、`scripts/check.mjs` 的必需出口清单与 `dist/` 产物；JS 出口具备 `types` / `import` / `require` 三条件，CSS 副作用出口也要有 `types` 条件指向同目录空模块声明，保证 TypeScript 7 下可直接 import。
- 单位不许两头各写一份：`dist/` 主产物写 750 稿 px（交给宿主 pxtransform，H5 靠它原样保留），只有绕过 pxtransform 的注入层写 rpx，换算统一走 `scripts/lib/css-units.mjs`。`scripts/check.mjs` 核对注入变体与主产物同源且无残留 px，插件另有一道运行时守卫。
- 构建遇到任一 TypeScript 错误即中止，不得绕过 `noEmitOnError`。
- 发版只由 `v*` tag 触发 CI；普通 push 不发版。
- 文档只建在 `docs/` 下，按固定槽位组织；`docs/` 只维护设计、契约与工程约定，控件的使用方法由 `demo/` 小程序演示站承载，`docs/` 只给出指向。

## 更新日志

- 2026-11-07 22:38:05：新建
- 2026-11-07 22:40:05：填实构建命令、自检覆盖与工程约定
- 2026-11-08 01:32:55：构建顺序补演示站 build:weapp 及其依赖 dist 的说明
- 2026-11-11 22:16:11：自检覆盖补 Cell 断言，总数改为 44
- 2026-11-11 22:30:25：断言总数 45，补演示站不渲染代码
- 2026-11-14 23:43:34：补 gen:config 构建前置、配置链回归测试与门禁顺序
- 2026-11-15 00:40:41：构建说明补 _keyframes.scss 与 kit-swatches.generated.scss
- 2026-11-27 18:01:57：门禁顺序修正：演示站构建前移到 test 之前，补设置与持久化测试覆盖
- 2026-11-29 12:56:00：测试表补 card-cell-composition 与演示外壳防回归断言
- 2026-12-04：`tests/store.test.mjs` 覆盖列补 persist 读失败告警与 `onRehydrateStorage`；补 `tests/core-http.test.mjs` 与 `tests/router.test.mjs` 两行（此前表里漏登）；`core.test.mjs` 覆盖描述改为位置参数与类型探针口径
- 2026-11-30：测试表补齐全部 26 个测试文件，新增运行时补丁与双向主题嵌套覆盖说明
- 2026-11-30：构建产物清单补 `kit-config.runtime.generated.ts`，测试流程补 demo `tsc --noEmit`
- 2026-12-01：测试表补 store-react 的运行时行为断言（bound hook 读值、同 id 复用、persist 描述符迁移、selector 读值）
- 2026-12-01：测试表补 `tests/storage.test.mjs`；新增页面前缀域隔离、非法 TTL、批量单条失败、编码抛错折 Result、LoadingHost 组件层归属等断言
- 2026-12-01：补 storage 与宿主身份回归：不可序列化值报 `encode`、driver 晚注册、Date 标记单键、批量失败保留精确错误码、三件宿主身份口径与 `ToastHost` 兜底认领边界
- 2026-12-04 16:05:09：删 tests/utils.test.mjs 说明
- 2026-12-07 22:40:08：测试清单补 config-golden（生成物 golden、派生与形状拒绝）
- 2026-12-08 11:36:11：区分 UPDATE_GOLDEN 重铺与正式验证
- 2026-12-08 11:54:15：golden 正式验证口径改为 13/13 并说明重铺模式
- 2026-12-17 23:10:00：测试表补 `tests/countdown.test.mjs`（倒计时纯函数与 hook 行为）
- 2026-12-08 12:25:07：工具链版本改为 TS 7 CLI 加 TS6 API，CSS 出口也要求 types 条件
- 2026-12-08：自检新增 `src/` 与 `dist/` 修改时间比对（源码新于产物直接失败，防止测试跑旧产物）；补 `callOn` / `onExhausted` / `upload` 与取消接线的测试覆盖登记
- 2026-12-09：产物新鲜度改为源码内容指纹清单（mtime 函数保留兼容）；`core-http` 覆盖补 enableCache / 并发去重与缓存回写裁决
- 2026-12-09 21:25:49：构建门禁清单升级为源码与产物双指纹，并补接线与出口检查
- 2026-12-09 22:37:00：构建与自检顺序补 demo-assets 入口及三模式 check
- 2026-12-09 22:45:32：测试表补三模式产物门禁，去掉 golden 固定计数口径
- 2026-12-10 11:57:08：foundations 断言同步：app.wxss 纯 @import 入口与覆盖层追加顺序
- 2026-12-11：测试表补 KitPage 导航栏装配与跨组件整体装配边界断言
- 2026-12-12 02:50:08：`render.test.mjs` 覆盖描述补 NavBar 自动左键、回首页解析与默认动作
- 2026-12-14：测试表补 `startup.test.mjs`（启动门、后台槽不阻塞、页面三相位）；启动门落内部 `src/app/startup.ts`，页面相位由 `kit-page` 的生命周期 hook 承担
- 2026-12-14 17:47:58：测试表命名同步为应用启动
- 2026-12-14 23:05:11：startup.test.mjs 的相位起点写清 APP init
- 2026-12-15 11:48:07：测试表补 tests/share.test.mjs 分享配置回归覆盖
- 2026-12-15 18:07:23：测试表补 tests/behaviors.test.mjs
- 2026-12-15 23:30:00：测试表补 tests/lifecycle-stop.test.mjs（停止相位、回调时序、组件隔离）
- 2026-12-16 15:34:58：构建链补注入 rpx 变体、测试清单补 css-units、约定补单位单一真源
- 2026-12-16 19:20:00：测试覆盖补守卫注销函数、分享默认值函数与 `usePageShare` 桥接
- 2026-12-16：页面与组件生命周期改为函数底座后，测试表按 `usePageLifecycle` / `useComponentLifecycle` 的口径描述相位与停止覆盖
- 2026-12-17：测试表补 `tests/http-registry.test.mjs`（应用级命名实例注册表）与 `tests/http-registry-app.test.mjs`（createKitApp http 独立指纹运行语义）两行
- 2026-12-18：测试表补 `tests/http-result.test.mjs`（createHttp 返回 Result 契约），core-http 行注明经 Result 解包断言，tree-shaking 行补 result 子路径断言
- 2026-12-17：新增 `tests/render-hooks.test.mjs`（jsdom + createRoot + act 真渲染），SSR 与 DOM 测试分开；jsdom 仅 devDependency
- 2026-12-17：router 覆盖行补 B8 导航状态机、守卫内导航取代、10 层上限与低层统一接入等回归用例
- 2026-12-17：build-gate 覆盖行删已移除的 mtime 旧函数兼容口径，只留内容指纹断言
- 2026-12-17 22:40:27：测试表补 share 公开出口与组件卸载停行为执行器覆盖
- 2026-12-18：环境表同步依赖升级：Sass 2.x（demo 仍 1.x）、TypeScript 7.1.x
- 2026-12-18：CI 工具链升级：checkout@v7 / pnpm-action-setup@v6 / setup-node@v7，pnpm 固定 12.29.0
- 2026-12-18：测试表同步底座 Result 改造：core 行补 weapp ResultError 归一与低层导航 Result，router 行补 `Result<RouteOutcome>` 与五类失败分类
- 2026-12-19 23:47:34：测试覆盖行补图片弹窗命令与宿主
- 2026-12-20 21:58:01：测试表同步 behaviors 默认调度/覆盖/相位/路由上下文与 render-hooks 自动驱动覆盖
- 2026-12-20 22:37:54：测试表同步：params 冻结、分组未知字段校验、多 KitPage 去重与卸载接管、首帧身份不重试
- 2026-12-21 01:03:10：测试表同步：behaviors 注册原子/冻结/错误分类，lifecycle-stop 组件串行/晚挂载/停止保护，render-hooks 多 hook 去重/隐藏页共享核心/handover 窗口，app 与 startup 装配顺序断言
- 2026-12-21 12:00:00：测试表同步：render-hooks 补同路由多实例临时 key 不碰撞、隐藏页顶层多驱动回前台合并只跑一次与临时作用域别名回收；startup 补 init 失败回收空 scope loading 且不误清页面句柄
- 2026-12-21 21:10:34：测试表同步：render-hooks 补 behaviors 参数补丁 undefined 删除键、usePageParams 无 context 首帧纠正与 usePageLifecycle 引用稳定覆盖
- 2026-12-21 21:30:51：测试表同步：隐藏页合并属性赋值、重复 hook 非首个属性赋值、usePageParams 无 context 首帧、参数补丁危险键
- 2026-12-21 22:55:18：测试表同步：behaviors 直接修改 ctx.params / helper 传引用、页面与组件钩子统一收 ctx、组件只读边界、usePageParams 跟随后续相位修改、直接写入危险键
- 2026-12-22：测试表同步：share 补 `params` 跨层合并 / `paramsReplace` / `transform` 后置钩子覆盖；router 补 `switchTab` 带参暂存、首次 load 与已加载页 show 整份替换、路径隔离、失败 / 空参清理、`navigate` 与低层带参覆盖
- 2026-12-22：测试表 share 覆盖补 `meta` 透传到 `transform` 的用例
- 2026-12-23 12:46:54：测试表同步高层导航覆盖面
- 2026-12-23 13:30:00：测试表同步集成契约与出口形态门禁：新增 app-integrations / exports-shape 行，behaviors 与 render-hooks 改称默认调度，startup 补四相位严格顺序，tree-shaking 补实现特征与 withXxx 摇树口径
- 2026-12-23 15:36:07：同步 pnpm test 中 guard 的校验口径：dist 非空、http/cache 三件套与统一配置/插件发布产物
- 2026-12-24 09:56:38：测试分布同步 beforeSend、新过期策略与 reason 覆盖
- 2026-12-24 23:56:43：测试表同步 PageScope 可见性订阅与三个新 Hook 的覆盖
- 2026-12-25 09:09:35：测试表同步第二轮初始 scope、乱序 show、Provider、Popup 与 AbortSignal 覆盖
- 2026-12-25 16:15:50：测试表补 tests/command-host.test.mjs 覆盖范围
- 2026-12-26 10:48:41：测试表补 tests/kit-page-scroll.test.mjs 覆盖范围
- 2026-12-26 11:20:18：测试表补第二轮审查 9 项回归覆盖
- 2026-12-26 11:55:00：测试表补第三轮审查（安全区 padding、单一状态源、settle 复位、resize 重算）
- 2026-12-26 12:30:00：测试表补第四轮审查（isInFlight 门控、非法数值回落、内联 header 不重绑）
- 2026-12-27：测试表补 `tests/icons-host.test.mjs`（宿主自定义图标库注入）
- 2026-12-27：测试表补 `tests/text.test.mjs`（Text / Span 双端渲染结构与 4xs 档位）
- 2026-12-28 22:23:27：测试表补 Badge 红点尺寸渲染覆盖
- 2026-12-29：测试表补 `tests/motion.test.mjs`（A 类 Worklet 原生桥与四原语回归）
- 2026-12-30：测试表同步 `motion.test.mjs` 顶部区属性 / `header` 槽 / 安全 Easing 兜底，`kit-page-scroll.test.mjs` 补 `secondFloor.hideNavBar` 几何、倒带、高度适配与遮罩点击覆盖
- 2026-12-30 20:35:20：测试表补 `tests/frequency.test.mjs`，exports-shape 运行时出口数同步 17
- 2026-12-30：测试体系根因治理：分层入口 `scripts/test.mjs` 与 `test:fast` / `test:heavy` / `--only`；同步 `registerHooks` CSS 钩子；共享 `typecheck.mjs` / `catalog.mjs`；esbuild 常驻 JS API、`vm.Script` 与倒计时假时钟
- 2026-12-31：测试口径同步 `withSecondFloor`、下拉刷新 / 二楼全量槽位（三层合并、背景渐变、圆角补底、关闭按钮、`onStateChange`、`switchRange`）与配置链校验覆盖
- 2026-12-31：测试表 `motion.test.mjs` 补 `babelSetting.ignore` 增量合并与不忽略 `mptk-native/` 回归覆盖
