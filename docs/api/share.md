# 分享配置与透传

`mp-taro-kit` 只负责分享**配置与透传**：打开哪些页面分享、每个按钮发什么由消费方写配置决定，库不替业务决定分享目标。页面与组件共用同一套配置形状，都用 `useShare(...)` 登记；配置在**点击分享那一刻**同步求值，能读到用户操作后的最新 state。本版只承诺微信小程序（`weapp`）的 `onShareAppMessage`，不实现也不保证 `onShareTimeline`。

## 接口 / 导出

出口：`mp-taro-kit/share`（配置、类型与点击求值，零 Taro）、`mp-taro-kit/kit-page`（分享回调桥接）

```ts
function useShare(source: KitShareSource): void
function usePageShare(): void
function dispatchShare(pageKey: string, payload: unknown): KitShareResult | undefined
function hasPageShare(pageKey: string): boolean
function createShareHandler(pageKey?: string): (payload: unknown) => KitShareResult | undefined
```

- 页面顶层调用（不在 `<KitPage>` 子树内）：登记**页面分享配置**。
- 组件内调用（`<KitPage>` 子树内）：登记**组件分享配置**，只服务组件自己的按钮，不影响页面默认。
- 分享回调默认由 `<KitPage>` 接入；**不用页面壳**的页面调一次 `usePageShare()` 补上回调，判定与壳内置桥接同源（本页有页面分享登记才交给注册表）。
- `usePageShare` 只注册回调、不登记配置；同一页同时用 `<KitPage>` 与它属于重复接入，不要这样写（Taro 只取第一条回调）。
- 公开出口零 Taro 依赖，导出 `useShare`、点击求值入口（`dispatchShare` / `hasPageShare` / `createShareHandler`）与下列类型；`usePageShare` 属 `mp-taro-kit/kit-page`，因为它要 Taro 的 `useShareAppMessage`。
- 自定义分享接入（不接 `<KitPage>` 与 `usePageShare`，或接非微信平台回调）：用 `createShareHandler()` 把求值包成 `(payload) => KitShareResult | undefined`，判定与 `usePageShare` 同源（本页没有页面分享登记时返回 `undefined`）；不传 `pageKey` 时每次调用按当前页身份取，传了固定到该页（`pageKey` 是库内部页面身份，不是路由）。也可以直接调 `dispatchShare(pageKey, payload)`，用 `hasPageShare(pageKey)` 查该页是否登记了页面分享。

### 参数 / 输入

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `source` | `KitShareSource` | 是 | `boolean \| KitShareConfig \| KitShareResolver` | `true` 打开分享并用默认值；对象 / 同步函数打开并配置；`false` 或不写不打开 |
| `KitShareConfig.title` | `string \| false` | 否 | 字符串或 `false` | 转发标题；`false` 跳过所有下层默认值，强制走平台默认 |
| `KitShareConfig.imageUrl` | `string \| false` | 否 | 字符串或 `false` | 转发图片；`false` 同上 |
| `KitShareConfig.path` | `string \| false` | 否 | 字符串或 `false` | 转发路径，相对路径自动补前导 `/`；`false` 强制走当前页完整 URL |
| `KitShareConfig.params` | `KitShareParams \| false` | 否 | 字符串键对象或 `false` | 追加到转发路径的参数；跨层按层合并，上层同名键覆盖下层，`null` / `undefined` 删除下层同名键，非字符串 / 数字 / 布尔的项忽略；`false` 截止继承且不追加 |
| `KitShareConfig.paramsReplace` | `boolean` | 否 | 与同层 `params` 对象配合 | `true` 时丢弃更低层 `params`，只用本层与更高层已合并参数；同层 `params: false` 优先；本层无 `params` 对象时忽略 |
| `KitShareConfig.meta` | `Record<string, unknown>` | 否 | 原样透传 | 宿主透传字段；不参与内置字段解析，各层按第一层命中的值生效（不跨层合并对象内部键），只在 `transform` 的 `fields.meta` 可读 |
| `KitShareConfig.triggers` | `Record<string, KitShareTrigger>` | 否 | 键对应按钮 `data-share-key` | 按 trigger 名覆盖字段；菜单分享不匹配 `triggers` |
| `KitShareTrigger` | `KitShareFields \| ((context: KitShareContext) => KitShareFields \| null \| undefined)` | — | 同步函数 | 点击时求值，返回字段覆盖项；返回 `null` / `undefined` 表示该层不覆盖 |
| `KitShareResolver` | `(context: KitShareContext) => KitShareConfig \| boolean \| null \| undefined` | — | 同步函数 | 页面 / 组件级动态配置，点击时求值；返回 `false` / `null` / `undefined` 表示不参与 |
| `KitShareDefaults` | `KitShareFields \| ((context: KitShareContext) => KitShareFields \| null \| false \| undefined)` | 否 | 同步函数 | `app.createKitApp(App, { share: withShare({ defaults }) })` 的默认值；函数形态点击时求值，只补默认字段、不打开分享 |
| `KitShareOptions` | `{ defaults?: KitShareDefaults; transform?: KitShareTransform }` | 否 | — | `app.createKitApp(App, { share: withShare(share) })` 的应用级分享配置 |
| `KitShareTransform` | `(input: KitShareTransformContext) => KitShareResult \| null \| undefined` | 否 | 同步函数 | 分享结果后置钩子；返回新结果替换，`null` / `undefined` 保留原结果，抛错降级为原结果 |
| `KitShareTransformContext` | `{ result: KitShareResult; fields: KitShareFields; context: KitShareContext }` | — | — | `result` 为内置字段结果，`fields` 为各层按字段命中的原始值（含 `meta` 透传），`context` 为点击上下文 |
| `KitShareContext.from` | `'menu' \| 'button'` | — | 枚举 | 菜单分享为 `menu`，按钮分享为 `button` |
| `KitShareContext.trigger` | `string` | — | 按钮 `data-share-key`；菜单为空串 | 当前命中的 trigger 名 |
| `KitShareContext.dataset` | `Readonly<Record<string, unknown>>` | — | 按钮 `target.dataset` | 菜单分享为空对象 |

