// 统一配置生成器的纯函数核心：不写盘、不读环境，只把「默认表 ⊕ 差异」算成一组产物文本。
// 库侧（--lib）、宿主侧（--host）与演示资产（--demo-assets）都调 generate()，--check 拿各自结果独立比对。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { toCanonicalIR } from './kit-config-shape.mjs'
import { pxToRpx } from './css-units.mjs'
import { mixColor, onSolidInk, parseColorValue, scaleLength, softOver } from './derive-color.mjs'

export const GENERATED_HEADER = (what) =>
  `// 请勿手改：由 scripts/gen-kit-config.mjs 从 kit.config.mjs 生成（${what}）。\n` +
  `// 改皮肤请改 kit.config.mjs 或消费方自己的差异文件，然后重新构建。\n`

/**
 * 全库高度刻度：档名与物理高度一一对应，数组顺序即递增顺序。
 * 可点控件（Button / Switch / Segmented）只开放 xxs 以上的五档，xxs 仅供展示类标签使用：
 * 16px 低于最小可点目标，做按钮只能是个点不中的假档。
 */
export const CONTROL_SIZE_TIERS = ['3xs', 'xxs', 'xs', 'sm', 'md', 'lg', 'xl']

/** 可点控件能填的档：3xs / xxs 都低于最小可点目标，只留给 Tag 这类展示元素。 */
export const CLICKABLE_SIZE_TIERS = CONTROL_SIZE_TIERS.filter((tier) => tier !== '3xs' && tier !== 'xxs')

/** 对话框按钮复用 Button 的 type / variant 轴，配置值守在 Button 支持的集合内。 */
export const BUTTON_TYPES = ['default', 'primary', 'success', 'warning', 'danger']
export const BUTTON_VARIANTS = ['solid', 'soft', 'outline', 'ghost']

/** 内置等待 UI 角标里 Loader 的形态：与 LoaderVariant 同集合，配置值必须是其中之一。 */
export const LOADER_VARIANTS = ['ring', 'blocks']
export const PULL_DOWN_REFRESH_STYLES = ['base']

export const SENTINEL = {
  boxSizing: ['// @mptk-generated:box-sizing:start', '// @mptk-generated:box-sizing:end'],
  base: ['// @mptk-generated:base:start', '// @mptk-generated:base:end'],
  page: ['// @mptk-generated:page:start', '// @mptk-generated:page:end'],
  surface: ['// @mptk-generated:surface:start', '// @mptk-generated:surface:end'],
  light: ['// @mptk-generated:light:start', '// @mptk-generated:light:end'],
  dark: ['// @mptk-generated:dark:start', '// @mptk-generated:dark:end'],
}

/** 允许覆盖的路径：每个顶层组都可整体给子键，runtime 各子组也允许逐项。 */
export const MERGEABLE_GROUPS = [
  'primitives', 'base', 'page', 'surface', 'light', 'dark', 'component', 'structure', 'runtime', 'window', 'boxSizing',
]

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** 深合并，只认默认表里已有的键；未知键是拼写错误，当场拦下而不是静默忽略。 */
export function mergeConfig(defaults, overrides) {
  const errors = []
  const WHOLE_TABLE_PATHS = new Set(['kit.config.runtime.request.headers'])
  const walk = (base, patch, trail) => {
    if (!isPlainObject(patch)) {
      errors.push(`${trail} 必须是对象`)
      return base
    }
    const out = { ...base }
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'schemaVersion') continue
      if (!(key in base)) {
        errors.push(`${trail}.${key} 不是可配项；请检查拼写，或先在库默认表里加这个键`)
        continue
      }
      const current = base[key]
      const path = `${trail}.${key}`
      // 关闭按钮支持 boolean 关闭或对象配置：默认对象被布尔覆盖时视为合法（字段校验交给 validateConfig）。
      if (path === 'kit.config.runtime.kitPage.secondFloor.closeButton' && typeof value === 'boolean') {
        out[key] = value
        continue
      }
      if (isPlainObject(current) && isPlainObject(value)) {
        // headers 是整表覆盖：默认表是空对象，不能按默认键逐项校验，否则任意请求头都会被拒。
        out[key] = WHOLE_TABLE_PATHS.has(path) ? { ...value } : walk(current, value, path)
      } else if (typeof current === typeof value || current === null) {
        out[key] = value
      } else if (
        (typeof current === 'string' || typeof current === 'number')
        && (typeof value === 'string' || typeof value === 'number')
      ) {
        // 允许字符串 / 数值互换（如 panelRadius、preview.start），具体取值合法性由 validateConfig 把关。
        out[key] = value
      } else {
        errors.push(`${path} 类型不符：默认 ${typeof current}，给了 ${typeof value}`)
      }
    }
    return out
  }
  const merged = walk(defaults, overrides, 'kit.config')
  if (errors.length > 0) throw new Error(`配置校验失败：\n  - ${errors.join('\n  - ')}`)
  return { ...merged, schemaVersion: defaults.schemaVersion }
}

/**
 * 解析配置层别名：'@blue' 取当前明暗色板，'@light:gray-2' 取指定色板。
 * CSS 的 var(--mptk-*) 是运行时别名，原样保留（宿主改基础档时语义键要跟着走）。
 */
export function resolveAlias(value, config, mode = 'light', seen = new Set()) {
  if (typeof value !== 'string') return value
  const hit = /^@(?:(light|dark):)?([\w-]+)$/.exec(value)
  if (!hit) return value
  const palette = config.primitives[hit[1] ?? mode]
  if (!palette || !(hit[2] in palette)) {
    throw new Error(`别名 ${value} 指向不存在的色板项`)
  }
  if (seen.has(value)) throw new Error(`别名链成环：${[...seen, value].join(' → ')}`)
  const next = palette[hit[2]]
  if (typeof next === 'string' && next.startsWith('@')) {
    return resolveAlias(next, config, hit[1] ?? mode, new Set([...seen, value]))
  }
  return next
}

function pxOf(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  const hit = /^((?:\d+(?:\.\d+)?|\.\d+))px$/.exec(text)
  if (!hit) return null
  const numeric = Number(hit[1])
  return Number.isFinite(numeric) ? numeric : null
}

/**
 * 构建期派生规则表：一条规则 = 一个名字 + 适用范围 + 一个纯函数。
 * 派生只做「算一次、写死成字面量」的事（CSS 算不了对比度、WXSS 也没有 color-mix），
 * 所以颜色类规则只允许出现在 light / dark 两张主题表里，尺寸类规则任何组都能用。
 */
const DERIVE_RULES = {
  // 实心底上的字：按 WCAG 相对亮度在白与深墨之间取更清楚的那个。
  onSolid: { colors: true, apply: (source, _value, options) => onSolidInk(source, options) },
  // 浅色档：主色 + 固定透明度（明 .08 / 暗 .12）。
  soft: { colors: true, apply: (source, value) => softOver(source, value.alpha) },
  // 悬停 / 按下：朝黑或朝白插值一档。
  mix: { colors: true, apply: (source, value) => mixColor(source, value.toward, value.amount) },
  // 比例锁：按倍数缩放数值长度（px 取整），用来锁死同一组几何的固定比例。
  ratio: { colors: false, apply: (source, value) => scaleLength(source, value.times) },
}

/**
 * 把一组里的派生叶子算成字面量。源值必须是同组已解析出的字面量：
 * 允许引用别名（`@blue`），但不允许引用另一个派生叶子——串联会让「改一处」变成猜顺序。
 */
function resolveDerives(group, config, mode, options, where) {
  const next = { ...group }
  for (const [key, value] of Object.entries(group)) {
    if (!isPlainObject(value)) continue
    const rule = value.derive
    const definition = DERIVE_RULES[rule]
    if (definition === undefined) throw new Error(`${where}.${key} 的派生规则「${String(rule)}」不认识`)
    if (definition.colors && mode !== 'light' && mode !== 'dark') {
      throw new Error(`${where}.${key} 用了颜色派生「${String(rule)}」，颜色派生只允许写在 light / dark 里`)
    }
    if (!(value.from in group)) {
      throw new Error(`${where}.${key} 派生引用的 ${String(value.from)} 在同组里不存在`)
    }
    const source = resolveAlias(group[value.from], config, mode)
    if (typeof source !== 'string') {
      throw new Error(`${where}.${key} 派生引用的 ${value.from} 自己还没解析成字面量，派生不能串联`)
    }
    try {
      next[key] = definition.apply(source, value, options)
    } catch (error) {
      throw new Error(`${where}.${key} ${error.message}`)
    }
  }
  return next
}

/**
 * 构建期派生总入口：base 的尺寸派生 + light / dark 的颜色派生。
 * 结果全部是字面量，后面 validateConfig 才按「必须是字符串」统一校验。
 */
export function deriveValues(config) {
  const policy = config.runtime?.buttonColor ?? {}
  const options = {
    ink: policy.inkOnBrightAccent ?? '#1f2328',
    minContrast: Number(policy.minTextContrast ?? 4.5),
  }
  const out = { ...config }
  if (isPlainObject(config.base)) out.base = resolveDerives(config.base, config, 'light', options, 'base')
  if (isPlainObject(config.component)) {
    out.component = resolveDerives(config.component, config, 'light', options, 'component')
  }
  for (const mode of ['light', 'dark']) {
    if (!isPlainObject(config[mode])) continue
    out[mode] = resolveDerives(config[mode], config, mode, options, mode)
  }
  return out
}

