import { View } from '@tarojs/components'
import { CardHead } from 'mp-taro-kit/card'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function LifecycleBasePage() {
  const render = (id: string) => {
    if (id === 'page-base-usage') {
      return (
        <>
          <CellGroup>
            <Cell title="继承" value="extends KitPageBase" />
            <Cell title="实现" value="onWillMount / onDidMount / onDidShow" />
            <Cell title="时序" value="APP init → willMount → didMount → didShow" />
            <Cell title="基类职责" value="按顺序等待并执行钩子" />
            <Cell title="behaviors" value="注入基类方法" />
            <Cell title="方法" value="单套 this.方法()；多套 this.分组.方法()" />
          </CellGroup>
          <CardHead>
            <View className="mptk-card__title">分享配置</View>
            <View className="mptk-card__subtitle">标题、图片、路径与按钮触发键；库只做透传。</View>
          </CardHead>
          <CellGroup>
            <Cell value="share = { title / imageUrl / path / params / triggers }" />
            <Cell title="按钮" value="triggers[key] 对应按钮 data-share-key" />
            <Cell title="继承" value="triggers[key] → 页面顶层 → 全局默认 → 平台默认" />
            <Cell title="开关" value="true / false [默认:false]" />
            <Cell title="字段 false" value="该字段回平台默认，不继承全局" />
            <Cell title="函数页面" value="useShare(...)，须在 KitPage 内" />
          </CellGroup>
        </>
      )
    }
    if (id === 'component-base-usage') {
      return (
        <>
          <CellGroup>
            <Cell title="继承" value="extends KitComponentBase" />
            <Cell title="实现" value="onWillMount / onDidMount / onDidShow" />
            <Cell title="触发时机" value="页面对应生命周期结束后" />
            <Cell value="父页面未继承基类时门默认已兑现，子组件照常初始化" />
          </CellGroup>
          <CardHead>
            <View className="mptk-card__title">分享</View>
          </CardHead>
          <CellGroup>
            <Cell title="写法" value="share = { ... } 写在组件类里" />
            <Cell title="归属" value="triggers[key] 只服务本组件 data-share-key 按钮" />
            <Cell title="落回" value="组件未匹配时走页面配置，不接管页面菜单" />
            <Cell title="继承" value="组件 trigger → 组件顶层 → 页面 → 全局 → 平台" />
          </CellGroup>
        </>
      )
    }
    if (id === 'lifecycle-stop') {
      return (
        <CellGroup>
          <Cell title="调用" value="this.stopLifecycle(payload)" />
          <Cell title="停止范围" value="后续相位不执行；卸载流程照常" />
          <Cell title="善后" value="onLifecycleStop(payload) return false 跳过全局" />
          <Cell title="全局善后" value="kitPage.onLifecycleStop(payload, { route })" />
          <Cell title="执行顺序" value="页面回调 → 全局回调" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="lifecycle-base" render={render} />
}
