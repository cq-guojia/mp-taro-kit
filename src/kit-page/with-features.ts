/**
 * KitPage 可选重型能力按需装配入口：import 这一条即把指示器 / 二楼引导频控 / 内置 loading 注入核心壳。
 * 极简 `<KitPage>` 不引本文件，也不触发 withPullDownRefresh / withSecondFloor 时，这些模块不进依赖图。
 */
import { registerKitPageCapabilities } from './capability-slot.js'
import { ElasticWaveIndicator } from './ElasticWaveIndicator.js'
import { SecondFloorLayer } from './SecondFloorLayer.js'
import { useSecondFloorGuide } from './use-second-floor-guide.js'
import { LoadingFollowCount } from './LoadingFollowCount.js'

registerKitPageCapabilities({
  ElasticWaveIndicator,
  SecondFloorLayer,
  useSecondFloorGuide,
  LoadingFollowCount,
})

export { ElasticWaveIndicator, type ElasticWaveIndicatorProps } from './ElasticWaveIndicator.js'
