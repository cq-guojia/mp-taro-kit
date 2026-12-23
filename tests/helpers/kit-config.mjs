// 测试辅助：把编译产物里的 var(--mptk-*) 递归解析回配置真源的字面量。
// 组件样式改成只读变量后，断言仍应验证「最终生效的值」，而不是把 var() 当结论。
import authorTree from '../../kit.config.mjs'
import demoTree from '../../demo/kit.config.mjs'
import { CONTROL_SIZE_TIERS, resolveAlias, resolveConfig } from '../../scripts/lib/kit-config.mjs'

const defaults = resolveConfig(authorTree)
const demoDefaults = resolveConfig(authorTree, demoTree)

export function tokensOf(mode = 'light') {
  return {
    ...defaults.base,
    ...defaults.component,
    ...defaults.structure,
    ...defaults.surface,
    ...defaults[mode],
  }
}

/** 解析 var() 链与配置层别名（@blue / @light:gray-2），保留无法解析的原式以便断言暴露问题。 */
export function resolveCssVars(css, mode = 'light') {
  const tokens = tokensOf(mode)
  const resolve = (text, seen) => text.replace(/var\((--mptk-[\w-]+)\)/g, (whole, name) => {
    if (seen.has(name) || !(name in tokens)) return whole
    const next = new Set(seen).add(name)
    return resolve(String(resolveAlias(tokens[name], defaults, mode)), next)
  })
  return resolve(css, new Set())
}

/**
 * catalog.ts 被测试以 CJS 求值；它 import 生成表，这里给一份只含生成表的 require 替身。
 * 值仍来自配置真源，不让演示站数据模块在测试里退化成空值。
 */
export function catalogModuleStub(specifier) {
  if (!specifier.includes('kit-config.generated')) {
    throw new Error(`catalog.ts 不该依赖 ${specifier}`)
  }
  const rows = {}
  const flat = {}
  for (const group of ['base', 'light', 'dark', 'component', 'structure']) {
    const mode = group === 'dark' ? 'dark' : 'light'
    for (const [key, raw] of Object.entries(demoDefaults[group])) {
      rows[key] = String(resolveAlias(raw, demoDefaults, mode))
    }
  }
  for (const group of ['page', 'surface']) {
    for (const [key, raw] of Object.entries(demoDefaults[group])) {
      const light = String(resolveAlias(raw, demoDefaults, 'light'))
      const dark = String(resolveAlias(raw, demoDefaults, 'dark'))
      rows[`${group}.${key}`] = light === dark ? light : `明 ${light} / 暗 ${dark}`
    }
  }
  const walkRuntime = (node, trail) => {
    if (node !== null && typeof node === 'object' && !Array.isArray(node)) {
      const entries = Object.entries(node)
      if (entries.length === 0 && trail.length > 0) {
        flat[`runtime.${trail.join('.')}`] = '{}'
        return
      }
      for (const [key, value] of entries) walkRuntime(value, [...trail, key])
      return
    }
    flat[`runtime.${trail.join('.')}`] = String(node)
  }
  walkRuntime(demoDefaults.runtime, [])
  for (const modeName of ['light', 'dark']) {
    for (const [key, raw] of Object.entries(demoDefaults.window[modeName])) {
      flat[`platform.weapp.window.${modeName}.${key}`] = String(resolveAlias(raw, demoDefaults, modeName))
    }
  }
  Object.assign(rows, flat)
  const tiersOf = (prefix) => [...new Set(
    Object.keys(rows)
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length))
      .filter((tier) => tier !== ''),
  )]
  return {
    KIT_CONFIG_BY_KEY: Object.fromEntries(Object.entries(rows).map(([key, value]) => [key, { value }])),
    KIT_CONFIG_ROWS: Object.entries(rows).map(([key, value]) => ({ key, value, group: '', groupLabel: '' })),
    KIT_SIZE_TIERS: CONTROL_SIZE_TIERS,
    KIT_FONT_TIERS: tiersOf('--mptk-font-'),
    KIT_SPACE_TIERS: tiersOf('--mptk-space-'),
    KIT_RADIUS_TIERS: tiersOf('--mptk-radius-'),
  }
}
