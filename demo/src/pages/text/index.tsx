import { useState } from 'react'
import { Image, View } from '@tarojs/components'
import { Text, Span } from 'mp-taro-kit/text'
import toast from 'mp-taro-kit/toast'

import { DemoPage } from '../../components/DemoBlock'

const GIFT_IMAGE =
  'https://raw.githubusercontent.com/cq-guojia/mp-taro-kit/main/assets/popup/popup-header-search.png'

export default function TextPage() {
  const [days, setDays] = useState(3)
  const render = (id: string) => {
    if (id === 'inline-text') {
      return (
        <View className="demo-stack demo-stack--fill" onClick={() => setDays((value) => (value % 7) + 1)}>
          <View className="demo-text__line">
            <Text className="demo-text__title" size="md">
              本周已签到<Text className="demo-text__count">{days}</Text>天
            </Text>
          </View>
          <View className="demo-text__line">
            <Text size="sm">
              第<Text className="demo-text__count">{days}</Text>天
            </Text>
          </View>
          <View className="demo-text__line">
            <Text size="4xs">
              再签 <Text size="sm">{7 - days}</Text> 天可领额外奖励，点击标题切换天数
            </Text>
          </View>
          <View className="demo-text__line">
            <Text size="4xs">
              签到领取的“燃油补助”请前往
              <Text
                className="demo-text__link"
                onClick={(event) => {
                  event.stopPropagation()
                  void toast.showToast('打开我的油箱')
                }}
              >
                我的油箱
              </Text>
              查看及提取。
            </Text>
          </View>
        </View>
      )
    }
    if (id === 'long-wrap') {
      return (
        <View className="demo-stack demo-stack--fill">
          <View className="demo-text__line">
            <Text size="xs">
              活动说明：连续签到满七天即可领取“燃油补助”，补贴将发放至
              <Text className="demo-text__link" onClick={() => void toast.showToast('打开我的油箱')}>
                我的油箱
              </Text>
              ，可在有效期内在加油支付时直接抵扣；逾期未使用自动失效，具体规则以活动页为准。
            </Text>
          </View>
        </View>
      )
    }
    if (id === 'span-mix') {
      return (
        <View className="demo-stack demo-stack--fill">
          <View className="demo-text__line">
            <Span className="demo-span">
              <Text size="xs">随单赠送</Text>
              <Image className="demo-span__image" src={GIFT_IMAGE} mode="aspectFill" />
              <Text
                size="4xs"
                className="demo-text__link"
                onClick={() => void toast.showToast('查看赠品规则')}
              >
                赠品规则
              </Text>
            </Span>
          </View>
        </View>
      )
    }
    if (id === 'block-style') {
      return (
        <View className="demo-stack demo-stack--fill">
          <View className="demo-text__line">
            <Text className="demo-text__block" size="md">
              居中块级文本 <Text size="xl">{days}</Text> 天
            </Text>
          </View>
        </View>
      )
    }
    return null
  }
  return <DemoPage pageId="text" render={render} />
}
