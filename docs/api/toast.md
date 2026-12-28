# Toast 轻提示

命令式轻提示，与 Dialog 共用全局命令宿主底座，但独立一份生命周期与状态；不提供声明式 `<Toast>`，业务页面不写组件节点。

## 调用

```ts
import toast from 'mp-taro-kit/toast'

const id = toast.showToast({
  title: '保存成功',
  description: '内容已同步到云端',
  tone: 'success',
  closeButton: true,
  actions: [
    { key: 'undo', text: '撤销', type: 'primary', variant: 'solid', icon: 'common.base:gou' },
    { key: 'later', text: '稍后', type: 'default', variant: 'ghost' },
  ],
  actionSize: 'xs',
  onAction: (key) => doAction(key),
  duration: 4000,
  position: 'bottom',
  enableStacking: false,
  visibleToasts: 3,
})
toast.hideToast(id)
```

`toast.showToast(string)` 等价于只传 `description`，其余取默认值。`enableStacking` / `visibleToasts` 是**全局配置**（sonner-native 的 Toaster 级 props），显式传就更新全局，之后所有 Toast 都按这份配置显示，不会"先平铺再收成堆叠"；也可直接调用 `toast.setToastConfig({ enableStacking, visibleToasts })` 配置，`toast.getToastConfig()` 读取。

`visibleToasts` 的裁剪范围是**每个位置一摞**，不是全屏总数：先按 `top` / `center` / `bottom` 分组，再对每摞取最近 `visibleToasts` 条。配置为 `3` 时，三个位置各最多 3 条，同屏最多 9 条；平铺态不裁剪。

## 载荷约束

载荷只放可序列化 descriptor：`title` / `description` / `tone` / `icon` / `closeButton` / `actions` / `actionSize` / `position` / `enableStacking` / `visibleToasts` / `duration` / `createdAt` / `expiresAt`。**禁止 ReactNode、`onClick`、Promise resolve 进全局 store**。业务回调只作为 `onAction` 命令层字段，由 Host 按 `phase === 'open' && mountedRef.current && isCurrent(id, seq)` 守卫后调用。

## 跨页语义

- 状态在模块级单例；`expiresAt` 是唯一时间真值，timer 只做及时触发。
- scope 是**显示权**不是所有权：`navigateTo` / `navigateBack` / `redirectTo` / `switchTab` 后，仍在有效期的 Toast 交给当前栈顶页宿主续显剩余时间；页面卸载不关闭条目。
- 同一时刻只有当前页宿主渲染；只有到期、`toast.closeToast` / `toast.clearToasts` 才结束。`reLaunch` 等需要重置的场景由业务调 `toast.clearToasts`。
- 展开视图带显示权归属：只有当前显示页能展开；页面切走、切回平铺或宿主隐藏时自动收起。**展开只改视图，不冻结计时**——展开期间条目照样按各自的 `expiresAt` 到点消失。对应命令是 `toast.setToastExpansion(next, scope)` / `toast.releaseToastExpansion(scope)`（宿主内部调用，业务一般不需要直接调），读全局展开态用 `toast.getToastExpansion()`。
- 计时与形态无关：平铺 / 折叠 / 折叠展开三种呈现共用同一套按条计时，切形态、切页都不会延长或缩短寿命，也不会出现「收起时集体消失」。
- 未挂载对应宿主就调用命令会同步抛错，错误点名 `ToastHost`。

## 显示与交互

