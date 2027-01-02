/**
 * KitPage 可选重型能力注入槽：核心壳只持有槽位与类型，不静态 import 指示器、二楼引导与内置 loading。
 * 显式 `import 'mp-taro-kit/kit-page/with-features'` 注册后生效；未注册且配置启用时会一次性告警。
 * `withPullDownRefresh` / `withSecondFloor` 保持纯策略层，不引入组件与 Taro UI 依赖。
 */
import type { ComponentType } from 'react'
import type { ElasticWaveIndicatorProps } from './ElasticWaveIndicator.js'
import type { SecondFloorLayerProps } from './SecondFloorLayer.js'
import type { useSecondFloorGuide as realUseSecondFloorGuide } from './use-second-floor-guide.js'
import type { LoadingFollowCount as RealLoadingFollowCount } from './LoadingFollowCount.js'
import { createSingleton } from '../utils/singleton.js'

export type UseSecondFloorGuide = typeof realUseSecondFloorGuide
export type LoadingFollowCountComponent = typeof RealLoadingFollowCount

export interface KitPageCapabilities {
  ElasticWaveIndicator?: ComponentType<ElasticWaveIndicatorProps>
  SecondFloorLayer?: ComponentType<SecondFloorLayerProps>
  useSecondFloorGuide?: UseSecondFloorGuide
  LoadingFollowCount?: LoadingFollowCountComponent
}

const slot = createSingleton('kit-page.capabilities', () => ({ current: {} as KitPageCapabilities }))

export function getKitPageCapabilities(): KitPageCapabilities {
  return slot.current
}

export function registerKitPageCapabilities(patch: KitPageCapabilities): void {
  slot.current = { ...slot.current, ...patch }
}

const warnedCapabilities = new Set<string>()

/** 能力缺失告警（每个键只告警一次，避免渲染抖动刷屏）。 */
export function warnMissingCapabilityOnce(key: string, message: string): void {
  if (warnedCapabilities.has(key)) return
  warnedCapabilities.add(key)
  console.warn('[mp-taro-kit/kit-page]', message)
}

const IDLE_GUIDE = {
  phase: 'idle' as const,
  snap: null,
  peekHeight: 0,
  peekActive: false,
  indicator: undefined,
  dismiss() {},
  releaseForPull() {},
  notifyMove() {},
  notifyScroll() {},
  notifyOpen() {},
  notifySettle() {},
}

/** 未注册引导能力时的无操作实现：hook 调用次数与真实现一致，不会破坏 Rules of Hooks。 */
export const noopUseSecondFloorGuide: UseSecondFloorGuide = (() => IDLE_GUIDE) as UseSecondFloorGuide