`KitShareSource` 不支持异步 resolver：函数必须同步返回，返回 Promise 不会被等待或识别。

页面调过 `stop()` 或启动失败后，本页及子组件的分享登记同步注销，分享回调返回空（按未配置处理），不再产出内容；见[生命周期停止](lifecycle-stop.md)。

### 字段继承与平台默认

字段逐项合并，先命中先赢；显式字段 `false` 立即停止该字段的继承，直接落到平台默认（例如全局默认配了图片，某页想用截图就写 `imageUrl: false`）。

| 场景 | 继承顺序（高 → 低） |
|---|---|
| 页面自身按钮 / 菜单 | 页面 `triggers[key]` → 页面顶层 → `app.createKitApp(App, { share: withShare({ defaults }) })` → 平台默认 |
| 组件按钮 | 匹配组件的 `triggers[key]` → 组件顶层 → 页面顶层 → `defaults` → 平台默认 |

- 组件配置必须写在组件内部；只有组件声明了匹配当前按钮 `data-share-key` 的 trigger 时，该按钮才命中这个组件。没有任何组件匹配（或按钮没有 `data-share-key`）时落回页面配置；组件的配置不会接管页面菜单或其他组件。
- 同一页有多个组件命中同一个 trigger 名时，后登记（后挂载）的组件优先。
- 页面与组件都没有打开分享、且没有组件 trigger 命中时，不返回分享结果，保持微信原生不可分享行为。
- `app.createKitApp(App, { share: withShare({ defaults }) })` 只是全局默认值，**不会打开任何页面分享**；页面 / 组件仍须自己调 `useShare(...)`。
- `defaults` 可写字段对象，也可写 `(context) => KitShareFields | null | false | undefined` 的函数，点击时求值一次再参与上面的继承；返回 `false` / `null` / `undefined` 表示本次没有默认值，函数抛错只记日志。页面 / 组件都没有来源时默认值函数**不会**被调用（默认值不能打开分享）。
- 总配置计入 `createKitApp` 的配置指纹，HMR / 重建后会重放。

#### `params` 合并

`params` 与其他字段不同：其他字段是「上层命中即覆盖整项」，`params` 按层合并，让全局默认（如邀请人）与页面业务参数能同时生效：

| 写法 | 行为 |
|---|---|
| 某层 `params: { a: 1 }` | 合并进结果；上层同名键覆盖下层 |
| 某层 `params: { a: undefined \| null }` | 上层占领该键并让最终拼接跳过，等效删除下层同名键 |
| 某层 `params: false` | 截止到本层，不再向下继承；本层与更低层不追加参数，更高层已合并的保留 |
| 某层 `paramsReplace: true` 且同层有 `params` 对象 | 丢弃所有更低层 `params`，只保留更高层已合并结果 + 本层对象 |
| 同层同时写 `paramsReplace: true` 与 `params: false` | `params: false` 优先，不追加参数 |
| 某层 `paramsReplace: true` 但同层没有 `params` 对象 | 标记忽略，继续按普通合并 |

trigger 层、组件顶层、页面顶层、`defaults` 走同一套规则；`paramsReplace` 只截断它下面的层，不推翻更高层（例如 trigger 自己）已合并的参数。

#### 后置钩子（`transform`）

`withShare` 的 `transform` 在页面 / 组件确实打开分享并求值出 `KitShareResult` 后调用，用来统一改写最终结果（例如把分享链接包一层中转页）。页面没有声明分享时不产出结果、也不会调用 transform。

