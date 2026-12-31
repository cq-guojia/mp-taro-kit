import './style/index.css'
import { ListView as TaroListView, View } from '@tarojs/components'
import type { CSSProperties, ReactNode } from 'react'
import { cssLength, formatLengthNumber, resolveLengthPx } from '../utils/css-length.js'
import { getSafeAreaSnapshot } from '../utils/safe-area.js'
import { resolveListEngine } from '../utils/layout-engine.js'

export type ListViewPadding = readonly [number, number, number, number]

export interface ListViewProps<T> {
  items: readonly T[]
  keyExtractor: (item: T, index: number) => string | number
  renderItem: (item: T, index: number) => ReactNode
  /** [top, right, bottom, left]，750 稿数值。 */
  padding?: ListViewPadding
  /** 底部叠加设备底部安全区（设备逻辑 px）。 */
  safeAreaBottom?: boolean
  className?: string
  style?: CSSProperties
}

const DEFAULT_PADDING: ListViewPadding = [0, 0, 0, 0]

function normalizePadding(padding: ListViewPadding | undefined): [number, number, number, number] {
  const source = padding ?? DEFAULT_PADDING
  return [source[0], source[1], source[2], source[3]].map((value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0,
  ) as [number, number, number, number]
}

function paddingPx(padding: ListViewPadding, safeAreaBottom: boolean): [number, number, number, number] {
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

function paddingCss(padding: ListViewPadding, safeAreaBottom: boolean): string {
  const [top, right, bottom, left] = normalizePadding(padding)
  const sides = [cssLength(top), cssLength(right), cssLength(bottom), cssLength(left)]
  if (safeAreaBottom) {
    const safeBottom = getSafeAreaSnapshot().bottom
    if (safeBottom > 0) sides[2] = `calc(${sides[2]} + ${formatLengthNumber(safeBottom)}px)`
  }
  return sides.join(' ')
}

/** 长列表原语：Skyline 渲染原生 list-view（按需绘制），WebView / H5 退化普通 View 列表。 */
export function ListView<T>({
  items,
  keyExtractor,
  renderItem,
  padding,
  safeAreaBottom = false,
  className,
  style,
}: ListViewProps<T>) {
  if (items.length === 0) return null

  if (resolveListEngine() === 'native') {
    return (
      <TaroListView
        padding={paddingPx(padding ?? DEFAULT_PADDING, safeAreaBottom)}
        className={['mptk-list-view', 'mptk-list-view--native', className].filter(Boolean).join(' ')}
        style={style}
      >
        {items.map((item, index) => (
          <View key={keyExtractor(item, index)} className="mptk-list-view__item">
            {renderItem(item, index)}
          </View>
        ))}
      </TaroListView>
    )
  }

  return (
    <View
      className={['mptk-list-view', 'mptk-list-view--css', className].filter(Boolean).join(' ')}
      style={{
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        padding: paddingCss(padding ?? DEFAULT_PADDING, safeAreaBottom),
        width: '100%',
        ...style,
      }}
    >
      {items.map((item, index) => (
        <View key={keyExtractor(item, index)} className="mptk-list-view__item">
          {renderItem(item, index)}
        </View>
      ))}
    </View>
  )
}
