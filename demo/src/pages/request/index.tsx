import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

export default function RequestPage() {
  const render = (id: string) => {
    if (id === 'http-basic') {
      return (
        <>
          <CellGroup>
            <Cell title="对外出口" value="createHttp / bearerAuth" />
            <Cell title="底层" value="注入式 faces.request" />
          </CellGroup>
          <View className="mptk-card__title">全局配置</View>
          <CellGroup>
            <Cell title="" value="configure(faces, { timeout, debug, headers })" valueSize="sm" />
            <Cell title="timeout" value="默认超时毫秒" />
            <Cell title="debug" value="调试日志开关" />
            <Cell title="headers" value="全局默认请求头" />
          </CellGroup>
          <View className="mptk-card__title">定义：createHttp(options)</View>
          <CellGroup>
            <Cell title="baseURL" value="实例基址，绝对 URL 不拼" />
            <Cell title="auth" value="token 配置（bearerAuth 或自定义）" />
            <Cell title="timeout" value="实例超时，覆盖全局" />
            <Cell title="header" value="实例默认请求头" />
            <Cell title="hooks" value="四类 hook" />
          </CellGroup>
          <View className="mptk-card__title">使用</View>
          <CellGroup>
            <Cell title="" value="const api = createHttp({...})" valueSize="sm" />
            <Cell title="请求" value="api.get(url, options) / post / put / patch / remove / head / request" valueSize="sm" />
            <Cell title="options.params" value="query 参数，数组重复 key" />
            <Cell title="options.data" value="请求体" />
            <Cell title="options.header" value="请求头，null 删键" />
            <Cell title="options.timeout" value="单次超时" />
            <Cell title="options.signal" value="取消信号" />
            <Cell title="options.responseType" value="text / arraybuffer" />
            <Cell title="options.dataType" value="json / text" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-auth') {
      return (
        <>
          <View className="mptk-card__title">token 配置</View>
          <CellGroup>
            <Cell title="内置" value="bearerAuth(getToken, isExpired)" />
            <Cell title="getToken" value="读本地，没有调 API；返回 token 字符串" />
            <Cell title="isExpired" value="判定响应是否失效，返回 boolean" />
            <Cell title="生成" value="Authorization: Bearer xxx" />
          </CellGroup>
          <View className="mptk-card__title">自定义</View>
          <CellGroup>
            <Cell title="" value="auth: { ensureAuth, isExpired, onAuthFailed? }" valueSize="sm" />
            <Cell title="ensureAuth" value="返回 header map，原样注入" />
            <Cell title="isExpired" value="自定义失效规则" />
            <Cell title="onAuthFailed" value="失败通知" />
          </CellGroup>
          <View className="mptk-card__title">请求级参数</View>
          <CellGroup>
            <Cell title="auth: 'none'" value="本次不带 token" />
            <Cell title="retryOnAuth" value="是否允许失效后重发" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-hooks') {
      return (
        <>
          <View className="mptk-card__title">定义：hooks</View>
          <CellGroup>
            <Cell title="beforeRequest" value="发前，改 ctx.data / header" />
            <Cell title="onResponse" value="响应后，改 ctx.data" />
            <Cell title="onError" value="失败时" />
            <Cell title="onComplete" value="收尾" />
          </CellGroup>
          <View className="mptk-card__title">hook 写法</View>
          <CellGroup>
            <Cell title="继续" value="return true" />
            <Cell title="短路" value="return false，后面不跑" />
            <Cell title="改数据" value="ctx.data = 新值" />
            <Cell title="跳页" value="ctx.faces.reLaunch / switchTab" />
          </CellGroup>
          <View className="mptk-card__title">请求级覆盖</View>
          <CellGroup>
            <Cell title="数组" value="hooks: [a, b] 追加" />
            <Cell title="null" value="hooks: null 清空" />
            <Cell title="函数" value="hooks: (inherited) => [...]" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="request" render={render} />
}
