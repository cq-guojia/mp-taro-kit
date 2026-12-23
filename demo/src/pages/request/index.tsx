import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function RequestPage() {
  const render = (id: string) => {
    if (id === 'http-global') {
      return (
        <>
          <CellGroup>
            <Cell title="导出接口" value="http.createHttp / http.bearerAuth" />
            <Cell title="平台适配层" value="app.createKitApp 内部 platform.configure(faces)" />
          </CellGroup>
          <CellGroup>
            <Cell title="配置来源" value="kit.config.mjs runtime.request" />
            <Cell title="runtime.request.timeout" value="超时（毫秒）" />
            <Cell title="runtime.request.headers" value="默认请求头（整表覆盖）" />
            <Cell title="runtime.http.dedupe" value="并发去重（默认开）" />
            <Cell title="runtime.http.loading" value="请求自动等待计数" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-basic') {
      return (
        <>
          <View className="mptk-card__title">定义：http.createHttp(options)</View>
          <CellGroup>
            <Cell title="baseURL" value="基础地址" />
            <Cell title="auth" value="鉴权配置" />
            <Cell title="timeout" value="实例超时" />
            <Cell title="header" value="实例请求头" />
            <Cell title="hooks" value="四类钩子" />
            <Cell title="loading" value="等待计数" />
            <Cell title="defaultCacheFor" value="缓存默认时长" />
            <Cell title="cacheScope" value="缓存身份范围" />
            <Cell title="maxCacheEntries" value="缓存条数上限" />
          </CellGroup>
          <View className="mptk-card__title">使用</View>
          <CellGroup>
            <Cell title="" value="http.createHttp(options)" />
            <Cell title="" value="get / post / put / patch / remove / head / request" />
            <Cell title="params" value="查询参数" />
            <Cell title="data" value="请求体" />
            <Cell title="header" value="请求头" />
            <Cell title="timeout" value="单次超时" />
            <Cell title="signal" value="取消信号" />
            <Cell title="responseType" value="传输口径" />
            <Cell title="dataType" value="解析口径" />
            <Cell title="loading" value="单次计数" />
            <Cell title="返回值" value="Result<T>（success / data / error）" />
          </CellGroup>
          <View className="mptk-card__title">缓存</View>
          <CellGroup>
            <Cell title="cacheFor" value="缓存时长" />
            <Cell title="force" value="跳过缓存" />
            <Cell title="invalidates" value="写后清缓存" />
            <Cell title="invalidateCache" value="手动清缓存" />
            <Cell title="enableCache" value="平台缓存" />
          </CellGroup>
          <View className="mptk-card__title">失败：Result.error</View>
          <CellGroup>
            <Cell title="" value="network / http / business / auth / timeout / cancelled / hook" />
            <Cell title="code" value="HTTP 状态码（statusCode > 0）" />
            <Cell title="message" value="错误说明" />
            <Cell title="detail" value="错误响应体（err.data）" />
            <Cell title="cause" value="原始 HttpError" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-auth') {
      return (
        <>
          <View className="mptk-card__title">鉴权配置</View>
          <CellGroup>
            <Cell title="内置实现" value="http.bearerAuth(getToken)" />
            <Cell title="可配" value="header / scheme" />
            <Cell title="isExpired" value="默认按 401" />
          </CellGroup>
          <View className="mptk-card__title">自定义鉴权</View>
          <CellGroup>
            <Cell title="" value="auth: { ensureAuth, isExpired }" />
            <Cell title="ensureAuth" value="返回鉴权头" />
            <Cell title="isExpired" value="判失效" />
          </CellGroup>
          <View className="mptk-card__title">请求级参数</View>
          <CellGroup>
            <Cell title="auth: false" value="不注入 token" />
            <Cell title="retryOnAuth" value="失效重发" />
            <Cell title="onExhausted" value="失效到底通知" />
          </CellGroup>
        </>
      )
    }
    if (id === 'http-hooks') {
      return (
        <>
          <View className="mptk-card__title">定义：hooks</View>
          <CellGroup>
            <Cell title="beforeRequest" value="发送前" />
            <Cell title="onResponse" value="响应后" />
            <Cell title="onError" value="失败时" />
            <Cell title="onComplete" value="结束时" />
          </CellGroup>
          <View className="mptk-card__title">hook 写法</View>
          <CellGroup>
            <Cell title="继续" value="true" />
            <Cell title="短路" value="false" />
            <Cell title="改数据" value="ctx.data" />
          </CellGroup>
          <View className="mptk-card__title">请求级覆盖</View>
          <CellGroup>
            <Cell title="数组" value="追加" />
            <Cell title="null" value="清空" />
            <Cell title="函数" value="重算" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="request" render={render} />
}
