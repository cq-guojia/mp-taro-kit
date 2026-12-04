import { useState } from 'react'
import { View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'
import { Icon } from 'mp-taro-kit/ui/display/icon'
import { Switch } from 'mp-taro-kit/ui/form/switch'
import { Card } from 'mp-taro-kit/ui/card'

import 'mp-taro-kit/ui/display/style'
import 'mp-taro-kit/ui/display/cell/style'
import 'mp-taro-kit/ui/form/switch/style'
import 'mp-taro-kit/ui/card/style'
import { pagePathOf } from '../../catalog'
import { DemoPage } from '../../components/DemoBlock'

const ICON_HOME = 'common.base:home'
const ICON_EDIT = 'common.base:xiugai'
const ICON_SETTING = 'common.base:shezhi'

/** 三行同内容，只有线的设置不同：并排看才能比出「首行 / 中间 / 末行」的线行为。 */
const DIVIDER_ROWS = [
  ['第 1 行', '首行不出线'],
  ['第 2 行', '行间一条线'],
  ['第 3 行', '末行不出线'],
] as const
const dividerRows = () => DIVIDER_ROWS.map(([title, value]) => <Cell key={title} title={title} value={value} />)

/** 折两行的真实地址：两行同文案，唯一变量是对齐。 */
const LONG_LABEL = '四川省成都市高新区天府大道中段 1268 号 3 栋 12 层 1201 室'

export default function DisplayPage() {
  const [clicks, setClicks] = useState(0)
  const [notify, setNotify] = useState(true)
  const count = () => setClicks(clicks + 1)

  const render = (id: string) => {
    if (id === 'cell-anatomy') {
      return (
        <View className="demo-stack demo-stack--fill demo-cell-block">
          <CellGroup>
            <Cell title="只有标题" />
            <Cell title="标题 + 值" value="值" />
            <Cell title="标题 + 描述 + 值" label="描述信息" value="值" />
            <Cell icon={<Icon name={ICON_HOME} />} title="图标 + 标题 + 描述" label="描述信息" value="值" />
            <Cell
              icon={<Icon name={ICON_HOME} />}
              title="全内容位"
              label="描述信息"
              value="值"
              extra={<Icon name={ICON_EDIT} />}
              isLink
            />
            <Cell title="右图标顶替箭头" value="值" rightIcon={<Icon name={ICON_SETTING} />} />
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-types') {
      return (
        <View className="demo-stack demo-stack--fill demo-cell-block">
          <CellGroup title="账号设置">
            <Cell
              title="昵称"
              value="张三"
              isLink
              onClick={() => void Taro.navigateTo({ url: `/${pagePathOf('actions')}` })}
            />
            <Cell title="手机号" label="仅自己可见" value="138****0000" />
            <Cell title="接收通知" label="新消息推送到微信" value={<Switch checked={notify} onChange={setNotify} />} />
          </CellGroup>
          <CellGroup title="多行描述">
            <Cell title="默认居中" label={LONG_LABEL} value="值" isLink />
            <Cell center={false} title="顶对齐" label={LONG_LABEL} value="值" isLink />
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-arrow') {
      return (
        <View className="demo-stack demo-stack--fill demo-cell-block">
          <CellGroup>
            <Cell title="向右（默认）" value="值" isLink />
            <Cell title="向下" value="值" isLink arrowDirection="down" />
            <Cell title="向上" value="值" isLink arrowDirection="up" />
            <Cell title="向左" value="值" isLink arrowDirection="left" />
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-size-state') {
      return (
        <View className="demo-stack demo-stack--fill demo-cell-block">
          <CellGroup title="尺寸">
            <Cell title="默认尺寸" value="值" />
            <Cell title="大尺寸" value="值" size="large" />
          </CellGroup>
          <CellGroup title="状态">
            <Cell title="可点击" value={`已点 ${clicks} 次`} isLink onClick={count} />
            <Cell title="禁用" value="点不动" isLink disabled onClick={count} />
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-divider') {
      return (
        <View className="demo-stack demo-stack--fill demo-cell-block">
          <CellGroup title="默认">
            {dividerRows()}
          </CellGroup>
          <CellGroup dividerTone="match" title="match">
            {dividerRows()}
          </CellGroup>
          <CellGroup dividerInset={false} title="通到底">
            {dividerRows()}
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-in-card') {
      return (
        <Card className="demo-card">
          <CellGroup title="收货信息">
            <Cell title="收货人" value="张三" />
            <Cell title="电话" value="138****0000" />
          </CellGroup>
          <CellGroup title="地址">
            <Cell title="详细地址" value="天府大道中段 1268 号" />
          </CellGroup>
        </Card>
      )
    }
    return null
  }

  return <DemoPage pageId="display" render={render} />
}
