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
            <Cell title="底层实现" value="注入式 faces.request" />
            <Cell title="对外出口" value="createHttp / bearerAuth" />
          </CellGroup>
          <View className="mptk-card__title">全局配置</View>
          <CellGroup>
            <Cell title="" value="configure(faces, { timeout, debug, headers })" valueSize="sm" />
            <Cell title="baseURL" value="不在这里配，实例里配" />
          </CellGroup>
          <View className="mptk-card__title">定义与使用</View>
          <CellGroup>
            <Cell title="" value="const api = createHttp({ baseURL, auth, hooks })" valueSize="sm" />
            <Cell title="请求" value="api.get(url, options) / post / put / patch / remove / head" />
            <Cell title="baseURL" value="实例基址；绝对 URL 不拼" />
            <Cell title="params" value="query 参数，数组重复 key" />
            <Cell title="data" value="请求体" />
            <Cell title="header" value="大小写归一，null 删键" />
            <Cell title="timeout" value="毫秒；null 用平台默认" />
            <Cell title="signal" value="取消信号，桥接 RequestTask.abort" />
            <Cell title="responseType" value="text / arraybuffer" />
            <Cell title="dataType" value="json / text" />
            <Cell title="结果" value="ok=true data；ok=false error / errorKind" />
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
            <Cell title="自定义" value="auth: { ensureAuth, isExpired, onAuthFailed? }" valueSize="sm" />
            <Cell title="getToken" value="你写：读本地，没有调 API" />
            <Cell title="组装" value="库发 Authorization: Bearer xxx" />
            <Cell title="自定义头" value="ensureAuth 返回 header map，原样塞" />
          </CellGroup>
          <View className="mptk-card__title">失效处理</View>
          <CellGroup>
            <Cell title="isExpired" value="你写规则，库不认任何 flag" />
            <Cell title="重取" value="single-flight，同实例并发只取一次" />
            <Cell title="重发" value="GET / PUT / HEAD / DELETE 自动一次" />
            <Cell title="不重发" value="POST / PATCH，防重复提交" />
            <Cell title="强制重发" value="retryOnAuth: true" />
            <Cell title="跳过 token" value="请求加 auth: 'none'" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-hooks') {
      return (
        <>
          <View className="mptk-card__title">hook 链</View>
          <CellGroup>
            <Cell title="beforeRequest" value="发前，可改 ctx.data / header" />
            <Cell title="onResponse" value="响应后，可改 ctx.data" />
            <Cell title="onError" value="失败时" />
            <Cell title="onComplete" value="收尾，短路也跑" />
          </CellGroup>
          <View className="mptk-card__title">写法</View>
          <CellGroup>
            <Cell title="继续" value="return true" />
            <Cell title="短路" value="return false，后面不跑" />
            <Cell title="改数据" value="ctx.data = 新值，传给下一个" />
            <Cell title="追加" value="hooks: [a, b]" />
            <Cell title="清空" value="hooks: null" />
            <Cell title="自定义" value="hooks: (inherited) => [...]" />
            <Cell title="跳页" value="ctx.faces.reLaunch / switchTab" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-sites') {
      return (
        <>
          <View className="mptk-card__title">多站点</View>
          <CellGroup>
            <Cell title="原则" value="一个站点一个实例" />
            <Cell title="A 站" value="createHttp({ baseURL: 'https://a.com', ... })" valueSize="sm" />
            <Cell title="B 站" value="createHttp({ baseURL: 'https://b.com', ... })" valueSize="sm" />
            <Cell title="隔离" value="token / hooks / 刷新锁全归实例" />
            <Cell title="共享" value="export const apiX，业务 import 使用" />
            <Cell title="复位" value="resetKitForTests() → resetHttpForTests()" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="request" render={render} />
}