/** 生成前校验：结构、别名、单位、档位单调递增、运行时取值。 */
function isPlainConfigObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isLinearGradientConfig(value) {
  if (!isPlainConfigObject(value)) return false
  if (value.type !== 'linear') return false
  if (value.direction !== 'horizontal' && value.direction !== 'vertical') return false
  if (!Array.isArray(value.stops) || value.stops.length === 0) return false
  return value.stops.every((stop) => isPlainConfigObject(stop)
    && Number.isFinite(stop.offset) && stop.offset >= 0 && stop.offset <= 1
    && typeof stop.color === 'string' && stop.color.trim() !== '')
}

function isThemedColorValue(value) {
  if (typeof value === 'string') return value.trim() !== ''
  return isPlainConfigObject(value)
    && typeof value.light === 'string' && value.light.trim() !== ''
    && typeof value.dark === 'string' && value.dark.trim() !== ''
}

function isPullBackgroundSide(value) {
  return (typeof value === 'string' && value.trim() !== '') || isLinearGradientConfig(value)
}

function isPullBackgroundValue(value) {
  if (typeof value === 'string') return value.trim() !== ''
  if (isLinearGradientConfig(value)) return true
  return isPlainConfigObject(value)
    && isPullBackgroundSide(value.light)
    && isPullBackgroundSide(value.dark)
}

function validatePullBackground(value, where, errors) {
  if (value === null) return
  if (!isPullBackgroundValue(value)) {
    errors.push(`${where} 必须是纯色字符串、线性渐变（{ type: 'linear', direction, stops }）或明暗双色 { light, dark }`)
  }
}

function validateThemedColor(value, where, errors) {
  if (value === null) return
  if (!isThemedColorValue(value)) {
    errors.push(`${where} 必须是纯色字符串或明暗双色 { light, dark }`)
  }
}

