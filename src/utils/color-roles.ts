/**
 * 任意品牌色 → 明暗两套语义角色的纯函数推导。
 *
 * 不用「一个 alpha 打天下」：同一个原色在明暗下要当不同的角色（容器底 / 容器上文字 / 边框），
 * 所以按配置的 tone 档从原色取色相、重新定明度，输出不透明 #rrggbb（绕开 WXSS 对 rgba(var()) 的不确定性）。
 * 主题选择留给 CSS 的 .mptk-dark / .mptk-light 容器，这里只产出明、暗两组候选值。
 */

import { DEFAULT_KIT_CONFIG } from '../config/kit-config.generated.js'

export interface ButtonColorPolicy {
  /** 派生策略标识；生成器只保证是字符串，具体值由 kit.config 校验为 tonal。 */
  strategy: string
  minTextContrast: number
  minNonTextContrast: number
  light: { softContainerTone: number; onSoftContainerTone: number; borderTone: number }
  dark: { softContainerTone: number; onSoftContainerTone: number; borderTone: number }
  inkOnBrightAccent: string
  /** 对比度校准用的页面底色——真源是 kit.config 的 platform.weapp.window.{light,dark}.bgColor。 */
  surfaceLight: string
  surfaceDark: string
}

/**
 * 默认策略直接从配置生成物派生，不手写第二份常量：
 * 生成器改了 kit.config.mjs 的 tone / 阈值 / 页面底，这里自动跟随。
 */
export const DEFAULT_BUTTON_COLOR_POLICY: ButtonColorPolicy = {
  ...DEFAULT_KIT_CONFIG.runtime.buttonColor,
  surfaceLight: DEFAULT_KIT_CONFIG.window.light.bgColor,
  surfaceDark: DEFAULT_KIT_CONFIG.window.dark.bgColor,
}

/** 运行时配置里的页面底必须和 Button 同源；否则 Switch / Segmented 的 rgba 字色仍按库默认底算。 */
export function buttonColorPolicyFromKitConfig(config: {
  runtime: { buttonColor: Omit<ButtonColorPolicy, 'surfaceLight' | 'surfaceDark'> }
  window: { light: Record<string, string>; dark: Record<string, string> }
}): ButtonColorPolicy {
  return {
    ...config.runtime.buttonColor,
    surfaceLight: config.window.light.bgColor,
    surfaceDark: config.window.dark.bgColor,
  }
}

type RGB = [number, number, number]

interface ParsedColor {
  rgb: RGB
  /** 0~1；hex 与三通道 rgb 恒为 1。 */
  alpha: number
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const CHANNEL = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|\\d{1,2})'
const ALPHA = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)%?'
// 与 scripts/lib/derive-color.mjs 同口径：逗号式与空格式各自成套，alpha 兼容小数与百分比。
const RGB_RE = new RegExp(
  `^rgba?\\(\\s*(?:(${CHANNEL})\\s*,\\s*(${CHANNEL})\\s*,\\s*(${CHANNEL})(?:\\s*,\\s*(${ALPHA}))?` +
  `|(${CHANNEL})\\s+(${CHANNEL})\\s+(${CHANNEL})(?:\\s*\\/\\s*(${ALPHA}))?)\\s*\\)$`,
  'i',
)

/**
 * 解析 `#rgb` / `#rrggbb` / `rgb()` / `rgba()`；其他写法（var()/色名/渐变）返回 undefined。
 * alpha 必须在这里一并取出来：写进 WXSS 变量的只有不透明 hex，带 alpha 的原色若直接当实底，
 * 实际渲染色 = 原色合成到页面底，按原色算对比度会选错字色。
 */
function parseColor(color: string): ParsedColor | undefined {
  const text = color.trim()
  const hex = HEX.exec(text)
  if (hex !== null) {
    const body = text.slice(1)
    const full = body.length === 3 ? body.split('').map((char) => char + char).join('') : body
    return {
      rgb: [
        Number.parseInt(full.slice(0, 2), 16),
        Number.parseInt(full.slice(2, 4), 16),
        Number.parseInt(full.slice(4, 6), 16),
      ],
      alpha: 1,
    }
  }
  const rgb = RGB_RE.exec(text)
  if (rgb === null) return undefined
  const comma = rgb[1] !== undefined
  const channels: RGB = comma
    ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
    : [Number(rgb[5]), Number(rgb[6]), Number(rgb[7])]
  const alphaText = comma ? rgb[4] : rgb[8]
  let alpha = 1
  if (alphaText !== undefined) {
    alpha = alphaText.endsWith('%') ? Number(alphaText.slice(0, -1)) / 100 : Number(alphaText)
  }
  return Number.isFinite(alpha) && alpha >= 0 && alpha <= 1 ? { rgb: channels, alpha } : undefined
}

