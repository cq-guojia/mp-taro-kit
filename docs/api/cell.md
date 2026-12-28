# Cell 单元格 / CellGroup 单元格分组

## 接口 / 导出

`mp-taro-kit/cell`：`Cell`、`CellProps`、`CellGroup`、`CellGroupProps`、`CellSize`、`CellValueSize`、`CellArrowDirection`、`CellDividerTone`、`CellGroupBorder`、`CellState`、`CellGroupState`、`resolveCellState`、`resolveCellGroupState`
`mp-taro-kit/cell`：Cell / CellGroup 组件出口，自动带入自己的样式

Cell 用一套 DOM 承载内容位：左侧标题、标题下描述、右值、右值旁额外位、右侧图标、isLink 箭头。React 侧用 ReactNode prop 表达命名槽，写进去的仍是标签（等价于 Vant Weapp 的同名 slot）；`children` 是 `value` 的兜底，与 Vant 的 default slot 一致。

## 设计依据

| 库 / 体系 | 做法 | 本库的取舍 |
|---|---|---|
| Vant Weapp | `title` / `label` / `value` / `icon` prop 与同名 slot 并存，默认 slot 是自定义 value；`CellGroup` 有 `inset` / `border` | 取 prop + ReactNode 槽位与 default children=value；不取 `inset`；`border` 只管组级上下外框线（默认 `both`），卡片形态仍由 Card 提供 |
| WeUI | `.weui-cell` 四段结构，语义类名 | 取结构类名与弹性行布局；语义位用 prop 表达 |
| TDesign | `title` / `description` / `note` props，组合式布局 | 取「三行内聚、右侧定宽区在旁」 |
| Ant Design Mobile | `title` / `description` / `extra` + `arrow` | 取 `extra` 与箭头分离：给了 `rightIcon` 就不再画箭头 |
| NutUI | 多 slot + 多 border 开关 | 不取逐格 border 开关：线由 CellGroup 统一画，避免双线 / 漏线 |

## Cell 参数 / 输入

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `title` | ReactNode | — | 左侧标题，可给任意内容 |
| `label` | ReactNode | — | 标题下方描述 |
| `value` | ReactNode | — | 右侧内容；不给时由 `children` 充当 |
| `icon` | ReactNode | — | 标题左侧图标位 |
| `rightIcon` | ReactNode | — | 右侧图标位；给了它就不渲染 `isLink` 箭头 |
| `extra` | ReactNode | — | 值右侧的额外内容位 |
| `children` | ReactNode | — | 自定义 value，`value` 优先（Vant default slot 语义） |
| `center` | boolean | `true` | 默认垂直居中；`false` 改为顶部对齐 |
| `size` | `CellSize` | `'normal'` | 行最小高度 88px（750 稿，视觉 44pt）；`large` 上下各 32px 内边距，实际 104px（视觉 52pt） |
| `valueSize` | `CellValueSize` | `'xs'` | 右侧文字字号：`xs` 与 label 同档；`sm` 与标题同档；值 / extra 同档；rightIcon 与默认箭头走独立固定槽位 |
| `isLink` | boolean | `false` | 纯视觉：只控制箭头，不产生点击反馈 |
| `arrowDirection` | `CellArrowDirection` | `'right'` | `right` / `left` / `up` / `down` |
| `disabled` | boolean | `false` | 短路 `onClick` 与按压反馈，并置灰 |
| `lockKey` | string | — | 浮层锁身份；配在 Popup 的 `lockExceptions` 时整框屏蔽仍可点 |
| `onClick` | `() => void` | — | 给了才派生按压态；`disabled` 时短路 |
| `className` | string | — | 追加根类名 |

## CellGroup 参数 / 输入

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `title` | ReactNode | — | 组标题；只渲染标题块，不再画分隔线 |
| `children` | ReactNode | — | 行序列；数组与 Fragment 摊平后，一个顶层节点 = 一行 |
| `dividerTone` | `CellDividerTone` | `'soft'` | 行间线颜色：默认比组级线浅一档，`match` 同色 |
| `dividerInset` | boolean | `true` | 行间线端点是否随行文字内缩；`false` 通到容器边 |
| `border` | `CellGroupBorder` | `'both'` | 组级上下外框线：`both` 两条都画（默认）、`top` / `bottom` 只画单边、`none` 两条都不画 |
| `className` | string | — | 追加根类名 |

`inset`、`frame` 已删除；要卡片外观就 `<Card><CellGroup>…</CellGroup></Card>`。`border` 只决定组级上下外框线画不画，不提供卡片外观——不带 Card 的列表（如弹窗面板）可用 `border="none"` 去掉上下线。

## 行为约定

