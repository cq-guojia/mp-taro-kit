# Tag 标签

## 接口 / 导出

`mp-taro-kit/tag`：`Tag`、`TagProps`、`TagType`、`TagSize`、`TagRadius`、`TagVariant`
`mp-taro-kit/tag`：Tag 组件出口，自动带入自己的样式

标签：关键词与短文标记。只负责一块文字底衬（底色、字色、圆角、高度、图标），内容由 `children` 注入，不带业务语义。高度吃全库刻度 token，圆角吃全库圆角档，颜色直接引既有语义色与语义浅色档，不新增色值。

## 设计依据

对照 Vant Tag（公开文档 `packages/vant/src/tag/README.zh-CN.md`）与 TDesign 小程序 Tag（`tag/type.d.ts`）：

| 上游 | 本库取舍 |
|---|---|
| `type` 四色 | 取，映射到既有语义色 `business / success / warning / danger`，默认 `default` 灰 |
| `plain` 空心 | 取，表达为 `variant: solid / soft / outline` 三态（见下） |
| `round` 胶囊 / `mark` 半圆角 | 取：胶囊用 `radius="pill"`，`mark` 单独一条布尔（接管四角，左直角右半圆） |
| `size` | 取，但**不另起一套数值**：直接吃全库高度刻度 `--mptk-control-h-*`，档名与物理高度一一对应 |
| `closeable` / `show` / `close` | 不取：可删除标签的状态由宿主管理，基础库不持状态 |
| `color` / `text-color` 任意值 | 不取：颜色只在配置里换，避免绕过档位 |

本库比上游多做的一步：上游的 Button 与 Tag 各自一套尺寸枚举，同名不同值；本库只有一条高度刻度，两边取子集，**同名档必然同高**（标签 `xs` 与按钮 `xs` 都是 24）。

## 尺寸

下表是 750 稿 px（视觉 pt 为数值的一半）。

| 档 | 高度 | 字号 | 左右内边距 | 说明 |
|---|---|---|---|---|
| `3xs` | 32（`--mptk-control-h-3xs`） | `--mptk-font-3xs`（20） | `--mptk-space-1`（8） | 最小档；24px 字在 32px 高里会顶满上下，所以字降到 20 |
| `xxs` | 40（`--mptk-control-h-xxs`） | `--mptk-font-xs`（24） | `--mptk-space-1`（8） | 32 与 48 之间的过渡档；同样只对标签开放 |
| `xs`（默认） | 48（`--mptk-control-h-xs`） | `--mptk-c-tag-font`（24） | `--mptk-c-tag-px`（16） | 与按钮 / 开关 / 分段 `xs` 等高 |
| `sm` | 64（`--mptk-control-h-sm`） | `--mptk-font-sm`（28） | `--mptk-space-3`（24） | 与控件 `sm` 等高 |
| `md` | 80（`--mptk-control-h-md`） | `--mptk-font-md`（30） | `--mptk-space-4`（32） | 与控件 `md` 等高；标签很少有这么大场景，保留备用 |

高度用 `min-height` 吃刻度 token、`line-height` 压到 `--mptk-s-line-flat`，靠 `align-items: center` 居中——**上下不再有内边距参与撑高**。所以改字号不会把高度带跑，同档标签与控件并排必然齐平。`3xs` / `xxs` 两档视觉低于最小可点目标（稿面 32 / 40，视觉 16 / 20pt），只对标签开放，可点控件不开放。

## 跟在文字后面

「正文后面挂一个小标记」（`会员价 ¥99 [新客]`）用最小的 `3xs` 档，它不是另一种组件，就是一个不占行的 Tag。

小程序里 `view` 进不了 `text` 的行内流，行内组合只能是一行 flex：

```tsx
<View className="row">
  <Text>会员价 ¥99</Text>
  <Tag size="3xs" type="primary" className="row__mark">新客</Tag>
</View>
```

```css
.row { display: flex; flex-direction: row; align-items: baseline; }
.row__mark { margin-left: var(--mptk-space-1); }
```

