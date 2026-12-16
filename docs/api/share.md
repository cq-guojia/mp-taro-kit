# 分享配置与透传

`mp-taro-kit` 只负责分享**配置与透传**：打开哪些页面分享、每个按钮发什么由消费方写配置决定，库不替业务决定分享目标。页面与组件共用同一套配置形状，class 写 `share = ...`，函数式写 `useShare(...)`；配置在**点击分享那一刻**同步求值，能读到用户操作后的最新 state。本版只承诺微信小程序（`weapp`）的 `onShareAppMessage`，不实现也不保证 `onShareTimeline`。

## 接口 / 导出

出口：`mp-taro-kit/share`

```ts
function useShare(source: KitShareSource): void
```

- 页面顶层调用（不在 `<KitPage>` 子树内）：登记**页面分享配置**。
- 组件内调用（`<KitPage>` 子树内）：登记**组件分享配置**，只服务组件自己的按钮，不影响页面默认。
- 函数式页面的分享回调由 `<KitPage>` 统一接入；页面需要用 `<KitPage>` 包一层。
- 公开出口零 Taro 依赖，只导出 `useShare` 与下列类型。

### 参数 / 输入

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `source` | `KitShareSource` | 是 | `boolean \| KitShareConfig \| KitShareResolver` | `true` 打开分享并用默认值；对象 / 同步函数打开并配置；`false` 或不写不打开 |
| `KitShareConfig.title` | `string \| false` | 否 | 字符串或 `false` | 转发标题；`false` 跳过所有下层默认值，强制走平台默认 |
| `KitShareConfig.imageUrl` | `string \| false` | 否 | 字符串或 `false` | 转发图片；`false` 同上 |
| `KitShareConfig.path` | `string \| false` | 否 | 字符串或 `false` | 转发路径，相对路径自动补前导 `/`；`false` 强制走当前页完整 URL |
| `KitShareConfig.params` | `KitShareParams \| false` | 否 | 字符串键对象或 `false` | 追加到转发路径的参数；值为 `null` / `undefined` 或非字符串 / 数字 / 布尔的项忽略；`false` 不追加 |
| `KitShareConfig.triggers` | `Record<string, KitShareTrigger>` | 否 | 键对应按钮 `data-share-key` | 按 trigger 名覆盖字段；菜单分享不匹配 `triggers` |
| `KitShareTrigger` | `KitShareFields \| ((context: KitShareContext) => KitShareFields \| null \| undefined)` | — | 同步函数 | 点击时求值，返回字段覆盖项；返回 `null` / `undefined` 表示该层不覆盖 |
| `KitShareResolver` | `(context: KitShareContext) => KitShareConfig \| boolean \| null \| undefined` | — | 同步函数 | 页面 / 组件级动态配置，点击时求值；返回 `false` / `null` / `undefined` 表示不参与 |
| `KitShareContext.from` | `'menu' \| 'button'` | — | 枚举 | 菜单分享为 `menu`，按钮分享为 `button` |
| `KitShareContext.trigger` | `string` | — | 按钮 `data-share-key`；菜单为空串 | 当前命中的 trigger 名 |
| `KitShareContext.dataset` | `Readonly<Record<string, unknown>>` | — | 按钮 `target.dataset` | 菜单分享为空对象 |

`KitShareSource` 不支持异步 resolver：函数必须同步返回，返回 Promise 不会被等待或识别。

### 字段继承与平台默认

字段逐项合并，先命中先赢；显式字段 `false` 立即停止该字段的继承，直接落到平台默认（例如全局默认配了图片，某页想用截图就写 `imageUrl: false`）。

| 场景 | 继承顺序（高 → 低） |
|---|---|
| 页面自身按钮 / 菜单 | 页面 `triggers[key]` → 页面顶层 → `createKitApp({ kitPage: { share } })` 总配置 → 平台默认 |
| 组件按钮 | 匹配组件的 `triggers[key]` → 组件顶层 → 页面顶层 → 总配置 → 平台默认 |

- 组件配置必须写在组件内部；只有组件声明了匹配当前按钮 `data-share-key` 的 trigger 时，该按钮才命中这个组件。没有任何组件匹配（或按钮没有 `data-share-key`）时落回页面配置；组件的配置不会接管页面菜单或其他组件。
- 同一页有多个组件命中同一个 trigger 名时，后登记（后挂载）的组件优先。
- 页面与组件都没有打开分享、且没有组件 trigger 命中时，不返回分享结果，保持微信原生不可分享行为。
- `createKitApp({ kitPage: { share } })` 只是全局默认值，**不会打开任何页面分享**；页面 / 组件仍须自己写 `share` 或 `useShare`。
- 总配置计入 `createKitApp` 的配置指纹，HMR / 重建后会重放。

平台默认值：

| 字段 | 未配置时的行为 |
|---|---|
| `title` | 不传，由微信取当前页标题 |
| `imageUrl` | 不传，由微信取当前页截图 |
| `path` | 当前页完整 URL（含当前参数），只剥离 `$taro*` 系统参数，不做业务参数清洗 |
| `params` | 不追加；显式写自定义 `path` 时当前页参数**不会**自动并入，需自己写进 `path` 或用 `params` 追加 |

### 返回 / 输出

`useShare` 无返回值。库在点击分享时向微信返回 `KitShareResult`（类型从 `mp-taro-kit/share` 导出，页面侧不直接调用）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `title` | `string` | 仅配置了字符串标题时出现；省略即平台默认 |
| `imageUrl` | `string` | 仅配置了字符串图片时出现；省略即平台默认 |
| `path` | `string` | 归一化后的转发路径（带前导 `/`，已追加 `params`）；空路径不返回 |

