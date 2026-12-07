/**
 * 作者面 → 内部 IR 的唯一映射。
 *
 * 作者树按「源 → 颜色决策 → 其它刻度 → 组件 → 运行 / 平台」组织（七个顶层键），
 * 而生成器与运行时吃的是十组扁平 IR（primitives / base / page / surface / light / dark /
 * component / structure / runtime / window）。两层之间只在这里换一次形状：
 * 生成器、渲染函数、测试断言都不认识作者树，改作者面不需要动它们。
 *
 * 库默认表（根 kit.config.mjs）与宿主差异文件（消费方 kit.config.mjs）都是作者树，
 * 进 generate() 时各归一化一次，再按 IR 深合并 —— 两侧形状永远一致。
 *
 * 铁律：
 * - 叶子键就是最终公共名，这里只搬不改名；
 * - 一个叶子只能出现在一个位置，重复即视为配置写错（下面有显式报错）；
 * - `foundation.internals` 是内部量，按原名发射，不承诺对外稳定。
 */

/** 迁移到 base mixin 的子块，顺序即发射顺序：页面基线在前，刻度在后。 */
const FOUNDATION_GROUPS = ['typography', 'spacing', 'radius', 'size', 'motion', 'opacity', 'elevation', 'layer', 'border']

/** 作者树的合法顶层键；拼错或残留旧组名一律报错，不静默丢配置。 */
const AUTHOR_KEYS = ['schemaVersion', 'primitives', 'semantic', 'foundation', 'component', 'runtime', 'platform']

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function assign(target, source, where) {
  if (!isPlainObject(source)) return
  for (const [key, value] of Object.entries(source)) {
    if (key in target) {
      throw new Error(`配置重复：${key} 同时出现在 ${where}，一个叶子只能有一个归属`)
    }
    target[key] = value
  }
}

/**
 * 把作者树归一成九组 IR。
 * 只认作者树一种形状：旧九组形状不兼容（开发期未发布、无接入方），
 * 误把 IR 当配置传进来会因顶层键不认识而当场报错，不会静默按别的意思生效。
 */
export function toCanonicalIR(raw) {
  if (!isPlainObject(raw)) throw new TypeError('配置必须是一个对象')

  const unknown = Object.keys(raw).filter((key) => !AUTHOR_KEYS.includes(key))
  if (unknown.length > 0) {
    throw new Error(`配置有未识别的顶层键：${unknown.join(', ')}；作者树只有 ${AUTHOR_KEYS.join(' / ')}`)
  }

  const foundation = isPlainObject(raw.foundation) ? raw.foundation : {}
  const platform = isPlainObject(raw.platform) ? raw.platform : {}
  const semantic = isPlainObject(raw.semantic) ? raw.semantic : {}

  const base = {}
  for (const group of FOUNDATION_GROUPS) assign(base, foundation[group], `foundation.${group}`)

  const light = {}
  const dark = {}
  for (const [mode, target] of [['light', light], ['dark', dark]]) {
    assign(target, semantic[mode]?.palette, `semantic.${mode}.palette`)
    assign(target, semantic[mode]?.role, `semantic.${mode}.role`)
  }

  const component = {}
  for (const [name, namespace] of Object.entries(isPlainObject(raw.component) ? raw.component : {})) {
    assign(component, namespace?.geometry, `component.${name}.geometry`)
    assign(component, namespace?.motion, `component.${name}.motion`)
    assign(component, namespace?.raw, `component.${name}.raw`)
    assign(light, namespace?.color?.light, `component.${name}.color.light`)
    assign(dark, namespace?.color?.dark, `component.${name}.color.dark`)
  }

  const runtime = isPlainObject(raw.runtime) ? raw.runtime : {}
  const canonicalRuntime = {}
  if (isPlainObject(runtime.ui)) {
    if (runtime.ui.controlSizeDefault !== undefined) canonicalRuntime.controlSizeDefault = runtime.ui.controlSizeDefault
    if (runtime.ui.toast !== undefined) canonicalRuntime.toast = runtime.ui.toast
  }
  for (const key of ['buttonColor', 'dialog', 'core', 'http', 'loading']) {
    if (runtime[key] !== undefined) canonicalRuntime[key] = runtime[key]
  }

  return {
    schemaVersion: raw.schemaVersion,
    primitives: isPlainObject(raw.primitives) ? raw.primitives : {},
    base,
    page: { ...(isPlainObject(platform.page) ? platform.page : {}) },
    surface: { ...(isPlainObject(platform.surface) ? platform.surface : {}) },
    light,
    dark,
    component,
    structure: { ...(isPlainObject(foundation.internals) ? foundation.internals : {}) },
    runtime: canonicalRuntime,
    window: isPlainObject(platform.weapp?.window) ? platform.weapp.window : {},
  }
}
