# 统一配置

本库把「名字对应一个值」的项全部收进一份配置：基础色板、随主题的语义色、不随主题的刻度（字号行高 / 间距 / 圆角 / 控件高度 / 动效 / 层级 / 描边）、组件视觉值、运行时默认与微信窗口字段。唯一真源是项目根 `kit.config.mjs`（库侧默认表）与消费方项目根同名的差异文件，两边是**同一种形状**。

配置的边界按「谁来消费」判定，不按「好不好看」判定：

| 进配置 | 不进配置 |
|---|---|
| 宿主会改、且 WXSS / TS 读得到的值：颜色、刻度、组件几何与动效、运行时策略、窗口字段 | 纯 CSS 关键字与算法常数（`display` / `position` / `flex 方向` / `100%` / `50%` / `currentColor`）、图标字形码、`env(safe-area-inset-*)` 平台函数、演示站专用值 |

原因是微信小程序 WXSS 不能在运行时读 JS 配置：值必须在 Sass / TS 编译前变成 CSS 字面量与 TS 字面量。因此生成挂在**编译链第一步**，由库自己写好，消费方不需要敲任何命令。

**库侧**生成物（`src/design/_tokens.scss`、`_keyframes.scss`、`src/design/kit-config.generated.ts`、`src/config/kit-config.generated.ts`）仍落仓库源码目录，头上有「请勿手改」与输入指纹。**消费方 `src/` 不再落任何生成物**：`HOST_KIT_CONFIG` 走虚拟模块 `mp-taro-kit/config/generated`（`resolveId` + `load`，运行时内联进 `app.js`，由 `createKitApp` 自动注入）；主题基础样式由插件按 `theme` 字段读取库产物 `dist/theme/{light,dark,auto}.rpx.css` 并前插到 `app-origin` 样式层，宿主差异覆盖层后插，消费方不需要手写主题 import（仅小程序：H5 产物没有 `app-origin`，需宿主自己 import `dist/theme/*.css` 对应的主题出口），`app.wxss` 保持 Taro 原生纯 `@import` 入口（Skyline 只认文件头的 `@import`）。**窗口主题默认不接管**：只有宿主在自己的 `app.config.ts` 写 `darkmode: true`，插件才把 `themeLocation` 与窗口背景 `@` 变量补进 `app.json`、把 `theme.json` emit 到 `dist/`；没写就一个主题字段都不碰。导航栏字段不代写，由宿主按需声明。只有演示站配置页 / 色板页的 `kit-config.generated.ts`、`kit-swatches.generated.scss` 仍显式落 `demo/src`（`mptk-gen-config --demo-assets`），普通宿主不生成。

## 接口 / 导出

| 出口 | 形态 | 说明 |
|---|---|---|
| `mp-taro-kit/config` | ESM / CJS / `.d.ts` | 运行时配置契约：`KitConfig`、`KitConfigDefaults`、`defineKitConfig()`、`setKitConfig()`、`getKitConfig()`、`DEFAULT_KIT_CONFIG`。落点是 `dist/config/kit-config.*`；store 另作状态底座一级域，不为配置再建新域。 |
| `mp-taro-kit/config/generated` | `.d.ts` + 空 stub（ESM/CJS） | 虚拟模块的静态契约：`HOST_KIT_CONFIG`。运行时由 `mp-taro-kit/plugin` 用 `resolveId` + `load` 提供字面量，不落文件；物理 stub 只为满足 exports 出口规则与 TS 解析。由 `createKitApp` 内部读取注入，宿主 app 入口无需手动 import。 |
| `mp-taro-kit/icon/host-packs` | `.d.ts` + 空 stub（ESM/CJS） | 宿主自定义图标库注册表的静态契约与物理 stub；`mp-taro-kit/plugin` 在宿主构建期用虚拟模块替换为 `icons.packs` 生成结果，由 `mp-taro-kit/icon` 内部合并进 `iconPacks` / `iconNamesByPack` / `iconClassNamesByPack`。 |
| `mp-taro-kit/plugin` | ESM / CJS / `.d.ts` | Taro 4 构建插件。`@tarojs/service` 用 `resolve.sync()` 加载插件，不认 `package.json#exports` 子路径，因此包根另有物理入口 `plugin/index.js` 转发到 `dist/plugin/index.cjs`；两条路是同一份实现。 |
| `mptk-gen-config` | CLI（`dist/config/cli.mjs`） | 生成器。发布包默认 `--host`：用默认表 ⊕ 差异算出宿主三件套；`--print` 以 JSON 输出到 stdout 供 Taro 插件同步取用（不写盘），也是插件的常规通道；不带 `--print` 则仍落盘到 `--out`（仓库内迁移 / 排障用）。`--demo-assets` 单独生成演示页需要的 2 份展示数据；`--check` 按当前模式只比对不写盘，host 走内存产物。`--lib` 需要库源码模板，只在 mp-taro-kit 仓库内可用。三个模式互斥。CLI、纯函数依赖 `dist/config/lib/*` 与默认表 `dist/config/defaults.mjs` 一起随包发布。 |
| `mp-taro-kit/design` | ESM / CJS / `.d.ts` | `CONTROL_SIZE_DEFAULT`，由生成器写成 design 层字面量；design 层不运行时 import 其他能力域，只读同层生成物。 |

`--mptk-*` 变量名、三条 `theme/*` CSS 出口（`light` / `dark` / `auto`）、exports 子路径、props 名与命令式 API 名是对外契约。

## 配置形状

配置文件是原生 ESM（`.mjs`，不依赖 `type: module`），`export default` 一个对象，顶层只有八个键（另加 `schemaVersion`）。只写要改的键，其余吃库默认；不建配置文件也行。**叶子键就是最终公共名**：分组只做导航，不参与改名；同一个叶子出现在同一 IR 目标（含最终发进 `@mixin base` 的 `foundation` / `component.<ns>.geometry|motion|raw` / `foundation.internals`）会在归一化阶段当场报错，不会静默让后写的覆盖前写的。