export function validateConfig(config) {
  const errors = []
  for (const group of MERGEABLE_GROUPS) {
    if (!isPlainObject(config[group])) errors.push(`缺分组 ${group}`)
  }
  if (config.schemaVersion !== 4) errors.push(`schemaVersion 只支持 4，收到 ${config.schemaVersion}`)
  if (!['auto', 'light', 'dark'].includes(config.theme)) errors.push(`theme 只能是 'auto' / 'light' / 'dark'，收到 ${String(config.theme)}`)

  const keys = (group) => Object.keys(config[group] ?? {}).sort()
  const lightKeys = keys('light')
  const darkKeys = keys('dark')
  if (lightKeys.length === 0) errors.push('light 不能为空')
  if (lightKeys.join(',') !== darkKeys.join(',')) {
    const onlyLight = lightKeys.filter((key) => !darkKeys.includes(key))
    const onlyDark = darkKeys.filter((key) => !lightKeys.includes(key))
    errors.push(`明暗键不同名同数：light 独有 [${onlyLight}]，dark 独有 [${onlyDark}]`)
  }

  for (const [group, mode] of [['light', 'light'], ['dark', 'dark'], ['base', 'light'], ['component', 'light'], ['structure', 'light'], ['page', 'light']]) {
    for (const [key, value] of Object.entries(config[group] ?? {})) {
      try {
        resolveAlias(value, config, mode)
      } catch (error) {
        errors.push(`${group}.${key} ${error.message}`)
      }
      if (typeof value !== 'string') errors.push(`${group}.${key} 必须是字符串值`)
    }
  }
  for (const mode of ['light', 'dark']) {
    for (const [key, value] of Object.entries(config.surface ?? {})) {
      try {
        resolveAlias(value, config, mode)
      } catch (error) {
        errors.push(`surface.${key} ${error.message}`)
      }
      if (typeof value !== 'string') errors.push(`surface.${key} 必须是字符串值`)
    }
    for (const [key, value] of Object.entries(config.window?.[mode] ?? {})) {
      try {
        resolveAlias(value, config, mode)
      } catch (error) {
        errors.push(`window.${mode}.${key} ${error.message}`)
      }
      if (typeof value !== 'string') errors.push(`window.${mode}.${key} 必须是字符串值`)
    }
    // 色板项必须是字符串：写成对象时 resolveAlias 会把对象原样带进产物，CSS 里出现 [object Object]。
    for (const [key, value] of Object.entries(config.primitives?.[mode] ?? {})) {
      if (typeof value !== 'string') errors.push(`primitives.${mode}.${key} 必须是字符串值`)
    }
  }

  // 档位严格递增：只对明确以 px 表达的档位组做，避免把 s/ms/无单位/函数值一刀切。
  const tiers = [
    ['radius', ['--mptk-radius-xs', '--mptk-radius-sm', '--mptk-radius-md', '--mptk-radius-lg', '--mptk-radius-xl']],
    ['space', ['--mptk-space-0', '--mptk-space-1', '--mptk-space-2', '--mptk-space-3', '--mptk-space-4']],
    ['control-h', CONTROL_SIZE_TIERS.map((tier) => `--mptk-control-h-${tier}`)],
  ]
  for (const [name, list] of tiers) {
    const values = list.map((key) => pxOf(config.base?.[key]))
    if (values.some((value) => value === null)) {
      errors.push(`${name} 档位必须是 px 字面量`)
      continue
    }
    for (let i = 1; i < values.length; i += 1) {
      if (values[i] <= values[i - 1]) {
        errors.push(`${name} 档位未严格递增：${list[i - 1]}=${values[i - 1]}px → ${list[i]}=${values[i]}px`)
      }
    }
  }
  if (!(Number.isFinite(config.runtime?.request?.timeout) && config.runtime.request.timeout > 0)) {
    errors.push('runtime.request.timeout 必须是 > 0 的数值')
  }
  if (typeof config.runtime?.request?.headers !== 'object' || config.runtime.request.headers === null || Array.isArray(config.runtime.request.headers)) {
    errors.push('runtime.request.headers 必须是对象')
  } else {
    for (const [key, value] of Object.entries(config.runtime.request.headers)) {
      if (typeof value !== 'string') errors.push(`runtime.request.headers.${key} 必须是字符串`)
    }
  }
  if (typeof config.runtime?.router?.warn !== 'boolean') errors.push('runtime.router.warn 必须是 boolean')
  if (typeof config.runtime?.storage?.prefix !== 'string') errors.push('runtime.storage.prefix 必须是 string')
  if (typeof config.runtime?.http?.loading !== 'boolean') errors.push('runtime.http.loading 必须是 boolean')
  if (typeof config.runtime?.http?.dedupe !== 'boolean') errors.push('runtime.http.dedupe 必须是 boolean')
  if (typeof config.runtime?.loading?.defaultUi !== 'boolean') errors.push('runtime.loading.defaultUi 必须是 boolean')
  // Toast 基线：duration 可为 0（常驻），但不能是负数或非数；条数必须正整数，否则折叠堆叠算不出高度。
  const toast = config.runtime?.toast
  if (!(Number.isFinite(toast?.duration) && toast.duration >= 0)) {
    errors.push('runtime.toast.duration 必须是 >= 0 的毫秒数（0 = 常驻）')
  }
  if (typeof toast?.enableStacking !== 'boolean') errors.push('runtime.toast.enableStacking 必须是 boolean')
  if (!Number.isInteger(toast?.visibleToasts) || toast.visibleToasts < 1) {
    errors.push('runtime.toast.visibleToasts 必须是 >= 1 的整数')
  }
  for (const key of ['exitDuration', 'stackGap', 'edgeInset', 'estimatedHeight']) {
    if (!(Number.isFinite(toast?.[key]) && toast[key] > 0)) {
      errors.push(`runtime.toast.${key} 必须是 > 0 的数值`)
    }
  }
  // 底部 Toast 额外上移量：与 loading.bottomOffset 同口径（750 设计稿 rpx，运行时进 inline calc），
  // 0 合法（不偏移）；负数 / 字符串会拼出无效 calc，必须在配置门禁拦下。
  if (!(Number.isFinite(toast?.bottomOffset) && toast.bottomOffset >= 0)) {
    errors.push('runtime.toast.bottomOffset 必须是 >= 0 的数值（750 设计稿口径，运行时按 rpx 上移）')
  }
  // JS 的退场移除计时与 CSS 的退场动画时长必须是同一个数：错开就会截断动画或让节点滞留。
  // CSS 允许 s / ms 两种写法，统一换算成 ms 再比对，不能只认字面上的 ms。
  const enterDur = /^(?:(\d+(?:\.\d+)?)|(\.\d+))(ms|s)$/.exec(String(config.component?.['--mptk-c-toast-enter-dur'] ?? '').trim())
  if (enterDur === null) {
    errors.push('component.--mptk-c-toast-enter-dur 必须是 ms / s 时长字面量')
  } else {
    const amount = Number(enterDur[1] ?? enterDur[2])
    const enterMs = Math.round(amount * (enterDur[3] === 's' ? 1000 : 1) * 1000) / 1000
    if (enterMs !== toast?.exitDuration) {
      errors.push('runtime.toast.exitDuration 必须与 --mptk-c-toast-enter-dur 同值（s 换算成 ms）')
    }
  }

  // buttonColor：任意品牌色派生明暗角色的策略校验。
  const bc = config.runtime?.buttonColor
  if (bc?.strategy !== 'tonal') errors.push('runtime.buttonColor.strategy 只能是 tonal')
  for (const key of ['minTextContrast', 'minNonTextContrast']) {
    const value = Number(bc?.[key])
    if (!(value > 0) || value > 21) errors.push(`runtime.buttonColor.${key} 必须在 0~21（WCAG 上限 21:1）`)
  }
  for (const mode of ['light', 'dark']) {
    for (const key of ['softContainerTone', 'onSoftContainerTone', 'borderTone']) {
      const tone = bc?.[mode]?.[key]
      if (!Number.isFinite(tone) || tone < 0 || tone > 100) {
        errors.push(`runtime.buttonColor.${mode}.${key} 必须是 0~100 的数`)
      }
    }
  }
  // 这里必须是可解析的 hex/rgb：派生端 channelsOf 解析失败会静默改用硬编码深字，
  // 但输出仍写原字符串，导致 CSS 拿到非法值——门禁必须提前拦下。
  // 与派生端 / 运行时 parseColor 共用同一套解析函数，避免三处正则各自漂移。
  const isSolidColor = (value) => parseColorValue(value)?.opaque === true
  const isParsableColor = (value) => parseColorValue(value) !== undefined
  if (!isSolidColor(bc?.inkOnBrightAccent)) {
    errors.push('runtime.buttonColor.inkOnBrightAccent 必须是可解析的 hex / rgb() 颜色')
  }
  for (const mode of ['light', 'dark']) {
    const rawBg = config.window?.[mode]?.bgColor
    let bg = rawBg
    try { bg = resolveAlias(rawBg, config, mode) } catch { /* 别名错误由已有校验报告 */ }
    if (!isSolidColor(bg)) {
      errors.push(`window.${mode}.bgColor 解析后必须是可解析的 hex / rgb() 颜色（按钮对比度校准依赖它）`)
    }
    if (!['light', 'dark'].includes(config.window?.[mode]?.bgTxtStyle)) {
      errors.push(`window.${mode}.bgTxtStyle 必须是 light / dark`)
    }
    if (!['black', 'white'].includes(config.window?.[mode]?.navTxtStyle)) {
      errors.push(`window.${mode}.navTxtStyle 必须是 black / white`)
    }
  }
  // 默认值要写进可点控件的类型联合；3xs / xxs 只给展示类标签，填进来会生成编译不过的 TS。
  if (!CLICKABLE_SIZE_TIERS.includes(config.runtime?.controlSizeDefault)) {
    errors.push(`runtime.controlSizeDefault 必须是 ${CLICKABLE_SIZE_TIERS.join('/')}`)
  }
  for (const role of ['confirm', 'cancel']) {
    const button = config.runtime?.dialog?.[role]
    if (!BUTTON_TYPES.includes(button?.type)) {
      errors.push(`runtime.dialog.${role}.type 必须是 ${BUTTON_TYPES.join('/')}`)
    }
    if (!BUTTON_VARIANTS.includes(button?.variant)) {
      errors.push(`runtime.dialog.${role}.variant 必须是 ${BUTTON_VARIANTS.join('/')}`)
    }
  }
  // 内置等待 UI 的角标外观：形态必须落在 Loader 的联合里；主色必须是一个能画出来的色值。
  if (!LOADER_VARIANTS.includes(config.runtime?.loading?.variant)) {
    errors.push(`runtime.loading.variant 必须是 ${LOADER_VARIANTS.join('/')}`)
  }
  const loadingColor = config.runtime?.loading?.color
  if (!isParsableColor(loadingColor)) {
    errors.push('runtime.loading.color 必须是可解析的 hex / rgb() 颜色')
  }
  // 显隐延迟：0 合法（立刻亮、立刻收），负数与非数会让计时器行为不可预测。
  for (const key of ['showDelay', 'hideDelay']) {
    const value = config.runtime?.loading?.[key]
    if (!(Number.isFinite(value) && value >= 0)) errors.push(`runtime.loading.${key} 必须是 >= 0 的毫秒数`)
  }
  // 角标底部偏移：长度口径与 kit.config 其它长度一致（750 设计稿数值，运行时按 rpx 进 inline calc），
  // 只接受 >= 0 的有限数；负数 / 字符串会在运行时拼出无效 calc。
  const loadingBottomOffset = config.runtime?.loading?.bottomOffset
  if (!(Number.isFinite(loadingBottomOffset) && loadingBottomOffset >= 0)) {
    errors.push('runtime.loading.bottomOffset 必须是 >= 0 的数值（750 设计稿口径，运行时按 rpx 上移）')
  }
  // KitPage 内置滚动、下拉刷新与下拉二楼默认值。
  const kitPage = config.runtime?.kitPage
  for (const key of ['scroll', 'showScrollbar', 'safeAreaBottom', 'bounces']) {
    if (typeof kitPage?.[key] !== 'boolean') errors.push(`runtime.kitPage.${key} 必须是 boolean`)
  }
  for (const key of ['lowerThreshold', 'threshold', 'maxDistance']) {
    const node = key === 'lowerThreshold' ? kitPage : kitPage?.pullDownRefresh
    const value = node?.[key]
    if (!(Number.isFinite(value) && value > 0)) errors.push(`runtime.kitPage.${key === 'lowerThreshold' ? 'lowerThreshold' : `pullDownRefresh.${key}`} 必须是 > 0 的数值（px）`)
  }
  const pull = kitPage?.pullDownRefresh
  if (!PULL_DOWN_REFRESH_STYLES.includes(pull?.style)) {
    errors.push(`runtime.kitPage.pullDownRefresh.style 必须是 ${PULL_DOWN_REFRESH_STYLES.join('/')}`)
  }
  for (const key of ['maxOverscroll', 'backgroundHeight']) {
    const value = pull?.[key]
    if (value !== null && !(Number.isFinite(value) && value > 0)) {
      errors.push(`runtime.kitPage.pullDownRefresh.${key} 必须是 null 或 > 0 的数值（px）`)
    }
  }
  const safeTop = pull?.safeTop
  const safeTopValid = safeTop === 'auto' || safeTop === 'status-bar' || safeTop === 'none'
    || (Number.isFinite(safeTop) && safeTop >= 0)
  if (!safeTopValid) {
    errors.push("runtime.kitPage.pullDownRefresh.safeTop 必须是 'auto' / 'status-bar' / 'none' 或 >= 0 的数值（px）")
  }
  if (!(Number.isFinite(pull?.damping) && pull.damping > 0)) errors.push('runtime.kitPage.pullDownRefresh.damping 必须是 > 0 的数值')
  if (!Number.isFinite(pull?.offsetY)) errors.push('runtime.kitPage.pullDownRefresh.offsetY 必须是有限数值（px）')
  if (typeof pull?.haptic !== 'boolean') errors.push('runtime.kitPage.pullDownRefresh.haptic 必须是 boolean')
  validatePullBackground(pull?.background ?? null, 'runtime.kitPage.pullDownRefresh.background', errors)
  validatePullBackground(pull?.backdropBackground ?? null, 'runtime.kitPage.pullDownRefresh.backdropBackground', errors)
  validateThemedColor(pull?.waveColor ?? null, 'runtime.kitPage.pullDownRefresh.waveColor', errors)
  if (typeof pull?.wave?.visible !== 'boolean') errors.push('runtime.kitPage.pullDownRefresh.wave.visible 必须是 boolean')
  if (!(Number.isFinite(pull?.wave?.height) && pull.wave.height > 0)) errors.push('runtime.kitPage.pullDownRefresh.wave.height 必须是 > 0 的数值（750 稿 rpx）')
  for (const key of ['size', 'thickness', 'spinDuration']) {
    if (!(Number.isFinite(pull?.ring?.[key]) && pull.ring[key] > 0)) errors.push(`runtime.kitPage.pullDownRefresh.ring.${key} 必须是 > 0 的数值`)
  }
  if (typeof pull?.ring?.color !== 'string' || pull.ring.color.trim() === '') errors.push('runtime.kitPage.pullDownRefresh.ring.color 必须是非空字符串')
  if (pull?.ring?.startOffset !== null && !(Number.isFinite(pull?.ring?.startOffset) && pull.ring.startOffset >= 0)) {
    errors.push('runtime.kitPage.pullDownRefresh.ring.startOffset 必须是 null 或 >= 0 的数值（px）')
  }
  for (const key of ['settleMs', 'retractMs']) {
    if (!(Number.isFinite(pull?.transition?.[key]) && pull.transition[key] > 0)) errors.push(`runtime.kitPage.pullDownRefresh.transition.${key} 必须是 > 0 的毫秒数`)
  }
  const secondFloor = kitPage?.secondFloor
  if (secondFloor?.threshold !== null && !(Number.isFinite(secondFloor?.threshold) && secondFloor.threshold > 0)) {
    errors.push('runtime.kitPage.secondFloor.threshold 必须是 null（按视口动态推导）或 > 0 的数值（px）')
  }
  if (!(Number.isFinite(secondFloor?.closeThreshold) && secondFloor.closeThreshold > 0)) errors.push('runtime.kitPage.secondFloor.closeThreshold 必须是 > 0 的数值（px）')
  for (const key of ['scrollEnabled', 'pinned', 'hideNavBar', 'haptic']) {
    if (typeof secondFloor?.[key] !== 'boolean') errors.push(`runtime.kitPage.secondFloor.${key} 必须是 boolean`)
  }
  if (!(Number.isFinite(secondFloor?.damping) && secondFloor.damping > 0)) errors.push('runtime.kitPage.secondFloor.damping 必须是 > 0 的数值')
  const panelRadius = secondFloor?.panelRadius
  if (!((typeof panelRadius === 'number' && Number.isFinite(panelRadius) && panelRadius >= 0)
    || (typeof panelRadius === 'string' && panelRadius.trim() !== ''))) {
    errors.push('runtime.kitPage.secondFloor.panelRadius 必须是 >= 0 的数值或非空 CSS 长度字符串')
  }
  validateThemedColor(secondFloor?.panelCornerBackground ?? null, 'runtime.kitPage.secondFloor.panelCornerBackground', errors)
  validatePullBackground(secondFloor?.background ?? null, 'runtime.kitPage.secondFloor.background', errors)
  validatePullBackground(secondFloor?.backdropBackground ?? null, 'runtime.kitPage.secondFloor.backdropBackground', errors)
  validateThemedColor(secondFloor?.waveColor ?? null, 'runtime.kitPage.secondFloor.waveColor', errors)
  validateThemedColor(secondFloor?.indicatorColor ?? null, 'runtime.kitPage.secondFloor.indicatorColor', errors)
  validateThemedColor(secondFloor?.indicatorActiveColor ?? null, 'runtime.kitPage.secondFloor.indicatorActiveColor', errors)
  if (!Number.isFinite(secondFloor?.indicatorOffsetY)) errors.push('runtime.kitPage.secondFloor.indicatorOffsetY 必须是有限数值（750 稿 rpx）')
  if (secondFloor?.indicatorStartOffset !== null && !(Number.isFinite(secondFloor?.indicatorStartOffset) && secondFloor.indicatorStartOffset >= 0)) {
    errors.push('runtime.kitPage.secondFloor.indicatorStartOffset 必须是 null 或 >= 0 的数值（px）')
  }
  if (!(Number.isFinite(secondFloor?.indicatorFadeRange) && secondFloor.indicatorFadeRange > 0)) errors.push('runtime.kitPage.secondFloor.indicatorFadeRange 必须是 > 0 的数值（px）')
  if (!(Number.isFinite(secondFloor?.switchRange) && secondFloor.switchRange >= 0)) errors.push('runtime.kitPage.secondFloor.switchRange 必须是 >= 0 的数值（px）')
  const closeButton = secondFloor?.closeButton
  if (typeof closeButton === 'boolean') {
    // 布尔开关由 resolveSecondFloorCloseButton 消费，与对象配置等价可合并。
  } else if (closeButton !== null) {
    if (!isPlainConfigObject(closeButton)) {
      errors.push('runtime.kitPage.secondFloor.closeButton 必须是 null、boolean 或对象')
    } else {
      if (!(Number.isFinite(closeButton.iconSize) && closeButton.iconSize > 0)) errors.push('runtime.kitPage.secondFloor.closeButton.iconSize 必须是 > 0 的数值（px）')
      if (closeButton.bottom !== null && typeof closeButton.bottom !== 'string'
        && !(Number.isFinite(closeButton.bottom) && closeButton.bottom >= 0)) {
        errors.push('runtime.kitPage.secondFloor.closeButton.bottom 必须是 null、CSS 长度字符串或 >= 0 的数值')
      }
      if (closeButton.text !== null && typeof closeButton.text !== 'string') errors.push('runtime.kitPage.secondFloor.closeButton.text 必须是 null 或字符串')
    }
  }
  const preview = secondFloor?.preview
  for (const key of ['start', 'hintEnd']) {
    const value = preview?.[key]
    if (!((typeof value === 'number' && Number.isFinite(value) && value >= 0) || (typeof value === 'string' && value.trim() !== ''))) {
      errors.push(`runtime.kitPage.secondFloor.preview.${key} 必须是 >= 0 的数值（px）或非空长度字符串`)
    }
  }
  for (const key of ['minOpacity', 'hintOpacity', 'maxOpacity', 'guideOpacity']) {
    const value = preview?.[key]
    if (!(Number.isFinite(value) && value >= 0 && value <= 1)) errors.push(`runtime.kitPage.secondFloor.preview.${key} 必须在 0~1 之间`)
  }
  for (const key of ['minScale', 'maxScale']) {
    const value = preview?.[key]
    if (!(Number.isFinite(value) && value >= 0)) errors.push(`runtime.kitPage.secondFloor.preview.${key} 必须是 >= 0 的数值`)
  }
  const sfTransition = secondFloor?.transition
  if (!(Number.isFinite(sfTransition?.durationMs) && sfTransition.durationMs > 0)) errors.push('runtime.kitPage.secondFloor.transition.durationMs 必须是 > 0 的毫秒数')
  if (!(Number.isFinite(sfTransition?.waveFlattenMs) && sfTransition.waveFlattenMs >= 0)) errors.push('runtime.kitPage.secondFloor.transition.waveFlattenMs 必须是 >= 0 的毫秒数')
  if (typeof sfTransition?.easing !== 'string' || sfTransition.easing.trim() === '') errors.push('runtime.kitPage.secondFloor.transition.easing 必须是非空字符串')
  const sfGuide = secondFloor?.guide
  if (sfGuide !== null && sfGuide !== undefined) {
    for (const key of ['delayMs', 'duration']) {
      if (!(Number.isFinite(sfGuide[key]) && sfGuide[key] >= 0)) errors.push(`runtime.kitPage.secondFloor.guide.${key} 必须是 >= 0 的毫秒数`)
    }
    const offset = sfGuide.offset
    if (!((typeof offset === 'number' && Number.isFinite(offset) && offset >= 0) || (typeof offset === 'string' && offset.trim() !== ''))) {
      errors.push('runtime.kitPage.secondFloor.guide.offset 必须是 >= 0 的数值（px）或非空长度字符串')
    }
    if (typeof sfGuide.stopOnOpen !== 'boolean') errors.push('runtime.kitPage.secondFloor.guide.stopOnOpen 必须是 boolean')
  }
  // runtime 会被每种模式序列化成字面量；循环引用在这里拦下，避免某个入口不遍历它就栈溢出。
  const visitRuntime = (node, trail, seen = new Set()) => {
    if (seen.has(node)) {
      errors.push(`runtime 配置存在循环引用：runtime.${trail.join('.') || '(根)'}`)
      return
    }
    if (trail.length > 6) {
      errors.push(`runtime 配置层级超过 6 层，疑似结构写错：runtime.${trail.join('.')}`)
      return
    }
    const branch = new Set(seen).add(node)
    for (const [key, value] of Object.entries(node)) {
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        visitRuntime(value, [...trail, key], branch)
      }
    }
  }
  visitRuntime(config.runtime ?? {}, [])
  if (errors.length > 0) throw new Error(`配置校验失败：\n  - ${errors.join('\n  - ')}`)
  return config
}

