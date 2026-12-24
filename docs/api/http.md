# HTTP 请求契约

## 接口 / 导出

`mp-taro-kit/http` 默认导出 `http` 门面对象（8 个运行时值：`createHttp` / `configureHttp` / `getHttp` / `bearerAuth` / `HttpError` / `normalizeError` / `isCancelled` / `RETRYABLE_METHODS`），类型（含 `AuthErrorReason`）继续具名。

`http.createHttp(options)` 返回实例；`instance.request(config)` 与 `get` / `post` / `put` / `patch` / `remove` / `head` 统一返回 `Promise<Result<T>>`：2xx 且 hooks 未抛错为成功，其余为失败对象，不抛 `http.HttpError`；参数非法等开发者缺陷照抛 `TypeError`。`instance.invalidateCache(urls?)` 手动清请求缓存。`instance.upload(url, overrides)` 复用同一链路，返回 `Promise<Result<T>>`。鉴权助手是 `http.bearerAuth(getToken, isExpired?, { header?, scheme? })`。平台原生 HTTP 不另作封装，业务直接调 Taro。导出面与子路径见[导出总览](exports.md)。

一站点一实例：token、hooks、`onExhausted`、在飞去重表都归实例；平台能力由 `platform.configure(faces)` 注入，库不 `import Taro`。

### 应用级命名实例

不用 `createKitApp` 的宿主也能在应用入口配一次命名实例表，任意模块按名取同一个 `HttpInstance`：

```ts
import http from 'mp-taro-kit/http'

// 应用入口（或在 createKitApp 的 http 选项里配，见[应用级接入](app.md)）
http.configureHttp({
  instances: {
    api: { baseURL: 'https://api.example.com', auth: http.bearerAuth(() => getToken()) },
    file: { baseURL: 'https://file.example.com' },
  },
})

// 任意业务模块：拿到的是完整实例，request / get / post / upload / invalidateCache 全在
await http.getHttp('api').get('/profile')
await http.getHttp('file').upload('/up', { filePath, name: 'file' })
```

口径：

- **无默认实例**：只有 `instances` 这张命名表，按名字取；默认对象不挂 `get` / `post` / `upload` 顶层散函数。`http.createHttp()` 保留作运行时动态实例（多租户 / 运行时才知道 baseURL）的逃生口，不进全局表。
- **实例隔离**：每个命名实例独立持有 baseURL、auth、hooks、缓存、在飞去重表与鉴权在飞；`http.getHttp('api').invalidateCache()` 只清 api 的缓存，登出要多实例分别按名清。
- **原子替换**：`http.configureHttp` 先建好并校验全部实例再整体换表；任一实例 options 非法（如 `baseURL` 非字符串）当场抛错，旧表原样保留。旧实例上在飞的请求仍按旧实例完成，旧缓存随旧实例丢弃。
- **未配置名字**：`http.getHttp(name)` 抛错并在消息里列出当前可用名字（空表显示「无」）。
- **配置生效时机**：走 `app.createKitApp` 的 `http: withHttp({ instances })` 选项时，在 `platform.configure(createTaroFaces())` 之后、`startStartup` 之前生效，`startup.init` 里即可 `http.getHttp(name)` 发请求；用独立指纹去重，配置没变不重建（保留缓存 / 去重 / 鉴权状态），变化才整体替换，不传 `http` 不碰已有注册表。低层宿主自己调 `http.configureHttp` 不受指纹约束，每次调用都整体替换。
- `runtime.request` / `runtime.http` 同样作用于命名实例：超时、默认头与 `loading` / `dedupe` 默认值按「单次 > 实例 > 配置」解析，见[统一配置](config.md)。
- `resetKitForTests()` 清空命名实例表；`http.createHttp()` 单独建的实例不受复位影响（同下）。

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
| `cacheFor` | `number \| true` | 否 | 仅 GET / HEAD；不传 = 不缓存；`true` 需实例 `defaultCacheFor`；`0` / 负数 / `false` 抛 `TypeError`；`upload` 不支持 | JS 级 TTL：写入后存活这么久；`Infinity` 表示实例存活期内不过期；只影响写入，不给已有条目续命 |
| `force` | `boolean` | 否 | 仅 GET / HEAD；需要本次 `cacheFor` 数字或实例 `defaultCacheFor`；`upload` 不支持 | 跳过读缓存，成功后仍按同一时长回写；不参与在飞去重 |
| `invalidates` | `readonly string[]` | 否 | 仅写请求；GET / HEAD 传它抛 `TypeError`；`upload` 不支持 | 写请求 2xx 后按规范化后的最终 URL 前缀清 GET 缓存并摘同前缀在飞条目；失败不清 |
| `auth` | `false` | 否 | 只有 `false` 是有效覆盖，不传 = 继承实例鉴权 | 本次跳过 token 注入；取 token 的端点必须传 `false` 防递归 |
| `refreshOnExpired` | `boolean` | 否 | 仅 `auth` 生效且判定过期时生效；实例可配默认 | 过期时是否刷新一次凭证；默认 `true`；`upload` 支持 |
| `retryOnExpired` | `boolean` | 否 | 刷新成功后生效；不传按方法白名单 | 是否重发原请求一次；原 `retryOnAuth` 改名；`upload` 不暴露该字段，固定不重发 |
| `loading` | `boolean` | 否 | `false` 是有效覆盖 | 只控制全局等待计数，界面由消费端订阅 |
| `hooks` | `{ beforeRequest?, beforeSend?, onResponse?, onError?, onComplete? }` | 否 | 数组追加 / `null` 清空 / 函数重算 | 单次补丁叠加到实例与配置链上 |

