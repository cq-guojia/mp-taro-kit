import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

export default function WeappPage() {
  const render = (id: string) => {
    if (id === 'weapp-call') {
      return (
        <>
          <View className="mptk-card__title">返回值</View>
          <CellGroup>
            <Cell title="" value="{ success: true, data }" valueSize="sm" />
            <Cell title="" value="{ success: false, error }" valueSize="sm" />
          </CellGroup>
          <View className="mptk-card__title">规则</View>
          <CellGroup>
            <Cell title="success" value="只表示调用层没抛错、没 reject" />
            <Cell title="data" value="微信返回值原样透传，不改字段" />
            <Cell title="error" value="同步抛错与 reject 的值原样透传" />
            <Cell title="不解析 errMsg" value="会 reject 的取消与真失败同为 success: false" />
            <Cell title="参数" value="按位置透传，setStorageSync(key, data) 直接传" />
            <Cell title="方法名不存在" value="同样落进 success: false，error 带方法名" />
          </CellGroup>
          <View className="mptk-card__title">出口</View>
          <CellGroup>
            <Cell title="mp-taro-kit/core/weapp" value="weapp.call / weapp.callSync" />
            <Cell title="mp-taro-kit/core" value="聚合出口同时导出 weapp 与 WeappResult" />
            <Cell title="宿主前提" value="createKitApp 已注入 invoke；手写 configure 需自己给" />
          </CellGroup>
        </>
      )
    }
    if (id === 'weapp-sync') {
      return (
        <>
          <View className="mptk-card__title">用法</View>
          <CellGroup>
            <Cell title="" value="weapp.callSync('getStorageSync', 'token')" valueSize="sm" />
            <Cell title="返回值" value="{ success, data } / { success, error }" valueSize="sm" />
          </CellGroup>
          <View className="mptk-card__title">边界</View>
          <CellGroup>
            <Cell title="只给 *Sync 方法" value="同步入口立刻返回，不 await" />
            <Cell title="参数" value="同样按位置透传，不包一层对象" />
            <Cell title="命中 Promise" value="抛开发者错误，提示改用 call()" />
            <Cell title="不吞错" value="该 Promise 的 reject 一并消化，不留未处理拒绝" />
          </CellGroup>
        </>
      )
    }
    if (id === 'weapp-resolve-fail') {
      return (
        <>
          <View className="mptk-card__title">正常 resolve 但业务没成</View>
          <CellGroup>
            <Cell title="showModal 取消" value="data.confirm 为 false" />
            <Cell title="订阅消息拒绝" value="对应模板值为 reject" />
            <Cell title="getSetting 未授权" value="authSetting[key] 为 false" />
          </CellGroup>
          <View className="mptk-card__title">结论</View>
          <CellGroup>
            <Cell title="先看 success" value="只判断调用层有没有出事" />
            <Cell title="再看 data" value="业务成功与否由调用方解释" />
            <Cell title="不出兜底" value="库不替业务猜测结果，也不弹提示" />
          </CellGroup>
        </>
      )
    }
    if (id === 'weapp-scope') {
      return (
        <>
          <View className="mptk-card__title">两套结果对象</View>
          <CellGroup>
            <Cell title="weapp.call" value="weapp 的 success/data/error" />
            <Cell title="core/request" value="HttpResult 的 success/statusCode/data/error" />
          </CellGroup>
          <View className="mptk-card__title">分工</View>
          <CellGroup>
            <Cell title="HTTP 请求" value="走 core/request，4xx 看 statusCode" />
            <Cell title="createHttp" value="失败抛 HttpError，由调用方 catch" />
            <Cell title="微信原生能力" value="走 weapp，不混用两套字段" />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="weapp" render={render} />
}