function declarationLines(group, config, mode) {
  return Object.entries(group).map(([key, raw]) => {
    const value = resolveAlias(raw, config, mode)
    return `  ${key}: ${value};`
  })
}

/** 关键帧百分比是 CSS 选择器的一部分，语法上不能写 var()，只出 Sass 变量，不进 CSS 自定义属性。 */
const KEYFRAME_PREFIX = '--mptk-s-kf-'

/** 组件目录 → 根选择器：私有 token 声明挂到组件自身根节点，不再进入全局 page。 */
const COMPONENT_ROOT_CLASS = {
  badge: '.mptk-badge',
  card: '.mptk-card',
  cell: '.mptk-cell',
  'content-popup': '.mptk-content-popup',
  divider: '.mptk-divider',
  'image-popup': '.mptk-image-popup',
  loading: '.mptk-loading',
  'nav-bar': '.mptk-navbar',
  overlay: '.mptk-overlay',
  popup: '.mptk-popup',
  segmented: '.mptk-seg',
  switch: '.mptk-switch',
  tag: '.mptk-tag',
  toast: '.mptk-toast',
}

/** 扫描 src 下组件样式，找出仅单个组件使用的 config.component 私有 token。 */
function findPrivateComponentTokens(config, srcRoot) {
  if (!srcRoot || !existsSync(srcRoot)) return { keys: new Set(), mixins: '' }
  const uses = new Map()
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.scss')) {
        const component = path.relative(srcRoot, full).split(path.sep)[0]
        const text = readFileSync(full, 'utf8')
        for (const match of text.matchAll(/var\((--mptk-[a-z0-9-]+)/g)) {
          if (!uses.has(match[1])) uses.set(match[1], new Set())
          uses.get(match[1]).add(component)
        }
      }
    }
  }
  walk(srcRoot)
  const byDir = new Map()
  const keys = new Set()
  for (const [key, value] of Object.entries(config.component ?? {})) {
    const dirs = uses.get(key)
    if (dirs?.size !== 1) continue
    const dir = [...dirs][0]
    if (!COMPONENT_ROOT_CLASS[dir]) continue // design 等共享分片没有组件根，留在全局基线
    keys.add(key)
    if (!byDir.has(dir)) byDir.set(dir, [])
    byDir.get(dir).push([key, value])
  }
  const mixins = [...byDir.entries()].map(([dir, entries]) => [
    `@mixin private-${dir} {`,
    `  ${COMPONENT_ROOT_CLASS[dir]} {`,
    ...declarationLines(Object.fromEntries(entries), config, 'light').map((line) => `  ${line}`),
    '  }',
    '}',
  ].join('\n')).join('\n\n')
  return { keys, mixins }
}

