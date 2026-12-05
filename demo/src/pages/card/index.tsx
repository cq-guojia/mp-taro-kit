import { useState } from 'react'
import { View, Text, Image } from '@tarojs/components'
import { Card, CardContent, CardHead } from 'mp-taro-kit/ui/card'

import 'mp-taro-kit/ui/card/style'
import { DemoPage } from '../../components/DemoBlock'

/* 页裸展示：被演示的东西本身就是卡片，不再套示例外壳；每张卡挂 .demo-card 拿左右与间距。 */
const COVER_IMAGE =
  'https://raw.githubusercontent.com/cq-guojia/mp-taro-kit/main/assets/popup/popup-header-search.png'

export default function CardPage() {
  const [clicks, setClicks] = useState(0)
  const count = () => setClicks(clicks + 1)

  const render = (id: string) => {
    if (id === 'card-basic') {
      return (
        <Card className="demo-card" footer={<Text>查看详情</Text>}>
          <CardHead>
            <View className="mptk-card__title">订单 #20261205</View>
            <View className="mptk-card__subtitle">今天 14:20 · 已送达</View>
          </CardHead>
          <CardContent>天府大道中段 1268 号 3 栋 12 层</CardContent>
          <CardHead>
            <View className="mptk-card__title">商品清单</View>
          </CardHead>
          <CardContent>牛奶 ×2 · 面包 ×1 · 合计 ¥86.00</CardContent>
        </Card>
      )
    }
    if (id === 'card-cover') {
      return (
        <Card
          className="demo-card"
          cover={<Image className="demo-card-media" src={COVER_IMAGE} mode="widthFix" />}
          footer={<Text>立即参与</Text>}
        >
          <CardHead>
            <View className="mptk-card__title">搜索功能新升级</View>
            <View className="mptk-card__subtitle">想到即能搜到</View>
          </CardHead>
          <CardContent>支持图片 OCR 文字搜索、文档全文检索与智能标签找文件。</CardContent>
        </Card>
      )
    }
    if (id === 'card-style') {
      return (
        <>
          <Card className="demo-card">
            <CardHead>
              <View className="mptk-card__title">进行中</View>
              <View className="mptk-card__subtitle">默认形态 · 面 + 边</View>
            </CardHead>
            <CardContent>预计今天 14:20 送达</CardContent>
          </Card>
          <Card className="demo-card" variant="filled" color="purple">
            <CardHead>
              <View className="mptk-card__title">待付款</View>
              <View className="mptk-card__subtitle">filled · 只有面</View>
            </CardHead>
            <CardContent>30 分钟后关闭订单</CardContent>
          </Card>
          <Card className="demo-card" variant="outline" color="teal">
            <CardHead>
              <View className="mptk-card__title">已完成</View>
              <View className="mptk-card__subtitle">outline · 只有边</View>
            </CardHead>
            <CardContent>2026-11-28 签收</CardContent>
          </Card>
        </>
      )
    }
    if (id === 'card-state') {
      return (
        <>
          <Card className="demo-card" onClick={count}>
            <CardHead>
              <View className="mptk-card__title">可点击</View>
              <View className="mptk-card__subtitle">{`点一次加一 · 已点 ${clicks} 次`}</View>
            </CardHead>
            <CardContent>点击进入详情；示例只计数</CardContent>
          </Card>
          <Card className="demo-card" disabled onClick={count}>
            <CardHead>
              <View className="mptk-card__title">禁用</View>
              <View className="mptk-card__subtitle">点击无响应</View>
            </CardHead>
            <CardContent>已下架或不可选的卡片</CardContent>
          </Card>
          <Card className="demo-card" loading loadingContent={<CardContent>加载中…</CardContent>}>
            <CardHead>
              <View className="mptk-card__title">等待态</View>
              <View className="mptk-card__subtitle">给了 loadingContent 就换掉整个主体</View>
            </CardHead>
            <CardContent>等待内容由宿主注入</CardContent>
          </Card>
        </>
      )
    }
    return null
  }

  return <DemoPage pageId="card" render={render} />
}
