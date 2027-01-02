# Segmented 分段选择

## 接口 / 导出

`mp-taro-kit/segmented`：`Segmented`、`SegmentedProps`、`SegmentedItem`、`SegmentedSize`、`SegmentedFontSize`、`SegmentedWidth`、`SegmentedAlign`、`SegmentedIndicator`、`SegmentedIndicatorConfig`、`SegmentedIndicatorProp`、`SegmentedThumbIndicator`、`SegmentedLineIndicator`、`SegmentedLineWidth`、`SegmentedLineAnchor`、`SegmentedLineRadius`、`SegmentedRadius`、`SegmentedAutoScroll`、`SegmentedAutoScrollConfig`、`SegmentedAutoScrollProp`、`SegmentedScrollMargin`、`SegmentedScrollMarginValue`、`ControlColor`、`BuiltinControlColor`
`mp-taro-kit/segmented`：组件出口，自动带入自己的样式

从 N 个候选里选 1 个：`value` 是宿主给的真值，组件完全受控；点第 k 段选第 k 段，点已选中段不重复触发。段数不固定为 2，与二元翻转的 [Switch 开关](switch.md) 是两个不同组件。

### 参数 / 输入

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `items` | `readonly SegmentedItem<T>[]` | 是 | `value` 唯一 | 段清单；空数组时只渲染空容器 |
| `value` | `T extends string` | 是 | 应命中某个 `item.value` | 宿主唯一真值；等待期间位置不动、无临时显示值，成功后由宿主回传新值才切换 |
| `onChange` | `(next: T) => unknown` | 否 | 返回 thenable 时进入等待态 | 点某段调用，`next` 是该段的 `value` |
| `onFailed` | `() => void` | 否 | 无 | 等待失败时通知宿主；组件不做回弹，位置从未变过 |
| `size` | `'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl'` | 否 | 默认 `sm` | 取 `--mptk-control-h-*`；刻度七档中的可点五档 24 / 32 / 40 / 48 / 56（`3xs` / `xxs` 只对 Tag 开放） |
| `fontSize` | `TextSize \| number` | 否 | 跟随 `size` | 独立于 `size` 的文字字号；传底座 `TextSize` 档位（如 `'3xs'`）成对带出 `--mptk-font-*` / `--mptk-line-*`，传数字按 750 稿转长度并按 `1.4` 配套行高 |
| `width` | `'fit' \| 'ratio' \| 'equal' \| 'scroll'` | 否 | 默认 `fit` | 段宽策略：按内容铺开（普通 View）/ 内容 + 剩余均摊 / 严格等分 / 确定宽紧凑可横滚，见下 |
| `align` | `'start' \| 'center' \| 'end'` | 否 | 默认 `'start'` | 仅 `width="scroll"` 生效：未溢出时整体靠左 / 居中 / 靠右紧凑排布，溢出时自动收起留白确保首尾都可滑到 |
| `indicator` | `SegmentedIndicatorProp` | 否 | 默认 `'thumb'` | 简写 `'thumb' \| 'line'`，或按 `type` 判别的对象配置（`{ type: 'thumb' }` / `{ type: 'line', ... }`），专属参数只属于对应 `type`，见下 |
| `radius` | `'pill'` | 否 | 无 | 半圆形态：容器与滑动块一起切到 `--mptk-radius-pill` |
| `itemPadding` | `number` | 否 | 跟随 `size`（`xs` 16 / 其余 24） | 每段左右内边距，750 稿数字（`>= 0`）；两段文字间的视觉间距 = `2 × itemPadding`，保留完整触控热区 |
| `itemMinWidth` | `number` | 否 | 跟随 `size`（`xs` 48 / 其余 64） | 每段最小宽度，750 稿数字（`>= 0`）；传 `0` 取消兜底最小宽，短字更紧凑 |
| `color` | `ControlColor` | 否 | 默认蓝 | 内置色名 `blue` / `green` / `orange` / `red`、库内已知色变量或具体色值；变量名单与映射见 `docs/api/button.md` 的品牌色 `color` 节，带 alpha 的 `rgba()` 按当前明暗档的页面底合成再定字色（不是局部轨道底；要严格按轨道底请传不透明色值），明 / 暗两组字色由容器选择器切换，同屏常见交替嵌套各自正确 |
| `disabled` | boolean | 否 | 默认 `false` | 整组禁用，所有段点击短路 |
| `showScrollbar` | boolean | 否 | 默认 `false` | 横向滚动条显隐（仅 `width !== 'fit'` 的 `ScrollView` 生效）；隐藏态附带 `::-webkit-scrollbar` 兜底，显式传 `true` 可打开 |
| `autoScroll` | `SegmentedAutoScrollProp` | 否 | 默认 `'center'` | 横向自动滚动定位策略（仅 `width !== 'fit'` 的 `ScrollView` 生效）：支持简写 `'center' \| 'nearest' \| 'start' \| 'none'` 或对象 `{ strategy?, safeMargin?, animateInitial? }`，见下 |
| `loading` | boolean | 否 | 默认 `false` | 外部驱动的等待态，与内部等待取或；等待时指示器底色呼吸 |
| `lockKey` | string | 否 | 无 | 浮层整框锁里的身份；登记在 `Popup` / `ContentPopup` 的 `lockExceptions` 里即可在锁期间仍可点 |
| `className` | string | 否 | 无 | 挂到根 `View` |
| `style` | `CSSProperties` | 否 | 无 | 常规布局样式透传到根 `View`；内部明暗配色变量与显式 props 派生的 `--mptk-seg-*` 不可被覆盖 |