/** 只替换 _tokens.scss 里六个 mixin 的声明体；出口文件一行不动。 */
export function renderTokensScss(config, template, srcRoot = null) {
  let out = template
  const structure = Object.fromEntries(
    Object.entries(config.structure).filter(([key]) => !key.startsWith(KEYFRAME_PREFIX)),
  )
  const reset = config.boxSizing ?? {}
  const { keys: privateKeys, mixins: privateMixins } = findPrivateComponentTokens(config, srcRoot)
  const publicComponent = Object.fromEntries(
    Object.entries(config.component ?? {}).filter(([key]) => !privateKeys.has(key)),
  )
  const bodies = {
    boxSizing: [
      `  ${(reset.nodes ?? []).join(', ')} {`,
      `    box-sizing: ${reset.value ?? 'border-box'};`,
      '  }',
    ],
    base: [
      ...declarationLines(config.base, config, 'light'),
      ...declarationLines(publicComponent, config, 'light'),
      ...declarationLines(structure, config, 'light'),
    ],
    page: declarationLines(config.page, config, 'light'),
    surface: declarationLines(config.surface, config, 'light'),
    light: declarationLines(config.light, config, 'light'),
    dark: declarationLines(config.dark, config, 'dark'),
  }
  const privateStart = '// @mptk-generated:private:start'
  const privateEnd = '// @mptk-generated:private:end'
  if (out.includes(privateStart) && out.includes(privateEnd)) {
    const begin = out.indexOf(privateStart)
    const finish = out.indexOf(privateEnd)
    out = `${out.slice(0, begin + privateStart.length)}\n${privateMixins}\n${out.slice(finish)}`
  }
  for (const [name, lines] of Object.entries(bodies)) {
    const [start, end] = SENTINEL[name]
    const begin = out.indexOf(start)
    const finish = out.indexOf(end)
    if (begin < 0 || finish < 0 || finish < begin) {
      throw new Error(`_tokens.scss 缺哨兵 ${name}；生成器不猜括号边界`)
    }
    out = `${out.slice(0, begin + start.length)}\n${lines.join('\n')}\n${out.slice(finish)}`
  }
  return out
}

/**
 * 关键帧百分比是 CSS 选择器的一部分，语法上不能写 var()。
 * 从 structure 组生成 Sass 变量，组件在 @keyframes 里 #{} 插值，值仍只来自配置。
 */
export function renderKeyframesScss(config) {
  const keys = Object.keys(config.structure).filter((key) => key.startsWith('--mptk-s-kf-'))
  if (keys.length === 0) throw new Error('structure 组缺关键帧百分比配置')
  const lines = keys.map((key) => {
    const name = key.replace('--mptk-s-', '')
    return `$mptk-${name}: ${resolveAlias(config.structure[key], config, 'light')};`
  })
  return [
    '// 请勿手改：由 scripts/gen-kit-config.mjs --lib 从 kit.config.mjs 生成。',
    '// 关键帧百分比是 CSS 选择器，不能写 var()；这里生成 Sass 变量供组件 #{} 插值。',
    ...lines,
    '',
  ].join('\n')
}

function tsLiteral(value, indent = '  ') {
  if (Array.isArray(value)) {
    const pad = `${indent}  `
    const lines = value.map((item) => `${pad}${tsLiteral(item, pad)},`)
    return `[\n${lines.join('\n')}\n${indent}]`
  }
  if (isPlainObject(value)) {
    const pad = `${indent}  `
    const lines = Object.entries(value).map(([key, item]) =>
      `${pad}${JSON.stringify(key)}: ${tsLiteral(item, pad)},`)
    return `{\n${lines.join('\n')}\n${indent}}`
  }
  return JSON.stringify(value)
}

/** design 层只读字面量，不 import runtime（保持五层依赖方向）。 */
export function renderDesignGenerated(config) {
  return GENERATED_HEADER('design 层默认常量') +
    `\nexport const CONTROL_SIZE_DEFAULT: ${CLICKABLE_SIZE_TIERS.map((tier) => `'${tier}'`).join(' | ')} = ${JSON.stringify(config.runtime.controlSizeDefault)}\n`
}

/** runtime 层的完整默认表：供配置槽、core 默认值、命令式 API 读取。 */
export function renderRuntimeGenerated(config) {
  const runtime = config.runtime
  return GENERATED_HEADER('runtime 层默认表') +
    `\nexport type KitConfigGradient = { type: 'linear'; direction: 'horizontal' | 'vertical'; stops: readonly { offset: number; color: string }[] }\n` +
    `export type KitConfigPullBackground = string | KitConfigGradient | { light: string | KitConfigGradient; dark: string | KitConfigGradient }\n` +
    `export type KitConfigThemedColor = string | { light: string; dark: string }\n` +
    `\nexport interface KitConfigDefaults {\n` +
    `  schemaVersion: number\n` +
    `  runtime: {\n` +
    `    controlSizeDefault: ${CLICKABLE_SIZE_TIERS.map((tier) => `'${tier}'`).join(' | ')}\n` +
    `    toast: { duration: number; enableStacking: boolean; visibleToasts: number; exitDuration: number; stackGap: number; edgeInset: number; bottomOffset: number; estimatedHeight: number }\n` +
    `    buttonColor: {\n` +
    `      strategy: string\n` +
    `      minTextContrast: number\n` +
    `      minNonTextContrast: number\n` +
    `      light: { softContainerTone: number; onSoftContainerTone: number; borderTone: number }\n` +
    `      dark: { softContainerTone: number; onSoftContainerTone: number; borderTone: number }\n` +
    `      inkOnBrightAccent: string\n` +
    `    }\n` +
    `    dialog: {\n` +
    `      confirmText: string\n` +
    `      cancelText: string\n` +
    `      confirm: { type: ${BUTTON_TYPES.map((t) => `'${t}'`).join(' | ')}; variant: ${BUTTON_VARIANTS.map((v) => `'${v}'`).join(' | ')} }\n` +
    `      cancel: { type: ${BUTTON_TYPES.map((t) => `'${t}'`).join(' | ')}; variant: ${BUTTON_VARIANTS.map((v) => `'${v}'`).join(' | ')} }\n` +
    `    }\n` +
    `    request: {\n` +
    `      timeout: number\n` +
    `      headers: Record<string, string>\n` +
    `    }\n` +
    `    router: {\n` +
    `      warn: boolean\n` +
    `    }\n` +
    `    storage: {\n` +
    `      prefix: string\n` +
    `    }\n` +
    `    http: {\n` +
    `      loading: boolean\n` +
    `      dedupe: boolean\n` +
    `    }\n` +
    `    loading: {\n` +
    `      defaultUi: boolean\n` +
    `      variant: ${LOADER_VARIANTS.map((v) => `'${v}'`).join(' | ')}\n` +
    `      color: string\n` +
    `      showDelay: number\n` +
    `      hideDelay: number\n` +
    `      bottomOffset: number\n` +
    `    }\n` +
    `    kitPage: {\n` +
    `      scroll: boolean\n` +
    `      lowerThreshold: number\n` +
    `      showScrollbar: boolean\n` +
    `      safeAreaBottom: boolean\n` +
    `      bounces: boolean\n` +
    `      pullDownRefresh: {\n` +
    `        style: ${PULL_DOWN_REFRESH_STYLES.map((s) => `'${s}'`).join(' | ')}\n` +
    `        threshold: number\n` +
    `        maxDistance: number\n` +
    `        maxOverscroll: number | null\n` +
    `        backgroundHeight: number | null\n` +
    `        safeTop: 'auto' | 'status-bar' | 'none' | number\n` +
    `        damping: number\n` +
    `        offsetY: number\n` +
    `        haptic: boolean\n` +
    `        background: KitConfigPullBackground | null\n` +
    `        backdropBackground: KitConfigPullBackground | null\n` +
    `        waveColor: KitConfigThemedColor | null\n` +
    `        wave: { visible: boolean; height: number }\n` +
    `        ring: { size: number; thickness: number; color: string; startOffset: number | null; spinDuration: number }\n` +
    `        transition: { settleMs: number; retractMs: number }\n` +
    `      }\n` +
    `      secondFloor: {\n` +
    `        threshold: number | null\n` +
    `        closeThreshold: number\n` +
    `        scrollEnabled: boolean\n` +
    `        pinned: boolean\n` +
    `        hideNavBar: boolean\n` +
    `        haptic: boolean\n` +
    `        damping: number\n` +
    `        panelRadius: number | string\n` +
    `        panelCornerBackground: KitConfigThemedColor | null\n` +
    `        background: KitConfigPullBackground | null\n` +
    `        backdropBackground: KitConfigPullBackground | null\n` +
    `        waveColor: KitConfigThemedColor | null\n` +
    `        indicatorOffsetY: number\n` +
    `        indicatorColor: KitConfigThemedColor | null\n` +
    `        indicatorActiveColor: KitConfigThemedColor | null\n` +
    `        indicatorStartOffset: number | null\n` +
    `        indicatorFadeRange: number\n` +
    `        switchRange: number\n` +
    `        closeButton: { iconSize: number; bottom: number | string | null; text: string | null } | boolean | null\n` +
    `        preview: { start: number | string; hintEnd: number | string; minOpacity: number; hintOpacity: number; maxOpacity: number; minScale: number; maxScale: number; guideOpacity: number }\n` +
    `        transition: { durationMs: number; easing: string; waveFlattenMs: number }\n` +
    `        guide: { delayMs: number; offset: number | string; duration: number; stopOnOpen: boolean }\n` +
    `      }\n` +
    `    }\n` +
    `  }\n` +
    `  window: { light: Record<string, string>; dark: Record<string, string> }\n` +
    `}\n` +
    `\nexport const DEFAULT_KIT_CONFIG: KitConfigDefaults = ${tsLiteral({
      schemaVersion: config.schemaVersion,
      runtime,
      window: {
        light: Object.fromEntries(Object.entries(config.window.light)
          .map(([key, value]) => [key, resolveAlias(value, config, 'light')])),
        dark: Object.fromEntries(Object.entries(config.window.dark)
          .map(([key, value]) => [key, resolveAlias(value, config, 'dark')])),
      },
    })}\n` +
    // 按钮/控件色推导只需要这几行默认值；单独导出以免 utils 层拖入整份 kitPage 配置。
    `\nexport const DEFAULT_BUTTON_COLOR_POLICY = ${tsLiteral({
      ...config.runtime.buttonColor,
      surfaceLight: resolveAlias(config.window.light.bgColor, config, 'light'),
      surfaceDark: resolveAlias(config.window.dark.bgColor, config, 'dark'),
    })}\n` +
    // SVG fill 等不识别 CSS var() 的场景直接读同源语义面色值，避免业务层另写硬编码色表。
    `\nexport const DEFAULT_SURFACE_TOKEN_COLORS = ${tsLiteral({
      light: {
        '--mptk-surface-base': resolveAlias(config.light['--mptk-surface-base'], config, 'light'),
        '--mptk-surface-1': resolveAlias(config.light['--mptk-surface-1'], config, 'light'),
        '--mptk-surface-3': resolveAlias(config.light['--mptk-surface-3'], config, 'light'),
      },
      dark: {
        '--mptk-surface-base': resolveAlias(config.dark['--mptk-surface-base'], config, 'dark'),
        '--mptk-surface-1': resolveAlias(config.dark['--mptk-surface-1'], config, 'dark'),
        '--mptk-surface-3': resolveAlias(config.dark['--mptk-surface-3'], config, 'dark'),
      },
    })}\n`
}

