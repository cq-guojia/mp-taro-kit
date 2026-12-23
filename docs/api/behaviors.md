# 业务行为

在 `app.createKitApp` 的 `behaviors: withBehaviors(groups, schedule?)` 一个选项里注册业务行为，按对象形状分单套 / 多套；多套的默认调度清单写在第二个参数 `{ default: [...] }`。页面渲染 `<KitPage>` 就自动驱动默认行为，不需要每页调用 `usePageLifecycle`；页面需要自己的钩子、跳过行为或调度分组时，再在 `usePageLifecycle` 的 `behaviors` 选项里声明。权限判断只是示例，这套机制面向任意业务注入（埋点、登录态、白名单、活动配置等）。

三件事分开写：**注册**在 app 入口、**调度 / 覆盖**在页面或组件、**取句柄**从 hook 返回值拿。

## 导出

`mp-taro-kit/behaviors`（零 Taro、零 React）**只出类型**：注册走 `createKitApp` 的 `behaviors: withBehaviors(...)`，调度与句柄由 `mp-taro-kit/kit-page` 的生命周期 hook 消费。

| 导出 | 说明 |
|---|---|
| `KitBehaviorConfig` | 一套行为：生命周期钩子 + `scope` + 方法表 |
| `KitBehaviorHooks` | 十个钩子的签名，参数是 `(context, params)` |
| `KitBehaviorPageContext` | 钩子第一个参数：`{ route, params }`；页面级 `params` 可写，组件级 `params` 只读 |
| `KitBehaviorHookResult` | 钩子返回值：`void` / `boolean` / Promise；返回 `false` 中止后续相位 |
| `KitBehaviorMethodTable` | 方法表；调用时 `this` 不是宿主 |
| `KitBehaviorScope` | `page` / `component` / `both`（默认 `both`） |
| `KitBehaviorPhase` | `load` / `ready` / `show` / `hide` / `unload` |
| `KitBehaviorScheduleEntry` | 调度项：组名字符串或 `[组名, 参数?]` 元组 |
| `KitBehaviorSchedule` | 调度清单：`default` 调度 与页面调度数组共用 |
| `KitBehaviorSelection` | hook `behaviors` 选项的类型：`null` / 调度数组 / 覆盖参数对象 |
| `KitBehaviorHandles` | hook 返回的 `behaviors` 类型：单套是方法表本身，多套是「分组名 → 方法表」 |
| `KitBehaviorsOption` | `withBehaviors` 的 groups 选项类型：一套配置或分组字典 |
| `KitBehaviorsConfig` | 多套分组字典；键受 `KitBehaviorsMap` 约束 |
| `KitBehaviorGroups` | 多套命名空间类型：`behaviors.<分组>` 上就是该分组的方法表 |
| `KitBehaviorsMap` | 扩展目标：多套分组与参数声明 |
| `KitBehaviorMethods` | 扩展目标：单套方法声明 |

### 注册

`app.createKitApp(App, { behaviors: withBehaviors(groups, { default }) })` 里只有一个 `behaviors` 集成，**同一个键、两种形状**：

| 形状 | 类型 | 判别 | 说明 |
|---|---|---|---|
| 一套配置 | `KitBehaviorConfig` | 对象里出现 `scope` / `methods` / 任一钩子键 | 单套：对页面与组件全局生效，宿主不写选择字段，方法平铺成 `behaviors.<方法>()` |
| 分组字典 | `KitBehaviorsConfig` | 没有任何保留键，键即分组名 | 多套：宿主用数组调度分组、用对象覆盖默认调度参数，方法挂成 `behaviors.<分组>.<方法>()` |

判别只认键名，所以**多套的分组名不能叫 `scope` / `methods` / 十个钩子名**。同一个对象里既有一套配置的字段、又出现别的分组名，当场抛错，不会静默猜一半；多套分组配置里出现未识别字段（如把 `onLoad` 拼成 `onload`）同样当场抛错，不会静默忽略。

