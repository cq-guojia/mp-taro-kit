/**
 * 本模块位于依赖图叶子位置：只有它 import 各层，任何层都不 import 它，因此无循环。
 */
import { clearRegistryForTesting } from '../store/registry.js'
import { deleteSingleton } from '../utils/singleton.js'
import { resetThemeForTests } from '../theme/theme.js'
import { resetSafeAreaForTests } from '../utils/safe-area.js'
import { resetCssLengthForTests } from '../utils/css-length.js'
import { resetToastForTests } from '../toast/state.js'
import { resetDialogForTests } from '../dialog/state.js'
import { resetImagePopupForTests } from '../image-popup/state.js'
import { resetLoadingForTests } from '../loading/state.js'
import { resetHostMountsForTests } from '../utils/host-mounts.js'
import { resetCommandHostsForTests } from '../command-host/state.js'
import { resetForTests as resetCoreForTests } from '../platform/configure.js'
import { resetRouterForTests } from '../router/reset.js'
import { resetHttpForTests } from '../http/client.js'
import { resetHttpRegistryForTests } from '../http/registry.js'
import { clearDefaultStorageDriver } from '../storage/create-storage.js'
import store from '../store/index.js'
import { resetStartupForTests } from '../app/startup.js'
import { resetPageScopesForTests } from '../kit-page/page-scope.js'
import { resetPageLifecycleSlotForTests } from '../kit-page/page-lifecycle-slot.js'
import { resetShareForTests } from '../share/registry.js'
import { resetBehaviorsForTests } from '../behaviors/registry.js'
import { resetLifecycleStopForTests } from '../app/lifecycle-stop.js'

/**
 * 全局测试复位唯一入口。顺序不可换：
 * 1) 各域原地复位——需要 registry 与单例仍可达，才能退订 faces、清 timer、
 *    并 resolve 掉挂起的 dialog Promise；
 * 2) 丢弃持有旧 store 引用的单例，避免 split-brain；
 * 3) 最后清 store registry。
 * 注意：nextGlobalSeq 的计数器故意不清空，复位后继续递增，避免 id 复用撞上存活闭包。
 */
export function resetKitForTests(): void {
  resetToastForTests()
  resetDialogForTests()
  resetImagePopupForTests()
  resetLoadingForTests()
  resetHostMountsForTests()
  resetCommandHostsForTests()
  resetThemeForTests()
  resetSafeAreaForTests()
  resetCssLengthForTests()
  resetCoreForTests()
  resetRouterForTests()
  resetHttpForTests()
  resetHttpRegistryForTests()
  resetStartupForTests()
  resetPageScopesForTests()
  resetPageLifecycleSlotForTests()
  resetShareForTests()
  resetBehaviorsForTests()
  resetLifecycleStopForTests()
  clearDefaultStorageDriver()
  store.setDefaultPersistStorage(undefined)

  deleteSingleton('toast')
  deleteSingleton('dialog')
  deleteSingleton('image-popup')
  deleteSingleton('overlay')
  // loading 槽挂在内部单例上（core 的请求开关与 ui 的订阅共用同一份），不复位会把计数带进下一个用例。
  deleteSingleton('loading-slot')
  deleteSingleton('host-mounts')
  deleteSingleton('theme')
  deleteSingleton('safe-area')
  deleteSingleton('css-length')
  deleteSingleton('kit-config')
  deleteSingleton('page-key')
  // 路由 provider 与页面身份同源注入，不复位会把上一个用例的读取器带进下一个。
  deleteSingleton('page-route')
  deleteSingleton('page-url')
  deleteSingleton('app-config')
  // 语言表与当前语言也挂在共享单例上，不复位会让上一个用例的语言串到下一个。
  deleteSingleton('i18n')
  // 页面身份表（page-keys）故意不删：KitPage 的 useState 已存下旧 id，
  // 换一张表会让同一页面两侧算出不同 id，命令侧直接误判「未挂载」。
  // 以下几类持有闭包可变状态（导航状态机 / app 指纹 / 宿主数组 / 窗口同步回调），
  // 不持有 store 引用；挂起 Promise 已在上一步按取消兑现（含导航 active 票），可以直接丢弃单例对象。
  deleteSingleton('core/router-navigation')
  deleteSingleton('core/route-channel')
  deleteSingleton('core/router-hooks')
  deleteSingleton('core/http')
  deleteSingleton('core/http-registry')
  deleteSingleton('kit-app')
  deleteSingleton('kit-hosts')
  deleteSingleton('kit-window-background')
  deleteSingleton('page-lifecycle-cores')
  deleteSingleton('share')
  deleteSingleton('share-platform')
  deleteSingleton('behaviors')
  // 频控内存表与锁表都是进程内单例，不复位会把上一个用例的频控记录或锁状态带进下一个。
  deleteSingleton('frequency-session')
  deleteSingleton('frequency-locks')
  // 导航栏回首页策略是 app 级全局默认，不复位会把上一个用例的首页带进下一个。
  deleteSingleton('nav-bar-home')
  deleteSingleton('nav-bar-presets')
  // 下拉刷新与二楼全局默认策略同样挂共享单例，避免跨用例串色或串槽位。
  deleteSingleton('pull-down-refresh-policy')
  deleteSingleton('second-floor-policy')
  clearRegistryForTesting()
}
