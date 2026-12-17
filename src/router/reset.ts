import { router } from './index.js'
import { cancelActiveForTests } from './navigation.js'
import { routerState } from './state.js'

/**
 * 测试专用：兑现当前导航票，清空守卫与 `extend()` 挂上的业务方法。
 * 只由 `mp-taro-kit/testing` 的整包复位调用，不从 `mp-taro-kit/router` 公开。
 */
export function resetRouterForTests(): void {
  cancelActiveForTests()
  const current = routerState()
  const map = router as unknown as Record<string, unknown>
  for (const key of current.extended) delete map[key]
  current.before = []
  current.after = []
  current.extended = []
}