一套行为的配置字段：

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `scope` | `KitBehaviorScope` | 否 | `page` / `component` / `both` | 不写即 `both`：单套会同时作用于页面与组件；只给页面用的全局钩子**必须显式写 `page`** |
| `methods` | `KitBehaviorMethodTable` | 否 | 值必须是函数 | 随 hook 返回值给出：单套平铺成 `behaviors.<方法>()`，多套挂成 `behaviors.<分组>.<方法>()` |
| `onLoad` / `onReady` / `onShow` / `onHide` / `onUnload` | 函数 | 否 | 返回 `void` / `boolean` / Promise；返回 `false` 中止后续相位 | 宿主同名钩子**之前**调用 |
| `afterLoad` / `afterReady` / `afterShow` / `afterHide` / `afterUnload` | 函数 | 否 | 同上 | 宿主同名钩子**之后**调用 |

- 页面级行为的所有相位共享同一个可写 `ctx.params`：直接 `ctx.params.x = y` 或 `delete ctx.params.scene` 立即写入本页参数源，并同步刷新冻结快照；多个行为按调度顺序执行，后写覆盖先写，后面的行为能看到前面行为的修改；把 `ctx` 或 `ctx.params` 传给 helper 也是同一个引用，helper 里修改同样生效。
- 页面生命周期钩子、`usePageParams()` 与 `PageScope.readParams()` 读到的都是修改后的冻结快照；`usePageParams()` 会订阅后续相位（如 `onShow`）的修改并更新。
- 组件级行为拿到的 `ctx.params` 是冻结只读快照，不能改页面参数；`ctx` 外壳与 `ctx.route` 始终只读，不能整体替换 `ctx.params`。
- 危险键 `__proto__` / `constructor` / `prototype` 的写入与删除会被跳过，原始参数拷入参数源时也跳过这些键，防止原型链污染。
- 返回普通对象不再作为参数补丁合并；除 `false` 外的返回值一律忽略。

多套的默认调度清单：

| 位置 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `withBehaviors` 第二个参数的 `default` | `KitBehaviorSchedule` | 否 | 宿主不写 `behaviors` 时按数组顺序执行；条目可混写 `'A'`、`['A']`、`['A', { ... }]` |

- `default` 调度 只与多套 `behaviors` 一起使用；单套配置同时写它，或没有多套 `behaviors` 却写它，当场抛错。
- 清单里引用未注册分组、同一组重复、条目不是字符串或合法元组，当场抛错。
- 多套没写 `default` 调度 时，不写选择的页面 / 组件不执行任何行为，也不告警。

### 页面自动驱动

