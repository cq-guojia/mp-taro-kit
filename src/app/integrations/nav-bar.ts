import { setNavBarHomePolicy, type NavBarHomePolicy } from '../../nav-bar/home.js'
import { setNavBarPresets, type NavBarPreset } from '../../nav-bar/preset.js'
import { defineKitIntegration } from './contract.js'

export interface NavBarIntegrationOptions extends NavBarHomePolicy {
  /** 导航栏命名档案；页面用 `navBar.preset` 取用并局部覆盖 */
  presets?: Record<string, NavBarPreset>
}

/** 导航栏回首页策略与命名档案：每次重设全局策略；未配的注册首页 / tabBar 清单在解析时懒读 app 配置。 */
export function withNavBar(options: NavBarIntegrationOptions = {}) {
  const { presets, ...homePolicy } = options
  return defineKitIntegration({
    name: 'navBar',
    order: 30,
    replay: 'always',
    options,
    apply: () => {
      setNavBarHomePolicy(homePolicy)
      setNavBarPresets(presets)
    },
    cleanup: () => {
      setNavBarHomePolicy()
      setNavBarPresets()
    },
  })
}
