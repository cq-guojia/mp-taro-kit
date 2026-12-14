import './style/index.css'

export {
  KitPage,
  useKitPageScroll,
  type KitPageProps,
  type KitPageNavBarProps,
  type KitAction,
} from './KitPage.js'
export { SafeArea, type SafeAreaProps } from './SafeArea.js'
// 页面基类与子组件基类随页面域导出：与 KitPage 同一出口，不另建顶层目录。
export { KitPageBase } from './KitPageBase.js'
export { KitComponentBase } from './KitComponentBase.js'
