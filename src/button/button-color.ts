/**
 * Button 的任意品牌色派生：把 `color` 翻成一组行内 CSS 自定义属性（明 / 暗各一套）。
 *
 * 不再由 JS 直接写 backgroundColor / color / borderColor —— 那样 .mptk-dark 容器盖不掉行内优先级，
 * 同一屏明暗并排时按钮会糊。现在只提供候选值，由 style/index.scss 的 .mptk-dark / .mptk-light
 * 选择器决定当前按钮吃哪一套；导出的都是不透明 #rrggbb，绕开 WXSS 对 rgba(var()) 的不确定性。
 *
 * 已知库色变量映射到语义色档，由 CSS token 的配对字色接管；未知变量与色名 / 渐变在 props
 * 边界直接拒绝，不能写 `var(--mptk-btn-bg)` 兜底——那会和本文件的
 * `--mptk-btn-bg: var(--mptk-btn-custom-bg-*)` 构成 CSS 变量自引用环，整条声明失效。
 */
import {
  assertColorValue,
  deriveButtonRoles,
  knownColorHue,
  DEFAULT_BUTTON_COLOR_POLICY,
  type ButtonColorPolicy,
  type KnownColorHue,
} from '../utils/color-roles.js'

/** 语义色档；`color` 传了任意色值时优先于它。 */
export type ButtonType = 'default' | 'primary' | 'success' | 'warning' | 'danger'

/** 底色形态：实心 / 浅底描边 / 白底描边 / 无底无边。 */
export type ButtonVariant = 'solid' | 'soft' | 'outline' | 'ghost'

const HUE_TO_BUTTON_TYPE: Record<KnownColorHue, Exclude<ButtonType, 'default'>> = {
  blue: 'primary',
  green: 'success',
  orange: 'warning',
  red: 'danger',
}

/** 已知库色变量映射到语义色档，让配色继续由 CSS 变量对决定，不在 JS 里读变量值。 */
export function resolveButtonTypeOverride(color: string | undefined): ButtonType | undefined {
  const hue = knownColorHue(color)
  return hue === undefined ? undefined : HUE_TO_BUTTON_TYPE[hue]
}

/** 行内 CSS 自定义属性：明暗两组候选，由主题容器选择器二选一。 */
export interface ButtonColorStyle {
  '--mptk-btn-custom-bg-light': string
  '--mptk-btn-custom-fg-light': string
  '--mptk-btn-custom-border-light': string
  '--mptk-btn-custom-bg-dark': string
  '--mptk-btn-custom-fg-dark': string
  '--mptk-btn-custom-border-dark': string
}

/** 把一组形态值填成 CSS 变量对；解析不了就返回 undefined，语义色档位接管。 */
function fill(
  variant: ButtonVariant,
  color: string,
  policy: ButtonColorPolicy,
): ButtonColorStyle | undefined {
  const roles = deriveButtonRoles(color, policy)
  if (roles === undefined) return undefined

  const pick = (mode: 'light' | 'dark'): { bg: string; fg: string; border: string } => {
    if (variant === 'solid') {
      const solid = roles.solid[mode]
      return { bg: solid.bg, fg: solid.fg, border: solid.bg }
    }
    if (variant === 'soft') {
      const soft = roles.soft[mode]
      return { bg: soft.bg, fg: soft.fg, border: soft.border }
    }
    // 底必须写成对比度校准时的同一个页面底色字面量。写 var(--mptk-surface-base)
    // 会被宿主覆盖，JS 渲染时看不到，字色 / 边框的对比度就不再成立。
    const surface = mode === 'light' ? policy.surfaceLight : policy.surfaceDark
    if (variant === 'outline') return { bg: surface, ...roles.outline[mode] }
    return { bg: surface, fg: roles.ghost[mode].fg, border: 'transparent' }
  }
  const light = pick('light')
  const dark = pick('dark')
  return {
    '--mptk-btn-custom-bg-light': light.bg,
    '--mptk-btn-custom-fg-light': light.fg,
    '--mptk-btn-custom-border-light': light.border,
    '--mptk-btn-custom-bg-dark': dark.bg,
    '--mptk-btn-custom-fg-dark': dark.fg,
    '--mptk-btn-custom-border-dark': dark.border,
  }
}

/**
 * 把自定义色翻成明暗两组 CSS 变量；不传 `color` 或解析不了都返回 undefined，交给档位类。
 * policy 由调用方从配置槽注入；未注入时用与 kit.config.mjs 一致的默认策略。
 */
export function resolveButtonColor(
  variant: ButtonVariant,
  color: string | undefined,
  policy: ButtonColorPolicy = DEFAULT_BUTTON_COLOR_POLICY,
): ButtonColorStyle | undefined {
  if (color === undefined || color === '') return undefined
  assertColorValue(color)
  // 已知库变量走语义色档，配对字色由 CSS token 提供；这里不再派生一套行内候选值。
  if (knownColorHue(color) !== undefined) return undefined
  return fill(variant, color, policy)
}
