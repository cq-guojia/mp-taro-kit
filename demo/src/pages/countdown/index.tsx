import { useState } from 'react'
import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'
import { useCountdown } from 'mp-taro-kit/countdown'
import { showToast } from 'mp-taro-kit/toast'

import { DemoPage } from '../../components/DemoBlock'

const LOOP_SECONDS = 10

/** 每轮结束换 key 重挂，倒计时从 10 秒重新开始，一直循环。 */
function LoopCountdown({ onEnd }: { onEnd: () => void }) {
  const { totalSeconds } = useCountdown({
    duration: LOOP_SECONDS * 1000,
    onEnd,
  })
  return <Cell title="剩余时间" value={`${totalSeconds} 秒`} />
}

export default function CountdownPage() {
  const [round, setRound] = useState(0)
  const render = (id: string) => {
    if (id === 'countdown-loop') {
      return (
        <>
          <CellGroup>
            <LoopCountdown
              key={round}
              onEnd={() => {
                void showToast('倒计时结束')
                setRound((value) => value + 1)
              }}
            />
          </CellGroup>
          <View className="mptk-card__title">调用</View>
          <CellGroup>
            <Cell title="" value="const { totalSeconds } = useCountdown({ duration: 10_000, onEnd })" />
            <Cell title="" value="const { minutes, seconds } = useCountdown({ targetAt: endAt })" />
          </CellGroup>
        </>
      )
    }
    return null
  }
  return <DemoPage pageId="countdown" render={render} />
}
