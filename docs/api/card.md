# Card 卡片

## 接口 / 导出

`mp-taro-kit/ui/card`：`Card`、`CardProps`、`CardHead`、`CardHeadProps`、`CardContent`、`CardContentProps`、`CardVariant`、`CardRadius`、`CardSize`、`CardColor`、`BuiltinCardColor`、`CardState`、`CardStateInput`、`CardColorParts`、`CardInlineStyle`、`CARD_VARIANTS`、`CARD_RADII`、`CARD_SIZES`、`CARD_COLORS`、`resolveCardState`、`resolveCardColor`
`mp-taro-kit/ui/card/content`：`CardContent` 的细路径出口
`mp-taro-kit/ui/card`：Card 组件出口，自动带入 `ui/card/style`；`mp-taro-kit/ui/card/head` 导出 `CardHead`、`mp-taro-kit/ui/card/content` 导出 `CardContent`，均为块级细路径

通用卡片容器：只负责「一层壳」（形态、圆角、面、描边、裁切）。`cover` / `footer` 是固定边缘槽位 props；`children` 是块序列，顶层块为 `CardHead` / `CardContent` / `CellGroup`，以及自动包进 `CardContent` 的原始字符串 / 数字。Card 在相邻块之间插入一条 `mptk-card__divider`，块自身不画线；壳四向 padding 恒为 0，留白由块各自持有。Card 与 Cell 在代码层零耦合，组合只靠继承的通用 CSS 变量 `--mptk-block-inset` / `--mptk-block-edge-w`。props 类型以 `dist/ui/card/index.d.ts` 为真源。

## 设计依据

| 库 / 体系 | 做法 | 本库的取舍 |
|---|---|---|
| Ant Design Mobile | `title` / `extra` props，children 自动包进 `adm-card-body` | 取「body 由组件生成」；标题改走 `CardHead`，不保留 title prop |
| TDesign | `cover` / `header` / `content` / `footer` 多槽 | 取 `cover` / `footer` 槽位，正文走 `CardContent` |
| shadcn/ui | `CardHeader` / `CardContent` / `CardFooter` 组合子组件 | 取「结构用 children、档位用 prop」；标题压成一层 `CardHead` |
| Arco / Naive UI | `bordered` / `size` / `variant` 等档位 | 收成一支 `variant` 与 `size` / `radius` 枚举 |
| Vant Weapp | `CellGroup inset` 自带卡壳 | 不取：本库已有通用 Card，列表不自带第二套壳 |
| MUI Paper / Chakra / Radix | 面与边做成一支形态轴 | 取 2×2 四形态，不引阴影轴 |

不开放 `*-style` / `*-ClassName` 逃生口：颜色与尺寸只在 `kit.config.mjs` 写一次，宿主改变量或加业务类名。不开放阴影轴：全库平面，卡片浮起由宿主覆盖 `--mptk-c-card-border`。

## 形态矩阵

| `variant` | 面 | 边 | 色值落点 |
|---|---|---|---|
| `surface`（默认） | 有 | 有 | 染面 |
| `filled` | 有 | 无 | 染面 |
| `outline` | 无 | 有 | 染边 |
| `plain` | 无 | 无 | 不参与 |

## 参数 / 输入

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `cover` | ReactNode | — | 顶部封面，贴卡片边缘，不参与块间线 |
| `footer` | ReactNode | — | 底部操作区，不参与块间线 |
| `children` | ReactNode | — | 顶层块序列：`CardHead` / `CardContent` / `CellGroup`；字符串 / 数字自动包进 `CardContent` |
| `variant` | `CardVariant` | `'surface'` | 面与边的四种组合 |
| `radius` | `CardRadius` | `--mptk-c-card-radius` | `none` / `xs` / `sm` / `md` / `lg` / `xl` |
| `size` | `CardSize` | `'md'` | 只换分区间距 `--mptk-c-card-spacing` |
| `footerDivider` | boolean | 有 footer 则 true | 底部线；块间线不受它影响 |
| `color` | `CardColor` | `--mptk-c-card-bg` | 内置色名或任意 CSS 色值；按形态落通道 |
| `onClick` | `() => void` | — | 给了才派生按压态 |
| `disabled` | boolean | `false` | 短路 `onClick` 与按压反馈 |
| `loading` | boolean | `false` | 等待态，不短路点击 |
| `loadingContent` | ReactNode | — | 替换主体的等待内容槽位 |
| `className` | string | — | 追加根类名 |

## 行为约定

