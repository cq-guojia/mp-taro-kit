import { setPullDownRefreshPolicy, type PullDownRefreshPolicy } from '../../kit-page/pull-down-policy.js'
import { defineKitIntegration } from './contract.js'

export type PullDownRefreshIntegrationOptions = PullDownRefreshPolicy

/** 应用级下拉刷新默认策略：统一配置波浪背景、圆环大小/粗细/颜色或自定义 pulling / loading / content 槽位。 */
export function withPullDownRefresh(options: PullDownRefreshIntegrationOptions = {}) {
  return defineKitIntegration({
    name: 'pullDownRefresh',
    order: 35,
    replay: 'always',
    options,
    apply: () => setPullDownRefreshPolicy(options),
    cleanup: () => setPullDownRefreshPolicy(),
  })
}