- 默认平铺，**默认位置为底部**（`position: 'bottom'`，底部往上长）；传 `'top'` 改为顶部往下长，传 `'center'` 居中显示。各自计时、各自消失；不做 hover。
- 四种 tone（success / danger / warning / info）各用**固定不透明浅底 + 同色描边 + tone 色圆环图标**，卡片有边框有底色（`danger` 与 Tag / Button 的 `type: 'danger'` 同义，旧名 `error` 已删）；标题与描述保持中性深色、不按 tone 变色（浅底上深色字最清晰）。底色必须是实色——折叠时下层卡片会从上层透出，透明底会渗色。配色 token 在 `kit.config.mjs` 明暗同名同数；这套色是照 sonner-native 精调的**Toast 自有色板，刻意不引用 `--mptk-success` / `--mptk-danger` 等全局语义色**，换全局品牌色时 Toast 不会跟着变，要改就改 `--mptk-c-toast-tone-*`。
- `enableStacking: true`：折叠成一摞，下层只露 8px 边，并按 sonner-native 的 `scaleX` 横向收窄（每层多收 `2 × 8px / 屏宽`，下限 80%；只改视觉宽度不改布局宽度，避免文字重排）。折叠顺序在所有位置统一「新→旧」：**最新那条最宽、在最上层，往下逐层变窄、藏在后面**；顶部从上方往下叠、底部从下方往上叠只是锚点与 y 符号不同。点任意一条整叠展开为全宽竖排列表，点外部或再点收起。**折叠只是表现形式，点开后按平铺逻辑显示所有条**，不受 `visibleToasts` 限制；展开态每页一份（默认折叠），它只是折叠的第三种呈现：展开、收起、切页都不改任何 `expiresAt`，条目各自到点消失，关闭到剩 1 条自动收起。`visibleToasts` 默认 3，**只在真正堆叠时裁剪**，超出的整条隐藏（隐藏条目照常计时）；传 0 也至少保留 1 条，避免出现整摞空白。
- 移除一条后余项按 600ms easeOutQuart 平滑补位，不瞬移；卡片绝对定位、位置由 `transform` 过渡驱动。卡片高度按真实内容实测（标题 / 描述 / action 按钮高度都算进去），首帧兜底 70px。
- 卡片圆角 `--mptk-radius-md`（750 稿 24px）、四边内边距 `--mptk-space-3`（750 稿 24px）；主标题与说明之间 4px。卡面在 tone 实底上叠一层极浅的 45° 斜纹（750 稿 4px 暗纹 + 4px 明底，明档黑 2% / 暗档白 2%），消解纯色生硬感；整条渐变作为 `--mptk-c-toast-stripe` token 明暗同名同数下发。顶部 / 底部在安全区之外另留 16px JS 逻辑值；卡片左右边距为 750 稿 32px（视觉 16pt），两者视觉同值。
- 底部 Toast 被自定义 tabBar 遮挡时可整体上移：全局在 `kit.config.mjs` 配 `runtime.toast.bottomOffset`（默认 `0`，750 稿 rpx），单页用 `<KitPage toastBottomOffset={160}>` 覆盖——不传回落全局，显式 `0` 压过全局。偏移只对 `position: 'bottom'` 生效，按 `calc(安全区 + edgeInset 基线 px + N rpx)` 叠加而非替代基线；top / center、计时与堆叠均不受影响，全局和页面都为 `0` 时底部样式与旧版逐字一致。
- `actions` 是自定义操作按钮数组，可同时放多个，横排、彼此间距 16px（750 稿，视觉 8pt），与正文间距 8px（750 稿，视觉 4pt）。每项字段：

  | 字段 | 含义 |
  |---|---|
  | `key` | 按钮身份，必填；`onAction(key)` 按它逐按钮分发事件 |
  | `text` | 按钮文字，必填 |
  | `icon` | 前置图标，`库名:图标名`，走库 `Button` 的 icon |
  | `type` | 语义色档：`default` / `primary` / `success` / `warning` / `danger`，默认 `default` |
  | `variant` | 底色形态：`solid` / `soft` / `outline` / `ghost`，默认 `soft` |
  | `color` | 任意色值（`#rgb` / `#rrggbb` / `rgb()`），覆盖 `type` |

  ```ts
  actions: [
    { key: 'undo', text: '撤销', type: 'primary', variant: 'solid', icon: 'common.base:gou' },
    { key: 'later', text: '稍后', type: 'default', variant: 'ghost' },
  ],
  actionSize: 'xs',
  onAction: (key) => {
    if (key === 'undo') restore()
    else if (key === 'later') snooze()
  }
  ```

  `actionSize` 统一决定该条 toast 所有操作按钮的尺寸（`ButtonSize`，默认 `xs`），不逐按钮配置；`radius` 固定 `lg`。卡片的 tone 图标（勾/叉/警告/信息，750 稿 48px 圈 / 4px 描边 / 内图标 20px）由 toast 自身的 `tone` 决定，可用 `icon` 覆盖。
