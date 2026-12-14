import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function LifecycleBasePage() {
  const render = (id: string) => {
    if (id === 'page-base-usage') {
      return (
        <CellGroup>
          <Cell title="继承" value="extends KitPageBase" />
          <Cell title="实现" value="onWillMount / onDidMount / onDidShow" />
          <Cell title="时序" value="APP init → willMount → didMount → didShow" />
          <Cell title="基类职责" value="按顺序等待并执行钩子" />
        </CellGroup>
      )
    }
    if (id === 'component-base-usage') {
      return (
        <CellGroup>
          <Cell title="继承" value="extends KitComponentBase" />
          <Cell title="实现" value="onWillMount / onDidMount / onDidShow" />
          <Cell title="触发时机" value="页面对应生命周期结束后" />
          <Cell value="前提：父页面必须继承 KitPageBase" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="lifecycle-base" render={render} />
}
