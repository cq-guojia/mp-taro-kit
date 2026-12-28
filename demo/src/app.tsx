import type { ReactNode } from 'react'
import app, { createTaroStorageDriver, withPullDownRefresh } from 'mp-taro-kit/app'
import storage from 'mp-taro-kit/storage'
import { ToastHost } from 'mp-taro-kit/toast'
import { DialogHost } from 'mp-taro-kit/dialog'
import { initialThemeMode } from './settings'

// 对外图标样式由 Icon 组件出口带入，这里只引演示站自有的图标样式。
import './icons/mp-taro-kit/demo/color/style/index.scss'
import './app.scss'

function App({ children }: { children?: ReactNode }) {
  return <>{children}</>
}

// 存储 driver 必须在任何 initialThemeMode() 之前注册：createKitApp 的参数先求值，主题从缓存读要用它。
storage.setDefaultStorageDriver(createTaroStorageDriver())

// 一条接入：平台 faces 走 Taro 默认实现，安全区 / 主题 / 命令宿主全收在这里。
// 主题样式由插件按 kit.config.mjs 的 theme 自动打包，不再手动 import；
// 主题模式从本地缓存读，冷启动不再回落到 auto。
export default app.createKitApp(App, {
  theme: { mode: initialThemeMode() },
  commandHosts: [ToastHost, DialogHost],
  // 全局统一配置下拉刷新默认值：所有开了 pullDownRefresh 的页面默认继承弹性波浪 + 品牌色圆环。
  pullDownRefresh: withPullDownRefresh({
    threshold: 84,
    maxDistance: 420,
    ring: { size: 28, thickness: 2.6 },
  }),
})
