# Badge 徽标

## 接口 / 导出

`mp-taro-kit/badge`：`Badge`、`BADGE_DOT_SIZES`、`BadgeProps`、`BadgeDotSize`
`mp-taro-kit/badge`：Badge 组件出口，自动带入自己的样式

徽标：在数字、文字或小红点上做角标，负责数值呈现与压角定位，不带业务语义。角标贴被标记物的右上角并外探半个身位；不给被标记物时角标自身成独立胶囊或圆点。效果展示在 `demo/` 徽标页。

## 参数 / 输入

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `count` | `number \| string` | 否 | — | 数字或文字角标；`0` 照常显示，不隐藏 |
| `dot` | `boolean` | 否 | 默认 `false` | 小红点；给了它优先于 `count` |
| `dotSize` | `BadgeDotSize \| number` | 否 | 档位 `xs`/`sm`/`md`/`lg` 或 750 稿数字 | 红点直径；仅对 `dot` 生效，不传取 `md`（16px） |
| `max` | `number` | 否 | — | 数字封顶，超出显示 `${max}+`；只对 `number` 生效，文字不截 |
| `color` | `string` | 否 | 色值或 CSS 变量字符串 | 角标底色，覆盖默认的 `--mptk-danger`；不做 WCAG 校验 |
| `children` | `ReactNode` | 否 | — | 被标记物；不给则角标独立展示 |
| `className` | `string` | 否 | — | 追加根类名 |

## 行为

- `dot` 与 `count` 同时给时只出红点，不往里塞数字。
- `dotSize` 只改红点直径，不影响数字胶囊；档位走 `BADGE_DOT_SIZES` 指向的红点直径变量，数字按 750 稿口径经 `cssLength` 输出（小程序 `rpx`，多端按 `Taro.pxTransform`）。压角偏移是 `translate(50%, -50%)`，会随直径自动居中；独立展示同样按传入直径生效。
- `max` 只比较 `number`：`9` / `20` / `120` 配 `max={99}` 得 `9` / `20` / `99+`；`count="99+"` 原样显示。
- 无 `children` 且没有可显示角标（`count` 与 `dot` 都不给）时组件不渲染任何节点，不留空壳。
- 有 `children` 时根收缩到被标记物宽高，角标压在右上角；无 `children` 时根就是角标本身，落在常规文档流里。
- 数值与文案都由调用方给，组件不取全局状态、不做格式化。

## 样式契约

| 类名 | 作用 |
|---|---|
| `.mptk-badge` | 根，相对定位 + `inline-block` 收缩包裹被标记物 |
| `.mptk-badge__dot` | 圆点角标，默认直径 `--mptk-c-badge-dot-md`（即 `--mptk-space-2`） |
| `.mptk-badge__count` | 数字 / 文字胶囊，高 `--mptk-control-h-3xs`、左右 `--mptk-space-1` |
| `.mptk-badge--standalone` | 独立展示：撤掉压角偏移，根即角标 |

红点直径是独立派生档，真源在 `kit.config.mjs` 的 `component.badge.geometry`，取值见[设计基础](../architecture/design-foundation.md#42-其余档位)：

| 档位 | 750 稿直径 | 变量 | 视觉 |
|---|---|---|---|
| `xs` | 12px | `--mptk-c-badge-dot-xs` | 6pt |
| `sm` | 14px | `--mptk-c-badge-dot-sm` | 7pt |
| `md`（默认） | 16px | `--mptk-c-badge-dot-md` → `var(--mptk-space-2)` | 8pt |
| `lg` | 18px | `--mptk-c-badge-dot-lg` | 9pt |

压角偏移走 `--mptk-s-half` / `--mptk-s-half-neg`，默认底色 `--mptk-danger`、字色 `--mptk-fg-on-danger`（按危险底色算对比度），圆角 `--mptk-radius-pill`，字号 `--mptk-font-3xs`（750 稿 20px，与 32px 高的 `--mptk-control-h-3xs` 配对，视觉仍是 10 / 16pt；比纯文字最小档 `4xs` 18px 高一档）。数字胶囊描边取 `--mptk-surface-2`、宽 `--mptk-c-border-w`，压在内容上时与底分开（对齐 Vant 的 badge-border）。

角标不设 `z-index`，不参与任何层级比较；横排时相邻角标是否重叠完全由调用方间距决定（数字胶囊外探约半个身位，独立圆形约一个身位），成熟库示例同样靠间距而非层级。间距必须加在 Badge 根外层，不要加在被标记物上——被标记物的外边距会撑大 Badge 根，角标跟着偏移、离开主体。

## 与 Tag 的边界

Badge 是角标：数字、文字与红点都挂在被标记物角上，独立展示时自身成胶囊或圆点。Tag 是文字底衬，作为内容排在文档流里，两者形态与用途不同，Badge 不复用 [Tag](tag.md)。需要带图、带渐变的大号外伸徽标走 ContentPopup 的 `badge` 配置，也不复用本组件。

## 更新日志

- 2026-12-05：新增 Badge 契约：压角定位、`max` 封顶、`color` 覆盖与无 children 独立展示
- 2026-12-05：按 Vant 移植角标描边与 `inline-block` 根；补组件内局部层级抬升，修横排遮挡；重写与 Tag 的边界
- 2026-12-05 15:56:23：补 Skyline 下 z-index 仅同父级生效的边界，横排间距由调用方留
- 2026-12-05 16:01:11：去掉角标 z-index，横排间距改由调用方在 Badge 根外层留
- 2026-12-05 16:23:47：数字胶囊字号降到 10px（font-3xs），与 16px 高配对
- 2026-12-07 22:40:08：默认字色改取 --mptk-fg-on-danger
- 2026-12-10 16:25:31：组件出口自动带样式后，去掉显式引 style 的旧说法并登记细路径
- 2026-12-11 23:33:58：尺寸契约同步为 Taro 默认 750 设计宽：稿面 px 翻倍，JS 逻辑 px、native pt、0px 零基线保持
- 2026-12-27：纯文字最小档新增 `--mptk-font-4xs`（18px），修正「3xs 是字号最小档」口径，角标字号不变
- 2026-12-28 22:14:55：新增 dotSize 红点四档与 750 稿数字，补样式契约与更新日志
