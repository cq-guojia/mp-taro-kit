# ListView 列表

## 接口 / 导出

`mp-taro-kit/list-view`：`ListView`、`ListViewProps`、`ListViewPadding`，出口自动带入自己的样式。

长列表布局原语：Skyline 渲染原生 `<list-view>` 按需绘制；WebView / H5 自动退化为普通 `View` 列表，业务层不写平台分支。

## 参数 / 输入

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `items` | `readonly T[]` | 是 | — | 数据数组；空数组返回 `null` |
| `keyExtractor` | `(item, index) => string \| number` | 是 | — | 子项唯一标识 |
| `renderItem` | `(item, index) => ReactNode` | 是 | — | 子项渲染 |
| `padding` | `[number, number, number, number]` | 否 | `[0, 0, 0, 0]` | `[top, right, bottom, left]`，750 稿数值 |
| `safeAreaBottom` | boolean | 否 | `false` | 底部叠加设备安全区（设备逻辑 px） |
| `className` | string | 否 | — | 追加根类名 |
| `style` | CSSProperties | 否 | — | 合并到根节点行内样式 |

## 渲染通道判定

| 条件 | 通道 |
|---|---|
| weapp + Skyline | 原生 `<list-view>`（按需绘制） |
| weapp + WebView / 非 weapp（H5 等） | CSS 列表（普通 `View`） |

渲染引擎统一取 `resolveRenderer()`，weapp 判定走内部环境工具，不在组件内裸调 `Taro.getRenderer()` 或 `Taro.getEnv()`。

## 单位、安全区与空态

- `padding` 对外统一 750 稿数值，传给原生 `list-view` 前经 `resolveLengthPx()` 折算为设备逻辑 `px`；`safeAreaBottom` 直接叠加 `getSafeAreaSnapshot().bottom`（设备逻辑 px），CSS 分支用 `calc()`。
- `items.length === 0` 返回 `null`；需要空态由业务自行放 `<ScrollSection>`，避免空 sliver 容器占位。
- 子项统一包 `.mptk-list-view__item`（`display: block; box-sizing: border-box`）。
- 作为 `scroll-view type="custom"` 直接子节点使用，直接平铺在 `KitPage`（`scroll={{ mode: 'custom' }}`）下，不要外包多余根 `<View>`。

## 示例

```tsx
import { KitPage } from 'mp-taro-kit/kit-page'
import { ListView } from 'mp-taro-kit/list-view'

<KitPage scroll={{ mode: 'custom' }} navBar={{ title: '订单' }} onReachBottom={loadMore}>
  <ListView
    items={orders}
    keyExtractor={(item) => item.id}
    padding={[16, 24, 32, 24]}
    safeAreaBottom
    renderItem={(item) => <OrderRow order={item} />}
  />
</KitPage>
```

## 相关

- [ScrollSection](./scroll-section.md)
- [GridView](./grid-view.md)
- [KitPage 滚动壳与页面壳](./app.md)

## 更新日志

- 2026-12-31 23:35:24：新增 ListView 契约：Skyline 原生 list-view 与 WebView / H5 回退
