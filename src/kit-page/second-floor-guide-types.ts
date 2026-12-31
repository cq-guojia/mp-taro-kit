import type { ReactNode } from 'react'
import type {
  FrequencyHandle,
  FrequencyHooks,
  FrequencyRule,
  FrequencyStore,
} from '../frequency/types.js'

/** 二楼入口引导播放阶段被打断的原因；unmount 仅清理定时器，不回调。 */
export type KitPageSecondFloorGuideInterruptReason = 'touch' | 'scroll' | 'open' | 'hide' | 'unmount'

interface SecondFloorGuideBaseOptions extends FrequencyHooks {
  /** 进页首帧稳定后的延迟触发时间（ms）；默认 300。 */
  delayMs?: number
  /** 引导露出高度：number 按 px，string 支持 rpx / px / 百分比（按视口高度）；默认 '33%'（约 1/3 屏高）。 */
  offset?: number | string
  /** 持续时长（ms），默认 2000；到期后按 `secondFloor.transition.durationMs`（默认 320ms）收回。 */
  duration?: number
  /** 波浪凹槽内底部小灰标：不传渲染默认极简细双下尖角，false 隐藏，传 ReactNode 自定义（不叠加默认图标）。 */
  indicator?: ReactNode | false
  /** 用户真正拉进二楼触发 onOpen 时是否自动 markCompleted；默认 true。 */
  stopOnOpen?: boolean
  /** 引导在 delay 后真正展开/收回期间被手势 / 打开 / 隐藏打断时回调。 */
  onInterrupt?: (reason: KitPageSecondFloorGuideInterruptReason) => void
}

/** 二楼入口引导配置：必须传 `handle`，或传非空 `id`（可选 `rule` / `store`）。 */
export type KitPageSecondFloorGuideOptions =
  | (SecondFloorGuideBaseOptions & {
      /** 已有频率 handle；传入时优先于内联 id / rule / store。 */
      handle: FrequencyHandle
      id?: undefined
      rule?: undefined
      store?: undefined
    })
  | (SecondFloorGuideBaseOptions & {
      /** 频控唯一标识；运行时为空且未传 handle 时 console.warn 并静默跳过引导。 */
      id: string
      handle?: undefined
      /** 可选：频控规则（maxCount / cooldown / windowLimit 等）；不传用频控库默认。 */
      rule?: FrequencyRule
      /** 可选：自定义存储适配器（覆盖频率库默认本地存储）。 */
      store?: FrequencyStore
    })