`indicator` 为 `{ type: 'line', ... }` 对象形态时支持的专属字段（仅 `type: 'line'` 可用，不会污染根级或其它指示器形态）：

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `type` | `'line'` | 必填 | 判别字段；后续新增指示器形态只需扩联合分支 |
| `width` | `'inset' \| 'text' \| 'item' \| number` | `'inset'` | `'inset'` = 段宽减两侧 `inset`；`'item'` = 整段宽；`'text'` = 贴合文字盒（`.mptk-seg__text`）宽（`equal` 也会触发测量）；`number` = 750 稿固定线宽，在选中段水平居中 |
| `inset` | `number` | `24` | `width: 'inset'` 时两侧内缩，750 稿数字（`--mptk-space-3`） |
| `height` | `number` | `4` | 下划线厚度/高度，750 稿数字（`--mptk-c-segmented-line-h`） |
| `anchor` | `'track' \| 'text'` | `'track'` | 垂直锚点：`'track'` 贴轨道底部；`'text'` 锚在文字盒下沿（换字号或高度档间距不漂移） |
| `gap` | `number` | `0` | 线距所选锚点的间距（`track` = 距轨道底，`text` = 距文字下沿），750 稿数字 |
| `radius` | `'pill' \| number` | `0` | 圆角：`'pill'` 为半圆胶囊头，或 750 稿数字 |

> 内部实现通过根级 `--mptk-seg-*` 局部 CSS 变量承载默认值与主题覆写（`--mptk-seg-line-inset` / `--mptk-seg-line-h` / `--mptk-seg-line-gap` / `--mptk-seg-line-radius` / `--mptk-seg-font-size` / `--mptk-seg-line-height` / `--mptk-seg-item-pad` / `--mptk-seg-item-min`），**消费端推荐直接传上方强类型 props**，无需在页面里手写变量对象或覆盖 `.mptk-seg__*` 内部类；如需全局默认覆盖，改项目根 `kit.config.mjs`。所有进入 `calc()` 的零值内部统一输出 `0px`、无 fallback `var()`，满足 Skyline 规则。