- 关闭叉默认关闭，显式 `closeButton: true` 开启；触摸滑动关闭为离散阈值实现，Skyline/WebView 双端真机未验证前不宣称与 Reanimated 等价。

## 装配

```tsx
import app from 'mp-taro-kit/app'
import { ToastHost } from 'mp-taro-kit/toast'

export default app.createKitApp(App, { commandHosts: [ToastHost] })
```

`mp-taro-kit/toast` 出口自带 Toast 卡片及其 Button / 基础图标依赖，也带两件命令宿主共用的 `fixed` 层；**调用页不要再引任何 style**，没有 `toast/style` 子路径。演示站见 `demo/src/pages/toast/index.tsx`。

## 变更

- 2026-11-26：旧 Toast 全量删除后重建，接入统一全局命令宿主底座；显示交互参照 sonner-native。
- 2026-12-05：scope 改为显示权交接：`navigateBack` 也保留 Toast；命令宿主样式统一走 `ui/infra/style`，不再由调用页携带卡片样式。
- 2026-12-05：展开态改为纯显示形态（折叠的第三种呈现），带显示权归属 `expandedScope`；任何形态切换都不再改计时，条目一律按自己的 `expiresAt` 到点消失。

## 更新日志

- 2026-11-27 18:02:04：补记 Toast 模块级 store 与每页无状态宿主重构的更新日志
- 2026-11-28 03:08:10：操作按钮从单个 action 扩为 actions 数组，支持双按钮横排、各自按 key 回调
- 2026-11-28 03:15:52：校正按钮说明：事件按 key 逐按钮定义；外观固定 xs / default / soft / lg，tone? 暂不参与按钮渲染
- 2026-11-28 03:19:37：操作按钮支持逐按钮 type / variant / color / icon，尺寸统一由 actionSize 配置；移除未生效的 tone?
- 2026-11-28 03:28:42：默认消失时长从 3000ms 对齐到 sonner-native 的 4000ms
- 2026-12-01：兑现「旧页销毁只清该页条目」：`ToastHost` 卸载时回收本页 scope 的 toast（常驻条目不再被下个页面改挂过去重新出现）；拿不到页面身份的宿主不再冒充兜底宿主
- 2026-12-08：确认 tone 色板保持 sonner-native 自有值，不跟全局语义色联动；`stackGap` / `edgeInset` / `estimatedHeight` / `exitDuration` 收进配置，文档口径同步；`tone: 'error'` 更名为 `tone: 'danger'`，对应 token 同步改名，不留旧名
- 2026-12-08 11:14:37：明确 visibleToasts 按位置分组后每摞裁剪，不是全屏总数
- 2026-12-08 11:36:11：补 visibleToasts 至少 1 条的边界
- 2026-12-10 16:03:40：组件出口自动带样式后，同步去掉消费方需显式引 style 的旧说法
- 2026-12-11 23:33:59：尺寸契约同步为 Taro 默认 750 设计宽：稿面 px 翻倍，JS 逻辑 px、native pt、0px 零基线保持
- 2026-12-23 12:46:53：Toast 命令改默认 toast 点用，app 入口改默认导入
- 2026-12-23 13:19:06：同步单默认出口示例：命令与全局配置统一走 `toast.showToast` / `toast.setToastConfig` 等点用写法
- 2026-12-28 11:36:04：底部 Toast 支持 bottomOffset：全局 runtime.toast.bottomOffset（默认 0，750 稿 rpx）+ KitPage toastBottomOffset 页面级覆盖，calc 叠加安全区/edgeInset 基线，仅 bottom 生效
- 2026-12-28：修复 bottomOffset 与 safe.bottom 重复叠加（7.1.4）：bottomOffset 大于 0 时与 safe.bottom 取 `Math.max` 后再加 `edgeInset`，全面屏与普通机观感一致
