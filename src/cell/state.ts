/** Cell / CellGroup 的状态与类名解析：零 React / Taro 依赖，自检可直接调用真实逻辑。 */

export type CellSize = 'normal' | 'large'
/** 右侧内容字号档：`xs` 与 label 同档（默认），`sm` 与标题同档；值 / extra / rightIcon 同档。 */
export type CellValueSize = 'xs' | 'sm'
export type CellArrowDirection = 'right' | 'left' | 'up' | 'down'
export type CellDividerTone = 'soft' | 'match'
/** 组级上下外框线画法：none 不画、top/bottom 只画单边、both（默认）两边都画。卡片形态仍由 Card 提供。 */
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
  /* 右侧内容档位挂在行根：值 / extra / rightIcon 一起继承，无某个位漏设的风险。 */
  if (input.valueSize === 'sm') names.push('mptk-cell--value-sm')
  if (input.disabled === true) names.push('mptk-cell--disabled')
  if (input.className) names.push(input.className)
  return {
    className: names.join(' '),
    hoverClassName: clickable ? 'mptk-cell--clickable' : 'none',
    valueClassName: 'mptk-cell__value',
    arrowClassName: `mptk-cell__arrow mptk-cell__arrow--${input.arrowDirection ?? 'right'}`,
    clickable,
  }
}

export interface CellGroupStateInput {
  dividerTone?: CellDividerTone
  /** 行间线左右是否留白；默认 true（与行文字对齐），false 通到容器边。 */
  dividerInset?: boolean
  /** 组级上下外框线；默认 both 两条都画，none 由消费方显式关掉。 */
  border?: CellGroupBorder
  className?: string
}

export interface CellGroupState {
  className: string
  bodyClassName: string
  outerBorder: boolean
  borderTop: boolean
  borderBottom: boolean
}

/**
 * 容器画线、块不画线：组级上下线由 CellGroup 画，行间线由 CellGroup 在相邻行之间插。
 * 上下线的画法由 border 决定（默认 both 保持独立列表通栏形态）；Card 内另由继承的
 * --mptk-block-edge-w 归零，两条线实际高度为 0，与这里的开关互不冲突。
 */
export function resolveCellGroupState(input: CellGroupStateInput): CellGroupState {
  const names = ['mptk-cell-group']
  if (input.dividerTone === 'match') names.push('mptk-cell-group--divider-match')
  /* 行间线内缩默认开：即使不传也派生类名，让「默认内缩」成为可见的组件状态。 */
  names.push(input.dividerInset === false ? 'mptk-cell-group--divider-flush' : 'mptk-cell-group--divider-inset')
  if (input.className) names.push(input.className)
  const border = input.border ?? 'both'
  const borderTop = border === 'both' || border === 'top'
  const borderBottom = border === 'both' || border === 'bottom'
  return {
    className: names.join(' '),
    bodyClassName: 'mptk-cell-group__body',
    outerBorder: borderTop || borderBottom,
    borderTop,
    borderBottom,
  }
}
