import { View } from '@tarojs/components'
import { Cell, CellGroup } from 'mp-taro-kit/cell'

import { DemoPage } from '../../components/DemoBlock'

export default function RouterPage() {
  const render = (id: string) => {
    if (id === 'router-core') {
      return (
        <>
          <CellGroup>
            <Cell title="导入" value="import { router } from 'mp-taro-kit/router'" />
            <Cell title="to" value="router.to(path, params?, options?)" />
            <Cell title="replace" value="router.replace(path, params?, options?)" />
            <Cell title="back" value="router.back(delta?, params?)" />
            <Cell title="取参" value="router.consumeParams()" />
          </CellGroup>
          <View className="mptk-card__title">各跳转的差别</View>
          <CellGroup>
            <Cell title="to" value="查重命中回栈复用，否则压栈；栈满替换栈顶" />
            <Cell title="replace" value="命中回栈更参，否则替换栈顶" />
            <Cell title="reLaunch" value="销毁全部页面后单页重开" />
            <Cell title="switchTab" value="切换 tab 页，不支持传参" />
            <Cell title="back" value="回退指定层数，可带参；仅剩一页时拒绝" />
          </CellGroup>
          <View className="mptk-card__title">声明式跳转</View>
          <CellGroup>
            <Cell title="navigate" value="router.navigate({ path, params, action })" />
            <Cell title="默认 push" value="{ path: 'pages/detail/index', params: { id } }" />
            <Cell title="replace" value="{ action: 'replace', path: 'pages/login/index' }" />
            <Cell title="back" value="{ action: 'back', delta: 2, params }" />
            <Cell title="用途" value="接口 / 配置下发的跳转数据，用一份对象选动作" />
            <Cell title="写错时" value="未知 action、空 path、path 带 ? 或 # 当场抛错" />
          </CellGroup>
          <View className="mptk-card__title">选项</View>
          <CellGroup>
            <Cell title="meta" value="元数据，仅传给钩子；不进 URL" />
            <Cell title="force" value="跳过查重，强制新建实例" />
            <Cell title="skipBefore" value="跳过前置" />
            <Cell title="skipAfter" value="跳过后置" />
            <Cell title="before" value="追加前置，单个或数组" />
            <Cell title="after" value="追加后置，单个或数组" />
            <Cell title="runtime.router.warn" value="开发期告警，kit.config.mjs 配置" />
            <Cell title="返回值" value="Promise<Result<RouteOutcome>>" />
          </CellGroup>
        </>
      )
    }
    if (id === 'router-stack') {
      return (
        <>
          <CellGroup>
            <Cell title="基本用法" value="同一路径再 to 一次就回栈复用，不新开实例" />
            <Cell title="查重键" value="去除前导斜杠与查询串后的路径" />
            <Cell title="回栈命中" value="先写入页面实例参数，再 navigateBack" />
            <Cell title="取参" value="consumeParams() 在 onShow 一次性消费并清除" />
            <Cell title="栈深 / 快照" value="depth() / stack()，栈底在前" />
            <Cell title="栈深上限" value="平台上限 10 层，不可配置" />
          </CellGroup>
          <View className="mptk-card__title">边界</View>
          <CellGroup>
            <Cell title="tab 页" value="各 tab 独立栈，跨 tab 不查重" />
            <Cell title="系统返回" value="侧滑与导航栏返回不可拦截" />
          </CellGroup>
        </>
      )
    }
    if (id === 'router-before') {
      return (
        <CellGroup>
          <Cell title="beforeEach" value="按注册顺序串行，可 await 宿主弹窗" />
          <Cell title="返回 false" value="取消跳转，后置不执行" />
          <Cell title="返回路径" value="改跳目标，不再过守卫" />
          <Cell title="afterEach" value="成功、平台失败、改跳均执行，带 success 与 error" />
          <Cell title="注销" value="两个 API 都返回注销函数，只摘自己那份" />
          <Cell title="后置 false" value="仅停止后续钩子，不撤销已发生的跳转" />
        </CellGroup>
      )
    }
    if (id === 'router-extend') {
      return (
        <CellGroup>
          <Cell title="类型" value="declare module 扩充 RouteActions" />
          <Cell title="实现" value="satisfies RouteActions 保证签名一致" />
          <Cell title="注册" value="同一文件调用 router.extend，入口只 import 一次" />
          <Cell title="限制" value="扩展名不得覆盖核心方法" />
        </CellGroup>
      )
    }
    return null
  }

  return <DemoPage pageId="router" render={render} />
}
