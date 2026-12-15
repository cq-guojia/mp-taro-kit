# 业务行为

在 `createKitApp` 的 `behaviors` 一个选项里注册业务行为，按对象形状分单套 / 多套；页面 / 组件仍 `extends` 原来的 `KitPageBase` / `KitComponentBase`，多套时多写一个 `behaviors` 字段选择分组并按页传参。权限判断只是示例，这套机制面向任意业务注入（埋点、登录态、白名单、活动配置等）。

## 导出

`mp-taro-kit/behaviors`（零 Taro、零 React）**只出类型**：注册走 `createKitApp` 的 `kitPage.behaviors`，宿主字段与钩子由 `mp-taro-kit/kit-page` 的两个基类消费。

| 导出 | 说明 |
|---|---|
| `KitBehaviorConfig` | 一套行为：生命周期钩子 + `scope` + 注入宿主的方法表 |
| `KitBehaviorHooks` | 六个钩子的签名，泛型参数是宿主传的参数 |
| `KitBehaviorMethodTable` | 方法表；注入宿主后 `this` 绑定宿主 |
| `KitBehaviorScope` | `page` / `component` / `both`（默认 `both`） |
| `KitBehaviorPhase` | `willMount` / `didMount` / `didShow` |
| `KitBehaviorsOption` | `createKitApp` 的 `kitPage.behaviors` 选项类型：一套配置或分组字典 |
| `KitBehaviorsConfig` | 多套分组字典；键受 `KitBehaviorsMap` 约束 |
| `KitBehaviorSelection` | 宿主 `behaviors` 字段的类型；分组名 → 参数 |
| `KitBehaviorGroups` | 多套命名空间类型：`this.<分组>` 上就是该分组的方法表 |
| `KitBehaviorsMap` | 扩展目标：多套分组与参数声明 |
| `KitBehaviorMethods` | 扩展目标：单套方法声明 |

### 参数 / 输入

`createKitApp(App, { kitPage: { behaviors } })` 里的行为选项只有一个 `behaviors`，**同一个键、两种形状**：

| 形状 | 类型 | 判别 | 说明 |
|---|---|---|---|
| 一套配置 | `KitBehaviorConfig` | 对象里出现 `scope` / `methods` / 任一钩子键 | 单套：全局注入所有页面与组件，宿主不写选择字段，方法平铺成 `this.<方法>()` |
| 分组字典 | `KitBehaviorsConfig` | 没有任何保留键，键即分组名 | 多套：宿主写 `behaviors = { <分组>: <参数> }` 选择并传参，方法挂成 `this.<分组>.<方法>()` |

判别只认键名，所以**多套的分组名不能叫 `scope` / `methods` / `onWillMount` / `onDidMount` / `onDidShow` / `afterWillMount` / `afterDidMount` / `afterDidShow`**。同一个对象里既有一套配置的字段、又出现别的分组名，当场抛错，不会静默猜一半。

一套行为的配置字段：

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `scope` | `KitBehaviorScope` | 否 | `page` / `component` / `both` | 不写即 `both` |
| `methods` | `KitBehaviorMethodTable` | 否 | 值必须是函数 | 注入宿主：单套 `this.<方法>()`，多套 `this.<分组>.<方法>()` |
| `onWillMount` / `onDidMount` / `onDidShow` | 函数 | 否 | 返回 `void` / `boolean` / Promise | 宿主同名钩子**之前**调用 |
| `afterWillMount` / `afterDidMount` / `afterDidShow` | 函数 | 否 | 同上 | 宿主同名钩子**之后**调用 |

宿主侧字段（`KitPageBase` / `KitComponentBase` 已声明，消费方只需赋值）：

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `behaviors` | `KitBehaviorSelection` | 否 | 只写要启用的分组；分组名不能是保留键 | 多套专用；单套不写。只在相位期读取 |

### 返回 / 输出

没有返回值。运行时按下面的顺序调用：

1. 行为 `on*`：按宿主 `behaviors` 的**声明序**逐个调用；单套只有一套，按它自己的 `on*` 顺序。
2. 宿主自己的同名钩子。
3. 行为 `after*`，顺序同上。
4. 兑现该相位的门，等门的子组件继续。

`params` 是宿主为该分组写的那份参数，**每个相位重新读取**：宿主在自己的钩子里改了参数，后面的 `after*` 能看到新值。单套没有参数，`params` 为 `undefined`。

钩子和 `methods` 都请写成普通函数或方法简写：`this` 靠调用时的绑定拿到宿主，箭头函数的 `this` 在定义处就固定了，绑不到宿主。

### 示例

单套（全局注入，宿主不写选择字段）：

