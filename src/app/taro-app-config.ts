import Taro from '@tarojs/taro'

/** 只声明导航栏用到的 app 配置字段，不引入平台类型包。 */
export interface TaroAppConfig {
  pages?: readonly string[]
  entryPagePath?: string
  tabBar?: { list?: readonly { pagePath?: string }[] }
}

/**
 * 读 Taro 注入到 App 实例上的 app 配置。
 *
 * Taro 4 React 运行时把 app.config 挂成 App 实例的 `config`（非微信公开契约），
 * 页面渲染时 App 已构造完成才取得到，所以调用方必须懒读。
 * 取不到返回 null，调用方按「无注册首页」降级，不抛错。
 */
export function readTaroAppConfig(): TaroAppConfig | null {
  try {
    const app = Taro.getApp() as unknown as { config?: TaroAppConfig } | undefined
    return app?.config ?? null
  } catch {
    return null
  }
}
