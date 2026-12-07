import { View, Text } from '@tarojs/components'
import { Card, CardContent, CardHead } from 'mp-taro-kit/ui/card'
import { CONTROL_SIZE_DEFAULT } from 'mp-taro-kit/design'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'
import { Tag } from 'mp-taro-kit/ui/display'

import 'mp-taro-kit/ui/card/style'
import 'mp-taro-kit/ui/display/cell/style'
import 'mp-taro-kit/ui/display/style'
import { DemoPage } from '../../components/DemoBlock'
import { KIT_CONFIG_BY_KEY, KIT_CONFIG_ROWS } from '../../kit-config.generated'

/** 只读名字与键；色值与别名一律从生成表读，页面不复制任何取值。 */
const BASE_TOKENS = [
  { token: 'surface-base', name: '页面底色' },
  { token: 'surface-1', name: '卡片面' },
  { token: 'surface-2', name: '次级面' },
  { token: 'surface-3', name: '下沉面' },
  { token: 'fg', name: '主要文字' },
  { token: 'fg-2', name: '次要文字' },
  { token: 'fg-3', name: '弱化文字' },
]

const COLOR_TOKENS = [
  { token: 'business', name: '业务色' },
  { token: 'success', name: '成功色' },
  { token: 'warning', name: '警告色' },
  { token: 'danger', name: '错误色' },
]

/** 从生成表按「分组 + CSS 变量名」取当前生效值；同名键在明暗两组各有一份时靠分组区分。 */
function configValue(group: string, token: string) {
  return KIT_CONFIG_ROWS.find((row) => row.group === group && row.key === `--mptk-${token}`)?.value ?? ''
}

/** 按公共名直接取当前生效值：组件键带 `-c-` 命名空间，不跨组反查不到。 */
function tokenValue(key: string) {
  return KIT_CONFIG_BY_KEY[key]?.value ?? ''
}

/** 别名来自生成表，没有别名的 token 回落到键名。 */
function aliasOf(group: string, token: string) {
  return KIT_CONFIG_BY_KEY[`--mptk-${token}`]?.group === group
    ? KIT_CONFIG_BY_KEY[`--mptk-${token}`]?.alias || token
    : token
}

/** 语义圆角键的值形如 var(--mptk-radius-sm)：反查档位名，页面不写死默认档。 */
function radiusTierOf(key: string) {
  const value = tokenValue(key)
  const tier = /var\(--mptk-radius-(xs|sm|md|lg|xl|pill|none)\)/.exec(value)?.[1]
  return tier ? `${tier}（${configValue('base', `radius-${tier}`)}）` : value
}

/** 只列「不传时有默认值」的项；必须传的一律不列。 */
const DEFAULT_ROWS = [
  { name: '控件尺寸', label: 'Button / Switch / Segmented', value: `${CONTROL_SIZE_DEFAULT}（${configValue('base', `control-h-${CONTROL_SIZE_DEFAULT}`)}）` },
  { name: '控件圆角', label: 'Button / Segmented', value: radiusTierOf('--mptk-control-radius') },
  { name: '卡片圆角', label: 'Card', value: radiusTierOf('--mptk-c-card-radius') },
  { name: '图标字号', label: 'Icon', value: '跟随所在文字' },
]

const groups: Record<string, { label: string; count: number }> = {}
for (const row of KIT_CONFIG_ROWS) {
  const entry = groups[row.group] ?? { label: row.groupLabel, count: 0 }
  entry.count += 1
  groups[row.group] = entry
}
const GROUP_STATS = Object.values(groups)

/** 差异文件示例只写别名，不写生效后的字面量。 */
const SAMPLE = KIT_CONFIG_ROWS.find((row) => row.group === 'light' && row.alias.startsWith('@')) ?? KIT_CONFIG_ROWS[0]
const CONFIG_LINES = [
  '// kit.config.mjs（项目根，只写与库默认不同的键）',
  'export default {',
  `  ${SAMPLE.group}: {`,
  `    "${SAMPLE.key}": "${SAMPLE.alias}",`,
  '  },',
  '}',
]

