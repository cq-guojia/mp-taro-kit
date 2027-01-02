// 依赖样式随本出口带入；KitPage 自身聚合样式由 KitPage.tsx 单处引入，两边互不重复。
import '../floating-action/style/index.css'
import '../overlay/style/index.css'
import '../loading/style/index.css'
import '../close-glyph/style/index.css'
import '../nav-bar/style/index.css'
import '../icon/fonts/common-base/style/index.css'

export {
  KitPage,
  useKitPageScroll,
  type KitPageProps,
  type KitPageNavBarProps,
  type KitPageScrollOptions,
  type KitPagePullDownRefreshOptions,
  type KitPagePullDownRefreshStyle,
  type KitPagePullDownRefreshState,
  type KitPageSecondFloorOptions,
  type KitPageSecondFloorMode,
  type KitPageSecondFloorStatus,
  type KitPageSecondFloorState,
  type KitPageSecondFloorOpenContext,
  type KitAction,
  type LinearGradient,
  type PullBackground,
  type PullDownRefreshBackground,
  type PullDownRefreshGradientStop,
  type PullDownRefreshPolicy,
  type PullDownRefreshRingOptions,
  type PullDownRefreshSafeTop,
  type PullDownRefreshTransitionOptions,
  type PullDownRefreshWaveGradient,
  type PullDownRefreshWaveOptions,
  type PullDownRefreshWaveState,
  type SecondFloorCloseButtonOptions,
  type SecondFloorGuideCommonOptions,
  type SecondFloorIndicatorState,
  type SecondFloorPolicy,
  type SecondFloorPreviewOptions,
  type SecondFloorStateSnapshot,
  type SecondFloorTransitionOptions,
  type ThemedColor,
} from './KitPage.js'
export type {
  KitPageSecondFloorGuideOptions,
  KitPageSecondFloorGuideInterruptReason,
} from './second-floor-guide-types.js'
export { ElasticWaveIndicator, type ElasticWaveIndicatorProps } from './ElasticWaveIndicator.js'
export { SafeArea, type SafeAreaProps } from './SafeArea.js'
// 不用 <KitPage> 壳的函数页面，用它补上分享回调（与壳内置桥接同一份实现）。
export { usePageShare } from './use-page-share.js'
// 页面生命周期：三相位 + 启动门 + 行为 + 停止，一个 hook 接管。
export { usePageLifecycle } from './use-page-lifecycle.js'
export type { PageLifecycleHandle, PageLifecycleOptions } from './use-page-lifecycle.js'
// 子组件：跑自己的一整套相位与行为，可单独停止。
// 等页面 load 相位执行一次走 usePageLoad；其余相位订阅仍是内部工具（use-after-page-phase.ts）。
export { useComponentLifecycle } from './use-component-lifecycle.js'
export type { ComponentLifecycleHandle, ComponentLifecycleOptions } from './use-component-lifecycle.js'
export { usePageLoad } from './use-after-page-phase.js'
export {
  useVisibleEffect,
  useVisibleUpdateEffect,
  type VisibleEffectContext,
  type VisibleEffectCallback,
  type UseVisibleEffectOptions,
} from './use-visible-effect.js'
export {
  VisibilityProvider,
  useComponentVisible,
  type VisibilityProviderProps,
} from '../hooks/visibility-context.js'
// 本页路由快照。
export { usePageRoute } from './use-page-route.js'
// 本页路由参数快照（页面级行为 / 页面钩子直接修改后的结果）。
export { usePageParams } from './use-page-params.js'
export type { PageParams } from './page-scope.js'
// 统一渲染引擎运行时判定（Skyline / WebView）：页面与组件共享同一口径。
export {
  resolveRenderer,
  resolveRendererInfo,
  type RendererMode,
  type RendererSource,
  type RendererInfo,
} from '../utils/renderer.js'
export { useRendererInfo } from './use-renderer.js'
