import { useState } from 'react'
import { Text, View } from '@tarojs/components'
import { Button } from 'mp-taro-kit/ui/actions'
import type { ButtonType, ButtonVariant } from 'mp-taro-kit/ui/actions'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/actions/style'
/* 带图标的按钮要用到图标字形，字体样式得由宿主显式引一次。 */
import 'mp-taro-kit/ui/icon/style'
import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

const SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const
const RADII = ['xs', 'sm', 'md', 'lg', 'xl', 'pill'] as const

const TYPES: readonly (readonly [ButtonType, string])[] = [
  ['default', '默认'],
  ['primary', '主色'],
  ['success', '成功'],
  ['warning', '警告'],
  ['danger', '危险'],
]

const VARIANTS: readonly (readonly [ButtonVariant, string])[] = [
  ['solid', '实心'],
  ['soft', '浅底'],
  ['outline', '描边'],
  ['ghost', '无底'],
]

/** 演示用的异步点击：返回 Promise 就会自动转圈并防连点。 */
const sleep = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(), 900)
  })

export default function ActionsPage() {
  const [failed, setFailed] = useState(false)

  const render = (id: string) => {
    if (id === 'button-size') {
      return (
        <View className="demo-stack demo-stack--fill">
          <View className="demo-row">
            {SIZES.slice(0, 4).map((size) => (
              <Button key={size} className="demo-item demo-btn-cell" size={size}>
                {size.toUpperCase()}
              </Button>
            ))}
          </View>
          <View className="demo-row">
            {SIZES.slice(4).map((size) => (
              <Button key={size} className="demo-item demo-btn-cell" size={size}>
                {size.toUpperCase()}
              </Button>
            ))}
          </View>
        </View>
      )
    }
    if (id === 'button-type') {
      return (
        <View className="demo-row">
          {TYPES.map(([type, label]) => (
            <Button key={type} className="demo-item" type={type}>
              {label}
            </Button>
          ))}
        </View>
      )
    }
    if (id === 'button-variant') {
      return (
        <View className="demo-row">
          {VARIANTS.map(([variant, label]) => (
            <Button key={variant} className="demo-item demo-btn-cell" variant={variant}>
              {label}
            </Button>
          ))}
        </View>
      )
    }
    if (id === 'button-radius') {
      return (
        <View className="demo-stack demo-stack--fill">
          <View className="demo-row">
            <Button className="demo-item demo-btn-cell">默认</Button>
            {RADII.slice(0, 3).map((radius) => (
              <Button key={radius} className="demo-item demo-btn-cell" radius={radius}>
                {radius}
              </Button>
            ))}
          </View>
          <View className="demo-row">
            {RADII.slice(3).map((radius) => (
              <Button key={radius} className="demo-item demo-btn-cell" radius={radius}>
                {radius}
              </Button>
            ))}
          </View>
        </View>
      )
    }
    if (id === 'button-color') {
      return (
        <View className="demo-stack demo-stack--fill">
          {['#7c3aed', '#e11d48'].map((tint) => (
            <View className="demo-row" key={tint}>
              {VARIANTS.map(([variant, label]) => (
                <Button key={variant} className="demo-item demo-btn-cell" color={tint} variant={variant}>
                  {label}
                </Button>
              ))}
            </View>
          ))}
        </View>
      )
    }
    if (id === 'button-icon') {
      return (
        <View className="demo-row">
          <Button className="demo-item" icon="common.base:xihuan">
            收藏
          </Button>
          <Button className="demo-item" iconAfter="common.base:info" variant="soft">
            说明
          </Button>
          <Button className="demo-item" variant="outline" icon="common.base:xihuan" />
        </View>
      )
    }
    if (id === 'button-loading') {
      return (
        <>
          <CellGroup>
            <Cell
              title="点击转圈"
              label="发起异步操作，期间不响应重复点击"
              value={<Button onClick={sleep}>提交</Button>}
            />
            <Cell
              title="带前置图标"
              label="加载指示器顶替图标位"
              value={<Button icon="common.base:gou" onClick={sleep}>保存</Button>}
            />
            <Cell
              title="外部常驻"
              label="由 loading 属性控制加载态"
              value={<Button loading>加载中</Button>}
            />
          </CellGroup>
          <Text className="demo-note">
            无前置图标时，文字隐藏占位、加载指示器居中，按钮尺寸保持不变；有前置图标时，指示器顶替图标位。
          </Text>
        </>
      )
    }
    if (id === 'button-state') {
      return (
        <View className="demo-stack demo-stack--fill">
          <View className="demo-row">
            <Button className="demo-item demo-btn-cell" disabled>
              禁用
            </Button>
            <Button className="demo-item demo-btn-cell" variant="outline" disabled>
              禁用描边
            </Button>
            <Button
              className="demo-item demo-btn-cell"
              onClick={() => sleep().then(() => false)}
              onFailed={() => setFailed(true)}
            >
              点我失败
            </Button>
          </View>
          {failed ? <Text className="demo-note">失败：加载态结束，onFailed 已回调，按钮可再次点击。</Text> : null}
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="actions" render={render} />
}
