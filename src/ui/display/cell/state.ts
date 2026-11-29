/** Cell / CellGroup 的状态与类名解析：零 React / Taro 依赖，自检可直接调用真实逻辑。 */

export type CellSize = 'normal' | 'large'
/** 右侧值的字号档：`xs` 与 label 同档（默认），`sm` 与标题同档。 */
export type CellValueSize = 'xs' | 'sm'
export type CellArrowDirection = 'right' | 'left' | 'up' | 'down'
export type CellDividerTone = 'soft' | 'match'
/** 保留为出口兼容类型；卡片形态现在由 Card 提供。 */
export type CellGroupBorder = 'none' | 'top' | 'bottom' | 'both'

export interface CellStateInput {
  center?: boolean
  size?: CellSize
  valueSize?: CellValueSize
  /** 只管箭头是否渲染，不参与点击态与类名派生。 */
  isLink?: boolean
  arrowDirection?: CellArrowDirection
  disabled?: boolean
  onClick?: () => void
  className?: string
}

export interface CellState {
  className: string
  hoverClassName: string
  valueClassName: string
  arrowClassName: string
  clickable: boolean
}

export function resolveCellState(input: CellStateInput): CellState {
  const clickable = input.onClick !== undefined && input.disabled !== true
  const names = ['mptk-cell']
  /* 默认垂直居中（WeUI / TDesign 都以此为默认）；显式 center={false} 才回到顶部对齐。 */
  if (input.center === false) names.push('mptk-cell--top')
  else if (input.center === true) names.push('mptk-cell--center')
  if (input.size === 'large') names.push('mptk-cell--large')
  if (input.disabled === true) names.push('mptk-cell--disabled')
  if (input.className) names.push(input.className)
  return {
    className: names.join(' '),
    hoverClassName: clickable ? 'mptk-cell--clickable' : 'none',
    valueClassName: `mptk-cell__value${input.valueSize === 'sm' ? ' mptk-cell__value--sm' : ''}`,
    arrowClassName: `mptk-cell__arrow mptk-cell__arrow--${input.arrowDirection ?? 'right'}`,
    clickable,
  }
}

export interface CellGroupStateInput {
  dividerTone?: CellDividerTone
  /** 行间线左右是否留白；默认 true（与行文字对齐），false 通到容器边。 */
  dividerInset?: boolean
  hasTitle?: boolean
  className?: string
}

export interface CellGroupState {
  className: string
  bodyClassName: string
  outerBorder: boolean
  borderTop: boolean
  borderBottom: boolean
  titleDivider: boolean
}

/**
 * 容器画线、块不画线：组级上下线与标题线由 CellGroup 画，行间线由 CellGroup 在相邻行之间插。
 * 上下线在 Card 内由继承的 --mptk-block-edge-w 归零，因此这里不再需要上下文或边界提示。
 */
export function resolveCellGroupState(input: CellGroupStateInput): CellGroupState {
  const names = ['mptk-cell-group']
  if (input.dividerTone === 'match') names.push('mptk-cell-group--divider-match')
  /* 行间线内缩默认开：即使不传也派生类名，让「默认内缩」成为可见的组件状态。 */
  names.push(input.dividerInset === false ? 'mptk-cell-group--divider-flush' : 'mptk-cell-group--divider-inset')
  if (input.className) names.push(input.className)
  return {
    className: names.join(' '),
    bodyClassName: 'mptk-cell-group__body',
    outerBorder: true,
    borderTop: true,
    borderBottom: true,
    titleDivider: input.hasTitle === true,
  }
}