- 按基线对齐（`align-items: baseline`）：标记与正文共用一条基线。`vertical-align` 在 flex 项上不生效，不要写，也不要靠负 margin 硬压。
- 不撑行高：标记高 32，正文行高 40（`--mptk-line-sm` 及以上，均为 750 稿值）时整行还是 40。正文压到 32 行高及以下时标记会把那一行顶高，这种排版不要挂标记。
- 全库最小字号是 `--mptk-font-4xs`（18px，视觉 9pt），配 `--mptk-line-4xs`（26px），仍高于原定 8pt 可读下限；最小高度档仍是 `--mptk-control-h-3xs`（32px），`3xs` 已是高度刻度的底。视觉 8pt 级（稿面 16px）不做：低于可读下限，且加一档会让「同名档与控件等高」出现例外。`4xs` 只服务 `Text` 等纯文字场景，不进 Tag 与可点控件高度档。

## 底色形态

| variant | 底 | 描边 | 字 |
|---|---|---|---|
| `solid`（默认） | 语义色本身 | 无（实心块加描边会看着小一圈） | 逐色相取 `--mptk-fg-on-<type>`（构建期按底色算对比度，绿 / 橙取深墨）；`default` 取 `--mptk-c-tag-fg` |
| `soft` | 语义浅色档（`--mptk-business-soft` 等） | 语义色本身 | 语义色本身 |
| `outline` | `--mptk-surface-1` | 语义色本身 | 语义色本身 |

`soft` 就是「边深、中间浅」那一档：底色取语义色自带的浅色阶（明色 8% 混白、暗色 12% 叠底），不用宿主另配色。`default` 色的 soft 底取 `--mptk-default-soft`（明 `gray-1` / 暗 `gray-3`），边取 `--mptk-border-opaque`（不透明中性描边，半透明边在这种浅底上会发灰）。

## 圆角

| 取值 | 圆角 |
|---|---|
| 不传 | `--mptk-c-tag-radius`（默认 `radius-xs`，750 稿 8） |
| `xs` / `sm` / `md` / `lg` / `xl` | 同名全库圆角档（4 / 8 / 12 / 16 / 20） |
| `pill` | `--mptk-radius-pill`（两端半圆） |
| `mark` 布尔 | 接管四角：左上 / 左下直角，右上 / 右下半圆 |

## 图标

| 形态 | 写法 | 规则 |
|---|---|---|
| 前置图标 | `icon="库名:图标名"` | 图标在文字左侧，间距 `--mptk-space-1` |
| 后置图标 | `iconAfter="库名:图标名"` | 图标在文字右侧，间距同上 |
| 纯图标 | 只给 `icon` / `iconAfter`、不给 `children` | **必然是正方形**：宽高都锁成同档高度、左右内边距归零、`flex: none` 挡住父容器拉伸 |

纯图标不接宽度参数：方向就是「宽度 = 档位高度」。想让图标块更大，换 `size` 档，不要给宽度。

图标是字体图标，`mp-taro-kit/icon` 出口自带六个对外库的全量样式；没引这条出口时标签仍然排版正确，只是字形不显示。

## 参数 / 输入

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `type` | `TagType` | 否 | `'default'` | `'default' \| 'primary' \| 'success' \| 'warning' \| 'danger'` |
| `size` | `TagSize` | 否 | `'xs'` | `'3xs' \| 'xxs' \| 'xs' \| 'sm' \| 'md'` |
| `variant` | `TagVariant` | 否 | `'solid'` | `'solid' \| 'soft' \| 'outline'` |
| `radius` | `TagRadius` | 否 | 取 `--mptk-c-tag-radius` | `'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl' \| 'pill'` |
| `mark` | boolean | 否 | `false` | 单侧半圆，接管四角 |
| `icon` | string | 否 | — | 前置图标，`库名:图标名` |
| `iconAfter` | string | 否 | — | 后置图标，`库名:图标名` |
| `children` | ReactNode | 否 | — | 标签文字；不传且带图标即纯图标标签 |
| `className` | string | 否 | — | 追加根类名 |

## 样式契约

