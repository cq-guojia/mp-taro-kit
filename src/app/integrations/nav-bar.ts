import { setNavBarHomePolicy, type NavBarHomePolicy } from '../../nav-bar/home.js'
import { defineKitIntegration } from './contract.js'

export type NavBarIntegrationOptions = NavBarHomePolicy

/** 导航栏回首页策略：每次重设全局策略；未配的注册首页 / tabBar 清单在解析时懒读 app 配置。 */
export function withNavBar(options: NavBarIntegrationOptions = {}) {
  return defineKitIntegration({
    name: 'navBar',
    order: 30,
    replay: 'always',
    options,
    apply: () => setNavBarHomePolicy(options),
    cleanup: () => setNavBarHomePolicy(),
  })
}