/**
 * 库内已知色变量 → 控件色相。只收自带配对 on-color 的库 token，
 * 宿主私有变量无法在 JS 里解析出通道，不能走这里。
 */
export const KNOWN_COLOR_VAR_HUES = {
  '--mptk-business': 'blue',
  '--mptk-success': 'green',
  '--mptk-warning': 'orange',
  '--mptk-danger': 'red',
  '--mptk-blue': 'blue',
  '--mptk-green': 'green',
  '--mptk-orange': 'orange',
  '--mptk-red': 'red',
  '--mptk-control-blue': 'blue',
  '--mptk-control-green': 'green',
  '--mptk-control-orange': 'orange',
  '--mptk-control-red': 'red',
} as const

export type KnownColorHue = (typeof KNOWN_COLOR_VAR_HUES)[keyof typeof KNOWN_COLOR_VAR_HUES]

const KNOWN_COLOR_VAR_LIST = Object.keys(KNOWN_COLOR_VAR_HUES).join(' / ')

/** `var(--mptk-control-orange)` 这种已知写法映射到内置色相；其它 var() 返回 undefined。 */
export function knownColorHue(color: string | undefined): KnownColorHue | undefined {
  if (color === undefined) return undefined
  const matched = /^var\(\s*(--[\w-]+)\s*\)$/.exec(color.trim())
  if (matched === null) return undefined
  return KNOWN_COLOR_VAR_HUES[matched[1] as keyof typeof KNOWN_COLOR_VAR_HUES]
}

/** 只认 JS 能算出对比度的写法；色名 / 渐变不算具体色值。 */
export function isConcreteColor(color: string): boolean {
  return parseColor(color) !== undefined
}

/** 在 props 边界拒绝未知变量与不可解析写法，避免背景先落到界面上、字色却猜不出来。 */
export function assertColorValue(color: string): void {
  if (knownColorHue(color) !== undefined) return
  if (color.includes('var(')) {
    throw new Error(
      `[mp-taro-kit] 不支持未登记的 CSS 变量色：${color}。已知变量：${KNOWN_COLOR_VAR_LIST}；` +
      '或直接传 #rgb / #rrggbb / rgb() / rgba() 具体色值。',
    )
  }
  if (isConcreteColor(color)) return
  throw new Error(
    `[mp-taro-kit] color 只接受已知 CSS 变量或具体色值（#rgb / #rrggbb / rgb() / rgba()）：${color}`,
  )
}

/** 只要 RGB 通道；用于读政策里的 ink / 页面底等不透明色。 */
export function channelsOf(color: string): RGB | undefined {
  return parseColor(color)?.rgb
}

/** 把带 alpha 的品牌色合成到该模式的页面底：算对比度与实际渲染必须用同一个不透明色。 */
function composite(fg: RGB, alpha: number, bg: RGB): RGB {
  if (alpha >= 1) return fg
  if (alpha <= 0) return bg
  return [
    Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
    Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
    Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
  ]
}

