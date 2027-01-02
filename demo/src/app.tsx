import type { ReactNode } from 'react'
import app, { createTaroStorageDriver } from 'mp-taro-kit/app'
import storage from 'mp-taro-kit/storage'
import { ToastHost } from 'mp-taro-kit/toast'
import { DialogHost } from 'mp-taro-kit/dialog'
// 演示站全页启用内置下拉/二楼与默认 loading UI，按需注入 KitPage 重型能力。
import 'mp-taro-kit/kit-page/with-features'
import { initialThemeMode } from './settings'

// 演示站图标页要展示全部 6 套对外包，显式按需引入全量注册表与全量样式；业务默认只带 common.base。
import 'mp-taro-kit/icon/registry-all'
import 'mp-taro-kit/icon/style-all'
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
})
