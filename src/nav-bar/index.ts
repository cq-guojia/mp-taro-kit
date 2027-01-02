import '../icon/fonts/common-base/style/index.css'
import './style/index.css'

export { NavBar, type NavBarMenuButton, type NavBarProps } from './NavBar.js'
export {
  getNavBarHomePolicy,
  resolveHomeTarget,
  resolveNavBarLeft,
  setNavBarHomePolicy,
  type NavBarHomeOptions,
  type NavBarHomePayload,
  type NavBarHomePolicy,
  type NavBarHomeTarget,
  type NavBarLeftResolution,
} from './home.js'
export {
  NAV_BAR_SCROLL_FADE_DEFAULTS,
  getNavBarPresets,
  resolveNavBarExtraHeight,
  resolveNavBarProps,
  setNavBarPresets,
  type NavBarPreset,
  type NavBarPresetMap,
  type NavBarPresetName,
  type NavBarScrollFadeMode,
  type NavBarScrollFadeOptions,
  type NavBarSlot,
  type NavBarSlotContext,
} from './preset.js'
