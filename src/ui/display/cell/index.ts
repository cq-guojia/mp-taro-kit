import './style/index.css'

export { Cell, type CellProps } from './Cell.js'
export { CellGroup, type CellGroupProps } from './CellGroup.js'
export type {
  CellSize,
  CellValueSize,
  CellArrowDirection,
  CellDividerTone,
  CellGroupBorder,
  CellState,
  CellGroupState,
} from './state.js'
// 状态解析函数与类型同源导出：文档把它们列为 cell 出口的一部分，宿主也要能直接算同一份状态。
export { resolveCellState, resolveCellGroupState } from './state.js'