### 过期处理：先刷新，再决定重发

只在实例配了 `auth`、本次不是 `auth:false`、且 `isExpired` 判定过期时生效。两个参数各管一步：

| 参数 | 位置 | 默认 | 负责 |
|---|---|---|---|
| `refreshOnExpired` | `RequestOverrides` + `HttpInstanceOptions` | `true` | 过期时是否调用 `ensureAuth('expired')` 刷新一次凭证（实例 `expired` 单飞） |
| `retryOnExpired` | `RequestOverrides`，原 `retryOnAuth` 改名 | 白名单 `GET` / `PUT` / `HEAD` / `DELETE` 为 `true`，其余与 `upload` 为 `false` | 刷新成功后是否重发原请求一次 |

| `refreshOnExpired` | `retryOnExpired` | 行为 |
|---|---|---|
| `true` | `true` | 刷新 → 重发一次 → 再判一次是否过期，仍过期按 `still-expired` |
| `true` | `false` | 刷新 → 不重发 → 返回 `kind:'auth'`、`cause.reason='token-refreshed'`「登录态已刷新，请重试」 |
| `false` | 任意 | 不刷新；重发以刷新为前提，所以也不重发，直接返回 `reason='token-expired'` 的 `auth` 失败 |

- `refreshOnExpired` 默认 `true`：POST / PATCH / upload 默认走「刷新但不重发」，调用方确认幂等后才在请求上写 `retryOnExpired: true`；`upload` 不暴露 `retryOnExpired`，传了按禁传字段拒绝。
- 刷新失败（`ensureAuth('expired')` 抛错、返回空头、或返回与本次发送等价的旧凭证）按认证失败处理：触发 `onExhausted`（一轮一次，`reason:'refresh-failed'`）并返回 `kind:'auth'`、`cause.reason='refresh-failed'`；刷新成功不触发 `onExhausted`，也不写缓存、不执行 `invalidates`。
- 该路径只处理登录态过期，不做通用网络重试：网络错误 / 超时 / 取消 / HTTP 5xx 不会触发刷新或重发。
- `isExpired` 只看响应（`statusCode` / `data` / `header`），不能按 `request.attempt` 分支；`ctx.auth.exhausted` 表示「本次判定后已无刷新机会」：`refreshOnExpired:false` 首次为 `true`，`refreshOnExpired:true` 首次为 `false`，`retryOnExpired:true` 重发后二次判定为 `true`。

### 请求钩子：beforeRequest 与 beforeSend

| 钩子 | 时机 | 次数 | 用途 |
|---|---|---|---|
| `beforeRequest` | 逻辑请求建立后、鉴权注入前、缓存查询前 | 每逻辑请求 1 次（命中缓存也跑） | 日志 / 埋点、改 `data`、加固定业务头、拦截短路 |
| `beforeSend` | 每次真正调用平台发送前，最终头（含鉴权头）已拼好 | 每次实际发送 1 次：首发 `attempt=1`、过期重发 `attempt=2`、upload 一次；缓存命中、被去重合并、过期不重发均 0 次 | 时间戳 / 签名 / nonce 等每次发送都可能变的报文头 |
| `ensureAuth('expired')` | 过期刷新时 | 单飞一次 | 只刷新凭证并返回鉴权头，不计算签名 |

