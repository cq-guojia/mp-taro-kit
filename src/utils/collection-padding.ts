/**
 * GridView / ListView 共用的四边 padding 归一化与安全区折算工具（内部模块，不出公开出口）。
 */
import { cssLength, formatLengthNumber, resolveLengthPx } from './css-length.js'
import { getSafeAreaSnapshot } from './safe-area.js'

export type CollectionPadding = readonly [number, number, number, number]

const DEFAULT_PADDING: CollectionPadding = [0, 0, 0, 0]

export function normalizePadding(padding: CollectionPadding | undefined): [number, number, number, number] {
  const source = padding ?? DEFAULT_PADDING
  return [source[0], source[1], source[2], source[3]].map((value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0,
  ) as [number, number, number, number]
}

export function paddingPx(padding: CollectionPadding, safeAreaBottom: boolean): [number, number, number, number] {
  const [top, right, bottom, left] = normalizePadding(padding)
  const resolved: [number, number, number, number] = [
    resolveLengthPx(top) ?? 0,
    resolveLengthPx(right) ?? 0,
    resolveLengthPx(bottom) ?? 0,
    resolveLengthPx(left) ?? 0,
  ]
  if (safeAreaBottom) {
    const safeBottom = getSafeAreaSnapshot().bottom
    if (safeBottom > 0) resolved[2] += safeBottom
  }
  return resolved
}

export function paddingCss(padding: CollectionPadding, safeAreaBottom: boolean): string {
  const [top, right, bottom, left] = normalizePadding(padding)
  const sides = [cssLength(top), cssLength(right), cssLength(bottom), cssLength(left)]
  if (safeAreaBottom) {
    const safeBottom = getSafeAreaSnapshot().bottom
    if (safeBottom > 0) sides[2] = `calc(${sides[2]} + ${formatLengthNumber(safeBottom)}px)`
  }
  return sides.join(' ')
}
