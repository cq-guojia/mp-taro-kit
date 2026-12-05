import { Text, View } from '@tarojs/components'
import { Tag } from 'mp-taro-kit/ui/display'
import type { TagSize, TagType } from 'mp-taro-kit/ui/display'

import 'mp-taro-kit/ui/display/style'
/* 带图标的标签要用到图标字形，字体样式得由宿主显式引一次（聚合入口转发到基础包）。 */
import 'mp-taro-kit/ui/icon/style'
import { DemoPage } from '../../components/DemoBlock'

const SIZES: TagSize[] = ['3xs', 'xxs', 'xs', 'sm', 'md']
const TYPES: { value: TagType; label: string }[] = [
  { value: 'default', label: '默认' },
  { value: 'primary', label: '业务' },
  { value: 'success', label: '成功' },
  { value: 'warning', label: '警告' },
  { value: 'danger', label: '危险' },
]

export default function TagPage() {
  const render = (id: string) => {
    if (id === 'tag') {
      /* 尺寸档要横着比才看得出高低，块内不再写注释，档名就是标签自己的内容。 */
      return (
        <View className="demo-row">
          {SIZES.map((size) => (
            <Tag key={size} className="demo-item" size={size}>
              {size}
            </Tag>
          ))}
        </View>
      )
    }
    if (id === 'tag-inline') {
      /* 文字后面的小标记：行内组合用 flex + 基线对齐，标记跟着正文走、不另占一行。 */
      return (
        <View className="demo-stack">
          <View className="demo-inline">
            <Text>会员价 ¥99</Text>
            <Tag className="demo-inline__mark" size="3xs" type="primary">
              新客
            </Tag>
          </View>
          <View className="demo-inline">
            <Text>已售 2,480 件</Text>
            <Tag className="demo-inline__mark" size="3xs" variant="soft" type="danger">
              热卖
            </Tag>
          </View>
          <View className="demo-inline">
            <Text>积分 2,480</Text>
            <Tag className="demo-inline__mark" size="3xs" variant="outline" type="warning">
              即将过期
            </Tag>
          </View>
        </View>
      )
    }
    if (id === 'tag-type') {
      return (
        <View className="demo-row">
          {TYPES.map((item) => (
            <Tag key={item.value} className="demo-item" type={item.value}>
              {item.label}
            </Tag>
          ))}
        </View>
      )
    }
    if (id === 'tag-variant') {
      return (
        <View className="demo-row">
          <Tag className="demo-item" type="primary" variant="solid">
            实心
          </Tag>
          <Tag className="demo-item" type="primary" variant="soft">
            浅底
          </Tag>
          <Tag className="demo-item" type="primary" variant="outline">
            描边
          </Tag>
        </View>
      )
    }
    if (id === 'tag-radius') {
      return (
        <View className="demo-row">
          <Tag className="demo-item">默认圆角</Tag>
          <Tag className="demo-item" radius="lg">
            lg
          </Tag>
          <Tag className="demo-item" radius="pill">
            胶囊
          </Tag>
          <Tag className="demo-item" mark type="primary">
            标记
          </Tag>
        </View>
      )
    }
    if (id === 'tag-icon') {
      return (
        <View className="demo-stack">
          <View className="demo-row">
            <Tag className="demo-item" icon="common.base:xihuan">
              喜欢
            </Tag>
            <Tag className="demo-item" iconAfter="common.base:jia">
              加一个
            </Tag>
            <Tag className="demo-item" icon="common.base:info" type="primary" variant="soft">
              说明
            </Tag>
          </View>
          <View className="demo-row">
            <Tag className="demo-item" size="xxs" icon="common.base:xihuan" />
            <Tag className="demo-item" size="xs" icon="common.base:xihuan" />
            <Tag className="demo-item" size="sm" icon="common.base:xihuan" />
            <Tag className="demo-item" size="md" icon="common.base:xihuan" />
          </View>
        </View>
      )
    }
    return null
  }

  return <DemoPage pageId="tag" render={render} />
}