`autoScroll` 为对象形态时支持以下槽位：

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `strategy` | `'center' \| 'nearest' \| 'start' \| 'none'` | `'center'` | `'center'` = 越界时平滑居中；`'nearest'` = 最小位移刚好落入安全区（超宽段居中 / 超视口段对齐左沿）；`'start'` = 越界时滚至左侧安全区边缘（不再无条件贴左抖动）；`'none'` = 关闭自动滚动 |
| `safeMargin` | `number \| string \| { left?, right? }` | `Math.min(viewWidth * 0.15, 48)`（px） | 舒适区边缘安全留白：`number` 按 750 稿折算 px；`string` 支持 `'Npx'` / `'Nrpx'` / `'N%'`（相对可视宽）；对象形态支持左右独立配置（适合一侧有悬浮按钮 / 遮罩等场景）。左右合计超过可视宽时自动等比收缩，避免负舒适区 |
| `animateInitial` | boolean | `false` | 首次测量就绪定位是否带动画；默认直接落位不晃眼，后续切换 / 动态插入选中仍平滑滚动 |

`SegmentedItem` 的内容位均为 `ReactNode`，由宿主注入，库内不写死业务字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `value` | `T` | 段代表的值，同时作渲染 key |
| `label` | ReactNode | 标题 |
| `icon` | ReactNode | 标题前的图标或任意节点 |
| `count` | ReactNode | 标题后的计数，如「全部 7」 |
| `description` | ReactNode | 标题下更小的副文本 |
| `disabled` | boolean | 段级禁用，只短路这一段 |

尺寸真源与 Switch 相同：根 `View` 固定高度等于 `--mptk-control-h-*` 档值（24 / 32 / 40 / 48 / 56，默认 `sm` 即 32；中三档取自 WeUI 的按钮高度三档，两端按 8px 步进各延一档），容器内不叠加上下内边距；滑动块与下划线两种指示器共用同一档高度。`xs` 档同时把段内留白收到 `--mptk-space-2`、段文字收到 `--mptk-font-xs`，14px 的字在 24px 轨道里会顶满。要改大小覆盖同名变量，不要传任意高度。

选中态主色默认**蓝**（`--mptk-control-active` 指向 `--mptk-control-blue`），与宿主会定制的业务色解耦。滑轨取 `--mptk-control-track`、滑动块取 `--mptk-control-active`、滑动块上的选中文字取 `--mptk-control-on`，明色下不会双双为白；下划线形态则用主色画线与文字。`color` 传内置色名或库内已知色变量时由组件加类名切换变量，配对字色跟着 `--mptk-control-on-<色相>` 走；传具体色值时由组件把色值显式写到滑动块、下划线与选中文字上，不依赖 WXML 行内自定义属性。未知 CSS 变量、色名与渐变直接拒绝，不静默上错底色。

### 返回 / 输出

| 字段 | 类型 | 说明 |
|---|---|---|
| 渲染结果 | `JSX.Element` | 根 `View` 的类名含 `mptk-seg--<size>`、`--<width>`、`--<indicator>`、`--radius-<radius>`、色板；滑动块与下划线的位置、宽度写在这两个指示器节点的内联样式里 |

段宽有四种策略，由 `width` 选：

| `width` | 段宽 | 定位方式 |
|---|---|---|
| `fit`（默认） | 内容 + 左右内边距，底片宽 = 各段之和 | 量真实矩形（普通 `View`，无横滚，安全用于不定宽父级） |
| `ratio` | 撑满容器，段先按内容占宽、剩余空间均摊 | 量真实矩形（`ScrollView`） |
| `equal` | 撑满容器，严格 `100 / N` 等分 | 纯百分比，默认零测量；启用下划线 `text` 宽 / `text` 锚点时按需测量（`ScrollView`） |
| `scroll` | 撑满确定宽容器，段不伸展（紧凑），未溢出时按 `align` 对齐 | 量真实矩形（`ScrollView`）；用首/尾段 `margin: auto` 避免 `flex-end` 溢出裁掉左侧段 |