| 顶层键 | 形状 | 职责 |
|---|---|---|
| `schemaVersion` | `4` | 形状版本。4 去掉 `runtime.ui` 中间层（`controlSizeDefault` / `toast` 直接挂 `runtime.*`，与运行时同槽）；旧形状不兼容，误传会报「未识别的键」。 |
| `theme` | `'auto'`（默认）/ `'light'` / `'dark'` | 构建期主题样式打包模式。`auto` 明暗两套都打包并支持 `theme.setThemeMode` 切换；`light` / `dark` 只打对应一套、体积更小且不可切。 |
| `primitives` | `{ light, dark }` 两套色板 | 原始色值，只写一次；语义色用 `@name` 引用它。 |
| `semantic` | `{ light, dark }`，内分 `palette` / `role` | `palette` 是色相与灰阶 API（组件可直接用），`role` 是语义角色（fg / surface / border / 业务色 / 控件轴）；两档键同名同数。 |
| `foundation` | `typography` / `spacing` / `radius` / `size` / `motion` / `opacity` / `elevation` / `layer` / `border` / `internals` | 不随明暗变化的刻度与内部常量，生成到 `@mixin base`；`internals` 只减不增。 |
| `component` | `<命名空间>.{ color.light, color.dark, geometry, motion, raw }` | 每个组件一个命名空间；颜色走主题 mixin，几何 / 动效 / `raw`（无细分的原文令牌）走 `base`。 |
| `runtime` | `controlSizeDefault` / `toast` / `buttonColor` / `dialog` / `request` / `router` / `storage` / `http` / `loading` / `kitPage` | JS 运行时策略，作者路径与运行时读取槽同名（不再有 `runtime.ui` 中间层），生成 `DEFAULT_KIT_CONFIG` 与宿主运行时补丁。`request` 是请求超时与默认请求头，`router.warn` 是路由开发期告警，`storage.prefix` 是存储键前缀，`kitPage` 是页面内置滚动与下拉刷新默认项。 |
| `platform` | `page` / `surface` / `weapp.window` | 页面壳（页面底色与默认正文，独占 `@mixin page`）、编译期页面底色、微信窗口字段。 |
| `icons` | `{ packs: [{ id, source, prefix }] }` | 宿主自定义图标库注入。`id` 用 `命名空间.库名[.color]` 且不得与内置库重名；`source` 是 `https://` / `//` CSS 链接或相对项目根的本地 `.css` 路径；`prefix` 是图标类前缀（以短横结尾，须与 CSS 解析结果一致）。由插件在宿主构建期生成注册表与字体样式，详见[图标字体](icons.md)。 |

两条硬边界：

- **主题由保留键决定，不由分组名决定**：只有 `component.<组件>.color.light` / `.color.dark` 会进 `light` / `dark` mixin；把颜色写进 `geometry` 会在 `page` 上按明档解析后被固定，`.mptk-dark` 改 `--mptk-fg` 不再生效。
- **只允许向下引用**：`component → semantic → primitives`。`semantic.palette` 可被组件直接引（色相就是 API），`--mptk-gray-*` 这类色阶只许 `role` 引。

## 值形态

| 形态 | 写法 | 行为 |
|---|---|---|
| 字面量 | `'24px'`、`'#3b5bdb'` | 原样写进 CSS / JSON / TS；长度按 Taro 默认 `designWidth: 750` 的稿面 px 写。 |
| CSS 运行时别名 | `'var(--mptk-radius-md)'` | 原样保留，运行时跟随宿主覆盖。 |
| 配置层别名 | `'@blue'`、`'@light:gray-2'` | 生成时解析到当前 / 指定色板的字面量；别名成环当场报错。 |
| 派生指令 | `{ derive: 'mix', from: '--mptk-blue', toward: '#000', amount: 0.15 }` | 构建期算出字面量，产物里不留指令。 |

长度字面量是 750 稿 px（`1px → 1rpx`），视觉 pt 为数值的一半；组件对外 JS 数字尺寸同样按 750 稿口径输出（`rpx` / 多端 `Taro.pxTransform`，字符串原样透传），仅原生 API / 测量返回的运行时逻辑 px（安全区、导航栏、`boundingClientRect`）不套这条换算。生成物按去向分两种单位：库侧源模板 `src/design/_tokens.scss` 经构建编出的 `dist/theme/*.css` 等主产物保持 px，交给宿主 pxtransform 换算；插件拼进 `app-origin` 的注入形态（`dist/theme/*.rpx.css` 与宿主覆盖层）在构建期就换成 rpx（晚于 pxtransform，留 px 会整站放大一倍），配置里始终只写 px，换算不归作者管。

### 派生规则

凡是能从主值算出来的档都写派生指令，不许手写第二份；换品牌色时只改 `primitives`，派生档一起跟随。

| 规则 | 字段 | 允许范围 | 说明 |
|---|---|---|---|
| `onSolid` | `from` | `light` / `dark` | 实心底上的字：在白与 `runtime.buttonColor.inkOnBrightAccent`（默认 `#1f2328`）之间取对比度更高的，低于 `minTextContrast`（默认 4.5）构建失败。 |
| `soft` | `from`、`alpha` | `light` / `dark` | 主色 + 固定透明度（明 `.08`、暗 `.12`），产物形如 `rgba(59, 91, 219, .08)`。 |
| `mix` | `from`、`toward`、`amount` | `light` / `dark` | 在 sRGB 里朝 `toward`（`#000` / `#fff`）插值一档；悬停明 `.15` / 暗 `.23`，按下明 `.3` / 暗 `.44`。 |
| `ratio` | `from`、`times` | 任意组 | 数值长度按倍数缩放，`px` 取整；Switch 五档宽度由高度按 52:32（`1.625`）算出。 |

约束：`from` 必须是**同组**、已解析成字面量的键（可以引 `@blue` 这样的别名，但不可以引另一条派生，避免算值依赖顺序）；颜色派生只允许写在 `light` / `dark`，几何派生写在 `component.<组件>.geometry` 或 `foundation`；参数非法（透明度不在 0–1、目标色不可解析、倍数非正、源值不是长度）当场报错。

## 示例

一次性接入（`taro init` → `pnpm add mp-taro-kit` 之后，只做这一次）：

```js
// config/index.js
export default {
  plugins: ['mp-taro-kit/plugin'],
}
```

宿主 app 入口只需一行 `app.createKitApp(App)`：`createKitApp` 自动读取插件生成的虚拟模块并注入配置，主题样式也由插件按 `theme` 自动打包；`src/` 里不放任何生成文件，也不需要手写 `import 'mp-taro-kit/theme/...'`：

```ts
// src/app.tsx
import app from 'mp-taro-kit/app'

export default app.createKitApp(App)
```

`setKitConfig` 仍作为高级手动 API 保留。配置差异会在 `createKitApp` 其余装配读取前生效；若手动调用 `setKitConfig` 覆盖，则需自行保证在读取前完成。

之后日常只改项目根的差异文件，保存即自动重算并重编译。差异文件与库默认表同形状，例如把转圈周期放慢、关掉内置等待 UI：

