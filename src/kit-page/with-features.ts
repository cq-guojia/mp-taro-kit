/**
 * 兼容转发：KitPage 已默认包含重型 UI（指示器 / 二楼 / 内置 loading），不再需要单独 import 注册。
 * 保留本出口供已有引入路径平滑使用，统一转出四个重型能力。
 */
export { ElasticWaveIndicator, type ElasticWaveIndicatorProps } from './ElasticWaveIndicator.js'
export { SecondFloorLayer, type SecondFloorLayerProps } from './SecondFloorLayer.js'
export { useSecondFloorGuide } from './use-second-floor-guide.js'
export { LoadingFollowCount } from './LoadingFollowCount.js'
