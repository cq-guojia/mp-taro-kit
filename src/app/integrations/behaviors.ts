import { setBehaviorRegistry } from '../../behaviors/registry.js'
import type { KitBehaviorsOption, KitBehaviorSchedule } from '../../behaviors/index.js'
import { defineKitIntegration } from './contract.js'

export interface BehaviorsIntegrationOptions {
  behaviors: KitBehaviorsOption
  schedule?: KitBehaviorSchedule
}

/** 页面 / 组件生命周期行为：每次 createKitApp 整体重设注册表，不进配置指纹；移除时清空。 */
export function withBehaviors(
  behaviors: KitBehaviorsOption,
  schedule?: { default: KitBehaviorSchedule },
) {
  const options: BehaviorsIntegrationOptions = schedule?.default === undefined
    ? { behaviors }
    : { behaviors, schedule: schedule.default }
  return defineKitIntegration({
    name: 'behaviors',
    order: 40,
    replay: 'always',
    options,
    apply: () => setBehaviorRegistry({
      behaviors: options.behaviors,
      ...(options.schedule === undefined ? {} : { schedule: options.schedule }),
    }),
    cleanup: () => setBehaviorRegistry({}),
  })
}