`KitShareResult` 是 `mp-taro-kit/share` 的公开类型之一。

### 示例

全局默认值（只提供默认，不打开任何页面）：

```tsx
// app.tsx
import { createKitApp } from 'mp-taro-kit/app'

export default createKitApp(App, {
  kitPage: {
    share: {
      imageUrl: '/assets/share-default.png',
    },
  },
})
```

class 页面 / 组件（继承对应基类）：

```tsx
// pages/detail.tsx
import { Button } from '@tarojs/components'
import { KitPage, KitPageBase } from 'mp-taro-kit/kit-page'
import type { KitShareConfig } from 'mp-taro-kit/share'

export default class Detail extends KitPageBase<Record<string, never>, { inviter: string }> {
  state = { inviter: 'u-100' }

  share: KitShareConfig = {
    title: '查看详情',
    params: { from: 'detail' },
    triggers: {
      poster: () => ({
        title: `来自 ${this.state.inviter} 的推荐`,
        imageUrl: '/assets/poster.png',
        path: '/pages/detail/index',
        params: { from: 'poster', inviter: this.state.inviter },
      }),
    },
  }

  render() {
    return (
      <KitPage>
        <Button openType="share" data-share-key="poster">生成海报并分享</Button>
      </KitPage>
    )
  }
}
```

```tsx
// components/share-panel.tsx
import { Button } from '@tarojs/components'
import { KitComponentBase } from 'mp-taro-kit/kit-page'
import type { KitShareConfig } from 'mp-taro-kit/share'

type PanelState = { ready: boolean }

export default class SharePanel extends KitComponentBase<Record<string, never>, PanelState> {
  state: PanelState = { ready: false }

  share: KitShareConfig = {
    title: '组件分享',
    triggers: {
      panel: () => ({ title: this.state.ready ? '已就绪' : '准备中' }),
    },
  }

  render() {
    return <Button openType="share" data-share-key="panel">组件按钮</Button>
  }
}
```

函数式页面 / 组件：

```tsx
// pages/home.tsx
import { useState } from 'react'
import { Button } from '@tarojs/components'
import { KitPage } from 'mp-taro-kit/kit-page'
import { useShare } from 'mp-taro-kit/share'

export default function HomePage() {
  const [count, setCount] = useState(0)
  useShare({
    title: `已分享 ${count} 次`,
    triggers: {
      next: () => ({ imageUrl: `/assets/share-${count}.png` }),
    },
  })

  return (
    <KitPage>
      <Button openType="share" data-share-key="next">分享当前状态</Button>
    </KitPage>
  )
}
```

```tsx
// 组件必须放在 <KitPage> 子树里才按组件登记
function ShareButton() {
  useShare({ triggers: { inner: { title: '组件内按钮' } } })
  return <Button openType="share" data-share-key="inner">分享</Button>
}
```

Taro 插件已随 `mp-taro-kit/plugin` 接入。它在 `weapp` 下给页面加载模块补 `component.enableShareAppMessage = true`，判定口径是三者之一：页面自身源码在 `KitPageBase` / `KitComponentBase` 类体里写了 `share` 字段（含 `this.share =` / `get share()`）、页面从 `mp-taro-kit/share` 导入并调用了 `useShare`（含别名导入）、页面自己写了 `onShareAppMessage` / `useShareAppMessage`；或页面列在插件选项 `sharePages` 白名单里。其余页面与其他端保持原生默认。判定不扫本地依赖图：页面基类、分享按钮组件里的 `useShare` 只服务它们自己，不能替整页打开分享菜单；统一在本地页面基类里声明分享的写法请在 `sharePages` 里列出页面。自己写 Taro 分享生命周期时以你自己的回调为准（插件仍会注入开关，否则 Taro 不会注册 `config.onShareAppMessage`），`<KitPage>` 的桥接只在页面登记了库分享时挂载，不会顶掉你的回调。

### 错误 / 抛出

| 场景 | 行为 |
|---|---|
| 配置函数 / trigger 函数同步抛错 | 捕获后 `console.error` 并忽略该层配置，不向页面抛出 |
| 配置函数返回非普通对象 / Promise | 忽略，不等待、不抛错 |
| `params` 含 `null` / `undefined` / 对象等不支持的值 | 忽略该项，不报错 |
| 未调用 `createKitApp` 注入当前页 URL | 路径兜底为空，标题 / 图片等配置字段仍可用 |
| 普通配置错误 | 不抛错，按字段回退到平台默认 |

### 相关

- [应用级接入](app.md)：`createKitApp` 的 `kitPage.share` 选项与页面壳 `KitPage`
- [对外出口](exports.md)：`mp-taro-kit/share` 出口登记与计数
- [平台能力注入](platform.md)：运行时直连边界

## 更新日志

- 2026-12-15 11:48:06：新建分享配置与透传 API：useShare / share 字段、triggers、字段继承与 false 回平台默认、组件归属、KitPage 桥接与插件注入
- 2026-12-15 12:04:04：澄清 KitShareResult 为公开类型，错误表明确非普通对象 / Promise 的配置函数被忽略
- 2026-12-16 17:41:48：插件判定改为只看页面自身源码（不再扫本地依赖图，避免页面基类里的 useShare 误开整页分享菜单），新增 `sharePages` 白名单承接「统一在基类声明」的写法；注入点找不到时跳过并告警，不再硬拼文件头；页面停止或卸载后分享不再产出内容（`stopLifecycle` 同时注销分享登记），同一分享事件只求值一次
