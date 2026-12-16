/**
 * 分享配置的纯合并/求值核心：不依赖 React / Taro，Node 单测可直接引。
 *
 * 字段继承顺序（自上而下，逐字段）：
 *   组件 trigger 项 → 组件顶层 → 页面顶层 → 总配置 → 平台默认
 * 页面自身按钮 / 菜单：
 *   页面 trigger 项 → 页面顶层 → 总配置 → 平台默认
 * 显式 false 在该字段上停止继承，直接落到平台默认（例如全局配了图片，页面用截图就写 imageUrl: false）。
 * 函数形态只在点击求值时调用，不做异步 resolver。
 */
import type {
  KitShareConfig,
  KitShareContext,
  KitShareDefaults,
  KitShareFields,
  KitShareResult,
  KitShareSource,
  KitShareTrigger,
} from './types.js'

interface EvaluatedSource {
  config: KitShareConfig
  triggers: Readonly<Record<string, KitShareTrigger>> | undefined
}

export interface ResolveShareInput {
  context: KitShareContext
  globalDefaults?: KitShareDefaults
  pageSource?: KitShareSource
  /** 按登记先后传入；解析时后登记的优先（后注册的组件匹配同一个 key 时覆盖）。 */
  componentSources?: readonly KitShareSource[]
  /** 当前页完整 URL（含当前参数），由 app / 平台层注入。 */
  currentPagePath: string
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function withLeadingSlash(path: string): string {
  if (path === '') return path
  return path.startsWith('/') ? path : `/${path}`
}

function appendParams(path: string, params: Record<string, unknown>): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  }
  if (parts.length === 0) return path
  const query = parts.join('&')
  if (path === '') return `?${query}`
  return `${path}${path.includes('?') ? '&' : '?'}${query}`
}

function readConfig(value: unknown): EvaluatedSource | null {
  if (value === true) return { config: {}, triggers: undefined }
  if (!isPlainObject(value)) return null
  const config = value as KitShareConfig
  const triggers = isPlainObject(config.triggers)
    ? (config.triggers as Readonly<Record<string, KitShareTrigger>>)
    : undefined
  return { config, triggers }
}

function evaluateSource(source: unknown, context: KitShareContext): EvaluatedSource | null {
  if (source === undefined || source === null || source === false) return null
  if (typeof source === 'function') {
    try {
      return readConfig((source as (ctx: KitShareContext) => unknown)(context))
    } catch (error) {
      console.error('[mp-taro-kit/share] 分享配置函数求值失败', error)
      return null
    }
  }
  return readConfig(source)
}

/**
 * app 级默认值的求值：静态对象直接当一层用；函数形态在点击时调一次。
 * 只提供默认字段，不打开分享 —— 调用方在没有页面 / 组件来源时根本不会走到这里。
 * 抛错按「本次没有默认值」降级：默认值算不出来不能连累转发本身。
 */
function evaluateDefaults(
  defaults: KitShareDefaults | undefined,
  context: KitShareContext,
): KitShareFields | null {
  if (defaults === undefined) return null
  if (typeof defaults !== 'function') return isPlainObject(defaults) ? defaults : null
  try {
    const value = defaults(context)
    return isPlainObject(value) ? (value as KitShareFields) : null
  } catch (error) {
    console.error('[mp-taro-kit/share] 分享默认值函数求值失败', error)
    return null
  }
}

function evaluateTrigger(trigger: KitShareTrigger, context: KitShareContext): KitShareFields | null {
  if (typeof trigger === 'function') {
    try {
      const result = trigger(context)
      return isPlainObject(result) ? (result as KitShareFields) : null
    } catch (error) {
      console.error('[mp-taro-kit/share] 分享 trigger 函数求值失败', error)
      return null
    }
  }
  return isPlainObject(trigger) ? trigger : null
}

function hasOwn(record: object, key: string): boolean {
  return Object.getOwnPropertyDescriptor(record, key) !== undefined
}

function pickField(
  layers: readonly (KitShareFields | null | undefined)[],
  key: keyof KitShareFields,
): unknown {
  for (const layer of layers) {
    if (!isPlainObject(layer) || !hasOwn(layer, key)) continue
    const value = layer[key]
    if (value === undefined) continue
    if (value === false) return false
    if (key === 'params') {
      if (isPlainObject(value)) return value
      continue
    }
    if (typeof value === 'string') return value
  }
  return undefined
}

function findComponentConfig(
  sources: readonly KitShareSource[],
  trigger: string,
  context: KitShareContext,
): EvaluatedSource | null {
  if (trigger === '') return null
  for (let i = sources.length - 1; i >= 0; i -= 1) {
    const source = sources[i]
    if (source === undefined || source === null || typeof source === 'boolean') continue
    if (isPlainObject(source)) {
      const config = source as KitShareConfig
      if (isPlainObject(config.triggers) && hasOwn(config.triggers, trigger)) {
        const evaluated = readConfig(config)
        if (evaluated !== null) return evaluated
      }
      continue
    }
    const evaluated = evaluateSource(source, context)
    if (evaluated !== null && evaluated.triggers !== undefined && hasOwn(evaluated.triggers, trigger)) {
      return evaluated
    }
  }
  return null
}

export function resolveShareContent(input: ResolveShareInput): KitShareResult | undefined {
  const { context, globalDefaults, pageSource, componentSources = [], currentPagePath } = input
  const trigger = context.from === 'button' ? context.trigger : ''

  const page = evaluateSource(pageSource, context)
  const component = findComponentConfig(componentSources, trigger, context)
  // 页面与组件都没有来源时默认值不参与，也不求值：默认值本身不能打开分享。
  const defaults = page === null && component === null ? null : evaluateDefaults(globalDefaults, context)

  let layers: (KitShareFields | null | undefined)[]
  if (component !== null) {
    const triggerSource = component.triggers !== undefined ? component.triggers[trigger] : undefined
    const triggerFields = triggerSource === undefined ? null : evaluateTrigger(triggerSource, context)
    layers = [triggerFields, component.config, page?.config, defaults]
  } else {
    // 只有页面自身没有打开分享时，总配置也不允许单独打开分享（总配置只是默认值）。
    if (page === null) return undefined
    const triggerSource = trigger !== '' && page.triggers !== undefined ? page.triggers[trigger] : undefined
    const triggerFields = triggerSource === undefined ? null : evaluateTrigger(triggerSource, context)
    layers = [triggerFields, page.config, defaults]
  }

  const title = pickField(layers, 'title')
  const imageUrl = pickField(layers, 'imageUrl')
  const pathValue = pickField(layers, 'path')
  const paramsValue = pickField(layers, 'params')

  const result: KitShareResult = {}
  if (typeof title === 'string') result.title = title
  if (typeof imageUrl === 'string') result.imageUrl = imageUrl
  let path = withLeadingSlash(typeof pathValue === 'string' ? pathValue : currentPagePath)
  if (isPlainObject(paramsValue)) path = appendParams(path, paramsValue)
  path = withLeadingSlash(path)
  if (path !== '') result.path = path
  return result
}

export { appendParams as appendShareParams }
