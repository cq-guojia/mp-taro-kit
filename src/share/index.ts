// 分享配置与点击时求值的公开出口（零 Taro）：页面/组件配置形状统一。
export { useShare } from './use-share.js'
import { dispatchShare, hasPageShare, createShareHandler } from './registry.js'
export type {
  KitShareConfig,
  KitShareContext,
  KitShareDefaults,
  KitShareFields,
  KitShareOptions,
  KitShareParams,
  KitShareResolver,
  KitShareResult,
  KitShareSource,
  KitShareTransform,
  KitShareTransformContext,
  KitShareTrigger,
} from './types.js'
export default { dispatchShare, hasPageShare, createShareHandler }