/** WCAG 相对亮度。 */
export function relativeLuminance([r, g, b]: RGB): number {
  const linear = (value: number): number => {
    const unit = value / 255
    return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG 对比度（较大亮度 / 较小亮度）。 */
export function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function toHex([r, g, b]: RGB): string {
  const part = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`
}

/**
 * 实心底上的字色：与构建期 derive-color.onSolidInk 同一判据——按品牌意图依次试固定深墨、纯白、纯黑，
 * 取第一个达到阈值的候选，不做色相拟合。中间调品牌色在深墨与白都不达标时，纯黑仍是合法的高对比选择，
 * 不能返回 undefined 让 CSS 默认档接管（那会静默把字色落到另一个色相的 token 上）。
 * 解析不了（var() / 色名 / 渐变）时返回 undefined，由调用方保留 CSS 默认档。
 * 带 alpha 的具体色先按 Button 同口径合成到页面底，再定字色；
 * 否则 rgba 背景生效、字色却静默吃默认色相，可能在浅橙底上写白字。
 */
export type SolidInkPolicy = Pick<ButtonColorPolicy, 'inkOnBrightAccent' | 'minTextContrast' | 'surfaceLight' | 'surfaceDark'>

export function onSolidInk(
  color: string,
  policy: Partial<SolidInkPolicy> = DEFAULT_BUTTON_COLOR_POLICY,
  mode: 'light' | 'dark' = 'light',
): string | undefined {
  const parsed = parseColor(color)
  if (parsed === undefined) return undefined
  const full = { ...DEFAULT_BUTTON_COLOR_POLICY, ...policy }
  const surfaceColor = mode === 'dark' ? full.surfaceDark : full.surfaceLight
  const surface = channelsOf(surfaceColor) ?? ([255, 255, 255] as RGB)
  const ink = composite(parsed.rgb, parsed.alpha, surface)
  const deep = channelsOf(full.inkOnBrightAccent)
  if (deep === undefined) return undefined
  const white: RGB = [255, 255, 255]
  const black: RGB = [0, 0, 0]
  const candidates = [
    { value: full.inkOnBrightAccent, rgb: deep },
    { value: '#ffffff', rgb: white },
    { value: '#000000', rgb: black },
  ]
  const passing = candidates.find((candidate) => contrastRatio(ink, candidate.rgb) >= full.minTextContrast - 0.01)
  return passing?.value
}

/** rgb → hsl（h 为 0~360，s/l 为 0~1）。 */
function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
  else if (max === gn) h = ((bn - rn) / d + 2) / 6
  else h = ((rn - gn) / d + 4) / 6
  return [h * 360, s, l]
}

/** hsl → rgb；tone 是明度档 0~100，色相与饱和度沿用原色（饱和度按档位略收，避免极端档发荧光）。 */
function hslToRgb(h: number, s: number, tone: number): RGB {
  if (tone <= 0) return [0, 0, 0]
  if (tone >= 100) return [255, 255, 255]
  const l = Math.max(0, Math.min(100, tone)) / 100
  // 极亮/极暗档收敛饱和度，否则 tone=94 的品牌色会变成刺眼荧光。
  const adjustedS = s * (1 - Math.abs(l - 0.5) * 0.45)
  const c = (1 - Math.abs(2 * l - 1)) * adjustedS
  const hp = (((h % 360) + 360) % 360) / 60
  const x = c * (1 - Math.abs((hp % 2) - 1))
  let rgb: [number, number, number]
  if (hp < 1) rgb = [c, x, 0]
  else if (hp < 2) rgb = [x, c, 0]
  else if (hp < 3) rgb = [0, c, x]
  else if (hp < 4) rgb = [0, x, c]
  else if (hp < 5) rgb = [x, 0, c]
  else rgb = [c, 0, x]
  const m = l - c / 2
  return [(rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255]
}

/** 一组明暗候选值，写进行内 CSS 变量，由 .mptk-dark / .mptk-light 选择器决定用哪组。 */
export interface ButtonColorRoles {
  /** 不透明色两档同值；带 alpha 时会合成到各自页面底，必须分档。 */
  solid: { light: { bg: string; fg: string }; dark: { bg: string; fg: string } }
  soft: {
    light: { bg: string; fg: string; border: string }
    dark: { bg: string; fg: string; border: string }
  }
  outline: {
    light: { fg: string; border: string }
    dark: { fg: string; border: string }
  }
  ghost: {
    light: { fg: string }
    dark: { fg: string }
  }
}

/**
 * 从品牌色派生四类形态的明暗角色。
 * 解析不了的颜色返回 undefined，调用方回退 `type` 语义色，由 CSS 档位规则自己翻主题。
 */
export function deriveButtonRoles(color: string, policy: ButtonColorPolicy = DEFAULT_BUTTON_COLOR_POLICY): ButtonColorRoles | undefined {
  const parsed = parseColor(color)
  if (parsed === undefined) return undefined

  const ink = channelsOf(policy.inkOnBrightAccent) ?? ([31, 35, 40] as RGB)
  const white: RGB = [255, 255, 255]
  const black: RGB = [0, 0, 0]
  // 页面底色来自配置真源（window.{light,dark}.bgColor），不写死。
  const surfaceByMode = {
    light: channelsOf(policy.surfaceLight) ?? ([255, 255, 255] as RGB),
    dark: channelsOf(policy.surfaceDark) ?? ([38, 43, 50] as RGB),
  }

  const deriveMode = (cfg: ButtonColorPolicy['light'], mode: 'light' | 'dark') => {
    const surface = surfaceByMode[mode]
    // alpha 先合成到当前模式的页面底：实底最终就是这个不透明色，拿带 alpha 的原色算对比度
    // 会把 rgba(0,0,0,.2) 当纯黑去选白字，实际淡灰底上白字几乎看不见。
    const channels = composite(parsed.rgb, parsed.alpha, surface)
    const [h, s] = rgbToHsl(channels)
    const toneRgb = (tone: number): RGB => hslToRgb(h, s, tone)

    /**
     * 按对比度目标自适应挑选 tone：固定档位无法对所有色相都达标（亮黄的中间档在白底上几乎没对比）。
     * 从配置的基准 tone 出发，朝「远离页面底亮度」的方向逐档走，走到满足阈值或到边界为止。
     */
    /** 对比度按最终输出的 hex 计算：toHex 会四舍五入，用未舍入的 rgb 判断会误判达标。 */
    const outputRatio = (tone: number, bg: RGB): number =>
      contrastRatio(channelsOf(toHex(toneRgb(tone))) ?? toneRgb(tone), bg)

    /** 双向按距离递增搜索，第一个达标的 tone 就是离 base 最近的；都不达标返回比值最高的。 */
    const fitTone = (baseTone: number, bg: RGB, target: number): { tone: number; ok: boolean } => {
      if (outputRatio(baseTone, bg) >= target) return { tone: baseTone, ok: true }
      let best = baseTone
      let bestRatio = outputRatio(baseTone, bg)
      for (let distance = 1; distance <= 100; distance++) {
        for (const tone of [baseTone - distance, baseTone + distance]) {
          if (tone < 0 || tone > 100) continue
          const ratio = outputRatio(tone, bg)
          if (ratio >= target) return { tone, ok: true }
          if (ratio > bestRatio) {
            best = tone
            bestRatio = ratio
          }
        }
      }
      return { tone: best, ok: false }
    }

    /**
     * 字色：先在品牌色相上找满足对比度的 tone；达不到就退回中性色（纯白 / 固定深字）。
     * 中性色是对比度的物理上限；连它都达不到说明阈值配得不可达，抛错而不是静默写出低对比字色。
     */
    const fitInk = (baseTone: number, bg: RGB, target: number): RGB => {
      const fitted = fitTone(baseTone, bg, target)
      if (fitted.ok) return channelsOf(toHex(toneRgb(fitted.tone))) ?? toneRgb(fitted.tone)
      const best = contrastRatio(white, bg) >= contrastRatio(ink, bg) ? white : ink
      if (contrastRatio(best, bg) < target) {
        throw new Error(
          `[mp-taro-kit] 字色对比度目标 ${target}:1 不可达：底色 ${toHex(bg)} 与中性色最高只有 ` +
          `${contrastRatio(best, bg).toFixed(2)}:1。请降低 runtime.buttonColor.minTextContrast。`,
        )
      }
      return best
    }

    const bgRaw = toneRgb(cfg.softContainerTone)
    // 用输出后的 hex 再读回做对比度计算：toHex 有四舍五入，直接用未舍入的 rgb 会差 0.01 误判达标。
    const bg = channelsOf(toHex(bgRaw)) ?? bgRaw
    // 字色相对容器底校准：亮黄等色相在固定 tone 上达不到 AA，必要时退回中性色。
    const onBg = fitInk(cfg.onSoftContainerTone, bg, policy.minTextContrast)
    const fittedBorder = fitTone(cfg.borderTone, surface, policy.minNonTextContrast)
    // 边框色相达不到非文本对比度时退回中性色；中性色仍不达标说明阈值不可达，显式抛错。
    let border: RGB
    if (fittedBorder.ok) {
      border = channelsOf(toHex(toneRgb(fittedBorder.tone))) ?? toneRgb(fittedBorder.tone)
    } else {
      border = contrastRatio(ink, surface) >= contrastRatio(white, surface) ? ink : white
      if (contrastRatio(border, surface) < policy.minNonTextContrast) {
        throw new Error(
          `[mp-taro-kit] 边框对比度目标 ${policy.minNonTextContrast}:1 不可达：底色 ${toHex(surface)} ` +
          `与中性色最高只有 ${contrastRatio(border, surface).toFixed(2)}:1。请降低 runtime.buttonColor.minNonTextContrast。`,
        )
      }
    }
    // outline / ghost 的底是页面底，字色必须相对页面底校准，不能拿 soft 底的字色来用。
    const onSurface = fitInk(cfg.onSoftContainerTone, surface, policy.minTextContrast)

    // solid 实底：候选按品牌意图排序（品牌深字 > 纯白 > 纯黑），取第一个达到 WCAG 阈值的；
    // 都不达标（物理上不可能，但防阈值被配成不可达）时取对比度最高者。
    const candidates: { hex: string; rgb: RGB }[] = [
      { hex: policy.inkOnBrightAccent, rgb: ink },
      { hex: '#ffffff', rgb: white },
      { hex: '#000000', rgb: black },
    ]
    const passing = candidates.find((c) => contrastRatio(channels, c.rgb) >= policy.minTextContrast)
    const solidFg = (passing ?? candidates.reduce((best, c) =>
      contrastRatio(channels, c.rgb) > contrastRatio(channels, best.rgb) ? c : best,
    )).hex

    return {
      solid: { bg: toHex(channels), fg: solidFg },
      soft: { bg: toHex(bg), fg: toHex(onBg), border: toHex(border) },
      outline: { fg: toHex(onSurface), border: toHex(border) },
      ghost: { fg: toHex(onSurface) },
    }
  }

  const light = deriveMode(policy.light, 'light')
  const dark = deriveMode(policy.dark, 'dark')
  return {
    solid: { light: light.solid, dark: dark.solid },
    soft: { light: light.soft, dark: dark.soft },
    outline: { light: light.outline, dark: dark.outline },
    ghost: { light: light.ghost, dark: dark.ghost },
  }
}
