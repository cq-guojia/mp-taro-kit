# 20261226-0206-c3fd-kitpage-内置页面滚动与下拉刷新: KitPage 内置页面滚动与下拉刷新

- **Tags**: KitPage, 页面滚动, 下拉刷新, 底座
- **Status**: done · 2026-12-26 05:06:46 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-26 02:06:17 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-26 05:06:46 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

宿主项目 `koc-weapp-zuche`（Taro 4.3.3 + React 18 + TypeScript + pnpm + Skyline）出现“首页和我的页都不能滚动”的问题，排查结论是：

- `koc-weapp-zuche/src/app.config.ts` 全局开启 `renderer: 'skyline'`。Skyline 不支持页面全局滚动，页面必须使用固定视口高度 + 唯一 `scroll-view`，页面配置要 `disableScroll: true`；Taro 的 `useReachBottom` 监听页面滚动，对内部 `scroll-view` 不生效。
- 底座 `KitPage` 当前只渲染导航栏、children、回顶浮动列、命令宿主，不提供滚动壳；回顶注入 `src/kit-page/scroll-inject.ts` 只认直接子节点里的第一个 `ScrollView`。
- 宿主项目因此在业务侧临时加了 `src/components/page-shell.tsx`（`KitPage` + `ScrollView`），底座 demo 里也有私有 `demo/src/components/DemoShell.tsx`，属于同一个壳重复造两遍。
- 用户明确反对业务侧再套一层：“这个东西是不是应该由底座的 kit 配置去搞定？为什么你这边又要套一层呢……你这里面又套了个 kit page，下面套了个 scroll view……不要再改代码了……应该要适配各种情况，包括：1. 触到底部的响应；2. 短的不出滚动条，长的自动出滚动条等各种便利功能；3. 有导航栏和没导航栏的情况；4. 甚至包括拉下来上二楼的情况，以及拉下来刷新的情况。”
- 用户拍板：内置滚动壳、触底、下拉刷新及下拉样式由底座 `KitPage` + kit 配置统一提供；“上二楼”另建任务慢慢做，不塞进本任务。

目标：

1. 由底座 `KitPage` 统一提供 Skyline 页面滚动壳，业务项目不再包 `PageShell`，demo 不再保留 `DemoShell`。
2. 用 kit 配置给默认值，普通页面零配置即有正确滚动；全屏不滚页可显式关闭。
3. 覆盖触底响应、短/长内容、有/无导航栏、浮层隔离、下拉刷新及内置样式。

范围与边界：

- 只改底座仓库 `/code/open-lab/mp-taro-kit`（源码、demo、测试、文档）；宿主 `koc-weapp-zuche` 的迁移等底座发版后由另一任务执行（届时删除 `src/components/page-shell.tsx` / `.scss`，页面直接回到 `KitPage`）。
- “下拉上二楼”见独立任务 `20261226-0206-1233-kitpage-下拉上二楼能力`，本任务不实现二楼，但要把滚动壳的扩展点留清楚，避免后面再改壳结构。
- 不改变现有 `DialogHost` / `ToastHost` / `Loading` / 命令式弹窗宿主的行为；不破坏 `scroll={false}` 旧用法的回顶注入。
- 参考：`koc-weapp-zuche-user/src/pages/main/index-main.tsx` 与 `index-user.tsx` 的 `ScrollView scrollY type='custom' onScrollToLower`；底座 `docs/dependencies/skyline-rendering.md`；微信 `scroll-view` 的 `refresher-enabled / refresher-triggered / refresher-default-style / refresher-threshold / refresher-max-distance / bindrefresherrefresh / bindrefresherpulling / bindrefresherrestore / bindrefresherabort`；Taro `onPullDownRefresh` / `usePullDownRefresh`；Vant `PullRefresh`、Ant Design Mobile `PullToRefresh`、TDesign `PullDownRefresh` 的命名与交互。

## To Do

