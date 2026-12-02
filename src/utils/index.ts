// utils 层单点出口：只做具名 re-export，不含实现。
// deleteSingleton 是复位专用的测试钩子，不进公开出口；宿主只会用到另外两个。
export { createSingleton, nextGlobalSeq } from './singleton.js'
export {
  formatYmd,
  formatClock,
  formatDateTime,
  formatDurationHms,
  relativeTime,
  sameDay,
  overlaps,
  type DateLike,
} from './date.js'
export { safeTrim, truncateBytes, baseNameOf } from './string.js'
export { formatBytes, formatCount, clamp } from './number.js'
export { joinPath, parentOf, extOf, crumbsOf } from './path.js'
export {
  getLocale,
  setLocale,
  t,
  registerMessages,
  type Locale,
  type Messages,
  type MessageParams,
  type Translate,
} from './i18n.js'
