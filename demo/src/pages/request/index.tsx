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
            <Cell title="loading" value="实例默认；不写取配置 runtime.http.loading（默认关）；只计数，界面需自己订阅" />
          </CellGroup>
          <View className="mptk-card__title">使用</View>
          <CellGroup>
            <Cell title="" value="const api = createHttp({...})" />
            <Cell title="" value="api.get(url, options) / post / put / patch / remove / head / request" />
            <Cell title="options.params" value="查询参数；数组支持同名键重复" />
            <Cell title="options.data" value="请求体" />
            <Cell title="options.header" value="请求头；null 表示删除该键" />
            <Cell title="options.timeout" value="单次请求超时时间" />
            <Cell title="options.signal" value="取消信号" />
            <Cell title="options.responseType" value="text / arraybuffer" />
            <Cell title="options.dataType" value="json / text" />
            <Cell title="options.loading" value="单次开关；false 给轮询/埋点，true 单独打开；只有不传才跟随上层" />
            <Cell title="返回值" value="await api.get(...) 返回响应数据本体" />
          </CellGroup>
          <View className="mptk-card__title">失败：HttpError</View>
          <CellGroup>
            <Cell title="" value="network / http / business / timeout / cancelled / hook" />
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
            <Cell title="内置实现" value="bearerAuth(getToken, isExpired)" />
            <Cell title="getToken" value="调用方提供取 token 函数，返回字符串" />
            <Cell title="isExpired" value="调用方判定失效，返回 boolean" />
            <Cell title="生成请求头" value="Authorization: Bearer xxx" />
          </CellGroup>
          <View className="mptk-card__title">自定义鉴权</View>
          <CellGroup>
            <Cell title="" value="auth: { ensureAuth, isExpired }" />
            <Cell title="ensureAuth" value="返回 header map，由库注入" />
            <Cell title="isExpired" value="调用方判定失效，返回 boolean" />
          </CellGroup>
          <View className="mptk-card__title">请求级参数</View>
          <CellGroup>
            <Cell title="auth: 'none'" value="本次请求不注入 token" />
            <Cell title="retryOnAuth" value="失效后是否允许重发" />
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
    return null
  }

  return <DemoPage pageId="request" render={render} />
}
