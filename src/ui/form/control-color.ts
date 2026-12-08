/** 控件内置主色；具体色值与明暗档写在 src/design/_tokens.scss，组件不硬编码。 */
import {
  assertColorValue,
  knownColorHue,
  onSolidInk,
  DEFAULT_BUTTON_COLOR_POLICY,
  type SolidInkPolicy,
} from '../actions/color-roles.js'

export const CONTROL_COLORS = ['blue', 'green', 'orange', 'red'] as const

export type BuiltinControlColor = (typeof CONTROL_COLORS)[number]

/** 内置色名、库内已知色变量，或具体色值（#rgb / #rrggbb / rgb() / rgba()）。 */
export type ControlColor = BuiltinControlColor | (string & {})

export interface ControlColorParts {
  /** 内置色走类名切变量，不依赖 WXML 行内自定义属性支持。 */
  className: string
  /** 自定义色值走显式内联样式，直接覆盖需要上色的元素。 */
  inlineColor: string | undefined
}

/** 把 color 拆成「类名」或「显式色值」两条路，两个控件共用一份判断。 */
export function resolveControlColor(prefix: string, color?: ControlColor): ControlColorParts {
  if (color === undefined) return { className: '', inlineColor: undefined }
  if ((CONTROL_COLORS as readonly string[]).includes(color)) {
    return { className: `${prefix}--${color}`, inlineColor: undefined }
  }
  assertColorValue(color)
  const named = knownColorHue(color)
  if (named !== undefined) return { className: `${prefix}--${named}`, inlineColor: undefined }
  return { className: '', inlineColor: color }
}

/**
 * 自定义色值上的字色：与内置色在构建期走同一套 onSolidInk 判据（白 / 固定深墨二选一）。
 * 内置色不走这里——它们的字色由 CSS 类挂 `--mptk-control-on-<色相>`，构建期已算好。
 * 带 alpha 的色值按当前明暗档的页面底合成，调用方必须传入当前主题。
 */
export function resolveControlInk(
  color: string | undefined,
  policy: Partial<SolidInkPolicy> = DEFAULT_BUTTON_COLOR_POLICY,
  mode: 'light' | 'dark' = 'light',
): string | undefined {
  if (color === undefined || color === '') return undefined
  return onSolidInk(color, policy, mode)
}