- `beforeSend` 的 `ctx`：`attempt`（`1` / `2`）、`url`（实际发送 URL，含 `params`）、`header`（本次最终头，含 `beforeRequest` 改动与鉴权头，键小写，可直接改）、`data`（只读，改不生效）、`state`（与 `beforeRequest` 等共享的跨尝试状态）。
- `beforeSend` 对 `ctx.header` 的修改只作用于本次发送，不回写共享 `header`，也不改变 `onResponse` 等后续钩子看到的请求头；库注入的鉴权头在 `beforeSend` 之后仍按最高优先级合并，`beforeSend` 不能覆盖 `Authorization`；要自己控制鉴权头用 `auth: false`。
- 返回 / 抛错与其它请求钩子一致：`false` 短路为 `kind:'hook'`，抛 `HttpError` 原样透传，普通 Error 归 `hook`；不触发 `onExhausted`。
- `beforeRequest` / `beforeSend` 注入的 `TS` / 签名 / trace id 等易变头都不进入缓存键与去重键（见下方「请求缓存」）。

### 请求缓存

实例 `createHttp({ defaultCacheFor })` 只提供「缓存默认时长」，**不隐式开启缓存**：不写 `cacheFor` 的请求一律不读不写。

| 写法 | 行为 |
|---|---|
| `api.get(url)` | 不读不写缓存 |
| `api.get(url, { cacheFor: true })` | 用实例 `defaultCacheFor`；实例没配抛 `TypeError` |
| `api.get(url, { cacheFor: 60000 })` | 用指定时长（毫秒） |
| `api.get(url, { force: true })` | 跳过读缓存，成功后按 `defaultCacheFor` 回写 |
| `api.get(url, { cacheFor: 60000, force: true })` | 跳过读，成功后按本次 60 秒回写 |
| `api.post(url, { invalidates: ['/user'] })` | 2xx 后按 `/user` 前缀清 GET 缓存；失败不清 |
| `api.invalidateCache('/user')` / `api.invalidateCache()` | 手动清前缀 / 清空实例全部缓存（登出可用） |

口径：

