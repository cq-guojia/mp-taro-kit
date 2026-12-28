# 设计基础

本库的视觉取值只有一个真源：项目根 `kit.config.mjs`（契约见[统一配置](../api/config.md)）；`src/design/_tokens.scss` 是它的构建期生成物。本篇解释这套取值怎么分档、明暗怎么对应、组件与演示站该怎么消费；出口形态与引用方式见[对外契约](../api/exports.md)，效果展示分归 `demo/` 的设计基础页与尺寸页，两件事各成一页。

## 1. 为什么单独成篇

[架构总览](overview.md) 只写系统组成与依赖方向，[演示站映射](demo-mapping.md) 只写页面与菜单怎么分组，都不承载取值依据。颜色、明暗与尺寸是可变且会被反复追问的一组事实，需要一篇长期结论；组件文档只指向本篇，不复制取值。

## 2. 真源

配置真源是项目根的 `kit.config.mjs`，它按七个顶层键组织：`theme`（构建期主题样式打包模式）、`primitives`（原始色板）、`semantic`（随主题的颜色，内分 `palette` 与 `role`）、`foundation`（不随主题的刻度与内部常量）、`component`（每个组件一个命名空间）、`runtime`（JS 运行时默认）、`platform`（页面壳、微信窗口）。叶子键就是最终公共名，分组只做导航、不参与改名；一个叶子只能有一个归属，拼错或放错顶层键当场报错。

样式的编译期落点是 `src/design/_tokens.scss` 的 `box-sizing` / `page` / `base` / `surface` / `light` / `dark` 六个 mixin，声明体由生成器从配置写入。`box-sizing` 由 `platform.boxSizing` 生成全局节点 reset（默认 `page, view, scroll-view, image, input, text, button, i { box-sizing: border-box; }`），三份主题出口在 `page` 规则外 include；`page` 只放页面壳（页面底色与默认正文），由 `platform.page` 独占，不进 `@mixin base`；`base` 放不随明暗变化的刻度与组件几何；`surface` 只声明页面底色，供固定单色出口 include；`light` 与 `dark` 放颜色。三份主题入口各自 `@include` 其中几个 mixin，编译出 `dist/theme/` 下的主题产物；改一处三份一起变，产物不许手改。

`base` 与 `light` / `dark` 的边界是「是否随明暗变化」：控件高度、字号行高、间距、圆角、动效时长只在 `foundation` 写一次；颜色一律在 `light` / `dark` 各写一份。组件命名空间同样分两路：`component.<组件>.color.light` / `.color.dark` 进主题 mixin，`geometry` / `motion` 进 `base`——写错路会在暗色下静默失效，所以由配置形状决定、不靠约定。

## 3. 颜色

### 3.1 中性灰阶

八档 `--mptk-gray-1` 至 `--mptk-gray-8`。编号表示**层级**，1 是最底层、8 是最上层文字；明色下 1 最浅 8 最深，暗色下方向相反。组件取同一编号就拿到当前主题下该层的色，不需要按主题改类名。

`--mptk-surface-*` 与 `--mptk-fg-*` 是这套灰阶的语义别名。明色下卡片仍为纯白，页面底色走浅灰（`gray-2`），次级面比页面浅一档（`gray-1`），下沉面与滑轨同档；暗色页面底色取深灰而不是纯黑。页面底色与官方窗口主题配置的 `bgColor` 一致，不许两处漂移。

浮层另有一支 `--mptk-surface-elevated`（抬升面）：明档与纯白卡片同色，暗档取比页面底与一级面更亮的 `gray-3`，按 iOS 的 base/elevated 分层让弹窗从被遮罩压暗的页面上浮出来。它是弹窗面板的专用面，不替代卡片的 `--mptk-surface-1`。

纯白与文字三档同样在色板里有名字，不裸写色值：`white`，以及文字专用的 `ink-1` / `ink-2` / `ink-3`（明暗各一套值）。`--mptk-surface-1`（明色）、`--mptk-fg` / `fg-2` / `fg-4` 都引用它们。实心底上的字**不许**借 `--mptk-surface-1` —— 那是「面」，暗色下会变成深灰，蓝底就成了黑字。所以「卡片面」在明色是 `white`、暗色是 `gray-2`，配置时写的是名字而不是色值。