根 `View` 背景透明（`display: flex`），可见的那条底片是内部的 track，根节点只负责占位与裁剪（`indicator="line"` 形态放开 `overflow: visible`，防止 `anchor: 'text'` 配合 `gap` 时底线被裁掉）。`fit` 时根节点 `width:auto`、整块按内容宽，里面是**普通 `View` 而不是 `ScrollView`**：底片宽 = 各段之和，没有可滚的溢出量；Skyline 下 `scroll-view` 必须显式宽高，放进 Cell 值位那种按内容取宽的父级会被算成 0、整块消失（真机宽松才看得到），普通 View 无此约束。`ratio` / `equal` / `scroll` 时根节点 `width:100%`、撑满**确定宽**的父级，轨道也撑满。几种口径各自成立：`ratio` / `equal` / `scroll` 不能改成内容宽（`ScrollView` 需要确定宽），`fit` 不能吃父级百分比。另见 [Skyline 渲染引擎](../dependencies/skyline-rendering.md) 里「收缩取宽塌成 0」那条。

`fit` / `ratio` / `scroll` 的段宽由内容决定，百分比算不出位置，组件因此在挂载后的下一拍用 `Taro.createSelectorQuery()` 量一次 track 与各段（以及当 `line.width === 'text'` 或 `line.anchor === 'text'` 时的文字盒 `#<uid>-t<index>`）的矩形，窗口尺寸变化、段数 / 档位 / 字号 / 圆角 / 留白 / 下划线宽度或锚点模式变化时重量。默认 `equal` 不测量。

track 与每段都挂独立 id（`<uid>-track`、`<uid>-i<index>`），测量时逐个按 `#id` 查。段位的几何按 index 一一对应，批量选择只能按渲染树顺序拿、缺项时无从知道缺的是第几段；按 id 查能把「哪一段没量到」暴露出来，track 或任一段返回 `null` 就整体不采用实测几何，不把指示器画到错位置。`equal` 因为零测量，不受这条约束。

**指示器呈现模式（单一入口）**：组件内部只有一个判定 `resolveIndicatorMode`，输出 `sliding` 或 `static` 两种模式，`thumb` 与 `line` 两种形态共用它——不是各写一套分流。

| 模式 | 触发条件 | 渲染 | 视觉效果 |
|---|---|---|---|
| `sliding` | `equal` 零测量，或 `fit` / `ratio` 量到全部几何 | track 内一个绝对定位指示器，位置 / 宽度用实测像素 | 切换时带 `left` / `width` 过渡，**会滑动** |
| `static` | `fit` / `ratio` 重试耗尽仍量不到（浮层等受限容器） | 每段各常驻一个自绘指示器，靠 opacity 显隐，几何跟随段自身宽高 | 选中态正确、仍按内容宽，**没有位移动画**，但切换时旧段渐隐、新段渐显 |

`static` 是平台限制下的确定性降级：SelectorQuery 在弹窗等浮层容器内取不到 item 节点（Skyline / WebView 两种渲染引擎都复现），此时靠测量定位的滑动无法成立。降级只牺牲滑动动画，不牺牲选中态可见性与按内容宽，也不要求调用方做任何适配——同一个组件、同一套 props，内部自动分流。每个段都常驻一个自绘指示器，选中态在 `--mptk-dur` 内做 `opacity` 交叉过渡：旧段渐隐、新段渐显，但位置与宽高始终跟随所在段，不做 `left` / `width` 位移动画。等待态呼吸只作用在选中段的那一个，未选中段的透明指示器不跟着闪。注意 `static` 轨的兜底底色压在段内容下层（文字 / 图标抬到上层），暗色主题下不会盖住文字。

`static` 降级轨下，下划线为 `width: 'text'` 或「固定宽 + `anchor: 'text'`」时会自动把自绘指示器挂入 `.mptk-seg__text` 内，仍保持贴合文字宽与锚定文字下沿；`'item'` / `'inset'` 配合 `anchor: 'text'` 在 `static` 降级时回落到 `bottom: gap`（不把整段宽的线挂出轨道），`sliding` 轨始终使用实测文字下沿精确定位。