- 只缓存成功响应；失败 / 取消 / hook 短路不写。
- `cacheFor` 是**写入时寿命**：TTL 从成功写回那一刻起算，网络耗时不计入；读取只看条目自己的过期时间，本次传的时长不会改变已有条目的寿命。一个接口只应有一个 TTL；要不同新鲜度用不同 URL / 参数或 `force`。
- 缓存键只含方法、最终 URL（含 `params`，键内按参数键排序归一，不改实际发送 URL）、请求体、显式请求头、身份 scope，以及 `responseType` / `dataType`（按归一口径入键：显式写 `dataType:'json'` / `responseType:'text'` 与不写等价）；`beforeRequest` / `beforeSend` 注入的 `TS` / 签名 / trace id 不进键，否则每请求必 miss。归一后 `dataType:'json'` 与 `'text'`、`responseType:'text'` 与 `'arraybuffer'` 仍是不同的键。
- 身份 scope 默认取鉴权头指纹，换 token 即换键，不会串号；实例 `cacheScope` 可传固定值或函数覆盖。
- 并发去重键与缓存键同源：方法、URL（含 `params`）、请求体、**调用方显式写的头**、身份 scope、最终 `authorization`（hook 里换 token 也能分键）与 `timeout` / `responseType` / `dataType` / `enableCache`；`beforeRequest` / `beforeSend` 注入的签名 / 时间戳 / trace id 不进键，否则每请求签名就等于把去重关掉。显式头仍分键；只在 hook 里按租户 / 灰度改其它头的请求不会自动分键，需要按身份区分时用实例 `cacheScope`（它同时决定缓存键与去重键的 scope）。失效（`invalidateCache`、写请求的 `invalidates`）同时摘掉同前缀的在飞条目，否则失效后新发的同键 GET 会拿回失效前的旧响应。
- 命中不重跑 `onResponse`；`beforeRequest`、鉴权注入、`onComplete` 与全局等待计数照常执行，`beforeSend` 不执行。命中值与缓存条目共享同一个引用，按只读对待；要改先复制，直接改会污染后续命中。
- 回写按发送序裁决，后发出的强刷不会被更早发出的旧响应覆盖；失效按**规范化后的最终 URL 前缀**匹配：`invalidateCache` 与写请求 `invalidates` 的前缀、缓存记录、晚到回写判断、在飞去重条目全部共用同一套 query 按键排序归一（与缓存键同口径），query 顺序不同也命中，不相干前缀不压制在飞回写。归一只用于比对，实际发送 URL 不变；路径前缀语义不变（`/user` 仍匹配 `/user?...`），要清一族就传不带 query 的路径前缀。
- 存储在实例内存（默认 100 条，LRU，满了淘汰最久未用），不跨冷启动；实例 `maxCacheEntries` 可调。
- `resetKitForTests()` 只复位全局槽与单例，不触碰已创建 `createHttp()` 实例的缓存；测试要么每例新建实例，要么显式调用该实例的 `invalidateCache()`。
- 请求体无法稳定序列化（二进制 / 类实例 / 循环引用）时放弃本次缓存：请求照常发送，但不读旧条目也不写新条目，避免不同内容撞成假命中。
- 平台 `enableCache` 是另一套：缓存键、过期、失效由平台与服务端响应头控制，JS 侧看不见也清不了，不能替代这里的 JS 级缓存。去重键只把「不写」与显式 `false` 视为同一口径，显式 `true` 仍是不同键；实际透传给平台的字段保持原值。
- `upload` 不接受 `cacheFor` / `force` / `invalidates` / `enableCache` / `dedupe` / `retryOnExpired` 等请求字段；JS 侧显式传入按 `TypeError` 拒绝，不静默忽略；`refreshOnExpired` 可用，默认同样为 `true`。

### 返回 / 输出

`createHttp` 的所有请求方法（含 `upload`）统一返回 `Promise<Result<T>>`，底座只判请求是否成功，不解析服务端业务信封；`Result` / `ResultError` / `createResult` / `toResult` 可从 `mp-taro-kit/js-utils/result` 单独引用。

| 场景 | `success` | `data` | `error` |
|---|---|---|---|
| 2xx 且 hooks 未抛错 | `true` | hooks 处理后的最终响应体 | `{ kind: '', message: '' }` |
| 网络 / 超时 / 取消 | `false` | `undefined` | `kind` 为 `network` / `timeout` / `cancelled`，`code` 省略 |
| HTTP 非 2xx | `false` | `undefined` | `kind: 'http'`，`code` 为状态码，`detail` 为响应体 |
| 鉴权失效 | `false` | `undefined` | `kind: 'auth'`，`code` 为状态码（`statusCode > 0` 才写），`cause.reason` 区分原因 |
| hook 抛 `HttpError` | `false` | `undefined` | 原样映射 `kind` / `message`，`detail = err.data`，`cause` 为原 `HttpError` |
| 参数非法 `TypeError` | — | — | 原样抛出，不折成 `Result` |

`error.cause` 保留完整 `HttpError`（含 `header` / `request` / `statusCode`）；`code` 只在 `statusCode > 0` 时填写。`invalidateCache` 仍是同步 `void`。

鉴权失败在 `HttpError` 上带标准化 `reason`（类型 `AuthErrorReason`），宿主用 `error.cause.reason` 判定，不解析响应体 `detail`：

| `reason` | 含义 | `onExhausted` |
|---|---|---|
| `token-expired` | 判定过期但 `refreshOnExpired:false`，未刷新未重发 | 不触发 |
| `token-refreshed` | 已刷新凭证但 `retryOnExpired:false` 未重发，调用方应重试本次业务操作 | 不触发 |
| `refresh-failed` | 刷新抛错、返回空头或返回与本次发送等价的旧凭证 | 触发一次 |
| `still-expired` | 刷新并重发后仍被判定过期 | 触发一次 |

### 示例

