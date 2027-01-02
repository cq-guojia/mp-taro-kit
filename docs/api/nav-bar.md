# 导航栏 NavBar

## 接口 / 导出

`mp-taro-kit/nav-bar` 导出 `NavBar(props: NavBarProps)` 与自动左键策略函数；`mp-taro-kit/kit-page` 的 `KitPage navBar` 接收 `KitPageNavBarProps`，即 `NavBarProps` 去掉 `statusBarHeight` 与 `menuButton`，由 `createKitApp` 注入的安全区真值补齐。页面里优先用 `KitPage navBar`，独立 `NavBar` 留给自己控制几何的场景。

独立引用 `mp-taro-kit/nav-bar` 时仅自带 `common-base` 图标字体；自定义槽位若使用其它图标库（如 `common-base-color` / `mp-taro-kit-base`），需自行引入对应 `mp-taro-kit/icon/fonts/*` 样式，或改从 `mp-taro-kit/icon` 全量入口引入（已包含全部对外图标库）。

同出口另导出 `setNavBarHomePolicy` / `getNavBarHomePolicy` / `resolveNavBarLeft` / `resolveHomeTarget` 及 `NavBarHomeTarget` / `NavBarHomePayload` / `NavBarHomeOptions` / `NavBarHomePolicy` / `NavBarLeftResolution` 类型，供非 React 场景复用同一判定。

命名档案同出口另导出 `setNavBarPresets` / `getNavBarPresets` / `resolveNavBarProps` / `resolveNavBarExtraHeight` / `NAV_BAR_SCROLL_FADE_DEFAULTS` 与 `NavBarPreset` / `NavBarPresetName` / `NavBarPresetMap` / `NavBarScrollFadeMode` / `NavBarScrollFadeOptions` / `NavBarSlot` / `NavBarSlotContext` 类型；`withNavBar({ presets })` 也会把它们写入同一个跨分包单例。

### 参数 / 输入

