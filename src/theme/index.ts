// 出口文件：主题读写与 React 订阅桥。
import { setThemeMode, setSystemDark, getThemeSnapshot, themeState } from './theme.js'
export type { ThemeFaces, ThemeMode, ThemeSnapshot, ThemeStore } from './theme.js'
export { useThemeSnapshot, useThemeDark } from './use-theme.js'
export { setThemeMode, setSystemDark, getThemeSnapshot, themeState }
export default { setThemeMode, setSystemDark, getThemeSnapshot, themeState }
