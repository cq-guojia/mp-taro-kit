import { View, Text } from '@tarojs/components'
import { Button } from 'mp-taro-kit/ui/actions'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/actions/style'
import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'
import {
  KIT_CONFIG_BY_KEY,
  KIT_FONT_TIERS,
  KIT_RADIUS_TIERS,
  KIT_SIZE_TIERS,
  KIT_SPACE_TIERS,
} from '../../kit-config.generated'

/** 档位与取值全部来自生成表，本页不写死任何尺寸数字。 */
const configValue = (key: string) => KIT_CONFIG_BY_KEY[key]?.value ?? ''
const pxOf = (key: string) => configValue(key).replace(/px$/, '')
const DEFAULT_TIER = configValue('runtime.controlSizeDefault') || 'sm'
const isClickable = (tier: string) => tier !== '3xs' && tier !== 'xxs'

/** 控件高度：一排一个 Cell，左档名+尺寸，右中文控件。 */
function heightRows() {
  return (
    <CellGroup>
      {KIT_SIZE_TIERS.map((tier) => (
        <Cell
          key={tier}
          title={<Text>控件高度 · {tier.toUpperCase()}{tier === DEFAULT_TIER ? ' · 默认' : ''}</Text>}
          label={`--mptk-control-h-${tier} → ${pxOf(`--mptk-control-h-${tier}`)}px`}
          value={isClickable(tier)
            ? <Button className="demo-size-control" size={tier as 'xs' | 'sm' | 'md' | 'lg' | 'xl'}>按钮 {tier.toUpperCase()}</Button>
            : <View className="demo-size-control demo-size-tag">标签 {tier.toUpperCase()}</View>}
        />
      ))}
    </CellGroup>
  )
}

/** 字号/行高：一排一个 Cell，左样本文字，右档名与像素。 */
function fontSamples() {
  return (
    <CellGroup>
      {KIT_FONT_TIERS.filter((tier) => tier !== 'display').map((tier) => (
        <Cell
          key={tier}
          title={(
            <Text style={{ fontSize: `var(--mptk-font-${tier})`, lineHeight: `var(--mptk-line-${tier})` }}>
              字体大小与行高
            </Text>
          )}
          label={`${tier.toUpperCase()} 文字样张`}
          value={`--mptk-font-${tier} → ${pxOf(`--mptk-font-${tier}`)}/${pxOf(`--mptk-line-${tier}`)}`}
        />
      ))}
    </CellGroup>
  )
}

/** 间距：一排一个 Cell，右色块按 space 档给高度。 */
function spaceSteps() {
  return (
    <CellGroup>
      {KIT_SPACE_TIERS.map((tier) => (
        <Cell
          key={tier}
          title={<Text>space-{tier}</Text>}
          label={`--mptk-space-${tier} 间距示意`}
          value={<View className="demo-space-bar" style={{ height: `var(--mptk-space-${tier})` }} />}
        />
      ))}
    </CellGroup>
  )
}

/** 圆角：一排放四个，档名居中在方块内，两排上下留白平衡。保持裸 View 网格。 */
function radiusBoxes() {
  return (
    <View className="demo-radius-grid">
      {KIT_RADIUS_TIERS.map((tier) => (
        <View className="demo-radius-box" key={tier}>
          <View
            className="demo-radius-box__shape"
            style={{ borderRadius: `var(--mptk-radius-${tier})` }}
          >
            {tier.toUpperCase()}
          </View>
        </View>
      ))}
    </View>
  )
}

/** 动效：一排一个 Cell。 */
const DURATIONS = [
  { key: 'dur', label: '常规过渡' },
  { key: 'dur-fast', label: '快速反馈' },
  { key: 'dur-run', label: '循环动画' },
  { key: 'dur-breathe', label: '呼吸动效' },
]
function durations() {
  return (
    <CellGroup>
      {DURATIONS.map((item) => (
        <Cell
          key={item.key}
          title={<Text>{item.label}</Text>}
          label={item.key}
          value={`--mptk-${item.key} → ${configValue(`--mptk-${item.key}`)}`}
        />
      ))}
    </CellGroup>
  )
}

export default function SizingPage() {
  const render = (id: string) => {
    if (id === 'control-height') return heightRows()
    if (id === 'font-line') return fontSamples()
    if (id === 'space') return spaceSteps()
    if (id === 'radius') return radiusBoxes()
    if (id === 'motion') return durations()
    return null
  }
  return <DemoPage pageId="sizing" render={render} />
}