```js
// kit.config.mjs
export default {
  component: {
    spinner: {
      geometry: { '--mptk-c-spinner-rotate-dur': '.9s' },
    },
  },
  runtime: {
    loading: { defaultUi: false, showDelay: 400, hideDelay: 200 },
  },
}
```

`runtime.loading.showDelay` / `hideDelay` 控制库内置角标的出现与消失时机（毫秒，默认都是 120）：

| 键 | 含义 | 取值 |
|---|---|---|
| `showDelay` | 计数从 0 变正后等多久才亮角标。在这段时间内结束的请求不会出现角标 | `>= 0` 的毫秒数，0 表示立即亮 |
| `hideDelay` | 计数归零后再等多久才隐藏。这段间隙里来的新请求会把隐藏取消，角标连续亮着 | `>= 0` 的毫秒数，0 表示立即收 |

两者解决的是不同问题：`showDelay` 挡「请求很快、角标闪一下」，`hideDelay` 挡「两个请求之间的间隙里角标眨一下」。改一个不影响另一个；单次请求不计数仍用 `loading:false`，与这两个值无关。

取值校验发生在**构建期**（`kit.config.mjs` 及宿主差异文件，`-1` / 字符串当场报错，`0` 合法）；运行时 `setKitConfig()` 与其它键一样只写生效槽、不做校验，直接传非法值会原样进计时器。

`runtime.loading.bottomOffset`（默认 `0`）给内置角标一个额外的底部上移量，解决自定义 tabBar（如 120rpx）遮住左下角角标的问题：

| 键 | 含义 | 取值 |
|---|---|---|
| `bottomOffset` | 角标 `bottom` 在现有基线（注入的安全区值；无安全区真值时是 `--mptk-space-4`）之上额外叠加的上移量。运行时以 `${n}rpx` 进 inline `calc()`，与 750 稿 / 自定义 tabBar 同单位，不用固定 px | `>= 0` 的有限数，默认 `0` = 不偏移 |

