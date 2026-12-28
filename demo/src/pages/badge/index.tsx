import { View } from '@tarojs/components'
import { Badge } from 'mp-taro-kit/badge'

import { DemoPage } from '../../components/DemoBlock'

const SWATCH = 'demo-swatch demo-badge-swatch'

export default function BadgePage() {
  const render = (id: string) => {
    if (id === 'badge') {
      return (
        <View className="demo-row">
          <Badge className="demo-badge-item" count={5}><View className={SWATCH} /></Badge>
          <Badge className="demo-badge-item" count="新"><View className={SWATCH} /></Badge>
          <Badge className="demo-badge-item" dot><View className={SWATCH} /></Badge>
        </View>
      )
    }
    if (id === 'badge-max') {
      return (
        <View className="demo-row">
          {[9, 20, 120].map((value) => (
            <Badge key={value} className="demo-badge-item" count={value} max={99}><View className={SWATCH} /></Badge>
          ))}
        </View>
      )
    }
    if (id === 'badge-color') {
      return (
        <View className="demo-row">
          <Badge className="demo-badge-item" count={5} color="var(--mptk-business)"><View className={SWATCH} /></Badge>
          <Badge className="demo-badge-item" count="新" color="var(--mptk-success)"><View className={SWATCH} /></Badge>
          <Badge className="demo-badge-item" dot color="var(--mptk-warning)"><View className={SWATCH} /></Badge>
        </View>
      )
    }
    if (id === 'badge-standalone') {
      return (
        <View className="demo-row">
          <Badge className="demo-badge-item" count={20} />
          <Badge className="demo-badge-item" count="99+" />
          <Badge className="demo-badge-item" dot />
        </View>
      )
    }
    if (id === 'badge-dot-size') {
      return (
        <View className="demo-row">
          {(['xs', 'sm', 'md', 'lg'] as const).map((size) => (
            <Badge key={size} className="demo-badge-item" dot dotSize={size}><View className={SWATCH} /></Badge>
          ))}
          <Badge className="demo-badge-item" dot dotSize={14} />
          <Badge className="demo-badge-item" dot dotSize={14}><View className={SWATCH} /></Badge>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="badge" render={render} />
}