/** 中文名映射：配置页显示用；没列出的键回退到英文键名。 */
const LABELS = {
  '--mptk-radius-xs': '圆角 XS', '--mptk-radius-sm': '圆角 SM', '--mptk-radius-md': '圆角 MD',
  '--mptk-radius-lg': '圆角 LG', '--mptk-radius-xl': '圆角 XL', '--mptk-radius-pill': '药丸圆角',
  '--mptk-radius-none': '无圆角', '--mptk-control-radius': '控件圆角',
  '--mptk-c-card-radius': '卡片圆角', '--mptk-c-card-spacing': '卡片分区间距',
  '--mptk-space-0': '间距 0', '--mptk-space-1': '间距 1', '--mptk-space-2': '间距 2',
  '--mptk-space-3': '间距 3', '--mptk-space-4': '间距 4',
  '--mptk-control-h-3xs': '高度 3XS', '--mptk-control-h-xxs': '高度 XXS',
  '--mptk-control-h-xs': '控件高度 XS', '--mptk-control-h-sm': '控件高度 SM',
  '--mptk-control-h-md': '控件高度 MD', '--mptk-control-h-lg': '控件高度 LG',
  '--mptk-control-h-xl': '控件高度 XL',
  '--mptk-font-4xs': '字号 4XS', '--mptk-font-3xs': '字号 3XS', '--mptk-font-2xs': '字号 2XS', '--mptk-font-xs': '字号 XS', '--mptk-font-sm': '字号 SM', '--mptk-font-md': '字号 MD',
  '--mptk-font-lg': '字号 LG', '--mptk-font-xl': '字号 XL', '--mptk-font-nav': '导航字号',
  '--mptk-line-4xs': '行高 4XS', '--mptk-line-3xs': '行高 3XS', '--mptk-line-2xs': '行高 2XS', '--mptk-line-xs': '行高 XS', '--mptk-line-sm': '行高 SM', '--mptk-line-md': '行高 MD',
  '--mptk-line-lg': '行高 LG', '--mptk-line-xl': '行高 XL', '--mptk-line-nav': '导航行高',
  '--mptk-fg': '主要文字', '--mptk-fg-2': '次要文字', '--mptk-fg-3': '弱化文字', '--mptk-fg-4': '禁用文字',
  '--mptk-surface-1': '卡片面', '--mptk-surface-2': '次级面', '--mptk-surface-3': '下沉面',
  '--mptk-surface-base': '页面底色', '--mptk-border': '边框', '--mptk-border-faint': '浅边框',
  '--mptk-border-strong': '重边框', '--mptk-border-opaque': '不透明描边',
  '--mptk-icon-fg': '纯色图标', '--mptk-c-cell-divider': '组内分隔线',
  '--mptk-c-card-bg': '卡片底色', '--mptk-c-card-border': '卡片描边', '--mptk-c-card-press': '卡片按压层',
  '--mptk-business': '业务色', '--mptk-success': '成功色', '--mptk-warning': '警告色',
  '--mptk-danger': '错误色', '--mptk-c-spinner-active': '等待主色',
  '--mptk-fg-on-business': '业务底字色',
  '--mptk-fg-on-success': '成功底字色', '--mptk-fg-on-warning': '警告底字色',
  '--mptk-fg-on-danger': '危险底字色',
  '--mptk-opacity-busy': '等待态透明度', '--mptk-dur': '标准动效时长',
  '--mptk-dur-fast': '快速动效时长', '--mptk-dur-run': '运行动效时长',
  '--mptk-dur-breathe': '呼吸动效周期', '--mptk-ease': '缓动曲线',
}
const GROUP_LABELS = {
  base: '基线与刻度', light: '明色', dark: '暗色', component: '组件（不随主题）',
  structure: '内部常量', runtime: '运行时默认', window: '窗口主题',
  page: '页面壳', surface: '页面底色',
}

/** 公共名去掉前缀后的英文键：`--mptk-c-card-bg` → `card-bg`，`--mptk-fg` → `fg`。 */
export function publicNameOf(key) {
  return key.replace(/^--mptk-(?:c-)?/, '')
}

