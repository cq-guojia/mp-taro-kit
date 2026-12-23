# 生命周期停止

`stop(payload?)` 让页面 / 组件立即停住：当前相位的 `after*` 不再执行，后续相位也不再进入，卸载照常。用于权限不足、数据校验失败等“这一页不该继续加载”的场景。

停止**不等于卸载**：页面不会自动消失，路由由业务在 `onLifecycleStop` 里自己处理。库**不判断页面是否退出**，也不自动跳转——异步导航没有可靠的“已发起”信号，任何自动判断都会误报或抢跑。

## 导出

不新增子路径。

| 能力 | 位置 |
|---|---|
| `stop(payload?)` / `route` | `usePageLifecycle` 的返回值（`mp-taro-kit/kit-page`） |
| hook 选项 `onLifecycleStop(payload)` | `usePageLifecycle` / `useComponentLifecycle` 的选项 |
| `stop(payload?)` | `useComponentLifecycle` 的返回值 |
| `onLifecycleStop` 配置 | `createKitApp` 顶层选项 |
| `LifecycleStopHandler` 类型 | `mp-taro-kit/app` |

## 参数 / 输入

| 位置 | 类型 | 说明 |
|---|---|---|
| `stop(payload?)` | `unknown` | 原样交给页面 `onLifecycleStop` 与全局兜底。推荐传对象：页面可原地改字段，全局兜底看到改后的值 |
| 页面 / 组件 `onLifecycleStop(payload)` | `unknown` | 页面返回 `false` 表示自行接管：跳过全局兜底；其他返回值忽略。组件的返回值忽略——组件停止本身没有“接管”语义 |
| `onLifecycleStop(payload, page)` | `LifecycleStopHandler` | 全局兜底，**只对页面生效**；`page.route` 是停止前固定的本页路由快照（`onLoad` 认领时取一次） |
| 返回值 `route` | `string` | `onLoad` 认领本页身份时同步固定，之后不随导航漂移；`onLoad` 之前为空串（首帧栈顶可能还是上一页，不采信） |

`payload` 按引用直传。原始值（如 `1`）在页面里改形参不会传出去——要能在页面改完再给全局用，传对象即可。

## 行为

1. 置停止标记，兑现三个相位门（页面作用域保留，等相位的子组件不会悬挂），并复制 onLoad 已固定的本页路由快照；
2. 停本宿主的行为链：当前相位的 `after*` 与后续相位都不再跑；清除本页 `show` 订阅，停止后不再派发显示事件；
3. 页面停止时清本页 loading 句柄（空身份不清，避免误伤别页），并同步注销本页及子组件的分享登记，让本页分享回调不再产出内容；
4. 调页面 `onLifecycleStop`（`await`、捕获异常）；未返回 `false` 且页面未卸载时，再 `await` 全局 `onLifecycleStop`；全局兜底的 `page.route` 始终是 onLoad 固定的快照，善后回调里跳转也不影响它；
5. 两个回调结束后库不再介入：页面是否退出、是否跳转，全部由业务负责。

边界：

- 停止后 `onShow` 永不再执行，包括从后台切回、分享返回；
- 页面停止后，本页与子组件的分享登记同步注销，平台分享回调返回空，按未配置处理；
- 页面停止后，同页子组件的后续相位也会被跳过；
- 页面自己跳转后请 `return false`，否则全局兜底可能再跳一次；
- 库不检查页面是否退出、不告警：需要自查就在 `onLifecycleStop` 里自己记录或打日志；
- 已在 `await` 的异步操作不会被打断；`stop` 停的是后续相位，在 `load` / `ready` / `show` 回调或事件回调里调用有效，渲染期直接调没有意义；
- 页面已卸载时不再执行全局兜底（善后期间卸载同样跳过）；
- 卸载照常：页面作用域与分享登记照常回收，已进入的异步相位恢复后不再执行 `after*` 与后续相位；卸载后再调用停止会被忽略；
- 组件的 `stop` 只停自己，不通知页面、不执行全局兜底；
- 定时器与请求不会自动取消，业务自己收；
- 启动失败（`startup.init` 抛错）不走 `onLifecycleStop`，那是启动层的事；启动层会回收启动阶段打开的无页面归属 loading 句柄，页面核心只清本页名下的句柄；
- 不是安全边界，权限仍由服务端兜底。

