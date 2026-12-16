/** Taro 4 构建插件的类型声明；运行时由 CJS 入口提供。 */
export interface KitConfigPluginOptions {
  /** 消费方项目根，默认 process.cwd()（内部默认值，一般不用传）。 */
  root?: string
  /** 宿主差异文件相对项目根的路径，默认 kit.config.mjs（内部默认值，一般不用传）。 */
  config?: string
  /**
   * 显式分享白名单：页面自己不写 `share` / `useShare`（例如统一在本地页面基类里声明）时，
   * 用相对项目根的页面路径（可省扩展名）或路由列出，插件才给这些页面补 `enableShareAppMessage`。
   */
  sharePages?: string | readonly string[]
}

export default function kitConfigPlugin(
  ctx: unknown,
  options?: KitConfigPluginOptions,
): void
