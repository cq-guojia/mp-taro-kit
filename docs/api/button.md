# Button 按钮

## 接口 / 导出

`mp-taro-kit/ui/actions`：`Button`、`ButtonProps`、`ButtonType`、`ButtonVariant`、`ButtonSize`、`ButtonRadius`、`ButtonLoadingMode`
`mp-taro-kit/ui/actions/button-color`（纯函数）：`resolveButtonColor`、`resolveButtonTypeOverride`、`ButtonColorStyle`、`ButtonType`、`ButtonVariant`
`mp-taro-kit/ui/actions/color-roles`（纯函数）：`deriveButtonRoles`、`onSolidInk`、`buttonColorPolicyFromKitConfig`、`channelsOf`、`relativeLuminance`、`contrastRatio`、`assertColorValue`、`isConcreteColor`、`knownColorHue`、`KNOWN_COLOR_VAR_HUES`、`DEFAULT_BUTTON_COLOR_POLICY`，类型 `ButtonColorPolicy`、`ButtonColorRoles`、`SolidInkPolicy`、`KnownColorHue`
`mp-taro-kit/ui/actions/button`：Button 组件出口，自动带入 `ui/actions/style`（转圈几何已内联，不用另引 feedback）

触发一次操作。只负责外观与「点下去会发生什么」，文案与图标由调用方给。

## 设计依据

对照 Vant Weapp Button（`packages/button/README.md`）、antd-mobile Button（`src/components/button/button.tsx`）、NutUI React Button（`src/packages/button/button.tsx`）与兄弟项目 `dsh-plugin-core` 的 Button（`src/ui/actions/Button.ts`）：

| 上游 | 本库取舍 |
|---|---|
| `type` 语义色 | 取，映射到既有语义色 `business / success / warning / danger` + 中性 `default`；**默认 `primary`**，与旧版 Button 的品牌色外观一致 |
| `plain` 布尔 / `fill` 三态 | 取，升级成 `variant: solid / soft / outline / ghost` 四态：`solid` 只有背景、`soft` 中间浅且带同色描边、`outline` 白底描边、`ghost` 无底无边 |
| `size` | 取，但不另起数值：直接吃全库高度刻度 `--mptk-control-h-*`，与 Tag / Switch / Segmented 同名档必然等高 |
| `round` / `square` / `shape` | 取成 `radius` 档位轴（`xs..pill`），`square` 不设开关 —— 圆角轴已经能表达 |
| `color` 任意色 | **取**（本库与 Tag 的分歧点，见下） |
| `icon` 字符串 | 取，格式与本库 Tag 一致：`库名:图标名` |
| 独立的 `IconButton` 组件 | 不取：纯图标就是同一个 Button 没传 `children`，自动成正方形 |
| `loading-text` / `loading-size` / `loading-type` | 只取文案（`loadingText`）；尺寸与形态不开放 —— 圈径随尺寸档走，形态固定用全库自绘转圈 |
| `hairline` / `open-type` / `form-type` / 客服开放能力 | 不取：小程序原生能力请直接用原生 `button`，基础库不代理 |

**与 Tag 的一处反转**：[Tag](tag.md) 当初决定「任意色值不取，颜色只在配置里换」。Button 不同 —— 它是 to C 项目的主操作控件，每个品牌的主色都不一样，只给四档语义色等于逼宿主自己写样式。所以 Button 支持 `color`，代价是 `soft` 的浅底只能预计算（小程序没有 `color-mix`）。

本库比上游多做的一步：所有档位共用一条高度刻度与一套圆角档，`Button size="xs"` 与 `Tag size="xs"` 必然同高。

## 尺寸

