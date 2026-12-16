/** 分享配置与透传的公开类型。字段值 false 表示跳过下层（含总配置），强制使用平台默认。 */
export type KitShareParams = Readonly<Record<string, string | number | boolean | null | undefined>>

export interface KitShareFields {
  /** 转发标题；不传 / false 用微信当前页标题兜底。 */
  title?: string | false
  /** 转发图片；不传 / false 用微信当前页截图兜底。 */
  imageUrl?: string | false
  /** 转发路径；不传 / false 用当前页完整 URL（含当前参数）兜底。 */
  path?: string | false
  /** 追加到转发路径的参数；不传 / false 不追加。 */
  params?: KitShareParams | false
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
