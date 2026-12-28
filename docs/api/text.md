# 内联文本

Skyline 不支持 inline 布局，`View` 里混写直接文本与嵌套 `Text` 会竖排；WebView 则原生内联，且原生 `text` 是 inline 盒，直接承载不了块级样式。本出口提供双端一致的文本容器 `Text` 与混排容器 `Span`，根 `Text` 补块级语义、嵌套片段保持内联，让业务不再逐页手写 `flex-direction: row` 补丁。

## 接口 / 导出

出口：`mp-taro-kit/text`

```tsx
import { Text, Span } from 'mp-taro-kit/text'
import type { TextProps, TextSize, SpanProps } from 'mp-taro-kit/text'
```

| 导出 | 说明 |
|---|---|
| `Text` | 文本容器，渲染原生 `text`；根级 `display: block` 承载块级样式，直接文本 + 嵌套 `Text` 内联分段、长文自然换行与内联点击；嵌套 `Text` 保持内联 |
| `Span` | 内联混排容器，承载 `text` 与 `image` / `navigator` 混排；Skyline 渲染原生 `span`，WebView 渲染 `display: inline` 的 `view`，同一套 props |
| `TextSize` | `'4xs' \| '3xs' \| '2xs' \| 'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl' \| 'nav'` |
| `TextProps` | Taro `TextProps` + `size?: TextSize` |
| `SpanProps` | `id` / `className` / `style` / `hidden` / `onClick` / `children`（Taro `Span` 与 `View` 共同支持的属性集） |

### 参数

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `Text.size` | `TextSize` | 否 | 字号档名 | 设置成对的 `font-size` / `line-height`（`--mptk-font-*` / `--mptk-line-*`）；不传继承所在文字 |
| `Text` 其余 props | Taro `TextProps` | 否 | 同 Taro | `className` / `style` / `onClick` / `selectable` / `maxLines` 等原样透传 |
| `Span` props | `SpanProps` | 否 | 同表 | `className` / `style` / `hidden` / `onClick` 等在两端分支原样透传 |

`4xs`（18/26px，视觉 9pt）是字号轴最小档，仍高于原定 8pt 可读下限；`2xs`（22/30px，视觉 11pt）补在 `3xs`（20/28px）与 `xs`（24/34px）之间，行高沿用小字端 +8px 节奏。字号档与控件高度档各自独立，`4xs` / `2xs` 只服务 `Text` 等纯文字场景，不进 Tag / 可点控件的尺寸枚举。

## 双端行为与边界

- **块级与内联分工**：Skyline 的 `display` 只支持 `none / flex / block`，写 `inline` 无效；WebView 原生 `text` 是 inline 盒，`text-align` / `margin` / `height` 等块级样式不生效。因此根 `Text` 显式 `display: block`（Skyline 与 WebView 都是合法块盒，可直接替换块级 `View`），嵌套 `Text` 与 `Span` 内的 `Text` 经 `InlineTextContext` 不设 `display`、保持原生内联；`style` 传入 `display` 时覆盖默认值。宿主开不开 `defaultDisplayBlock` 都不需要改业务结构。
- **`Span` 的双端分流**：`Taro.getRenderer()` 取当前页渲染后端（微信官方按页面/组件实例 `renderer` 判定）：`skyline` 走 Taro `Span`（原生 `span`，不写 `display`），其余（含 `webview` 与非 weapp）走 `View` 并内联 `display: inline`。Skyline 分支不输出无效声明。Taro peer 下限 `>=4.3.0` 提供 `Span` 与 `getRenderer`；微信官方 `span` 文档仅标注 Skyline 支持并要求用最新 Nightly 开发者工具调试，未给出最低基础库版本。
- **样式下发口径**：根 `Text` 的 `display: block`、`Text.size` 与 `Span` 的 WebView `display: inline` 均走内联样式（同 `Icon` 的 `size` 口径），字号直接引用 `var(--mptk-font-*)` / `var(--mptk-line-*)`，不依赖独立 CSS 文件；宿主 `style` 同名属性覆盖默认值。
- **容器选型**：多段纯文本（含标题、说明、高亮数字、可点链接）用根 `Text` 直接替换原块级 `View`，内联片段用嵌套 `Text`；文本与 `image` / `navigator` 混排用 `Span`；图标 + 文本等需要对齐、间距或换行的复合行仍用 `View` + flex 布局。
- **全局 reset**：`kit.config.mjs` 的 `platform.boxSizing.nodes` 含 `span`，与 `text` 一致吃 `border-box`。
- **禁止事项**：不要用 `View` 包多段内联文本，不要在业务页逐处补 `display: flex; flex-direction: row; white-space: nowrap` 来绕开竖排（`nowrap` 会锁死长文案换行）。

## 迁移对照

多段纯文本（签到标题、说明里的可点链接）：

```tsx
// 之前：Skyline 下竖排；逐页补 flex-row + 拆多个 Text 是补丁
<View className="title">
  <Text>本周已签到</Text>
  <Text className="count">{days}</Text>
  <Text>天</Text>
</View>

// 之后：块级 View 直接换成 Text，text-align / margin / height 与长文换行两端一致
<Text className="title" size="md">
  本周已签到<Text className="count">{days}</Text>天
</Text>
<Text className="desc" size="4xs">
  签到领取的“燃油补助”请前往<Text onClick={openTank}>我的油箱</Text>查看及提取。
</Text>
```

`.title` / `.desc` 上原有 `text-align: center`、`margin-top`、`height` 等块级样式照旧生效，无需改写法；点状高亮与链接仍由嵌套 `Text` 承担内联语义。

文本与图片 / 链接混排：

```tsx
<Span>
  <Text>赠品</Text>
  <Image src={giftIcon} mode="heightFix" />
  <Navigator url="/pages/gift/index">查看规则</Navigator>
</Span>
```

## 验证边界

本仓库自检只覆盖产物、渲染结构与样式变量，不含微信开发者工具 / 真机渲染；`Text` 在 `defaultDisplayBlock: true/false` 下的排版（含块级 `text-align` / `margin` / `height`、嵌套 `Text` 换档）与 `Span` 的双端混排须在宿主小程序验证；Skyline `span` 分支需用最新 Nightly 开发者工具，见[本地开发与验证](../development/build-and-test.md)与[Skyline 渲染引擎](../dependencies/skyline-rendering.md)。

## 更新日志

- 2026-12-27：新建，记录 Text / Span 双端内联能力与 4xs 字号档契约
- 2026-12-27 23:22:27：复审返修：根 Text 显式 display: block，嵌套 Text 与 Span 内保持内联；补 Span Nightly 工具门槛与块级样式迁移口径
- 2026-12-28 23:19:16：TextSize 补 2xs 22/30 纯文字档
