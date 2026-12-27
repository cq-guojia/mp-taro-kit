# 平台能力注入

`mp-taro-kit/app` 的 `app.createKitApp(App, options?)` 是宿主唯一的初始化入口；`mp-taro-kit/platform` 的 `platform.configure(faces)` 是它的低层实现，只注入平台动作函数，不使用 `app.createKitApp` 时才直接调用。

peer 版本区间：`@tarojs/taro >= 4.3.0 < 5.0.0`、`@tarojs/components >= 4.3.0 < 5.0.0`、`react >= 18.0.0 < 19.0.0`。Taro 是 peer 依赖，不进库的 `dist`，由宿主提供；宿主必须只解析到一份 Taro 实例。

## 接口 / 导出

`app.createKitApp<P extends { children?: ReactNode }>(App: ComponentType<P>, options?: CreateKitAppOptions): ComponentType<P>`

`platform.configure(faces: PlatformFaces): void`

`platform.getFaces(): PlatformFaces`

初始化按配置指纹去重：配置相同只执行一次，配置变化或 HMR 重放全部注入。注入结果存在跨副本单例中，主包与分包读取同一份。

### 参数 / 输入

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `App` | `ComponentType<P>` | 是 | React 组件 | 宿主根组件 |
| `options.theme` | `object` | 否 | mode / onThemeChange | 不传 mode 为 auto；窗口底色同步固定开启 |
| `options.commandHosts` | `readonly CommandHost[]` | 否 | 命令宿主组件数组 | 不传即不挂载；Toast / Dialog / ImagePopup 命令调用会抛错，业务自定义 `createCommandHost` 的 `Host` 可一并传入；Loading 无宿主、不参与校验；类型由 `mp-taro-kit/app` 导出 |

其余应用级选项（`theme` / `commandHosts` / `startup` / `onLifecycleStop` 与 `withXxx` 集成）见[应用级接入](app.md)。

`app.createKitApp` 会自动注入插件生成的统一配置；`platform.configure(faces)` 本身只收平台动作实现，请求超时 / 默认头 / 路由告警等默认值来自 `kit.config.mjs` 的 `runtime`。

`PlatformFaces` 当前包含 7 个必填平台函数：`request`、`navigateTo`、`redirectTo`、`switchTab`、`reLaunch`、`navigateBack`、`getPageStack`；另有可选的 `invoke(name, ...args)`，是全库调用任意 Taro 方法的唯一通道（参数按位置原样透传给 `Taro[name]`，`setStorageSync(key, data)` 这类多参 API 也能直接走），只有用 `weapp.call` / `weapp.callSync` 的宿主才需要（`app.createKitApp` 默认提供）；还有可选的 `upload(options)`，供 `HttpInstance.upload` 使用，返回 `{ task, response }`——`task` 提供 `abort()` 与 `onProgressUpdate()`（只返回 Promise 就再也拿不到进度和取消入口），`response` 是 `{ statusCode, data, header? }`，`data` 为字符串体，解析由内核按 `dataType` 负责（`app.createKitApp` 默认提供，未注入时调用 `upload` 抛带修复指引的 Error）。`getPageStack` 返回页面对象数组（只读快照），供路由内核查重与回退寻址；实现必须返回 Taro 页面对象本体，不得映射成新对象。微信能力入口统一返回 `Result<T>`，失败归一为 `ResultError`（`kind: 'native'`，`cause` 保留原始错误），语义见[对外出口](exports.md)。

`request(options)` 的 `options` 除 `url` / `method` / `data` / `header` / `timeout` / `signal` / `responseType` / `dataType` 外，还接受可选的 `enableCache`（透传 `wx.request` 的 `enableCache`，仅 weapp / tt、基础库 2.10.4+；不传时由平台按默认 `false` 处理）。它只表示「允许平台按 HTTP 语义缓存这条请求」：缓存键、过期与复用全由平台和服务端响应头（`Cache-Control` / `Expires` / `ETag` / `Last-Modified`）决定，JS 侧读不到、列不出、也清不掉，没有客户端强制刷新或精准失效的 API。带身份的 GET 必须让服务端给 `Cache-Control: private` 或 `no-store`，否则平台可能把 A 会话的响应复用给 B 会话。宿主自建 `faces.request` 时必须把 `PlatformRequestOptions` 的全部字段（含 `enableCache`）原样转到底层，漏一个就会让对应能力静默失效。