```tsx
// app.tsx
import { createKitApp } from 'mp-taro-kit/app'

export default createKitApp(App, {
  kitPage: {
    behaviors: {
      onWillMount() {
        // this 是宿主实例（页面或组件）
        this.tracked = false
      },
      methods: {
        track(name: string) {
          this.tracked = true
          return name
        },
      },
    },
  },
})
```

```tsx
// pages/home.tsx
import { KitPageBase } from 'mp-taro-kit/kit-page'

export default class Home extends KitPageBase {
  tracked = false

  onWillMount() {
    this.track('home') // 单套方法平铺在宿主上
  }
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
        onWillMount(params) {
          // params 是宿主 behaviors.order 那份参数，每个相位重读
          this.editable = params.editable
        },
        methods: {
          can(action: string) {
            return this.editable && action === 'edit'
          },
        },
      },
      permission: {
        scope: 'page',
        onWillMount() {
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
import { KitPageBase } from 'mp-taro-kit/kit-page'

export default class Order extends KitPageBase {
  editable = false
  behaviors = { order: { editable: true }, permission: {} }

  onWillMount() {
    this.editable = this.order.can('edit') // 多套方法挂命名空间
  }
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

扩展后 `createKitApp` 的多套键、钩子 `params` 与 `this.<分组>.<方法>()` 都受约束；未扩展时按宽松类型走，运行期行为不变。

### 错误 / 抛出

| 情况 | 行为 |
|---|---|
| 同一个 `behaviors` 对象里既有单套字段（`scope` / `methods` / 钩子）又有分组名 | 当场抛（不猜一半、不静默忽略一半） |
| 多套分组名用了 `scope` / `methods` / `on*` / `after*` 保留键 | 会被判成单套；若同时还写了别的分组名就当场抛，否则该分组名不可用 |
| `behaviors` 不是对象、某组不是对象 | 当场抛 |
| `scope` 不是三档之一 | 当场抛 |
| 钩子或方法不是函数 | 当场抛 |
| 钩子执行抛错 | 记录带分组名的日志，不影响其他行为与宿主钩子 |
| 宿主已有同名方法 / 同名分组成员 | 保留宿主实现，行为方法不注入，打一条告警 |
| 宿主写了 `behaviors` 但注册表里没有该分组 | 静默跳过；`scope` 不匹配同样跳过 |
| 多套已注册、宿主 `behaviors` 却不是对象 | 按未选择任何分组处理，每个宿主告警一次 |
| 单套注册了、宿主又写了 `behaviors` 字段 | 不抛；单套优先，宿主的 `behaviors` 被忽略 |

### 边界

- **不是安全边界**：行为中止只是让页面钩子与后续相位不跑，不做跳转、不拦请求；权限校验必须在服务端兜底。
- 不接 `router.beforeEach`：它不是权限闸门，可被 `skipBefore` 跳过。
- 不加卸载钩子：卸载时基类照常兑现相位门并回收本页相位表，行为不参与卸载流程；卸载后不再进入新的相位钩子（正在执行的钩子会先跑完）。
- 启动失败（`startup.init` 抛错）时页面停在启动页，行为钩子一个都不跑——和页面自己的三个钩子同一条链。
- 方法在**第一个相位**注入，所以 `onWillMount` 起就可用；页面 / 组件的 `render` 与构造期都早于相位，不要在那里调行为方法，也不要指望读到 `behaviors` 字段。
- 分组名、方法名都避开宿主已有成员：撞了保留宿主实现、行为方法不注入并告警（单套的方法名撞车同理）；类型合并时同名成员还可能直接报错。
- 不透传生命周期返回值：页面把结果写普通字段或调用方法显式传值，`after*` 从宿主读。
- `setState` 可用但异步：`after*` 读到的可能是旧值；页面 `onWillMount` 时可能尚未挂载，写普通字段更稳。
- 注册表每次 `createKitApp` 整体重设、不进配置指纹；已挂载的宿主只在后续相位用新实现，已注入的方法不会换。

### 相关

- [应用级接入](app.md)：`createKitApp` 的完整选项与两个基类的生命周期。
- [生命周期停止](lifecycle-stop.md)：`stopLifecycle` 不走 behaviors 的相位钩子，当前相位的 `after*` 与后续相位都会跳过。
- [对外契约](exports.md)：`mp-taro-kit/behaviors` 在出口清单里的位置。

## 更新日志

- 2026-12-15 18:02:08：新建：业务行为的注册、生命周期、方法注入、类型扩展与边界
- 2026-12-15 20:15:50：注册选项统一为 behaviors 单键：按对象形状区分单套 / 多套，保留键与歧义形状当场抛
- 2026-12-15 20:21:25：补边界：启动失败不跑行为、卸载后不再跑、render / 构造期不可用、命名冲突与 behaviors 类型写错的告警
- 2026-12-15 20:24:47：卸载边界措辞改为「不再进入新的相位钩子」，与实现一致
