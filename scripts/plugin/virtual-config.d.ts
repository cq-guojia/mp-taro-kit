// 虚拟模块 mp-taro-kit/config/generated 的公开类型。
// 由 Taro 插件在构建期用 resolveId + load 提供运行时字面量，不落任何文件；
// 这里只承载 IDE / tsc 的静态契约，随包发布到 dist/config/generated.d.ts。
declare module 'mp-taro-kit/config/generated' {
  import type { KitConfigDefaults } from 'mp-taro-kit/config'
  import type { ThemeConfig } from 'mp-taro-kit/app'

  /**
   * 宿主 kit.config.mjs 相对库默认表的差异（runtime / window 两域），已解析为字面量。
   * window 的 light/dark 各带 bgColor，形状与 createKitApp 的 ThemeConfig 对齐，
   * 宿主可直接把它传给 theme.themeConfig。
   */
  export const HOST_KIT_CONFIG: Pick<KitConfigDefaults, 'runtime'> & {
    readonly window: ThemeConfig & KitConfigDefaults['window']
  }
}