这个分流对调用方透明：`indicator="thumb"` 与 `indicator="line"` 各有自己的 `sliding` / `static` 两轨，类名分别由 `mptk-seg__<形态>` 与 `mptk-seg__self-<形态>` 派生；对外契约、等待态呼吸、色值处理在两种模式下完全一致。

`ratio` / `equal` / `scroll` 超出根节点宽度时由内置 `ScrollView` 横向滚动，默认启用**舒适区阈值 + `scrollLeft` 定位**（替代旧的无条件 `scrollIntoView` 贴左抖动）：组件通过 `onScroll` 静默用 ref 追踪当前偏移（不触发 `setState`），仅在首次就绪或选中项变化且目标段落在舒适区以外时才计算 `clamp` 后的目标偏移并触发滚动；已在舒适区内则完全不动。动态插入新项并选中时，会等待本次 `items` 几何测量就绪后再执行判断；`windowResize` 重测不会拽回用户手动滑走的位置；浮层等量不到几何的受限容器则安全跳过自动滚动。`fit` 没有可滚的溢出量，用普通 View 按内容铺开，不渲染 ScrollView，也不参与自动滚动。

滑动块宽度减两份内缩、起点加一份，选中首段或末段时左右各留一份，不贴边；组件内联与样式里的 `--mptk-seg-inset` 读同一个 token（宽度写成两次相减，不在 calc 里用乘法），不再各存一份 3px / 6px。下划线的左右缩进取间距档 `--mptk-seg-line-inset`。

### 示例

`saveFilter` 是宿主自己的后台调用，成功后再把新值传回组件：

```tsx
import { useState } from 'react'
import { Segmented } from 'mp-taro-kit/segmented'

const items = [
  { value: 'mine', label: '我的待办', count: 3 },
  { value: 'all', label: '全部', count: 7 },
  { value: 'doing', label: '进行中', count: 2, description: '本周', disabled: true },
]

function FilterBar() {
  const [value, setValue] = useState('mine')
  return (
    <Segmented
      items={items}
      value={value}
      color="green"
      onChange={(next) => saveFilter(next).then(() => setValue(next))}
      onFailed={() => setValue('mine')}
    />
  )
}
```

频道切换只换指示器形态，其余契约不变：`<Segmented items={channels} value={channel} indicator="line" color="#8b5cf6" onChange={setChannel} />`。
需要精细定制下划线、独立字号、段内间距及紧凑对齐可横滚时，直接传强类型 props（下划线专属参数收在 `indicator` 对象形态内）：

```tsx
<Segmented
  items={channels}
  value={channel}
  size="xs"
  fontSize="3xs"
  width="scroll"
  align="end"
  itemPadding={12}
  itemMinWidth={0}
  indicator={{
    type: 'line',
    width: 'text',
    height: 6,
    anchor: 'text',
    gap: 6,
    radius: 'pill',
  }}
  onChange={setChannel}
/>
```

段宽策略同理：`<Segmented items={channels} value={channel} width="equal" />` 严格等分、默认不测量；`width="ratio"` 让两字窄四字宽；`width="scroll"` 段不伸展、未溢出按 `align` 对齐且超长可完整横滚；不传即 `fit`，按内容铺开（普通 View，安全用于不定宽父级）。

### 错误 / 抛出

| 情形 | 行为 |
|---|---|
| 点击后 `onChange` 返回 thenable | 立刻锁点击、指示器底色开始呼吸，选中位置**不动**，等 Promise 结束 |
| 等待成功 | 停呼吸；由宿主把新 `value` 传回来，这时才滑过去 |
| `onChange` 返回 rejected Promise | 停呼吸、控制台输出错误、调用 `onFailed`；位置没动过，不需要回滚 |
| `onChange` resolve 显式 `false` | 同上，只是不记控制台错误 |
| `disabled` / 段级 `disabled` / `loading` / 等待中 | 该段点击短路，不调用 `onChange` |

异步口径与 [Switch 开关](switch.md) 完全共用：**点了先呼吸、成功再切换**，不做乐观更新，所以不存在「先滑过去再弹回来」。`onChange` 里不要在 Promise 结束前改 `value`，把 `setValue(next)` 放进 `.then()`；失败时只调 `onFailed` 通知宿主。