/** 色条上的字按底色亮度取黑或白，只解决可读性，不参与主题。 */
function inkOf(raw: string) {
  let hex = raw.replace('#', '')
  if (hex.length === 3) hex = hex.split('').map((char) => char + char).join('')
  const value = parseInt(hex, 16)
  if (Number.isNaN(value)) return 'white'
  const luma = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)
  return luma > 150 ? 'black' : 'white'
}

/** 明暗两条：色块自身带主题标记，条上写的是生成表里的别名。 */
function Swatches({ token }: { token: string }) {
  return (
    <View className="demo-row demo-swatch-row">
      {(['light', 'dark'] as const).map((mode) => {
        const value = configValue(mode, token)
        return (
          <Tag
            key={mode}
            size="xs"
            className={`mptk-${mode} demo-swatch--bar demo-swatch--${token}`}
          >
            <Text className={`demo-swatch__ink demo-swatch__ink--${inkOf(value)}`}>{aliasOf(mode, token)}</Text>
          </Tag>
        )
      })}
    </View>
  )
}

const EXPORT_ROWS = [
  { name: '固定明色', label: 'styles/theme-light', value: '引入即锁明色' },
  { name: '固定暗色', label: 'styles/theme-dark', value: '引入即锁暗色' },
  { name: '跟随系统', label: 'styles/theme-auto', value: '按系统偏好切换' },
  { name: '运行时切换', label: 'styles/theme-runtime', value: 'setThemeMode 三态' },
]

export default function ThemeConfigPage() {
  const render = (id: string) => {
    if (id === 'settings') {
      return (
        <View>
          <Card className="demo-card">
            <CardHead><View className="mptk-card__title">基础配置</View></CardHead>
            <CellGroup>
              {BASE_TOKENS.map((row) => (
                <Cell key={row.token} title={row.name} value={<Swatches token={row.token} />} />
              ))}
              <Cell title="边框" value={<Swatches token="border" />} />
            </CellGroup>
          </Card>

          <Card className="demo-card">
            <CardHead><View className="mptk-card__title">颜色配置</View></CardHead>
            <CellGroup>
              {COLOR_TOKENS.map((row) => (
                <Cell key={row.token} title={row.name} value={<Swatches token={row.token} />} />
              ))}
            </CellGroup>
          </Card>

          <Card className="demo-card">
            <CardHead><View className="mptk-card__title">默认值</View></CardHead>
            <CellGroup>
              {DEFAULT_ROWS.map((row) => (
                <Cell key={row.name} title={row.name} label={row.label} value={row.value} />
              ))}
            </CellGroup>
          </Card>

          <Card className="demo-card">
            <CardHead>
              <View className="mptk-card__title">可配分组</View>
              <View className="mptk-card__subtitle">全部键与当前生效值见 kit.config.mjs 与生成表</View>
            </CardHead>
            <CellGroup>
              {GROUP_STATS.map((group) => (
                <Cell key={group.label} title={group.label} value={`${String(group.count)} 项可配`} />
              ))}
            </CellGroup>
          </Card>
        </View>
      )
    }
    if (id === 'config-file') {
      return (
        <View>
          <Card className="demo-card">
            <CardHead>
              <View className="mptk-card__title">配置文件</View>
              <View className="mptk-card__subtitle">覆盖只写要改的键，没写的继续吃默认值；值为真源别名</View>
            </CardHead>
            <CardContent>
              <View className="demo-code">
                {CONFIG_LINES.map((line, index) => (
                  <Text key={`${String(index)}-${line}`} className="demo-code__line">{line}</Text>
                ))}
              </View>
            </CardContent>
          </Card>
        </View>
      )
    }
    if (id === 'theme-flow') {
      return (
        <View>
          <Card className="demo-card">
            <CardHead>
              <View className="mptk-card__title">主题接入与生效链路</View>
              <View className="mptk-card__subtitle">四种出口选一个引入；运行时切换再调 setThemeMode</View>
            </CardHead>
            <CellGroup>
              {EXPORT_ROWS.map((row) => (
                <Cell key={row.name} title={row.name} label={row.label} value={row.value} />
              ))}
            </CellGroup>
          </Card>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="theme-config" render={render} />
}
