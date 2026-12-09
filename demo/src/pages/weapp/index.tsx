import { useState } from 'react'
import { View } from '@tarojs/components'
import { weapp } from 'mp-taro-kit/core/weapp'
import { Cell, CellGroup } from 'mp-taro-kit/ui/display/cell'

import 'mp-taro-kit/ui/display/cell/style'
import { DemoPage } from '../../components/DemoBlock'

type ProbeResult = { success: boolean; data: string; error: string }

const formatValue = (value: unknown): string => {
  if (value === undefined) return 'undefined'
  if (value instanceof Error) return value.message
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

export default function WeappPage() {
  const [result, setResult] = useState<ProbeResult | null>(null)

  const runLatestUserKey = async (): Promise<void> => {
    const manager = weapp.callSync('getUserCryptoManager')
    if (!manager.success) {
      setResult({ success: false, data: '', error: formatValue(manager.error) })
      return
    }
    const next = await weapp.callOn(manager.data, 'getLatestUserKey')
    setResult({
      success: next.success,
      data: next.success ? formatValue(next.data) : '',
      error: next.success ? '' : formatValue(next.error),
    })
  }

  const render = (id: string) => {
    if (id === 'weapp-call') {
      return (
        <>
          <View className="mptk-card__title">调用</View>
          <CellGroup>
            <Cell title="" value="const r = await weapp.call('login')" />
            <Cell title="" value="const r = weapp.callSync('getStorageSync', 'token')" />
            <Cell title="" value="const m = weapp.callSync('getUserCryptoManager')" />
            <Cell title="" value="await weapp.callOn(m.data, 'getLatestUserKey')" />
          </CellGroup>
          <View className="mptk-card__title">对象上的方法</View>
          <CellGroup>
            <Cell title="为什么单独一层" value="微信有的能力要先拿对象再调对象上的方法，不在 wx 顶层，扫方法名扫不到" />
            <Cell title="callOn" value="库补 success / fail，返回 WeappResult；success 表示平台回调已触发" />
            <Cell title="callOnSync" value="确实同步返回结果的方法用它；回调式方法（含 getRandomValues）用 callOn" />
            <Cell title="method 不存在" value="success:false；接收对象为空也一样，不抛" />
          </CellGroup>
          <View className="mptk-card__title">返回值</View>
          <CellGroup>
            <Cell title="success" value="true 没抛错 / false 抛错，错误在 error" />
            <Cell title="data" value="微信原样返回，业务成没成看这里" />
          </CellGroup>
          <View className="mptk-card__title">执行一次（真机确认）</View>
          <CellGroup>
            <Cell
              title="getLatestUserKey"
              label="callSync → callOn，点一次跑回调式实现"
              isLink
              onClick={() => void runLatestUserKey()}
            />
            <Cell title="success" value={result === null ? '尚未执行' : String(result.success)} />
            <Cell title="data" value={result?.data ?? '—'} />
            <Cell title="error" value={result?.error ?? '—'} />
          </CellGroup>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="weapp" render={render} />
}
