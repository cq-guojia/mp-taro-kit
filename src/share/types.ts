/** 分享配置与透传的公开类型。字段值 false 表示跳过下层（含总配置），强制使用平台默认。 */
export type KitShareParams = Readonly<Record<string, string | number | boolean | null | undefined>>

export interface KitShareFields {
  /** 转发标题；不传 / false 用微信当前页标题兜底。 */
  title?: string | false
  /** 转发图片；不传 / false 用微信当前页截图兜底。 */
  imageUrl?: string | false
  /** 转发路径；不传 / false 用当前页完整 URL（含当前参数）兜底。 */
  path?: string | false
  /**
   * 追加到转发路径的参数：跨层按层合并，上层同名键覆盖下层；
   * 上层写成 `undefined` / `null` 表示删除下层同名键，最终不拼接。
   * 本层写 `false` 截止向下继承且不追加参数。
   */
  params?: KitShareParams | false
  /**
   * 与同层 `params` 对象配合：`true` 时丢弃更低层的 `params`，只用本层与更高层已合并的参数。
   * 同层 `params: false` 优先；本层没有 `params` 对象时该标记忽略。
   */
  paramsReplace?: boolean
  /**
   * 宿主透传字段：不参与内置字段解析，只在 `transform` 的 `fields.meta` 原样可读。
   * 合并规则同其他字段，各层按第一层命中的值生效，不跨层合并对象内部键。
   */
  meta?: Record<string, unknown>
}

/** 点击分享那一刻的上下文；函数形态在此时求值，因此能读到最新 state 与按钮 dataset。 */
export interface KitShareContext {
  from: 'menu' | 'button'
  /** 按钮 data-share-key 对应的 trigger 名；菜单分享为空字符串。 */
  trigger: string
  dataset: Readonly<Record<string, unknown>>
}

export type KitShareTrigger = KitShareFields | ((context: KitShareContext) => KitShareFields | null | undefined)

export interface KitShareConfig extends KitShareFields {
  /** 按按钮 data-share-key 取对应的覆盖项，项可以是同步函数（点击时求值）。 */
  triggers?: Readonly<Record<string, KitShareTrigger>>
}

export type KitShareResolver = (context: KitShareContext) => KitShareConfig | boolean | null | undefined

/** true = 打开分享并用默认值；对象/同步函数 = 打开并配置；false / 不写 = 不打开。 */
export type KitShareSource = boolean | KitShareConfig | KitShareResolver

/** app 级总配置只是默认值，不打开任何页面分享；可写字段对象，也可写点击时求值的函数。 */
export type KitShareDefaults =
  | KitShareFields
  | ((context: KitShareContext) => KitShareFields | null | false | undefined)

export interface KitShareResult {
  title?: string
  imageUrl?: string
  path?: string
}

/** 分享后置钩子的入参：内置字段结果、各层按第一层命中的原始字段（含 meta 透传）与点击上下文。 */
export interface KitShareTransformContext {
  /** 内置字段求值后的结果（已完成 path 归一化与 params 拼接）。 */
  result: KitShareResult
  /** 各层求值后按字段命中的原始值（含宿主透传的 meta）。 */
  fields: KitShareFields
  /** 点击分享那一刻的上下文。 */
  context: KitShareContext
}

/** 求值出结果后的后置改写；返回新结果替换，返回 null / undefined 保留原结果。 */
export type KitShareTransform = (input: KitShareTransformContext) => KitShareResult | null | undefined

/** `createKitApp(App, { share: withShare(...) })` 的应用级分享配置。 */
export interface KitShareOptions {
  /** 全局默认值：只补页面 / 组件没写的字段，不打开任何分享。 */
  defaults?: KitShareDefaults
  /** 求值出结果后的后置改写；只在页面 / 组件确实打开分享时调用。 */
  transform?: KitShareTransform
}
