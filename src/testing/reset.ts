/**
 * 本模块位于依赖图叶子位置：只有它 import 各层，任何层都不 import 它，因此无循环。
 */
import { clearRegistryForTesting } from '../store/registry.js'
import { deleteSingleton } from '../store/singleton.js'
import { resetThemeForTests } from '../runtime/theme.js'
import { resetSafeAreaForTests } from '../runtime/safe-area.js'
import { resetUIForTests } from '../ui/commands.js'
import { resetForTests as resetCoreForTests } from '../core/configure.js'
import { resetRouterForTests } from '../core/router/index.js'
import { resetHttpForTests } from '../core/http/client.js'
import { resetLoginDialogForTests } from '../app/login-dialog.js'
import { clearDefaultStorageDriver } from '../storage/create-storage.js'
import { setDefaultPersistStorage } from '../store/index.js'

/**
 * 全局测试复位唯一入口。顺序不可换：
 * 1) 各域原地复位——需要 registry 与单例仍可达，才能退订 faces、清 timer、
 *    并 resolve 掉挂起的 dialog / login-dialog Promise；
 * 2) 丢弃持有旧 store 引用的单例，避免 split-brain；
 * 3) 最后清 store registry。
 * 注意：nextGlobalSeq 的计数器故意不清空，复位后继续递增，避免 id 复用撞上存活闭包。
 */
export function resetKitForTests(): void {
  resetUIForTests()
  resetThemeForTests()
  resetSafeAreaForTests()
  resetCoreForTests()
  resetRouterForTests()
  resetHttpForTests()
  resetLoginDialogForTests()
  clearDefaultStorageDriver()
  setDefaultPersistStorage(undefined)

  deleteSingleton('ui')
  // loading 槽挂在 runtime 单例上（core 的请求开关与 ui 的订阅共用同一份），不复位会把计数带进下一个用例。
  deleteSingleton('loading-slot')
  deleteSingleton('theme')
  deleteSingleton('safe-area')
  deleteSingleton('kit-config')
  deleteSingleton('page-key')
  // 语言表与当前语言也挂在共享单例上，不复位会让上一个用例的语言串到下一个。
  deleteSingleton('i18n')
  // 页面身份表（page-keys）故意不删：KitPage 的 useState 已存下旧 id，
  // 换一张表会让同一页面两侧算出不同 id，命令侧直接误判「未挂载」。
  // 以下五个持有闭包可变状态（路由锁 / app 指纹 / 登录窗注册 / 宿主数组 / 窗口同步回调），
  // 不持有 store 引用；挂起 Promise 已在上一步按取消兑现，可以直接丢弃单例对象。
  deleteSingleton('core/route-lock')
  deleteSingleton('core/route-channel')
  deleteSingleton('core/router-hooks')
  deleteSingleton('core/http')
  deleteSingleton('kit-app')
  deleteSingleton('login-dialog')
  deleteSingleton('kit-hosts')
  deleteSingleton('kit-window-background')
  clearRegistryForTesting()
}
