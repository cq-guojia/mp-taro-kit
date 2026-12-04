import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

export default function InfraPage() {
  const render = (id: string) => {
    if (id !== 'safe-area') return null
    return (
      <CellGroup>
        <Cell title="顶部" label={'<SafeArea position="top">'} value="让状态栏" />
        <Cell title="底部" label={'<SafeArea position="bottom">'} value="让 home indicator" />
        <Cell title="胶囊" label="SafeArea 不管" value="Popup insetTop=nav-bar" />
      </CellGroup>
    )
  }

  return <DemoPage pageId="infra" render={render} />
}
