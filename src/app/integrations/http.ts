import { configureHttp } from '../../http/registry.js'
import type { HttpInstanceOptions } from '../../http/types.js'
import { defineKitIntegration } from './contract.js'

export interface HttpIntegrationOptions {
  instances: Record<string, HttpInstanceOptions>
}

/** 应用级命名 HTTP 实例：独立指纹，主题等无关配置变化不重建已配置的实例。 */
export function withHttp(options: HttpIntegrationOptions) {
  return defineKitIntegration({
    name: 'http',
    order: 10,
    replay: 'independent',
    options,
    apply: () => configureHttp(options),
  })
}