| 档 | 高度 | 字号 | 左右内边距 |
|---|---|---|---|
| `xs` | 24（`--mptk-control-h-xs`） | `--mptk-font-xs`（12） | `--mptk-space-3`（12） |
| `sm`（默认） | 32（`--mptk-control-h-sm`） | `--mptk-font-sm`（14） | `--mptk-space-3`（12） |
| `md` | 40（`--mptk-control-h-md`） | `--mptk-font-sm`（14） | `--mptk-space-4`（16） |
| `lg` | 48（`--mptk-control-h-lg`） | `--mptk-font-sm`（14，封顶） | `--mptk-space-4`（16） |
| `xl` | 56（`--mptk-control-h-xl`） | `--mptk-font-sm`（14，封顶） | `--mptk-space-4`（16） |

总高逐像素等于刻度 token，靠 `height` 定，**上下没有内边距参与撑高**。

默认档是 `sm`（32 / 14，WeUI mini 口径），不传 `size` 就取它。**字号到 `md` 封顶 14px，之后 `lg` / `xl` 只加高、不放大字**：40 高的按钮腾讯官方（WeUI `weui-btn_medium`）就是 14px / 40px；15 的字/高比（.375）是同行里最胖的一档，视觉会「像老年机」。大按钮再放大字会抢主标题，所以 md 以上统一继承根规则的 14px / 20px 行高，只有高度轴在变。

## 底色形态

| variant | 底 | 描边 | 字 |
|---|---|---|---|
| `solid`（默认） | 语义色本身 | 同色（实心块上加同色边，有边 / 无边同高） | 逐色相取 `--mptk-fg-on-<type>`：构建期按底色算 WCAG 对比度，绿 / 橙实心底取深墨，蓝 / 红取白 |
| `soft` | 语义色自带的浅色档（`--mptk-*-soft`，明 8% / 暗 12%） | 语义色本身 | 语义色本身 |
| `outline` | `--mptk-surface-1` | 语义色本身 | 语义色本身 |
| `ghost` | 透明 | 透明 | 语义色本身 |

`default` 走中性色：`solid` 底 `--mptk-neutral-solid`、字 `--mptk-fg-on-neutral-solid`（与 Tag 默认实心档共用同一支深中性底，两档主题都是白字）；`soft` 底 `--mptk-default-soft`、边 `--mptk-border-opaque`；`outline` / `ghost` 一律 `--mptk-fg-2` 字。

## 品牌色 `color`

传了 `color` 就覆盖 `type` 的语义色。派生走**明暗两套语义角色**，不是「一个 alpha 打天下」：

- JS 从品牌色取色相，按 `runtime.buttonColor` 策略的 tone 档派生明、暗两组不透明 `#rrggbb`，写进行内 CSS 变量（`--mptk-btn-custom-*-light` / `-dark`）；`rgba()` 的 alpha 先合成到该档页面底再派生，所以两组各自正确。
- 样式层用 `.mptk-dark` / `.mptk-light` 容器选择器决定当前按钮吃哪组，双向嵌套时最内层生效；JS 不猜主题，同一屏明暗并排也各自正确。
- 字色与边框按 WCAG 对比度自适应挑 tone：字色目标 4.5:1，边框目标 3:1；色相本身达不到时退回中性色（对比度优先于色相纯度）。

| variant | 派生方式 |
|---|---|
| `solid` | 底 = `color` 合成到页面底后的不透明 hex（不透明色两档同值）；字在深字 / 白字间按对比度选 |
| `soft` | 底 = tone 派生的容器色；字 = 容器上文字；边 = 对比度达标的色阶 |
| `outline` | 底 = 配置里的页面底色字面量；字与边相对它校准 |
| `ghost` | 底 = 配置里的页面底色字面量、边透明；只覆盖字色，相对它校准 |

`outline` / `ghost` 的底写配置里的页面底色而不是 `var(--mptk-surface-base)`：宿主可能覆盖那个变量，JS 看不到覆盖后的值，对比度就不成立了。

`color` 三类输入：

