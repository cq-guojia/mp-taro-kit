import type { ReactNode } from 'react'
import {
  createKitApp, createTaroStorageDriver, setDefaultStorageDriver,
} from 'mp-taro-kit/app'
import { ToastHost } from 'mp-taro-kit/toast'
import { DialogHost } from 'mp-taro-kit/dialog'
import { HOST_KIT_CONFIG } from 'mp-taro-kit/config/generated'
import { initialThemeMode } from './settings'

import 'mp-taro-kit/theme/runtime'
// 对外图标样式由 Icon 组件出口带入，这里只引演示站自有的图标样式。
import './icons/mp-taro-kit/demo/color/style/index.scss'
import './app.scss'

function App({ children }: { children?: ReactNode }) {
  return <>{children}</>
}

// 存储 driver 必须在任何 initialThemeMode() 之前注册：createKitApp 的参数先求值，主题从缓存读要用它。
setDefaultStorageDriver(createTaroStorageDriver())

// 一条接入：平台 faces 走 Taro 默认实现，安全区 / 主题 / 命令宿主全收在这里。
// 主题样式与 app.json / theme.json 仍留在消费方（编译期 / 业务自己的东西）；
// 主题模式从本地缓存读，冷启动不再回落到 auto。
export default createKitApp(App, {
  // 插件生成的 runtime / window 差异交给 createKitApp，在其余装配读取配置前注入。
  hostConfig: HOST_KIT_CONFIG,
  theme: { mode: initialThemeMode(), themeConfig: HOST_KIT_CONFIG.window },
  hosts: [ToastHost, DialogHost],
})