- 入参为 `{ result, fields, context }`：`result` 是已做完 path 归一化与 `params` 拼接的结果，`context` 是点击上下文，`fields` 是各层按第一层命中的原始字段值（含 `meta` 透传字段）。
- `meta` 是开放给宿主的透传字段：不参与内置字段解析，各层合并规则与其他字段一致，按第一层命中的值生效（不跨层合并对象内部键），在 `fields.meta` 中按写入的原值可读。宿主无需通过 `declare module 'mp-taro-kit/share'` 扩充 `KitShareFields`。
- 返回新的 `KitShareResult` 替换最终结果；返回 `null` / `undefined` 保留原结果；返回非普通对象按保留原结果处理。返回的 `path` 仍会补前导 `/`，非字符串的 `title` / `imageUrl` / `path` 会被过滤。
- 同步抛错捕获后 `console.error`，降级使用原结果；不连累分享。
- 页面分享与组件 trigger 分享走同一个全局 transform；计入 `createKitApp` 配置指纹，变更或 HMR 整体重放；同一分享事件只求值一次（transform 结果一并缓存）。

平台默认值：

| 字段 | 未配置时的行为 |
|---|---|
| `title` | 不传，由微信取当前页标题 |
| `imageUrl` | 不传，由微信取当前页截图 |
| `path` | 当前页完整 URL（含当前参数），只剥离 `$taro*` 系统参数，不做业务参数清洗 |
| `params` | 不追加；显式写自定义 `path` 时当前页参数**不会**自动并入，需自己写进 `path` 或用 `params` 追加 |

### 返回 / 输出

`useShare` 无返回值。点击分享时求值产出 `KitShareResult`，由内置桥接或自定义接入经 `dispatchShare` / `createShareHandler` 取用：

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
import app, { withShare } from 'mp-taro-kit/app'
import { getSession } from './services/session'

export default app.createKitApp(App, {
  share: withShare({
    defaults: {
      imageUrl: '/assets/share-default.png',
      params: { _inviter: getInviterId() },
    },
  }),
})
```

默认值需要现算时：`defaults` 内写成函数（点击那一刻求值，全站一处定义）：

```tsx
export default app.createKitApp(App, {
  share: withShare({
    defaults: () => ({
      title: `某某应用 - ${getSession().user.name}`,
      imageUrl: getSession().user.vip ? '/assets/vip.png' : '/assets/normal.png',
    }),
  }),
})
```

页面通过 `meta` 声明需要走中转页，其余分享仍由全局 `transform` 统一包一层：

```tsx
// app.tsx
export default app.createKitApp(App, {
  share: withShare({
    defaults: { imageUrl: '/assets/share-default.png' },
    transform: ({ result, fields }) =>
      fields.meta?.viaInit === true && result.path
        ? { ...result, path: `/pages/main/init?_to=${encodeURIComponent(result.path)}` }
        : result,
  }),
})
```

```tsx
// pages/detail.tsx
useShare({ path: false, meta: { viaInit: true } })
```

不用 `<KitPage>` 壳的函数页面，自己补一次回调：

```tsx
// pages/plain.tsx
import { usePageShare } from 'mp-taro-kit/kit-page'
import { useShare } from 'mp-taro-kit/share'

export default function PlainPage() {
  usePageShare()
  useShare({ title: '独立页分享' })
  return <View>...</View>
}
```

自定义分享接入（自己接平台回调，求值仍走库的同一份注册表）：

```tsx
// pages/custom.tsx
import { useShareAppMessage } from '@tarojs/taro'
import share, { useShare } from 'mp-taro-kit/share'

const handleShare = share.createShareHandler()

export default function CustomPage() {
  useShare({ title: '自定义接入' })
  useShareAppMessage(
    (payload) => handleShare(payload) as unknown as { title?: string; path?: string; imageUrl?: string },
  )
  return <View>...</View>
}
```

页面顶层登记分享，`<KitPage>` 负责把回调接进页面：

```tsx
// pages/detail.tsx
import { useState } from 'react'
import { Button } from '@tarojs/components'
import { KitPage } from 'mp-taro-kit/kit-page'
import { useShare } from 'mp-taro-kit/share'

export default function Detail() {
  const [inviter] = useState('u-100')

  useShare({
    title: '查看详情',
    params: { from: 'detail' },
    triggers: {
      poster: () => ({
        title: `来自 ${inviter} 的推荐`,
        imageUrl: '/assets/poster.png',
        path: '/pages/detail/index',
        params: { from: 'poster', inviter },
      }),
    },
  })

  return (
    <KitPage>
      <Button openType="share" data-share-key="poster">生成海报并分享</Button>
    </KitPage>
  )
}
```

组件里的分享写在自己内部，只服务带匹配 `data-share-key` 的按钮：

```tsx
// components/share-panel.tsx
import { useState } from 'react'
import { Button } from '@tarojs/components'
import { useShare } from 'mp-taro-kit/share'

