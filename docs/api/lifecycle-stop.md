# 生命周期停止

`stopLifecycle` 让页面 / 组件在当前相位之后停住：后续 `onDidMount` / `onDidShow` 不再执行，卸载照常。用于权限不足、数据校验失败等“这一页不该继续加载”的场景。

停止**不等于卸载**：页面不会自动消失，路由由业务在 `onLifecycleStop` 里自己处理。基类**不判断页面是否退出**，也不自动跳转——异步导航没有可靠的“已发起”信号，任何自动判断都会误报或抢跑。

## 导出

不新增子路径。

| 能力 | 位置 |
|---|---|
| `stopLifecycle(payload?)` / `onLifecycleStop(payload)` / `route` | `mp-taro-kit/kit-page` 的 `KitPageBase`、`KitComponentBase` |
| `kitPage.onLifecycleStop` 配置 | `createKitApp` 的 `kitPage` 容器 |
| `LifecycleStopHandler` 类型 | `mp-taro-kit/app` |

## 参数 / 输入

| 位置 | 类型 | 说明 |
|---|---|---|
| `stopLifecycle(payload?)` | `unknown` | 原样交给两个回调。推荐传对象：页面可原地改字段，全局回调看到改后的值 |
| 页面 `onLifecycleStop(payload)` | `unknown` | 返回 `false` 表示自行接管：跳过全局回调；其他返回值忽略 |
| 组件 `onLifecycleStop(payload)` | `unknown` | 返回值忽略：组件停止不执行全局回调，本身没有“接管”语义 |
| `kitPage.onLifecycleStop(payload, page)` | `LifecycleStopHandler` | 全局兜底，**只对页面生效**；`page.route` 是构造期快照（首次读取时补取，拿到即固定） |
| `route` | `string` | 构造期先取一次，首次读取时补取；拿到即固定，不随后续导航变化。只在「栈顶仍是本页」时读取：回调里已经跳转则返回空串，不会把新页路由记成本页路由；拿不到页面身份时为空串 |

`payload` 按引用直传。原始值（如 `1`）在页面里改形参不会传出去——要能在页面改完再给全局用，传对象即可。

## 行为

1. 置 `lifecycleStopped`，兑现三个相位门（保留相位表，子组件不会悬挂）；
2. 停本页行为链：当前相位的 `after*` 与后续相位都不再跑；已注入的方法保留；
3. 清本页 loading（空身份不清，避免误伤别页）；
4. 调页面 `onLifecycleStop`（`await`、捕获异常）；未返回 `false` 且页面未卸载时，再 `await` 全局 `kitPage.onLifecycleStop`；
5. 两个回调结束后基类不再介入：页面是否退出、是否跳转，全部由业务负责。

边界：

- 停止后 `onDidShow` 永不再执行，包括从后台切回、分享返回；
- 页面停止后，同页子组件的后续相位也会被跳过（门已兑现且 `stopped` 为真）；
- 页面自己跳转后请 `return false`，否则全局兜底可能再跳一次；
- 基类不检查页面是否退出、不告警：需要自查就在 `onLifecycleStop` 里自己记录或打日志；
- 已在 `await` 的异步操作不会被打断；不要在 `render` / 构造期调用 `stopLifecycle`；
- 分享不再产出内容：停止时注销本页分享登记，`onShareAppMessage` 返回 `undefined`（与卸载同口径；组件停止同样注销自己的分享登记）；
- 卸载照常：相位表、分享注册照常回收；卸载后再调用停止会被忽略；
- 同 key 被后构造的实例覆盖（严格模式双构造 / 同 route 重建）时，旧实例停止只停自己，不清新实例 loading、不通知；挂载时按当前身份重新登记，保证活实例胜出；
- 严格模式的「模拟卸载后复挂」会在 `componentDidMount` 补回门表与分享，已跑过的相位不重跑；
- 组件的 `stopLifecycle` 只停自己，不通知页面、不执行全局回调；
- 定时器与请求不会自动取消，业务自己收；
- 启动失败（`startup.init` 抛错）不走 `onLifecycleStop`，那是启动层的事；
- 不是安全边界，权限仍由服务端兜底。

## 示例

页面里判断，自己跳走：

```tsx
class Detail extends KitPageBase {
  onWillMount() {
    if (!canEnter()) {
      this.stopLifecycle({ reason: 'no-auth' })
      return
    }
  }

  async onLifecycleStop(payload) {
    // 跳转由页面自己负责；基类不判断是否退出
    await router.redirectTo('/pages/no-auth/index')
  }
}
```

全局兜底（只对页面）：

```ts
createKitApp(App, {
  kitPage: {
    onLifecycleStop: async (payload, page) => {
      const data = payload as { reason?: string } | undefined
      track('page_stopped', { route: page.route, ...data })
      if (data?.reason === 'no-auth') await router.redirectTo('/pages/login/index')
    },
  },
})
```

全局回调同样自己负责跳转；基类不会因为页面没退出而打日志或自动返回。

自行接管，连全局也不跑：

```tsx
async onLifecycleStop() {
  await router.navigateBack()
  return false
}
```

组件：

```tsx
class Panel extends KitComponentBase {
  onWillMount() {
    if (!this.props.enabled) this.stopLifecycle({ reason: 'disabled' })
  }

  onLifecycleStop(payload) {
    report('panel_stopped', payload)
  }
}
```

## 错误 / 抛出

| 情况 | 行为 |
|---|---|
| `onLifecycleStop` 抛错 | 打日志，继续执行全局回调 |
| 全局回调抛错 | 打日志，不影响卸载与其他页面 |
| 重复调用 `stopLifecycle` | 幂等，只通知一次 |
| 卸载后调用 | 直接忽略，不再通知 |

## 相关

- [应用级接入](app.md)：`kitPage` 容器与两个基类的接入位置
- [业务行为](behaviors.md)：停止不经过 behaviors 的相位钩子
- [路由](router.md)：跳转用 `router`，不要直接调 Taro

## 更新日志

- 2026-12-15 22:10:00：新增：`stopLifecycle` / `onLifecycleStop` / `kitPage.onLifecycleStop` 与未退出告警
- 2026-12-15 23:30:00：审查修正：旧实例停止不再清新实例 loading、`onLifecycleStop` 返回类型放宽为 `unknown`、补子组件边界
- 2026-12-15 23:55:00：删除“页面未退出”自动告警（异步导航无法 100% 判断，避免误报）；挂载时按当前身份重登记，覆盖 StrictMode 双构造
- 2026-12-16 17:41:48：停止同时注销分享（原先停止后分享仍可点）；门表槽位带实例 token，回收 / 清理只认自己；严格模式模拟卸载后由 `componentDidMount` 补回门表与分享；卸载清本页 loading；`route` 只在栈顶仍是本页时读取