| 输入 | 处理 |
|---|---|
| 库内已知色变量 | `var(--mptk-business)` / `--mptk-success` / `--mptk-warning` / `--mptk-danger` / `--mptk-blue` / `--mptk-green` / `--mptk-orange` / `--mptk-red` / `--mptk-control-blue` / `--mptk-control-green` / `--mptk-control-orange` / `--mptk-control-red`，映射到 `primary` / `success` / `warning` / `danger` 对应语义色档，配对字色由 CSS token 提供 |
| 具体色值 | `#rgb` / `#rrggbb` / `rgb()` / `rgba()`（alpha 合成到页面底），按上表派生四形态 |
| 其它写法 | 未知 CSS 变量、色名、渐变直接拒绝，不静默回退 `type`——避免字色按错误底色渲染 |

已知变量按色相映射：`blue` → `primary`、`green` → `success`、`orange` → `warning`、`red` → `danger`。宿主私有变量（如 `var(--brand)`）不在名单内，传具体色值或先在项目里换成库语义色档。

策略参数（tone 档位、对比度阈值）在 `kit.config.mjs` 的 `runtime.buttonColor`（schemaVersion 3），宿主可覆盖；派生纯函数 `deriveButtonRoles` / `contrastRatio` 从 `mp-taro-kit/ui/actions/color-roles` 单独引用。

## 图标与纯图标

| 形态 | 写法 | 规则 |
|---|---|---|
| 前置图标 | `icon="库名:图标名"` | 在文字左侧，间距 `--mptk-space-1` |
| 后置图标 | `iconAfter="库名:图标名"` | 在文字右侧，间距同上；加载期间不渲染 |
| 纯图标 | 只给 `icon`、不给 `children` | **必然是正方形**：宽 = 同档高度、左右内边距归零 |

纯图标不接宽高参数：方向就是「宽度 = 档位高度」。要更大就换 `size` 档。

字形节点的 `line-height` 压到 `--mptk-s-line-flat`（1）：按钮根规则带着 22px 行高，字体图标在那么高的行盒里会贴上半部分，纯图标钮看起来就是「图标靠上」。压平后盒子高 = 字号，靠 flex 居中。

图标是字体图标，字形走宿主引入的图标包样式；没引样式时按钮排版仍然正确，只是字形不显示。

## 加载

两条触发路径取或：外部传 `loading`，或 `onClick` 返回 Promise（自动 loading + 防连点 + 期间不触发点击）。

圈放在哪由 `loadingMode` 决定，判据只有一条 —— **有没有前置图标**：

| 场景 | 落法 |
|---|---|
| 有 `icon` / `glyph`（含纯图标钮），`loadingMode="auto"`（默认） | 圈顶替图标位，文字保留，按钮宽度不动 |
| 没前置图标、`auto`（默认） | `circle`：文字 `visibility: hidden` 占位，圈进铺满定位层居中，按钮尺寸一点都不动 |
| 没前置图标、显式 `loadingMode="circle"` | 强制 `circle`，忽略有无图标 |
| 显式 `loadingMode="inline"` | 圈插在文字前，文字保留；无前置图标时可能撑宽按钮 |
| 传了 `loadingText` | 文字替换成该文案并保留，走 `inline` |

`auto` 不读 `width` / `block` / `style.width`：小程序在 CSS 层问不出「我是不是被文字撑开的」，所以无图标一律按 `circle` 处理，绝不会因为加圈把按钮撑变形；定宽按钮同样走 `circle`，只是宽度仍然生效。

圈径固定 `1em` —— 字体图标就是一个 em，圈与图标必然同尺寸，换尺寸档或宿主改字号配置时自动跟上，组件里不维护第二份 px 表。颜色取按钮字色（`--mptk-btn-fg`；传了 `color` 时同样由这个变量按主题切换，不往圈上内联颜色）。

圈居中**不能**用 `transform: translate(-50%, -50%)`：Spinner 自己带旋转动画，动画帧的 `transform` 会盖掉静态位移，圈会跑到按钮右下角、看着还在漂。实现是铺满按钮的定位层（`.mptk-btn__spin-layer`）+ `flex` 居中。

⚠️ 圈色**不能**用 `--mptk-c-spinner-active: currentColor` 中转：变量里存的是关键字而不是真色，Skyline 的 `conic-gradient` 拿它画不出弧，圈会整个消失（实测表现就是「点了没反应」）。

