import { setGlobalShare } from '../../share/registry.js'
import type { KitShareOptions } from '../../share/types.js'
import { defineKitIntegration } from './contract.js'

export type ShareIntegrationOptions = KitShareOptions

/** 应用级分享默认配置与后置钩子；随总指纹重放；移除时清空旧配置。 */
export function withShare(options: ShareIntegrationOptions) {
  return defineKitIntegration({
    name: 'share',
    order: 20,
    replay: 'fingerprint',
    options,
    apply: () => setGlobalShare(options),
    cleanup: () => setGlobalShare(undefined),
  })
}
