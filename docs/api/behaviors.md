# 业务行为

在 `createKitApp` 的 `behaviors` 一个选项里注册业务行为，按对象形状分单套 / 多套；页面与组件在 `usePageLifecycle` / `useComponentLifecycle` 的 `behaviors` 选项里选择分组并按页传参，方法随 hook 返回值给出。权限判断只是示例，这套机制面向任意业务注入（埋点、登录态、白名单、活动配置等）。

三件事分开写：**注册**在 app 入口、**选择**在 hook 选项、**取句柄**从 hook 返回值拿。

## 导出

`mp-taro-kit/behaviors`（零 Taro、零 React）**只出类型**：注册走 `createKitApp` 的 `kitPage.behaviors`，选择与句柄由 `mp-taro-kit/kit-page` 的生命周期 hook 消费。

| 导出 | 说明 |
|---|---|
| `KitBehaviorConfig` | 一套行为：生命周期钩子 + `scope` + 方法表 |
| `KitBehaviorHooks` | 六个钩子的签名，泛型参数是宿主为该分组传的参数 |
| `KitBehaviorMethodTable` | 方法表；调用时 `this` 不是宿主 |
| `KitBehaviorScope` | `page` / `component` / `both`（默认 `both`） |
| `KitBehaviorPhase` | `load` / `ready` / `show` |
| `KitBehaviorHandles` | hook 返回的 `behaviors` 类型：单套是方法表本身，多套是「分组名 → 方法表」 |
| `KitBehaviorsOption` | `createKitApp` 的 `kitPage.behaviors` 选项类型：一套配置或分组字典 |
| `KitBehaviorsConfig` | 多套分组字典；键受 `KitBehaviorsMap` 约束 |
| `KitBehaviorSelection` | hook `behaviors` 选项的类型；分组名 → 参数 |
| `KitBehaviorGroups` | 多套命名空间类型：`behaviors.<分组>` 上就是该分组的方法表 |
| `KitBehaviorsMap` | 扩展目标：多套分组与参数声明 |
| `KitBehaviorMethods` | 扩展目标：单套方法声明 |

### 注册

`createKitApp(App, { kitPage: { behaviors } })` 里只有一个 `behaviors`，**同一个键、两种形状**：

| 形状 | 类型 | 判别 | 说明 |
|---|---|---|---|
| 一套配置 | `KitBehaviorConfig` | 对象里出现 `scope` / `methods` / 任一钩子键 | 单套：对页面与组件全局生效，hook 不写选择字段，方法平铺成 `behaviors.<方法>()` |
| 分组字典 | `KitBehaviorsConfig` | 没有任何保留键，键即分组名 | 多套：hook 写 `behaviors: { <分组>: <参数> }` 选择并传参，方法挂成 `behaviors.<分组>.<方法>()` |

判别只认键名，所以**多套的分组名不能叫 `scope` / `methods` / `onLoad` / `onReady` / `onShow` / `afterLoad` / `afterReady` / `afterShow`**。同一个对象里既有一套配置的字段、又出现别的分组名，当场抛错，不会静默猜一半。

一套行为的配置字段：

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `scope` | `KitBehaviorScope` | 否 | `page` / `component` / `both` | 不写即 `both` |
| `methods` | `KitBehaviorMethodTable` | 否 | 值必须是函数 | 随 hook 返回值给出：单套平铺成 `behaviors.<方法>()`，多套挂成 `behaviors.<分组>.<方法>()` |
| `onLoad` / `onReady` / `onShow` | 函数 | 否 | 返回 `void` / `boolean` / Promise | 宿主同名钩子**之前**调用 |
| `afterLoad` / `afterReady` / `afterShow` | 函数 | 否 | 同上 | 宿主同名钩子**之后**调用 |

### 选择

选择写在 hook 选项里，只写要启用的分组：

```tsx
const { behaviors } = usePageLifecycle({
  behaviors: { order: { editable: true }, permission: {} },
})
```

