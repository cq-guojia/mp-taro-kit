# ScrollSection 滚动区块

## 接口 / 导出

`mp-taro-kit/scroll-section`：`ScrollSection`、`ScrollSectionProps`，出口自动带入自己的样式。

`KitPage` 开启 `scroll={{ mode: 'custom' }}` 后，`<scroll-view type="custom">` 的直接子节点需要由业务按块平铺。`ScrollSection` 把首页顶部 Banner / 用户卡 / 热门推荐这类普通区块包成单个直接子节点；WebView 与 H5 下就是普通 `View`，不额外创建滚动层。

## 参数 / 输入

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `className` | string | 否 | 追加根类名（如 `index-top`） |
| `style` | CSSProperties | 否 | 追加根内联样式 |
| `children` | ReactNode | 否 | 区块内容 |

## 样式契约

- 根类 `mptk-scroll-section`：`box-sizing: border-box; width: 100%`，不写底色，底色由页面壳 / `GridView` / `ListView` 承接。
- 只包一层块容器，不产生额外滚动视口；不要在业务层再包多余根 `<View>` 或自行写 `resolveRenderer()` 分支。

## 用法与约束

```tsx
import { KitPage } from 'mp-taro-kit/kit-page'
import { ScrollSection } from 'mp-taro-kit/scroll-section'
import { GridView } from 'mp-taro-kit/grid-view'

<KitPage scroll={{ mode: 'custom' }} navBar={{ title: '首页' }}>
  <ScrollSection className="index-top">
    <TopNav />
    <UserCard />
    <HotSection />
  </ScrollSection>
  <GridView
    type="masonry"
    items={list}
    keyExtractor={(item) => item.ID}
    renderItem={(item) => <ContentCard item={item} />}
  />
</KitPage>
```

- 混合流里 `ScrollSection` 与 `GridView` / `ListView` 直接平铺在 `KitPage` 下（允许 `<>...</>` Fragment），不要外包一层根 `<View>`。
- Skyline `scroll-view type="custom"` 直接子节点按需渲染，离屏节点不支持 `createSelectorQuery().selectAll`，不要把节点查询写进滚动区块逻辑。
- 自定义业务组件若在 Skyline 下返回多根节点，平铺在 `KitPage` 下时应拆成多个直接子节点或由调用方用 `ScrollSection` 收成单块。

## 相关

- [GridView](./grid-view.md)
- [ListView](./list-view.md)
- [KitPage 滚动壳与页面壳](./app.md)

## 更新日志

- 2026-12-31 23:35:23：新增 ScrollSection 契约：custom 滚动模式混合流普通区块容器与直接子节点约束
