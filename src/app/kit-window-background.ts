import { createSingleton } from '../utils/singleton.js'

interface WindowBackgroundSlot {
  /** createKitApp 写入的同步函数；固定按当前主题同步窗口底色。 */
  sync: ((dark: boolean) => void) | null
}

function slot(): WindowBackgroundSlot {
  return createSingleton<WindowBackgroundSlot>('kit-window-background', () => ({ sync: null }))
}

/** createKitApp 登记；页面壳显示时按当前主题重刷窗口底色。 */
export function setWindowBackgroundSync(sync: ((dark: boolean) => void) | null): void {
  slot().sync = sync
}

/** 页面显示时按当前主题同步窗口背景，避免官方 DarkMode 配置按系统色画的首帧与用户主题相反。 */
export function syncWindowBackground(dark: boolean): void {
  slot().sync?.(dark)
}