实心底上的字按色相派生，不再统一反白：`--mptk-fg-on-<tone>`（business / success / warning / danger）在构建期按底色算 WCAG 对比度，按固定深墨 `#1f2328`、纯白、纯黑的顺序取第一个达到 4.5:1 的候选 —— 绿 / 橙实心底上的白字只有 2.28 / 2.15:1，现在这两档取深墨；中间调品牌色深墨与白都不达标时退到纯黑，蓝 / 红仍取白。中性的实心块（Tag / Button 默认档）共用 `--mptk-neutral-solid`（明 `#6f7682` / 暗 `#626a75`），字色 `--mptk-fg-on-neutral-solid` 同样在构建期派生，两档都是白字；深渐变头这类与主题无关的深底改用组件自己的 `--mptk-c-content-popup-head-ink-on-dark`（固定白）。控件主色轴同理：`--mptk-control-on-<hue>`（蓝 / 绿 / 橙 / 红）逐色相派生；`--mptk-c-tag-fg` 由标签自己的底色 `--mptk-c-tag-bg` 派生。对比度阈值取 `runtime.buttonColor.minTextContrast`（4.5），低于阈值构建失败，不会悄悄发出不合格配色。

边框三档 `--mptk-border-faint` / `--mptk-border` / `--mptk-border-strong` 之外，`--mptk-c-cell-divider` 是 Cell 组内分隔线的语义键，默认比外框的 `--mptk-border` 浅一档（明暗各 `.06`）。控件级切换由 `CellGroup` 的 `dividerTone` 等 props 派生修饰类完成，宿主也可在业务级主题定制时覆盖同名变量；组件只引用变量、不写兜底。新增颜色键仍须明暗同名同数。

另有两支中性键专门解决「画在不确定底色上」：`--mptk-border-opaque` 是不透明描边（开关轨道、分段器这类不能用半透明 border 的地方，明暗各取一档灰），`--mptk-icon-fg` 是不带底色的 inline 图标色（明档取深墨 `gray-8`、暗档跟随主文字 `--mptk-fg`）。组件样式不得直接引用 `--mptk-gray-*` 色阶：灰是调色板，语义角色才是组件的接口。

`--mptk-c-card-bg` / `--mptk-c-card-border` 是卡片面与描边的语义键，`--mptk-c-card-press` 是按压叠加层的半透明色（明色压暗、暗色提亮），三者 `light` / `dark` 同名同数；`--mptk-c-card-radius`（默认指向 `--mptk-radius-md`，与控件圆角同档）与 `--mptk-c-card-spacing` 是不随明暗变化的基线量，写在 `component.card.geometry`、生成到 `@mixin base`。`--mptk-c-card-spacing` 是卡片内核的块留白档；组合时 `Card` 把通用变量 `--mptk-block-inset` 指向它、并把 `--mptk-block-edge-w` 归零，Cell 行与 CellGroup 组级线继承这两个变量，不需要按环境再写一套规则。另两支通用变量放在 `foundation.spacing` / `foundation.border`：`--mptk-block-inset` 指向 `--mptk-space-4`，`--mptk-block-edge-w` 指向 `--mptk-c-border-w`。容器不引用 `--mptk-control-radius`：那支是给 Button / Segmented 的控件圆角。`Card` 的 `variant` / `radius` / `size` 是枚举、`color` 接受色名或任意 CSS 色值，组件派生修饰类换档，宿主不查变量名单、不写样式，见 [Card 卡片](../api/card.md)。

### 3.2 色相

八支基础色相：蓝、绿、橙、红、紫、青、粉、蓝绿。每支四档：

| 档 | 变量名后缀 | 用途 |
|---|---|---|
| 本色 | 无 | 实面、选中态、强调文字 |
| 悬停 | `-hover` | 指针停留 |
| 按下 | `-active` | 按压反馈 |
| 浅底 | `-soft` | 同色系极淡底，状态标签与提示块 |

明色下按压往深走、暗色下往亮走；浅底浓度明色 8%、暗色 12%。**只有本色是手写值**：悬停 / 按下由本色朝黑或朝白混一档（明档 15% / 30%，暗档 23% / 44%），浅底由本色加透明度（8% / 12%），公式与比例写在配置里，产物一律是具体色值 —— 小程序 WXSS 不保证支持运行时混色，算不出来会让整条声明作废。换品牌色时只改 `primitives` 的八个基色，四档一起跟随。

