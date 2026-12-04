import { View, Text } from '@tarojs/components'
import { Loader, Spinner } from 'mp-taro-kit/ui/feedback'

import 'mp-taro-kit/ui/feedback/style'
import { DemoPage } from '../../components/DemoBlock'

const LOADER_SIZES = [
  { size: 'xs', px: '20px' },
  { size: 'sm', px: '22px' },
  { size: 'md', px: '24px' },
  { size: 'lg', px: '28px' },
  { size: 'xl', px: '36px' },
] as const

const COLORS = [
  { name: '绿色', value: '#00a870' },
  { name: '红色', value: '#e11d48' },
  { name: '紫色', value: '#7c3aed' },
] as const

export default function FeedbackPage() {
  const render = (id: string) => {
    if (id === 'loader-size') {
      return (
        <View className="demo-icon-sizes">
          {LOADER_SIZES.map(({ size, px }) => (
            <View className="demo-icon-size" key={size}>
              <Loader size={size} />
              <Text className="demo-icon-size__label">{size}</Text>
              <Text className="demo-icon-size__token">{px}</Text>
            </View>
          ))}
        </View>
      )
    }
    if (id === 'loader-variant') {
      return (
        <View className="demo-icon-sizes">
          <View className="demo-icon-size">
            <Loader />
            <Text className="demo-icon-size__label">ring</Text>
            <Text className="demo-icon-size__token">Loader 默认</Text>
          </View>
          <View className="demo-icon-size">
            <Loader variant="blocks" />
            <Text className="demo-icon-size__label">blocks</Text>
            <Text className="demo-icon-size__token">Loader</Text>
          </View>
          <View className="demo-icon-size">
            <Spinner variant="chase" size={24} />
            <Text className="demo-icon-size__label">chase</Text>
            <Text className="demo-icon-size__token">Spinner</Text>
          </View>
        </View>
      )
    }
    if (id === 'loader-color') {
      return (
        <View className="demo-icon-sizes">
          <View className="demo-icon-size">
            <Loader color={COLORS[0].value} />
            <Text className="demo-icon-size__label">{COLORS[0].name}</Text>
          </View>
          <View className="demo-icon-size">
            <Loader variant="blocks" color={COLORS[1].value} />
            <Text className="demo-icon-size__label">{COLORS[1].name}</Text>
          </View>
          <View className="demo-icon-size">
            <Spinner variant="chase" size={24} color={COLORS[2].value} />
            <Text className="demo-icon-size__label">{COLORS[2].name}</Text>
          </View>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="feedback" render={render} />
}