等待态**不盖转圈**：段里全是文字 / 图标，塞一个转圈要么把段挤宽、要么压住字，两个都不能接受。做法是只让选中那一块呼吸（滑块形态呼吸滑块底色，下划线形态呼吸那条线）：彩色滑块用 `1 → .2 → 1` 的 `opacity`（`@keyframes mptk-control-breathe`，周期 `--mptk-dur-breathe` 1120ms），整条轨道、其它段与文字都不跟着闪，也不加节点、不改尺寸。因此本组件不再引 `Spinner`，引它也不会把 spinner 的样式打进产物。

### 相关

- [Switch 开关](switch.md)：二元翻转，与本篇共用同一套异步切换状态机与色板
- [对外契约](exports.md)：子路径形态、样式基线与 peer 版本区间
- [演示站页与能力域映射](../architecture/demo-mapping.md)：展示页与菜单分组

### 验证状态

已在主库自检与演示站编译产物里核实：五档高度、组件级出口与样式齐全、两组件互不引用、异步状态机四条转移、默认蓝与三份主题产物色板齐全、明色滑轨非白、两端留一个内缩 token、内置四色与自定义色值均有断言；等待态用底色呼吸而不是转圈（产物里不出现 spinner 几何、出现 `mptk-control-breathe`）也有断言；单一入口 `resolveIndicatorMode`、`thumb` / `line` 两形态各两轨、`static` 轨无位移动画但有 opacity 交叉过渡、选中段显隐与呼吸范围、两种兜底底色都压在文字下层、诊断代码不进产物，均有断言。

实机核对（2026-11-23，Skyline 与 WebView 双端）：普通页面上 `fit` 的量测路径稳定命中，四段与 track 的矩形值齐全，`sliding` 轨按内容宽贴合；浮层（ContentPopup）内 item 的 `boundingClientRect` 在两种渲染引擎下都返回 `null`，重试耗尽后稳定降级到 `static` 轨，选中态可见、位置随段自身，`thumb` 与 `line` 均如此。`equal` 的等分定位、等待态呼吸动画在双端**未做视觉复核**；`ratio` 档**未验证**。

## 更新日志