任意品牌色（`ButtonProps.color`）另走一套明暗角色策略：内置语义色的 `-soft` 是固定 alpha，但任意色必须按 `runtime.buttonColor` 的 tone 档派生明暗两套容器/字/边色，字与边按 WCAG 对比度自适应。原因是同一个深品牌色叠在深底上只会更糊——原色同时当底、字、边三个角色，明暗下需要的值本来就不同。详见 [Button 品牌色](../api/button.md#品牌色-color)。

### 3.3 语义色与控件主色轴

`--mptk-business` / `success` / `warning` / `danger` 是给宿主用的语义别名，`--mptk-control-*` 是控件内部用的主色轴，两者引用同一组色板值。分开的原因是宿主定制业务色不该把开关染成自己的品牌色；主色轴默认指向蓝，内置蓝绿橙红四色、也接受任意 CSS 色值；其中 Switch 把默认值覆盖成绿，对齐微信原生开关，见 [Switch 开关](../api/switch.md) 与 [Segmented 分段选择](../api/segmented.md)。

等待态有两种表达：转圈（只给没有被内容占住的控件，如 `Loader` 的 `ring`、`Loading`、光板 `Switch`）与底色呼吸（内容位已被占住时用，如 `Segmented`、带图标 / 文字的 `Switch`）。呼吸只加在选中那块滑块上，轨道整块与文字不跟着闪，也不加节点、不挤宽；周期取 `--mptk-dur-breathe`（1120ms，一次 1.6s 的等待里约一次半起伏；更快会变成闪烁），两支关键帧同在真源 `src/design/_busy.scss`。彩色滑块（`Segmented`）走 `mptk-control-breathe` 的 `opacity 1 → .2 → 1`；白滑块（`Switch`）不能靠透明度 —— 明色下内衬也是白的，白再淡也还是白 —— 改走 `mptk-thumb-breathe`，在 `--mptk-control-thumb` 与 `--mptk-control-thumb-dim` 之间灰白换色。后者是明暗各给一支的语义键（明色 `gray-5`、暗色 `gray-8`），都取偏浅的中性灰，保证滑块上的深色文字仍有对比。

自绘转圈只占一个键：`--mptk-c-spinner-active` 是圆环与追逐点的主色，明暗各给一套。`Spinner` 有两种形态，几何都取自成熟开源实现、只把颜色换成主题变量：默认 `circular` 是 TDesign 小程序 `t-loading theme="circular"` 的圆锥渐变弧 + 环形遮罩挖空，`chase` 是 SpinKit `sk-chase` 的六点追逐。两者都不给单边边框上色：Skyline 下单边边框上色会让圆角整个失效，圆环会退化成旋转的方框。颜色统一走 `currentColor`：容器默认挂 `--mptk-c-spinner-active`，圆环、追逐点、`Loader` 的 blocks 三种形态同色；`Loader` / `Spinner` / `Loading` 的 `color` 内联覆盖它 —— 不复用业务色，也不跟宿主品牌色跑。圆环粗细照 TDesign 实测比例：其 `radial-gradient` 遮罩默认 `farthest-corner`，环带约占直径 17%。

### 3.4 明暗对应

`auto` 主题出口由 `page` 上的明色基线 + `.mptk-dark` 暗色覆盖决定运行时明暗，另给 `.mptk-light`：只覆盖明色键，套在任意容器上即可把该子树强制回明色，用于同一屏并排展示明暗两套取值（演示站「主题配置」页就靠它）。固定单色 `light` / `dark` 出口只写对应一套值。两个标记都只覆盖颜色键，基线仍从 `page` 继承。组件只写 `var(--mptk-*)`，不感知主题、不自带兜底色值。

暗色不是把明色数值取反：色相整体提亮、按压方向反转、浅底浓度单独给，两条曲线由 `light` / `dark` 各自维护。所以颜色键必须同名同数，新增颜色要同时给两档。

### 3.5 站点级覆盖

总配置只有一份，站点把它当默认值用，要改哪条就覆盖同名变量：明色落 `page` 明色键、暗色落 `.mptk-dark` 覆盖键（`theme: 'auto'` 时），固定单色构建只改对应一套；颜色必须两套一起给。覆盖只写要改的键，其余继续吃默认值，组件与演示站都不改代码。可覆盖的主要是页面底色、卡片面与描边、四个语义色、控件主色轴、控件圆角与七档高度；宿主覆盖层由插件在构建期追加，`src/` 不落 `app-theme.scss`，写法见[统一配置](../api/config.md)。演示站「主题配置」页按基础配置 / 颜色配置 / 默认值 / 可配分组四张卡片列出默认值：颜色一列明一列暗，色条上写的就是设计基础里的名字（`gray-2`、`white`、`ink-1`、`blue` 等），并给出这份覆盖写法的片段。

## 4. 尺寸

本节数值都是 750 设计宽稿面口径（SCSS 写 750 稿 px 经 pxtransform 输出 `1px → 1rpx`，视觉 pt 约为数值的一半）；组件对外 JS 数字尺寸（`ContentPopup.badge.size` / `overlap` / `offset` / `width` / `height` / `contentPadding` / `closeOffset` / `Badge.dotSize` / `Icon.size` / `Button.width` / `Loader` / `Spinner` / `CloseGlyph` 等）同样按 750 稿口径经 `src/utils/css-length.ts` 输出（小程序为 `rpx`，经 `createKitApp` 注入 `Taro.pxTransform` 后多端按 Taro 口径，字符串 CSS 长度原样透传）。仅原生 API / 测量返回的运行时逻辑 px（状态栏、安全区、`boundingClientRect`、手势位移、`Toast` 堆叠测量）与 `0px` 零基线保持 `px`。

单位分两条路，不能混：

| 产物 | 单位 | 谁换算 |
|---|---|---|
| `src/**/*.scss`、`dist/**/*.css`（含 `dist/theme/*.css` 主产物） | 750 稿 px | 宿主 Taro 的 pxtransform（小程序 `1px → 1rpx`） |
| 插件拼进 `app-origin` 的主题层（`dist/theme/*.rpx.css` 与生成的宿主覆盖层） | rpx | 构建期就换好（`scripts/lib/css-units.mjs` 的 `pxToRpx`，1:1、幂等） |

注入层晚于 pxtransform，留 px 会按物理像素渲染、整站放大一倍，所以它必须自带 rpx；插件只读该变体，扫到残留 px 直接构建失败（[plugin/index.cjs](../../scripts/plugin/index.cjs) 的 `assertInjectRpx`）。反过来，主产物不能改成 rpx：H5 的 pxtransform 把 `node_modules` 整体排除（`@tarojs/vite-runner/dist/postcss/postcss.h5.js` 的 `getPostcssExclude`），`rpx` 进浏览器是无效单位，整条声明会被丢弃——H5 能显示组件样式，靠的正是主产物里的 px 原样保留。`PX` 大写是显式不换算的逃逸写法，两种路径都不动。

### 4.1 控件高度

七档 `--mptk-control-h-3xs` / `-xxs` / `-xs` / `-sm` / `-md` / `-lg` / `-xl`，取值 32 / 40 / 48 / 64 / 80 / 96 / 112（前两档 8px 步进，其余 16px）；中三档与 WeUI 2.6.x 的按钮高度三档视觉一致，`xl` 给主行动，默认 `sm`（64）。**档名与稿面高度一一对应，全库共用这一张刻度表**：`xs` 在哪儿都是 48，`sm` 在哪儿都是 64。

可点控件（Button / Switch / Segmented）用 `size="xs|sm|md|lg|xl"` 选档，**不开放 `3xs` / `xxs`**：32 / 40px 稿面值（视觉 16 / 20pt）低于最小可点目标，做成按钮只能是个点不中的假档。展示类标签（Tag）从 `3xs` 起，用 `size="3xs|xxs|xs|sm|md"`，与控件同名档必然等高，并排时取同名档即可齐平。

总高必须逐稿面像素等于该档，不许由上下内边距撑出来（Tag 从 `min-height` 走到这条上），调用点也不自定义高度。真不够用才在调用点覆盖同名变量，属例外。两端档位不是摆设：Button 的 `xs` 同时收字号与横向留白，Switch 的 `xs` / `xl` 各有轨道几何，Tag 的 `3xs`（32px 高 + `font-3xs` 20px 字）是紧凑标签的唯一来源，`xxs`（40）补上它与 48 之间的空档。

上游（Vant / TDesign）的 Button 与 Tag 各一套尺寸枚举，同名不同值；本库把刻度显式共享、只按「可点 / 不可点」取子集——因为本库只有一份配置真源与一个生成器，这类耦合本来就在，摊开写比藏在两处枚举里更可查。

不传 `size` 时取 `CONTROL_SIZE_DEFAULT`（`mp-taro-kit/design` 导出，当前为 `sm`）。Button / Switch / Segmented 共用这一个默认值，输入类控件落地后同样引用，不各写一次；宿主逐实例改默认值就传 `size`。

### 4.2 其余档位

| 组 | 档位 | 取值 |
|---|---|---|
| 字号 / 行高 | 4xs / 3xs / 2xs / xs / sm / md / lg / xl / nav / display | 18/26、20/28、22/30、24/34、28/40、30/44、34/48、44/60、30/48、192/1 |
| 图标 | xs / sm / md / lg / xl / nav | 直接取上面的字号档，不另立图标像素表 |
| 加载圈 | xs / sm / md / lg / xl | 40 / 44 / 48 / 56 / 72（750 稿，视觉 20 / 22 / 24 / 28 / 36pt，字号 × 1.6） |
| 红点直径 | xs / sm / md / lg | 12 / 14 / 16 / 18（750 稿，视觉 6 / 7 / 8 / 9pt，默认 md，`component.badge.geometry`） |
| 间距 | space-1 至 space-4 | 8 / 16 / 24 / 32 |
| 圆角 | xs / sm / md / lg / xl / pill | 8 / 16 / 24 / 32 / 40 / 全圆 |
| 动效 | dur-fast / dur / dur-run | .12s / .2s / 500ms |

字号档位与《微信小程序设计指南》5.1 的常用字号对应；宿主不整体覆盖档位，需要强调时用组件已有的语义位，不新增字号。

**页面默认正文**：三份主题的 `page` 基线都带 `color: var(--mptk-fg)`、`font-size: var(--mptk-font-sm)` / `line-height: var(--mptk-line-sm)`（明档字色 `#323233`，取 Vant 4 `--van-text-color`，避开纯黑观感；稿面字号 28 / 40px，视觉 14 / 20pt），由 `kit.config.mjs` 的 `platform.page` 生成 `@mixin page`。所有没自带色与字号的节点都落在这档——组件各自写自己的色与字号，不受它影响；宿主可在自己的 `page` 样式里覆盖，或改配置重新生成。演示站不再自带 page 色与字号，避免两处真源。

图标与文字共用这一套：字体图标本身继承所在文字字号，`Icon` 的 `size` 档位只是把这套字号档显式选出来，所以系统里只有一张尺寸表。加载圈与红点直径是两套独立派生档：前者比例（字号 × 1.6）取自 TDesign 圈径与文案的字号比；后者按 750 稿 2px 一档，默认 `md` 继续引用 `--mptk-space-2` 保持既有 16px，不套控件高度刻度。

## 5. 不可破的约束

- **取值只写一次**：颜色与尺寸值只在 `kit.config.mjs` 出现；`_tokens.scss`、组件 CSS、演示站页面与文档都不复制色值，组件样式读 `var(--mptk-*)`，演示站配置页与尺寸页读生成表。能由主色算出的档（悬停 / 按下 / 浅底 / 实心底字色 / 开关宽度）一律写 `derive` 指令，不许手写第二份。
- **一个值只有一个归属**：原始色值进 `primitives`，语义角色进 `semantic.role`，跨组件刻度进 `foundation`，只服务单个组件的进 `component.<组件名>`；同一个叶子出现在两处由归一化阶段当场报错。
- **组件颜色与几何分路**：`component.<组件>.color.light` / `.color.dark` 进主题 mixin，`geometry` / `motion` 进 `base`；颜色写进几何会在 `page` 上按明档解析后被固定，`.mptk-dark` 不再生效。
- **展示清单也只写一次**：设计基础页的色相 / 档位 / 灰阶读生成表的 `KIT_SWATCH_*`，色块类名由 `kit-swatches.generated.scss` 的 mixin 提供；`app.scss` 只 `@use` + `@include`，不另写 Sass 清单。配置增删色相，页面与样式一起跟着变，`--demo-assets --check` 与 `tests/foundations.test.mjs` 双重核对。
- **组件只写变量、不写兜底**：组件样式禁止硬编码颜色，也禁止 `var(--mptk-x, #fff)` 形式的兜底；没引样式基线时取不到值属于接入错误，不是组件该掩盖的情况。
- **明暗两套键同名同数**：`light` 与 `dark` 的颜色键一一对应，新增颜色必须同时给两档，否则热切换会露出色值断层。
- **页面底色与官方窗口配置一致**：`--mptk-surface-base` 的明暗值与 `theme.json` 的 `bgColor` 两档相同，`tests/theme.test.mjs` 会核对。
- **层级编号不按明度理解**：`--mptk-gray-*` 的编号是层级，明暗方向相反；不许写死「gray-8 是深色」这类判断。
- **派生色不用运行时混色**：小程序 WXSS 不保证支持 `color-mix` 与相对颜色语法，派生值必须落成具体色值。

## 更新日志

- 2026-11-12 16:39:13：新建：基础色板、明暗对应与尺寸档位的设计依据
- 2026-11-12 16:59:29：效果展示改指向两个独立展示页
- 2026-11-12 17:24:24：转圈改为自绘双色缺角环，去掉图标字体依赖
- 2026-11-12 18:22:33：转圈改为自绘 8 点圆点环，绕开 Skyline 单边边框让圆角失效
- 2026-11-12 20:42:06：转圈改为 TDesign circular 圆环与 SpinKit 六点追逐两形态，默认圆环
- 2026-11-12 20:49:51：环宽对齐 TDesign 实测比例（约 17% 直径），Loader/Loading 补 color，三形态统一默认主色
- 2026-11-12 20:56:53：加载圈五档改为跟字号一一对应，取字号的 1.6 倍（20/22/24/28/36）
- 2026-11-12 21:14:30：控件默认色按组件区分：Switch 绿、Segmented 蓝
- 2026-11-13 09:37:35：等待态改为按有无内容位分流：光板控件转圈，有内容的换底色呼吸
- 2026-11-13 09:55:46：呼吸改为只作用在选中滑块：周期快 5 倍到 280ms、谷值加深到 .2，演示站等待时长翻倍
- 2026-11-13 10:02:55：呼吸周期放慢一倍到 560ms，谷值与颜色保持不动
- 2026-11-13 10:08:23：白滑块改为灰白换色呼吸（--mptk-control-thumb-dim 明暗各一支），彩色滑块仍走 opacity
- 2026-11-13 12:03:11：呼吸周期再放慢一倍到 1120ms，灰值与幅度不动
- 2026-11-13 14:02:01：补 --mptk-c-cell-divider 语义键：默认比 --mptk-border 浅一档，宿主可覆盖
- 2026-11-13 14:20:55：控件级切换改由 CellGroup props 派生修饰类，变量覆盖只留业务级主题定制
- 2026-11-13 15:13:41：补卡片面/描边/圆角/间距语义键与容器不引用控件圆角的口径；展示字号与零圆角档收进 base
- 2026-11-13 16:42:48：--mptk-c-card-spacing 同时被 in-card 形态用于抵消卡片上下留白，间距真源仍只此一处
- 2026-11-13 18:43:59：--mptk-c-card-spacing 只管普通内容留白，贴边内容由 Card 归零，不再交给子级抵消
- 2026-11-14 01:24:34：明色页面底色改浅灰，补站点级覆盖与控件默认尺寸档
- 2026-11-14 01:31:50：运行时产物补 .mptk-light 局部明色；配置页改为按项列默认值
- 2026-11-14 01:45:00：配置页改为四组默认值清单，语义色标出标准色相名
- 2026-11-14 12:12:20：控件默认档改 md（40），三层控件与根基类同步
- 2026-11-14 12:26:40：色板补 white / ink-1~3 命名，颜色不再裸写色值；配置页色条改写名字
- 2026-11-14 12:37:19：卡片默认圆角改 md
- 2026-11-14：尺寸表补图标一行：图标档位就是字号档，删掉独立的图标像素表
- 2026-11-23：页面默认正文统一走 base 生成（color: var(--mptk-fg) + font-sm 14 / line-sm 20），四主题 page 都带；明档 ink-1 改 #323233（Vant 4 正文色，避开纯黑），演示站删掉自带色与字号，避免两处真源
- 2026-11-15 00:20:59：设计基础真源与取值纪律改写
- 2026-11-15 00:40:41：补展示清单只写一次的约束：色板由配置生成，页面与 Sass 不各写一份
- 2026-11-15 15:46:45：补 --mptk-c-card-press 与 Card 的 variant 形态轴
- 2026-11-15：控件高度轴由三档扩到五档（24 / 32 / 40 / 48 / 56），两端档位各有控件消费
- 2026-11-15：高度刻度补 `xxs`（16）成六档并摊成全库共用刻度：可点控件取 `xs`–`xl` 子集，Tag 取 `xxs`–`md` 子集，同名档同高
- 2026-11-15：16 档改名 `3xs` 并把字降到 `font-3xs`（10），空出的 `xxs` 给新增的 20px 档；刻度变七档（16 / 20 / 24 / 32 / 40 / 48 / 56），可点控件仍从 `xs` 起
- 2026-11-15 16:45:00：控件默认档 md → sm（32 / 14，对齐 WeUI mini）
- 2026-11-15 17:05:00：实心语义块的字色统一走新增的 `--mptk-fg-on-accent`（明暗都是白），不再借用 `--mptk-surface-1`
- 2026-11-21：新增 `--mptk-surface-elevated` 抬升面：弹窗面板专用，暗档比页面底与卡片面更亮，按 iOS base/elevated 分层
- 2026-11-29 12:10:00：补通用块变量与卡片组合契约
- 2026-11-29 12:56:00：旧 in-card 抵消口径作废：--mptk-c-card-spacing 归块自身，组合走 --mptk-block-inset/--mptk-block-edge-w
- 2026-12-07：配置真源改七键作者树（primitives / semantic / foundation / component / runtime / platform）；tokens 落点变五个 mixin（page 独立）；`fg-on-accent` 不再是恒白，改为逐色相派生 `fg-on-<tone>` 与 `control-on-<hue>`；补 `border-opaque` / `icon-fg`；色相四档、Switch 宽度改为构建期派生
- 2026-12-08：删 `--mptk-fg-on-accent`（无消费方且名字会误导）；新增 `--mptk-neutral-solid` / `--mptk-fg-on-neutral-solid`，Tag 与 Button 默认实心档共用深中性底，明档白字由 2.92:1 提升到 4.58:1
- 2026-12-08 11:54:15：实心底字色候选补纯黑，修中间调对比度回退
- 2026-12-09 22:37:00：展示清单自检口径改指向 --demo-assets --check
- 2026-12-11 23:33:59：尺寸契约同步为 Taro 默认 750 设计宽：稿面 px 翻倍，JS 逻辑 px、native pt、0px 零基线保持
- 2026-12-16 15:34:58：尺寸单位分两条路：主产物写 750 稿 px 交宿主 pxtransform，绕过 pxtransform 的注入层由构建期换成 rpx；补 H5 排除 node_modules 的证据与边界
- 2026-12-23 15:36:07：同步主题配置页四张卡片与单位表：dist/theme/*.css 主产物保持 px，rpx 仅注入层
- 2026-12-26：新增 `platform.boxSizing` 与 `@mixin box-sizing`，三份主题出口在 `page` 外输出全局节点 reset，组件不再逐个写 `box-sizing`
- 2026-12-27：JS 对外内联数字尺寸统一为 750 设计稿口径（经 `src/utils/css-length.ts` 转 `rpx` / 多端 `Taro.pxTransform`，字符串原样透传）；原生 API / 测量值与 `0px` 零基线保持逻辑 `px`
- 2026-12-27：字号/行高新增最小档 `4xs`（18/26px，视觉 9pt，仍高于 8pt 可读下限）；字号表补全 3xs / nav / display；`platform.boxSizing.nodes` 纳入 `span`
- 2026-12-28 22:14:55：尺寸档补红点直径 xs/sm/md/lg 独立派生档
- 2026-12-28 22:23:27：JS 数字尺寸清单补 Badge.dotSize，并将 badge.size 明确为 ContentPopup.badge.size
- 2026-12-28 23:19:15：字号行高表补 2xs 22/30 档