| 位置 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `usePageLifecycle({ behaviors })` / `useComponentLifecycle({ behaviors })` | `KitBehaviorSelection` | 否 | 分组名不能是保留键 | 多套专用；单套不写。每次相位重新读取 |

### 取句柄

`usePageLifecycle` / `useComponentLifecycle` 的返回值里带 `behaviors`：

| 注册形状 | 取法 | 说明 |
|---|---|---|
| 单套 | `behaviors.<方法>()` | 方法平铺在返回值上 |
| 多套 | `behaviors.<分组>.<方法>()` | 按分组挂命名空间 |

没注册行为、或某个分组没配 `methods` 时，对应位置是空对象，调用前自己判空。句柄在**首次读取时**解析一次并缓存：之后注册表再变，已拿到的句柄不换；注册表变了只影响后续相位新读的行为实现。

### 返回 / 输出

hook 返回 `{ route, stop, behaviors }`（页面）/ `{ stop, behaviors }`（组件），行为相关只有 `behaviors`。运行时按下面的顺序调用：

1. 行为 `on*`：按 hook `behaviors` 选项的**声明序**逐个调用；单套只有一套，按它自己的 `on*` 顺序。
2. 宿主自己的同名钩子（`usePageLifecycle` / `useComponentLifecycle` 里写的那个）。
3. 行为 `after*`，顺序同上。
4. 兑现该相位的门，等相位的子组件继续。

`params` 是宿主为该分组写的那份参数，**每个相位重新读取**：宿主在自己的钩子里改了参数，后面的 `after*` 能看到新值。单套没有参数，`params` 为 `undefined`。

钩子与 `methods` 里的函数**不绑定 `this`**：函数里的 `this` 不是宿主，也不是任何库对象。需要在钩子里用宿主数据时，把数据当作参数传进去（多套就是 `behaviors` 选项里那份参数）；箭头函数与普通函数在这一点上没有区别。

### 示例

单套（全局生效，hook 不写选择字段）：

```tsx
// app.tsx
import { createKitApp } from 'mp-taro-kit/app'

export default createKitApp(App, {
  kitPage: {
    behaviors: {
      onLoad(params) {
        // 单套没有参数，params 是 undefined
      },
      methods: {
        track(name: string) {
          return name
        },
      },
    },
  },
})
```

```tsx
// pages/home.tsx
import { View } from '@tarojs/components'
import { usePageLifecycle } from 'mp-taro-kit/kit-page'

export default function Home() {
  const lifecycle = usePageLifecycle({
    onLoad() {
      lifecycle.behaviors.track('home') // 单套方法平铺在 behaviors 上
    },
  })

  return <View />
}
```

多套（按页选择 + 传参 + 命名空间方法）：

```tsx
// app.tsx
import { createKitApp } from 'mp-taro-kit/app'

export default createKitApp(App, {
  kitPage: {
    behaviors: {
      order: {
        onLoad(params) {
          // params 是 hook 里 behaviors.order 那份参数，每个相位重读
        },
        methods: {
          can(action: string) {
            return action === 'edit'
          },
        },
      },
      permission: {
        scope: 'page',
        onLoad() {
          // 拒绝即停：返回 false 后宿主钩子与后续相位都不再执行
          return false
        },
      },
    },
  },
})
```

```tsx
// pages/order.tsx
import { View } from '@tarojs/components'
import { usePageLifecycle } from 'mp-taro-kit/kit-page'

export default function Order() {
  const lifecycle = usePageLifecycle({
    behaviors: { order: { editable: true }, permission: {} },
    onLoad() {
      if (!lifecycle.behaviors.order.can('edit')) return // 多套方法挂命名空间
    },
  })

  return <View />
}
```

类型扩展：扩展目标只能声明在 `mp-taro-kit/behaviors` 模块里。

```ts
import 'mp-taro-kit/behaviors'

declare module 'mp-taro-kit/behaviors' {
  interface KitBehaviorMethods {
    track(name: string): string
  }
  interface KitBehaviorsMap {
    order: { params: { editable: boolean }; methods: { can(action: string): boolean } }
  }
}
```

