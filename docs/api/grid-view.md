# GridView 网格

## 接口 / 导出

`mp-taro-kit/grid-view`：`GridView`、`GridViewProps`、`GridViewType`、`GridViewFallback`、`GridViewPadding`，出口自动带入自己的样式。

跨引擎网格布局原语：weapp Skyline 与满足版本条件的 WebView 渲染原生 `<grid-view>`，非 weapp（H5 等）或低版本 WebView 自动走 CSS 分栏，业务层不写 `resolveRenderer()` 分支。

## 参数 / 输入

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `type` | `'aligned' \| 'masonry'` | 否 | `'aligned'` | 每行等高对齐 / 瀑布流按列排布 |
| `items` | `readonly T[]` | 是 | — | 数据数组；空数组返回 `null`，不渲染空网格容器 |
| `keyExtractor` | `(item, index) => string \| number` | 是 | — | 子项唯一标识 |
| `renderItem` | `(item, index) => ReactNode` | 是 | — | 子项渲染 |
| `crossAxisCount` | number | 否 | `2` | 交叉轴列数（非法值回落 2） |
| `mainAxisGap` | number | 否 | `0` | 主轴间隔，750 稿数值 |
| `crossAxisGap` | number | 否 | `0` | 交叉轴间隔，750 稿数值 |
| `padding` | `[number, number, number, number]` | 否 | `[0, 0, 0, 0]` | `[top, right, bottom, left]`，750 稿数值 |
| `safeAreaBottom` | boolean | 否 | `false` | 底部叠加设备安全区（设备逻辑 px，取自 `getSafeAreaSnapshot().bottom`） |
| `fallback` | `'native' \| 'css'` | 否 | `'native'` | 强制 CSS 兜底时传 `'css'` |
| `estimateItemHeight` | `(item, index) => number` | 否 | — | 仅 CSS 瀑布流：估算高度（与 gap 同口径）用于贪心最矮列分栏 |
| `className` | string | 否 | — | 追加根类名 |
| `style` | CSSProperties | 否 | — | 合并到根节点行内样式 |

## 渲染通道判定

| 条件 | 通道 |
|---|---|
| `fallback === 'css'` | CSS |
| 非 weapp（H5 等） | CSS（绝不渲染 Taro `GridView`，规避 `notSupport('GridView')`） |
| weapp + Skyline | 原生 `<grid-view>` |
| weapp + WebView + 基础库 `< 3.0.0`（含 `< 2.30.4` 无官方兼容、`2.30.4 ~ 2.99` padding 不完善） | CSS |
| weapp + WebView + 基础库 `>= 3.0.0` | 原生 `<grid-view>` 官方兼容实现 |

渲染引擎统一取 `resolveRenderer()`；基础库版本读 `wx.getAppBaseInfo().SDKVersion`，缺失回退 `getSystemInfoSync().SDKVersion`，都读不到按不满足处理。

## 单位与安全区

- `padding` / `mainAxisGap` / `crossAxisGap` 对外统一收 **750 稿数值**；传给原生 `grid-view` 属性前经 `resolveLengthPx()` 折算为设备逻辑 `px`。
- `safeAreaBottom: true` 时把 `getSafeAreaSnapshot().bottom`（已是设备逻辑 px）直接加到 `padding[2]`；CSS 分支用 `calc(<底距> + <安全区 px>)` 表达。
- `designToPx` 不订阅窗口 resize：横竖屏切换或 PC 窗口缩放后，原值不会自动重算；需要跟随变化时由宿主触发页面重渲染 / 重新挂载。

## CSS 兜底算法

- `aligned`：`display: grid; grid-template-columns: repeat(crossAxisCount, minmax(0, 1fr))`，行列间距取 gap，不做 `column-count`（纵排会导致分页跳列）。
- `masonry`：按列 flex 布局；传 `estimateItemHeight` 时每项落到当前估算总高最矮的列（贪心），不传时按序轮询 `index % crossAxisCount`。未提供估算或估算偏差较大时会出现列高失衡，推荐提供估算；仅需要稳定顺序时用轮询。
- 子项统一包 `.mptk-grid-view__item`：`display: block; box-sizing: border-box`，同时满足 WebView 原生兼容实现「子项显式块级 / 内容定高」约束（图片需定高或 `mode="widthFix"`）。

## 空态与 WebView 兼容边界

- `items.length === 0` 返回 `null`；混合流里需要空态时由业务自行放 `<ScrollSection>` 空态块，避免 Skyline 空 sliver 容器占位。
- WebView 官方兼容实现仅针对列表末尾增删做优化，频繁乱序插入整表重排性能不保证；大数据量场景再启用 `recycle` / `builder` 策略。
- 仅作为 `scroll-view type="custom"` 或 `sticky-section` 的直接子节点使用；`renderItem` 返回多根节点时会被 `.mptk-grid-view__item` 统一收成单块。

## 示例

```tsx
import { KitPage } from 'mp-taro-kit/kit-page'
import { ScrollSection } from 'mp-taro-kit/scroll-section'
import { GridView } from 'mp-taro-kit/grid-view'

<KitPage scroll={{ mode: 'custom' }} onReachBottom={loadMore}>
  <ScrollSection className="index-top">
    <TopNav />
    <UserCard />
  </ScrollSection>
  <GridView
    type="masonry"
    items={list}
    keyExtractor={(item) => item.ID}
    crossAxisCount={2}
    mainAxisGap={20}
    crossAxisGap={20}
    padding={[20, 20, 140, 20]}
    safeAreaBottom
    estimateItemHeight={(item) => 240}
    renderItem={(item) => <ContentCard item={item} />}
  />
</KitPage>
```

## 相关

- [ScrollSection](./scroll-section.md)
- [ListView](./list-view.md)
- [KitPage 滚动壳与页面壳](./app.md)

## 更新日志

- 2026-12-31 23:35:24：新增 GridView 契约：跨引擎渲染判定、版本门禁、750 稿折算与 CSS 兜底算法