## 参数 / 输入

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `type` | `ButtonType` | 否 | `'primary'` | `'default' \| 'primary' \| 'success' \| 'warning' \| 'danger'` |
| `variant` | `ButtonVariant` | 否 | `'solid'` | `'solid' \| 'soft' \| 'outline' \| 'ghost'` |
| `size` | `ButtonSize` | 否 | `'sm'`（`CONTROL_SIZE_DEFAULT`） | `'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl'` |
| `radius` | `ButtonRadius` | 否 | 取 `--mptk-control-radius` | `'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl' \| 'pill'` |
| `color` | string | 否 | — | 已知库色变量（映射语义色档）或具体色值，覆盖 `type` |
| `icon` | string | 否 | — | 前置图标，`库名:图标名`；与 `glyph` 互斥 |
| `glyph` | ReactNode | 否 | — | 前置自绘图标节点，与 `icon` 互斥且优先；加载期顶替图标位 |
| `iconAfter` | string | 否 | — | 后置图标，`库名:图标名` |
| `block` | boolean | 否 | `false` | 撑满父宽 |
| `width` | number \| string | 否 | — | 固定宽，数字按 px；等同定宽按钮 |
| `disabled` | boolean | 否 | `false` | 禁用 |
| `loading` | boolean | 否 | `false` | 外部点亮加载态 |
| `loadingText` | string | 否 | — | 加载期间替换的文案 |
| `loadingMode` | `ButtonLoadingMode` | 否 | `'auto'` | `'auto' \| 'inline' \| 'circle'` |
| `children` | ReactNode | 否 | — | 按钮文字；不传且带图标即纯图标钮 |
| `className` | string | 否 | — | 追加根类名（只补布局） |
| `style` | CSSProperties | 否 | — | 追加样式（只补布局）；传了可解析的 `color` 时内部 `--mptk-btn-*` 颜色变量不可覆盖；`style.width` 只定宽，不改圈的落点 |
| `onClick` | `() => unknown` | 否 | — | 返回 Promise 自动 loading；禁用 / 加载中不触发 |
| `onFailed` | `() => void` | 否 | — | `onClick` 返回 `false` 或 `Promise<false>` 时回调 |
| `onBusyChange` | `(busy: boolean) => void` | 否 | — | 内部 loading 起止各上报一次，成功 / 失败路径都成对 |
| `lockKey` | `string` | 否 | — | 浮层整框锁里的身份；登记在 `Popup` / `ContentPopup` 的 `lockExceptions` 里即可在锁期间仍可点 |

## 样式契约

| 变量 | 默认 | 作用 |
|---|---|---|
| `--mptk-control-radius` | `var(--mptk-radius-xs)` | 不传 `radius` 时的圆角 |
| `--mptk-c-border-w` | `1px` | 所有形态的描边宽（透明边也占位，保证有边 / 无边同高） |
| `--mptk-c-locked-opacity` | `.5` | 不可用（`disabled` / 加载中）的透明度 |
| `--mptk-c-btn-pressed-opacity` | `.86` | 按压态透明度（走 Taro `hoverClass`，小程序没有 `:hover`） |

按压态在手指抬起后 **70ms** 恢复（`src/ui/infra/press.ts` 的 `PRESS_STAY_TIME`）。不吃 Taro `View` 的默认值：那是 400ms，浮层秒开的场景下按钮会在遮罩之上继续挂一段按压色，看起来像「过一会儿才变色」。

`hoverClass` 取值恒定（`mptk-btn--pressed`），**不随 `loading` / `disabled` 换值**：按压过程中换值，小程序会漏掉抬手那次的移除，按压类永久挂在节点上 —— 表现为点一下进入加载态就发灰、转圈结束后也回不去，而按钮其实仍可点击。禁用态由 `.mptk-btn--disabled` 的锁定透明度定死，按压类与它同时在场时不改变观感。

禁用**只降透明度、不把品牌色涂灰** —— 涂灰会让自定义 `color` 的按钮在禁用时变成另一种颜色，与品牌不一致。