- 行间线由 `CellGroup` 在相邻行之间插入，是流内元素，不占绝对定位；颜色取 `--mptk-c-cell-divider`，通栏默认比组级线浅一档。
- `dividerInset` 默认 `true`：行间线端点跟随 `--mptk-block-inset`（750 稿独立列表 32px，卡片内 24px）；显式 `false` 时通到容器边。该参数只改线，不改行内边距、不改点击热区。
- 组级上下线是结构线，通到容器边；画不画由 `border` 决定（默认 `both`），画出来的线宽走 `--mptk-block-edge-w`，卡片内由继承变量归零，块间线由 Card 画。`border="none"` 是从 DOM 上不渲染这两条线，与卡片内的归零是两回事、互不冲突。组标题只渲染标题块，不再画标题线。
- 组自成一块：`CellGroup` 独立使用时铺一级面（`--mptk-c-cell-group-bg`，明暗各一份，默认 `var(--mptk-surface-1)`），页面底色不会透进来；放进 `Card` / 弹窗面板时由环境把该变量覆盖成 `transparent`，透出卡面与面板面，不顶第二层底色。`Cell` 行始终透明。
- 行高由 `min-height: var(--mptk-c-cell-min-h)` 保底（配置真源 `component.cell.geometry`，默认 88px / 750 稿 88rpx，对齐 demo 现观感），内容真超过才按上下 padding 撑开；全局 `box-sizing: border-box` 由 `platform.boxSizing` 生成，组件不重复声明。
- 点击态来自根节点的 `hoverClass`，按压底色覆盖整行含左右留白；`disabled` 与浮层锁定时置灰且无按压态，但 `isLink` 箭头仍由该 prop 独立控制。
- 右侧文字（值 / extra）共用一档：颜色与字号由行根上的 `--mptk-c-cell-trailing-color` / `--mptk-c-cell-trailing-font` / `--mptk-c-cell-trailing-line` 决定，`valueSize="sm"` 整组放大。左侧 `icon` 是图形识别位，保留大字。
- 右侧图标（`rightIcon`）与 `isLink` 默认箭头独立：默认箭头改用内置 `<Icon name="common.base:move-{direction}" />`，两者共用固定正方形居中槽位（`--mptk-font-3xs` = 20px 方框）、默认字号 `--mptk-font-4xs`（18px）、默认色 `--mptk-c-cell-right-icon-color`（明 `@gray-5`、暗 `@ink-3`）、左间距 `--mptk-space-1`（8px）；不同宽窄的图标多行之间居中对齐，左侧 `value` 右边缘垂直对齐，消费端传 `size` / `style` 可覆盖。
- 线由容器画：Cell 没有 `border` prop；Card 与 Cell 无 React context、无 symbol 标记、无 cloneElement。

## 结构类名

`mptk-cell`（根，含 `--clickable` / `--top` / `--large` / `--value-sm` / `--disabled` / `--lock-exempt`）、`mptk-cell__icon`、`mptk-cell__main`、`mptk-cell__title`、`mptk-cell__label`、`mptk-cell__value`、`mptk-cell__extra`、`mptk-cell__right-icon`（三位共用右侧档位）、`mptk-cell__arrow`（`--right` / `--left` / `--up` / `--down`）、`mptk-cell__divider`
`mptk-cell-group`（根，含 `--divider-match` / `--divider-inset`（默认档） / `--divider-flush`）、`mptk-cell-group__border`（`--top` / `--bottom`）、`mptk-cell-group__title`、`mptk-cell-group__body`（组件内部生成，宿主不手写）

## 示例

```tsx
// 独立 Cell：没有壳、没有线
<Cell title="清除缓存" value="12.4 MB" isLink onClick={clearCache} />

// 独立 CellGroup：通栏，组自己画上下线
<CellGroup title="账号">
  <Cell title="昵称" value="张三" />
  <Cell title="手机号" value="138****0000" isLink onClick={edit} />
</CellGroup>

// 不带 Card 的列表（如弹窗面板）：关掉组级上下线，行间线保留
<CellGroup border="none">
  <Cell title="明暗模式" value={<Segmented items={items} value={mode} onChange={setMode} />} />
  <Cell title="当前版本" value="v0.0.5" />
</CellGroup>

// 卡片内列表：组直接挂 Card，零形态参数
<Card>
  <CardHead><View className="mptk-card__title">账号信息</View></CardHead>
  <CellGroup>
    <Cell title="昵称" value="张三" />
    <Cell title="手机号" value="138****0000" isLink onClick={edit} />
  </CellGroup>
</Card>

// 标签写进 ReactNode 槽：等价 Vant 的命名 slot
<Cell icon={<Text className={iconClass('home')} />} title={<View><Text>首页</Text><Text className="demo-cell__badge">NEW</Text></View>} />
```

明色下页面底取 `--mptk-surface-base`，卡片面取 `--mptk-surface-1`，组级线取 `--mptk-border`，行间线取 `--mptk-c-cell-divider`，正文取 `--mptk-fg`。卡片内行文字左右 24px（750 稿），与 CardHead 对齐；独立列表 32px。

## 更新日志

- 2026-11-29：契约重构：删除 `inset` / `frame` / `border` 与 Card 上下文；行间线由 CellGroup 按顶层顺序插入；Cell 删 `border`；行内缩与组级外框改走通用块变量；槽位保持 Vant 式 ReactNode 模型
- 2026-11-29 12:10:00：删除 inset/frame/border 与 Card 上下文，改为通用块变量组合
- 2026-11-29 12:55:59：结构类名补 --divider-inset 默认档；Cell/CellGroup 契约去掉 inset/frame/border
- 2026-12-08 11:36:11：示例占位类名改为宿主风格真实类名
- 2026-12-08：恢复 `CellGroup.border`（`CellGroupBorder` 四档，默认 `both`）：只管组级上下外框线，不提供卡片外观；此前「border 已删除、卡片形态只有 Card」的口径作废，卡片形态仍只由 Card 提供。
- 2026-12-10 16:25:32：组件出口自动带样式后，去掉显式引 style 的旧说法并登记细路径
- 2026-12-11 23:33:58：尺寸契约同步为 Taro 默认 750 设计宽：稿面 px 翻倍，JS 逻辑 px、native pt、0px 零基线保持
- 2026-12-26：全局 border-box 后默认 `min-height` 从 64px 调到 88px（对齐 demo 现观感），`large` 实际 104px
- 2026-12-28：`isLink` 默认箭头改用内置 `common.base:move-*` 图标；`rightIcon` 与默认箭头从文字档拆出，改为固定正方形居中槽位（20px 方框 / 18px 字号 / `--mptk-c-cell-right-icon-color` / 8px 左间距）
