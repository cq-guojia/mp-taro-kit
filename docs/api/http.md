# HTTP 请求契约

## 接口 / 导出

`mp-taro-kit/core/http`

`createHttp(options)` 返回实例；`instance.request(config)` 与 `get` / `post` / `put` / `patch` / `remove` / `head` 成功时返回响应数据本体，失败抛 `HttpError`。`instance.upload(url, overrides)` 复用同一链路，返回解析后的响应体。鉴权助手是 `bearerAuth(getToken, isExpired?, { header?, scheme? })`；导出面与子路径见[导出总览](exports.md)。

一站点一实例：token、hooks、`onExhausted`、在飞去重表都归实例；平台能力由 `configure(faces)` 注入，库不 `import Taro`。

### 参数 / 输入

实例参数见[导出总览](exports.md)。下表是 request-level 覆盖项（`RequestOverrides`），`upload` 除表末说明外同义。

| 参数 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `header` | `Record<string, string \| null>` | 否 | `null` 删除该键 | 与实例头、配置头合并；鉴权头由库注入且优先级最高 |
| `params` | `Record<string, QueryValue \| readonly QueryValue[]>` | 否 | 数组按同名键重复 | 拼到最终 URL，参与去重键 |
| `data` | `unknown` | 否 | — | 请求体；`upload` 没有该字段 |
| `timeout` | `number \| null` | 否 | `null` 表示不设超时 | 单次覆盖；`upload` 不继承请求默认值 |
| `signal` | `RequestSignal` | 否 | — | 取消信号；带它的请求不参与在飞去重 |
| `responseType` | `'text' \| 'arraybuffer'` | 否 | — | 平台传输口径；`upload` 没有该字段 |
| `dataType` | `'json' \| 'text'` | 否 | 默认 `json` | 返回体解析口径；`upload` 默认按 JSON 试解析 |
| `enableCache` | `boolean` | 否 | 仅 weapp / tt | 透传平台 `wx.request.enableCache`；缓存键、过期、失效由平台与服务端响应头决定，JS 侧控制不了，不是 JS 级 TTL 缓存；`upload` 不支持 |
| `dedupe` | `boolean` | 否 | 只作用于 GET / HEAD 在飞请求 | 单次 > 实例 > `runtime.http.dedupe`；settle 即拆，不是缓存 |
| `auth` | `'none'` | 否 | — | 本次跳过 token 注入；取 token 的端点必须用它防递归 |
| `retryOnAuth` | `boolean` | 否 | 只决定「登录态失效」是否重放 | 见下表；`upload` 不暴露该字段，固定不重放 |
| `loading` | `boolean` | 否 | `false` 是有效覆盖 | 只控制全局等待计数，界面由消费端订阅 |
| `hooks` | `{ beforeRequest?, onResponse?, onError?, onComplete? }` | 否 | 数组追加 / `null` 清空 / 函数重算 | 单次补丁叠加到实例与配置链上 |

`retryOnAuth` 的完整口径：

| 项 | 口径 |
|---|---|
| 字段名 | `retryOnAuth?: boolean`，request-level，仅 `RequestOverrides` 提供 |
| 默认值 | 不传时按方法判定：白名单 `GET` / `PUT` / `HEAD` / `DELETE` 为 `true`，其余方法为 `false` |
| 白名单 | `GET` / `PUT` / `HEAD` / `DELETE`，与 `RETRYABLE_METHODS` 同源 |
| `true` | 显式打开重放：如 POST 确认幂等后传 `true`；白名单方法传 `true` 与默认一致 |
| `false` | 显式关闭重放：即使白名单方法也不重放，登录态失效直接抛 `kind:'auth'` |
| `POST` / `PATCH` | 默认不重放；要重放必须先确认幂等，再由调用点写明 `retryOnAuth: true` |
| `upload` | 固定不重放，没有该字段；文件句柄可能已消费，失败由调用方捕获并提示 |
| 与普通网络 retry 的区别 | 本字段只在「鉴权判定为登录态失效」后生效：重取 token 一次、重发一次、再判一次；网络错误 / 超时 / 取消 / HTTP 5xx 不会因它重试，也不提供通用网络重试 |

重放前置条件：实例配了 `auth`、本次不是 `auth:'none'`。重取 token 失败或重发后仍失效会触发 `onExhausted`（一轮一次），并抛 `kind:'auth'`；`isExpired` 只看响应，不能按 `request.attempt` 分支。

### 返回 / 输出

| 字段 | 类型 | 说明 |
|---|---|---|
| 返回值 | `Promise<T>` | 成功返回响应数据本体，不包 `success` 外壳；`upload<T = unknown>` 同理 |
| 失败 | `HttpError` | `kind` 为 `network` / `http` / `business` / `timeout` / `cancelled` / `hook` / `auth` |
| `HttpError.statusCode` | `number` | HTTP 状态码；网络异常为 `0` |
| `HttpError.data` / `header` / `request` | `unknown` / `Record<string, string>` / `{ url, method }` | 响应体、响应头与请求标识；`cause` 保留原始错误 |

### 示例

```ts
import { createHttp, bearerAuth } from 'mp-taro-kit/core/http'

// getTokenFromStorage / goLogin 是宿主自己的实现，库不假设 token 来源或登录页路由
const api = createHttp({
  baseURL: 'https://api.example.com',
  auth: bearerAuth(() => getTokenFromStorage()),
  onExhausted: (info) => goLogin(info.reason),
})

const profile = await api.get<{ name: string }>('/profile')
// 页面回前台 5 分钟内的复用由消费方自己的 TTL 缓存决定；
// enableCache 只把平台 HTTP 缓存开关打开，不能由 JS 清键或设过期。
await api.get('/profile', { enableCache: true })

// 确认幂等后才显式打开 POST 的鉴权重放
await api.post('/report/view', { data: { id: '42' }, retryOnAuth: true })

// 不管白名单方法，本次失效一律不重放
await api.put('/profile', { data: { name: 'x' }, retryOnAuth: false })
```

### 错误 / 抛出

| 抛出 | 触发 | 说明 |
|---|---|---|
| `HttpError('auth')` | token 失效、重取失败或重发后仍失效 | 重取失败的原始错误在 `cause` |
| `HttpError('http')` | 状态码不在 2xx | 不因 `retryOnAuth` 重放 |
| `HttpError('hook')` | 钩子返回无效值或 `isExpired` 抛错 | `onComplete` 仍会执行 |
| `HttpError`（`kind`: network / timeout / cancelled） | 平台层失败 | 通用网络重试不在本库范围内 |

### 相关

- [导出总览](exports.md)
- [统一配置真源](config.md)
- [平台能力注入](platform.md)

## 更新日志

- 2026-12-09 16:01:27：新增 request-level 字段表，写清 retryOnAuth 默认值、白名单、显式覆盖与网络 retry 边界