function unitOf(value) {
  if (/^-?[\d.]+px$/.test(value)) return 'px'
  if (/^-?[\d.]+(s|ms)$/.test(value)) return 'ms'
  if (/^-?[\d.]+$/.test(value)) return ''
  if (/^#|^rgba?\(/.test(value)) return 'color'
  return ''
}

const TIER_LABELS = { '': '本色', '-hover': '悬停', '-active': '按下', '-soft': '浅底' }

/** 从生成行按 key 前缀取档名（去掉 --mptk-<轴>- 前缀），顺序即真源顺序。 */
function sizeTiersOf(rows, prefix) {
  const seen = new Set()
  const tiers = []
  for (const row of rows) {
    if (!row.key.startsWith(prefix)) continue
    const tier = row.key.slice(prefix.length)
    if (tier !== '' && !seen.has(tier)) {
      seen.add(tier)
      tiers.push(tier)
    }
  }
  return tiers
}

/**
 * 演示站色板的展示清单：色相取 primitive 里的基色名，档位取每支色相都齐的后缀，
 * 灰阶取 light 组的 gray-N。清单只由配置派生，页面与 Sass 都不再各写一份。
 */
export function swatchGroups(config) {
  const baseHues = Object.keys(config.primitives.light)
    .filter((name) => /^[a-z]+$/.test(name) && name !== 'white')
  const hues = baseHues.filter((hue) => `--mptk-${hue}` in config.light)
  const tiers = ['', '-hover', '-active', '-soft']
    .filter((suffix) => hues.length > 0 && hues.every((hue) => `--mptk-${hue}${suffix}` in config.light))
  const grays = Object.keys(config.light)
    .map((key) => /^--mptk-gray-(\d+)$/.exec(key))
    .filter((hit) => hit !== null)
    .map((hit) => Number(hit[1]))
    .sort((a, b) => a - b)
  if (hues.length === 0 || tiers.length === 0 || grays.length === 0) {
    throw new Error('配置里找不到完整的色相 / 档位 / 灰阶，演示站色板无法生成')
  }
  return {
    hues,
    tiers: tiers.map((suffix) => ({ suffix, label: TIER_LABELS[suffix] ?? suffix })),
    grays,
  }
}

/** 色块类名与颜色 token 一一对应：light 组每个键都有一条 var() 规则，不复制色值。 */
export function renderHostSwatchesScss(config) {
  const names = Object.keys(config.light)
    .filter((key) => key.startsWith('--mptk-'))
    .map((key) => key.replace(/^--mptk-/, ''))
  return GENERATED_HEADER('演示站色板类名与颜色 token 的对应') +
    '\n// 类名与取值都从 kit.config.mjs 的 light 组派生；新增色相 / 档位 / 灰阶无需改样式或页面。\n' +
    '@mixin demo-swatches {\n' +
    names.map((name) =>
      `  .demo-swatch--${name} {\n    --mptk-swatch: var(--mptk-${name});\n    background-color: var(--mptk-${name});\n  }\n`).join('') +
    '}\n'
}

/** 配置页数据源：全量键 + 中文名 + 英文键 + 单位 + 当前生效值 + 分组。 */
export function renderHostGenerated(config) {
  const rows = []
  for (const group of ['base', 'light', 'dark', 'component', 'structure']) {
    const mode = group === 'dark' ? 'dark' : 'light'
    for (const [key, raw] of Object.entries(config[group])) {
      const value = resolveAlias(raw, config, mode)
      rows.push({
        key,
        label: LABELS[key] ?? publicNameOf(key),
        group,
        groupLabel: GROUP_LABELS[group],
        value,
        alias: typeof raw === 'string' && raw.startsWith('@') ? raw : '',
        unit: unitOf(value),
        note: publicNameOf(key),
      })
    }
  }
  for (const group of ['page', 'surface']) {
    for (const [key, raw] of Object.entries(config[group])) {
      const light = String(resolveAlias(raw, config, 'light'))
      const dark = String(resolveAlias(raw, config, 'dark'))
      const byMode = light !== dark
      rows.push({
        key: `${group}.${key}`,
        label: `${GROUP_LABELS[group]} · ${key}`,
        group,
        groupLabel: GROUP_LABELS[group],
        value: byMode ? `明 ${light} / 暗 ${dark}` : light,
        alias: typeof raw === 'string' && raw.startsWith('@') ? raw : '',
        unit: byMode ? '' : unitOf(light),
        note: byMode ? `${key}（明 ${light} / 暗 ${dark}）` : key,
      })
    }
  }
  // runtime 逐叶展开：子组可深可浅，配置页要能直接看到 / 覆盖每一个叶子。
  // 空对象（如默认 headers: {}）也算一个键，否则页面上会整块消失、看不出它可配。
  const addRuntimeRow = (node, trail, seen = new Set()) => {
    if (trail.length > 6) {
      throw new Error(`runtime 配置层级超过 6 层，疑似结构写错：runtime.${trail.join('.')}`)
    }
    if (seen.has(node)) {
      throw new Error(`runtime 配置存在循环引用：runtime.${trail.join('.') || '(根)'}`)
    }
    const branch = new Set(seen).add(node)
    const entries = Object.entries(node)
    if (entries.length === 0 && trail.length > 0) {
      rows.push({
        key: `runtime.${trail.join('.')}`,
        label: `${GROUP_LABELS.runtime} · ${trail.join('.')}`,
        group: 'runtime',
        groupLabel: GROUP_LABELS.runtime,
        value: '{}',
        alias: '',
        unit: '',
        note: trail.join('.'),
      })
      return
    }
    for (const [key, value] of entries) {
      const path = [...trail, key]
      if (isPlainObject(value)) {
        addRuntimeRow(value, path, branch)
        continue
      }
      rows.push({
        key: `runtime.${path.join('.')}`,
        label: `${GROUP_LABELS.runtime} · ${path.join('.')}`,
        group: 'runtime',
        groupLabel: GROUP_LABELS.runtime,
        value: String(value),
        alias: '',
        unit: /duration|timeout/i.test(path[path.length - 1]) ? 'ms' : '',
        note: path.join('.'),
      })
    }
  }
  addRuntimeRow(config.runtime, [])
  for (const mode of ['light', 'dark']) {
    for (const [key, raw] of Object.entries(config.window[mode])) {
      rows.push({ key: `platform.weapp.window.${mode}.${key}`, label: `窗口主题 · ${mode} · ${key}`, group: 'window', groupLabel: GROUP_LABELS.window, value: resolveAlias(raw, config, mode), alias: typeof raw === 'string' && raw.startsWith('@') ? raw : '', unit: /Color/i.test(key) ? 'color' : '', note: `${mode}.${key}` })
    }
  }
  const swatches = swatchGroups(config)
  return GENERATED_HEADER('当前生效配置与可配项清单') +
    `\nexport interface KitConfigRow {\n  key: string\n  label: string\n  group: string\n  groupLabel: string\n  value: string\n  alias: string\n  unit: string\n  note: string\n}\n` +
    `\nexport const KIT_CONFIG_ROWS: KitConfigRow[] = ${tsLiteral(rows)}\n` +
    `\nexport const KIT_CONFIG_BY_KEY: Record<string, KitConfigRow> = Object.fromEntries(KIT_CONFIG_ROWS.map((row) => [row.key, row]))\n` +
    `\nexport const KIT_SWATCH_HUES: string[] = ${tsLiteral(swatches.hues)}\n` +
    `\nexport const KIT_SWATCH_TIERS: { suffix: string; label: string }[] = ${tsLiteral(swatches.tiers)}\n` +
    `\nexport const KIT_SWATCH_GRAYS: number[] = ${tsLiteral(swatches.grays)}\n` +
    `\nexport const KIT_SIZE_TIERS: string[] = ${tsLiteral(CONTROL_SIZE_TIERS)}\n` +
    `\nexport const KIT_FONT_TIERS: string[] = ${tsLiteral(sizeTiersOf(rows, '--mptk-font-'))}\n` +
    `\nexport const KIT_SPACE_TIERS: string[] = ${tsLiteral(sizeTiersOf(rows, '--mptk-space-'))}\n` +
    `\nexport const KIT_RADIUS_TIERS: string[] = ${tsLiteral(sizeTiersOf(rows, '--mptk-radius-'))}\n`
}

/**
 * 宿主覆盖层要写「最终生效值」而不是「差异文件里写了哪些键」。
 * primitives 的改动经 @blue 别名与派生规则影响整套 light / dark，
 * 只扫差异键会让配置页显示新色、CSS 仍吃库默认；按生效值 diff 才能消除假配置。
 * 关键帧百分比只出 Sass 变量，不写进 app-theme（没有 var() 消费方）。
 */
export function hostThemeDeclarations(config, defaultConfig, overrides = {}) {
  const custom = { light: [], dark: [] }
  const page = []
  const pageDark = []
  const seen = new Set()
  const pushCustom = (key, value, mode) => {
    if (!key.startsWith('--mptk-') || key.startsWith('--mptk-s-kf-')) return
    const id = `${mode}:${key}`
    if (seen.has(id)) return
    seen.add(id)
    custom[mode].push(`${key}: ${value};`)
  }
  const changed = (group, key, raw, mode) => {
    if (key in (overrides[group] ?? {})) return true
    const baseline = defaultConfig?.[group]?.[key]
    if (baseline === undefined) return true
    return String(resolveAlias(baseline, defaultConfig, mode)) !== String(resolveAlias(raw, config, mode))
  }
  for (const group of ['base', 'component', 'structure', 'light', 'dark']) {
    const mode = group === 'dark' ? 'dark' : 'light'
    for (const [key, raw] of Object.entries(config[group] ?? {})) {
      if (key.startsWith('--mptk-s-kf-')) continue
      if (changed(group, key, raw, mode)) pushCustom(key, resolveAlias(raw, config, mode), mode)
    }
  }
  // page 属性本身可继承，暗档必须显式写回自己的值；@blue 这类配置层别名尤其不能只取明档。
  const pushPage = (key, raw, lightChanged, darkChanged) => {
    const lightValue = resolveAlias(raw, config, 'light')
    const darkValue = resolveAlias(raw, config, 'dark')
    if (lightChanged) page.push(`${key}: ${lightValue};`)
    if (darkChanged && darkValue !== lightValue) pageDark.push(`${key}: ${darkValue};`)
  }
  for (const [key, raw] of Object.entries(config.page ?? {})) {
    const lightChanged = changed('page', key, raw, 'light')
    const darkChanged = changed('page', key, raw, 'dark')
    if (lightChanged || darkChanged) pushPage(key, raw, lightChanged, darkChanged)
  }
  for (const [key, raw] of Object.entries(config.surface ?? {})) {
    const lightChanged = changed('surface', key, raw, 'light')
    const darkChanged = changed('surface', key, raw, 'dark')
    if (!lightChanged && !darkChanged) continue
    // @blue 这类别名按明暗色板各解析一次；只取明档会让暗档页面底色不反色。
    const lightValue = resolveAlias(raw, config, 'light')
    const darkValue = resolveAlias(raw, config, 'dark')
    // 页面底色仍由 @mixin surface 的 var(--mptk-surface-base) 画；
    // 这里只换变量值，不给 page 写死 background-color，否则暗档无法反色。
    const target = key === 'background-color' ? '--mptk-surface-base' : key
    if (target.startsWith('--')) {
      if (lightChanged) pushCustom(target, lightValue, 'light')
      if (darkChanged) pushCustom(target, darkValue, 'dark')
    } else {
      pushPage(target, raw, lightChanged, darkChanged)
    }
  }
  return { light: custom.light, dark: custom.dark, page, pageDark }
}

/** 宿主覆盖层：只写真正生效的差异；没有差异时给出可直接取消注释的全量清单。 */
export function renderHostThemeScss(config, overrides, defaultConfig) {
  const { light, dark, page, pageDark } = hostThemeDeclarations(config, defaultConfig, overrides)
  const template = [
    '// 这里展示的是「可覆盖项清单」：取消注释即生效，值仍由生成器写入，不在样式里手写。',
    '// 可配项示例（完整清单见库文档 docs/api/config.md）：',
    '//   --mptk-surface-base / --mptk-radius-md / --mptk-business / --mptk-font-md',
    '//   --mptk-c-overlay-opacity / --mptk-c-spinner-rotate-dur / --mptk-s-full',
    '// 只写要改的键到项目根 kit.config.mjs，值由生成器写回这里。',
  ]
  const darkLines = [...dark, ...pageDark]
  // 局部明档要恢复所有可能被暗档改写的量：page 属性 + light 自定义变量（含 --mptk-surface-base）。
  const lightLocal = dark.length > 0 || pageDark.length > 0 ? [...page, ...light] : []
  return GENERATED_HEADER('站点主题覆盖层') +
    `\npage {\n${[...template, ...page, ...light].map((line) => `  ${line}`).join('\n')}\n}\n` +
    `\n.mptk-dark {\n  // 暗色差异落这里；明色未覆盖的键继续吃库默认。\n${darkLines.map((line) => `  ${line}`).join('\n')}${darkLines.length ? '\n' : ''}}\n` +
    `\n.mptk-light {\n  // 局部反色覆盖位：page 别名在这里恢复明档，通常无需改动。\n${lightLocal.map((line) => `  ${line}`).join('\n')}${lightLocal.length ? '\n' : ''}}\n`
}

/**
 * 宿主覆盖层的 WXSS 形态：与 renderHostThemeScss 同源（同一份 hostThemeDeclarations），
 * 但不写 Sass 的双斜线注释——WXSS 只认块注释。
 * 插件把它追加到 app-origin 样式层尾部，这条路径晚于 Taro 的 pxtransform，
 * 所以长度必须在这里就换成 rpx（pxToRpx）：留在 px 会按物理像素渲染，整站放大一倍。
 * 只在注入形态换算；renderHostThemeScss 落的是宿主 src、会走 Taro 编译链，仍写 750 稿 px。
 */
export function renderHostThemeWxss(config, overrides, defaultConfig) {
  const { light, dark, page, pageDark } = hostThemeDeclarations(config, defaultConfig, overrides)
  const darkLines = [...dark, ...pageDark]
  // 局部明档要恢复所有可能被暗档改写的量：page 属性 + light 自定义变量（含 --mptk-surface-base）。
  const lightLocal = dark.length > 0 || pageDark.length > 0 ? [...page, ...light] : []
  const block = (selector, lines) =>
    `${selector} {\n${lines.map((line) => `  ${line}`).join('\n')}${lines.length ? '\n' : ''}}\n`
  return pxToRpx(block('page', [...page, ...light]) + '\n' +
    block('.mptk-dark', darkLines) + '\n' +
    block('.mptk-light', lightLocal))
}

export function renderThemeJson(config) {
  const pick = (mode) => Object.fromEntries(
    Object.entries(config.window[mode]).map(([key, raw]) => [key, resolveAlias(raw, config, mode)]),
  )
  return `${JSON.stringify({ light: pick('light'), dark: pick('dark') }, null, 2)}\n`
}

/**
 * 宿主差异里只有 runtime / window 会影响 JS 运行时（按钮对比度、core 默认值等）。
 * CSS / theme.json 是编译期产物，运行时读不到；这里单独出一份可注入的补丁，
 * 由 `createKitApp` 自动读取并注入，避免配置页显示新值而代码仍用库默认。
 */
export function renderRuntimePatchGenerated(config) {
  const window = Object.fromEntries(['light', 'dark'].map((mode) => [
    mode,
    Object.fromEntries(Object.entries(config.window[mode]).map(([key, raw]) => [key, resolveAlias(raw, config, mode)])),
  ]))
  return GENERATED_HEADER('宿主运行时配置补丁') +
    // as const 保留档位字面量，否则 controlSizeDefault 会被放宽成 string，宿主入口类型检查不过。
    `\nexport const HOST_KIT_CONFIG = ${tsLiteral({ theme: config.theme, runtime: config.runtime, window }, '')} as const\n`
}

/**
 * 归一化 → 深合并 → 构建期派生 → 校验，生成器与测试共用同一条入口，
 * 免得哪一侧漏掉派生步骤、拿带指令的对象去断言。
 */
export function resolveConfig(defaults, overrides = {}) {
  return validateConfig(deriveValues(mergeConfig(toCanonicalIR(defaults), toCanonicalIR(overrides))))
}

/**
 * 渲染阶段：入参是已经归一化 / 派生 / 校验过的 IR，只产文本、不再解析配置。
 * mode='lib' 只产库侧；mode='host' 只产宿主运行必需产物；
 * mode='demo-assets' 只产演示站配置页 / 色板页的展示数据，三者都不读对方的配置。
 * 演示资产不进宿主默认产物：普通消费方不需要它，接演示页时再显式生成。
 * outDir 是宿主生成物相对项目根的目录：本仓库 demo 传 'demo/src'，
 * 真实消费方（Taro 插件）传 'src'，生成器不假设宿主目录结构。
 */
export function renderKitFiles(config, canonicalOverrides, { mode, tokensTemplate, srcRoot = null, outDir = 'demo/src', defaultConfig }) {
  const files = {}
  if (mode === 'lib') {
    files['src/design/_tokens.scss'] = renderTokensScss(config, tokensTemplate, srcRoot)
    files['src/design/_keyframes.scss'] = renderKeyframesScss(config)
    files['src/design/kit-config.generated.ts'] = renderDesignGenerated(config)
    files['src/config/kit-config.generated.ts'] = renderRuntimeGenerated(config)
  } else if (mode === 'host' || mode === 'demo-assets') {
    const prefix = outDir.replace(/^\/+|\/+$/g, '')
    if (mode === 'host') {
      files[`${prefix}/app-theme.scss`] = renderHostThemeScss(config, canonicalOverrides, defaultConfig)
      files[`${prefix}/theme.json`] = renderThemeJson(config)
      files[`${prefix}/kit-config.runtime.generated.ts`] = renderRuntimePatchGenerated(config)
    } else {
      files[`${prefix}/kit-config.generated.ts`] = renderHostGenerated(config)
      files[`${prefix}/kit-swatches.generated.scss`] = renderHostSwatchesScss(config)
    }
  } else {
    throw new Error(`未知生成模式 ${mode}`)
  }
  return { files, config }
}

/**
 * 收口入口：归一化 → 深合并 → 构建期派生 → 校验 → 渲染。
 * 库默认表与宿主差异文件都写作作者树；宿主覆盖层要展示差异清单，
 * 所以这里单独留一份归一化后的差异一起传给渲染阶段。
 */
export function generate(defaults, overrides, options) {
  return renderKitFiles(
    resolveConfig(defaults, overrides),
    toCanonicalIR(overrides),
    { ...options, defaultConfig: resolveConfig(defaults) },
  )
}

/** 独立读盘：库默认表与宿主差异文件都通过原生 ESM 动态 import，无需转译、无新依赖。 */
export async function loadConfigFile(file) {
  const url = pathToFileURL(path.resolve(file)).href
  const mod = await import(`${url}?v=${Date.now()}`)
  if (!mod.default || !isPlainObject(mod.default)) {
    throw new Error(`${file} 必须 export default 一个对象`)
  }
  return mod.default
}

/**
 * 读 _tokens.scss 当模板：它自己也是生成物，必须先剥掉上一次的输入指纹行，
 * 否则每生成一次就多一行，--check 永远漂移。
 */
export function readTokensTemplate(root) {
  return readFileSync(path.join(root, 'src/design/_tokens.scss'), 'utf8')
    .replace(/^\/\/ @mptk-inputs:[0-9a-f]+\r?\n/m, '')
}
