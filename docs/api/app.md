# 应用级接入（`mp-taro-kit/app`）

一条接入解决三件原本要在每个应用入口重复做的事：注入平台能力、装配命令式宿主、装配页面共享槽（页面壳由每页自己挂 `<KitPage>`）。这是唯一生成 Taro 默认实现的库入口（组件出口另有 6 处运行时直连，见[平台能力](platform.md)）；没有包根汇总口，命令 API 由调用方从精确子入口 import。宿主按能力显式配置（默认不挂）。

## 一条接入

```tsx
// app.tsx
import app from 'mp-taro-kit/app'

function App({ children }) { return <>{children}</> }

export default app.createKitApp(App, {
  theme: { mode: 'auto', onThemeChange: (dark) => {} },
})
```

可选能力通过 `mp-taro-kit/app` 具名导出的 `withXxx` 集成 builder 按需装配，未 import 的实现不进入依赖图。`CreateKitAppOptions` 是普通可变对象，支持对象字面量或分块赋值：

```tsx
import app, {
  withHttp,
  withNavBar,
  withShare,
  withBehaviors,
  type CreateKitAppOptions,
} from 'mp-taro-kit/app'
import { ToastHost } from 'mp-taro-kit/toast'

const options: CreateKitAppOptions = {
  theme: { mode: 'light' },
  commandHosts: [ToastHost],
  startup: { init: async () => {} },
}
options.http = withHttp({ instances: { api: { baseURL: 'https://api.example.com' } } })
options.share = withShare({ defaults: () => ({ title: '示例', path: 'pages/index/index' }) })
options.navBar = withNavBar({ home: { path: 'pages/init/index' } })
options.behaviors = withBehaviors({ entry: { scope: 'page', onLoad() {} } }, { default: ['entry'] })

export default app.createKitApp(App, options)
```

`app.createKitApp` 核心只依赖平台、配置、主题、安全区、store/storage、命令宿主与启动门，内部依次做：

