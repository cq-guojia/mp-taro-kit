import { setSecondFloorPolicy, type SecondFloorPolicy } from '../../kit-page/second-floor-policy.js'
import { defineKitIntegration } from './contract.js'

export type SecondFloorIntegrationOptions = SecondFloorPolicy

/** 应用级二楼默认策略：统一配置预览时机、圆角、配色、指示器、关闭按钮与时序，页面级按需覆盖单项。 */
export function withSecondFloor(options: SecondFloorIntegrationOptions = {}) {
  return defineKitIntegration({
    name: 'secondFloor',
    order: 36,
    replay: 'always',
    options,
    apply: () => setSecondFloorPolicy(options),
    cleanup: () => setSecondFloorPolicy(),
  })
}