加载中与禁用是同一档「不可用」观感：转圈期间按钮降同样的透明度，按压类也被锁在同一档（`.mptk-btn--loading.mptk-btn--pressed`）—— 逻辑上 `handleClick` 早已早退、不会重复执行，但按压高亮还会动，用户就只觉得「明明点不动却还有反应」。加载结束恢复常态。两者仍用不同类表达：`--disabled` 是「被闸门或宿主禁用」，`--loading` 是「自己在跑」，不要互相借用。

## 更新日志

- 2026-11-15：重做 Button：`type / variant / size / radius / color / icon / iconAfter / block / width / loading / loadingText / loadingMode` 全套；纯图标同一组件成正方形；加载分 `auto / inline / circle` 三档；禁用态改透明度
- 2026-11-15：修两处实机问题 —— 圈色不再经 `currentColor` 中转（Skyline 下圈整个消失），图标节点 `line-height` 压到 1（纯图标钮字形靠上）
- 2026-11-15：圈径改成 `1em`（与图标同尺寸，不再比图标大）；circle 居中改用定位层，不再与旋转动画抢 `transform`
- 2026-11-15：`md` 档字号 15 → 14（对齐 WeUI medium 的 40/14）
- 2026-11-23：字号到 md 封顶 14px，lg / xl 只加高不放大字（去掉字号与行高覆盖）；演示站所有弹窗按钮统一 md（40 / 14），竖线档与其它形态一致
- 2026-11-15：新增 `--mptk-c-btn-pressed-opacity` 配置项
- 2026-11-15 16:45:00：控件默认档 md → sm（32 / 14，对齐 WeUI mini）
- 2026-11-15 17:05:00：实心语义块的字色统一走新增的 `--mptk-fg-on-accent`（明暗都是白），不再借用 `--mptk-surface-1`
- 2026-11-16 13:48:23：按压反馈抬手后 70ms 恢复（PRESS_STAY_TIME），不吃 Taro View 的 400ms 默认
- 2026-11-25 11:56:20：登记 onBusyChange 与 lockKey
- 2026-12-04：加载中改按不可用态呈现 —— 与禁用同一档透明度，按压反馈一并压住（此前「转圈的那个不灰」把「能不能点」和「谁在跑」压成一个信号，出现点不动却还有反应）
- 2026-11-30：品牌色改明暗 WCAG 角色派生（schemaVersion 2），outline / ghost 底用配置里的页面底色字面量；新增 `color-roles` / `button-color` 细出口，宿主入口用 `HOST_KIT_CONFIG` 注入策略
- 2026-11-30：参数表补 `glyph`（自绘前置图标，与 `icon` 互斥且优先）
- 2026-12-02：`onClick` 返回 rejected Promise 时走 `onFailed` + 错误日志，不再把错误重抛成未捕获拒绝（与 Switch / Segmented 口径一致）
- 2026-12-04：`hoverClass` 固定为 `mptk-btn--pressed`，不再在 loading / disabled 时切 `none` —— 按压中换值会让小程序漏掉抬手移除，按压态永久残留；禁用态按压仍锁在锁定透明度
- 2026-12-07 22:40:08：solid 字色改逐色相 fg-on-<type>，default soft 描边改取 --mptk-border-opaque
- 2026-12-08：default solid 底由 `--mptk-surface-3` 改为 `--mptk-neutral-solid`、字由 `--mptk-fg` 改为 `--mptk-fg-on-neutral-solid`，与 Tag 默认实心档同口径，两档主题都是白字
- 2026-12-08 10:51:36：色输入契约改为已知库变量映射语义色档、未知变量拒绝、具体色值保留
- 2026-12-08 11:36:10：导出清单补齐本轮新增色值 helper 与类型
- 2026-12-08 11:54:15：color-roles 出口补 buttonColorPolicyFromKitConfig
- 2026-12-10 16:25:31：组件出口自动带样式后，去掉显式引 style 的旧说法并登记细路径