- 页面渲染 `<KitPage>` 时，由 `KitPage` 自动驱动页面生命周期核心：页面不调用 `usePageLifecycle` 也会执行单套行为或多套的 `default` 调度。
- `<KitPage>` 必须在页面首帧就挂载：先渲染 loading 壳、之后才条件渲染 `<KitPage>` 的页面会跳过错过的 `onLoad` / `onReady`（不抛错、不卡死，下一次显示时 `show` 与子组件继续执行；本次已发生的 `onShow` 不会补跑），但少掉的相位不会补跑，`route` 可能保持空串；需要完整相位请首帧常驻 `<KitPage>`，或在页面组件顶层调用 `usePageLifecycle`。
- 同一页渲染多个 `<KitPage>` 时只有一份驱动生效，`show` / `hide` / `unload` 不会重复触发；页面仍存活时卸载最后一个驱动（所有 `<KitPage>` 与 `usePageLifecycle` 都卸载）会延迟一拍执行核心 `unload` 并释放本页作用域，提前卸载视为该页生命周期结束，loading 由核心统一回收。
- 页面同时调用 `usePageLifecycle` 时，两者共用同一核心，相位只跑一次；`usePageLifecycle` 优先作为驱动者，`KitPage` 不再挂第二份驱动。`usePageLifecycle` 必须在页面组件顶层调用，并先于 `<KitPage>` 渲染（正常写法即如此）；放到晚挂载子组件里会错过首轮相位。
- 同一页调用多个 `usePageLifecycle` 时共享同一核心：只有渲染顺序最早的那个认领驱动，其选项生效；其余调用不覆盖选项、不重复驱动事件，运行期告警一次、不抛错。页面生命周期 hook 只应写在页面组件顶层，子组件请用 `useComponentLifecycle`。
- 组件仍通过 `useComponentLifecycle` 接入；不写选择时同样走单套 / `default` 调度；组件内部按 `load → ready → show` 串行，`onShow` 只在页面显示时触发（隐藏页晚挂载的组件不会在隐藏期间提前补跑）。
- 页面必须接生命周期：既不用 `<KitPage>` 也不调 `usePageLifecycle` 时没有页面核心，页面行为不会执行；子组件 `useComponentLifecycle` 的 `onShow` 只在挂载时补跑一次，之后页面显示不会再触发。
- 隐藏页（被其他页盖住但保留渲染）里，已有 `<KitPage>` 子树内晚挂载的驱动或组件按 `PageKeyContext` 归属本页，不会把作用域写到栈顶活跃页下，也不会覆盖已有主核心的作用域；回到前台显示时认领真实页面 key，Context、命令宿主、内置 loading 与分享桥接一起切到真实 key。拿不到本页实例（实例为 `null`）且多页栈时，顶层晚挂的驱动先各自用唯一临时身份隔离，不按栈路由快照猜同一张页（同路由多实例互不共享）；同一张隐藏页上的多个顶层驱动在回到前台 `show` 时按真实身份合并到同一核心，页面行为只跑一次，临时 key 作为作用域别名随页面卸载一并撤销；未回到前台就被销毁的隐藏页无法识别同页身份，各临时驱动按各自核心收口。Taro 当前实例指向活跃页时的顶层晚挂仍无法识别本页身份，不支持。

### 选择 / 调度

页面与组件的 `behaviors` 选项支持四种写法：

| 写法 | 调度哪些组 | 参数 |
|---|---|---|
| 不写 | 单套执行单套；多套按 `default` 调度 | 各组默认参数 |
| `null` | 一组都不执行 | 无 |
| 数组（多套） | 按数组顺序完整替换默认调度 | 每组默认参数与数组项参数浅合并；不写参数沿用默认 |
| 对象（多套） | 沿用 `default` 调度 的组和顺序 | 对应组浅合并覆盖；没写的组用默认参数 |

```tsx
// 多套：只覆盖默认调度里 A、B 的参数，组与顺序不变
usePageLifecycle({
  behaviors: {
    A: { editable: true },
    B: { editable: true },
  },
})

// 多套：改调度（只跑 A → B）
usePageLifecycle({
  behaviors: ['A', ['B', { editable: true }]],
})

// 多套或单套：一组都不跑
usePageLifecycle({ behaviors: null })
```

- 参数合并只做一层浅合并：默认 `{ editable: false, mode: 'view' }` 遇到 `{ editable: true }` 得到 `{ editable: true, mode: 'view' }`；嵌套对象按整块覆盖。默认参数不是普通对象时，页面传的值整体替换。
- 覆盖对象里写默认调度之外的组：运行期告警一次并忽略；要新增或换组请用数组完整调度。
- 调度数组里的非法项、未知组、重复组：运行期告警一次并跳过，合法项照常执行。
- 单套没有分组和参数：只认不写（执行）或 `null`（跳过），其他选择值被忽略。

### 取句柄

`usePageLifecycle` / `useComponentLifecycle` 的返回值里带 `behaviors`：

| 注册形状 | 取法 | 说明 |
|---|---|---|
| 单套 | `behaviors.<方法>()` | 方法平铺在返回值上 |
| 多套 | `behaviors.<分组>.<方法>()` | 按分组挂命名空间 |

没注册行为、单套没配 `methods`、或页面用 `behaviors: null` 跳过时，`behaviors` 是空对象；多套里某个分组没配 `methods` 时，`behaviors.<分组>` 是 `undefined`（不是空对象），调用前先判空。句柄在**首次读取时**解析一次并缓存：之后注册表再变，已拿到的句柄不换；注册表变了只影响后续相位新读的行为实现。

### 返回 / 输出

