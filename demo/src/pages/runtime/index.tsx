import { Fragment } from 'react'
import { Text } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'
import { CardContent } from 'mp-taro-kit/ui/card'

import 'mp-taro-kit/ui/display/cell/style'
import 'mp-taro-kit/ui/card/style'
import { DemoPage } from '../../components/DemoBlock'

export default function RuntimePage() {
  const render = (id: string) => {
    if (id === 'platform-base') {
      return (
        <CellGroup>
          <Cell title="开发框架" value="Taro 4 + React 18" />
          <Cell title="编译目标" value="微信小程序" />
          <Cell title="安装要求" value="宿主已有，无需额外安装" />
        </CellGroup>
      )
    }
    if (id === 'state-package') {
      return (
        <Fragment>
          <CellGroup>
            <Cell title="底层实现" value="Zustand" />
            <Cell title="对外出口" value="createKitStore" />
            <Cell title="安装要求" value="库已内置并封一层" />
          </CellGroup>
          <CardContent>
            <Text className="demo-note">库内置状态底座，不用自己装 zustand；同一 id 在主包和分包拿到同一份 store。</Text>
          </CardContent>
        </Fragment>
      )
    }
    if (id === 'state-use') {
      return (
        <CellGroup>
          <Cell title="初始化" value="createKitStore({ 初始状态, { id: '业务id' } })" />
          <Cell title="读状态" value="store.getState()" />
          <Cell title="改状态" value="store.setState()" />
          <Cell title="订阅" value="store.subscribe()" />
          <Cell title="持久化" value="选项里传 persist" />
        </CellGroup>
      )
    }
    if (id === 'cap-loading') {
      return (
        <CellGroup>
          <Cell title="解决什么" value="多处同时转圈、互不覆盖" />
          <Cell title="前置" value="挂载 LoadingHost" />
          <Cell title="开" value="showLoading() 拿句柄" />
          <Cell title="关" value="hideLoading(句柄) 只关自己" />
        </CellGroup>
      )
    }
    if (id === 'cap-theme') {
      return (
        <CellGroup>
          <Cell title="解决什么" value="明暗切换" />
          <Cell title="设置" value="setThemeMode('light' | 'dark' | 'auto')" />
          <Cell title="auto" value="跟随系统" />
        </CellGroup>
      )
    }
    if (id === 'cap-safe-area') {
      return (
        <CellGroup>
          <Cell title="解决什么" value="贴底内容被胶囊/黑条挡住" />
          <Cell title="用法" value={'<SafeArea position="bottom">'} />
        </CellGroup>
      )
    }
    if (id === 'cap-config') {
      return (
        <CellGroup>
          <Cell title="真源" value="kit.config.mjs" />
          <Cell title="注入" value="setKitConfig(HOST_KIT_CONFIG)" />
          <Cell title="时机" value="app 入口一次" />
        </CellGroup>
      )
    }
    if (id === 'cap-request') {
      return (
        <CellGroup>
          <Cell title="前置" value="configure(faces, options)" />
          <Cell title="用法" value="get() / post() 等" />
        </CellGroup>
      )
    }
    if (id === 'cap-route-storage') {
      return (
        <CellGroup>
          <Cell title="路由" value="navigateTo() / switchTab()" />
          <Cell title="存储" value="storageGet() / storageSet()" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="runtime" render={render} />
}
