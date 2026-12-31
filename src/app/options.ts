import type { KitIntegration } from './integrations/contract.js'
import type { HttpIntegrationOptions } from './integrations/http.js'
import type { NavBarIntegrationOptions } from './integrations/nav-bar.js'
import type { ShareIntegrationOptions } from './integrations/share.js'
import type { BehaviorsIntegrationOptions } from './integrations/behaviors.js'
import type { PullDownRefreshIntegrationOptions } from './integrations/pull-down-refresh.js'
import type { SecondFloorIntegrationOptions } from './integrations/second-floor.js'
import type { CommandHost } from './kit-hosts.js'
import type { LifecycleStopHandler } from './lifecycle-stop.js'
import type { StartupHooks } from './startup.js'
import type { ThemeMode } from '../theme/theme.js'

export interface CreateKitAppOptions {
  /**
   * 主题：运行时初始模式与明暗切换回调。
   * 主题样式打包模式由 kit.config.mjs 的 theme 决定，不在这里。
   */
  theme?: {
    mode?: ThemeMode
    /** 明暗结果变化时触发；参数 dark = 当前是否暗色。 */
    onThemeChange?: (dark: boolean) => void
  }
  /**
   * 要挂载的命令宿主，默认空（不挂任何命令宿主）。
   * 用哪个命令就从对应能力域显式 import Host 传进来；不传即不挂，调命令会抛错。
   */
  commandHosts?: readonly CommandHost[]
  /**
   * 应用启动。init 完成后页面生命周期继续；background 在 init 成功后启动，
   * 与页面流程并行，失败记录日志。跨阶段传值用业务闭包变量。
   * 未配置时页面直接进入自身生命周期。
   */
  startup?: StartupHooks
  /**
   * 生命周期停止的全局兜底：页面调用 `stop()` 后、页面自己的 `onLifecycleStop`
   * 没返回 `false` 时执行。只对页面生效（组件停止只影响组件自己）。
   */
  onLifecycleStop?: LifecycleStopHandler
  /** 应用级命名 HTTP 实例：由 `withHttp()` 创建，独立指纹。 */
  http?: KitIntegration<HttpIntegrationOptions>
  /** 应用级分享配置：由 `withShare()` 创建，随总指纹重放。 */
  share?: KitIntegration<ShareIntegrationOptions>
  /** 导航栏回首页策略：由 `withNavBar()` 创建，每次重设。 */
  navBar?: KitIntegration<NavBarIntegrationOptions>
  /** 页面 / 组件生命周期行为：由 `withBehaviors()` 创建，每次重设。 */
  behaviors?: KitIntegration<BehaviorsIntegrationOptions>
  /** 应用级下拉刷新默认策略：由 `withPullDownRefresh()` 创建，每次重设。 */
  pullDownRefresh?: KitIntegration<PullDownRefreshIntegrationOptions>
  /** 应用级二楼默认策略：由 `withSecondFloor()` 创建，每次重设。 */
  secondFloor?: KitIntegration<SecondFloorIntegrationOptions>
}