### 返回 / 输出

`app.createKitApp` 返回包装后的 App 组件；`platform.configure` 无返回值；`platform.getFaces` 返回注入的引用（不复制）。

三条内部能力通道都由 `app.createKitApp` 装配，推荐路径下宿主不分别注入：

| 通道 | 真源 | 内部读取点 |
|---|---|---|
| `PlatformFaces` | `platform.configure(faces)` | `platform.getFaces()` |
| `ThemeFaces` | `theme.setThemeMode(mode, faces)` 每次注入重绑（含 HMR 重配）；未显式 `faces` 时沿用已注入 faces，未配 mode 由 `app.createKitApp` 传 `'auto'`；`onThemeChange` 只作通知，窗口底色同步固定执行 | 主题单例 |
| `SafeAreaFaces` | `platform.configureSafeArea(faces)` | 安全区单例 |

### 分层边界

| 层 | 是否 import Taro | 说明 |
|---|---|---|
| `config` / `platform` / `theme` / `store` / `storage` / `http` / `router` / `overlay` / `share` | 否 | 只认注入的 faces 或回调；`share` 的当前页 URL 由 `app.createKitApp` 注入读取器，公开出口仅 `useShare` 用 React |
| 组件出口 | 6 处例外 | `ToastHost`、`ContentPopup`、`Segmented`、`KitPage`、`NavBar` 直接用 Taro 运行时 API（页面栈 / 测量 / 窗口事件 / 页面显示事件 / 页面分享回调），`Span` 用 `Taro.getRenderer()` 判定渲染后端；其余组件只 import `@tarojs/components` 的视图组件 |
| `app` | 是 | 唯一 Taro 适配层，生成 faces 并装配 |
| 发布产物 | 不打包 Taro | ESM 保留 `import`，CJS 保留 `require` |

### 示例

```tsx
import app from 'mp-taro-kit/app'
import { DialogHost } from 'mp-taro-kit/dialog'
import { ToastHost } from 'mp-taro-kit/toast'

export default app.createKitApp(App, {
  theme: { mode: 'auto' },
  commandHosts: [ToastHost, DialogHost],
})
```

宿主没有传 Taro 对象，也没有传这些平台函数；`app.createKitApp` 在装配层用 Taro 生成默认 faces 并调用 `platform.configure`。需要换实现（测试 / 非 Taro 宿主）时才直接调用 `mp-taro-kit/platform` 的 `platform.configure(faces)`，且它只接收平台动作函数。

### 错误 / 抛出

| 场景 | 行为 |
|---|---|
| 未调用 `configure` 就访问平台能力 | 抛带修复指引的 Error |
| `faces` 不是对象或缺少必填函数 | 当场抛，指出缺失的函数名 |
| 调用 `weapp.call` / `weapp.callSync` 但没注入 `invoke` | 每次调用都抛带修复指引的 Error，不降级成 `success: false` |
| 调用 `api.upload` 但没注入 `upload` | 抛带修复指引的 Error，不降级成网络错 |
| 未挂载命令宿主就调用 `toast.showToast` / `dialog.alert` / `dialog.confirm` | 抛带修复指引的 Error（Loading 不适用） |

### 新增平台能力的改动清单

1. 在对应 faces 接口增加函数；需要 Taro 默认实现时同步 `createTaroFaces`。
2. 更新必填表、测试替身、`docs/api/platform.md` 的函数清单；不在多处写死数量。
3. 新增可选能力时，同时补[对外出口](exports.md)的出口行与错误口径（失败是折成结果对象还是照抛要说清），并确认 `scripts/check.mjs` 的必需出口清单与产物路径一致。
4. 组件出口的 6 处 Taro 运行时直连仅用于页面栈、测量、窗口事件、页面显示事件、页面分享回调与渲染后端判定，不作为新增平台能力的落点；新能力先进 faces / `configure`。

### 无障碍属性的实际边界