- 2026-11-12 14:53:57：新建：items 契约、两种指示器与异步回弹
- 2026-11-12 15:43:18：补默认蓝与四色色板、自定义色值、两端留边及滑轨对比
- 2026-11-12 17:24:24：转圈改为自绘双色缺角环，去掉图标字体依赖
- 2026-11-12 18:22:33：转圈改为自绘 8 点圆点环，绕开 Skyline 单边边框让圆角失效
- 2026-11-12 20:42:05：转圈改为 TDesign circular 圆环与 SpinKit 六点追逐两形态，默认圆环
- 2026-11-12 21:14:07：异步改为点了先转圈、成功再切换，去掉乐观更新与回弹
- 2026-11-13 00:13:38：段宽改为 fit / ratio / equal 三档并补 radius，删掉「段等分、不测量、不做横滑」的旧结论
- 2026-11-13 09:08:44：根节点改为定宽 100%、视觉底片下移到 track，说明宽度分工
- 2026-11-13 09:37:34：等待态改为按有无内容位分流：光板控件转圈，有内容的换底色呼吸
- 2026-11-13 09:55:46：呼吸改为只作用在选中滑块：周期快 5 倍到 280ms、谷值加深到 .2，演示站等待时长翻倍
- 2026-11-13 10:02:55：呼吸周期放慢一倍到 560ms，谷值与颜色保持不动
- 2026-11-13 10:08:23：白滑块改为灰白换色呼吸（--mptk-control-thumb-dim 明暗各一支），彩色滑块仍走 opacity
- 2026-11-13 12:03:11：呼吸周期再放慢一倍到 1120ms，灰值与幅度不动
- 2026-11-14 12:12:20：默认档改 md（40）
- 2026-11-15：控件高度轴补 `xs`（24）/ `xl`（56），`xs` 档段内留白与段文字同步收档
- 2026-11-15 16:45:00：控件默认档 md → sm（32 / 14，对齐 WeUI mini）
- 2026-11-16 14:16:36：滑动块内缩左右两条改为读 --mptk-seg-inset，不再各写 3px/6px
- 2026-11-17：测量改为 track 与各段挂独立 id 后按 `#id` 单选——任一段量不到就整体不画滑块，避免指示器画在错位置；Skyline 真机 fit 档已核对（滑块按内容贴合）
- 2026-11-17：fit 模式滚动容器 `flex-basis` 从 0 改 auto（按内容取宽）：不定宽父级（Cell 值位）里根节点 `width:100%` 失去参照，开发者工具 Skyline 把整条链算成 0；basis auto 后三端一致，超宽仍靠 flex-shrink 收缩横滚；ratio / equal 不动（轨道 100% 必须由确定宽的根节点撑）
- 2026-11-17：`width:auto` + `flex-basis:auto` 在 Cell 值位开发者工具下仍不显示，定位到根因是 Skyline 要求 `scroll-view` 显式宽高（官方文档与社区一致：横向滚动也需固定尺寸，`scroll-view` 子节点百分比不支持）。fit 改用普通 `View` 承载 track（底片宽 = 各段之和，本无可滚溢出量），移除 `scrollIntoView`；ratio / equal 保留 ScrollView，父级仍需确定宽
- 2026-11-23：指示器收敛为单一入口 `resolveIndicatorMode`，输出 `sliding` / `static` 两模式，`thumb` / `line` 两形态共用同一判别、几何与类名派生。双端实测确认浮层内 item 几何取不到（Skyline / WebView 皆然），`static` 轨作为确定性降级写进对外契约：选中态与按内容宽不变，只牺牲位移动画；诊断 log 全部撤除
- 2026-11-23：`static` 轨每段常驻自绘指示器，选中态用 opacity 交叉淡入淡出（旧段渐隐、新段渐显），只过渡透明度、不做位移动画；等待态呼吸收窄到选中段，未选中段的透明指示器不跟着闪
- 2026-11-30：`value` 口径改为「宿主唯一真值、无临时显示值」；参数表补 `lockKey` 浮层闸门身份
- 2026-12-02：段宽测量用的 id 改跨副本全局序号：主包与分包同页各渲染一份时，选择器不会再命中别人的轨道
- 2026-12-08 10:51:36：color 契约补已知库变量与未知变量拒绝口径
- 2026-12-08 11:36:10：补内置色名清单与 rgba 字色合成口径
- 2026-12-08 11:54:15：写清 rgba 页面底合成及嵌套主题切换
- 2026-12-10 16:25:32：组件出口自动带样式后，去掉显式引 style 的旧说法并登记细路径
- 2026-12-29：`indicator` 扩展为简写字符串或判别联合对象（`type: 'line'` 专属 `width` / `inset` / `height` / `anchor` / `gap` / `radius`）；新增 `fontSize`、`itemPadding`、`itemMinWidth`、`width="scroll"` + `align`、`style` 透传；局部 `--mptk-seg-*` 统一收口并保持不传新参零差异
- 2027-01-02：横向 `ScrollView` 默认加上 `enhanced` 与 `showScrollbar={false}`，新增 `showScrollbar?: boolean`（默认 `false`）并在隐藏态补 `::-webkit-scrollbar` 兜底
- 2027-01-02：横向滚动由无条件 `scrollIntoView` 改为舒适区阈值 + ref 追踪 `scrollLeft` 定位（默认 `'center'`，已在舒适区内完全不动，首次落位默认无动画）；新增 `autoScroll` 槽位（简写 `'center' | 'nearest' | 'start' | 'none'` 或 `{ strategy?, safeMargin?, animateInitial? }`），并抽离纯策略模块 `src/segmented/auto-scroll.ts`