hook 返回页面 `{ route, stop, behaviors }` 与六个可写的生命周期钩子字段（`onLoad` / `onReady` / `onShow` / `onHide` / `onUnload` / `onLifecycleStop`）；组件返回 `{ stop, behaviors }` 与四个可写的生命周期钩子字段（`onLoad` / `onReady` / `onShow` / `onLifecycleStop`）。行为相关只有 `behaviors`。运行时按下面的顺序调用：

1. 行为 `on*`：按调度数组顺序逐个调用；单套只有一套，按它自己的 `on*` 顺序。
2. 宿主自己的同名钩子（`usePageLifecycle` / `useComponentLifecycle` 里写的那个；`KitPage` 自动驱动时没有宿主钩子）。
3. 行为 `after*`，顺序同上。
4. 兑现该相位的门，等相位的子组件继续。

每个行为钩子的签名是 `(context, params)`：

- `context` 是 `{ route, params }`：`route` 是 `onLoad` 认领本页身份时固定的路由，后续相位（包括 `onHide` / `onUnload`）不随页面栈顶漂移；`context` 外壳与 `context.route` 只读。页面级行为的 `context.params` 是同一个可写参数对象，直接改立即生效并刷新冻结快照；组件级行为的 `context.params` 是冻结只读快照。
- 第二个 `params` 是宿主为该分组解析后的选择参数，**每个相位重新读取**：页面在自己的钩子里改了选择参数，后面的 `after*` 能看到新值；注册表写入时对默认参数普通对象 / 数组做浅拷贝并冻结，行为里改不动。单套没有参数，`params` 为 `undefined`。

钩子与 `methods` 里的函数**不绑定 `this`**：函数里的 `this` 不是宿主，也不是任何库对象。需要在钩子里用宿主数据时，把数据当作参数传进去；箭头函数与普通函数在这一点上没有区别。

### 示例

单套（页面只写 `<KitPage>`，自动执行）：

```tsx
// app.tsx
import app, { withBehaviors } from 'mp-taro-kit/app'

export default app.createKitApp(App, {
  behaviors: withBehaviors({
      scope: 'page', // 只给页面用必须写 page；不写默认 both，组件也会执行
      onLoad(ctx) {
        // 页面级 ctx.params 可写：直接改立即生效
        ctx.params.qrcode = 'QR_123'
        delete ctx.params.scene
      },
      onShow(ctx) {},
      onHide(ctx) {},
      onUnload(ctx) {},
      methods: {
        track(name: string) {
          return name
        },
      },
    }),
})
```

```tsx
// pages/home.tsx：不需要 usePageLifecycle
import { KitPage } from 'mp-taro-kit/kit-page'

export default function Home() {
  return <KitPage>{/* ... */}</KitPage>
}
```

单套跳过与页面自有钩子：

```tsx
import { KitPage, usePageLifecycle } from 'mp-taro-kit/kit-page'

export default function SpecialPage() {
  const page = usePageLifecycle({ behaviors: null }) // 跳过全部行为
  page.onShow = () => {
    page.behaviors.track('home') // 跳过时句柄为空
  }
  return <KitPage>{/* ... */}</KitPage>
}
```

多套（默认调度 + 页面覆盖参数 + 调度方法）：

```tsx
// app.tsx
import app, { withBehaviors } from 'mp-taro-kit/app'

export default app.createKitApp(App, {
  behaviors: withBehaviors({
      order: {
        onLoad({ route, params }, selection) {
          // selection 是页面 / 默认调度为该组传的参数
        },
        methods: {
          can(action: string) {
            return action === 'edit'
          },
        },
      },
      permission: {
        scope: 'page',
        onLoad({ route, params }, rule) {
          if (!rule) return false // 拒绝即停：宿主钩子与后续相位都不再执行
        },
      },
      track: {
        onShow({ route, params }) {},
      },
    },
    }, {
      // 页面不写 behaviors 时按顺序执行 order → permission → track
      default: [
        ['order', { editable: false }],
        ['permission', { rule: 'default' }],
        ['track'],
      ],
    }),
})
```

