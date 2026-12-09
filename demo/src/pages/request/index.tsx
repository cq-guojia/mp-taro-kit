import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

export default function RequestPage() {
  const render = (id: string) => {
    if (id === 'http-global') {
      return (
        <>
          <CellGroup>
            <Cell title="导出接口" value="createHttp / bearerAuth" />
            <Cell title="平台适配层" value="注入式 faces.request" />
          </CellGroup>
          <CellGroup>
            <Cell title="" value="configure(faces, { timeout, debug, headers })" />
            <Cell title="timeout" value="默认超时时间（毫秒）" />
            <Cell title="debug" value="调试日志开关" />
            <Cell title="headers" value="全局默认请求头" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-basic') {
      return (
        <>
          <View className="mptk-card__title">定义：createHttp(options)</View>
          <CellGroup>
            <Cell title="baseURL" value="实例基础地址；绝对 URL 不参与拼接" />
            <Cell title="auth" value="鉴权配置（bearerAuth 或自定义）" />
            <Cell title="timeout" value="实例超时；未传取 app 入口 core.timeout，再取 runtime.core.timeout" />
            <Cell title="header" value="实例默认请求头" />
            <Cell title="hooks" value="四类生命周期钩子" />
            <Cell title="onExhausted" value="登录态救不回来时回调一次（reason: refresh-failed / still-expired）" />
            <Cell title="loading" value="实例默认；不写取配置 runtime.http.loading（默认关）；只计数，界面需自己订阅" />
            <Cell title="dedupe" value="实例默认；不写取配置 runtime.http.dedupe（默认开）；GET/HEAD 在飞只发一次" />
          </CellGroup>
          <View className="mptk-card__title">使用</View>
          <CellGroup>
            <Cell title="" value="const api = createHttp({...})" />
            <Cell title="" value="api.get(url, options) / post / put / patch / remove / head / request" />
            <Cell title="api.upload" value="upload(url, { filePath, name, formData, onProgress, signal })" />
            <Cell title="upload 超时" value="不吃请求默认值；走平台默认 60 秒，单次可传" />
            <Cell title="upload 失败" value="401 不自动重发；返回体默认按 JSON 解析，解不开原样返回" />
            <Cell title="options.params" value="查询参数；数组支持同名键重复" />
            <Cell title="options.data" value="请求体" />
            <Cell title="options.header" value="请求头；null 表示删除该键" />
            <Cell title="options.timeout" value="单次请求超时时间" />
            <Cell title="options.signal" value="取消信号" />
            <Cell title="options.responseType" value="text / arraybuffer" />
            <Cell title="options.dataType" value="json / text" />
            <Cell title="options.loading" value="单次开关；false 给轮询/埋点，true 单独打开；只有不传才跟随上层" />
            <Cell title="options.enableCache" value="平台 HTTP 缓存开关；仅 weapp/tt，键与过期由服务端响应头决定，不是 JS TTL 缓存" />
            <Cell title="options.dedupe" value="单次去重开关；带 signal 的请求不参与合并" />
            <Cell title="返回值" value="await api.get(...) 返回响应数据本体" />
          </CellGroup>
          <View className="mptk-card__title">失败：HttpError</View>
          <CellGroup>
            <Cell title="" value="network / http / business / timeout / cancelled / hook / auth" />
            <Cell title="statusCode" value="HTTP 状态码；网络异常时为 0" />
            <Cell title="data" value="错误响应体" />
            <Cell title="header" value="响应头" />
            <Cell title="request" value="{ url, method }" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-auth') {
      return (
        <>
          <View className="mptk-card__title">鉴权配置</View>
          <CellGroup>
            <Cell title="内置实现" value="bearerAuth(getToken, isExpired, { scheme, header })" />
            <Cell title="getToken" value="调用方提供取 token 函数，返回字符串" />
            <Cell title="isExpired" value="不传按 401 判定；传了由调用方判定" />
            <Cell title="scheme" value="默认 Bearer；配 'jwt' 即 Authorization: jwt xxx" />
            <Cell title="空 token" value="不发这个头，不产出带尾部空格的 Bearer" />
            <Cell title="失效" value="抛 kind:'auth'；重取 token 后重发会再判一次" />
          </CellGroup>
          <View className="mptk-card__title">自定义鉴权</View>
          <CellGroup>
            <Cell title="" value="auth: { ensureAuth, isExpired }" />
            <Cell title="ensureAuth" value="返回 header map，由库注入" />
            <Cell title="isExpired" value="调用方判定失效，返回 boolean" />
            <Cell title="onExhausted" value="实例级通知：重取失败 / 重发后仍失效，一轮只回调一次" />
          </CellGroup>
          <View className="mptk-card__title">请求级参数</View>
          <CellGroup>
            <Cell title="auth: 'none'" value="本次请求不注入 token" />
            <Cell title="retryOnAuth 默认" value="GET / PUT / HEAD / DELETE 开；POST / PATCH 关" />
            <Cell title="retryOnAuth: true" value="显式开重放；POST 确认幂等后才能传" />
            <Cell title="retryOnAuth: false" value="显式关重放；白名单方法也不重发" />
            <Cell title="upload" value="固定不重发，没有该字段；失败自己捕获提示" />
            <Cell title="网络 retry" value="不提供；网络错 / 超时 / 取消 / HTTP 5xx 都不自动重试" />
            <Cell title="重放流程" value="重取 token → 重发一次 → 再判一次；仍失效 onExhausted 一次" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-hooks') {
      return (
        <>
          <View className="mptk-card__title">定义：hooks</View>
          <CellGroup>
            <Cell title="beforeRequest" value="发送前触发，可改 ctx.data / header" />
            <Cell title="onResponse" value="响应后触发，可改 ctx.data" />
            <Cell title="onError" value="失败时触发" />
            <Cell title="onComplete" value="请求结束时触发" />
          </CellGroup>
          <View className="mptk-card__title">hook 写法</View>
          <CellGroup>
            <Cell title="继续" value="return true" />
            <Cell title="短路" value="return false，后续钩子不执行" />
            <Cell title="修改数据" value="ctx.data = 新值" />
          </CellGroup>
          <View className="mptk-card__title">请求级覆盖</View>
          <CellGroup>
            <Cell title="数组" value="hooks: [a, b] 追加至已有链" />
            <Cell title="null" value="hooks: null 清空继承链" />
            <Cell title="函数" value="hooks: (inherited) => [...] 重新计算" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-cache') {
      return (
        <>
          <View className="mptk-card__title">缓存参数（GET / HEAD）</View>
          <CellGroup>
            <Cell title="createHttp.defaultCacheFor" value="缓存默认时长；只给 cacheFor:true 与 force 取值，不默认开启缓存" />
            <Cell title="cacheFor" value="不传 = 不缓存；true = 用实例默认时长；数字 = 指定时长" />
            <Cell title="force" value="跳过读缓存，成功后按本次数字或实例默认时长回写" />
            <Cell title="cacheScope" value="实例级身份作用域；不传取鉴权头指纹（换 token 即换键）" />
            <Cell title="maxCacheEntries" value="实例内存上限；默认 100 条，满了淘汰最久未用" />
          </CellGroup>
          <View className="mptk-card__title">主动失效</View>
          <CellGroup>
            <Cell title="invalidates" value="写请求声明要清的 URL 前缀；2xx 后自动执行，失败不清" />
            <Cell title="api.invalidateCache" value="手动兜底：传 URL 前缀；不传清空实例全部缓存" />
            <Cell title="登出" value="api.invalidateCache()，避免下一个账号读到旧数据" />
          </CellGroup>
          <View className="mptk-card__title">命中口径</View>
          <CellGroup>
            <Cell title="不发网络" value="返回上次成功值；beforeRequest / 鉴权 / onComplete 照跑" />
            <Cell title="onResponse" value="命中不再重跑；缓存里存的就是它处理后的最终值" />
            <Cell title="键" value="方法 + 最终 URL（含 params，键排序归一）+ 请求体 + 显式头 + 身份 scope + responseType/dataType（归一：显式默认=不写）" />
            <Cell title="回写裁决" value="按发送序裁决，强刷不被更早发出的旧响应覆盖；失效只按 URL 前缀压制" />
            <Cell title="命中引用" value="与缓存共享同一引用，按只读对待；要改先复制" />
            <Cell title="TTL 归属" value="写入时定寿命；读取按条目自己的过期时间，本次传的 TTL 不参与判定" />
            <Cell title="不缓存" value="失败 / 取消 / hook 短路；无法稳定序列化的请求体" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="request" render={render} />
}