```ts
import http from 'mp-taro-kit/http'

// getTokenFromStorage / goLogin 是宿主自己的实现，库不假设 token 来源或登录页路由
const api = http.createHttp({
  baseURL: 'https://api.example.com',
  auth: http.bearerAuth(() => getTokenFromStorage()),
  onExhausted: (info) => goLogin(info.reason),
  defaultCacheFor: 5 * 60_000, // 只是默认时长，不默认开启缓存
  // refreshOnExpired 默认就是 true；要彻底关闭过期刷新可在实例或单次请求写 false
  hooks: {
    // 每次真正发送前重算时间敏感签名头（首发与过期重发都会执行）
    beforeSend: [(ctx) => {
      ctx.header.ts = String(Date.now())
      ctx.header.crypto = signRequest(ctx.data, ctx.header.ts)
    }],
  },
})

const profile = await api.get<{ name: string }>('/profile') // 不传 = 不缓存
if (!profile.success) {
  console.log(profile.error.kind, profile.error.code, profile.error.message)
  if (profile.error.cause instanceof http.HttpError && profile.error.cause.reason === 'token-refreshed') {
    // 凭证已刷新但本请求按策略未重发，业务层重新发起即可
  }
} else {
  console.log(profile.data.name)
}
await api.get<{ name: string }>('/profile', { cacheFor: true }) // 5 分钟内复用
await api.get<{ name: string }>('/profile', { force: true }) // 强刷，仍按默认时长回写
await api.post('/profile', { data: { name: 'x' }, invalidates: ['/profile'] }) // 写成功清前缀
// enableCache 只把平台 HTTP 缓存开关打开，缓存键 / 过期 / 失效由平台控制，JS 清不了
await api.get('/profile', { enableCache: true })

// POST / PATCH / upload 默认「过期只刷新不重发」，返回 token-refreshed 由业务层重试；
// 确认幂等后才显式打开 POST 的过期重发
await api.post('/report/view', { data: { id: '42' }, retryOnExpired: true })

// 本次失效不刷新也不重发
await api.put('/profile', { data: { name: 'x' }, refreshOnExpired: false })
```

### 错误 / 失败

请求失败不再抛出，统一落进 `Result` 的 `error`；下表是 `error.kind` 与 `error.cause` 中 `HttpError` 的对应关系。

| `error.kind` | 触发 | 说明 |
|---|---|---|
| `auth` | token 失效、刷新失败、刷新后未重发或重发后仍失效 | `error.cause` 为 `HttpError`，`reason` 取 `token-expired` / `token-refreshed` / `refresh-failed` / `still-expired`；刷新失败的原始错误在 `error.cause.cause` 上 |
| `http` | 状态码不在 2xx | 不因 `refreshOnExpired` / `retryOnExpired` 重放 |
| `business`（或宿主自定义 `kind`） | `beforeRequest` / `beforeSend` / `onResponse` / `isExpired` 中主动抛 `HttpError` | **原样透传**：kind / message / data / cause 一律不改写 |
| `hook` | 钩子返回非法值，或钩子抛普通 `Error` / 非 Error 值 | 原始 message 保留，原始错误在 `cause`；`onComplete` 仍会执行 |
| `network` / `timeout` / `cancelled` | 平台层失败 | 通用网络重试不在本库范围内 |

仍会直接抛出的只有开发者契约违例：`createHttp` / `configureHttp` 的 `baseURL` 非字符串、`configureHttp` 的 `instances` 非普通对象、`http.getHttp(name)` 名字未配置，以及请求参数非法 `TypeError`；这些不折成 `Result`。

钩子抛错的语义对齐 ky / ofetch / axios：响应钩子抛出的错误直接成为本次请求的失败原因，不会被替换成 `invalid-hook-return`。服务端信封可以在 `onResponse` 里一次拆完：成功时把 `ctx.data` 换成业务数据；业务失败时抛 `HttpError('business', msg, { data: body })`，把整个信封留在 `detail` 里（含 `flag`）。调用方拿到的 `result.error` 就是这条错误（`kind` / `message` / `detail` / `cause`）：

```ts
import http from 'mp-taro-kit/http'

const api = http.createHttp({
  baseURL: 'https://api.example.com',
  hooks: {
    onResponse: [(ctx) => {
      const body = ctx.data as { flag: number; msg?: string; data: unknown }
      if (body.flag !== 0) {
        throw new http.HttpError('business', body.msg ?? `业务失败(${body.flag})`, { data: body })
      }
      ctx.data = body.data
    }],
  },
})
```

