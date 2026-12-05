// runtime 层单点出口：只做具名 re-export，不含实现。
export { isThenable, isSuccess } from './thenable.js'
export { createSingleton } from './singleton.js'
export {
  createOverlayStack,
  type OverlayEntry,
  type OverlayPhase,
  type OverlayStack,
} from './overlay-stack.js'
export {
  createLoadingSlot,
  sharedLoadingSlot,
  type LoadingState,
  type LoadingSlot,
} from './loading-slot.js'
export {
  themeState,
  setThemeMode,
  setSystemDark,
  getThemeSnapshot,
  type ThemeMode,
  type ThemeSnapshot,
  type ThemeFaces,
  type ThemeStore,
} from './theme.js'
export {
  safeAreaState,
  configureSafeArea,
  getSafeAreaSnapshot,
  type SafeAreaFaces,
  type SafeAreaSnapshot,
  type SafeAreaStore,
} from './safe-area.js'
export {
  defineKitConfig,
  setKitConfig,
  getKitConfig,
  DEFAULT_KIT_CONFIG,
  type DeepPartial,
  type KitConfig,
  type KitConfigDefaults,
} from './kit-config.js'
export { setPageKeyProvider, currentPageKey } from './page-route.js'