Taro 4.3.x 编译出的微信端模板只绑定 `hover-class` / `animation` / `style` / `class` / `src` 等固定属性，不转发 React 组件上写的 `ariaRole` / `ariaLabel` / `ariaChecked` / `ariaSelected` / `aria-label`。这些属性会停在虚拟 DOM，**到不了 wxml**，因此手机读屏软件拿不到控件的名字和状态（例如开关不会念出「夜间模式开关，已打开」）。眼睛看到的内容不受影响，但这一直是无效写法，所以本库不在组件 API 里提供 `label` 之类的空壳字段。需要读屏支持时，必须让属性真正进入微信模板，而不是再加一个 prop。

### 相关

[路由操作](router.md)、[应用接入](app.md)、[对外出口](exports.md)

## 更新日志

- 2026-12-04：`invoke` 参数改为按位置透传（`invoke(name, ...args)`）；faces 清单同步为 7 个必填 + 可选 `invoke`；移除已删除的 `login` / `scanCode` / `requestPayment`，错误表补缺 `invoke` 的抛错行
- 2026-12-03 16:14:34：修正复核意见：补 10 个 faces 键名、统一三层通道与 ui 例外口径
- 2026-12-03 16:16:17：修正复核：ThemeFaces 未显式 faces 才沿用，数量不在多处写死
- 2026-12-05：hosts 的抛错口径限定为 Toast / Dialog（Loading 已无界面宿主，不参与挂载校验）
- 2026-12-08：补「无障碍属性的实际边界」：Taro 4.3.2 微信模板不转发 aria，本库不提供读不到任何东西的 `label` prop
- 2026-12-08：可选 faces 增加 `upload(options)`（返回 `{ task, response }`，进度与取消从 `task` 拿），供 `HttpInstance.upload` 使用；缺它时 `upload` 抛带修复指引的 Error
- 2026-12-09：`request(options)` 增加可选 `enableCache`，透传平台 HTTP 缓存开关（仅 weapp / tt）；缓存键与过期由平台和服务端响应头决定，库不提供强制刷新与失效 API
- 2026-12-11：出口重划后同步：宿主示例改从 `mp-taro-kit/toast` / `mp-taro-kit/dialog` 取命令宿主；分层边界表按现有目录重写（`config` / `platform` / `theme` / `store` / `storage` / `http` / `router` / `overlay` 不 import Taro，组件出口 4 处运行时直连：`ToastHost` / `ContentPopup` / `Segmented` / `KitPage`）
- 2026-12-12 02:38:00：组件出口运行时直连增至 5 处：`NavBar` 用 `useDidShow` 在页面显示时重算左侧按钮
- 2026-12-15 11:48:07：分层边界补 share（零 Taro、仅 useShare 用 React），组件出口直连仍 5 处并补页面分享回调用途
- 2026-12-15 12:04:04：createKitApp 参数表补充指向应用级选项（navBar / startup / share）的入口
- 2026-12-16：configure 只接收 faces（移除 core options / getConfig）；createKitApp 自动注入统一配置，移除 faces / core / storage / hosts 选项；主题回调改名 onThemeChange
- 2026-12-18：peer 版本下限改区间：Taro `>=4.3.0 <5.0.0`、`react >=18.0.0 <19.0.0`（1.2.0）
- 2026-12-18：无障碍边界按 Taro 4.3.3 复核：`demo/dist/base.wxml` / `comp.wxml` 仍无 aria 绑定，版本口径写为 4.3.x
- 2026-12-18：微信能力入口改返回 `Result<T>`（失败 `kind: 'native'`、`cause` 保留原始错误），平台文档同步口径
- 2026-12-19 23:47:34：commandHosts 契约补 ImagePopup 命令挂载校验
- 2026-12-23 12:46:53：示例改 app.createKitApp 默认点用
- 2026-12-23 13:19:06：全文同步默认门面点用：`app.createKitApp` / `platform.configure` / `platform.getFaces` / `theme.setThemeMode` / `toast.showToast` 等
- 2026-12-25 17:49:00：commandHosts 契约补业务自定义 Host
- 2026-12-27：组件出口 Taro 运行时直连增至 6 处：`Span` 用 `Taro.getRenderer()` 判定 Skyline / WebView 分流
