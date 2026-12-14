import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function StartupPage() {
  const render = (id: string) => {
    if (id === 'startup-order') {
      return (
        <CellGroup>
          <Cell title="init" value="应用初始化阶段，完成后进入页面生命周期" />
          <Cell title="页面钩子" value="onWillMount → onDidMount → onDidShow" />
          <Cell title="background" value="init 成功后启动，与页面后续流程并行" />
        </CellGroup>
      )
    }
    if (id === 'startup-failure') {
      return (
        <CellGroup>
          <Cell title="init 失败" value="页面停在启动页，生命周期不进入" />
          <Cell title="background 失败" value="记录日志，页面流程继续" />
          <Cell title="错误日志" value="由启动层记录一次" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="startup" render={render} />
}
