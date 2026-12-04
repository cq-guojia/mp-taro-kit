import { Loading } from 'mp-taro-kit/ui/feedback'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/feedback/style'
import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

export default function LoadingPage() {
  const render = (id: string) => {
    if (id === 'loading-basic') {
      return (
        <CellGroup>
          <Cell title="带文案" value={<Loading text="正在加载" />} />
          <Cell title="仅图标" value={<Loading text="" />} />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="loading" render={render} />
}
