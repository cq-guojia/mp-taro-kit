import { Text, View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'
import {
  KIT_CONFIG_BY_KEY,
  KIT_SWATCH_GRAYS,
  KIT_SWATCH_HUES,
  KIT_SWATCH_TIERS,
} from '../../kit-config.generated'

/** 文字色四档，真源 kit.config.mjs:130-133：用途 + 别名，每档配一句真实场景文案。 */
const INK_ROWS = [
  { token: 'fg', name: 'ink-1', use: '正文标题', sample: '这是一段标题文字' },
  { token: 'fg-2', name: 'ink-2', use: '说明与副标题', sample: '这是一段说明文字' },
  { token: 'fg-3', name: 'gray-7', use: '辅助信息', sample: '这是一段辅助信息' },
  { token: 'fg-4', name: 'ink-3', use: '占位与禁用', sample: '这是占位文字' },
]

/** 色值只读生成表。 */
function tokenValue(token: string) {
  return KIT_CONFIG_BY_KEY[`--mptk-${token}`]?.value ?? ''
}

/** 灰阶与色片上的字按底色亮度取黑或白。 */
function inkOf(raw: string) {
  const value = /^#([0-9a-f]{6})$/i.exec(raw)
  if (!value) return 'white'
  const parsed = parseInt(value[1], 16)
  const luma = 0.299 * ((parsed >> 16) & 255) + 0.587 * ((parsed >> 8) & 255) + 0.114 * (parsed & 255)
  return luma > 150 ? 'black' : 'white'
}

/** 八阶灰：2 行 ×4 个百分比正方形，只写英文阶号。 */
function GraySwatches() {
  return (
    <View className="demo-ramp">
      {KIT_SWATCH_GRAYS.map((level) => {
        const raw = tokenValue(`gray-${String(level)}`)
        return (
          <View className={`demo-ramp__cell demo-swatch--gray-${String(level)}`} key={level}>
            <View className="demo-ramp__inner">
              <Text className={`demo-ramp__level demo-ramp__ink--${inkOf(raw)}`}>{`gray-${String(level)}`}</Text>
            </View>
          </View>
        )
      })}
    </View>
  )
}

/** 色相四态：8 支各一行、四档连成一条；档名只写第一支。 */
function HueRows() {
  return (
    <View>
      {KIT_SWATCH_HUES.map((hue, rowIndex) => (
        <View className="demo-hue" key={hue}>
          <Text className="demo-hue__label">{`@${hue}`}</Text>
          <View className="demo-hue__tiers">
            {KIT_SWATCH_TIERS.map((tier, index) => (
              <View
                className={[
                  'demo-hue__chip',
                  `demo-swatch--${hue}${tier.suffix}`,
                  index > 0 ? 'demo-hue__chip--divider' : '',
                ].filter(Boolean).join(' ')}
                key={tier.suffix}
              >
                {rowIndex === 0 && (
                  <View className="demo-hue__chip-inner">
                    <Text
                      className="demo-hue__tier-label"
                      style={{ color: tier.suffix === '-soft' ? 'var(--mptk-fg)' : 'var(--mptk-fg-on-business)' }}
                    >
                      {tier.label}
                    </Text>
                  </View>
                )}
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

export default function DesignFoundationPage() {
  const render = (id: string) => {
    if (id === 'neutral-grays') return <GraySwatches />
    if (id === 'hues') return <HueRows />
    if (id === 'ink') {
      return (
        <CellGroup>
          {INK_ROWS.map((row) => (
            <Cell
              key={row.token}
              title={<Text style={{ color: `var(--mptk-${row.token})` }}>{row.sample}</Text>}
              label={row.use}
              value={`--mptk-${row.token} → @${row.name}`}
            />
          ))}
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="design-foundation" render={render} />
}
