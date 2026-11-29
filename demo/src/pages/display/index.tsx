import { useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { Badge } from 'mp-taro-kit/ui/display'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'
import { Card, CardHead } from 'mp-taro-kit/ui/card'
import { Icon } from 'mp-taro-kit/ui/display/icon'

import 'mp-taro-kit/ui/display/style'
import 'mp-taro-kit/ui/display/cell/style'
import 'mp-taro-kit/ui/card/style'
import { pagePathOf } from '../../catalog'
import { DemoPage } from '../../components/DemoBlock'

export default function DisplayPage() {
  const [clicks, setClicks] = useState(0)
  const count = () => setClicks(clicks + 1)

  const render = (id: string) => {
    if (id === 'cell-basic') {
      return (
        <CellGroup>
          <Cell title="单元格" value="内容" />
          <Cell title="单元格" value="内容" label="描述信息" />
        </CellGroup>
      )
    }
    if (id === 'cell-standalone') {
      return (
        <CellGroup>
          <Cell title="单元格" value="内容" />
          <Cell title="单元格" value="内容" label="描述信息" />
        </CellGroup>
      )
    }
    if (id === 'cell-divider-tone') {
      return (
        <View className="demo-stack">
          <CellGroup className="demo-item" title="默认 soft：行间线比组级线浅一档">
            <Cell title="单元格" value="内容" />
            <Cell title="单元格" value="内容" label="描述信息" />
          </CellGroup>
          <CellGroup className="demo-item" dividerTone="match" title="match：与组级线同色">
            <Cell title="单元格" value="内容" />
            <Cell title="单元格" value="内容" label="描述信息" />
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-divider-inset') {
      return (
        <View className="demo-stack">
          <CellGroup className="demo-item" title="默认 dividerInset：行线内缩">
            <Cell title="单元格" value="内容" />
            <Cell title="单元格" value="内容" label="描述信息" />
          </CellGroup>
          <CellGroup className="demo-item" dividerInset={false} title="dividerInset=false：行线通到底">
            <Cell title="单元格" value="内容" />
            <Cell title="单元格" value="内容" label="描述信息" />
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-card-compare') {
      return (
        <View className="demo-stack demo-stack--fill">
          <CellGroup className="demo-item" title="独立列表：通栏，左右 16px">
            <Cell title="单元格" value="内容" />
            <Cell title="单元格" value="内容" label="描述信息" />
          </CellGroup>
          <Card className="demo-item">
            <CellGroup>
              <Cell title="卡片内列表：左右 12px，组级外框归零" value="内容" />
              <Cell title="同一组 CellGroup" value="内容" label="描述信息" />
            </CellGroup>
          </Card>
        </View>
      )
    }
    if (id === 'cell-size') {
      return (
        <CellGroup>
          <Cell title="单元格" value="内容" size="large" label="描述信息" />
          <Cell title="常规尺寸" value="内容" />
        </CellGroup>
      )
    }
    if (id === 'cell-value-size') {
      return (
        <CellGroup>
          <Cell title="默认（xs）" value="与描述信息同档" label="描述信息" />
          <Cell title="valueSize=sm" value="与标题同档" label="描述信息" valueSize="sm" />
        </CellGroup>
      )
    }
    if (id === 'cell-icon') {
      return (
        <CellGroup>
          <Cell title="单元格" icon={<Icon name="common.base:home" />} />
          <Cell title="单元格" value="内容" isLink icon={<Icon name="common.base:shaixuan" />} />
        </CellGroup>
      )
    }
    if (id === 'cell-link') {
      return (
        <CellGroup>
          <Cell title="向右" isLink />
          <Cell title="向下" value="内容" isLink arrowDirection="down" />
          <Cell title="向上" value="内容" isLink arrowDirection="up" />
          <Cell title="向左" value="内容" isLink arrowDirection="left" />
        </CellGroup>
      )
    }
    if (id === 'cell-navigate') {
      return (
        <CellGroup>
          <Cell
            title="打开「动作」页"
            isLink
            onClick={() => void Taro.navigateTo({ url: `/${pagePathOf('actions')}` })}
          />
        </CellGroup>
      )
    }
    if (id === 'cell-group-title') {
      return (
        <View>
          <CellGroup title="分组 1">
            <Cell title="单元格" value="内容" />
          </CellGroup>
          <CellGroup title="分组 2">
            <Cell title="单元格" value="内容" />
          </CellGroup>
        </View>
      )
    }
    if (id === 'cell-with-card') {
      return (
        <View className="demo-stack demo-stack--fill">
          <Card>
            <CardHead><View className="mptk-card__title">单组：卡片壳就是边界</View></CardHead>
            <CellGroup>
              <Cell title="单元格" value="内容" />
              <Cell title="单元格" value="内容" label="描述信息" />
            </CellGroup>
          </Card>
          <Card>
            <CardHead><View className="mptk-card__title">多组：块间线由 Card 画</View></CardHead>
            <CellGroup title="第一组">
              <Cell title="首组 · 第 1 行" value="内容" />
              <Cell title="首组 · 第 2 行" value="内容" />
            </CellGroup>
            <CellGroup title="第二组">
              <Cell title="中间组" value="内容" />
            </CellGroup>
            <CellGroup title="第三组">
              <Cell title="末组 · 第 1 行" value="内容" />
            </CellGroup>
          </Card>
        </View>
      )
    }
    if (id === 'cell-slot') {
      return (
        <CellGroup>
          <Cell
            value="内容"
            isLink
            icon={<Icon name="common.base:home" />}
            title={
              <View className="demo-row">
                <Text>单元格</Text>
                <Badge count="标签" />
              </View>
            }
          />
          <Cell title="右侧图标位" rightIcon={<Icon name="common.base:xiugai" />}>
            自定义 value
          </Cell>
          <Cell title="额外内容位" value="内容" extra={<Text>extra</Text>} />
        </CellGroup>
      )
    }
    if (id === 'cell-center') {
      return (
        <CellGroup>
          <Cell
            title="默认垂直居中"
            value="内容"
            label="描述信息"
            icon={<Icon name="common.base:home" />}
            isLink
          />
          <Cell center={false} title="顶部对齐" value="内容" label="描述信息" isLink />
        </CellGroup>
      )
    }
    if (id === 'cell-state') {
      return (
        <View>
          <CellGroup>
            <Cell title="可点击（有按压反馈）" isLink onClick={count} />
            <Cell title="禁用（onClick 短路）" value="内容" disabled isLink onClick={count} />
          </CellGroup>
          <View className="demo-inset">
            <Text className="demo-note">{`点击次数：${clicks}（禁用格不计）`}</Text>
          </View>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="display" render={render} />
}