```tsx
// 页面只覆盖 permission 的参数，order / track 仍按默认调度执行
export default function Order() {
  const page = usePageLifecycle({ behaviors: { permission: { rule: 'order' } } })
  page.onLoad = () => {
    if (!page.behaviors.order.can('edit')) return
  }
  return <KitPage>{/* ... */}</KitPage>
}

// 页面改调度：只执行 order → track，不执行 permission
export default function PublicPage() {
  usePageLifecycle({ behaviors: ['order', ['track', { level: 2 }]] })
  return <KitPage>{/* ... */}</KitPage>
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
| 单套配置出现未识别字段（如拼错 `onload`）或混入分组名 | 当场抛并区分提示：疑似拼错的钩子名提示拼写，混用分组名提示形状混用；不静默忽略 |
| 多套分组配置出现未识别字段（如拼错 `onload`） | 当场抛，不静默忽略 |
| 钩子或方法不是函数 | 当场抛 |
| `default` 调度 与单套 / 无多套同用，或条目非法、引用未注册分组、重复分组 | 当场抛 |
| 注册表校验失败（任一条抛错） | 原子失败：旧注册表保持原样，不会写入半套配置；配置 / `methods` / 调度条目 / 默认参数写入时浅拷贝并冻结 |
| 钩子执行抛错 | 记录带分组名的日志，不影响其他行为与宿主钩子 |
| 多套调度数组写了非法项 / 未知组 / 重复组 | 每个宿主告警一次并跳过该项；合法项照跑；`scope` 不匹配同样跳过 |
| 多套覆盖对象写了不在 `default` 调度 里的组 | 每个宿主告警一次并忽略 |
| 多套已注册、hook 的 `behaviors` 既不是 `null`、数组也不是普通对象 | 按不执行任何行为处理，每个宿主告警一次 |
| 单套注册了、hook 又写了非 `null` 的 `behaviors` | 不抛；单套优先，选择被忽略 |

### 边界

- **不是安全边界**：行为中止只是让宿主钩子与后续相位不跑，不做跳转、不拦请求；权限校验必须在服务端兜底。
- 不接 `router.beforeEach`：它不是权限闸门，可被 `skipBefore` 跳过。
- 卸载相位：正常卸载时页面行为与页面回调会跑 `onUnload` / `afterUnload`；`stop()` 停掉或行为已中止的页面卸载时只做清理，不再跑卸载钩子。组件仍只有 `load` / `ready` / `show` 三个相位，`onHide` / `onUnload` 只在页面生效。
- 启动失败（`startup.init` 抛错）时页面停在启动页，行为钩子一个都不跑——和宿主自己的相位同一条链。
- 钩子里的 `this` 不是宿主：要宿主数据就传参数，不要指望从 `this` 读。
- 不进 React 渲染：方法在相位里调用，`render` 期间不要调行为方法；句柄存在也不代表状态已就绪。
- 不透传生命周期返回值：宿主把结果写 state 或调用方法显式传值，`after*` 从参数读。
- 注册表每次 `createKitApp` 整体重设、不进配置指纹；已拿到的句柄不换，后续相位读新实现。
- `stop()` / `onLifecycleStop` 不走 behaviors 的相位钩子：当前相位的 `after*` 与后续相位都会跳过。见[生命周期停止](lifecycle-stop.md)。
- 页面行为在 `show` 相位返回 `false` 只中止页面自己的 `onShow` 宿主与 `afterShow`；页面已显示这一事实仍会触发子组件的 `onShow`。
- 页面只写 `<KitPage>` 时没有页面级钩子，无法单独覆盖参数或跳过行为；需要这些能力就在页面里调用 `usePageLifecycle`，它与 `<KitPage>` 共用同一核心。
- 单套不写 `scope` 默认 `both`：只想给页面用的全局钩子必须写 `scope: 'page'`，否则 `useComponentLifecycle` 的组件也会执行。
- `usePageLifecycle` 必须在页面组件顶层调用并先于 `<KitPage>` 渲染；`<KitPage>` 必须首帧挂载。晚挂载会跳过已经错过的 `onLoad` / `onReady`（不抛错、不卡死，下一次显示时 `show` 与子组件继续，但本次已发生的 `onShow` 不补跑、少掉的相位不补跑、`route` 可能为空）；页面存活期提前卸载最后一个驱动视为该页生命周期结束并释放作用域。
- 同一页多个 `usePageLifecycle` 只认渲染顺序最早的认领者，其余调用共享核心、不覆盖选项、不重复驱动事件并告警一次；页面 hook 写错位置到子组件不会接管页面生命周期。
- 页面既不用 `<KitPage>` 也不调 `usePageLifecycle` 时没有页面核心：页面行为不执行，子组件 `onShow` 只在挂载时补跑一次，之后页面显示不再触发。
- 页面级 `context` 外壳只读、`context.params` 可写并立即生效（每次变更刷新冻结快照）；组件级 `context` 与 `params` 冻结只读。两层都只做顶层冻结，嵌套对象仍是原引用；宿主需要原地改嵌套值或读侧改参数时先自行拷贝。
- 多套里没配 `methods` 的分组，`behaviors.<分组>` 为 `undefined`；单套没配 `methods` 或跳过行为时 `behaviors` 为空对象。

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
- 2026-12-20 21:58:00：behaviors 改为统一机制：behaviorsDefault 默认调度、页面覆盖与跳过、固定 route/params 快照、hide/unload 相位、KitPage 自动驱动
- 2026-12-20 22:37:54：反馈修正：context.params 顶层浅冻结；多套分组未知字段当场抛；补 KitPage 首帧挂载、多实例驱动去重与 usePageLifecycle 调用位置边界；单套 scope 默认 both 强调
- 2026-12-21 01:03:09：消费方反馈修正：补无壳页面必须接生命周期、晚挂载跳过错过的 onLoad/onReady、提前卸载最后驱动延迟收口、多 usePageLifecycle 首认领者去重告警、隐藏页晚挂边界；多套无 methods 分组为 undefined；注册原子失败与配置/methods/params/context 浅冻结；单套拼错字段错误区分
- 2026-12-21 01:17:12：审查修正：隐藏页晚挂优先按 PageKeyContext 归属本页（Taro 当前实例指向活跃页），认领真实 key 后 Context / 命令宿主 / loading / 分享一起切真实 key；页面从未挂载驱动即被隐藏的顶层晚挂不支持；晚挂本次 onShow 不补跑，下一次显示继续
- 2026-12-21 01:21:56：复核修正：限制写清为任何不在已有 KitPage 子树内的顶层晚挂都不支持（含已有首帧 hook、隐藏后才挂 KitPage）；隐藏页晚挂身份以 host/PageKeyContext 为准
- 2026-12-21 12:00:00：复核修正：隐藏页临时身份取消栈 route 快照缓存（同路由多实例互不共享），同页多个顶层驱动在回前台 show 时按真实身份合并到同一核心、页面行为只跑一次，临时作用域别名随卸载撤销；startup.init 失败回收空 scope 的无页面归属 loading
- 2026-12-21 17:31:31：behaviors `onLoad` 返回普通对象作为参数补丁合并进本页参数快照，宿主 onLoad 与 PageScope.readParams() 读合并后冻结快照
- 2026-12-21 21:10:34：参数补丁支持删除语义：补丁里值为 undefined 的键从最终快照中删除（用于剔除原始系统参数），KitBehaviorHookResult 说明补普通对象
- 2026-12-21 21:30:51：参数补丁跳过 `__proto__` / `constructor` / `prototype` 键，防原型链污染
- 2026-12-21 22:55:18：参数改为直接修改 `ctx.params` 立即生效（页面级可写、组件级只读），移除 return 补丁与 undefined 删除语义；页面 / 组件钩子统一收 `ctx`；示例改用属性赋值写法
- 2026-12-23 12:46:52：注册改为 withBehaviors，默认调度改为第二个参数 default
- 2026-12-23 15:36:08：修正 context 冻结口径：页面级 params 可写并立即生效，组件级冻结只读
- 2026-12-23 17:15:07：补全返回值说明：页面含六个可写生命周期钩子，组件含四个