- 壳四向 padding 恒 0；`CardHead` / `CardContent` / `mptk-card__footer` 各自四向 `var(--mptk-c-card-spacing)`；`CellGroup` 的行自带水平留白。
- 顶层节点的数组与 `Fragment` 摊平后参与计数；一个顶层节点是一块，函数组件返回多个块时仍算一块。字符串与数字自动包进 `CardContent`。
- 相邻块之间恰好一条 `mptk-card__divider`，通到卡片边；线只占 1px，不产生额外间距。首块前、末块后不插线。
- `CardHead` 不画线，只承载标题内容；标题文字由宿主写 `mptk-card__title` / `mptk-card__subtitle` 取字号档。
- 卡片内 `.mptk-card` 声明 `--mptk-block-inset: var(--mptk-c-card-spacing)`、`--mptk-block-edge-w: 0` 与 `--mptk-c-cell-group-bg: transparent`；Cell 行缩进、CellGroup 组级外框与组底色继承这三个变量，不再有 Card 上下文、贴边识别或边界提示。
- 圆角默认 `--mptk-c-card-radius`；按压反馈是叠在根底上的半透明层 `--mptk-c-card-press`，四种形态都能看到。
- 颜色：内置色名走修饰类切 `--mptk-<name>-soft`，任意 CSS 色值走内联；有面染底、只有边染线、`plain` 不参与。
- 样式随 `ui/card` 出口自动带入，无需再显式引 `ui/card/style`。

## 结构类名

`mptk-card`（根，含 `--surface` / `--filled` / `--outline` / `--plain`、`--radius-*`、`--size-*`、`--<色名>`、`--clickable`、`--pressed`、`--disabled`、`--busy`）、`mptk-card__cover`、`mptk-card__body`（组件内部生成，宿主不手写）、`mptk-card__divider`、`mptk-card-head`、`mptk-card__content`、`mptk-card__footer`。

## 与 Cell 组合

`Card` 提供壳，`CellGroup` 只管行。消费方不传形态参数，直接把 `CellGroup` 作为 Card 的顶层块：

```tsx
import { Card, CardHead, CardContent } from 'mp-taro-kit/ui/card'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

// 正例
<Card>
  <CardHead><View className="mptk-card__title">账号信息</View></CardHead>
  <CellGroup>
    <Cell title="昵称" value="张三" />
  </CellGroup>
</Card>

// 反例：双层壳
<Card>
  <Card>
    <CellGroup><Cell title="昵称" value="张三" /></CellGroup>
  </Card>
</Card>
```

`CellGroup` 没有 `inset` / `frame`；`border` 只管组级上下外框线画不画（默认 `both`），不提供卡片外观，要卡片样子就套 `Card`。卡片内缩进来自继承的 `--mptk-block-inset`，组级上下线由 `--mptk-block-edge-w` 归零，组底色由 `--mptk-c-cell-group-bg: transparent` 归卡面，块间线由 Card 生成，不存在两道缩进、两条线或第二层底色。

## 示例

```tsx
<Card><CardContent>卡片内容</CardContent></Card>

<Card variant="outline" color="teal">
  <CardContent>只有边：色值染这条线</CardContent>
</Card>

<Card cover={<Image src={banner} mode="widthFix" />} footer={<Button size="sm">续费</Button>}>
  <CardHead>
    <View className="mptk-card__title">会员中心</View>
    <View className="mptk-card__subtitle">有效期至 2026-12-31</View>
  </CardHead>
  <CardContent>积分 2,480</CardContent>
  <CellGroup title="权益">
    <Cell title="专属客服" value="已开通" />
  </CellGroup>
</Card>

<Card>
  <CardHead><View className="mptk-card__title">提示</View></CardHead>
  <CardContent>第一段内容</CardContent>
  <CardHead><View className="mptk-card__title">确认</View></CardHead>
  <CardContent>第二段内容</CardContent>
</Card>
```

## 更新日志

- 2026-11-29：契约重构：删除元素树扫描与 Card/Cell 上下文；块间线由 Card 按顶层顺序插入；新增 `CardContent`；`CardHead` 不再画线；组合缩进改走通用块变量
- 2026-11-29 12:10:00：重构为容器画线/块不画线契约，新增 CardContent
- 2026-11-29 12:55:59：children 顶层块补全字符串/数字自动包 CardContent；块间线由 Card 插、CardHead 不画线
- 2026-12-08：同步 `CellGroup.border` 回归：卡片形态仍只由 Card 提供，`border` 只管组级上下外框线
- 2026-12-10 16:25:32：组件出口自动带样式后，去掉显式引 style 的旧说法并登记细路径