1. 自动读取插件生成的 `HOST_KIT_CONFIG` 并写进运行时配置槽（`setKitConfig`）；无插件环境（测试 / 高级手动接入）保留此前注入或库默认表。这一步在后续任何配置读取之前完成，消费端不再需要 import 或传参。
2. 按当前配置先算出总指纹（纯计算、不产生全局副作用），并处理缺席集成：上一次携带、本次缺席的集成调用其 `cleanup` 清掉旧全局配置（如分享配置、导航栏策略、行为注册表）；无论有没有 `cleanup`，其独立指纹槽都会删除，保证以后重新加入时必须重放。缺席清理逐个提交：已清理成功的集成立即从待提交项移除，中途某项 `cleanup` 抛错时下次重试不会重复清理已清理项。
3. 总指纹门（含 `fingerprint` 相位集成的配置）：总指纹变化时 `platform.configure(createTaroFaces())`（平台方法清单见 [PlatformFaces](platform.md)）；storage driver 未注册时由核心注册 Taro 实现，并按 `runtime.storage.prefix` 装好 `setDefaultPersistStorage`（Taro 存储、persist 命名空间），业务只写 `persist.name`。随后 `platform.configureSafeArea`（顶部取 `getWindowInfo().statusBarHeight` + `getMenuButtonBoundingClientRect()`，底部取 `screenHeight - safeArea.bottom`）、写窗口背景同步函数并 `theme.setThemeMode`（窗口色按 `config.platform.weapp.window` 在每次 `onShow` 重刷，固定开启）。
4. 注入命令宿主注册表与共享平台槽：`setKitHosts` 写命令宿主（实际渲染由 `KitPage` 在每页页面树中完成），`setPageKeyProvider` / `setPageRouteProvider` 注入当前页身份与路由读取器，`setPageUrlProvider` 注入当前页 URL，`setAppConfigProvider` 注入 app 配置读取器（分享默认 `path` 与导航栏默认首页 / tabBar 清单不依赖 `withShare` / `withNavBar`，未配集成时照样可用）。
5. `fingerprint` 相位：总指纹变化时执行 `withShare` 的 `apply`（写应用级分享默认值与 `transform`，**不打开任何页面分享**，计入配置指纹）。
6. `independent` 相位：按各集成独立指纹槽执行 `withHttp` 的 `apply`（装配命名实例表，主题等无关配置变化不重建，见[应用级 http 实例](#应用级-http-实例)）。
7. `install` 相位：每次调用执行幂等胶水（供扩展集成使用；内置四个 builder 当前都不需要安装步骤）。当前页 URL 由 core 注入共享平台槽 `setPageUrlProvider`，分享默认 `path` 直接回落读取该槽（只剔除 `$taro*` 系统参数），不再由 `withShare` 覆盖分享专用 provider。
8. `always` 相位：每次调用整体重设，如 `withBehaviors` 重设行为注册表（按对象形状分单套与多套，多套默认调度由 `withBehaviors(groups, { default })` 第二个参数提供，不传即清空）与 `withNavBar` 注入导航栏全局策略（注册首页与 tabBar 清单未配时在解析阶段经 app 配置槽懒读）。
9. 提交总指纹：四个集成相位都完成后再记录本轮指纹；任一清理或相位抛错时不提交并清空缓存（总指纹与各独立指纹槽），下次无论同配置重试还是回退旧配置都会完整重放，不会把半应用状态当成已应用。
10. 注入停止回调 `options.onLifecycleStop`：每次调用整体替换、不传即清空，不进配置指纹；页面调用 `stop()` 且页面 `onLifecycleStop` 没返回 `false` 时执行。契约见[生命周期停止](lifecycle-stop.md)。
11. 最后注册一轮应用启动：`init` 在全部宿主、身份 / 路由读取器与集成装配之后起跑，`background` 挂在 `init` 成功分支后；调度器跨副本幂等，HMR / 多 App 实例只跑一轮。详见[应用启动](#应用启动startup)。

初始化按总指纹与各集成独立指纹去重：相同配置不重放；配置变了（改主题 / 回调 / 统一配置，或 HMR 重载）按相位语义重放，不静默吞掉新配置。

`KitPage` 依赖的浮动列定位样式随 `KitPage` **自带**：从 `mp-taro-kit/kit-page` 引 `KitPage` 即生效，没有单独样式子路径。只引 `createKitApp` 不带这份样式。

仍需留在消费方的：`config/index.js` 的插件行、`kit.config.mjs` 差异文件（可选）、`app.config.ts` 的 `darkmode` 开关与宿主自己的页面 / 窗口配置。主题样式由插件按 `kit.config.mjs` 的 `theme` 打包并自动注入，消费方无需 import（这条只覆盖小程序：插件注入的是 `app-origin` 样式层，H5 产物没有该层，需宿主自己 `import 'mp-taro-kit/theme/light'` 等主题出口）；`theme.json` 由插件在构建产物阶段 emit，不落消费方 `src/`。

### 参数

| 参数 | 说明 |
|---|---|
| `config` | 不再由消费方传。`createKitApp` 自动读取插件生成的 `HOST_KIT_CONFIG` 并注入；无插件环境保留已有配置或默认表。统一配置的值都在 `kit.config.mjs`（库默认表 + 项目差异），不在 createKitApp 参数里重复 |
| `theme.mode` | `light` / `dark` / `auto`，默认 `auto`；仅 `kit.config.mjs` 的 `theme` 为 `auto`（明暗都打包）时生效，固定单色构建会锁定到对应模式 |
| `theme.onThemeChange` | 明暗结果变化回调，参数 `dark` 表示当前是否暗色；窗口背景同步始终执行，不由此回调替代 |
| `commandHosts` | 要挂载的命令宿主数组，**默认空**（不挂任何命令宿主）；`ToastHost` 从 `mp-taro-kit/toast` import、`DialogHost` 从 `mp-taro-kit/dialog` import、`ImagePopupHost` 从 `mp-taro-kit/image-popup` import；业务自绘命令用 `createCommandHost`（`mp-taro-kit/command-host`）产出的 `Host` 也传进这里 |
| `startup.init` | 应用初始化阶段，完成后页面生命周期才继续；失败时页面停在启动页 |
| `startup.background` | `init` 成功后启动一次，与页面后续流程并行；失败记录日志，页面流程继续 |
| `onLifecycleStop` | 生命周期停止的全局兜底：页面调 `stop()` 后、页面自己的 `onLifecycleStop` 没返回 `false` 时执行，收到 `(payload, { route })`；只对页面生效。见[生命周期停止](lifecycle-stop.md) |
| `http` | `withHttp({ instances })` 创建的集成，独立于总指纹；应用级命名 http 实例表，**无默认实例**，见[应用级 http 实例](#应用级-http-实例) |
| `share` | `withShare({ defaults?, transform? })` 创建的集成，随总指纹重放；应用级分享默认值与结果后置钩子，见[分享配置与透传](share.md) |
| `navBar` | `withNavBar(options?)` 创建的集成，每次重设；导航栏回首页策略与命名档案 `presets`，见[NavBar API](nav-bar.md) |
| `behaviors` | `withBehaviors(groups, { default })` 创建的集成，每次重设；业务行为注册与多套默认调度，见[业务行为](behaviors.md) |
| `pullDownRefresh` | `withPullDownRefresh(options?)` 创建的集成，每次重设；应用级下拉刷新默认策略（阈值 / 阻尼 / 背景 / 波浪 / 圆环 / 时序 / 回调），页面级字段覆盖 |
| `secondFloor` | `withSecondFloor(options?)` 创建的集成，每次重设；应用级二楼默认策略（预览 / 圆角 / 配色 / 指示器 / 关闭按钮 / 时序 / 引导通用字段），页面级字段覆盖 |

### 集成契约（新增 `withXxx` 的扩展位）

`app.createKitApp` 核心只认 `src/app/integrations/contract.ts` 的统一契约：`withXxx()` 返回带 `KIT_INTEGRATION`（`Symbol.for('mptk.kit-integration')`，跨主包 / 分包副本一致）品牌的对象，包含 `name` / `order` / `replay` / `options` 及可选 `install` / `apply` / `cleanup` / `fingerprint`。核心按总指纹、独立指纹、`install`、`always` 四个相位统一调度，不为具体域名写静态分支；三种 `replay` 覆盖现有语义：`always`（每次重设，behaviors / navBar / pullDownRefresh / secondFloor）、`fingerprint`（总指纹变化重放，share）、`independent`（独立指纹槽，http）。集成本次缺席时调用其 `cleanup` 清理全局残留并删除独立指纹槽（没有 `cleanup` 的集成也删槽强制下次重放），重名集成直接抛错。

新增 `withFoo` 的步骤：① 新建 `src/app/integrations/foo.ts`，重量实现只由该文件 import，导出 `withFoo()` 返回 `defineKitIntegration(...)`；② 在 `src/app/options.ts` 加一行 `import type` 与可选字段；③ 在 `src/app/index.ts` 加一行具名转出（不需要新增 `package.json` exports 键）；④ 在 `tests/tree-shaking.test.mjs` 补「未用时 core 不带入该域 / 使用后才带入」两条断言，并补 replay 与指纹测试、同步本文档与 [exports.md](exports.md)。红线：不把可选域静态 import 回 `create-kit-app.tsx` 或 `contract.ts`，不加字符串 / 数字能力开关，不做全局可变注册单例。

## 应用启动（startup）

冷启动阶段在 App 入口配置一次，跨副本单例，HMR / 多 App 实例沿用同一轮。下面是第三方小程序的完整接入：app 入口配置两个阶段，页面用 `usePageLifecycle` 接生命周期，控件按细粒度出口引入。

```tsx
// app.tsx
import type { ReactNode } from 'react'
import app from 'mp-taro-kit/app'
import { ToastHost } from 'mp-taro-kit/toast'
import { loadConfig, ensureSession, downloadAssets, prefetchHome } from './services'
import type { Session } from './services'

let session: Session

function App({ children }: { children?: ReactNode }) {
  return <>{children}</>
}

export default app.createKitApp(App, {
  theme: { mode: 'auto', onThemeChange: (dark) => {} },
  commandHosts: [ToastHost],
  startup: {
    async init() {
      await loadConfig()
      session = await ensureSession()
    },
    async background() {
      await downloadAssets(session)
      await prefetchHome()
    },
  },
})
```

`init` / `background` 写在 `createKitApp` 的 `startup` 选项里。`init` 用 `await` 串行完成初始化步骤，完成后页面生命周期才继续；网络请求按使用方的 `createHttp` 实例设置超时。`background` 在 `init` 成功后启动，进度展示、失败重试和资源下载由业务在这个函数里实现；失败会记录日志，页面流程继续。`init` 失败时启动层会回收启动阶段打开的无页面归属 loading 句柄（页面自己的句柄由页面核心清理），避免全局等待态常亮。`session` 由 app 入口的闭包持有，`init` 写入后 `background` 与页面按需读取。未配置 `startup` 时页面直接进入自身生命周期。

页面侧用 `usePageLifecycle` 接管页面生命周期（`load` / `ready` / `show` / `hide` / `unload`），调用时机由它串成一条链；页面只写 `<KitPage>` 不调它时，公共行为仍由 `<KitPage>` 自动驱动：

```tsx
// pages/home.tsx
import { useState } from 'react'
import { Text, View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/button'
import { KitPage, usePageLifecycle } from 'mp-taro-kit/kit-page'
import toast from 'mp-taro-kit/toast'
import { fetchList, refreshBadge } from './services'

export default function Home() {
  const [list, setList] = useState<string[]>([])
  const [badge, setBadge] = useState(0)
  const page = usePageLifecycle()

  page.onLoad = async (ctx) => {
    // 启动门完成后进入；ctx = { route, params }，页面级 ctx.params 可直接改
    ctx.params.fromPage = 'yes'
  }
  page.onReady = async () => {
    setList(await fetchList())
  }
  page.onShow = async () => {
    setBadge(await refreshBadge())
  }

  return (
    <KitPage>
      <View className="home">
        <Text>{`列表 ${list.length} 项 · 角标 ${badge}`}</Text>
        <Button onClick={() => void toast.showToast('已刷新')}>刷新</Button>
      </View>
    </KitPage>
  )
}
```

`usePageLifecycle` 把 `启动门 → load → ready → show` 串成一条 promise 链，`hide` / `unload` 作为页面事件排在同一队列：`onLoad` 在 `startup.init` 完成后才调用，`onReady` 等 `onLoad` 结束，`onShow` 每次显示都跑、首次显示先等 `onReady` 结束；等待用 `await`，不阻塞主线程；钩子抛错会记录日志并继续后续相位。`startup.init` 失败则钩子一个都不调用，本页作用域标记为已停止，仍在等相位的子组件直接跳过。正常卸载先同步清本页资源并停止后续相位，再执行 `onUnload` 相位后收口；`stop()` 后的卸载只清理，不再跑卸载钩子。`KitPage` 与 `usePageLifecycle` 从 `mp-taro-kit/kit-page` 引入；`Button` 从 `mp-taro-kit/button` 引入，`toast.showToast` 与它的宿主从 `mp-taro-kit/toast` 引入并在 app 入口挂上 `ToastHost`。

返回值包含 `route`、`stop(payload?)`、`behaviors` 与六个可写的生命周期钩子字段（`onLoad` / `onReady` / `onShow` / `onHide` / `onUnload` / `onLifecycleStop`）：`route` 是本页路由（`onLoad` 认领本页身份时同步固定，之前为空串，之后不随导航漂移），`stop(payload?)` 停后续相位（见[生命周期停止](lifecycle-stop.md)），`behaviors` 是行为方法句柄（见[业务行为](behaviors.md)）。生命周期钩子统一接收 `ctx = { route, params }`，页面级 `ctx.params` 可直接改并立即生效，`ctx` 外壳与 `ctx.route` 只读；钩子支持两种写法：入参写法 `usePageLifecycle({ onLoad() {} })`，或先取返回值再属性赋值 `const page = usePageLifecycle(); page.onLoad = (ctx) => {}`（推荐写法）；两种写法可混用，属性赋值优先级高于入参，重新赋值立即生效（下一次相位用新闭包），`route` / `stop` / `behaviors` 保持只读。属性赋值具有粘性：先用属性赋值后再改回入参写法，入参不会覆盖已设置的属性赋值钩子；要回退到入参钩子，需显式清除，例如 `page.onLoad = undefined`（其他钩子同理）。属性赋值同样遵循重复 hook 约定：仅首个认领的 hook 生效，非首个的赋值会被忽略并告警一次。返回值对象引用跨渲染保持稳定，可直接放进依赖数组或传给 memo 子组件；字段值始终反映当前页面核心（隐藏页身份认领后自动跟新核心走）。页面不调 `usePageLifecycle` 时，`<KitPage>` 自动驱动同一套页面核心，默认行为照常执行；两者共存时共用核心、不会重复触发。`<KitPage>` 必须首帧挂载，`usePageLifecycle` 必须在页面组件顶层调用并先于 `<KitPage>` 渲染；单套行为只给页面用时写 `scope: 'page'`（不写默认 `both`，组件也会执行），边界见[业务行为](behaviors.md#边界)。

生命周期核心的边界：

- **晚挂载**：`<KitPage>` 或 `usePageLifecycle` 在 `onLoad` / `onReady` 之后才首次挂载时，直接跳过已经错过的 `onLoad` / `onReady`，不抛错也不卡在门上；本次已经发生的 `onShow` 不会补跑（Taro 不重放），下一次页面显示时 `show` 与子组件继续执行。少掉的相位不会补跑，`route` 可能保持空串；需要完整相位必须首帧挂载。
- **提前卸载**：页面仍存活时卸载 `<KitPage>` 且没有其他驱动（`usePageLifecycle` 或另一个 `<KitPage>`）时，最后一个驱动卸载后延迟一拍执行核心 `unload` 并释放本页作用域；提前卸载视为该页生命周期结束，再次挂载按新驱动处理。loading 由页面核心统一回收，`KitPage` 不再单独清。
- **重复 hook**：同一页多个 `usePageLifecycle` 共享同一核心，只有渲染顺序最早的那个认领驱动并生效其选项与属性赋值钩子；其余调用不覆盖选项 / 属性赋值、不重复驱动事件，运行期告警一次、不抛错。页面生命周期 hook 只应写在页面组件顶层，子组件请用 `useComponentLifecycle`。
- **隐藏页晚挂载**：被其他页盖住但仍保留渲染的页面里，位于已有 `<KitPage>` 子树内的驱动 / 子组件按 `PageKeyContext` 归属本页，不会把作用域写到栈顶活跃页的 key 下；回到前台显示时再认领真实页面 key（`PageKeyContext`、命令宿主、内置 loading 与分享桥接一起切到真实 key），子组件也不会在隐藏期间提前补跑 `onShow`。拿不到本页实例（实例为 `null`）且多页栈时，顶层晚挂的 `<KitPage>` / `usePageLifecycle` 先各自用唯一临时身份隔离，不按栈路由快照猜同一张页（同路由多实例也互不共享）；同一张隐藏页上的多个顶层驱动在回到前台 `show` 时按真实页面身份合并到同一核心，页面行为只跑一次，临时 key 作为作用域别名保留到页面卸载一并撤销；未回到前台就被销毁的隐藏页无法识别同页身份，各临时驱动按各自核心收口。仍不支持的是 Taro 当前实例指向活跃页时的顶层晚挂：无法识别本页身份，请首帧挂载或放在已有 `<KitPage>` 子树内。

子组件用 `useComponentLifecycle`：它的三个相位自动跟随页面（页面 ready 之后才轮到自己 ready），同时能跑自己的行为、单独停止，**不要求页面用 `<KitPage>` 把 children 包一层**：

```tsx
// components/order-panel.tsx
import { View } from '@tarojs/components'
import { useComponentLifecycle } from 'mp-taro-kit/kit-page'

export default function OrderPanel({ id }: { id: string }) {
  const comp = useComponentLifecycle()

  comp.onLoad = (ctx) => {
    // ctx = { route, params }；组件级 ctx.params 是冻结只读快照
  }
  comp.onReady = () => {}
  comp.onShow = () => {}
  comp.onLifecycleStop = (payload) => {
    // 只影响本组件：不通知页面、不执行全局兜底
  }

  return <View onClick={() => comp.stop({ reason: 'disabled' })}>{id}</View>
}
```

`useComponentLifecycle({ onLoad, onReady, onShow, onLifecycleStop, behaviors })` 返回 `{ stop, behaviors }` 与四个可写的生命周期钩子字段（`onLoad` / `onReady` / `onShow` / `onLifecycleStop`），推荐属性赋值写法 `const comp = useComponentLifecycle(); comp.onLoad = (ctx) => {}`；优先级高于入参，且同样具有粘性，需 `comp.onLoad = undefined` 才回退入参钩子。组件钩子同样接收 `ctx = { route, params }`，但 `ctx.params` 是所属页面的冻结只读快照，不能改页面参数。组件内部按 `load → ready → show` 串行，`onLoad` / `onReady` 只跑一次，`onShow` 跟随页面每次显示触发，页面已显示过后挂载的组件补跑一次首次 `onShow`；停止只停组件自己。页面必须接生命周期（渲染 `<KitPage>` 或调用 `usePageLifecycle`），组件才能持续跟随页面显示；页面两者都没有时没有页面核心，组件 `onShow` 只会在挂载时补跑一次，后续页面显示不会再触发。

相位与路由按页面身份归属：在 `<KitPage>` 子树内，组件从 `PageKeyContext` 读到本页 key，绑到本页的页面作用域——页面 A 被 B 盖住期间在 A 里动态挂载的组件仍跟随 A 的 `load` / `ready` / `show`，不会被 B 的显示误触发，拿到的也是 A 的路由；页面 key 晚到时重新绑定。只有拿到非空字符串 key 才绑本页作用域；`undefined`（未用 `<KitPage>`）或 `null` / 空串（`<KitPage>` 内身份未认领或无效）都按当前栈顶页取作用域（原有兜底）。库不强迫页面使用 `<KitPage>`，也不对外提供页面作用域 Provider。

要拿本页路由用 `usePageRoute()`：`onLoad` 认领身份时固定本页路由快照，页面 `load` 相位门兑现后返回，之后不随导航漂移；页面 `onLoad` 之前为空串（首帧栈顶可能还是上一页，不采信）。`<KitPage>` 子树内只有非空字符串 key 才只读本页作用域的快照、不回退当前栈顶路由（隐藏页里动态挂载的组件也拿到本页路由）；`undefined` / `null` / 空串都沿用栈顶读取器兜底。要拿本页路由参数用 `usePageParams()`：`load` 相位兑现（页面级行为 / 页面钩子直接修改后的结果）后返回本页参数快照，`load` 前为空对象；后续相位再改参数时通过参数订阅拿到最新冻结快照；同样按页面 key 只读本页作用域，无 context 时首帧保持空对象（不读栈顶，避免闪一帧上一页参数），页面 `onLoad` 后按本页 key 读取本页作用域快照；返回类型 `PageParams` 从同一出口导出。

页面取数时机用 `usePageLoad` / `useVisibleEffect` / `useVisibleUpdateEffect`（均从 `mp-taro-kit/kit-page` 具名引入，按本页作用域归属，不占 `usePageLifecycle` 首个 hook 的 owner）：`usePageLoad(callback)` 等页面 `load` 相位兑现后执行一次，语义是页面 load，组件「首次显示加载」用 `useVisibleEffect(load, [])`；`useVisibleEffect(effect, deps, options?)` 对齐 React `useEffect`（首次页面显示执行一次 + deps 变化执行）；`useVisibleUpdateEffect(effect, deps, options?)` 对齐社区 `useUpdateEffect`（首次不执行，只处理 deps 变化）。后两者共用同一调度器，有效可见 = 页面可见 && 组件祖先可见：无 Provider 时默认组件可见、行为与页面可见一致；常驻挂载容器可用 `<VisibilityProvider visible={boolean}>` 声明自身可见性（多层嵌套合并为 `parent && visible`，只隐藏不卸载子树），`useComponentVisible()` 读取当前有效值；`Popup` / `Dropdown` / `Drawer` 退场仍挂子节点期间已接入，派生自 `Popup` 的容器随之生效。Provider 只在「常驻挂载但隐藏」的容器边界包一次、子树自动继承，不是每个组件都包；条件渲染直接卸载的容器无需 Provider，宿主自定义隐藏容器（tab 面板、自定义弹层等）需自行在边界包一次。可见时立即执行、隐藏记 pending 等恢复可见后补一次，执行中再次触发单飞并尾随一次，失败记日志且保留 pending 供下次触发或恢复可见后重试（不在可见状态自动循环）；回调收 `{ signal }`（类型对齐 HTTP `RequestSignal`，小程序运行时缺失全局 `AbortController` 时自动退回最小实现），仅组件卸载 / 页面停止 / `enabled` 关闭时 abort，hide 不中止在途 effect；abort 后 effect 因取消而 reject 属预期收尾，不记错误日志、不置 pending，真实错误仍记日志并保留 pending。`options.enabled` 默认 true，为 false 时不监听、不执行、不记 pending，`false → true` 不自动触发，回调始终取最新闭包。隐藏页的 store 订阅重渲染由宿主控制，这三个 hook 只负责可见性与延时执行，不提供手动触发句柄（下拉刷新等由页面直接调自己的取数方法）。

业务行为通过 `createKitApp` 的 `behaviors: withBehaviors(groups, schedule?)` 注册（写一套配置即单套，写分组字典即多套），多套默认调度写在第二个参数 `{ default: [...] }`：单套不写选择字段，方法平铺成 `behaviors.<方法>()`；多套在 hook 的 `behaviors` 选项里用数组调度分组、用对象覆盖默认调度参数，方法挂成 `behaviors.<分组>.<方法>()`，`behaviors: null` 跳过全部行为。行为钩子拿到 `{ route, params }`，不绑定宿主；页面级行为的 `params` 可直接改并立即生效，组件级行为的 `params` 是冻结只读快照；页面只写 `<KitPage>` 时默认行为自动执行。生命周期、调度、方法获取与形状判别见[业务行为](behaviors.md)。

页面 / 组件在相位里发现不该继续加载（无权限、数据校验失败）时调 hook 返回的 `stop(payload)` 停住后续相位；停止后由页面自己的 `onLifecycleStop` 跳转，全局兜底在顶层 `onLifecycleStop`，页面 `onLifecycleStop` 返回 `false` 时不执行它。库不判断页面是否退出、不告警、不自动跳转。见[生命周期停止](lifecycle-stop.md)。

## 应用级 http 实例

`app.createKitApp` 的顶层 `http: withHttp({ instances })` 在应用入口配一次命名实例表，任意模块 `http.getHttp(name)` 取同一个完整实例，不必自己造实例再层层传递：

```tsx
// app.tsx
import app, { withHttp } from 'mp-taro-kit/app'
import http from 'mp-taro-kit/http'

export default app.createKitApp(App, {
  http: withHttp({
    instances: {
      api: {
        baseURL: 'https://api.example.com',
        auth: http.bearerAuth(() => getToken()),
        defaultCacheFor: 5 * 60_000,
      },
      file: { baseURL: 'https://file.example.com' },
    },
  }),
  startup: {
    async init() {
      // http 已在 configure 之后、startStartup 之前装配好，init 里即可按名取
      await http.getHttp('api').get('/config')
    },
  },
})
```

- 形状是 `{ instances: Record<string, HttpInstanceOptions> }`，**没有 `default`**：按名字选即可，名字未配置 `getHttp` 抛错并列出可用名。默认对象也不挂 `get` / `post` / `upload` 散函数；动态 baseURL / 多租户仍用 `http.createHttp()`，它不进全局表。
- 各命名实例独立持有 baseURL、auth、hooks、缓存、在飞去重与鉴权在飞；`getHttp('api').invalidateCache()` 只清 api 实例。实例参数与请求级字段见[请求能力](http.md)。
- 独立指纹：选项没变不重建（缓存 / 去重 / 鉴权状态保留），变化才整体替换；不传 `http` 不碰已有注册表。低层宿主不走 `createKitApp` 时用 `http.configureHttp({ instances })`，每次调用整体替换（先建好并校验全部实例，非法则旧表不变）。
- `runtime.request` / `runtime.http` 同样作用于命名实例，见[统一配置](config.md)。

## 分享配置

页面 / 组件的分享配置由 `mp-taro-kit/share` 的类型、`useShare` 与点击求值入口（`dispatchShare` / `hasPageShare` / `createShareHandler`）统一承载，`params` 跨层合并、字段继承、`triggers` 按钮归属、`false` 回平台默认与平台默认值见[分享配置与透传](share.md)。这里的应用级入口只负责两件事：`app.createKitApp(App, { share: withShare({ defaults, transform }) })` 提供全局默认值与结果后置钩子（本身不启用分享），以及注入当前页 URL 读取器供平台默认 `path` 使用。

- 页面与组件都用 `mp-taro-kit/share` 的 `useShare(...)` 登记；页面内组件须在 `<KitPage>` 子树中才按组件登记。
- 不用 `<KitPage>` 壳的页面：再调一次 `mp-taro-kit/kit-page` 的 `usePageShare()` 把回调接进页面；已用壳的页面不要调。自定义接入（自己接平台回调）用 `share.createShareHandler()` 取求值结果，见[分享配置与透传](share.md)。
- `withShare` 的 `defaults` 可写字段对象，也可写 `() => KitShareFields | null | false` 的函数（点击时求值，只补默认字段、不打开分享）；`withShare` 的 `transform` 在求值出结果后改写最终结果，可读取 `meta` 透传字段，见[分享配置与透传](share.md#后置钩子transform)。
- `<KitPage>` 的分享桥接按登记条件挂载：页面用 `useShare(...)` 登记后，`<KitPage>` 才把回调接进页面。声明了分享的页面（或自己写了 Taro 分享生命周期）由 `mp-taro-kit/plugin` 在 `weapp` 构建时补 `enableShareAppMessage`，无需手写。

## 用哪个挂哪个（按能力）

命令宿主按能力拆开，各自只挂需要的那份，**与自己那组命令同一个出口**（`app` 只负责登记，不转发宿主）：

| 宿主 | 出口 | 能力 | 遮罩 |
|---|---|---|---|
| `ToastHost` | `mp-taro-kit/toast` | `toast.showToast` / `toast.hideToast` / `toast.closeToast` | 无（全屏定位层，同一时刻只有当前页宿主渲染） |
| `DialogHost` | `mp-taro-kit/dialog` | `dialog.alert` / `dialog.confirm` | 有（基于 `ContentPopup` 底座，遮罩与锁滚动随浮层） |
| `ImagePopupHost` | `mp-taro-kit/image-popup` | `imagePopup.showImagePopup` / `imagePopup.hideImagePopup` | 有（基于 `Popup` 底座，关闭与遮罩配置随 `ImagePopupProps`） |

Loading 只有计数状态（按页分槽，`getSnapshot()` 汇总成全局值）：`loading.beginLoading` 记句柄，`useLoadingState()` 订阅。默认库不参与渲染；只有显式打开 `runtime.loading.defaultUi` 时，才由 `KitPage` 渲染一份内置的等待提示（见下文）。

两件宿主共用 `mp-taro-kit/toast` 样式里的一张 `fixed` 全屏层：容器 `pointer-events: none`，只有真正弹出的子树按类名恢复命中（WXSS 会整条丢弃 `> *` 这类通配符选择器）。拆宿主时必须这两件都在这条选择器里，少一件就会出现「命令有返回但屏幕没东西」。两份样式随各自出口带入，调用页与 `app` 入口都不用再引任何 style。

宿主由 `KitPage` 从注册表取出、渲染在每页页面树里；不用 `KitPage` 的页面需要自行渲染同一批宿主，否则命令会因宿主未挂载而抛错。`app.createKitApp` 注入 Taro 页面栈读取器，命令调用时取栈顶页实例的稳定 id；`KitPage` 把本页实例 id 通过上下文传给宿主。Taro 会保留上一页的页面树，`DialogHost` 只认领同 id 的弹窗，避免旧页宿主抢走当前页的对话框，也不受分包 route 前缀影响。手动挂载且不在 `KitPage` 内的宿主只认领没有页面身份的弹窗。三件内置宿主共用同一套身份口径（`src/utils/host-mounts.ts`）：**string = 本页、undefined = 无 Provider 的兜底宿主、null = 在 `KitPage` 里但身份未就绪**；`null` 既不登记也不认领，命令侧按「未挂载」报错，不会出现「调用成功、屏幕上什么都没有」。`ToastHost` 与之不同：Toast 按显示权交接，`navigateTo` / `navigateBack` / `redirectTo` / `switchTab` 后仍在有效期内的条目由当前栈顶页宿主续显；页面卸载不关闭条目，只有到期或 `clearToasts` 才结束。展开只归当前显示页的视图，切页 / 切回平铺后自动收起，不参与任何计时（见 [Toast 轻提示](toast.md)）。

默认一件都不挂。用哪个命令就从对应出口显式 import 宿主，传进 `commandHosts`：

```tsx
import app from 'mp-taro-kit/app'
import { DialogHost } from 'mp-taro-kit/dialog'

export default app.createKitApp(App, {
  commandHosts: [DialogHost],  // 只挂 Dialog
})
```

`commandHosts` 控制的是 Toast / Dialog / ImagePopup 的**挂载与能力校验**（没挂就调对应 API 会当场抛错），以及业务自定义命令宿主（`createCommandHost`，见[通用命令式弹窗宿主](overlay.md#通用命令式弹窗宿主)）的挂载；Loading 不参与。**命令 API 与宿主同一个出口，由调用方在自己文件里 import**：`mp-taro-kit/toast`（默认 `toast` + 具名 `ToastHost`）、`mp-taro-kit/dialog`（默认 `dialog` + 具名 `DialogHost`）、`mp-taro-kit/image-popup`（默认 `imagePopup` + 具名 `ImagePopupHost` / `ImagePopup`）、`mp-taro-kit/command-host`（具名 `createCommandHost`，返回 `{ Host, open, close }`）、`mp-taro-kit/loading`（默认 `loading` + 具名组件与 hook）。没有 `mp-taro-kit/ui` 这类汇总出口，每个出口只带自己的命令代码。`tests/tree-shaking.test.mjs` 用真实打包探针锁定入口互不带入。

Loading 有两种写法，按「谁来保证关掉」选：

| 写法 | 谁负责关 | 适用 |
|---|---|---|
| `loading.withLoading(task)` | 库：正常返回、同步抛错、异步 reject 都在 `finally` 里关 | **默认选它**，尤其异步提交 |
| `loading.beginLoading()` → `{ id, close() }` | 调用方，`close()` 幂等 | 关的时机在别的回调里（上传取消、多段流程） |

句柄记在发起页名下，页面核心卸载时统一回收本页（不单独由 `KitPage` 清）；拿不到页面身份的空 scope 是共用桶，不自动回收，靠调用方 `close()` 收口。启动阶段（页面栈为空）打开的句柄就在这个空桶里，`startup.init` 失败时由启动层统一回收；页面核心的清理仍不碰空桶，避免误伤 app 级 loading。读取用 `useLoadingState(pageKey?)`（`mp-taro-kit/loading`）：在 `KitPage` 子树内不传就自动按本页读，显式传 id 只读那一页，传 `null` 是显式读全局快照（在 `KitPage` 外仍退回全局快照）；返回 `active` 与 `count`。`count` 按句柄计，请求自动计数打开后单个请求只持一个句柄（重试 / 鉴权重发不重复计）。写入和渲染互不依赖。

**请求自动计数是网络请求层的开关，不是「打开 loading 功能」**——`beginLoading` / `useLoadingState` 的计数能力一直都在，这个开关只决定请求要不要自动接入：在 `kit.config.mjs` 写 `runtime.http.loading: true`，所有 `http.createHttp` 实例发出的请求自动 +1 / −1，默认 `false`，只能手动打开，库不会自作主张开启。它**只计数、不画任何界面**——只写配置、不订阅且不自己渲染，界面上零变化，这是预期行为；界面可由消费端订阅 `useLoadingState()` 自绘，或由下面这个独立开关打开库的内置提示。

三级覆盖，优先级从高到低：单次请求 `api.get(url, { loading: false })` > 实例 `http.createHttp({ loading: true })` > 配置 `runtime.http.loading`。

**内置等待 UI 是另一个独立开关**：`runtime.loading.defaultUi`（默认 `false`）。打开后 `KitPage` 按本页计数显示一个全透明点击拦截层 + 左下角角标（`mp-taro-kit/kit-page`）：角标只在 `active` 持续 `runtime.loading.showDelay`（默认 120ms）后出现，归零后再等 `runtime.loading.hideDelay`（默认 120ms）才消失，期间重开就取消隐藏（串行请求不闪）；两个延迟的取值口径见[统一配置](config.md)。角标可见时点击被拦截，角标像弹珠一样弹起落地、再连着回弹两下（一次起跳 14px、两次回弹 10px / 7px，落差接近、总长 820ms），提示「仍在等待、点不动」；动画没跑完时再点不重放，只有停稳后再点才再演一次。它跟随**同一个计数槽**，所以手动 `beginLoading()` 和请求自动计数都能点亮；消费端 app.ts 与页面都不需要引任何 UI，也不用进 `commandHosts`。不用 `KitPage` 的页面不会显示。角标外观同属配置：`runtime.loading.variant` 选 Loader 形态（`ring` 圆环 / `blocks` 三块，默认 `ring`），`runtime.loading.color` 给角标底衬色（默认中性灰 `#767d87`，明暗两套底共用同一个色值），底衬按固定 80% 不透明度绘制，明档被浅底冲淡、暗档被深底压深，图标固定纯白且透明度不受影响——底衬让图标不和页面文字、图片叠在一起，弹跳时底衬与图标同一节点整块一起动。底衬形状随形态走：`ring` 是正圆（36×36）、`blocks` 是横向圆角条（36×24，圆角 `xs` / 4px）；这两项只改外观，不开不关内置 UI。角标尺寸随形态走：`ring` 用 Loader `xs`、`blocks` 用 `md`（24px，2026-12-08 从 `xl` 的 36px 按用户反馈缩到 2/3），所以切样式时角标大小会变，这是预期。这些项都是入口注入值：`setKitConfig` 只换生效槽、不广播，运行期改完需要宿主自己触发一次重渲染才会画到界面上；两个延迟在 `active` 翻转时才读取，改完不影响已经起跳的计时，从下一轮生效。

header 合并顺序：配置/实例/单次头 → `beforeRequest` 改动 → 鉴权头注入 → `beforeSend` 改动；鉴权头由库注入且优先级最高（`beforeSend` 也不能覆盖），要自己控制 `Authorization` 就用 `auth: false`。只有未传（`undefined`）才降级，显式 `false` 是有效覆盖——轮询、埋点、静默刷新这类请求写 `{ loading: false }` 临时关掉，全局关着但某一条要计数就写 `{ loading: true }`。手动 `loading.beginLoading()` 的句柄与请求自动句柄共用同一个槽，计数会叠加。

打开后每个请求发出前 +1、结束时（成功 / 失败 / 取消 / hook 短路）在 `finally` 里 −1，并发累加、全部结束才归零；重试与鉴权重发只算一个请求。计数记在请求发出那一刻的**栈顶页**名下，切页返回不迁移；页面卸载会回收本页句柄，全局快照可能早于请求结束归零，当前页的 `useLoadingState()` 也看不到这次请求的等待（要读全局快照）。拿不到页面身份时记在空 scope：它不随页面卸载回收，只由 `finally` 在请求结束时关掉，读全局快照可见、按页读不可见。

`beginLoading({ key })` 支持页内幂等：同页同 key 重复调用返回**同一个 id**（每次新建句柄对象，只保证 `id` 相同），计数不会叠成调用次数。按钮连点、失败重试这类场景用 key 就不会出现「点三次要点三次才消失」。key 的作用域是「页 + key」，A 页与 B 页的同名 key 互不吞并。

`toast.showToast` / `dialog.alert` / `dialog.confirm` / `imagePopup.showImagePopup` 没挂对应宿主时同步抛带修复指引的 Error，错误点名缺失的宿主并给出准确 import 路径——不会静默失效；`createCommandHost` 的 `open` 同样在 `Host` 未挂载时同步抛错，不会让 Promise 永久挂起。`toast.showToast` 的校验按页面身份走，**别页挂着宿主不算本页可用**。ImagePopup 与 Dialog 一样按发起页认领，不跨页交接；`imagePopup.hideImagePopup()` 在没有打开弹窗时幂等返回 `false`。Loading 不涉及挂载校验。

## 页面壳（`KitPage`）

每页包一层，就得到页面根容器、右侧浮动列与可选的导航栏、内置滚动区、触底和下拉刷新。**这是每页一层组件，不是"在 app 里配一次就自动出现在所有页"**——小程序没有跨页共享的 React 树，页面壳必须落在页面上。

```tsx
import { KitPage } from 'mp-taro-kit/kit-page'

function MyPage() {
  return (
    <KitPage
      navBar={{ title: '订单详情' }}
      actions={[{ id: 'settings', icon: 'common.base:shezhi', onClick: openSettings }]}
      onReachBottom={loadMore}
      pullDownRefresh={{ onRefresh: reload }}
    >
      <View>页面内容……</View>
    </KitPage>
  )
}
```

### 内置滚动壳（`runtime.kitPage.scroll`）

6.x 库默认 `scroll: false`，保持旧页面兼容；宿主在 `kit.config.mjs` 配 `runtime.kitPage.scroll: true` 后所有页面零配置获得 Skyline 滚动壳，个别全屏不滚页用 `scroll={false}` 关闭。开启后 `KitPage` 用 `<MotionScroll>`（内部闭环唯一 `ScrollView`：`type="custom" scrollY enhanced`，`flex: 1 1 0; height: 0`）承载滚动，导航栏与 `header` 在流内占自身高度，children 直接放滚动区内，**不要再包 `ScrollView`**（直接子节点里检测到会当场报错）。Skyline 不支持 `scroll-view` 子节点的百分比高度，短内容兜底由 `<MotionScroll>` 通过 `bindviewport` 上报视口高度（`onViewport`）给内容设确定 px 最小高度（窗口 `onWindowResize`、显示时或导航/header 容器高度变化时再量测兜底；同一 header 节点内部高度动态变化需窗口 resize 或下次显示才重算），不要求业务写 `min-height: 100vh`；页面级 `lowerThreshold` / `threshold` / `maxDistance` 若传非有限正数，开发期告警并回落 `runtime.kitPage` 默认值；长内容自然溢出可滚；底部安全区默认作为内容容器 `padding-bottom: env(safe-area-inset-bottom)` 计入 `box-sizing: border-box`，不额外撑出短内容可滚高度，也不截短可视区。`scroll={false}` 下传 `pullDownRefresh` / `secondFloor` / `onReachBottom` 不生效，开发期会告警提示开启内置滚动。

`scroll` 也支持对象覆盖：`scroll={{ lowerThreshold: 80, showScrollbar: true, safeAreaBottom: false, bounces: true }}`，未给的项回落 `runtime.kitPage`（`showScrollbar` 默认 `false`）。Skyline 不显示滚动条，WebView 按 `showScrollbar` 生效。`bounces` 默认 `false`（未配置刷新与二楼时到顶锁死、不拉出底色），显式传 `true` 可恢复弹性回弹。要跟着滚的头部放 children；要固定但自绘的头放 `header` 槽（位于滚动区上方、导航栏下方）。

#### 自定义滚动模式（`scroll.mode`）

`scroll.mode` 取 `'flow' | 'custom'`，默认 `'flow'`，挂载期不可变（运行期切换开发期告警并忽略），现有页面零改动。`'custom'` 供 `<scroll-view type="custom">` 直接子节点生态使用：

- `KitPage` 不再渲染 `.mptk-kit-page__content` 包裹层，`children` 直接作为 `<scroll-view type="custom">` 的直接子节点；混合流请用 `ScrollSection` / `GridView` / `ListView`（按需从各自细粒度出口引用），直接平铺或用 `<>...</>` Fragment，不要外包多余根 `<View>`。
- `MotionScroll` 首帧即按 `scrollMode` 与 Worklet 能力选定原生外壳：`flow` 用 `mptk-motion-scroll`，`custom` 用 `mptk-motion-scroll-custom`（Skyline + Worklet）或 `mptk-motion-scroll-custom-fallback`（WebView / 无 Worklet）；三外壳共享 `motion-scroll-definition.js` 与 `motion-core.js`，首帧结构定型、不在挂载后切 `wx:if` 分支重建含 `<slot />` 的 `<scroll-view>`（规避 Skyline / glass-easel 下槽内容丢失导致的灰屏）。插件随 `MotionScroll` 按需 emit 三个外壳与共享定义并写入 `app.json#usingComponents`，宿主零手工配置。
- 页面底色由 `<scroll-view>` 自身承接 `var(--mptk-surface-base)` 盖住 `#mptk-backdrop`；位移层为包裹 `leading` 与 `<scroll-view>` 的 `#mptk-surface-track`，叠层仍保持 `backdrop(0) → track(1) → header(2) → overlay(3)`。`headerOverlay: false` 时顶部留白写在 track 的 `padding-top`（真正缩减滚区高度），`leadingTop` 归 `0`；`headerOverlay: true` 时不留内边距。`transform` 会给后代 `position: fixed` 建立新包含块，滚动内容区禁止放 `fixed` 节点，固定浮层一律走 `overlay` 槽。
- `backdropInteractive` 在 `custom` 下让 `#mptk-surface-track` 整层（含 `leading`、手势与 `<scroll-view>`）加 `.mptk-motion-scroll__passive`（`pointer-events: none`），二楼展开时一楼滚动层完全不参与命中，点击穿透至 `<MotionScroll backdrop>` 内的二楼面板（含底部关闭按钮与底部 `topAreaHeight` 高度残留 padding 条带区域）；二楼关闭后恢复一楼交互。
- `onViewport` 载荷升级为 `{ width, height, stageHeight }`：`height` 是滚区高度，`stageHeight` 是整舞台（MotionScroll 根节点）高度；`KitPage` 用 `stageHeight ?? height` 计算二楼高度、`fullOpenSnap` / `shieldStyle` 与 `scrollFade` 阈值。`height` / `stageHeight` 缺省向后兼容旧载荷。
- 短页满屏由 `<scroll-view>` 自身高度撑满保证，不再给内容设 `minHeight`。
- 底部安全区契约：`mode: 'custom'` 下 `KitPage` 不渲染 `.mptk-kit-page__content--safe-bottom`，`safeAreaBottom` 不生效；显式传 `scroll={{ mode: 'custom', safeAreaBottom: true }}` 会在开发期 `console.warn` 提示改由布局原语承接（默认不传按 `false` 处理、不刷屏），`GridView` / `ListView` 的 `safeAreaBottom` 负责叠加设备底部安全区。
- 收起二楼引导的 `handleGuideContentTap` 挂在 `.mptk-kit-page__scroll` 包裹容器上；`.mptk-kit-page__floor-shield` 仍只承担顶部预览条与 `panel` 遮罩语义。
- 内置滚动壳对直接子节点手写 `ScrollView` 的检查保留，并穿透 `React.Fragment`。
- 本版本不新增 `runtime.kitPage.mode` 全局默认配置，页面按需显式传 `scroll={{ mode: 'custom' }}`。

### 顶部固定区显隐（`secondFloor.hideNavBar`）

`navBar` 与 `header` 在内置滚动壳里统一包成一个顶部固定区，作为 `<MotionScroll header>` 槽脱离滚动流，由 UI 线程 `applyAnimatedStyle` 驱动位移（正常滚动时固定不动，不随列表滚走）。`secondFloor.hideNavBar` 是布尔开关（默认 `false`，写在 `secondFloor` 配置里）：

| 取值 | 下拉阶段 | 展开二楼（`full` / `panel`） | 关闭二楼 |
|---|---|---|---|
| `false` | 顶部区不动；刷新指示器与二楼预览从顶部区下沿（`y = topAreaHeight`）拉出 | 顶部区不动；`full` 占 `[topAreaHeight, viewport]`（高度 = 视口 − 顶部区高度），`panel` 占 `[topAreaHeight, topAreaHeight + panelHeight]` | 反向收回 |
| `true` | 同 `false`（未达二楼线松手刷新时顶部区绝不收起） | 页面顶开并同步把顶部区整条收起（`-topAreaHeight`，不保留状态栏），二楼顶边过渡到 `y = 0`；`full` 占满全屏，`panel` 占 `[0, panelHeight]` | 顶部区下滑复原 + 二楼收起 + 一楼上滑，同一时长与缓动同步反向 |

- 开合与顶部区收起统一走对称时长 `320ms` 与 `cubic-bezier(0.22, 0.61, 0.36, 1)`；`navBar` 与 `header` 均未传时 `topAreaHeight = 0`，两种取值等价；`scroll={false}` 时保持顶部区直出渲染，`hideNavBar` 不生效。
- 二楼展开高度按取值适配可见区：`hideNavBar: false` 的 `full` 高度为 `视口 − 顶部区高度`（关闭按钮与内层滚动都在可见区内，不再被屏幕底边裁掉），`true` 的 `full` 高度为整视口；一楼与二楼内层 `ScrollView` 高度同源，内容超出时在可视区内滚动。
- 下拉阶段默认露出区底板按有/无导航栏回落语义 token（有导航栏 `var(--mptk-surface-1)`、无导航栏 `var(--mptk-surface-base)`，显式 `pullDownRefresh.background` 优先）；波浪唇边与 `panel` 二楼下两角走 `waveColor`（`secondFloor.waveColor` > `pullDownRefresh.waveColor` > `--mptk-surface-base`），两层正交互不劫持。
- 无导航栏且 `navigationStyle: 'custom'` 时先让出状态栏形成 `leadingSafeTop`，圆环 / 箭头只在状态栏下沿显现；`full` 展开在无顶部区时仍保持 `top: 0`、`height = viewportHeight` 的真全屏，并原样透传 `statusBarHeight` / `menuButton`。
- `secondFloor.content(state)` 的 `KitPageSecondFloorState` 除既有 `status` / `dy` / `threshold` / `progress` / `close` 外，新增只读字段：`hideNavBar`（是否开启展开收起）、`navBarCollapsed`（已收起时为 `true`）、`topAreaHeight`（顶部固定区实测总高 px，无顶部区为 `0`）、`statusBarHeight`（取自 `getSafeAreaSnapshot().statusBar`）、`menuButton`（`{ top, height }`，供业务避让微信右上角胶囊；二楼压到 `y = 0` 后的顶栏与胶囊避让由消费方自定义）。

### 触底、下拉刷新与下拉二楼

- `onReachBottom`：转发到 `<MotionScroll>` 的 `onReachbottom`（内部 `scroll-view` 的 `bindscrolltolower`），阈值取 `runtime.kitPage.lowerThreshold` 或页面 `scroll.lowerThreshold`。**内部滚动区场景不再使用 Taro `useReachBottom`**（它只监听页面滚动）；页面自行用 loading / done 防重入。
- `pullDownRefresh`：`{ onRefresh, style?, indicator?, threshold?, maxDistance?, maxOverscroll?, backgroundHeight?, safeTop?, damping?, offsetY?, haptic?, backdropBackground?, background?, waveColor?, wave?, ring?, transition?, onStateChange? }`，`onRefresh` 返回 Promise，执行期间由独立的在飞闸门防重复触发；成功或 reject 都自动复位，KitPage 统一告警并记录同步抛错与异步 reject（不留未处理拒绝，业务错误由页面自行 toast）。下拉手势由 `<MotionScroll>` 的 `overscroll` 位移提供（`damping` 默认 `1` 1:1 跟手），`style` 保留 `base` / `native-black` / `native-white` 三档类型兼容，统一走内置弹性波浪 + 纯 CSS 圆环底座指示器（跟随明暗主题），不再使用微信原生 refresher；`indicator` 可给节点或 `(state) => ReactNode` 自定义指示器，`offsetY` 整体偏移指示器（number 按 750 稿 rpx）。指示器挂在 `<MotionScroll leading>` 槽随位移层顶部联动，`dy` 帧只喂指示器与二楼局部子树、不触发整页重渲染，非法帧回落 0；松手达阈值由 `activeSnap` 停在刷新停驻点（无遮挡 custom 页为 `leadingInset + 圆环停驻区`，其余为 `leadingInset + refreshThreshold`），`transition.retractMs`（默认 `380ms`）回缩窗口保持平底并解除停驻。`maxDistance` 恢复文档原义，只约束指示器绘制 / 局部坐标系位移上限（页面级小于 `threshold` 时开发期告警并按 `threshold` 纠正）；整页物理越界上限交给 `maxOverscroll`：纯刷新缺省为 `effectiveRefreshSnap + max(round(视口高 × 0.45), 320)`（与 `maxDistance` 彻底解耦，典型 750 视口 / 45px 阈值下为 383px，不再锁死在 90px），二楼缺省满足 `effectiveSecondFloorThreshold` 蓄力与面板高度。超过软上限 `softMax`（纯刷新为手势触发点 `triggerSnap = leadingInset + refreshThreshold`、二楼为 `effectiveSecondFloorThreshold`）后走双曲线橡胶阻尼，阈值内 1:1 跟手、越拉越沉但永不硬撞硬停，回拉单调归零交还 `scroll-view`（`motion-core.js`、原生 Worklet / WebView 降级与 TS `stepTrack` 同公式）。`safeTop`（`'auto' | 'status-bar' | 'none' | number`，默认 `'auto'`）只在「`navigationStyle: 'custom'` 且首屏顶部无可见导航栏/顶部区」的页面生效（包括未传 navBar、或传了 navBar/scrollFade 但首屏透明层无可见标题/槽位/返回键，此时首屏实际不展示导航栏）：只改顶部避让起点，停驻槽高与触发/停驻相对位置和有导航栏时完全一致——`'auto'` 只避让状态栏（`leadingInset = max(0, statusBarHeight - topAreaHeight)`）、`'status-bar'` 与 `'auto'` 同义（显式写法，兼容旧配置）、`'none'` 不避让（圆环会压进状态栏/灵动岛）、数值显式指定避让高度（px）；默认圆环停驻槽高统一 `max(threshold, ringSize)`（`threshold < ringSize` 时触发阈值同步抬至 `ringSize`，避免压扁圆环且守住 `refreshSnap <= triggerSnap`；`threshold < 56` 时不向上探出 `leadingInset`），自定义指示器保留 `max(threshold, 56)`（`PULL_REFRESH_MIN_REST_HEIGHT`）兜底，触发点与停驻点均为 `leadingInset + triggerThreshold`（不再随 `safeTop` 收紧停驻区）。`leadingInset`（旧 `leadingSafeTop`）为顶部安全起点（px）：首屏顶部实际有可见遮挡（沉浸式导航栏 / 自定义 `header`）时取 `topAreaHeight`，首屏透明层无可见内容时归 0 并交由 `safeTop` 分支按状态栏起算，`'default'` 导航页为 0；`navigationStyle` 由 `mp-taro-kit/plugin` 汇总页面覆盖 `app.json#window` 后注入各页面 `app.js` 开头的 `globalThis.__MPTK_PAGE_NAVIGATION_STYLES__`，运行时按当前路由读取，缺失时保守按 `navBar` 是否传入判定。指示器统一用局部坐标 `localDy = max(0, rawDy - leadingSafeTop)` 驱动，`indicator(state)` 的 `dy` 为 `localDy` 并附只读 `insetTop` / `rawDy`。全量槽位：`background` 接受 `ThemedColor` 或 `LinearGradient`（`{ type: 'linear', direction: 'horizontal' | 'vertical', stops }`，也兼容直接 CSS 渐变串；垂直渐变输出 `linear-gradient(180deg, ...)`），只负责 `#mptk-backdrop` 露出区底板；未传时按有/无导航栏回落 `var(--mptk-surface-1)` / `var(--mptk-surface-base)`（不再硬编码 `#e9ecf1` 等冲突灰）；纵向渐变只写 `#mptk-backdrop` 一次，配 `background-repeat: no-repeat`、`background-size: 100% <gradientHeight>px`（`gradientHeight` 默认 `max(triggerSnap, refreshSnap)`，可由 `backgroundHeight` 显式覆盖）并以末色作 `background-color` 兜底超拉区，横向渐变 `100% 100%`；`waveColor` 独立控制下层波浪唇边（及 `panel` 二楼左下/右下补底小圆角），未传回落 `--mptk-surface-base`，不再被 `background` 渐变末色或 `backdropBackground` 劫持（`backdropBackground` 仅作二楼底层容器兼容覆盖，纯刷新不再顶替 `background` / `waveColor`）；`wave: { visible, height }`（CSS 变量 `--mptk-wave-h` 驱动，替换 118/114 硬编码；不再保留 `--mptk-wave-shift` 与 `1600px` `.mptk-wave__bleed`，也不再使用 `mask-image` 双层渐变）；波浪统一为单层反转实色 SVG 唇边，唇边色优先级为显式 `secondFloor.waveColor` > `pullDownRefresh.waveColor` > `--mptk-surface-base`（不再出现无导航栏 `#e9ecf1` 与页面 `#f2f3f5` 撞色）；`ring: { size, thickness, color, startOffset, spinDuration }`（`startOffset` 默认按底距动态推导，`spinDuration` 默认 `750ms`）；`transition: { settleMs, retractMs }`（默认 `240` / `380`）；`onStateChange(state)` 仅在 `status` 相位切换时回调。默认值走 `runtime.kitPage.pullDownRefresh`，应用级用 `withPullDownRefresh(options)` 注册，三层字段级合并（页面 props > 应用级策略 > runtime > 硬编码兜底）。
- `secondFloor`：`{ content?, mode?, height?, threshold?, closeThreshold?, scrollEnabled?, hideNavBar?, closeText?, showCloseButton?, closeButton?, haptic?, damping?, preview?, panelRadius?, panelCornerBackground?, background?, backdropBackground?, waveColor?, indicator?, indicatorOffsetY?, indicatorColor?, indicatorActiveColor?, indicatorStartOffset?, indicatorFadeRange?, switchRange?, transition?, onOpen?, onClose?, onStateChange?, guide? }`，Skyline 与 WebView、`full` 与 `panel` 统一走 `<MotionScroll>` 同一套状态流；`pinned` / `readyText` 仅保留类型兼容。与 `pullDownRefresh` **非互斥**，四态矩阵如下：
  - 未配置（默认）：`bounces={false}`、`overscrollTopMax={0}`（禁露底）；显式 `scroll={{ bounces: true }}` 可恢复弹性露底；
  - 仅 `pullDownRefresh`：一段阈值（默认 `76px`），`下拉可以刷新` → `松开立即刷新` → 松手停驻 `refreshThreshold` 转圈刷新 → 回缩归零；
  - 仅 `secondFloor`：`thresholds=[secondFloorThreshold]`，未达阈值松手回 `0`，不点亮 Spinner；
  - `pullDownRefresh` + `secondFloor`：两段阈值衔接（`refreshThreshold` 默认 `76px`；顶层先算 `leadingInset` 顶部避让（`safeTop` 只改起点，不改停驻高度；`triggerSnap = leadingInset + refreshThreshold` 为手势触发点，`refreshSnap` 为停驻点，`effectiveSecondFloorThreshold = max(threshold, max(triggerSnap, refreshSnap) + 48)` 保留最小间距，`previewStart` 不小于 `leadingInset`；二楼预览起点约 `4%` 视口高、暗示段结束约 `22%` 视口高、默认二楼阈值约 `27%` 视口高，上推关闭 `80px`）；`dy > previewStart` 起二楼预览内容在满宽同色底板 `<MotionScroll backdrop>` 内骑于波浪平肩线以上，暗示段（`4% → 22%`）`opacity: 0 → 9%`、`scale(1)`（默认满宽不缩放；消费端显式配 `preview.minScale < 1` 时从该比例缓入 `t²` 放大至 `maxScale`），主显段（`22%` 至阈值）`opacity` 有理缓出 `9% → 100%`（`transform-origin: center top`），刷新转圈与回缩期彻底屏蔽二楼预览；达二楼阈值直切细双下尖角（与引导共用 `14px`/`2px` 图标，变色逻辑不变）、回拉立即切回满圆；松手展开为 `opacity: 1; scale(1)`、实底并停驻让位高度（`full` 展开高度按可见区适配：`hideNavBar: false` 为视口 − 顶部区高度、`true` 为整视口（无导航栏 / 无顶部区时顶边 `0`、高度即视口高，真全屏），`panel` 按 `height` 750 稿 rpx 数字或 CSS 长度串折算；默认 `520rpx`），`backdropInteractive` 放行二楼点击与滚动，波浪层随轨道滑出视口后再复位；关闭支持底部水平居中悬浮关闭按钮（`showCloseButton` 默认 `true`，`closeText` 用 2xs 号字）、`content(state).close()`、`panel` 模式点击下方一楼遮罩；二楼内层滚动区、`panel` 模式一楼遮罩均可上滑 `>= closeThreshold` 关闭（内层内容未发生滚动时生效）；`onOpen({ close })` 支持展开后跳独立页并主动收起；`pullDownRefresh.haptic` 默认 `true`（跨刷新满圆轻震一次），`secondFloor.haptic` 默认 `false`（跨二楼阈值上行边沿轻震一次），两枚哨兵独立、下行复位，关闭按钮永不震动。`full` 与 `panel` 二楼内均包禁弹性内层 `<ScrollView bounces={false}>`。全量槽位：`preview` 控制预览起点 / 暗示段终点 / 三档透明度与缩放区间（默认 `minScale: 1` 拉开即满宽，需要放大效果可自行配置如 `0.74`；`guideOpacity` 控制引导态透明度）；`panelRadius` number 按 750 稿 rpx（`0` 为直角并同步跳过 `.mptk-kit-second-floor__panel-corners` 补底遮挡条）；`panelCornerBackground` / `background` / `backdropBackground` / `waveColor` 解耦配色（纯色、渐变或明暗双色；`panelCornerBackground` 未传回落 `waveColor`，`waveColor` 未传回落 `pullDownRefresh.waveColor` 再回落 `--mptk-surface-base`）；`indicator` 可给节点或 `(state) => ReactNode`，配合 `indicatorOffsetY` / `indicatorColor` / `indicatorActiveColor` / `indicatorStartOffset` / `indicatorFadeRange`；`switchRange > 0` 时圆环与箭头在 `[threshold - switchRange, threshold]` 内线性交叉过渡；`damping` 按已启用能力解析（纯二楼只读 `secondFloor.damping` 链，不回落 `pullDownRefresh.damping`；两者同时启用时页面显式覆盖优先）；`closeButton` 支持布尔开关或 `{ render, iconSize, bottom, text }`（保留 `showCloseButton` / `closeText` 兼容，布尔值只控制显隐、不丢弃下层对象字段，自定义 `render` 接管内容且默认关闭事件不叠加）；`transition: { durationMs, easing, waveFlattenMs }` 驱动开合与波浪压平时序；`onStateChange(state)` 仅在 `status` 相位切换时回调；`guide` 的通用字段可由 `withSecondFloor` / `runtime.kitPage.secondFloor.guide` 预置，页面级 `id` 或 `handle` 叠加合并。三层字段级合并（页面 props > `withSecondFloor` 策略 > `runtime.kitPage.secondFloor` > 硬编码兜底），`threshold` 默认 `null` 按视口动态推导。

### 二楼入口引导（`secondFloor.guide`）

`secondFloor.guide` 是可选的一次性水滴预览引导：不传（默认 `undefined`）完全关闭，零渲染、零频控读写。类型从 `mp-taro-kit/kit-page` 导出（定义位于独立类型文件，仅类型导出，不增加运行时具名出口）：`KitPageSecondFloorGuideOptions`（`handle` 或非空 `id` 二选一联合类型，扩展 `FrequencyHooks` 的 `shouldShow` / `onShown` / `onComplete` / `onSkip`）与 `KitPageSecondFloorGuideInterruptReason = 'touch' | 'scroll' | 'open' | 'hide' | 'unmount'`。

| 字段 | 默认 | 说明 |
|---|---|---|
| `id` | — | 频控唯一标识；与 `handle` 二选一。运行时 `id` 为空且未传 `handle` 会 `console.warn` 并静默跳过引导，不抛错阻断页面渲染 |
| `rule` | 频控库默认 | `FrequencyRule`，如 `maxCount` / `cooldown` / `windowLimit`；`rule: { scope: 'always' }` 可每次进入页面播放 |
| `store` | 频控库默认本地存储 | `FrequencyStore` 自定义存储适配器 |
| `handle` | — | `createFrequency().of(key)` 句柄；与 `id` 二选一，传入时仅透传钩子，不再使用内联 `id` / `rule` / `store` |
| `delayMs` | `300` | 进页首帧可见后的延迟触发时间（ms）；非法数值（负数 / `NaN` / `Infinity`）回退 `300` |
| `offset` | `'33%'` | 露出高度：number 按 px，string 支持 rpx / px / 百分比（按滚动视口高度）；非法回退 `'33%'`（约 1/3 屏高） |
| `duration` | `2000` | 露出停留时长（ms）；非法回退 `2000`；到期后按 `secondFloor.transition.durationMs`（默认 `320ms`）收回 |
| `indicator` | 不传 | 反转波浪波腹内底部小灰标：不传渲染默认极简细双下尖角（纯 CSS `14px`/`2px` + `var(--mptk-fg-3)`，无字体包依赖）；`false` 隐藏；传 `ReactNode` 自定义并替换默认尖角（不叠加） |
| `stopOnOpen` | `true` | 用户真正拉进二楼触发 `onOpen` 时是否自动 `markCompleted`；默认 `true` 时无论本次引导是否已经播放过都调用一次 `markCompleted`（单页去重）并取消引导；`false` 不 `markCompleted`，按中断处理 |
| `onInterrupt` | 不传 | `(reason: KitPageSecondFloorGuideInterruptReason) => void`；引导在 `delay` 后真正展开 / 收回期间被 `touch` / `scroll` / `open` / `hide` 打断时回调；`unmount` 仅清理定时器，不回调 |

行为与视觉：

- 严格时序：首帧可见 → 等 `delayMs` → 期间滚动 / 主动下拉 / 刷新 / 展开 / 隐藏则放弃且不计次 → `frequency.check` → 允许且未被打断 → 真正开始露出时调用 `markShown`（每次播放只调一次）→ 到达 `duration` 后 `activeSnap` 归 `0` 播放收回动画，收回持续 `secondFloor.transition.durationMs`（默认 `320ms`）后恢复空闲；频控不允许时静默不播放。
- 复用 `<MotionScroll>` 的 `activeSnap` / `snapDuration` 露出，独立于 `twoLevelPhase === 'open'`：不触发 `onOpen`、不触发 `hideNavBar`、不显示关闭按钮、不调 `markCompleted`。`SecondFloorLayer` 区分 `guidePeekActive` 与手动跟手预览态：引导 peek 锁定 `opacity: 0.6`、`transform: scale(1)` 完整宽度/尺寸展示二楼；手动跟手下拉（`rawDy > 0`）仍沿用既有微缩 / 淡入曲线。
- 底部波浪与小灰标：引导 peek 直接复用 `<MotionScroll leading>` 的 `ElasticWaveIndicator`（`.mptk-wave__svg--inverted`，与手动下拉完全一致的 7 控制点贝塞尔弧线及 `--mptk-surface-base` 一楼同色底），不再使用独立遮罩；默认极简细双下尖角（`14px`、`2px` 描边、`var(--mptk-fg-3)`）居中落于波腹槽内，不遮挡二楼文字内容，并在 `guideVisual` 关闭时同帧消失。
- 手势与防冲突：只在真正发生滚动 / 下拉手势时通过 `<MotionScroll>` 的 `onMove`（`dy > 0`）/ `onScroll` 处理，页面壳 / stage 不再挂外层 `onTouchStart` 监听，轻点普通按钮不会误废引导。滚动 / 主动下拉打断立即将引导 `snap` 设为 `null` 并回调 `onInterrupt('scroll' | 'touch')`；若正处于收回阶段，用户真实下拉（`dy > 0`）会先清掉收回定时器并立即将 `guideActiveSnap` 归 `null`，控制权完全交还手指，不会继续压 `activeSnap = 0`。下拉刷新中、`twoLevelPhase !== 'idle'`、页面隐藏 / 卸载时不启动；`useDidHide` 在 `delay` 阶段直接放弃且不计次，在展开 / 收回期间取消并回调 `onInterrupt('hide')`；unmount 清理全部 timer 且不回调。
- 页面进入与重播：挂载周期内 `armGuide()` 只执行一次（首帧 / 首次 `useDidShow` 不重复触发），引导周期结束后从其他页返回再次触发 `useDidShow` 才重新 arm；是否真正播放仍由频控决定（默认 `maxCount=1` 仅首次，`rule: { scope: 'always' }` 每次进入都播放）。
- 频控钩子（`shouldShow` / `onShown` / `onComplete` / `onSkip`）原样透传；频控抛错统一 `console.warn` 并跳过本次引导。引导状态机、定时器与频控接线全部收敛在独立 hook（`use-second-floor-guide.ts`）中。

### 浮层隔离与兼容路径

内置滚动壳始终渲染恒定存在的 `overlay` 槽（在滚动区外），供 `TabBarMenu`、页面内弹窗使用；浮层只在槽内开合，不会与原生 `scroll-view` 同级增删导致 `scrollTop` 归零。不记坐标、不切 `scroll-y`、不写受控 `scrollTop`（详见 [遮罩与浮层底座](overlay.md)）。回顶位置只读喂入；内置滚动壳通过递增 `scrollToTopToken` 触发 `<MotionScroll>` 滚动到顶（`scrollDuration` 取 `duration`）：原生组件内优先取 `#mptk-scroll-view` 节点调 `scrollTo({ top: 0, animated: true, duration })`（`duration <= 0` 时 `animated: false`），与 `scroll={false}` 兼容路径和右下角 `BackToTop` 用同一条节点命令、同一动画；拿不到节点时降级为两 tick 写 `scroll-top` 属性（动画期间不抢先归零滚动 / 渐显状态，由滚动事件驱动）。不逐帧、不碰受控状态。

`scroll={false}` 时保持旧版页面自管布局：不传 `scrollViewId` 时 `KitPage` 认领直接 children 里的第一个 `<ScrollView>`（数组会摊平；包在 `<Fragment>` 或自定义组件里的看不到），自动补上 `id`（自己写了就尊重）、`enhanced: true`（`ScrollViewContext.scrollTo` 只认增强模式）与只读 `onScroll` 包装（保留消费方自己的 `onScroll`）。找不到就静默无效：按钮还在、点了没反应，不报错也不隐藏；滚动区包在自定义组件里时才传 `scrollViewId` 走显式路径，消费方自行保证 id、`enhanced` 与 `onScroll`。

`useKitPageScroll()` 保留给需要自己拿滚动位置的场景（如自定义浮动列）：必须在 `<KitPage>` 内调用，否则当场抛错；取到的是同一个只读回执。主路径不需要调它。

`navBar` 的类型是 `KitPageNavBarProps`，即 `NavBarProps` 去掉 `statusBarHeight` 与 `menuButton`——这两项由 `createKitApp` 注入的安全区真值补齐，调用方只给标题、`titleIcon`、`backIcon`、`onBack`、`home` / `homeIcon` 等自己的内容，或传 `preset` 引用 `withNavBar({ presets })` 注册的命名档案并局部覆盖。不传（默认）或传 `false` 都不渲染导航栏，全屏页与仍用原生导航栏的页什么都不用处理；特殊场景仍可直接用 `mp-taro-kit/nav-bar` 独立出口。左侧按钮与回首页的判定见[导航栏左侧按钮与回首页](#导航栏左侧按钮与回首页)，完整 `NavBar` 参数与档案 / 滚动渐显规则见 [NavBar API](nav-bar.md)；透传内容不在两处重复。

导航栏滚动渐显（`navBar.scrollFade` / `navBar.immersed`）只在 `KitPage` 内置滚动壳下生效：`KitPage` 把 `start` / `end` 按 `resolveLengthPx`（750 稿数字 / `'Npx'` / `'Nrpx'`）或视口高百分比折算为逻辑 px，交给 `<MotionScroll>` 的 `headerOverlay` + `headerFade*` 原生通道；导航栏拆成 `headerBase`（透明初始态）与 `headerScrolled`（滚动态）两个具名槽并传 `managedBg`，两层都透明、不画自身底线，背景与 `borderBottom` 统一由原生 `#mptk-header-bg` 承担（未传 `background` 走 `var(--mptk-surface-1)`、`borderBottom` 走 `var(--mptk-border)`，不硬编码明暗色）；原生 `header-fade-box` 只包导航栏三层，页面自绘 `header` 仍独立挂在其下方正常文档流，互不叠压。`mode: 'overlay'` 首屏 base 层默认不显标题，由 scrolled 层随背景渐显 `title`；若首屏 base 层最终无可见内容（无标题/槽位/返回键，仅透明层占位），下拉刷新几何按无栏 custom 页走 `safeTop`（只避让状态栏），不按导航栏高度让位。`scroll={false}` 时传 `immersed` / `scrollFade` 开发期告警且不生效。`onScrollStateChange(scrolled)` 仅在跨越 `end` 阈值边沿翻转时触发一次（含程序回顶与运行期改阈值后的状态同步）；库不默认调用 `wx.setNavigationBarColor`，状态栏前景色由业务回调决定。

导航栏双击回顶默认开启：自定义导航栏页由 `NavBar` 接管双击（间隔 `< 300ms`，WebView 与 Skyline 共用同一份 JS 点击逻辑），只有内置返回 / 首页键不参与并重置计时；`left` / `center` / `right` 自定义槽位容器与标题区都不整块阻断，空白区域均可双击回顶（槽内按钮可用 `NavBarSlotContext.suppressBackToTopTap` 排除）；`KitPage` 自动注入回顶动作（与右下角浮动回顶同一 `duration`），页面显式传 `navBar.onBackToTop` 时优先。无 `navBar` 的页没有可双击的导航栏，不生效，请用右下角 `backToTop` 按钮或自行实现；`navigationStyle: 'default'` 原生导航栏页沿用 `scroll-view` 的 `enable-back-to-top`（仅 WebView 平台能力，Skyline 不支持，不在回顶承诺范围内）。页面级 `enableBackToTop={false}` 关闭导航栏回顶（`navBar.enableBackToTop` 优先），不影响右下角 `backToTop` 按钮；`scroll={false}` 兼容路径自动认领的 `ScrollView` 会注入 `enableBackToTop`，显式传 `scrollViewId` 时不注入，需自行给目标 `ScrollView` 配 `enableBackToTop`。

| prop | 默认 | 说明 |
|---|---|---|
| `scroll` | `runtime.kitPage.scroll`（6.x 库默认 `false`） | `false` 关闭内置滚动壳；`true` 用默认；对象覆盖 `lowerThreshold` / `showScrollbar` / `safeAreaBottom` / `bounces` |
| `onReachBottom` | 不传 | 内置滚动区触底回调（转发 `onScrollToLower`），不用 Taro `useReachBottom` |
| `pullDownRefresh` | 不传 | 下拉刷新配置 `{ onRefresh, style?, indicator?, threshold?, maxDistance?, maxOverscroll?, backgroundHeight?, safeTop?, damping?, offsetY?, haptic?, backdropBackground?, background?, waveColor?, wave?, ring?, transition?, onStateChange? }`；三层字段级合并（页面 > `withPullDownRefresh` > `runtime.kitPage.pullDownRefresh`），`haptic` 默认 `true`，可与 `secondFloor` 组合 |
| `secondFloor` | 不传 | 下拉二楼配置（`<MotionScroll>` 统一状态流，Skyline / WebView 一致）；支持 `full` / `panel`、`hideNavBar`、`haptic`、`preview` / `panelRadius` / 背景与配色 / 指示器 / `closeButton` / `transition`、`onStateChange`、`onOpen({ close })` 与 `guide`；三层字段级合并（页面 > `withSecondFloor` > `runtime.kitPage.secondFloor`） |
| `header` | 不传 | 滚动区上方的固定自绘头槽；跟内容滚的头放 children |
| `overlay` | 不传 | 滚动区外的恒定浮层槽，开合不重建原生 `scroll-view` |
| `backToTop` | `true` | 默认回顶按钮；`backToTop={false}` 是关它的主口径 |
| `enableBackToTop` | `true` | 导航栏双击回顶开关：自定义导航栏走 `NavBar` 双击（`<300ms`，WebView / Skyline 同一 JS 逻辑），`navBar.enableBackToTop` 优先；不影响右下角 `backToTop` 按钮；原生导航栏的 `enable-back-to-top` 仅 WebView 平台能力，不在承诺范围 |
| `scrollViewId` | 不传 | 仅 `scroll={false}` 兼容路径：不传 = 自动认领第一个 ScrollView；传了 = 按 id 查节点的显式路径 |
| `visibilityHeight` | `300` | 回顶按钮显隐阈值 |
| `duration` | `450` | 回顶时长；`0` 走 `animated:false` 瞬间回顶；动画时长仅 iOS 生效（安卓平台限制） |
| `actions` | `[]` | 业务追加的右侧按钮（如设置入口），id 不可为保留字 `backToTop` |
| `hideActions` | `[]` | 按 id 屏蔽业务项；默认回顶用 `backToTop={false}` 关 |
| `position` | `bottom-right` | 浮动列位置档 |
| `navBar` | 不传 | 自定义导航栏配置；不传或 `false` 不渲染，几何取注入的安全区真值 |
| `loadingBottomOffset` | 不传 | 内置等待角标底部额外上移量，750 稿数值即 rpx（如 `120` 对齐 120rpx 自定义 tabBar），calc 叠加在安全区 / 默认间距之上；不传回落全局 `runtime.loading.bottomOffset`，显式 `0` 覆盖全局为 0；只影响本页默认角标 |
| `toastBottomOffset` | 不传 | 底部 Toast 额外上移量，750 稿数值即 rpx（如 `160` 越过加高的自定义 tabBar），calc 叠加在安全区 / edgeInset 基线之上；不传回落全局 `runtime.toast.bottomOffset`，显式 `0` 覆盖全局为 0；只影响本页 `position="bottom"` 的 Toast |

内置等待角标（`runtime.loading.defaultUi` 开启时）默认贴左下角安全区 / 间距，被自定义 tabBar 遮挡时：全局在 `kit.config.mjs` 配 `runtime.loading.bottomOffset`（所有页面生效），单页用本 prop 覆盖。偏移是在当前 bottom 基线上做 calc 叠加而非替代基线，且只影响默认角标；配置键的校验与生成口径见[统一配置](config.md)。

底部 Toast（`position="bottom"`，默认位置）被自定义 tabBar 遮挡时同理：全局配 `runtime.toast.bottomOffset`，单页用 `toastBottomOffset` 覆盖（`undefined` 回落、显式 `0` 覆盖）。偏移只改底部 Toast 层的 `padding-bottom`，不影响 top / center Toast、Toast 状态与计时；配置口径见[统一配置](config.md)与 [Toast](toast.md)。

## 导航栏左侧按钮与回首页

左侧按钮由 `NavBar` 自己判断，`KitPage` 只透传配置。独立引 `NavBar` 也是同一套行为：全局默认仍来自 `withNavBar`（直接 `platform.configure` 的宿主自己调 `setNavBarHomePolicy`），页面级 props 直接传。页面与全局都没配时，`app.createKitApp` 仍会在装配时注入 app 配置读取器，解析阶段懒读 `entryPagePath ?? pages[0]`；不传 `withNavBar` 也能拿到注册首页。策略是 app 级单槽，`withNavBar` 每次调用整体替换，不传即清空回默认懒读，不叠加。

| 页面栈 | 本页身份 | 左侧 |
|---|---|---|
| 深度 > 1 | 任意 | 返回键（默认 `router.back()`，传 `onBack` 覆盖） |
| 深度 = 1 | 解析出的首页目标 / tabBar 页 / `isRoot` 返回 `true` | 不渲染 |
| 深度 = 1 | 有可回目标 | 首页键 |
| 深度 = 1 | 无可回目标（没配全局、也读不到注册首页） | 不渲染 |

回首页目标按「本页 `resolveHome` / `home` → 全局 `resolveHome` / `home` → 注册首页」逐页解析，不读页面栈、不存跨页状态；哪一级算出的目标等于本页就跳过、继续下一级。左键判定每次渲染重算，并在页面重新显示时再算一次：被压在栈下的页在隐藏期间重渲染不会留下过期的返回键。`home` / `resolveHome` 既接受路径字符串，也接受 `{ path, params }`；`params` 原样交给 `router.reLaunch` 拼查询串，库不解析业务含义。注册首页取 app 配置的 `entryPagePath ?? pages[0]`，tabBar 清单取 `tabBar.list`，解析时经 `app.createKitApp` 注入的 app 配置读取器懒读；取不到时按无目标降级，不抛错。默认动作是 `router.reLaunch(目标)`，tab 与非 tab 页都成立，要换跳转方式用 `onHome`。

全局默认在 app 入口配一次，页面级同名键优先：

```tsx
import app, { withNavBar } from 'mp-taro-kit/app'
import router from 'mp-taro-kit/router'
import { Icon } from 'mp-taro-kit/icon'
import { KitPage } from 'mp-taro-kit/kit-page'

app.createKitApp(App, {
  navBar: withNavBar({
      home: '/pages/home/index',
      // 以下都是逃生口，不写就按默认
      resolveHome: (route) => route.startsWith('pages/game/') ? '/pages/game/index' : undefined,
      // 首页是 tabBar 页时改用 switchTab（参数经底座信道送达目标页）
      onHome: ({ target }) => { void router.switchTab(target.path, target.params) },
      isRoot: (route) => route === 'pages/splash/index' ? true : undefined,
      homeIcon: <Icon name="common.base:home" />,
    }),
})

<KitPage navBar={{ title: '游戏详情', home: '/pages/game/index' }} />
```

`isRoot` / `resolveHome` 的 `undefined` / `null` / `false` 语义、`showBack` 三态、`onBack` / `homeIcon` 的参数口径统一见 [NavBar API](nav-bar.md)；本页只用上面的判定表说明它们如何影响左键。默认首页图标 `common.base:home` 的字体声明随 `nav-bar` 出口带入，字体文件在图标真正渲染时才下载。

## 登录与 401

登录 UI 不进核心库：库不提供登录弹窗，也不导出 `setLoginDialog` / `requireLogin` 这类调度协议。

- 登录界面用 `mp-taro-kit/popup` / `mp-taro-kit/content-popup` 自建，放在自己的页面或浮层容器里。
- 登录态失效（401）由 `http.createHttp` 的 `auth` 处理：不可重发的通道首轮即失效、重取 token 失败、重取后重发仍失效都落成 `Result` 的 `error.kind === 'auth'`（`onError` 钩子里拿到的仍是 `HttpError`），业务按 `error.kind` 跳登录页即可，见[请求能力](http.md)。
- 页面级权限用 `mp-taro-kit/router` 的守卫拦，见[路由操作](router.md)。

## 按场景接入示例

下面四例覆盖「新项目怎么接、某页怎么用、某页怎么关、登录与权限写哪」。`mp-taro-kit/toast` / `mp-taro-kit/dialog` 出口自带命令宿主样式（含 Toast 卡片依赖），`KitPage` 另带浮动列样式，命令 API 本身不必再引 style。

### 例一：新项目 app 入口（全局只写一次）

```tsx
// app.tsx
import app from 'mp-taro-kit/app'

function App({ children }) { return <>{children}</> }

export default app.createKitApp(App, {
  theme: { mode: 'auto' },
})
```

这里配的是**全站共用**的东西：统一配置自动注入、平台 faces 走 Taro 默认实现、安全区、主题、命令宿主。请求超时 / 默认头等默认值改 `kit.config.mjs` 的 `runtime.request`，不在这里重复。以后要加全局能力（比如新命令宿主），改这一处，不用碰任何页面。

### 例二：index 页直接用（默认回顶，什么都不用配）

```tsx
// pages/index/index.tsx
import { View } from '@tarojs/components'
import { KitPage } from 'mp-taro-kit/kit-page'

export default function IndexPage() {
  return (
    <KitPage>
      <View>首页内容……</View>
    </KitPage>
  )
}
```

宿主 `kit.config.mjs` 配一次 `runtime.kitPage.scroll: true` 后，包一层 `KitPage` 就自动有滚动区与右下回顶；滚过 300px 才出现，点它回顶。不用写 `ScrollView`、id、`enhanced`、`onScroll`，也不用引样式。未开启全局内置滚动的宿主仍按旧写法在 children 里放 `<ScrollView scrollY>`。

### 例三：某页加自己的浮动按钮 + 关掉默认回顶

```tsx
// pages/settings/index.tsx
import { View } from '@tarojs/components'
import { KitPage } from 'mp-taro-kit/kit-page'
import dialog from 'mp-taro-kit/dialog'

export default function SettingsPage() {
  return (
    <KitPage
      backToTop={false}
      actions={[
        {
          id: 'help',
          icon: 'common.base:bangzhu',
          onClick: () => void dialog.alert('帮助中心'),
        },
      ]}
    >
      <View>设置内容……</View>
    </KitPage>
  )
}
```

`backToTop={false}` 关掉默认回顶；`actions` 加自己的按钮（如帮助入口），id 不能叫保留字 `backToTop`。关掉默认回顶只隐藏回顶按钮：内置滚动下 `onScroll` 仍由 `KitPage` 自己绑；`scroll={false}` 兼容路径下没传 `scrollViewId` 时也仍会注入 `onScroll`，需要自己读滚动位置的列用 `useKitPageScroll()` 绑。

### 滚动区包在自定义组件里怎么办

仅 `scroll={false}` 的兼容路径下，`KitPage` 只认直接 children。如果滚动区藏在你自己的组件内部，它看不到，这时才走显式路径：

```tsx
<KitPage scroll={false} scrollViewId="content-scroll">
  <MyContentShell />{/* 内部有 <ScrollView id="content-scroll" enhanced onScroll={...} /> */}
</KitPage>
```

显式路径下 id、`enhanced`、`onScroll` 都由你负责；传了 `scrollViewId` 就不会触发自动注入。

### 例四：登录与权限写哪

登录界面用 `content-popup` 自建，401 交给 `createHttp` 的 `auth`，页面权限交给路由守卫：

```tsx
// 任意业务页：自建登录浮层
import { ContentPopup } from 'mp-taro-kit/content-popup'

<ContentPopup
  open={loginOpen}
  title="登录"
  actions={[{ text: '微信登录', onClick: () => login() }]}
  onClose={() => setLoginOpen(false)}
/>
```

`login()` 里自己调 `Taro.login` / 业务登录接口，成功后再关闭浮层。库不调度登录 Promise，也不提供登录窗注册口；`Result` 的 `error.kind === 'auth'` 时由业务把 `loginOpen` 打开。

## 更新日志

- 2026-11-20 19:34:39：新建应用级接入文档：createKitApp 一条接入、三件按需宿主、KitPage 页面壳、登录窗注册口
- 2026-11-20 19:44:02：补样式自带契约：KitPage 浮动列定位样式随 app 出口带入，消费方不必单独引
- 2026-11-20 19:54:32：补按场景接入示例：新项目 app 入口、index 页默认用法、某页关回顶加自定义按钮、登录窗写哪
- 2026-11-20：回顶免配置——不传 `scrollViewId` 时自动认领 children 里第一个 ScrollView 并注入 id / enhanced / onScroll；找不到静默无效；显式 id 仍走原路径
- 2026-11-20 20:51:14：澄清自动认领只认直接子节点，Fragment 不摊平
- 2026-11-20 23:25:59：configureSafeArea 注入补底部横条真值 screenHeight - safeArea.bottom
- 2026-11-21：KitPage 提供 ScrollKeeperContext，锁滚动浮层关闭后恢复原滚动位置
- 2026-11-21：移除 ScrollKeeperContext，改订阅全局滚动锁并注入 `scrollY={!locked}`
- 2026-11-22：滚动锁方案实测无效，全部撤销；KitPage 不介入滚动位置，改由页面结构保证（滚动区稳定 key + 浮层恒定隔离容器）
- 2026-11-25 11:12:26：宿主改为按需显式配置：createKitApp 的 hosts 默认空，三件 Host 由调用方显式 import；命令 API 拆 ui/commands/{toast,dialog,loading} 精确子入口；KitPage 浮动列样式下沉到自身并加 app/kit-page 出口；示例同步
- 2026-11-25 11:56:20：DialogHost 改用 ContentPopup 底座
- 2026-11-25 14:48:15：补四件命令宿主共用 fixed 全屏层的契约，说明拆分时漏定位会让命令弹层不进页面视口
- 2026-11-25 14:49:52：补 WXSS 丢弃通配符选择器的限制，命中选择器改按子节点类名逐条列出
- 2026-11-25 14:55:54：命令宿主改由 KitPage 在每页页面树渲染，createKitApp 只登记注册表
- 2026-11-26：删除旧 ToastHost、Toast 组件/命令/队列/配置键，命令宿主一度收缩为 Dialog / Loading
- 2026-11-26：Toast 在独立 lifecycle 上重建，命令宿主恢复为 Toast / Dialog / Loading 三件；宿主归属用 scope 交接，命令 API 补 `.../toast` 子入口
- 2026-11-25 15:15:13：命令载荷按发起页 route 归属，避免 Taro 保留的旧页宿主抢走当前页对话框
- 2026-11-25 15:31:08：命令归属改由 app 层注入 Taro 页面栈读取器，载荷记录页面实例 id，不再依赖渲染写入的全局 route
- 2026-11-26 09:10:27：当前页身份只读 `getCurrentPages()` 栈顶，不再优先取 `getCurrentInstance().page`；全局主题更新导致保留页重渲染时，命令不会再归属到旧页
- 2026-11-26 10:43:53：`KitPage` 的宿主身份改为首次渲染时固定；原来每次渲染都从执行上下文取 page，主题更新会让保留页宿主拿到活跃页身份并抢走弹窗。命令弹窗补首帧关闭态进场与退场保留，动画与 Popup 同档
- 2026-11-27 19:01:29：窗口背景按页重刷：createKitApp 登记、KitPage onShow 同步，修自设主题转场闪相反色
- 2026-12-01：三件宿主统一页面身份口径（`host-scope`）：`null` 不登记不认领；`ToastHost` 原来在 `null` 时冒充兜底宿主，会让命令误判「已挂载」而屏幕上什么都没有
- 2026-12-01：页面销毁时宿主回收本页内容：`ToastHost` 补本页 toast 清理（原来只摘挂载计数，常驻条目会被下个页面改挂过去重新出现）；`KitPage` 页面身份重试改为按次数推进（原来写回同一个 `null` 被 React 跳过，实际只重试一次）
- 2026-12-02：重配主题 faces 时即使明暗未变也重跑新的 `onDarkChange`：HMR 换主题色后窗口底色不再停在旧回调画出的颜色
- 2026-12-03 16:10:45：旧口径「9 个平台方法」改为引用 PlatformFaces 单一真源（清单见 platform.md）
- 2026-12-03 16:16:17：修正复核：更新日志不重复写数量
- 2026-12-05：移除命令式全屏界面 `LoadingHost`（声明式 `Loading` 组件保留）；开启入口收敛为 `beginLoading()`（返回 `{ id, close() }`），`showLoading` / `hideLoading` / `openLoading` 删除；界面由消费端订阅 `useLoadingState()` 自绘，页面卸载清句柄的责任移到 `KitPage`；`useLoadingState(pageKey?)` 在 `KitPage` 子树内不传参即按本页读（不再要求宿主手动传 pageKey），子树外仍为全局快照；`createHttp({ loading: true })` 可按请求自动 ±1（默认关）

- 2026-12-06：新增独立开关 `runtime.loading.defaultUi`（跟随计数槽的内置等待 UI：全透明拦截 + 左下角角标 + 点击弹一下，同日下条把动效扩为一次起跳 + 两次回弹，120ms 出现 / 120ms 可取消隐藏）；两开关互不影响
- 2026-12-08：显隐延迟改由 `runtime.loading.showDelay` / `hideDelay` 决定（默认仍为 120/120，口径见[统一配置](config.md)），内置 UI 不再写死单一常量
- 2026-12-06：请求自动计数的默认开关落到网络请求层配置 `runtime.http.loading`（默认 false，只计数不画界面）；`createHttp({ loading })` 与单次请求 `api.get(url, { loading })` 按「单次 > 实例 > 配置」覆盖；`createHttp` 超时按「单次 > 实例 > `runtime.request.timeout`」解析，不再无条件取 10000；两条请求 API 的 header 也统一到同一覆盖链
- 2026-12-06：内置等待 UI 的角标外观可配：`runtime.loading.variant`（Loader 形态 ring / blocks，默认 ring）、`runtime.loading.color`（底衬色，默认中性灰 `#767d87`，图标固定反白）；两项只改外观，与 `defaultUi` 开关相互独立。角标尺寸随形态走（ring `xs` / blocks `xl`），点击动效为一次起跳 + 两次回弹（820ms，动画期间不重放）；三项都是入口注入值，运行期改需宿主自行触发重渲染
- 2026-12-08：角标加底衬（`ring` 正圆 36×36 / `blocks` 横向圆角条 36×24），底色取 `runtime.loading.color`、图标反白，避免裸图标压在页面文字图片上；弹跳类挂到底衬节点，底衬与图标一体跳动。旧「color 给主色」口径作废
- 2026-12-08：用户反馈三块档太大，`blocks` 从 Loader `xl`（36px）缩到 `md`（24px），底衬同步 56×36 → 36×24，两个维度各缩 1/3；`ring` 档不变
- 2026-12-08：用户反馈底衬在明暗两端都过于显眼，底衬改 80% 不透明度（明档变浅、暗档变深），图标仍纯白；`blocks` 圆角从 `sm` 收到 `xs`（4px）
- 2026-12-10 16:03:40：组件出口自动带样式后，同步去掉消费方需显式引 style 的旧说法
- 2026-12-11：出口重划后同步：`KitPage` 改从 `mp-taro-kit/kit-page` 引，命令宿主改从 `mp-taro-kit/toast` / `mp-taro-kit/dialog` 取并各自带样式；删除 `LoginDialogHost` / `setLoginDialog` / `requireLogin` 与兼容组合 `OverlayHost`；登录 UI 改由 `content-popup` 自建、401 交给 `createHttp` 的 `auth`、页面权限交给路由守卫；`useLoadingState` 归 `mp-taro-kit/loading`，宿主身份口径归 `src/utils/host-mounts.ts`
- 2026-12-11：请求级跳过鉴权改用 `auth: false`，不再用 `auth: 'none'`；自管 `Authorization` 头时按该写法
- 2026-12-11：`KitPage` 新增 `navBar` 配置，按整体装配 `NavBar`，几何取安全区注入真值；默认不渲染，独立 `nav-bar` 出口不变
- 2026-12-12 00:41:45：补导航栏回首页策略：左侧按钮判定、两级首页回退与整体接管
- 2026-12-12 02:10:13：回首页目标补 `{ path, params }` 形态；`showBack: true` 在栈深 1 的行为与无配置时的降级写清
- 2026-12-12 02:32:01：左键判定补「页面重新显示时重算」，隐藏页重渲染不再留下过期返回键
- 2026-12-12 02:38:00：组件出口 Taro 运行时直连数量同步为 5 处
- 2026-12-12 02:50:08：`createKitApp` 步骤补导航栏策略注入；左侧按钮与回首页独立成节，不再并入页面壳的滚动说明
- 2026-12-12 02:58:00：`createKitApp` 步骤顺序对齐实现（先登记命令宿主，再注入导航栏策略）
- 2026-12-12 11:13:19：导航参数清单指向 nav-bar.md，透传内容不重复
- 2026-12-12 11:21:12：透传参数口径统一收敛到 nav-bar.md，判定表保留应用级说明
- 2026-12-14：新增应用启动 `startup.init` / `startup.background`；页面侧由 `usePageLifecycle` 把生命周期接在 init 之后
- 2026-12-14 17:23:38：补 createKitApp 启动门步骤并修正 init 失败日志口径
- 2026-12-14 17:47:58：将启动准备改称应用启动，补第三方 app/页面/控件完整示例
- 2026-12-14 21:20:05：补子组件接入示例：只实现生命周期回调，等待页面相位由 hook 接管
- 2026-12-14 21:33:00：修正子组件相位说明：按当前页身份取相位，不依赖 Context / KitPage 包裹；补类型示例
- 2026-12-14 21:34:57：页面身份改走 utils/page-route 注入口，子组件相位订阅不引入 Taro
- 2026-12-14 23:05:11：启动链正文统一写 APP init，避免被读成页面生命周期
- 2026-12-15 09:12:31：补页面卸载契约：相位门 settle 与按登记身份回收表项
- 2026-12-15 11:48:07：createKitApp 补 share 全局默认与分享当前页 URL 读取器，新增分享配置一节
- 2026-12-15 15:22:09：createKitApp 新增 hostConfig，入口配置注入收敛到根选项并修正 theme.json 旧写法
- 2026-12-16：配置重构：createKitApp 自动读取生成配置、移除 hostConfig / faces / core / storage / storagePrefix / themeConfig；`hosts` 改名 `commandHosts`；`theme.onDarkChange` 改名 `onThemeChange`；窗口底色固定同步；主题样式由插件按 kit.config.mjs 的 theme 自动打包
- 2026-12-15 18:02:08：补行为注册步骤、behavior / behaviors 选项与生命周期段落里的业务行为入口
- 2026-12-15 20:15:51：行为选项由 behavior / behaviors 合并为 behaviors 单键，按形状判别
- 2026-12-15 21:40:00：createKitApp 选项收敛：share / navBar / behaviors 收进 `kitPage` 容器（类型 `KitPageDefaults`），顶层不再分散；示例与步骤同步
- 2026-12-15 22:10:00：`kitPage` 增 `onLifecycleStop` 全局停止回调，补步骤 12 与生命周期段落入口，新增[生命周期停止](lifecycle-stop.md)
- 2026-12-16 16:11:32：主题自动注入限定为小程序；补 H5 需宿主自行 import 主题出口
- 2026-12-16 19:20:00：补 `usePageShare`（无页面壳的函数页自接分享回调）与全局默认值的函数形态
- 2026-12-16：页面与组件的生命周期接入改为函数底座：`usePageLifecycle` / `useComponentLifecycle` / `usePageRoute`，行为方法随 hook 返回值给出
- 2026-12-17：页面路由改为 `onLoad` 认领身份时同步固定快照；组件 `onShow` 跟随页面每次显示触发，后挂载组件补一次首次 `onShow`
- 2026-12-17：createKitApp 新增顶层 `http: { instances }` 应用级命名实例表（`getHttp(name)` 按名取、无默认实例），独立配置指纹，配置在 configure 之后、startStartup 之前生效；新增「应用级 http 实例」一节
- 2026-12-17：组件相位 / 路由按 `PageKeyContext` 绑定本页作用域：隐藏页内动态挂载的子组件跟随本页相位与 show、路由读本页快照；无 `<KitPage>` context 仍按栈顶兜底，不新增公共 Provider
- 2026-12-17：补齐 context 兜底口径：只有非空字符串 key 才绑本页作用域，`undefined` / `null` / 空串均按当前栈顶兜底
- 2026-12-17 22:52:12：分享配置段同步点击求值入口与自定义接入说明
- 2026-12-18：HTTP 改为返回 Result 后，登录态失效判断改为 `error.kind === 'auth'`（onError 钩子仍拿 HttpError）
- 2026-12-19 23:47:34：commandHosts 补 ImagePopupHost 与三宿主身份口径、错误提示说明
- 2026-12-20 21:58:00：kitPage 补 behaviorsDefault，页面生命周期补 hide/unload 与 KitPage 自动驱动，行为描述同步调度/覆盖/跳过
- 2026-12-20 22:37:54：补页面生命周期接入边界（KitPage 首帧挂载、usePageLifecycle 顶层先于 KitPage、单套 scope page）；移除 KitPage 首帧身份无效重试，拿不到不重读执行上下文
- 2026-12-21 01:03:09：消费方反馈修正：补生命周期核心边界（晚挂载、提前卸载、重复 hook、隐藏页晚挂、无壳页面组件 onShow 仅挂载补跑一次）、组件相位串行；createKitApp 的 startStartup 移到 hosts/身份/分享/行为/停止/导航装配之后
- 2026-12-21 01:17:12：审查修正：隐藏页晚挂按已有 KitPage 子树归属本页并写清无驱动顶层晚挂不支持；认领后 Context / 命令宿主 / loading / 分享切真实 key；晚挂本次 onShow 不补跑；loading 回收口径统一为页面核心
- 2026-12-21 01:21:56：复核修正：隐藏页晚挂限制写清为任何不在已有 KitPage 子树内的顶层晚挂都不支持（含已有首帧 hook、隐藏后才挂 KitPage）；KitPage 身份统一取 host key
- 2026-12-21 12:00:00：复核修正：隐藏页临时身份不再按栈 route 快照缓存（同路由多实例互不共享），同页多个顶层驱动回到前台 show 时按真实身份合并到同一核心只跑一次页面行为、临时作用域作别名随卸载撤销；startup.init 失败回收无页面归属 loading（空 scope 桶），页面核心仍不误清空桶
- 2026-12-21 17:31:31：`usePageLifecycle` / `useComponentLifecycle` 返回值支持属性赋值写生命周期钩子（与入参写法可混用、属性赋值优先、重新赋值立即生效）；补 behaviors.onLoad 返回 params 补丁与 `usePageParams` 入口说明
- 2026-12-21 21:10:34：修正：behaviors 参数补丁支持 undefined 删除键；usePageParams 无 context 时首帧按栈顶兜底、页面 onLoad 后按本页 key 纠正；usePageLifecycle 返回值引用跨渲染稳定
- 2026-12-21 21:30:51：修正：重复 hook 属性赋值仅首个生效；usePageParams 无 context 首帧保持空对象不读上一页、PageParams 类型同出口导出
- 2026-12-21 21:42:00：文档补充：属性赋值钩子具有粘性，改回入参写法不会自动覆盖，需显式 page.onLoad = undefined（组件同理 comp.onLoad = undefined）回退
- 2026-12-21 22:55:18：behaviors 参数改为直接修改 `ctx.params` 生效、移除 return 补丁；页面 / 组件生命周期钩子统一接收 `ctx = { route, params }`（页面可写、组件只读）；推荐示例改用属性赋值写法；`usePageParams` 跟随后续相位修改更新
- 2026-12-22：`kitPage.share` 收敛为 `{ defaults?, transform? }` 一套配置（移除字段对象 / 函数直接写法）；`defaults` 的 `params` 跨层合并；新增 `transform` 结果后置钩子；导航栏 `onHome` 示例改用带参 `router.switchTab`
- 2026-12-23 11:04:52：KitPage props 新增 loadingBottomOffset：页面级角标底部偏移，未传回落全局 runtime.loading.bottomOffset、显式 0 覆盖全局为 0
- 2026-12-23 12:46:52：createKitApp 改为核心 + 具名 withXxx 统一集成契约，补充 replay 语义与扩展 SOP
- 2026-12-23 13:19:06：装配步骤对齐实际顺序（核心 → 共享槽 → 四相位 → 提交指纹 → 停止回调 → startup），补缺席 cleanup / 跨副本品牌 / 指纹失败重试；导航栏与分享默认行为改述为共享平台槽懒读，不依赖是否传 withXxx；命令与配置写法同步默认对象点用
- 2026-12-23 14:45:03：补充正文剩余旧写法：低层宿主改写 platform.configure
- 2026-12-23 15:36:07：补缺席清理逐个提交语义；修正 ContentPopup 示例去掉不存在的 key 字段
- 2026-12-24 09:56:38：header 合并顺序补 beforeSend 与鉴权头优先级
- 2026-12-24 23:56:43：补 usePageLoad / useVisibleEffect / useVisibleUpdateEffect 的取数时机与可见性门控契约
- 2026-12-25 09:09:34：补组件级可见性 VisibilityProvider / useComponentVisible、signal 生命周期与 usePageLoad 语义区分
- 2026-12-25 10:52:36：补 VisibilityProvider 边界语义、RequestSignal 兜底与 abort 后 reject 处理
- 2026-12-25 17:49:00：commandHosts 补业务自定义命令宿主 createCommandHost 与挂载校验口径
- 2026-12-26 10:48:40：KitPage 新增内置滚动壳、触底、下拉刷新与 header / overlay 槽，scroll={false} 保留兼容路径
- 2026-12-26 11:20:18：第二轮审查修复：Taro Slot 编译原生 refresher 插槽、测量 px 兜底短内容、异常收口与在飞闸门、指示器子树隔离 dy、disableScroll 覆盖子包、scroll={false} 与 maxDistance 告警、缺 dy 保护
- 2026-12-26 11:55:00：第三轮审查修复：安全区改内容容器 padding 计入 min-height、控制器收敛为单一 triggered、刷新 settle 同步复位指示器、补 onWindowResize 重算
- 2026-12-26 12:30:00：第四轮审查修复：isInFlight 门控 abort/restore 与重复 refresh、页面级数值有限正数校验、resize 监听与 header 高度测量解耦
- 2026-12-28 11:36:04：KitPage props 新增 toastBottomOffset：页面级底部 Toast 偏移，未传回落全局 runtime.toast.bottomOffset、显式 0 覆盖，仅影响 bottom 位置
- 2026-12-29：KitPage 内置滚动壳迁入 `<MotionScroll>` 单轨状态流：Skyline / WebView 与 full / panel 统一走 overscroll dy、leading / overlay 槽与 activeSnap；删除旧原生 refresher 属性与 Slot name="refresher"；补淘宝式二楼预览半透明微缩、波浪滑出复位、haptic 默认 false 与居中关闭按钮说明
- 2026-12-29：真机回归修复——二楼改挂 `<MotionScroll backdrop>` 底层，靠一楼与波浪物理遮挡只露出拉出区域；预览从 40% 放大至 90%（展开 100%）、`transform-origin: center top`，展开时 `backdropInteractive` 放行二楼交互，`panel` 点击下方一楼遮罩关闭
- 2026-12-29：阶段 E 视觉与手感精修——满宽同色底板复用 `resolveWaveBgStyle` 消除左右白边与背景跳色；预览层透明并骑波浪平肩线，刷新转圈/回缩期屏蔽二楼；按视口高度推导预览起点与默认二楼阈值、缓入 `t²` 放慢放大增速；新增 `pullDownRefresh.haptic`（默认 `true`）恢复刷新满圆轻震
- 2026-12-30：`secondFloor` 新增 `hideNavBar`（布尔，默认 `false`）顶部固定区联动：`navBar` + `header` 包成同一顶部区挂 `<MotionScroll header>` 槽，开启后展开二楼整条收起并原样倒带；统一开合与收起时长 `320ms` 与 `cubic-bezier(0.22, 0.61, 0.36, 1)`；`KitPageSecondFloorState` 补 `hideNavBar` / `navBarCollapsed` / `topAreaHeight` / `statusBarHeight` / `menuButton`；`full` 展开高度按开关适配可见区，局部 `panel` 遮罩点击关闭二楼
- 2026-12-30：修正二楼预览/阈值文案为实际值（预览起点 `4%`、暗示段结束 `22%`、默认二楼阈值 `27%`；预览 `scale` `0.74 → 1`、`transform-origin: center top`、分段 `opacity` 曲线）
- 2026-12-30 22:14:57：`secondFloor.guide` 第二期 v2 重构与返修：移除 `steps` / `hint` 交互与样式，改为单次水滴预览（默认 `offset: 76` / `duration: 2000`，收回复用 `SECOND_FLOOR_TRANSITION_MS = 320`）；独立类型文件导出 `KitPageSecondFloorGuideOptions`（`handle` / 非空 `id` 联合）与 `KitPageSecondFloorGuideInterruptReason`，独立 hook `use-second-floor-guide.ts` 承担全部状态机；`offset` 默认 76、`indicator` 替换默认细双下箭头；`guidePeekActive` 锁定 `opacity: 1` / `scale(1)` 并启用静态贝塞尔 SVG 水滴底边 `mask-image`；仅在真正滚动 / 下拉时打断且 `snap` 立即归 `null`、收回期真实下拉清定时器交还控制权；`stopOnOpen` 默认无论是否已播均 `markCompleted`（单页去重）；空 `id` 无 `handle` 改为 `console.warn` 静默跳过；首帧挂载周期只 arm 一次，后续 `useDidShow` 重进重新按频控判定；demo 收敛为单一「引导提示」滑块（关闭/开启，默认开启）并按默认配置接入
- 2026-12-31：返修：`indicator=false` 隐藏默认双下尖角、纯二楼 `damping` 不再被刷新默认遮蔽、`closeButton` 布尔/对象分层合并、`guide.handle` 剔除 `rule`/`id`/`store`、背景校验拒绝双层嵌套对象；`SecondFloorStateChangeState` 更名 `SecondFloorStateSnapshot`；收敛重复长度解析与策略合并工具
- 2026-12-31：开放下拉刷新与二楼全量配置槽位：`withSecondFloor` 应用级策略与 `secondFloor` 三层字段级合并，新增背景 / 渐变、阻尼、偏移、震动、波浪、圆环、预览曲线、圆角与补底、配色、指示器、关闭按钮、时序、`onStateChange` 与引导预置；`secondFloor.threshold` 默认改为 `null`（按视口动态推导，显式数值优先）；修复垂直渐变只取末色（现输出 `linear-gradient(180deg, ...)`）

- 2026-12-31：`withNavBar` 支持 `presets` 命名档案；`KitPage navBar` 支持 `preset` 局部覆盖、开放槽位与 `immersed` / `scrollFade` 滚动渐显（分层槽位 + `onScrollStateChange`）；返修：托管背景/底线走主题 CSS 变量、`overlay` 首屏隐藏默认标题、`header` 与渐显层分离布局、程序回顶/改阈值刷新渐显状态
- 2026-12-31：下拉刷新治本修复（任务 20261231-0937-2bfc）——引入 `leadingSafeTop` / `effectiveRefreshSnap` 几何真源与 `navigationStyle` 构建期元数据注入（custom 状态栏让位、default 归零、headerOverlay 取顶部区）；`maxDistance` 恢复只约束指示器绘制，新增 `maxOverscroll` 自动推导（纯刷新默认 `max(leadingSafeTop + maxDistance, 32% 视口高)` 不再锁死 90px）与超阈值双曲线橡胶阻尼 `softMax`（core / Worklet / TS 同公式，回拉单调归零）；统一 `#mptk-backdrop` 单一底色画布（删除 `1600px` `.mptk-wave__bleed` 与 `mask-image` 双层路径，单层反转实色 SVG 波浪），纵向渐变按 `effectiveRefreshSnap` / `backgroundHeight` 设 `background-size` 并以末色兜底，默认色收口到语义 token（无 `#e9ecf1` 撞色）；`PullDownRefreshIndicatorState` 补只读 `insetTop` / `rawDy`；无导航栏 + 二楼下拉让出 `statusBarHeight`、`effectiveSecondFloorThreshold` 保留 `+48` 间距、`previewStart` 不小于 `leadingSafeTop`、`full` 展开仍真全屏
- 2027-01-01：无导航栏自定义页下拉几何治本解耦（任务 20270101-1251-6fe9）——新增 `pullDownRefresh.safeTop`（`'auto'` / `'status-bar'` / `'none'` / 显式 px，三层字段级合并）；`'auto'` 默认避让状态栏且把默认圆环的刷新停驻区收紧到 `ring.size + 16`，触发点（`triggerSnap = leadingInset + threshold`）与停驻点（`refreshSnap`）解耦，大 `threshold` 不再放大停驻白区；圆环进度改按触发阈值画满（不再与槽高混算），槽高魔法数 `56` 收口为 `PULL_REFRESH_MIN_REST_HEIGHT` 单一常量；二楼阈值保底、预览起点、越界上限与阻尼边界统一改由 `resolvePullLeadingGeometry` 纯函数给出，各旧口径（native / 非沉浸 NavBar / 沉浸遮罩 / 自定义指示器）严格不变
- 2026-12-31：二期治本——默认 `maxOverscroll` 改为 `effectiveRefreshSnap + max(round(视口高 × 0.45), 320)`（与 `maxDistance` 解耦，手感更轻）；新增 `pullDownRefresh.waveColor`，`background` 只管露出区底板、`waveColor` 只管波浪唇边与 `panel` 二楼下两角（`secondFloor.waveColor` > `pullDownRefresh.waveColor` > `--mptk-surface-base`），砍掉 `background ?? backdropBackground` 与渐变末色覆盖唇边的隐式耦合
- 2026-12-31 23:35:24：内置滚动壳补 scroll.mode custom 契约：去掉内容包裹层、stageHeight 拆分、安全区告警与引导点击挂载位置
- 2027-01-01：`scroll.mode: 'custom'` 拆出首帧定型原生外壳 `mptk-motion-scroll-custom` / `mptk-motion-scroll-custom-fallback`（与 `mptk-motion-scroll` 共享 `motion-scroll-definition.js` / `motion-core.js`），React 按 `scrollMode` 与 Worklet 能力直选标签，消除挂载后切分支丢 slot 的灰屏；`backdropInteractive` 下 `#mptk-surface-track` 整层穿透，修复二楼关闭按钮点击被残留 padding 条带吞掉的问题
- 2027-01-01：导航栏双击回顶（任务 20270101-1251-6fe9）——自定义导航栏由 `NavBar` 接管 `<300ms` 双击（内置返回 / 首页键与自定义槽位不参与并重置计时，`scrollFade` 双层共享计时），`KitPage` 自动注入回顶动作并新增页面级 `enableBackToTop`（`navBar.enableBackToTop` 优先、不影响右下角 `backToTop`）；原生导航栏页走 `<MotionScroll>` 新增的 `enableBackToTop` → `scroll-view` `enable-back-to-top`（WebView 平台限制；无栏 custom 页与显式 `scrollViewId` 边界已写明）
- 2027-01-02：下拉几何按首屏顶部实际可见性判定——传了 `navBar` / `scrollFade` 但首屏透明层无可见内容（如仅 `scrolled*` 槽位）时不再按 `topAreaHeight` 让位，改与无栏 `custom` 页同口径生效 `safeTop`（默认 `'auto'` 只避让状态栏）；`headerOverlay` 仍负责内容从 y=0 排布；`center` / `scrolledCenter` 自定义槽位不再整块阻断双击回顶，槽内按钮用 `NavBarSlotContext.suppressBackToTopTap` 排除；回顶承诺范围收敛为自定义 `NavBar`（WebView / Skyline 共用同一 JS 点击逻辑）
- 2027-01-02：三处返修——① `safeTop` 只改顶部避让起点，不再收紧停驻区：无栏 `custom` 页停驻槽高与 `'auto'`/`'status-bar'`/数值模式下的触发与停驻相对位置统一为与有导航栏一致的 `max(threshold, 56)` / `leadingInset + threshold`（圆环不再因收紧改变 loading 高度和位置）；② 自定义 `NavBar` 双击回顶与右下角 `BackToTop` 同动画：原生 `<MotionScroll>` 回顶优先取 `#mptk-scroll-view` 节点调 `scrollTo({ top: 0, animated: true, duration })`，与 `scrollViewToTop` 完全同一命令，动画期间不抢先归零滚动/渐显状态，拿不到节点时降级两 tick `scroll-top` 写值；③ `left` / `right` 自定义槽位容器不再整块阻断双击回顶（与 `center` 一致，只有内置返回/首页键仍阻断），槽内按钮统一用 `ctx.suppressBackToTopTap` 排除
- 2027-01-02：默认 `pullDownRefresh.threshold` 统一改为 `76`（`maxDistance: 152`），演示站移除自身覆盖全量吃库默认；默认圆环停驻槽高统一 `max(threshold, ringSize)`（自定义指示器保留 `max(threshold, 56)` 兜底），三分支共用同一公式保证有/无导航栏一致且小阈值不探出状态栏；`MotionScroll` `_headerFadeStyles` 移除行内 `pointer-events`，统一以 `_headerBaseHit` / `_headerScrolledHit` 控制的 `.mptk-motion-scroll__passive` class 为唯一真源（任务 20270102-0345-7ad8）
- 2027-01-02：修复 `scrollFade` 在 Skyline 下透明 `<NavBar managedBg>` 空白区域点击穿透到原生 `#mptk-header-base` / `#mptk-header-scrolled` 导致双击不回顶——三个原生模板在两层原生壳上绑 `bindtap="onHeaderLayerTap"`（仅 `headerFadeEnabled` 且 `target.id === currentTarget.id` 时派发 `onHeadertap`，槽内子节点不触发、WebView 不双计），`KitPage` 经 `triggerNavBarDoubleTap` 与 `NavBar` 共享同一计时 ref 与 `enableBackToTop` / `onBackToTop` 口径（任务 20270102-0345-7ad8，7.1.23）
- 2027-01-02：`runtime.kitPage.showScrollbar` 默认改为 `false`；`scroll={false}` 兼容路径注入首个 `ScrollView` 时也默认补 `showScrollbar`（尊重消费方显式值），原生 `MotionScroll` 三外壳与二楼内滚区在隐藏态补充 `::-webkit-scrollbar` 兜底