## 示例

页面里判断，自己跳走：

```tsx
// pages/detail.tsx
import { KitPage, usePageLifecycle } from 'mp-taro-kit/kit-page'
import router from 'mp-taro-kit/router'

export default function Detail() {
  const page = usePageLifecycle()
  page.onLoad = (ctx) => {
    if (!canEnter(ctx.params)) {
      page.stop({ reason: 'no-auth' })
    }
  }
  page.onLifecycleStop = async () => {
    // 跳转由页面自己负责；库不判断是否退出
    await router.replace('/pages/no-auth/index')
  }

  return <KitPage>{/* ... */}</KitPage>
}
```

全局兜底（只对页面）：

```ts
import app from 'mp-taro-kit/app'
import router from 'mp-taro-kit/router'

app.createKitApp(App, {
  onLifecycleStop: async (payload, page) => {
    const data = payload as { reason?: string } | undefined
    track('page_stopped', { route: page.route, ...data })
    if (data?.reason === 'no-auth') await router.replace('/pages/login/index')
  },
})
```

全局兜底同样自己负责跳转；库不会因为页面没退出而打日志或自动返回。

自行接管，连全局也不跑：

```tsx
const page = usePageLifecycle()
page.onLifecycleStop = async () => {
  await router.back()
  return false
}
```

组件：

```tsx
import { View } from '@tarojs/components'
import { useComponentLifecycle } from 'mp-taro-kit/kit-page'

export default function Panel({ enabled }: { enabled: boolean }) {
  const comp = useComponentLifecycle()
  comp.onLoad = () => {
    if (!enabled) comp.stop({ reason: 'disabled' })
  }
  comp.onLifecycleStop = (payload) => {
    report('panel_stopped', payload)
  }

  return <View />
}
```

## 错误 / 抛出

| 情况 | 行为 |
|---|---|
| `onLifecycleStop` 抛错 | 打日志，继续执行全局兜底 |
| 全局兜底抛错 | 打日志，不影响卸载与其他页面 |
| 重复调用 `stop` | 幂等，只通知一次 |
| 卸载后调用 | 直接忽略，不再通知 |

## 相关

- [应用级接入](app.md)：顶层 `onLifecycleStop` 与 `usePageLifecycle` / `useComponentLifecycle` 的接入位置
- [业务行为](behaviors.md)：停止不经过 behaviors 的相位钩子
- [路由](router.md)：跳转用 `router`，不要直接调 Taro

## 更新日志

- 2026-12-15 22:10:00：新增：`stop()` / `onLifecycleStop` / `kitPage.onLifecycleStop` 与未退出告警
- 2026-12-15 23:30:00：审查修正：`onLifecycleStop` 返回类型放宽为 `unknown`、补子组件边界
- 2026-12-15 23:55:00：删除“页面未退出”自动告警（异步导航无法 100% 判断，避免误报）
- 2026-12-16：停止改为函数底座的 `stop()` / `onLifecycleStop`，全局兜底仍是 `kitPage.onLifecycleStop`
- 2026-12-17：补明停止/卸载同步注销分享登记，以及组件卸载后异步相位不再执行 `after*`
- 2026-12-17：停止时沿用 onLoad 固定的路由快照并清 `show` 订阅，善后跳转不影响全局兜底拿到的 `route`
- 2026-12-21 12:00:00：启动失败边界补启动层回收无页面归属 loading；页面核心只清本页名下的句柄，不碰空 scope 桶
- 2026-12-21 22:55:18：示例改为属性赋值写法；页面 / 组件钩子统一接收 `ctx`（页面 `ctx.params` 可写，组件只读）
- 2026-12-23 12:46:53：onLifecycleStop 提升为 createKitApp 顶层选项，示例改默认 router 点用