全局值对所有开了 `defaultUi` 的页面生效；单个 `KitPage` 可用 `loadingBottomOffset` 覆盖：不传（`undefined`）回落全局，显式传 `0` 覆盖全局为 0，见 [KitPage](app.md#页面壳kitpage)。偏移只作用于默认角标的定位，不影响计数、显隐延迟与其它 loading 表现；全局和页面都为 0 时不写 inline 定位，位置与旧版完全一致。

`runtime.toast.bottomOffset`（默认 `0`，作者树与运行时同槽）给底部 Toast 一个额外上移量，解决自定义 tabBar 遮住底部提示的问题：

| 键 | 含义 | 取值 |
|---|---|---|
| `bottomOffset` | 仅 `position: 'bottom'`：底部层 `padding-bottom` 在现有基线（注入的安全区值 + `edgeInset` 的 16px 逻辑值）之上额外叠加的上移量，运行时以 `calc(${inset}px + ${n}rpx)` 输出，与 750 稿 / 自定义 tabBar 同单位，不走 `pxTransform` | `>= 0` 的有限数，默认 `0` = 不偏移；构建期校验，负数 / 非数当场报错 |

全局值对所有页面的底部 Toast 生效；单个 `KitPage` 可用 `toastBottomOffset` 覆盖：不传（`undefined`）回落全局，显式传 `0` 覆盖全局为 0，见 [KitPage](app.md#页面壳kitpage)。偏移不进 Toast 状态与 `getToastConfig()` 快照，top / center 位置不受影响；全局和页面都为 0 时输出的 `padding-bottom` 与旧版逐字一致。运行时 `setKitConfig()` 与其它键一样不做校验，`ToastHost` 对负数 / `NaN` / `Infinity` 统一按 0 收口。

`runtime.kitPage` 是 `KitPage` 内置滚动壳与下拉刷新的全局默认，6.x 为保持旧页面兼容默认不开启内置滚动，宿主在 `kit.config.mjs` 打开后全页生效：

| 键 | 默认 | 含义 |
|---|---|---|
| `scroll` | `false` | 是否默认启用内置滚动壳；单页用 `scroll={false}` 关闭，或传对象覆盖对应项 |
| `lowerThreshold` | `50` | 触底阈值（px，沿用 `scroll-view` 的 `lower-threshold`） |
| `showScrollbar` | `false` | 滚动条显隐（默认隐藏）；Skyline 不显示滚动条，WebView 按该值生效 |
| `safeAreaBottom` | `true` | 底部安全区是否作为滚动内容尾距（页面自己已加尾距时可关） |
| `bounces` | `false` | 到顶/到底弹性回弹；默认 `false`（未配置刷新/二楼时不拉出底色），显式 `true` 恢复弹性 |
| `pullDownRefresh.style` | `'base'` | 下拉刷新默认样式；`base` / `native-black` / `native-white` 保留三档类型兼容，统一走内置底座指示器 |
| `pullDownRefresh.threshold` | `76` | 触发刷新的下拉距离（px，28px 圆环上下各 24px 留白） |
| `pullDownRefresh.maxDistance` | `152` | 自定义指示器位移上限（px，保持 `2 × threshold`），只约束自定义指示器绘制（按 `leadingInset + maxDistance` 生效） |
| `pullDownRefresh.maxOverscroll` | `null` | 整页物理越界上限（px）；`null` 由运行时自动推导：纯刷新 `triggerSnap + max(round(视口高 × 0.45), 320)`（与 `maxDistance` 彻底解耦），二楼满足阈值蓄力与面板高度；显式 > 0 数值优先 |
| `pullDownRefresh.backgroundHeight` | `null` | 纵向渐变 / 露出画布的显式高度（px）；`null` 对齐 `max(triggerSnap, refreshSnap)`；显式 > 0 数值覆盖 |
| `pullDownRefresh.safeTop` | `'auto'` | 无导航栏（含首屏顶部未展示导航栏）自定义页顶部避让：只改顶部避让起点，停驻槽高与触发/停驻相对位置和有导航栏时一致（默认圆环 `max(threshold, ringSize)`，自定义指示器 `max(threshold, 56)`）；`'auto'` 只避让状态栏、`'status-bar'` 同 `'auto'`（兼容旧配置）、`'none'` 不避让、显式 >= 0 数值按 px 避让。仅「`navigationStyle: custom` 且首屏顶部无可见导航栏/顶部区」分支生效（含传了 navBar/scrollFade 但首屏透明层无可见内容） |
| `pullDownRefresh.damping` | `1` | 下拉跟手阻尼（> 0） |
| `pullDownRefresh.offsetY` | `0` | 指示器垂直偏移（750 稿 rpx） |
| `pullDownRefresh.haptic` | `true` | 刷新满圆轻震一次 |
| `pullDownRefresh.background` | `null` | 露出区底板背景：纯色串、线性渐变 `{ type: 'linear', direction: 'horizontal' \| 'vertical', stops }` 或明暗双色 `{ light, dark }`（两项可为色值或渐变）；`null` 回落语义 token（有导航栏 `--mptk-surface-1`、无导航栏 `--mptk-surface-base`）；纵向渐变按 `backgroundHeight`（默认 `max(triggerSnap, refreshSnap)`）设 `background-size` 并以末色兜底超拉区，末色不再参与波浪唇边取色 |
| `pullDownRefresh.backdropBackground` | `null` | 兼容字段：仅作二楼底层容器的显式覆盖（`background` 未传时顶替露出区底板），纯刷新不再用它顶替 `background` 或 `waveColor` |
| `pullDownRefresh.waveColor` | `null` | 下层波浪唇边（及 `panel` 二楼左下/右下补底小圆角）填充色；纯色串或 `{ light, dark }`；`null` 回落 `--mptk-surface-base`，与 `background` 正交互不劫持 |
| `pullDownRefresh.wave` | `{ visible: true, height: 118 }` | 波浪显隐与高度（750 稿 rpx，内联 `--mptk-wave-h` 驱动；单层反转实色 SVG，无 bleed） |
| `pullDownRefresh.ring` | `{ size: 28, thickness: 2.6, color: 'var(--mptk-business)', startOffset: null, spinDuration: 750 }` | 圆环尺寸 / 线宽 / 颜色（语义色或色号）/ 起始偏移（`null` 按安全底距动态推导）/ 旋转周期（ms） |
| `pullDownRefresh.transition` | `{ settleMs: 240, retractMs: 380 }` | 刷新停驻与回缩时长（ms） |
| `secondFloor.threshold` | `null` | `null` 按视口动态推导（默认约 `27%` 屏高）；显式 > 0 数值（px）优先 |
| `secondFloor.closeThreshold` | `80` | 二楼内上推关闭的阈值（px，对齐微信默认 `80`） |
| `secondFloor.scrollEnabled` | `true` | 处于二楼状态时是否允许继续滚动 |
| `secondFloor.damping` | `1` | 二楼跟手阻尼（> 0） |
| `secondFloor.panelRadius` | `'var(--mptk-radius-lg)'` | `panel` 底部圆角：number 按 750 稿 rpx，string 透传；`0` 视为直角并跳过补底遮挡条 |
| `secondFloor.panelCornerBackground` | `null` | 补底遮挡条底色；`null` 回落 `waveColor`（`secondFloor.waveColor` > `pullDownRefresh.waveColor`），再回落 `--mptk-surface-base` |
| `secondFloor.background` / `backdropBackground` | `null` | 二楼面板底色 / 底层 backdrop 兼容覆盖；`null` 分别回落 `--mptk-surface-3` / 页面底色 |
| `secondFloor.waveColor` | `null` | 二楼反转波浪唇边及 `panel` 二楼下两角补底色；`null` 回落 `pullDownRefresh.waveColor`，再回落 `--mptk-surface-base` |
| `secondFloor.indicatorOffsetY` / `indicatorStartOffset` / `indicatorFadeRange` / `switchRange` | `26` / `null` / `40` / `0` | 二楼指示器垂直偏移（750 稿 rpx）/ 起始偏移（`null` 按底距）/ 渐隐区间（px）/ 圆环→箭头过渡段宽度（px，`0` 临界直切） |
| `secondFloor.indicatorColor` / `indicatorActiveColor` | `null` | 指示器未就绪 / 就绪态颜色（纯色或明暗双色；`null` 分别回落内置灰与圆环色） |
| `secondFloor.closeButton` | `{ iconSize: 28, bottom: null, text: null }` | 关闭按钮外观：`iconSize`（px）、`bottom`（`null` 用默认 / number 按 750 稿 rpx / string 透传）、`text`（`null` 用顶层 `closeText`）；可写布尔覆盖默认对象 |
| `secondFloor.preview` | `{ start: '4%', hintEnd: '22%', minOpacity: 0, hintOpacity: 0.09, maxOpacity: 1, minScale: 1, maxScale: 1, guideOpacity: 0.6 }` | 二楼预览起点 / 暗示段终点（number 按 px，string 支持 rpx / px / 视口百分比）、透明度区间与缩放区间（默认 `minScale: 1` 拉开即满宽；需放大进入可配 `0.74` 等 `>= 0` 数值） |
| `secondFloor.transition` | `{ durationMs: 320, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)', waveFlattenMs: 340 }` | 二楼开合与引导收回时长 / 缓动 / 波浪压平收没时长（ms） |
| `secondFloor.guide` | `{ delayMs: 300, offset: '33%', duration: 2000, stopOnOpen: true }` | 引导通用外观与时序预置（页面 `secondFloor.guide` 的 `id` / `handle` 与字段覆盖它） |
| `secondFloor.pinned` / `secondFloor.readyText` | `true` / — | 保留兼容键（`<MotionScroll>` 统一停驻展开，二楼阈值由 `threshold` 决定） |

`maxOverscroll` / `backgroundHeight` 为 `null` 时由运行时按触发点（`triggerSnap`）与视口自动推导；`safeTop` 只决定无栏 custom 页的顶部避让起点（默认 `'auto'` 只避状态栏，不改停驻高度与相对位置）；默认背景色统一收口到语义 token，露出区底板（`background`）与波浪唇边 / `panel` 二楼下两角（`waveColor`）两层正交：`null` 时有导航栏底板回落 `--mptk-surface-1`、无导航栏回落 `--mptk-surface-base`，唇边一律回落 `--mptk-surface-base`，纵向渐变按可见刷新高度对齐并以末色兜底超拉区，不再硬编码明暗色值。覆盖顺序固定为三层字段级合并：页面级 `KitPage` props > 应用级 `withPullDownRefresh` / `withSecondFloor` 策略 > `runtime.kitPage` > 底座硬编码兜底，嵌套对象（`wave` / `ring` / `transition` / `preview` / `closeButton` / `guide`）逐字段合并、不是整对象替换；下拉刷新与二楼是否开启分别由页面传 `pullDownRefresh={{ onRefresh }}` / `secondFloor={{ content }}` 决定（二者可独立开启，也可同时组合）。完整语义见 [KitPage](app.md#页面壳kitpage)。

`runtime.request` / `runtime.http` 同样作用于应用级**命名实例**（`createKitApp` 的 `http: withHttp({ instances })` 与 `http.configureHttp({ instances })` 建出的实例）：超时、默认请求头、`loading` 与 `dedupe` 都按「单次 > 实例 > 配置」解析，每个命名实例各自读同一份配置真源、彼此的缓存 / 去重 / 鉴权仍隔离，见[请求能力](http.md#应用级命名实例)。

`runtime.http.dedupe` 是请求层的并发去重开关（`boolean`，默认 `true`）：同一 `createHttp` 实例里 transport 口径完全相同（方法、最终 URL（含 `params`）、`data`、请求头、`timeout`、`responseType` / `dataType` / `enableCache`）的 GET / HEAD 同时在飞时只发一次，后到的调用方共享同一次底层请求，settle 即拆（只合并「在飞」，不是缓存）。命中时两个调用方拿到**同一份 `data` 引用**（各自包成独立 `Result`），各自的后处理必须按只读对待，不要就地改 `ctx.data`。带 `signal` 的请求不参与；POST / PUT / PATCH / DELETE 与上传一律不合并。覆盖顺序是单次 `api.get(url, { dedupe: false })` > 实例 `createHttp({ dedupe })` > 配置 `runtime.http.dedupe`，`false` 是有效覆盖值。`beforeRequest` / `beforeSend` 注入的时间戳 / 签名头不进缓存键与去重键，不会为此拆开合并；`enableCache: false` 与不传、`dataType: 'json'` 与省略同理，都会因口径不同而保守拆分。它和平台缓存（`enableCache`）是两件事：前者省掉重复的并发发送，后者让微信网络栈按响应头复用已经落地的响应。行为口径见[对外出口](exports.md)。

`--host` / `--demo-assets` 共用以下可选参数（插件已按 Taro 项目结构自动传好，只有非标准目录才需要显式声明）：

| CLI 参数 | 默认 | 说明 |
|---|---|---|
| `--root` | `process.cwd()` | 消费方项目根。 |
| `--config` | 发布包：`<root>/kit.config.mjs`；仓库内 `--host` / `--demo-assets`：`demo/kit.config.mjs` | 宿主差异文件，形状与库默认表相同的七键作者树。仓库根的同名文件是库默认表，不是演示站差异。 |
| `--out` | 发布包：`src`；仓库内：`demo/src` | 生成物目录，相对项目根；Taro 插件传 `src`。 |
| `--defaults` | 发布包：CLI 同目录的 `defaults.mjs`；仓库内：`<root>/kit.config.mjs` | 库默认表；仓库内没有随包发布的 `defaults.mjs`，直接读作者树。 |

### 返回 / 输出

| 产物 | 由谁生成 | 用途 |
|---|---|---|
| `src/design/_tokens.scss` | `--lib` | `box-sizing` / `page` / `base` / `surface` / `light` / `dark` 六个 mixin 的声明体，由哨兵注释定位替换；主题出口逐字不动。 |
| `src/design/_keyframes.scss` | `--lib` | 关键帧百分比的 Sass 变量：CSS 选择器不能写 `var()`，组件用 `#{}` 插值，值仍来自配置。 |
| `src/design/kit-config.generated.ts` | `--lib` | design 层常量字面量。 |
| `src/config/kit-config.generated.ts` | `--lib` | `DEFAULT_KIT_CONFIG` 与显式 `KitConfigDefaults` 接口。 |
| `dist/app-origin.wxss` 尾部（内存 `themeCss`，无独立文件） | `--host` + 插件 `generateBundle` | 站点覆盖层，按最终生效值写差异：`primitives` 改动连同派生色一起落到明 / 暗档；`platform.page` 的明档值落到 `page {}`、别名解析出的暗档差异写进 `.mptk-dark`，并由 `.mptk-light` 恢复明档；`platform.surface` 转成 `--mptk-surface-base`，不给 `page` 写死 `background-color`；关键帧 internals 不写这里。纯 CSS，不带 Sass 注释，由插件追加到 Taro 生成的 `app-origin.wxss` 末尾；`app.wxss` 仍是纯 `@import` 入口。 |
| `dist/theme.json`（`--print` 内存 `themeJson`） | `--host` + 插件 emit | 微信官方窗口主题四字段（`bgColor` / `bgTxtStyle` / `navBgColor` / `navTxtStyle`）。**只有宿主 `app.config.ts` 写了 `darkmode: true` 且没有自带 `themeLocation`** 时，插件才把它 emit 到产物根，并给 `app.json` 补 `themeLocation` 与缺失的窗口背景 `@` 变量；宿主显式写过的字段不覆盖，导航栏字段不代写。没写 `darkmode` 时完全不碰 `app.json`。 |
| `src/<宿主>/kit-config.generated.ts` | `--demo-assets`（可选） | `KIT_CONFIG_ROWS` / `KIT_CONFIG_BY_KEY`：全量键、中文名、英文键、单位、当前生效值、分组（含 `page.*` / `surface.*`）；明暗不同的别名值显示为「明 … / 暗 …」，不再只显示明档；另给 `KIT_SWATCH_HUES` / `KIT_SWATCH_TIERS` / `KIT_SWATCH_GRAYS` 三个展示清单，供配置页与设计基础页遍历。普通宿主用不到，不生成。 |
| 虚拟模块 `mp-taro-kit/config/generated`（内存 `runtimeJs`） | `--host` + 插件 `resolveId`/`load` | `HOST_KIT_CONFIG`：最终生效的 `runtime` 与解析后的 `window` 字面量，由 `createKitApp` 自动读取并交给 `setKitConfig()`；CSS 只能管编译期外观，JS 运行时策略靠它同源。不落文件，内联进 `app.js`。 |
| 虚拟模块 `mp-taro-kit/icon/host-packs`（内存 `hostIcons.js`）与 `app-origin` 尾部 `hostIcons.css` | `--host` + 插件 `resolveId`/`load` / `generateBundle` | 宿主 `icons.packs` 经生成期校验后的注册表与 `@font-face` / 类名样式；注册表并入 `iconClass`，样式按 rpx 注入层口径追加到 `app-origin`，`@font-face` 按需加载。本地 CSS 由 `watchChange` 监听重算。 |
| 主题基础样式：主产物 `dist/theme/{light,dark,auto}.css` 由库构建产出并保持 px；插件注入层读同目录的 rpx 变体 `dist/theme/{light,dark,auto}.rpx.css` | 库构建产出主产物；`--host` + 插件 `generateBundle` 读取 rpx 变体并前插到 `app-origin` 样式层 | 按 `theme` 字段读取对应主题产物注入，消费方无需手写主题 import。固定单色（`light`/`dark`）只打一套并在运行时锁定模式，`auto` 明暗都打并支持运行时切换。 |
| `src/<宿主>/kit-swatches.generated.scss` | `--demo-assets`（可选） | `@mixin demo-swatches`：`light` 组每个颜色 token 一条 `.demo-swatch--*` 规则，取值一律 `var(--mptk-*)`。接演示页的宿主 `app.scss` 只 `@use` 并在原位置 `@include`，不另写色相 / 档位 / 灰阶清单。普通宿主用不到，不生成。 |

当前规模（生成器实测）：作者树 709 个叶子（不含 `schemaVersion`）；生成 430 条 CSS 自定义属性声明、299 个去重公共名，其中 `light` / `dark` 各 131、`base` 168（含 38 条 `internals` 与全部组件几何）；5 个关键帧停靠点只出 Sass 变量、不进公共名。

`--check` 不是「重跑生成器再字符串自比」：它用独立期望算法（不调渲染函数）比对产物，并做变异测试 —— 改一个键必须且只能 diff 目标声明。`--lib` / `--demo-assets` 仍按哨兵从落盘文件独立抽声明核对；`--host` 改在内存产物上核对（`themeCss` / `themeJson` / `runtimeTs`），不再要求消费方 `src/` 下有生成物。输入指纹（默认表 / 宿主差异 / 生成器核心 / 插件 / CLI 的 sha256）随 `--print` 输出，消费方产物刷新由构建链保证（改配置触发重编，`app.json` / `theme.json` / `app.wxss` 随配置变）；库侧产物刷新仍由 `dist/.source-manifest.json` 的源码/产物双指纹门禁守护。`scripts/check.mjs` 对三种模式各跑一次，纳入 `pnpm test` 与 `pnpm run guard`。

### 错误 / 抛出

| 场景 | 行为 |
|---|---|
| 同时传多个生成模式（`--lib` / `--host` / `--demo-assets`） | 报「不能同时传」，不静默选一种让门禁失去意义。 |
| 顶层键不在八个之内（含旧九组形状） | 报「未识别的顶层键」，不静默按别的意思生效。 |
| `icons.packs` 重名、source / prefix 非法、拉取或校验失败 | 报出包 id 与具体原因，宿主构建中止，不写出半套图标注册表。 |
| `theme` 不是 `'auto'` / `'light'` / `'dark'` | 生成前报错，不写出错误的主题产物。 |
| 同一个叶子出现在同一 IR 目标（含同一 `@mixin base`） | 报出键名与两个归属，配置写重了必须自己决定放哪。 |
| 明暗键不同名同数、档位未严格递增、运行时数值非法 | 生成前拦下，不写出半套产物。 |
| 派生指令不认识、`from` 不在同组、引用另一条派生、参数非法 | 报出「组.键」与具体原因。 |
| 配置层别名指向不存在的色板项，或别名链成环 | 报出别名与链路。 |
| 生成物与配置漂移 | `--check` 报出期望 / 实际 hash 与修复动作；不写盘。 |
| 构建期生成失败 | 插件抛带完整子进程输出的错误，构建中止，不静默吃旧值。 |

## 生成链与消费方操作边界

| 环节 | 谁做 | 消费方要做什么 |
|---|---|---|
| 库默认表 → `_tokens.scss` → `dist/theme/*.css` | 库发布前 `pnpm run build` 自动跑 `--lib` | 无感 |
| 宿主差异 → 虚拟模块 `HOST_KIT_CONFIG` + `dist/theme.json` + `app-origin.wxss` 尾部覆盖层 | Taro 插件 `onBuildStart` / Vite `buildStart` 用 `--print` 取内存产物并缓存；`resolveId`/`load` 提供虚拟模块，`generateBundle` 按平台注入 CSS / emit JSON / 补 `app.json`；`watchChange` 监听 `kit.config.mjs` 并重算 | 保存配置文件即可，`src/` 不变 |
| 演示资产 → `kit-config.generated.ts` / `kit-swatches.generated.scss` | 只有接演示页时显式跑 `mptk-gen-config --demo-assets`；本仓库 `pnpm run build` 已为 demo 自动执行 | 不接演示页则无需任何动作 |
| CI 一次性构建 | 同一次 `taro build` 内完成 | 无需额外步骤 |

消费方**不用**：敲 `gen:config`、在 scripts 里串 `&&`、靠 pre/post 钩子、重启 watch、改构建配置、`src/` 下放任何生成物。一次性动作只有一处：`config/index.js` 的 `plugins: ['mp-taro-kit/plugin']`（`HOST_KIT_CONFIG` 由 `createKitApp` 自动读取注入；主题基础样式与覆盖层均由插件注入 `app-origin` 样式层，无需手写 import 或 `@use './app-theme'`；演示站的 `app.tsx` 与 `app.scss` 已是该形态）。npm 包只发布 `dist` / `plugin` / `README.md`，不附带 `demo/`；只有手动从仓库源码复制配置页 / 色板页时，才需要额外显式跑 `mptk-gen-config --demo-assets`，`--check` 也按这个模式核对两份展示数据。本仓库内的 `pnpm gen:config` 会一次跑完 `--lib` 与 `--demo-assets` 两个入口（宿主三件套不落盘，由演示站构建时插件经 `--host --print` 内存生成），与 `pnpm run build` 的产物一致。

插件对外只有一个用户可选项：`plugins: [['mp-taro-kit/plugin', { sharePages: ['pages/home/index'] }]]`（`root` / `config` 为内部默认值，一般不用传）。`sharePages` 是分享白名单，条目写相对项目根的页面路径（可省扩展名）或路由，大小写不敏感；页面自己没写 `useShare`（例如统一在本地自定义 hook 里声明分享）时靠它显式打开，不写就只能按页面自身源码判定。此外插件还会维护 `project.config.json` 的 `compileWorklet / es6 / enhance` 与 `setting.babelSetting.ignore`（跳过非 `mptk-native/` 产物的二次 Babel 转译与微信侧压缩，详见[Skyline 渲染引擎](../dependencies/skyline-rendering.md#双端能力分流规范-a-类-worklet-原生桥--b-类纯-react)）。

Taro 4 的 `Kernel` 只读配置里列出的 `plugins` 名单并逐项 `resolve.sync`，不扫描 `node_modules`；`@tarojs/plugin-` 前缀只是命名约定，不是自动发现；pnpm 默认不执行依赖安装脚本，所以「装包时自动写这一行」不可靠。项目模板预置、`mptk init` 命令、`postinstall` 写配置都不采用。webpack 编译器的宿主不在本插件的 Vite watch 链路内，`onBuildStart` 仍会生成，但保存配置不会自动重算，需统一要求 `compiler: 'vite'`。

组件样式（`src/**/style/*.scss`）与演示站 `app.scss` 的设计取值已全部改走 `var(--mptk-*)`：数值、尺寸、颜色、时长、角度、层级、函数式取值与动画关键字都来自配置；只保留布局枚举关键字、图标字形码与平台函数。`flex` / `margin` 等简写拆成长写，避开简写属性内 `var()` 可能静默失效的情形。演示站主题配置页、尺寸页、设计基础页与 `catalog.ts` 读 `KIT_CONFIG_ROWS` / `KIT_CONFIG_BY_KEY` 及三个 `KIT_SWATCH_*` 清单，色块类名由 `kit-swatches.generated.scss` 提供；页面与 `app.scss` 都不复制任何色值、尺寸数字或色板清单。`--demo-assets --check` 会独立重算这份清单：配置增删色相 / 档位 / 灰阶而生成物没刷新，当场报漂移。

## 验证边界

产物级核实只算「值真的进了 CSS / JSON / TS」：`page` 与 `.mptk-dark` 的实际层叠、窗口首帧白闪、配置页运行时展示值，仍须 Skyline 与 WebView 双端实机验证，编译通过不等于双端验证通过。

### 相关

- [对外契约](exports.md)
- [设计基础](../architecture/design-foundation.md)
- [本地开发与验证](../development/build-and-test.md)

## 更新日志

- 2026-11-14 23:43:34：新建：配置真源、全量可配项、生成链与 Taro 插件一次性接入
- 2026-11-15 00:20:58：补逐项注释、关键帧生成物与组件/演示站变量化现状
- 2026-11-15 00:40:41：色板清单收进生成链：补 kit-swatches.generated.scss 与三个 KIT_SWATCH_* 常量
- 2026-11-30：schemaVersion 升 2，新增 runtime.buttonColor 明暗角色策略与可解析窗口底色校验
- 2026-11-30：宿主产物新增 kit-config.runtime.generated.ts（HOST_KIT_CONFIG），app 入口须 setKitConfig 注入；此前 runtime/window 差异只影响编译期产物
- 2026-12-06：`runtime.loading` 增加 `defaultUi`（内置等待 UI 开关）、`variant`（角标 Loader 形态 ring / blocks）、`color`（角标主色，默认中性灰 `#767d87`，必须是 `#rgb` / `#rrggbb` / `rgb()` / `rgba()`）；三项互相独立，改外观不会打开或关闭内置 UI
- 2026-12-08：`runtime.loading.color` 口径改为角标**底衬色**（图标固定反白）；底衬按形态分正圆（ring）与横向圆角条（blocks），值域与默认值不变；底衬按固定 80% 不透明度绘制，仍不拆明暗两套，blocks 圆角用 `xs`（4px）
- 2026-12-08：`runtime.loading` 增加 `showDelay` / `hideDelay`（出现 / 消失延迟，默认都 120ms，取值 `>= 0`）；子块键名纳入形状白名单，写错会当场报未识别键而不是静默丢配置
- 2026-12-09：`runtime.http` 增加 `dedupe`（并发去重默认开关，默认 `true`，只对 GET / HEAD 的在飞请求生效）；`runtime.http` 子块键名纳入形状白名单，写错当场报未识别键
- 2026-12-16 17:41:48：插件新增 `sharePages` 白名单（数组写法 `plugins: [['mp-taro-kit/plugin', { sharePages }]]`），分享判定改为只看页面自身源码，不再扫本地依赖图
- 2026-12-07：schemaVersion 升 3，配置改七键作者树（primitives / semantic / foundation / component / runtime / platform）；叶子键即公共名，一个叶子只有一个归属；组件命名空间内的键统一 `--mptk-c-<组件名>-`；`structure` 退场（内部常量进 `foundation.internals`，5 个关键帧键只出 Sass）；demo 专用键移出库默认表；新增构建期派生指令 `onSolid` / `soft` / `mix` / `ratio`，色相四档与 Switch 五档宽改为派生；`fg-on-accent` 由恒白改为跟随业务派生，新增逐色相 `fg-on-<tone>` 与 `control-on-<hue>`
- 2026-12-08：删 `--mptk-fg-on-accent`；新增 primitive `gray-solid` 与语义角色 `--mptk-neutral-solid` / `--mptk-fg-on-neutral-solid`，供 Tag / Button 默认实心档共用；`runtime.ui.toast` 增加退场与排布数值
- 2026-12-08 11:06:31：写清 host 生成器默认值在发布包与仓库内的区别
- 2026-12-08 11:36:10：补齐宿主覆盖按生效值发射、page/surface 行与 --defaults 双口径
- 2026-12-08 11:54:15：page/surface 别名按明暗双解析并双值显示，窗口枚举与 Toast 时长单位进校验
- 2026-12-09 22:37:00：--host 收敛为宿主三件套，演示资产改由 --demo-assets 独立生成与核对
- 2026-12-09 22:45:32：澄清 npm 包不含 demo、gen:config 跑三个入口与演示资产 opt-in 边界
- 2026-12-09：消费方 src 不再落宿主生成物——runtime 配置走虚拟模块 mp-taro-kit/config/generated，主题覆盖层前置进 app.wxss，theme.json 由插件 emit 并补 app.json 窗口字段；host --check 改内存校验；按平台分流（H5 跳过小程序产物）
- 2026-12-10：窗口主题默认不接管——宿主 app.config.ts 写 darkmode 才补 themeLocation 与缺失的窗口背景字段并生成 theme.json；导航栏字段不再代写；配置页窗口键路径改为 platform.weapp.window.*
- 2026-12-10 11:57:07：主题覆盖层改为追加到 app-origin.wxss 尾部，app.wxss 保持纯 @import 入口
- 2026-12-11 23:33:58：尺寸契约同步为 Taro 默认 750 设计宽：稿面 px 翻倍，JS 逻辑 px、native pt、0px 零基线保持
- 2026-12-15 15:22:22：HOST_KIT_CONFIG 改为作为 createKitApp 的 hostConfig 传入，setKitConfig 保留为高级 API
- 2026-12-16：配置重构：顶层新增 `theme` 构建期主题打包模式；`runtime.core` 拆为 `runtime.request` / `runtime.router` / `runtime.storage`；`HOST_KIT_CONFIG` 由 createKitApp 自动注入，主题样式按 `theme` 自动打包；`theme/*` 出口合并为 `light` / `dark` / `auto`
- 2026-12-16 15:34:58：长度字面量仍写 px；说明生成物按去向分 px / rpx 两种单位，换算不归作者管
- 2026-12-16 16:11:32：主题注入路径改为 rpx 变体，并补 H5 无 app-origin、需自行 import 的边界
- 2026-12-17：说明 `runtime.request` / `runtime.http` 同样作用于 `createKitApp.http.instances` / `configureHttp` 建出的命名实例
- 2026-12-18：HTTP 返回 Result 后，并发去重命中时两个调用方共享同一份 `data` 引用、`Result` 外壳各自独立
- 2026-12-23 11:04:52：runtime.loading 新增 bottomOffset：角标底部额外上移量（默认 0，750 稿 rpx 口径，inline calc 叠加安全区/默认间距）；单页可用 KitPage loadingBottomOffset 覆盖
- 2026-12-23 12:46:52：示例改 app.createKitApp 默认点用
- 2026-12-23 13:19:06：示例与命名实例说明同步 `app.createKitApp` 与 `http: withHttp({ instances })` 写法
- 2026-12-23 14:45:03：theme 打包模式说明改 theme.setThemeMode 点用
- 2026-12-23 15:36:07：同步导出形态与目录默认出口：config/generated 由 createKitApp 内部注入；单位链改主产物 px + rpx 注入层；作者树 672 叶子；gen:config 仅 --lib 与 --demo-assets 两入口
- 2026-12-23 16:02:04：修正输出表：主题主产物由库构建产出并保持 px，插件注入层读取 rpx 变体
- 2026-12-24 09:56:38：去重口径修正：beforeRequest / beforeSend 注入的易变头不进缓存与去重键
- 2026-12-26 10:48:40：runtime.kitPage 新增内置滚动与下拉刷新默认值，附配置表与覆盖口径
- 2026-12-27：同步内联尺寸契约：对外 JS 数字尺寸统一 750 稿口径（`rpx` / 多端 `Taro.pxTransform`），仅原生 API / 测量值保持逻辑 `px`
- 2026-12-27：顶层新增 `icons.packs` 宿主自定义图标库注入；注册表走虚拟模块 `mp-taro-kit/icon/host-packs`、样式由插件注入 `app-origin`
- 2026-12-27：`icons.packs` 的 `source` 允许协议相对链接，插件按内容指纹去重构建期生成
- 2026-12-28 11:36:04：runtime.toast 新增 bottomOffset（默认 0，>=0 有限数，750 稿 rpx，inline calc 叠加安全区/edgeInset）；单页可用 KitPage toastBottomOffset 覆盖
- 2026-12-28：schemaVersion 升 4，作者树去掉 runtime.ui 中间层：controlSizeDefault / toast 直接挂 runtime.*，与运行时 KitConfig / DEFAULT_KIT_CONFIG 路径完全一致；原 runtime.ui.* 写法报未识别键，不再保留双轨
- 2026-12-28：`runtime.kitPage` 新增 `bounces`（默认 `false`）与 `secondFloor` 默认组（`threshold: 150` / `closeThreshold: 80` / `scrollEnabled: true` / `pinned: true`）
- 2026-12-28 22:14:55：同步新增红点直径令牌后的生成规模
- 2026-12-28 23:19:16：同步新增 2xs 字号行高令牌后的生成规模
- 2026-12-29：`runtime.kitPage` 说明同步 `<MotionScroll>` 单轨实现：下拉刷新样式三档统一走底座指示器，`secondFloor.pinned` 改为保留兼容键
- 2026-12-29：阶段 E 说明补齐——二楼默认触发距离改按视口高度推导，`withPullDownRefresh({ haptic })` 支持刷新满圆轻震（默认 `true`）
- 2026-12-31：`runtime.kitPage.pullDownRefresh` / `secondFloor` 开放全量槽位（背景 / 渐变、阻尼、偏移、震动、波浪、圆环、预览曲线、圆角与补底、配色、指示器、关闭按钮、时序、引导预置），`secondFloor.threshold` 默认改为 `null` 按视口动态推导；说明页面 > `withXxx` > runtime 三层字段级合并与 `closeButton` 布尔覆盖
- 2026-12-31：补充插件自动维护 `compileWorklet / es6 / enhance` 与 `setting.babelSetting.ignore` 的说明并指向 Skyline 渲染引擎文档真源
- 2026-12-31：`runtime.kitPage.pullDownRefresh` 新增 `maxOverscroll`（默认 `null`，纯刷新按 `max(leadingSafeTop + maxDistance, 32% 视口高)` 推导）与 `backgroundHeight`（默认 `null`，对齐 `effectiveRefreshSnap`）；背景默认值收口到语义 token，纵向渐变按高度对齐并以末色兜底（任务 20261231-0937-2bfc）
- 2026-12-31：二期治本——`pullDownRefresh.maxOverscroll` 默认推导改为 `effectiveRefreshSnap + max(round(视口高 × 0.45), 320)`（与 `maxDistance` 解耦）；新增 `pullDownRefresh.waveColor`（默认 `null`），`background` 只管露出区底板、`waveColor` 只管波浪唇边与 `panel` 二楼下两角，砍掉 `background ?? backdropBackground` 与渐变末色覆盖唇边的隐式耦合（任务 20261231-0937-2bfc）
- 2027-01-01：`runtime.kitPage.pullDownRefresh` 新增 `safeTop`（默认 `'auto'`）：无导航栏自定义页触发点与刷新停驻点解耦——`'auto'` 避让状态栏且默认圆环停驻区收紧到 `ring.size + 16`，大 `threshold` 不再放大停驻白区；`'status-bar'` 保留旧口径、`'none'` 贴顶、数值显式避让；非法值校验报错（任务 20270101-1251-6fe9）
- 2027-01-02：`safeTop` 生效范围扩到「首屏顶部实际未展示导航栏」的 `custom` 页（如只传 `scrolled*` 槽位的 `scrollFade` 预设）：默认 `'auto'` 只避让状态栏，不再按 `topAreaHeight` 让位
- 2027-01-02：`safeTop` 语义收敛为只改顶部避让起点：`'auto'` / `'status-bar'` / 数值均不再收紧停驻区，`'status-bar'` 与 `'auto'` 同义
- 2027-01-02：`runtime.kitPage.pullDownRefresh.threshold` 默认改为 `76`、`maxDistance` 改为 `152`（保持 `2 × threshold`）；默认圆环停驻槽高统一为 `max(threshold, ringSize)`（不再强制 `56` 避免小阈值探出状态栏），自定义指示器保留 `max(threshold, 56)` 兜底（任务 20270102-0345-7ad8）
- 2027-01-02：`runtime.kitPage.showScrollbar` 默认改为 `false`（全库滚动容器默认隐藏滚动条，显式传 `true` 可打开）