export default function SharePanel() {
  const [ready] = useState(false)

  useShare({
    title: '组件分享',
    triggers: {
      panel: () => ({ title: ready ? '已就绪' : '准备中' }),
    },
  })

  return <Button openType="share" data-share-key="panel">组件按钮</Button>
}
```

配置跟着 state 走（点击那一刻求值）：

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

Taro 插件已随 `mp-taro-kit/plugin` 接入。它在 `weapp` 下给页面加载模块补 `component.enableShareAppMessage = true`，判定口径是三者之一：页面从 `mp-taro-kit/share` 导入并调用了 `useShare`（含别名导入）、页面自己写了 `onShareAppMessage` / `useShareAppMessage`；或页面列在插件选项 `sharePages` 白名单里。其余页面与其他端保持原生默认。判定不扫本地依赖图：分享按钮组件里的 `useShare` 只服务它自己，不能替整页打开分享菜单；统一放在本地自定义 hook 里声明分享的写法，请在 `sharePages` 里列出页面。自己写 Taro 分享生命周期时以你自己的回调为准（插件仍会注入开关，否则 Taro 不会注册 `config.onShareAppMessage`），`<KitPage>` 的桥接只在页面登记了库分享时挂载，不会顶掉你的回调。

### 错误 / 抛出

| 场景 | 行为 |
|---|---|
| 配置函数 / trigger 函数 / 默认值函数同步抛错 | 捕获后 `console.error` 并忽略该层配置，不向页面抛出 |
| `transform` 同步抛错 | 捕获后 `console.error`，降级使用未改写的原结果 |
| 配置函数返回非普通对象 / Promise | 忽略，不等待、不抛错 |
| `params` 含对象 / 数组等不支持的值 | 忽略该项，不报错；`null` / `undefined` 会使最终拼接跳过，并覆盖下层同名键（单键删除） |
| 未调用 `createKitApp` 注入当前页 URL | 路径兜底为空，标题 / 图片等配置字段仍可用 |
| 普通配置错误 | 不抛错，按字段回退到平台默认 |

### 相关

- [应用级接入](app.md)：`app.createKitApp` 的 `withShare` 集成与页面壳 `KitPage`
- [对外出口](exports.md)：`mp-taro-kit/share` 出口登记与计数
- [平台能力注入](platform.md)：运行时直连边界

## 更新日志

- 2026-12-15 11:48:06：新建分享配置与透传 API：useShare、triggers、字段继承与 false 回平台默认、组件归属、KitPage 桥接与插件注入
- 2026-12-15 12:04:04：澄清 KitShareResult 为公开类型，错误表明确非普通对象 / Promise 的配置函数被忽略
- 2026-12-16 17:41:48：插件判定改为只看页面自身源码（不再扫本地依赖图，避免组件里的 useShare 误开整页分享菜单），新增 `sharePages` 白名单承接「统一在自定义 hook 里声明」的写法；注入点找不到时跳过并告警，不再硬拼文件头；同一分享事件只求值一次
- 2026-12-16 19:20:00：新增 `usePageShare()`（`mp-taro-kit/kit-page`）：不用 `<KitPage>` 壳的函数页自己接分享回调，与壳内置桥接同一份实现；总配置 `kitPage.share` 支持函数形态，点击时求值、只补默认字段且不打开分享
- 2026-12-16：分享登记统一为函数底座的 `useShare`，页面与组件共用同一套配置形状
- 2026-12-17：页面停止 / 启动失败时同步注销本页与子组件分享登记，回调返回空
- 2026-12-17 22:40:27：公开出口补 dispatchShare / hasPageShare / createShareHandler，自定义分享接入示例与返回说明同步
- 2026-12-17 22:52:12：自定义接入示例回调返回类型改用显式字段断言，避免 as never
- 2026-12-22：`params` 改为跨层合并（上层覆盖同名键、`undefined` / `null` 单键删除、`params: false` 截止继承），新增 `paramsReplace: true` 整体替换；`kitPage.share` 收敛为 `{ defaults?, transform? }` 一套，新增结果后置钩子 `transform`（可读合并字段与宿主扩充的自定义字段，异常降级原结果）
- 2026-12-22：`KitShareFields` 新增开放透传字段 `meta`（不参与内置解析，按第一层命中原样进入 `transform` 的 `fields.meta`），示例与说明改为 `meta`，不再需要 `declare module` 扩充 `KitShareFields`
- 2026-12-23 12:46:53：应用级分享改 withShare，求值入口改默认 share 点用
- 2026-12-23 14:45:03：相关链接说明改 app.createKitApp