| 变量 | 默认 | 作用 |
|---|---|---|
| `--mptk-c-tag-radius` | `var(--mptk-radius-xs)` | 不传 `radius` 时的圆角 |
| `--mptk-c-tag-px` | `var(--mptk-space-2)` | 默认档（`xs`）左右内边距 |
| `--mptk-c-tag-font` | `var(--mptk-font-xs)` | 默认档（`xs`）字号 |
| `--mptk-c-tag-bg` | 明 `gray-solid`（`#6f7682`）/ 暗 `gray-solid`（`#626a75`） | 默认（`default` + `solid`）实心底；与 Button 默认实心档共用同一支中性实心底，明档深到能撑白字（4.58:1） |
| `--mptk-c-tag-fg` | 明 `#fff` / 暗 `#fff` | 默认（`default` + `solid`）实心字；由 `--mptk-c-tag-bg` 在构建期派生，不能沿用全局 `--mptk-fg`。改底色时这条会跟着重算 |
| `--mptk-c-border-w` | `2px`（750 稿） | `soft` / `outline` 的描边宽 |
| `--mptk-business-soft` / `-success-soft` / `-warning-soft` / `-danger-soft` / `-default-soft` | 指向对应色板的浅色档 | `soft` 形态的底 |

高度不再有专属变量：直接引用 `--mptk-control-h-3xs / -xxs / -xs / -sm / -md`。原先的 `--mptk-c-tag-py` / `--mptk-c-tag-line` 已删除——它们只用来「凑高度」，正是要根除的写法。`3xs` 档的字号取 `--mptk-font-3xs`（750 稿 20px，视觉 10pt），比纯文字最小档 `4xs`（18px）高一档。

## 与 Badge 的边界

Badge 是角标：数字、文字与红点都挂在被标记物角上，或独立成胶囊 / 圆点；Tag 是文字底衬，排在文档流里，两者不互相复用。演示站里：首页顶部的渲染器 / 版本号 / 构建号取 `3xs` + `radius="pill"` 的实心形态（渲染器走 `primary`，版本号 / 构建号走默认灰）；主题配置页「基础配置」里那两条明暗色条就是 `xs` 档的 Tag（底色由宿主 className 覆盖成对应 token）；尺寸页的档位 chip 走默认 `xs`。

## 更新日志

- 2026-11-15 14:18:54：新增 Tag 标签：展示类圆角语义变量 --mptk-c-tag-radius，type / variant / radius 三种形态
- 2026-11-15：加 `size`（xxs / xs / sm / md，吃全库高度刻度，默认 xs）；高度改由 `min-height` 定，删除 `--mptk-c-tag-py` / `--mptk-c-tag-line`
- 2026-11-15：`shape` 三态改为 `radius` 档位轴 + `mark` 布尔；新增 `variant`（solid / soft / outline）与语义浅色档 `--mptk-*-soft`；新增 `icon` / `iconAfter`，纯图标标签强制正方形
- 2026-11-15：16px 档改名 `3xs` 并把字号降到 `--mptk-font-3xs`（10px）；空出的 `xxs` 给新增的 20px 档，标签尺寸变为 3xs / xxs / xs / sm / md
- 2026-11-15 17:05:00：实心语义块的字色统一走新增的 `--mptk-fg-on-accent`（明暗都是白），不再借用 `--mptk-surface-1`
- 2026-12-05 15:45:14：与 Badge 的边界改为角标与文字底衬之分，不再写数字与红点
- 2026-12-05：演示页重排为尺寸 / 跟在文字后面 / 语义色 / 底色形态 / 圆角与标记 / 图标六块；删掉 25 格矩阵、重复的类型行与块内注释小字，说明并入每块 hint
- 2026-12-05：补「跟在文字后面」行内用法：`3xs` 配 flex 基线对齐、不撑行高，并写明刻度到 10px / 16px 为止
- 2026-12-07 22:40:08：solid 字色改逐色相 fg-on-<type>，soft 描边改取 --mptk-border-opaque
- 2026-12-08：默认实心档底色改 `--mptk-neutral-solid`（明 `#6f7682` / 暗 `#626a75`），字色仍由底色派生，两档都是白字；删除没有消费方的 `--mptk-fg-on-accent`
- 2026-12-10 16:25:33：组件出口自动带样式后，去掉显式引 style 的旧说法并登记细路径
- 2026-12-11 23:33:59：尺寸契约同步为 Taro 默认 750 设计宽：稿面 px 翻倍，JS 逻辑 px、native pt、0px 零基线保持
- 2026-12-27：纯文字最小档新增 `--mptk-font-4xs`（18px），Tag 高度档与 3xs 字号不变，修正「3xs 是字号最小档」口径