`onError` / `onComplete` 是旁路观察钩子：它们抛错不影响请求结果，也不会替换失败原因。

### 相关

- [导出总览](exports.md)
- [统一配置真源](config.md)
- [平台能力注入](platform.md)

## 更新日志

- 2026-12-09 16:01:27：新增 request-level 字段表，写清 retryOnAuth 默认值、白名单、显式覆盖与网络 retry 边界
- 2026-12-09 16:43:29：当时曾临时注明「当前版本不提供 JS 级 TTL、由底座后续版本提供」；该口径已被 17:27 的请求级缓存落地取代，仅作历史记录，不代表现状
- 2026-12-09 17:27:00：请求级 JS TTL 缓存落地：补 `cacheFor` / `force` / `invalidates` / `invalidateCache` 字段表、请求缓存口径与示例，实例参数为 `defaultCacheFor`（只作默认时长，不隐式开启缓存）
- 2026-12-09：缓存键补参数键序与传输口径归一口径、命中值只读契约、按发送序与 URL 前缀裁决回写；补 upload 拒绝缓存字段的运行时口径
- 2026-12-09 21:25:49：补写 TTL 起算点、失效前缀原序匹配、不可序列化请求体与复位边界
- 2026-12-11：请求级 `auth` 从 `'none'` 字符串收敛为 `false`：不传 = 继承实例鉴权，显式 `false` 跳过 token 注入与失效重发；取 token 端点传 `false` 防递归
- 2026-12-12：钩子抛错语义对齐 ky / ofetch / axios：`onResponse` / `beforeRequest` / `isExpired` 抛出的 `HttpError` 原样成为失败原因，普通 Error 保留 message 并挂 `cause`；补信封拆壳示例
- 2026-12-16 17:41:48：去重键改用稳定身份（只取调用方显式头 + 鉴权指纹 / `cacheScope`，不再纳入 `beforeRequest` 注入的签名头），失效同时摘掉在飞去重条目；`requestId` 序列改为跨副本共享
- 2026-12-17：应用级命名实例注册表：`http.configureHttp({ instances })` / `http.getHttp(name)`（跨副本单例 `core/http-registry`），无默认实例 / 门面 / 顶层散函数；各实例独立缓存 / 去重 / 鉴权；原子替换 + 未配置名字列可用名；`createHttp` 入口校验 `baseURL` 必须为字符串（空串允许）
- 2026-12-17：失效口径与缓存键统一——`invalidateCache` / 写请求 `invalidates` 的前缀、缓存记录匹配、晚到回写判断与在飞摘除统一按 `canonicalUrl`（query 按键排序）比对，query 顺序不同也命中；路径前缀语义不变，实际发送 URL 不变
- 2026-12-18：HTTP 契约改为直接返回 `Result<T>`：`createHttp` 的 `request` / `get` / `post` / `put` / `patch` / `remove` / `head` / `upload` 统一返回 `Result`，不再抛 `HttpError`（`HttpError` 作为 `error.cause` 保留，hooks 仍抛它）；`code` 仅 `statusCode > 0`、`detail = err.data`，非 `HttpError` 的 `TypeError` 照抛；移除 `createResultHttp` / `toResultHttp` / `HttpResultInstance` 并行入口
- 2026-12-18：删除平台直通层 `platformRequest` / `platformGet` / `platformPost` / `platformPut` / `platformPatch` / `platformDelete`（含 `PlatformCallOptions` / `PlatformResult`）与公开 `joinUrl`；平台原生 HTTP 由业务直接调 Taro，内部 `PlatformFaces.request` 仍供 `createHttp` 使用
- 2026-12-18：修正 `onResponse` 拆信封示例：先判 `flag`，成功再改 `ctx.data`，业务失败抛 `HttpError('business', msg, { data: body })` 以保留服务端 `flag`
- 2026-12-23 12:46:53：http 出口改默认门面对象，应用级装配改 withHttp
- 2026-12-23 13:19:06：平台注入与配置生效时机改述为 `platform.configure` 默认点用
- 2026-12-24 09:56:38：过期处理改为 refreshOnExpired / retryOnExpired 两步；新增 beforeSend 每次实际发送前钩子与 HttpError.reason 标准化
- 2026-12-24 13:32:03：示例签名头改用小写键，接口说明补 AuthErrorReason 具名类型
