# 导航栏 NavBar

## 接口 / 导出

`mp-taro-kit/nav-bar` 导出 `NavBar(props: NavBarProps)` 与自动左键策略函数；`mp-taro-kit/kit-page` 的 `KitPage navBar` 接收 `KitPageNavBarProps`，即 `NavBarProps` 去掉 `statusBarHeight` 与 `menuButton`，由 `createKitApp` 注入的安全区真值补齐。页面里优先用 `KitPage navBar`，独立 `NavBar` 留给自己控制几何的场景。

同出口另导出 `setNavBarHomePolicy` / `getNavBarHomePolicy` / `resolveNavBarLeft` / `resolveHomeTarget` 及 `NavBarHomeTarget` / `NavBarHomePayload` / `NavBarHomeOptions` / `NavBarHomePolicy` / `NavBarLeftResolution` 类型，供非 React 场景复用同一判定。

### 参数 / 输入

`NavBarProps` 全量参数如下。标「透传」的五项在 `KitPage navBar` 上同名可用，完整判定规则见[应用级接入](app.md#导航栏左侧按钮与回首页)，这里不重复。

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `statusBarHeight` | number | 是 | 非负数 | 状态栏高度（px）；`KitPage navBar` 不传，由宿主注入的真值补齐 |
| `menuButton` | `{ top: number; height: number }` | 是 | 胶囊顶部与高度（px） | 胶囊几何；同上，`KitPage navBar` 不传 |
| `title` | string | 否 | — | 标题文本 |
| `titleIcon` | ReactNode | 否 | — | 标题前的内容，通常是项目 logo |
| `showBack` | boolean | 否 | `undefined` / `true` / `false` | 三态：不传按栈自动判定，`true` 强制返回，`false` 不渲染；显式传值时不读页面栈、不跑 `isRoot` / `resolveHome` |
| `backIcon` | ReactNode | 否 | — | 返回键内容，默认 `common.base:move-left` 图标（`size="md"`）；根页要返回请用 `onBack`，`router.back()` 在栈深 1 会自行取消 |
| `onBack` | `() => void` | 否 | — | 返回键动作；不传走 `router.back()`，同步抛与异步 reject 只告警 |
| `home` | string \| NavBarHomeTarget | 否 | 路径可带前导斜杠；参数由 router 拼查询串 | 透传：本页回首页目标，优先于全局策略 |
| `homeIcon` | ReactNode | 否 | — | 透传：首页键图标，默认 `common.base:home` 图标字体 |
| `isRoot` | `(route: string, stack: readonly string[]) => boolean \| undefined` | 否 | `undefined` = 不接管 | 透传：本页是否根页；`true` 不出左键，`false` 显式要首页键 |
| `resolveHome` | `(route: string) => string \| NavBarHomeTarget \| null \| undefined` | 否 | `null` / `undefined` = 继续下一级 | 透传：按路由解析本页首页目标 |
| `onHome` | `(payload: NavBarHomePayload) => void \| Promise<void>` | 否 | — | 透传：点击首页键的动作，整体接管默认的 `router.reLaunch` |

`NavBarHomeTarget` 是 `{ path: string; params?: Record<string, string | number | boolean | undefined> }`；`NavBarHomePayload` 是 `{ route: string; stack: readonly string[]; target: NavBarHomeTarget }`。`NavBarHomePolicy` 在页面级选项上另加 `entryPage` 与 `tabPages`，可由 `app.createKitApp(App, { navBar: withNavBar(options?) })` 注入；两项支持函数形式，在页面渲染时懒读。未配 `withNavBar` 或两项未传时，解析阶段经 `app.createKitApp` 注入的 app 配置读取器懒读 `entryPagePath ?? pages[0]` 与 `tabBar.list`。

### 示例

```tsx
import { KitPage } from 'mp-taro-kit/kit-page'

// 页面里只给自己的内容；几何与安全区由 createKitApp + KitPage 补齐
<KitPage navBar={{
  title: '订单详情',
  home: { path: '/pages/home/index', params: { from: 'detail' } },
}} />
```

独立出口需要自己传几何：

```tsx
import { NavBar } from 'mp-taro-kit/nav-bar'

<NavBar
  title="独立导航栏"
  statusBarHeight={20}
  menuButton={{ top: 30, height: 32 }}
  home="/pages/home/index"
/>
```

### 错误 / 抛出

| 场景 | 结果 | 说明 |
|---|---|---|
| 页面栈读不到 | 不渲染左键 | 栈未知时不猜按钮，避免点了无效 |
| `isRoot` / `resolveHome` / `entryPage` / `tabPages` 回调抛错 | 跳过该级并 `console.warn` | 只降级当前级，不把整页渲染带崩 |
| `onBack` / `onHome` 抛错或返回 rejected Promise | `console.warn` | 不留未处理拒绝 |
| 默认 `router.back()` / `router.reLaunch()` 失败 | 未配置等开发者契约错误 `console.warn`；`dispatching` 阶段丢弃（`error.kind: 'busy'`）不告警；`back()` 页面栈仅剩一页（`error.kind: 'cancelled'`）由 router 自身按 `runtime.router.warn` 告警；平台路由调用失败（`error.kind: 'platform'`）`console.warn` | 默认动作对未配置等 rejected Promise 走 `.catch()`，对返回的 `Result` 仅在 `error.kind: 'platform'` 时告警；守卫拒绝 / 抛错、并发丢弃、栈仅一页不触发 NavBar 告警 |

### 相关

- [应用级接入](app.md)：`createKitApp` 的 `withNavBar` 全局策略与左键判定表
- [对外契约](exports.md)：`nav-bar` 出口的函数与类型清单
- [架构总览](../architecture/overview.md)：组件出口依赖 `router` 的方向约定

## 更新日志

- 2026-12-12 11:13:18：建独立 API 文档：NavBar 全量参数、目标形态与错误收口
- 2026-12-17：错误表同步 B8 路由改造并订正覆盖口径：`router` 的「在途锁丢弃」改称导航状态机 `dispatching` 阶段丢弃；该丢弃是 resolved `false`，默认动作不告警，只有未配置等 rejected 路径才 `console.warn`；补 `back()` 页面栈仅剩一页时 router 自身告警的说明
- 2026-12-18：同步路由 Result 改造：默认动作改为检查 `Result`，仅 `error.kind: 'platform'` 时 `console.warn`；`busy` / `cancelled` / `guard` 等失败分类不触发 NavBar 告警（`back()` 栈仅一页仍由 router 自行告警）
- 2026-12-23 12:46:53：全局导航栏策略改 withNavBar 注册
- 2026-12-23 13:19:06：补 `app.createKitApp` 写法与未配 withNavBar 时经共享 app 配置槽懒读注册首页 / tabBar 清单
- 2026-12-25：默认返回图标由文字字符改为 `common.base:move-left` 图标字体（`size="md"`），`backIcon` 覆盖能力不变；对齐微信原生：标题字号 30px、字重 400、左键内距收至 `--mptk-space-3`