`NavBarProps` 全量参数如下。标「透传」的五项在 `KitPage navBar` 上同名可用，完整判定规则见[应用级接入](app.md#导航栏左侧按钮与回首页)，这里不重复。

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `statusBarHeight` | number | 是 | 非负数 | 状态栏高度（px）；`KitPage navBar` 不传，由宿主注入的真值补齐 |
| `menuButton` | `{ top: number; height: number }` | 是 | 胶囊顶部与高度（px） | 胶囊几何；同上，`KitPage navBar` 不传 |
| `title` | ReactNode | 否 | — | 标题内容（兼容原有字符串） |
| `titleIcon` | ReactNode | 否 | — | 标题前的内容，通常是项目 logo |
| `showBack` | boolean | 否 | `undefined` / `true` / `false` | 三态：不传按栈自动判定，`true` 强制返回，`false` 不渲染；显式传值时不读页面栈、不跑 `isRoot` / `resolveHome` |
| `backIcon` | ReactNode | 否 | — | 返回键内容，默认 `common.base:move-left` 图标（`size="md"`）；根页要返回请用 `onBack`，`router.back()` 在栈深 1 会自行取消 |
| `onBack` | `() => void` | 否 | — | 返回键动作；不传走 `router.back()`，同步抛与异步 reject 只告警 |
| `enableBackToTop` | boolean | 否 | 默认 `true` | 双击自定义导航栏非按钮区域触发回顶；`false` 关闭；需配合 `onBackToTop` 才产生动作（`KitPage` 自动接管滚动回顶） |
| `onBackToTop` | `() => void` | 否 | — | 双击导航栏触发回顶的回调；同步抛与异步 reject 只告警 |
| `home` | string \| NavBarHomeTarget | 否 | 路径可带前导斜杠；参数由 router 拼查询串 | 透传：本页回首页目标，优先于全局策略 |
| `homeIcon` | ReactNode | 否 | — | 透传：首页键图标，默认 `common.base:home` 图标字体 |
| `isRoot` | `(route: string, stack: readonly string[]) => boolean \| undefined` | 否 | `undefined` = 不接管 | 透传：本页是否根页；`true` 不出左键，`false` 显式要首页键 |
| `resolveHome` | `(route: string) => string \| NavBarHomeTarget \| null \| undefined` | 否 | `null` / `undefined` = 继续下一级 | 透传：按路由解析本页首页目标 |
| `onHome` | `(payload: NavBarHomePayload) => void \| Promise<void>` | 否 | — | 透传：点击首页键的动作，整体接管默认的 `router.reLaunch` |
| `preset` | `NavBarPresetName` | 否 | 未注册名告警并降级直出 | 先展开档案链再按本 props 覆盖 |
| `align` | `'center' \| 'left' \| 'right'` | 否 | 默认 `center` | 标题与开放槽位的水平对齐 |
| `left` / `center` / `right` | `NavBarSlot` | 否 | 节点或 `(ctx) => ReactNode` | 开放槽位；`left` 覆盖自动返回 / 首页键，`center` 覆盖 `titleIcon + title`，`right` 落在胶囊左侧安全区；`left: null` / `right: null` 表示干净隐藏（不回退自动键、不渲染空容器），`center: null` 清除档案 `center` 并回退默认标题 |
| `scrolledTitle` / `scrolledLeft` / `scrolledCenter` / `scrolledRight` | 同上 | 否 | 未传回落基础态字段（`overlay` 只显式给 `scrolled*`） | 滚过阈值后的双态层内容 |
| `immersed` | boolean | 否 | 默认 `false` | 沉浸态：透明无底色；`KitPage` 据此开启 `headerOverlay`（内容从 y=0 排布） |
| `scrollFade` | `boolean \| NavBarScrollFadeOptions` | 否 | `true` 走默认；`false` 关闭 | 滚动渐显配置（仅 `KitPage` 内置滚动壳生效） |
| `extraHeight` | number | 否 | 非负有限数（px），默认 `0`；非法值告警按 `0` 兜底 | 内容区在胶囊行基准之下向下加高：顶部始终贴齐状态栏；内置返回键 / 首页键 / 默认标题仍锁胶囊行垂直居中，自定义槽位（`left` / `center` / `right` 及 `scrolled*`）占满加高后的整高，真实高度从槽位上下文 `navbarHeight` / `totalHeight` 读取；`KitPage` 的 `scrollFade` 遮罩、底线与 `topAreaHeight` 相关几何同步跟随 |
| `onScrollStateChange` | `(scrolled: boolean) => void` | 否 | 仅阈值边沿翻转触发 | 与 `scrollFade.onStateChange` 同槽收敛，后层替换前层，不双执行 |
| `variant` | `'single' \| 'base' \| 'scrolled'` | 否 | 默认 `single` | 分层渲染视图，供 `KitPage` 的 `header-base` / `header-scrolled` 槽使用；`KitPage` 另传 `managedBg` 让 `base` / `scrolled` 两层都透明且不画底线，背景与 hairline 统一由原生 `#mptk-header-bg` 承担，独立 `<NavBar variant="scrolled" />` 仍保持不透明实底与自身底线 |

### 开放槽位上下文

`NavBarSlotContext` 含 `statusBarHeight` / `navbarHeight` / `totalHeight` / `menuButton` / `availableWidth` / `route` / `stack` / `leftAction`（`'back' \| 'home' \| 'none'`）/ `scrolled` / `suppressBackToTopTap(event?)`（槽内交互元素点击时调用：阻止冒泡并清空双击计时）。`availableWidth` 在 `menuButton.left` 为有限正数时取 `Math.max(0, left)`，否则按 `windowWidth - 104` 保守兜底（屏宽不可得时 `0`，交由 CSS flex 收缩）。槽位渲染函数同步抛错只 `console.warn` 并渲染空节点。

胶囊避让：`align: 'center'` 时 `__center` 左右都按胶囊安全区留白（内部再留 `--mptk-space-2` 与胶囊及左键拉出呼吸间距），`align: 'left' / 'right'` 在未传 `right` 槽时保留右留白（标题右侧同步留 `--mptk-space-2`）；缺 `windowWidth` 但 `menuButton.width` 可得时按 `width + 16` 兜底（否则 `104`）。标题文本双端单行截断：`<Text>` 透传 `overflow="ellipsis"` + `maxLines={1}`（Skyline 原生属性），样式补 `flex-shrink: 1; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`（WebView），标题前 `.mptk-navbar__icon` 固定 `flex-shrink: 0`；`title` 为非字符串节点（如 `<Image />`）时直接渲染节点，不包原生 `<Text>`。

### 双击回顶

默认开启（`enableBackToTop: true`），双击自定义导航栏空白区或标题区触发 `onBackToTop`（`KitPage` 下自动走内置滚动 `scrollToTopToken` / 节点 `scrollViewToTop`，与右下角回顶按钮同一动作与 `duration`）。触发窗口间隔 `< 300ms`，与 MotionPress / MotionScale 双击口径一致。WebView 与 Skyline 共用同一份 JS 点击逻辑，双端都可用。

- **不参与双击计数的区域**：只有内置返回键 / 首页键（点击时 `stopPropagation` 并清空双击计时，避免双击按钮误触回顶、也不会与外部一次点击拼成双击）。`left` / `center` / `right`（含 `scrolled*`）自定义槽位容器都不整块阻断，槽位空白区域照常参与双击回顶；槽内按钮等交互元素如需排除，在自身点击处理里调用槽位上下文的 `ctx.suppressBackToTopTap(event)`（阻止冒泡并清空计时）。需要可见的回顶按钮时按本库惯例放进 `right` 槽位，不要塞进 `title` 节点。
- **槽位内层子组件自行 `stopPropagation` 的边界**：小程序端没有通用 React capture 阶段；内层子组件自行阻止冒泡不会误触发回顶，但会绕过外层槽位容器、不会清空双击计时，极端情况下「空白 → 内层按钮 → 空白」可能拼成双击；需要严格隔离时用 `ctx.suppressBackToTopTap(event)`。
- **独立使用**：不传 `onBackToTop` 时手势静默无动作（`NavBar` 不碰滚动容器）；接自己的滚动回顶时传 `onBackToTop`，`KitPage` 会在页面未显式传 `onBackToTop` 时注入内置回顶动作。`scrollFade` 双层实例的计时 ref 由 `KitPage` 共享（`backToTopTapRef`），跨 base / scrolled 两击也能识别。
- **支持范围**：回顶只承诺自定义 `NavBar`（含 `KitPage navBar`）的双击路径；`navigationStyle: 'default'` 的原生导航栏页沿用 `scroll-view` 的 `enable-back-to-top`（仅 WebView 平台能力，Skyline 不支持，也不在本库保障范围）；无 `navBar` 的页没有可双击的导航栏，请使用 `KitPage` 内置的右下角 `backToTop` 按钮或自行实现。`scroll={false}` 兼容路径自动认领的 `ScrollView` 仍按 `enableBackToTop` 注入同名属性，显式传 `scrollViewId` 时不自动注入。

### 命名档案

档案是一组 `NavBarPreset` 字段（样式、开放槽位、`scrollFade` 起止阈值与默认回调），通过 `withNavBar({ presets })` 或 `setNavBarPresets({...})` 注册，页面用 `navBar={{ preset: '名字', ...覆盖 }}` 或独立 `<NavBar preset="名字" />` 引用：

- `extends` 沿链继承，循环引用 / 未注册名告警但不抛错；
- 配置对象字段级合并（`scrollFade`：`false` 关闭、`true` 重置为默认、对象只覆盖给出的字段）；
- 回调函数（含 `onBack` / `onHome` / `onScrollStateChange` / `onBackToTop` / `scrollFade.onStateChange`）后层直接替换前层，统一收敛到顶层 `onScrollStateChange`，不隐式双执行；`enableBackToTop` 按普通字段层覆盖（`undefined` 不覆盖，`false` 关闭）；
- 类型补全：消费方可 `declare module 'mp-taro-kit/nav-bar' { interface NavBarPresetMap { 'immersed-fade': true } }` 收窄 `NavBarPresetName`——未声明时可传任意 `string`，声明后获得 IDE 补全与非法名报错。

页面 props 的 `className` 整体替换档案 `className`（不做拼接）。

`scrollFade` 默认值 `NAV_BAR_SCROLL_FADE_DEFAULTS = { start: 80, end: 280, mode: 'overlay' }`（750 设计稿口径）；首屏 base 层若没有任何可见内容（仅透明层占位，如档案只给 `scrolled*` 槽位），`KitPage` 不把该场景当作首屏展示导航栏，下拉刷新几何按无栏 custom 页走 `safeTop`（默认只避让状态栏）。`KitPage` 折算为设备逻辑 px 后驱动 `<MotionScroll>` 的原生渐显通道：`start` 为开始渐显、`end` 为完全不透明遮盖，`mode: 'overlay'` 保持 base 层不透明并渐显背景与 scrolled 层（base 层默认隐藏 `title` / `titleIcon`，由 scrolled 层承接渐显标题；显式传 `scrolledTitle` 时 base 仍显示 `title` 并切到 `scrolledTitle`；`scrolledLeft` / `scrolledCenter` / `scrolledRight` 仅在显式给出时渲染于 scrolled 层——只传 `center` 不传 `scrolledCenter` 时，scrolled 层不会自动沿用 `center`），`mode: 'crossfade'` 让 base 淡出、背景与 scrolled 淡入。`background` 为 `{ light, dark }` 时按当前主题取色，未传时走 `var(--mptk-surface-1)`；`borderBottom: true` 在完全覆盖时显示底部 hairline，颜色走 `var(--mptk-border)`，粗细由原生层统一 `1px`；托管模式下 NavBar 自身不铺背景、不叠画底线。

`NavBarHomeTarget` 是 `{ path: string; params?: Record<string, string | number | boolean | undefined> }`；`NavBarHomePayload` 是 `{ route: string; stack: readonly string[]; target: NavBarHomeTarget }`。`NavBarHomePolicy` 在页面级选项上另加 `entryPage` 与 `tabPages`，可由 `app.createKitApp(App, { navBar: withNavBar(options?) })` 注入；两项支持函数形式，在页面渲染时懒读。未配 `withNavBar` 或两项未传时，解析阶段经 `app.createKitApp` 注入的 app 配置读取器懒读 `entryPagePath ?? pages[0]` 与 `tabBar.list`。

### 示例

```tsx
import { KitPage } from 'mp-taro-kit/kit-page'

// 页面里只给自己的内容；几何与安全区由 createKitApp + KitPage 补齐
<KitPage navBar={{
  title: '订单详情',
  home: { path: '/pages/home/index', params: { from: 'detail' } },
}} />
```

独立出口需要自己传几何：

```tsx
import { NavBar } from 'mp-taro-kit/nav-bar'

<NavBar
  title="独立导航栏"
  statusBarHeight={20}
  menuButton={{ top: 30, height: 32 }}
  home="/pages/home/index"
/>
```

### 错误 / 抛出

| 场景 | 结果 | 说明 |
|---|---|---|
| 页面栈读不到 | 不渲染左键 | 栈未知时不猜按钮，避免点了无效 |
| `isRoot` / `resolveHome` / `entryPage` / `tabPages` 回调抛错 | 跳过该级并 `console.warn` | 只降级当前级，不把整页渲染带崩 |
| `onBack` / `onHome` 抛错或返回 rejected Promise | `console.warn` | 不留未处理拒绝 |
| 默认 `router.back()` / `router.reLaunch()` 失败 | 未配置等开发者契约错误 `console.warn`；`dispatching` 阶段丢弃（`error.kind: 'busy'`）不告警；`back()` 页面栈仅剩一页（`error.kind: 'cancelled'`）由 router 自身按 `runtime.router.warn` 告警；平台路由调用失败（`error.kind: 'platform'`）`console.warn` | 默认动作对未配置等 rejected Promise 走 `.catch()`，对返回的 `Result` 仅在 `error.kind: 'platform'` 时告警；守卫拒绝 / 抛错、并发丢弃、栈仅一页不触发 NavBar 告警 |

### 相关

- [应用级接入](app.md)：`createKitApp` 的 `withNavBar` 全局策略与左键判定表
- [对外契约](exports.md)：`nav-bar` 出口的函数与类型清单
- [架构总览](../architecture/overview.md)：组件出口依赖 `router` 的方向约定

## 更新日志

- 2026-12-12 11:13:18：建独立 API 文档：NavBar 全量参数、目标形态与错误收口
- 2026-12-17：错误表同步 B8 路由改造并订正覆盖口径：`router` 的「在途锁丢弃」改称导航状态机 `dispatching` 阶段丢弃；该丢弃是 resolved `false`，默认动作不告警，只有未配置等 rejected 路径才 `console.warn`；补 `back()` 页面栈仅剩一页时 router 自身告警的说明
- 2026-12-18：同步路由 Result 改造：默认动作改为检查 `Result`，仅 `error.kind: 'platform'` 时 `console.warn`；`busy` / `cancelled` / `guard` 等失败分类不触发 NavBar 告警（`back()` 栈仅一页仍由 router 自行告警）
- 2026-12-23 12:46:53：全局导航栏策略改 withNavBar 注册
- 2026-12-23 13:19:06：补 `app.createKitApp` 写法与未配 withNavBar 时经共享 app 配置槽懒读注册首页 / tabBar 清单
- 2026-12-25：默认返回图标由文字字符改为 `common.base:move-left` 图标字体（`size="md"`），`backIcon` 覆盖能力不变；对齐微信原生：标题字号 30px、字重 400、左键内距收至 `--mptk-space-3`
- 2026-12-31：补命名档案（`presets` / `extends` / `NavBarPresetMap`）、开放槽位（`left` / `center` / `right` / `scrolled*` / `align` / `availableWidth`）与滚动渐显 `immersed` + `scrollFade`（`headerBase` / `headerScrolled` 分层）；返修托管背景透明、`overlay` 首屏隐藏默认标题、节点标题不包 `Text`、`null` 槽位语义、`center` 优先级与胶囊避让
- 2026-12-31：新增 `extraHeight`（内容区向下加高，内置元素锁胶囊行、自定义槽位占满整高、`KitPage` 遮罩几何同步）与出口 `resolveNavBarExtraHeight`；明确 `overlay` 模式 scrolled 层不自动沿用 `center` 的语义
- 2027-01-01：新增双击回顶 `enableBackToTop`（默认 `true`）/ `onBackToTop`；内置返回 / 首页键与自定义槽位阻止冒泡并重置 `<300ms` 双击计时（与 MotionPress / MotionScale 同口径），`scrollFade` 双层共享计时 ref（`backToTopTapRef`）；`KitPage` 自动注入回顶动作，原生导航栏页走 `MotionScroll` 的 `enable-back-to-top`（WebView 平台限制、无栏 custom 页与显式 `scrollViewId` 边界已写明）
- 2027-01-02：明确首屏 base 层无可见内容时不按导航栏占位；下拉刷新几何回落到 `safeTop` 状态栏口径；`left` / `center` / `right` 自定义槽位容器都不再整块阻断双击回顶，槽位上下文新增 `suppressBackToTopTap(event?)` 供槽内交互元素排除（仅内置返回 / 首页键仍阻断并重置计时）；回顶承诺范围收敛为自定义 `NavBar`（WebView / Skyline 共用同一 JS 点击逻辑）
- 2027-01-02：`left` / `right` 自定义槽位容器与 `center` 一致，不再整块阻断双击回顶（空白区域都能回顶）；只有内置返回键 / 首页键仍 `stopPropagation` 并重置计时；槽内按钮统一用 `ctx.suppressBackToTopTap(event)` 排除
- 2027-01-02：修复长标题不截断被胶囊遮挡——`<Text className="mptk-navbar__title">` 补 Skyline 原生 `overflow="ellipsis"` + `maxLines={1}`；`.mptk-navbar__title` 补 `flex-shrink: 1` / `min-width: 0` / `max-width: 100%`；`.mptk-navbar__icon` 补 `flex-shrink: 0`；居中与左右对齐均保留 `--mptk-space-2` 与胶囊之间的呼吸间距