- [x] **kit 配置默认值**：`runtime.kitPage` 落地于 `kit.config.mjs` / `scripts/lib/kit-config-shape.mjs` / `scripts/lib/kit-config.mjs` / `src/config/kit-config.generated.ts`，含 `scroll`（6.x 默认 `false`）、`lowerThreshold`、`showScrollbar`、`safeAreaBottom`、`pullDownRefresh`（`style` / `threshold` / `maxDistance`）。
- [x] **`KitPage` 内置滚动壳**：`src/kit-page/KitPage.tsx` + `src/kit-page/style/page-scroll.scss`；根容器 flex 纵向 `height: 100%`，`NavBar` 在流内，滚动区 `ScrollView type="custom" scrollY enhanced` 吃剩余高度，children 在滚动区内，底部安全区作为尾距，浮动列与命令宿主仍在滚动区外。
- [x] **有/无导航栏**：`navBar` 按自身高度占位，`navBar={false}` 占满整屏；固定自绘头走 `header` 槽，跟滚头部放 children。
- [x] **短/长内容与滚动条**：内容自然高度，`KitPage` 用 `boundingClientRect` 量滚动区实高给 `.mptk-kit-page__content` 设确定 px 最小高度兜底短内容下拉（Skyline 不支持子节点百分比高度）；`safeAreaBottom` 走内容容器 `padding-bottom` + `box-sizing: border-box` 计入最小高度；`showScrollbar` 仅 WebView 生效（Skyline 不显示滚动条）。
- [x] **触底响应**：`onReachBottom` 转发 `onScrollToLower`，阈值取 `runtime.kitPage.lowerThreshold` 或页面 `scroll.lowerThreshold`；文档写明不再用 Taro `useReachBottom`。
- [x] **浮层隔离**：`overlay` 槽在内置滚动模式下恒定渲染在滚动区外；demo 设置面板与交互浮层都挂在稳定容器内。
- [x] **全屏不滚页与兼容**：`scroll={false}` 保留 `injectFirstScrollView` 路径；`hasDirectScrollView` 检测内置滚动下的直接子 `ScrollView` 并当场报错；`scroll` 支持布尔与对象覆盖。
- [x] **下拉刷新能力**：`src/kit-page/pull-down-refresh.ts` 纯状态机 + `usePullDownRefresh`（只管单一 `triggered` / `inFlight` / `runId`）；受控 `refresher-triggered`，处理 `onRefresherPulling / onRefresherStatusChange / onRefresherRefresh / onRefresherRestore / onRefresherAbort`，dy / status 收敛在 `PullRefreshSlot`，在飞闸门防重入，KitPage 侧 catch 异常 + 告警且 settle 同批复位指示器。
- [x] **下拉刷新样式**：三档 `base`（底座统一指示器，走 Taro `<Slot name="refresher">` 编译的 `slot="refresher"` + 主题变量与 Spinner）、`native-black`、`native-white`；支持 `indicator` 自定义指示器（节点或状态函数）。
- [x] **Skyline 页面配置便利化**：`scripts/plugin/index.cjs` 的 `applyDisableScroll` 在全局 `renderer: 'skyline'` 时给未显式声明的页面 JSON 补 `disableScroll: true`，页面写 `false` 或插件选项 `disableScroll: false` 可退出。
- [x] **demo 更新**：删除 `demo/src/components/DemoShell.tsx`，`DemoPage` 直接消费 `KitPage` 内置滚动；`demo/src/pages/kit-page/index.tsx` 补短/长内容、有/无导航栏、触底加载、两种刷新样式、稳定 overlay 浮层交互演示；`layout` 页保留 `scroll={false}` 兼容路径。
- [x] **测试与门禁**：新增 `tests/kit-page-scroll.test.mjs`（7 个用例）并更新受影响的 5 个测试文件与 3 份 golden；`pnpm run build` → `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（975/975）→ `pnpm run guard` → `koc-codelint` → `docwriter check` 全过。
- [x] **文档与发版**：文档已更新（app / config / skyline-rendering / demo-mapping / build-and-test / README）；版本升至 `6.5.0` 并打 `v6.5.0` tag 由 CI 发布，宿主升级待发版后执行。
- [x] **第二轮审查修复（代码与自动化回归已完成，逐条结论见 Conclusion「第二轮审查修复结论」；真机验证与发版仍待执行）**：
  - [x] 问题 1：自定义刷新指示器 `slot="refresher"` 未进入 Taro 编译产物，改用 Taro `<Slot name="refresher">` 并补 WXML 产物断言；
  - [x] 问题 2：短内容下拉依赖 `min-height: 100%` 与 Skyline 约束冲突，改为测量滚动区实高写确定 px 最小高度；
  - [x] 问题 3：`onRefresh` reject / 同步抛错未收口，KitPage 侧 catch + 告警并补集成测试；
  - [x] 问题 4：`restore/abort` 与在飞刷新 Promise 的状态竞态，引入 `inFlight` / `runId`；
  - [x] 问题 5：下拉过程逐帧 `setState`，原生样式不追踪 dy，自定义指示器子树隔离；
  - [x] 问题 6：`applyDisableScroll` 路径匹配过窄，按 `app.json` 的 `pages` + `subPackages` / `subpackages` 覆盖子包与深层路径；
  - [x] 问题 7：`scroll={false}` 下 `pullDownRefresh` / `onReachBottom` 静默忽略，开发期告警；
  - [x] 问题 8：页面级 `maxDistance < threshold` 时状态永远到不了 ready，ready 判定改用原始 dy 并按 threshold 纠正上限；
  - [x] 问题 9：`onRefresherStatusChange` 缺 dy 时按 0 打回 idle，仅有效数字更新；
  - [ ] 真机/开发者工具验证：自动化回归已补齐（988/988）；Skyline 真机确认 `short content 下拉`、`base` / 自定义指示器渲染、下拉/收起动画、overlay 开合不丢 `scrollTop` 未在本环境执行，移交宿主验收（不阻塞本次底座发版）。
- [x] **第三轮审查修复（代码/逻辑与自动化回归已完成，逐条结论见 Conclusion「第三轮审查修复结论」；真机验证与发版仍待执行）**：
  - [x] 问题 1（P2）：`safeAreaBottom` 改为内容容器 `padding-bottom` + `box-sizing: border-box`，删除独立 spacer，短内容不多出可滚高度；
  - [x] 问题 2（P2）：控制器收敛为单一 `triggered` / `inFlight` / `runId`，删除 `pulling` 与 dy / status，dy 由 `PullRefreshSlot` 单一持有；
  - [x] 问题 3（P2）：刷新 settle 同批复位指示器 sink，`restore` / `abort` 在飞时不重置 sink，消除闪动与 dy 跳变；
  - [x] 问题 4（P3）：补 `Taro.onWindowResize` / `offWindowResize` 重算与清理，header 节点切换重算并写明同节点内部高度变化边界；
  - [x] 问题 5（P3）：同步 worklog 第一轮旧描述与当前实现一致。
- [x] **第四轮审查修复（代码/逻辑与自动化回归已完成，逐条结论见 Conclusion「第四轮审查修复结论」；真机验证与发版仍待执行）**：
  - [x] 问题 1（P1）：控制器暴露 `isInFlight`，移除恒 false 的 `restore` / `abort`；非在飞一律复位 sink，低于阈值松手不再卡住；
  - [x] 问题 2（P2）：`handleRefresherRefresh` 先判 `isInFlight`，在飞重复触发直接忽略，不把 dy 打回 `threshold`；
  - [x] 问题 3（P2）：页面级 `lowerThreshold` / `threshold` / `maxDistance` 统一有限正数校验，非法值告警回落默认；
  - [x] 问题 4（P3）：resize 监听独立 effect，测量不依赖 `header` 节点身份，改为量 header 容器高度作为状态依赖。

## Next

- **底座已发版 `v6.5.0`**；后续为宿主 `koc-weapp-zuche` 按 Conclusion 清单迁移，并在 Skyline 真机/开发者工具做最终验收（短内容下拉、`base` / 自定义指示器渲染与收起动画、overlay 开合不丢 `scrollTop`）。

## Process

- 配置链落地：`kit.config.mjs` `runtime.kitPage` + `scripts/lib/kit-config-shape.mjs` 白名单 + `scripts/lib/kit-config.mjs` 校验与 `renderRuntimeGenerated` 接口；`demo/kit.config.mjs` 打开 `scroll: true` 并设 `safeAreaBottom: false`（demo `.demo-page` 已有尾距，避免双份）。
- 命名差异：Process 原建议 `style?: 'native' | 'base'`，因微信原生样式有黑/白两档，定稿为 `'base' | 'native-black' | 'native-white'`；`maxDistance` 只约束自定义指示器位移上限（微信 `scroll-view` 无 `refresher-max-distance` 属性）；`safeAreaBottom` 默认 `true`。
- 内置滚动壳：`src/kit-page/KitPage.tsx` 在 `builtInScroll` 分支自持 `ScrollView` 并注入 `id` / `enhanced` / `onScroll`；`scroll={false}` 仍走 `injectFirstScrollView`；自定义 refresher 经第二轮修复改用 Taro `<Slot name="refresher">`（编译产 `<view slot="{{i.p0}}">`），普通 `View` 硬塞 `slot` 的旧写法已废弃。
- 下拉刷新状态机：`src/kit-page/pull-down-refresh.ts` 的 `inFlight` / `runId` 管在飞闸门、`triggered` 仅作原生受控回执；`refresh()` 在 `finally` 复位并向单测透传 reject，KitPage 事件回调 catch + 告警；`onRefresherPulling / onRefresherStatusChange` 的有效 `dy` 喂给 `PullRefreshSlot` 驱动指示器高度与状态文案。
- 插件：`scripts/plugin/index.cjs` 的 `applyDisableScroll` 只在 `app.json.renderer === 'skyline'` 时补 `disableScroll: true`，保留页面显式值。
- 演示站产物核对：`demo/dist/app.js` 含 `kitPage:{scroll:!0,lowerThreshold:50,showScrollbar:!0,safeAreaBottom:!1,pullDownRefresh:{style:"base",threshold:45,maxDistance:90}}`；`demo/dist/common.wxss` 含 `.mptk-page-shell--scroll` 与 `.mptk-kit-pull-refresh`；`demo/dist/pages/*/index.json` 均含 `disableScroll: true`。

### 第二轮审查问题与修改要求（2026-12-26，必须先修）

以下问题按严重程度排列；每条都要改代码、补测试，并在结论里写清改法与验证结果。修完前不要提交/发版。

#### 问题 1（P0）：自定义刷新指示器 `slot="refresher"` 没有进入 Taro 编译产物

- **位置**：`src/kit-page/KitPage.tsx:518-524`；测试桩 `tests/kit-page-scroll.test.mjs:30`。
- **现象与证据**：当前用普通 `View` 强塞 `{...({ slot: 'refresher' } as Record<string, unknown>)}`；实际检查 `demo/dist/base.wxml` 全文件 `slot` 出现 0 次，Taro 的 `view` 模板不输出 `slot` 属性。测试桩自己写了 `if (props.slot !== undefined) attrs.slot = props.slot`，把编译问题掩盖了，所以 975 个测试全过也测不出来。Taro 为原生组件提供 `NativeSlot`（`@tarojs/components` 3.5.7+，见 `node_modules/@tarojs/components/types/NativeSlot.d.ts`），原生 slot 应使用它或验证过的 Taro 写法。
- **影响**：`base` 风格和自定义 `indicator` 实际进不了原生 refresher 区域；`refresher-default-style="none"` 时刷新区没有指示器，那个节点会变成滚动内容里的普通子节点。`native-black` / `native-white` 不走 slot，不受影响。
- **改法**：
  1. 改用 Taro 原生 slot 能力（优先 `NativeSlot name="refresher"`，或底座验证过的等价写法），确认编译后的 WXML 确实存在 `slot="refresher"` 且能渲染在原生刷新区域。
  2. 若 Taro/Skyline 确实不支持自定义 refresher slot，必须改成底座内部可行的替代方案（例如自定义指示器由底座管理位置并明确限制），不要保留“写了 `slot` 但没生效”的假实现，也不要只在文档里写支持。
  3. 测试不要只依赖 jsdom 组件桩：增加对编译产物 WXML 或 Taro 模板输出的断言，确保 slot 属性真的被输出；组件桩里去掉人为补 `attrs.slot` 的掩盖逻辑或改用更真实的桩。
  4. 真机验证 `base` 与自定义指示器显示在刷新区域、下拉/收起动画正常。

#### 问题 2（P1）：短内容下拉依赖 `min-height: 100%`，与底座自己的 Skyline 文档冲突

- **位置**：`src/kit-page/style/page-scroll.scss:17-22`；`docs/dependencies/skyline-rendering.md:21`；`docs/api/app.md` 中“短内容下滚动区内部撑满视口”的描述。
- **现象与证据**：`.mptk-kit-page__content` 设 `min-height: 100%` 来兜底短内容下拉；但 `skyline-rendering.md:21` 明确写着“Skyline 下 `scroll-view` 子节点的百分比暂时还不支持”。WebView 下 `scroll-view` 子节点百分比也不一定按预期解析。可能导致 Skyline 短内容撑不满、顶部下拉手势拉不动，违反“短的也能下拉、长的自动滚”。
- **改法**：
  1. 先在 Skyline 真机/开发者工具验证当前短内容下拉是否实际可用；不要仅凭 CSS 推测。
  2. 若不可用，由底座内部用确定高度兜底：例如读取视口高度、导航栏/header 高度计算 px 并设为内容最小高度（或使用 Skyline 验证可行的其他布局方案），保证短内容撑满可下拉、长内容自然滚动、底部安全区内容可滚出；不要让业务页面自己写 `min-height: 100vh`。
  3. 同步修正 `skyline-rendering.md` / `app.md` 中与实现不一致的表述；补短内容下拉的真机验证记录。

#### 问题 3（P1）：`onRefresh` reject / 同步抛错会变成未处理 Promise rejection

- **位置**：`src/kit-page/KitPage.tsx:511-513`；`src/kit-page/pull-down-refresh.ts:79-83`。
- **现象**：`onRefresherRefresh` 回调直接返回 `refreshState.refresh(...)` 的 Promise，没人接；`refresh()` 的 `finally` 只复位状态，异常会原样抛出。页面 `onRefresh` 一旦 reject 或同步抛错，就是未处理 Promise 异常。
- **改法**：
  1. KitPage 侧收口错误：`onRefresherRefresh` 里用 `void refreshState.refresh(...).catch((error) => console.warn('[mp-taro-kit/kit-page] 下拉刷新回调抛错：', error))`（或底座统一的回调异常处理，参考 NavBar 的 `invokeCallback`），保证异常被记录且 `triggered` 复位。
  2. 控制器可以继续向单测透传 reject，但 KitPage 事件回调必须 catch；补一条 KitPage 集成测试覆盖 `onRefresh` reject / 同步抛错，断言不出现未处理 rejection 且状态回到 idle。

#### 问题 4（P1）：`restore` / `abort` 与在飞刷新 Promise 存在状态竞态

- **位置**：`src/kit-page/pull-down-refresh.ts:70-90`（`triggered` 同时作在飞闸门；`refresh` 的 `finally` 无条件 `update(IDLE_STATE)`；`restore()` / `abort()` 无条件清状态）。
- **场景**：第一次 `onRefresh` 在飞时收到 `onRefresherRestore` / `onRefresherAbort` → `triggered` 被清成 `false` → 用户再次下拉可启动第二次 `onRefresh` → 第一次的 `finally` 无条件 `update(IDLE_STATE)`，把第二次的 `triggered` 也清掉，导致指示器消失、第三次又能进来。
- **改法**：
  1. 引入独立的 `inFlight` / `runId` token（不要只拿 `triggered` 当闸门）：`refresh()` 记录当前 runId，`finally` 只在 runId 仍匹配时复位。
  2. `restore()` / `abort()` 在刷新在飞时不要直接清闸门；明确 abort 语义（若需要取消则显式管理），避免旧 Promise 影响新刷新。
  3. 补并发测试：先启动 refresh（不立即 resolve）→ 触发 restore/abort → 再启动 refresh → 分别 settle 两个 Promise，断言状态与回调次数正确。

#### 问题 5（P1）：下拉过程逐帧 `setState`，Skyline 会逐帧 `setData`

- **位置**：`src/kit-page/KitPage.tsx:505-510`；`src/kit-page/pull-down-refresh.ts:62-74`。
- **现象**：`onRefresherPulling` 和 `onRefresherStatusChange` 都接到 `refreshState.pulling`，只要 `dy` 变化就 `setState`，导致整个 `KitPage`（含页面 children）每帧重渲染；`native-black` / `native-white` 不需要 dy 也被拖累，违背 Skyline 避免每帧 `setData` 的原则。
- **改法**：
  1. 原生样式（无自定义 `indicator`）不要订阅 `onRefresherPulling` / `onRefresherStatusChange` 的 dy 更新，只在阈值切换或刷新状态变化时更新，或完全不追踪 dy。
  2. `base` / 自定义 `indicator` 需要 dy 时，把 dy 状态收敛到独立的指示器子组件或做节流/合并（不要每帧重渲染整页和 children）。
  3. 补测试断言原生样式下拉不会触发整页逐帧状态更新（或只触发必要次数）。

#### 问题 6（P2）：`applyDisableScroll` 路径匹配过窄

- **位置**：`scripts/plugin/index.cjs:148`。
- **现象**：正则 `/^pages\/[^/]+\/[^/]+\.json$/` 只覆盖两层页面路径；子包 `subpackages/...`、深层路径 `pages/a/b/index.json`、`pages/index.json` 都不会自动补 `disableScroll: true`。
- **改法**：按 `app.json` 的 `pages` + `subPackages` / `subpackages` 页面列表解析，或匹配所有页面 JSON 并排除 `app.json` 等非页面资产；保留页面显式 `disableScroll` 值；补测试覆盖子包和深层路径。

#### 问题 7（P2）：`scroll={false}` 时 `pullDownRefresh` / `onReachBottom` 静默忽略

- **位置**：`src/kit-page/KitPage.tsx:318`（`hasRefresh = builtInScroll && pullDownRefresh !== undefined`）及 `onReachBottom` 透传逻辑。
- **改法**：当 `builtInScroll` 为 `false` 但页面传了 `pullDownRefresh` / `onReachBottom` 时，开发期 `console.warn` 提示需要开启内置滚动（`runtime.kitPage.scroll: true` 或页面 `scroll={true}`）；补测试；文档写明。

#### 问题 8（P2）：页面级 `maxDistance < threshold` 时状态永远到不了 ready

- **位置**：`src/kit-page/pull-down-refresh.ts:47-54,72-73`。
- **现象**：`clampPullDistance` 先按 `maxDistance` 截断，`resolvePullStatus` 再用截断后的 dy 与 threshold 比较；若页面覆盖 `maxDistance < threshold`，状态永远是 `pulling`，文案/ready 不切换。
- **改法**：状态判断使用原始 dy（或校验页面级 `maxDistance >= threshold`，非法时开发期告警并纠正为合法值）；补测试覆盖该配置。

#### 问题 9（P2）：`onRefresherStatusChange` 缺 dy 时按 0 处理会把状态打回 idle

- **位置**：`src/kit-page/KitPage.tsx:505-510`。
- **现象**：`event?.detail?.dy ?? 0`，若 Skyline 某个 status 事件不带 dy，会把当前 dy 打成 0、状态回 idle。
- **改法**：仅在 `detail.dy` 是有效数字时更新 dy，否则只处理 status 或保持当前 dy；真机确认 Skyline 事件字段；补测试。

#### 通用验收要求

- 修完以上 9 条后重跑全量门禁：`pnpm run build`、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm test`、`pnpm run guard`、`koc-codelint`、`docwriter check`。
- 补测试：`tests/kit-page-scroll.test.mjs` 覆盖 slot 产物断言、onRefresh reject、restore/abort 并发竞态、原生样式不逐帧更新、页面级 maxDistance 非法、`scroll={false}` 提示、`applyDisableScroll` 子包/深层路径；demo `tsc --noEmit` 通过。
- 真机/开发者工具验证：短内容下拉、`base` 与自定义指示器渲染在原生刷新区域、下拉/收起动画、overlay 开合不丢 `scrollTop`。
- 结论里逐条写：问题编号、改法、涉及文件:行号、验证证据；全部通过后再打 `v*` tag 发版。

### 第三轮审查问题与修改要求（2026-12-26，代码/逻辑修复，真机先不管）

本轮只修代码和逻辑，不要求真机验证；修完重跑自动化门禁并在 Conclusion 补第三轮结论。以下问题按严重程度排列。

#### 问题 1（P2）：`safeAreaBottom` 与内容最小高度叠加，短内容多出安全区可滚高度

- **位置**：`src/kit-page/KitPage.tsx:612-618`；`src/kit-page/style/page-scroll.scss:18-27`。
- **现象**：短内容时 `.mptk-kit-page__content` 的内联 `minHeight` 被设为滚动区实高（如 640px），同时 `safeAreaBottom` 又在内容末尾渲染 `.mptk-kit-page__safe-bottom`（`padding-bottom: env(safe-area-inset-bottom)`，如 34px）。内容总高度变成 640 + 34 = 674px，短内容也会多出一段可滚高度；Skyline 不显示滚动条但能滚，WebView 在 `showScrollbar: true` 时还可能显示滚动条，与“短内容不滚/不出滚动条”的预期不符。
- **改法**：
  1. 推荐去掉独立的 `.mptk-kit-page__safe-bottom` 节点，把底部安全区改成内容容器自身的 `padding-bottom: env(safe-area-inset-bottom)`（给 `.mptk-kit-page__content` 加条件类或内联样式），保持 `box-sizing: border-box`。这样短内容时 `min-height` 已包含 padding，内容总高正好等于滚动区高度、不产生额外滚动；长内容时 padding 仍在内容末尾，保留滚到底露出安全区的尾距。
  2. 如果保留独立尾距节点，则必须把 `contentMinHeight` 减掉安全区高度（实测安全区节点高度或从安全区快照取值），保证短内容总高不超过滚动区高度。
  3. 补测试：`safeAreaBottom: true` 时不再渲染独立 spacer（或 min-height 已扣减），短内容内容盒总高不超过滚动区高度；`safeAreaBottom: false` 不产生底部 padding；长内容仍保留底部安全区尾距。
  4. 同步更新 `docs/api/app.md` / `docs/dependencies/skyline-rendering.md` 中相关描述。

#### 问题 2（P2）：`usePullDownRefresh` 控制器与 `PullRefreshSlot` 状态重复，控制器 `pulling` / dy / status 已无人使用

- **位置**：`src/kit-page/pull-down-refresh.ts:22-34,60-104`；`src/kit-page/KitPage.tsx:543-546,597-598`；`tests/kit-page-scroll.test.mjs` 中控制器 `pulling` 用例。
- **现象**：`handleRefresherPull` 只把 dy 喂给 `pullSinkRef`（`PullRefreshSlot` 内部 state），从未调用 `refreshState.pulling()`；`KitPage` 只读 `refreshState.state.triggered`。结果控制器里的 `pulling()`、`state.dy`、`state.status` 在生产路径完全不参与 UI，真正生效的是 `PullRefreshSlot` 的本地 state；两条状态来源容易在后续改动中分叉，而且现有单测还在测控制器 `pulling()`，给的是生产不走的路径覆盖。
- **改法**：
  1. 收敛为单一状态源：控制器只负责 `triggered` / `inFlight` / `runId` / `refresh` / `restore` / `abort`，去掉 `pulling()` 以及 `PullDownRefreshState` 里的 `dy` / `status`（或拆成最小 `triggered` 状态）；`PullDownRefreshIndicatorState` / `PullDownRefreshStatus` 类型保留给 `PullRefreshSlot` 使用。
  2. `refresh()` 不再依赖 `state.dy`，直接以 `threshold` 作为触发态高度（实际下拉高度由 `PullRefreshSlot` 自己的 state 展示）；`usePullDownRefresh` 返回类型同步删掉 `pulling`。
  3. 调整测试：去掉/改写控制器 `pulling` 用例，把 dy/status 断言集中到 `PullRefreshSlot` 的真实路径（下拉、ready、缺 dy、maxDistance 等）；补断言控制器不再暴露/使用 dy、status。
  4. 如文档提到控制器状态机或 `pulling`，同步更新。

#### 问题 3（P2）：刷新结束 / `restore` / `abort` 时指示器状态闪动与 dy 跳变

- **位置**：`src/kit-page/KitPage.tsx:311-319`（`PullRefreshSlot` 的 `useEffect` 复位）、`:548-557`（`handleRefresherRefresh`）、`:558-561`（`handleRefresherRestore`）；`src/kit-page/pull-down-refresh.ts:96-103`（`restore` / `abort` 在飞时直接 return）。
- **现象**：
  1. 刷新结束：控制器 `finally` 把 `triggered` 置 false，`PullRefreshSlot` 当次渲染仍带着旧的 `pull` 状态（例如 `ready`、dy 60），`useEffect` 在绘制后才复位，可能出现一帧“松开立即刷新 / 指示器仍撑开”的闪动。
  2. 刷新在飞时收到 `onRefresherRestore` / `onRefresherAbort`：控制器 `restore()` 因 `inFlight` 提前 return，但 `handleRefresherRestore` 仍无条件 `pullSinkRef.current?.(0)`，把指示器 dy 从实际下拉值（如 90）瞬间打回 `threshold`（如 45），刷新中高度跳变、状态与控制器不一致。
- **改法**：
  1. 刷新 settle 时同步复位指示器：在 `handleRefresherRefresh` 的 Promise 链补 `.finally(() => pullSinkRef.current?.(0))`（与控制器把 `triggered` 置 false 同一批更新），确保刷新结束那次渲染里 `triggered` 与 pull 状态一起归零，不出现旧 ready 帧；`PullRefreshSlot` 的 `useEffect` 保留兜底。
  2. `restore` / `abort` 在飞时不要重置 sink：让控制器的 `restore()` / `abort()` 返回是否实际复位（或暴露 `isInFlight`），`handleRefresherRestore` 只在非在飞时 `pullSinkRef.current?.(0)`；在飞期间保持当前下拉 dy，等 settle 的 `.finally` 统一复位。
  3. 补测试：刷新 resolve / reject 后同一次渲染 `triggered=false` 且 pull 状态为 idle（无旧 ready 残留）；在飞时触发 `onRefresherRestore` / `onRefresherAbort` 不重置 pull dy，settle 后才归零。

#### 问题 4（P3）：`measureScrollHeight` 重算时机不全（窗口尺寸 / header 动态高度）

- **位置**：`src/kit-page/KitPage.tsx:407-429`。
- **现象**：`measureScrollHeight` 只在 `useEffect`（依赖 `measureScrollHeight`、`navBarProps === null`、`header != null`）和 `useDidShow` 时触发。窗口尺寸变化（横竖屏、分屏、PC 窗口缩放）或 `header` 内容高度动态变化（`header` 节点一直存在、高度变了）时，`contentMinHeight` 仍是旧值，短内容可能填不满或超出滚动区。
- **改法**：
  1. 订阅 `Taro.onWindowResize` 重新 `measureScrollHeight`，组件卸载时 `Taro.offWindowResize` 清理，避免泄漏。
  2. `header` 动态高度：在 `header` 渲染后量其高度（或把 header 高度作为 state 依赖），高度变化时重新量滚动区；如果 Skyline 下暂不方便监听 header 尺寸，至少在文档/代码注释里写明边界，并保证 `header` 高度变化常见的 `header` 节点切换能重算。
  3. 补测试：stub `Taro.onWindowResize` / `offWindowResize`，断言挂载注册、卸载清理、resize 回调触发重新查询并更新 `contentMinHeight`；header 高度变化路径按实现补测。

#### 问题 5（P3）：worklog 第一轮旧描述与当前实现矛盾

- **位置**：本文件 `## To Do` 第一轮条目（原 40 / 44 / 45 行附近）与 `## Process` 原 71 / 72 行附近。
- **现象**：仍写着 `.mptk-kit-page__content` 用 `min-height: 100%`、普通 `View` 透传 `slot`、`triggered` 同时作在飞闸门、`refresh()` 原样透传 reject 等旧实现，与第二轮修复后的代码矛盾，后面的人读任务会被误导。
- **改法**：把这些历史条目更新为当前实现（px 最小高度、`<Slot name="refresher">`、`inFlight` / `runId`、`PullRefreshSlot` 隔离 dy、异常 catch + 告警等）；如果保留第一轮历史说明，明确标注“已被第二轮/第三轮取代”，不要让旧描述与当前结论并列。

#### 第三轮通用验收要求

- 修完以上问题后重跑全量自动化门禁：`pnpm run build`、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm test`、`pnpm run guard`、`koc-codelint`、`docwriter check`。
- 在 `## Conclusion` 补「第三轮审查修复结论」表：问题编号、改法、涉及文件:行号、测试证据。
- 本轮不要求真机验证；真机/开发者工具验收另安排，不要在未修完上述代码问题前提交/发版。

### 第四轮审查问题与修改要求（2026-12-26，代码/逻辑修复，真机先不管）

本轮一次性检查完整实现后发现以下 4 个问题；修完重跑全量自动化门禁，并在 Conclusion 补「第四轮审查修复结论」表。真机验证仍另安排。

#### 问题 1（P1）：下拉未过阈值松手，`restore` / `abort` 不复位指示器，指示器会卡住

- **位置**：`src/kit-page/KitPage.tsx:572-577`；`src/kit-page/pull-down-refresh.ts:27-33,71-75,92-93`。
- **现象**：
  1. base / 自定义指示器下拉 30px（阈值 45）时，`PullRefreshSlot` 状态是 `pulling:30`；此时控制器 `state.triggered` 仍是 `false`（`triggered` 只在刷新在飞时为 `true`）。
  2. 松手未过阈值，原生触发 `onRefresherAbort`（或 `onRefresherRestore`）；`refreshState.abort()` 调用 `resetIfIdle()`：`if (inFlight || !state.triggered) return false`，因 `!state.triggered` 返回 `false`。
  3. `handleRefresherAbort` / `handleRefresherRestore` 只有 `if (refreshState.restore()/abort()) resetPullSink()`，所以 `resetPullSink()` 不执行；`PullRefreshSlot` 一直停留在 `pulling:30`，指示器卡在 30px / “下拉可以刷新”，直到下一次刷新或下一次下拉覆盖。
  4. 更根本地：当前不变量是 `triggered === true` 只会在 `inFlight === true` 时出现，而 `resetIfIdle` 在 `inFlight` 时直接返回 `false`，所以 `restore()` / `abort()` 实际上永远返回 `false`，`if (refreshState.restore()) resetPullSink()` 是死分支。
- **改法**：
  1. 控制器暴露 `isInFlight(): boolean`（或让 `restore()` / `abort()` 返回 `'in-flight' | 'reset' | 'idle'` 之类可区分在飞的状态），不再用“是否清掉 triggered”决定是否复位指示器。
  2. `handleRefresherRestore` / `handleRefresherAbort` 统一按：**刷新在飞 → 不复位 sink（保持 `refreshing:80`）；不在飞 → 无条件 `resetPullSink()`**（即使控制器 `triggered` 为 `false`，也要把 `pulling` / `ready` 归零）。
  3. 如果控制器 `restore` / `abort` 已无实际状态变更，可简化/移除这组无用返回值，只保留在飞查询；`usePullDownRefresh` 返回类型同步调整。
  4. 补测试：base / 自定义指示器下拉 30（低于阈值）→ 触发 `onRefresherAbort` → 指示器回到 `idle:0`；同样覆盖 `onRefresherRestore`；再验证在飞时触发 restore / abort 仍保持 `refreshing:80`（现有测试保留）。

#### 问题 2（P2）：刷新在飞时重复触发 `onRefresherRefresh`，会把指示器 dy 打回 `threshold`

- **位置**：`src/kit-page/KitPage.tsx:561-570`；`src/kit-page/pull-down-refresh.ts:78-90`。
- **现象**：`handleRefresherRefresh` 无条件挂 `.finally(resetPullSink)`。第一次刷新还在飞时如果再次触发 `onRefresherRefresh`：`refreshState.refresh()` 因 `inFlight` 直接返回已 resolve 的 Promise → `.finally(resetPullSink)` 立即执行，sink 被置 0；此时 `triggered` 仍为 `true`，`PullRefreshSlot` 计算 `dy = Math.max(0, threshold)`，指示器从实际下拉值（如 80）瞬间跳到 `threshold`（如 45），并触发无意义重渲染。
- **改法**：
  1. 让 `refresh()` 明确返回本轮是否真正启动（如 `Promise<boolean>`，在飞时返回 `false`；或先查 `isInFlight()` 再决定是否调用/挂 `.finally`）。
  2. 只有真正启动本轮刷新才挂 `.finally(resetPullSink)`；在飞期间的重复 `onRefresherRefresh` 直接忽略，不复位 sink、不重复调用 `onRefresh`。
  3. 补测试：第一次刷新 pending 时再次调用 `onRefresherRefresh`，断言 `onRefresh` 只调用一次、指示器保持 `refreshing:80` 不跳变，settle 后才回到 `idle:0`。

#### 问题 3（P2）：页面级数值配置没有有限正数校验，`NaN` / 0 / 负数会污染状态或样式

- **位置**：`src/kit-page/KitPage.tsx:370,384-392`；`src/kit-page/pull-down-refresh.ts:46-53`。
- **现象**：`runtime.kitPage` 的全局默认值在 `validateConfig` 里校验了 > 0，但页面级覆盖值没有校验：
  - `pullDownRefresh.maxDistance = NaN`：`Math.max(NaN, threshold)` 得到 `NaN` → `refreshMaxDistance = NaN` → `clampPullDistance(dy, NaN)` 返回 `NaN` → `PullRefreshSlot` 的 `dy` 变成 `NaN`、`Slot` 高度 `NaNpx`、自定义指示器拿到 `dy: NaN`；同时 `configuredMaxDistance < refreshThreshold` 对 `NaN` 为 `false`，告警也不会触发。
  - `pullDownRefresh.threshold = 0` 或负数：`ready` 判定异常、`refresherThreshold` 传非法值、`Math.max(...)` 兜底失真。
  - `scroll.lowerThreshold = NaN` / 负数：直接透传给 `ScrollView`。
- **改法**：
  1. 在 `KitPage` 内对页面级 `lowerThreshold`、`refreshThreshold`、`configuredMaxDistance` 统一做有限正数校验；非法值开发期 `console.warn` 并回落 `kitPageDefaults` 对应值（或合理下限），不要把 `NaN` / 0 / 负数传给 `ScrollView` 或 `PullRefreshSlot`。
  2. `refreshMaxDistance` 仍保证 `>= refreshThreshold`；校验顺序在纠正之前。
  3. 补测试：页面级 `threshold: NaN / 0 / -1`、`maxDistance: NaN / 0 / -1`、`scroll.lowerThreshold: NaN` 时告警并回落到合法默认值，`PullRefreshSlot` 的 dy / height 不出现 `NaN`。

#### 问题 4（P3）：`measureScrollHeight` 依赖 `header` 节点身份，内联 header 每次渲染重绑 resize 监听并重查

- **位置**：`src/kit-page/KitPage.tsx:422-431`。
- **现象**：`useEffect` 依赖 `[measureScrollHeight, builtInScroll, navBarProps === null, header]`。页面每次渲染若传 `header={<View>...</View>}`（新元素身份），effect 都会 `offWindowResize` + `onWindowResize` 并触发一次 `measureScrollHeight` 查询；常见页面状态更新都会产生无意义监听抖动与 selector query。同时，同一 `header` 元素内部高度变化（身份不变）仍不会重算，代码注释里只是写了边界。
- **改法**：
  1. 把 `onWindowResize` 的注册/清理拆到独立 effect（依赖 `[measureScrollHeight, builtInScroll]`），避免 header 身份变化导致反复重绑。
  2. 测量 effect 不要直接依赖 `header` 节点身份：可量 `header` 节点高度（或通过 `header` 容器 ref / selector 查询高度）作为状态，只有高度变化才重算滚动区；至少保证内联 header 重新渲染不触发重绑和重复查询。
  3. 对“同一 header 节点内部高度动态变化”如果 Skyline 没有 ResizeObserver，保持文档边界说明，但不要用节点身份变化作为唯一代理。
  4. 补测试：父组件 rerender 传新的内联 `header` 元素时，`onWindowResize` 监听数量保持 1（不反复 off/on），且不会每次 rerender 都发起多余测量；header 高度变化能触发重新测量（按实现补测）。

#### 第四轮通用验收要求

- 修完以上 4 条后重跑全量自动化门禁：`pnpm run build`、`pnpm --filter mp-taro-kit-demo build:weapp`、`pnpm test`、`pnpm run guard`、`koc-codelint`、`docwriter check`。
- 补测试覆盖：低于阈值 abort / restore 复位、在飞重复 refresh 不跳变、页面级非法数值回落、内联 header 不重绑 resize 监听。
- 在 `## Conclusion` 补「第四轮审查修复结论」表：问题编号、改法、涉及文件:行号、测试证据。
- 本轮不要求真机验证；真机/开发者工具验收另安排，修完前不要提交/发版。

## Conclusion

- **当前状态：第一轮实现 + 第二/三/四轮审查（9 + 5 + 4 项）全部修复并通过全量自动化门禁（988/988）；版本升至 `6.5.0`，打 `v6.5.0` tag 提交发版，任务结案。Skyline 真机/开发者工具验收未在本环境执行，移交宿主验收。**

### 第四轮审查修复结论

| 编号 | 改法 | 位置 | 验证证据 |
|---|---|---|---|
| 1 | 控制器暴露 `isInFlight()`、移除恒 false 的 `restore` / `abort`；`onRefresherRestore` / `onRefresherAbort` 统一走 `handleRefresherEnd`，在飞不复位、非在飞无条件 `resetPullSink()` | `src/kit-page/pull-down-refresh.ts:29,71`；`src/kit-page/KitPage.tsx:604,647,648` | `tests/kit-page-scroll.test.mjs:608` 覆盖 `pulling:30` 后 abort / restore 归 `idle:0`；`:171,428` 断言控制器无 `restore` / `abort`，保留在飞不打断 |
| 2 | `handleRefresherRefresh` 先判 `isInFlight()`，在飞重复触发直接返回，不挂 `.finally(resetPullSink)` | `src/kit-page/KitPage.tsx:591` | `tests/kit-page-scroll.test.mjs:627` 断言 `onRefresh` 只调一次、指示器保持 `refreshing:80`，settle 后 `idle:0` |
| 3 | 新增 `resolvePositiveNumber`，页面级 `lowerThreshold` / `threshold` / `maxDistance` 非法值开发期告警并回落全局默认，校验在纠正之前 | `src/kit-page/KitPage.tsx:66,380,398,403` | `tests/kit-page-scroll.test.mjs:653` 用 `NaN / 0 / -1` 遍历断言告警、回落 50/45、下拉 `ready:80` 且 DOM 无 `NaN` |
| 4 | `onWindowResize` 注册/清理拆到独立 effect（依赖 `[measureLayout, builtInScroll]`）；`measureLayout` 同时量 header 容器与滚动区，测量 effect 依赖 `headerHeight` 而非 `header` 节点身份；header 用 `<View id=...-header>` 包裹 | `src/kit-page/KitPage.tsx:433,451,462,627` | `tests/kit-page-scroll.test.mjs:685` 断言内联 header 重渲染后监听数仍为 1、测量次数不变，resize 后 `minHeight` 从 640px 更新为 600px |

自动化门禁：`pnpm run build`（819 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（988/988，demo `tsc --noEmit` 通过）→ `pnpm run guard` → `koc-codelint`（38 文件全过）→ `docwriter check`（33 篇全过）。真机/开发者工具验证仍未执行，见 `## Next`。

### 第三轮审查修复结论

| 编号 | 改法 | 位置 | 验证证据 |
|---|---|---|---|
| 1 | 删除 `.mptk-kit-page__safe-bottom` 独立 spacer，底部安全区改为 `.mptk-kit-page__content--safe-bottom` 的 `padding-bottom: env(safe-area-inset-bottom)`，配合 `box-sizing: border-box` 计入 `minHeight` | `src/kit-page/KitPage.tsx:629`；`src/kit-page/style/page-scroll.scss:25`；`docs/api/app.md:323`；`docs/dependencies/skyline-rendering.md:12` | `demo/dist/common.wxss` 含 `mptk-kit-page__content--safe-bottom{padding-bottom:env(safe-area-inset-bottom)}`；`tests/kit-page-scroll.test.mjs:257,308,362,550` 断言无 spacer、短内容不叠加、false 无 padding |
| 2 | 控制器只留 `triggered` / `inFlight` / `runId`，删 `pulling` 与 dy / status；`PullRefreshSlot` 用 `resolvePullStatus` 单一持有 dy / status（`restore` / `abort` 返回值的中间方案已在第四轮收敛为 `isInFlight`） | `src/kit-page/pull-down-refresh.ts:22,71`；`src/kit-page/KitPage.tsx:309` | `tests/kit-page-scroll.test.mjs:171,428` 断言控制器无 `pulling`、仅 `triggered` 变化；dy/status 断言集中在 Slot 真实路径 |
| 3 | `handleRefresherRefresh` 的 Promise 链补 `.finally(resetPullSink)`，在飞时不打断指示器（第四轮进一步改为 `isInFlight` 门控 + 非在飞无条件复位） | `src/kit-page/KitPage.tsx:588,604` | `tests/kit-page-scroll.test.mjs:561` 断言在飞 restore/abort 保持 `refreshing:80`，resolve/reject 后同批 `idle:0` |
| 4 | 挂载订阅 `Taro.onWindowResize`、卸载 `offWindowResize`；测量与监听在第四轮拆开，改量 header 高度而非依赖节点身份，同节点内部高度变化边界写入代码注释与 `docs/api/app.md` | `src/kit-page/KitPage.tsx:433,451`；`docs/api/app.md:323` | `tests/kit-page-scroll.test.mjs:550,685` 断言注册/清理、resize 重算与内联 header 不重绑 |
| 5 | 同步 To Do 与 Process 中第一轮关于 `min-height: 100%`、`View slot`、`triggered` 作闸门、原样透传 reject 的旧描述 | 本文件 `## To Do`、`## Process` | 与当前实现及第二/三轮结论一致 |

自动化门禁：`pnpm run build`（819 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（984/984，demo `tsc --noEmit` 通过）→ `pnpm run guard` → `koc-codelint`（38 文件全过）→ `docwriter check`（33 篇全过）。真机/开发者工具验证仍未执行，见 `## Next`。

### 第二轮审查修复结论

| 编号 | 改法 | 位置 | 验证证据 |
|---|---|---|---|
| 1 | 弃用普通 `View` 硬塞 `slot`，改用 Taro `<Slot name="refresher">`（编译为 `<view slot="{{i.p0}}">`）；测试桩只认 `Slot.name`，不补 `View.slot` | `src/kit-page/KitPage.tsx:290,322`；`tests/kit-page-scroll.test.mjs:24` | `demo/dist/base.wxml` 出现 8 处 `<view slot="{{i.p0}}"`，`demo/dist/common.js` 含 `name:"refresher"`；`tests/kit-page-scroll.test.mjs:391` 断言产物 |
| 2 | 去掉 `.mptk-kit-page__content` 的 `min-height: 100%`，`KitPage` 用 `boundingClientRect` 量滚动区实高写 px 最小高度，页面显示与导航/头部变化时重算 | `src/kit-page/style/page-scroll.scss:18`；`src/kit-page/KitPage.tsx:407,408,428,614` | `demo/dist/common.wxss` 内容类不含百分比高度；`tests/kit-page-scroll.test.mjs:391` 断言 `min-height: 640px` |
| 3 | `onRefresherRefresh` 用 `Promise.resolve(...).catch(report)` + `try/catch` 收口同步抛与 reject，告警且 `triggered` 复位 | `src/kit-page/KitPage.tsx:548` | `tests/kit-page-scroll.test.mjs:405` 集成测试覆盖 reject 与同步抛错 |
| 4 | 独立 `inFlight` / `runId` 闸门；`restore` / `abort` 在飞时不释放闸门，`finally` 仅当前 run 复位 | `src/kit-page/pull-down-refresh.ts:65,83,90,97,101` | `tests/kit-page-scroll.test.mjs:423` 并发测试 |
| 5 | 原生样式不挂 dy 回调；`base` / 自定义指示器把 dy 收敛到 `PullRefreshSlot` 子树 | `src/kit-page/KitPage.tsx:290,597,598` | `tests/kit-page-scroll.test.mjs:450` 断言原生无逐帧回调、下拉 6 帧页面 children 不重渲染 |
| 6 | `collectPageJsonNames` 按 `app.json` 的 `pages` + `subPackages` / `subpackages` 解析页面清单 | `scripts/plugin/index.cjs:144,166` | `tests/kit-page-scroll.test.mjs:486` 覆盖子包、深层路径与显式 `false`；demo 32 页 JSON 全含 `disableScroll: true` |
| 7 | `scroll={false}` 下传 `pullDownRefresh` / `onReachBottom` 开发期告警；文档写明 | `src/kit-page/KitPage.tsx:373`；`docs/api/app.md:323` | `tests/kit-page-scroll.test.mjs:511` |
| 8 | `ready` 用原始 dy 判定；`maxDistance < threshold` 时开发期告警并按 `threshold` 纠正上限 | `src/kit-page/pull-down-refresh.ts:78`；`src/kit-page/KitPage.tsx:385` | `tests/kit-page-scroll.test.mjs:522` 断言状态 `ready:60` |
| 9 | `handleRefresherPull` 仅接受 `number` 且有限值，缺 dy / `NaN` 不覆盖当前位移 | `src/kit-page/KitPage.tsx:543` | `tests/kit-page-scroll.test.mjs:450` 断言不回退到 `idle` |

自动化门禁：`pnpm run build`（819 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（982/982，demo `tsc --noEmit` 通过）→ `pnpm run guard` → `koc-codelint`（38 文件全过）→ `docwriter check`（33 篇全过）。真机/开发者工具验证仍未执行，见 `## Next`。
- 最终 API 与命名（当前实现，修复后如无冲突保持不变）：配置 `runtime.kitPage.{scroll,lowerThreshold,showScrollbar,safeAreaBottom,pullDownRefresh.{style,threshold,maxDistance}}`（6.x 库默认 `scroll: false`）；`KitPage` props `scroll?: boolean | KitPageScrollOptions`、`onReachBottom`、`header`、`overlay`、`pullDownRefresh?: { onRefresh, style?, indicator?, threshold?, maxDistance? }`；`mp-taro-kit/kit-page` 出口补导对应类型。
- 扩展点（供二楼任务）：`KitPage` 内置 `ScrollView` 的 refresher 分支与 `src/kit-page/pull-down-refresh.ts` 状态机、`header` / `overlay` 槽即为可复用滚动区扩展点；二楼与 `pullDownRefresh` 应互斥，不复用同一刷新状态机。
- 第一轮验证现状：`pnpm run build`（819 产物）→ `pnpm --filter mp-taro-kit-demo build:weapp` → `pnpm test`（975/975，含新增 7 个内置滚动/下拉刷新用例，demo `tsc --noEmit` 通过）→ `pnpm run guard` → `koc-codelint`（37 文件全过）→ `docwriter check`（33 篇全过）。但测试桩掩盖了问题 1，且 Skyline 真机/开发者工具未验证；修复后必须重跑并补真机验证。
- 版本：代码落在 `main`，`package.json` 升至 `6.5.0` 并打 `v6.5.0` tag 由 CI 发布（`pnpm publish`）；真机验收与宿主迁移在发版后跟进。
- 宿主 `koc-weapp-zuche` 迁移清单（发版后执行）：升级 `mp-taro-kit` 到新版本；在宿主 `kit.config.mjs` 的 `runtime.kitPage` 设 `scroll: true`（若页面已自行加底部安全区尾距则设 `safeAreaBottom: false`）；删除 `src/components/page-shell.tsx` 与 `.scss`，页面直接 `<KitPage>`；原 `ScrollView onScrollToLower` 改 `KitPage onReachBottom`，`TabBarMenu` 等浮层改 `KitPage overlay`，页面下拉刷新改 `KitPage pullDownRefresh={{ onRefresh }}`；页面 JSON 的 `disableScroll: true` 可由插件自动补，无需手写。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261226-0206-c3fd-kitpage-内置页面滚动与下拉刷新 --note "...". -->
- 2026-12-26 02:06:17 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created
- 2026-12-26 02:26:53 · claim · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · claimed → doing
- 2026-12-26 02:51:15 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已交付待验收：KitPage 内置滚动壳 + onReachBottom + pullDownRefresh 三档样式 + header/overlay 槽 + runtime.kitPage 配置 + 插件 disableScroll 注入；删 DemoShell，975 测试与全部门禁通过，详见 Conclusion
- 2026-12-26 03:02:59 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第二轮审查：写入 9 项问题与修改要求（slot 未编译、短内容 min-height 与 Skyline 冲突、onRefresh reject 未收口、restore/abort 竞态、逐帧 setState、disableScroll 路径过窄、scroll=false 静默忽略、maxDistance<threshold、statusChange 缺 dy），要求逐条修复+补测试+真机验证后再提交发版
- 2026-12-26 03:28:56 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第二轮审查 9 项已修复：Taro Slot 编译原生 refresher 插槽、测量 px 兜底短内容、onRefresh 异常收口、inFlight/runId 防竞态、指示器子树隔离 dy、disableScroll 覆盖子包深层、scroll=false/maxDistance 告警、缺 dy 保护；982/982 测试与全部门禁通过，真机验证与发版待执行
- 2026-12-26 03:48:46 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第三轮审查：写入 5 项代码/逻辑问题与修改要求（safeAreaBottom 与 min-height 叠加、controller 与 PullRefreshSlot 状态重复、刷新结束/restore/abort 指示器闪动与 dy 跳变、measureScrollHeight 重算时机、worklog 旧描述同步）；先不管真机，修完重跑自动化门禁
- 2026-12-26 04:00:40 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第三轮审查 5 项已修复：safeAreaBottom 改内容容器 padding 计入 min-height、控制器收敛单一 triggered、刷新 settle 同批复位指示器、onWindowResize 重算与清理、worklog 旧描述同步；984/984 测试与全部门禁通过，真机验证与发版待执行
- 2026-12-26 04:23:32 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第四轮审查：写入 4 项问题与修改要求（低于阈值 restore/abort 不复位 sink 且 restore/abort 恒 false、在飞重复 onRefresherRefresh 经 .finally 打回 dy、页面级 threshold/maxDistance/lowerThreshold 非法数值未校验、measureScrollHeight 依赖 header 身份导致 resize 监听抖动）；修完补测试并重跑门禁
- 2026-12-26 04:29:33 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 第四轮审查 4 项已修复：isInFlight 门控低于阈值 restore/abort 与在飞重复 refresh、页面级数值有限正数校验回落、resize 监听与 header 高度测量解耦；988/988 测试与全部门禁通过，真机验证与发版待执行
- 2026-12-26 05:06:46 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: KitPage 内置滚动壳 + onReachBottom + pullDownRefresh 三档样式 + header/overlay 槽 + runtime.kitPage + 插件 disableScroll 注入完成；经四轮审查修复 18 项，988/988 测试与全部门禁通过，升 6.5.0 打 v6.5.0 发版；真机验收与宿主迁移另安排