扩展后 `createKitApp` 的多套键、钩子 `params` 与 `behaviors.<分组>.<方法>()` 都受约束；未扩展时按宽松类型走，运行期行为不变。

### 错误 / 抛出

| 情况 | 行为 |
|---|---|
| 同一个 `behaviors` 对象里既有单套字段（`scope` / `methods` / 钩子）又有分组名 | 当场抛（不猜一半、不静默忽略一半） |
| 多套分组名用了 `scope` / `methods` / `on*` / `after*` 保留键 | 会被判成单套；若同时还写了别的分组名就当场抛，否则该分组名不可用 |
| `behaviors` 不是对象、某组不是对象 | 当场抛 |
| `scope` 不是三档之一 | 当场抛 |
| 钩子或方法不是函数 | 当场抛 |
| 钩子执行抛错 | 记录带分组名的日志，不影响其他行为与宿主钩子 |
| hook 写了 `behaviors` 但注册表里没有该分组 | 静默跳过；`scope` 不匹配同样跳过 |
| 多套已注册、hook 的 `behaviors` 却不是对象 | 按未选择任何分组处理，每个宿主告警一次 |
| 单套注册了、hook 又写了 `behaviors` | 不抛；单套优先，选择被忽略 |

### 边界

- **不是安全边界**：行为中止只是让宿主钩子与后续相位不跑，不做跳转、不拦请求；权限校验必须在服务端兜底。
- 不接 `router.beforeEach`：它不是权限闸门，可被 `skipBefore` 跳过。
- 不加卸载钩子：卸载由生命周期 hook 收口（兑现相位门、撤销本页作用域），行为不参与卸载流程；卸载后不再进入新的相位钩子（正在执行的钩子会先跑完）。
- 启动失败（`startup.init` 抛错）时页面停在启动页，行为钩子一个都不跑——和宿主自己的三个钩子同一条链。
- 钩子里的 `this` 不是宿主：要宿主数据就传参数，不要指望从 `this` 读。
- 不进 React 渲染：方法在相位里调用，`render` 期间不要调行为方法；句柄存在也不代表状态已就绪。
- 不透传生命周期返回值：宿主把结果写 state 或调用方法显式传值，`after*` 从参数读。
- 注册表每次 `createKitApp` 整体重设、不进配置指纹；已拿到的句柄不换，后续相位读新实现。
- `stop()` / `onLifecycleStop` 不走 behaviors 的相位钩子：当前相位的 `after*` 与后续相位都会跳过。见[生命周期停止](lifecycle-stop.md)。
- 页面行为在 `show` 相位返回 `false` 只中止页面自己的 `onShow` 宿主与 `afterShow`；页面已显示这一事实仍会触发子组件的 `onShow`。

### 相关

- [应用级接入](app.md)：`createKitApp` 的完整选项与 `usePageLifecycle` / `useComponentLifecycle` 的接入位置。
- [生命周期停止](lifecycle-stop.md)：`stop()` 与 `onLifecycleStop` 的语义。
- [对外契约](exports.md)：`mp-taro-kit/behaviors` 在出口清单里的位置。

## 更新日志

- 2026-12-15 18:02:08：新建：业务行为的注册、生命周期、方法注入、类型扩展与边界
- 2026-12-15 20:15:50：注册选项统一为 behaviors 单键：按对象形状区分单套 / 多套，保留键与歧义形状当场抛
- 2026-12-15 20:21:25：补边界：启动失败不跑行为、卸载后不再跑、render / 构造期不可用、命名冲突与 behaviors 类型写错的告警
- 2026-12-15 20:24:47：卸载边界措辞改为「不再进入新的相位钩子」，与实现一致
- 2026-12-16：业务行为改挂在函数底座上：注册 → 选择 → 取句柄三段，钩子名对齐 load / ready / show，方法随 hook 返回值给出
- 2026-12-17：卸载边界术语由「相位表」改为「页面作用域」；补页面行为中止 `show` 时子组件仍跟随页面显示派发的边界
