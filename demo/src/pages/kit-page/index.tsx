import Taro from '@tarojs/taro'
import { Button } from 'mp-taro-kit/button'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import type { KitAction } from 'mp-taro-kit/kit-page'

import { DemoPage } from '../../components/DemoBlock'
import { pagePathOf } from '../../catalog'

/** 与基础能力页同构：标题与说明由 catalog 提供，块内只放能力对照与跳转按钮。 */
export default function KitPageDemo() {
  const open = (pageId: string) => {
    void Taro.navigateTo({ url: `/${pagePathOf(pageId)}` })
  }

  const actions: readonly KitAction[] = [
    { id: 'kit-nav-settings', icon: 'common.base:shezhi', onClick: () => open('navigation') },
    { id: 'kit-floating-settings', icon: 'common.base:shezhi1', onClick: () => open('layout') },
  ]

  const render = (id: string) => {
    if (id === 'overview') {
      return (
        <CellGroup>
          <Cell title="应用入口" label="app.createKitApp()" value="安全区与宿主注入" />
          <Cell title="页面根" label="<KitPage>" value="滚动区与浮动列" />
          <Cell title="导航栏" label="navBar" value="标题 / 图标 / 返回键" />
          <Cell title="业务入口" label="actions" value="回顶与自定义按钮" />
          <Cell title="分享桥接" label="usePageShare()" value="不用页面壳的函数页自接回调" />
        </CellGroup>
      )
    }
    if (id === 'nav-settings') {
      return <Button className="demo-item" onClick={() => open('navigation')}>导航栏设置查看</Button>
    }
    if (id === 'floating-settings') {
      return <Button className="demo-item" onClick={() => open('layout')}>悬浮栏设置查看</Button>
    }
    return null
  }

  return <DemoPage pageId="kit-page" render={render} actions={actions} />
}
