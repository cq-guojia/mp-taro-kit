// 虚拟模块 mp-taro-kit/config/generated 的公开类型。
// 由 Taro 插件在构建期用 resolveId + load 提供运行时字面量，不落任何文件；
// 这里只承载 IDE / tsc 的静态契约，随包发布到 dist/config/generated.d.ts。
declare module 'mp-taro-kit/config/generated' {
  import type { KitConfigDefaults } from 'mp-taro-kit/config'

  /**
   * 宿主 kit.config.mjs 相对库默认表的差异（runtime / window 两域），已解析为字面量。
   * createKitApp 内部自动读取并注入，消费方无需 import 或传参。
   */
  export const HOST_KIT_CONFIG: Pick<KitConfigDefaults, 'runtime'> & {
    readonly theme: 'auto' | 'light' | 'dark'
    readonly window: KitConfigDefaults['window']
  }
}
