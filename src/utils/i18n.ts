// 唯一可变状态是语言注册表。默认语言是唯一静态引入的语言包；
// 其他语言由宿主按需加载后 registerMessages 注入，库入口绝不静态引入全量语言包。
import { ZH_CN } from './messages.zh.js'
import { createSingleton } from './singleton.js'

export type Locale = string
export type Messages = Record<string, string>
export type MessageParams = Record<string, string | number>
export type Translate = (key: string, params?: MessageParams) => string

const DEFAULT_LOCALE: Locale = 'zh-CN'

/**
 * 语言注册表与当前语言必须跨副本共享：
 * 宿主在入口 setLocale / registerMessages，分包页面若读的是自己那份模块级状态，会静默落回中文。
 */
const i18nState = createSingleton('i18n', () => ({
  registry: new Map<Locale, Messages>([[DEFAULT_LOCALE, ZH_CN]]),
  locale: DEFAULT_LOCALE,
}))

export function getLocale(): Locale {
  return i18nState.locale
}

/** 未注册的语言回落默认中文，不抛。 */
export function setLocale(locale: Locale): void {
  i18nState.locale = i18nState.registry.has(locale) ? locale : DEFAULT_LOCALE
}

/** 宿主按需加载语言包后注入；重复注册按 key 合并，不覆盖已有条目。 */
export function registerMessages(locale: Locale, messages: Messages): void {
  const existing = i18nState.registry.get(locale)
  i18nState.registry.set(locale, existing ? { ...existing, ...messages } : { ...messages })
}

/** 取当前语言 → 缺 key 回落中文 → 仍缺返回 key；{n} 插值；从不抛。 */
export function t(key: string, params?: MessageParams): string {
  const template = i18nState.registry.get(i18nState.locale)?.[key]
    ?? i18nState.registry.get(DEFAULT_LOCALE)?.[key]
    ?? key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.keys(params).includes(name) ? String(params[name]) : match,
  )
}
