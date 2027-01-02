import './style/index.css'
import { GridView as TaroGridView, View } from '@tarojs/components'
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { cssLength, resolveLengthPx } from '../utils/css-length.js'
import { resolveGridEngine } from '../utils/layout-engine.js'
import { paddingCss, paddingPx, type CollectionPadding } from '../utils/collection-padding.js'
import { safeAreaState } from '../utils/safe-area.js'

export type GridViewType = 'aligned' | 'masonry'
export type GridViewFallback = 'native' | 'css'
export type GridViewPadding = CollectionPadding

export interface GridViewProps<T> {
  /** aligned：每行等高对齐；masonry：瀑布流按列排布。默认 aligned。 */
  type?: GridViewType
  items: readonly T[]
  keyExtractor: (item: T, index: number) => string | number
  renderItem: (item: T, index: number) => ReactNode
  /** 交叉轴列数，默认 2。 */
  crossAxisCount?: number
  /** 主轴方向间隔，750 稿数值。 */
  mainAxisGap?: number
  /** 交叉轴方向间隔，750 稿数值。 */
  crossAxisGap?: number
  /** [top, right, bottom, left]，750 稿数值。 */
  padding?: GridViewPadding
  /** 底部叠加设备底部安全区（设备逻辑 px）。 */
  safeAreaBottom?: boolean
  /** native（默认，weapp 达标时走原生 grid-view）/ css（强制 CSS 分栏）。 */
  fallback?: GridViewFallback
  /** 仅 CSS 瀑布流：按估算高度做贪心最矮列分栏；不传按序轮询分栏。单位与 gap 相同（750 稿）。 */
  estimateItemHeight?: (item: T, index: number) => number
  className?: string
  style?: CSSProperties
}

const DEFAULT_PADDING: GridViewPadding = [0, 0, 0, 0]

function normalizeCount(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : 2
}

function normalizeGap(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

interface IndexedItem<T> {
  item: T
  index: number
}

/** CSS 瀑布流分栏：有估算高度走贪心最矮列，无估算按序轮询；不做 CSS column-count（纵排分页会跳列）。 */
function splitMasonryColumns<T>(
  items: readonly T[],
  count: number,
  gap: number,
  estimateItemHeight?: (item: T, index: number) => number,
): IndexedItem<T>[][] {
  const columns = Array.from({ length: count }, () => ({ height: 0, entries: [] as IndexedItem<T>[] }))
  if (typeof estimateItemHeight !== 'function') {
    items.forEach((item, index) => {
      columns[index % count].entries.push({ item, index })
    })
    return columns.map((column) => column.entries)
  }
  items.forEach((item, index) => {
    let target = columns[0]
    for (let i = 1; i < columns.length; i += 1) {
      if (columns[i].height < target.height) target = columns[i]
    }
    target.entries.push({ item, index })
    const raw = estimateItemHeight(item, index)
    const height = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0
    target.height += height + gap
  })
  return columns.map((column) => column.entries)
}

export function GridView<T>({
  type = 'aligned',
  items,
  keyExtractor,
  renderItem,
  crossAxisCount,
  mainAxisGap,
  crossAxisGap,
  padding,
  safeAreaBottom = false,
  fallback = 'native',
  estimateItemHeight,
  className,
  style,
}: GridViewProps<T>) {
  // 安全区是跨副本单例外部状态：订阅后注入值变化（插件异步注入 / resize）会触发重渲染。
  const safeStore = safeAreaState()
  const safeSnapshot = useSyncExternalStore(safeStore.subscribe, safeStore.getSnapshot, safeStore.getSnapshot)
  if (items.length === 0) return null

  const safeBottom = safeAreaBottom ? safeSnapshot.bottom : 0
  const columns = normalizeCount(crossAxisCount)
  const mainGap = normalizeGap(mainAxisGap)
  const crossGap = normalizeGap(crossAxisGap)
  const engine = resolveGridEngine(fallback)

  if (engine === 'native') {
    return (
      <TaroGridView
        type={type}
        crossAxisCount={columns}
        mainAxisGap={resolveLengthPx(mainGap) ?? 0}
        crossAxisGap={resolveLengthPx(crossGap) ?? 0}
        padding={paddingPx(padding ?? DEFAULT_PADDING, safeBottom)}
        className={['mptk-grid-view', 'mptk-grid-view--native', `mptk-grid-view--${type}`, className].filter(Boolean).join(' ')}
        style={style}
      >
        {items.map((item, index) => (
          <View key={keyExtractor(item, index)} className="mptk-grid-view__item">
            {renderItem(item, index)}
          </View>
        ))}
      </TaroGridView>
    )
  }

  const rootClass = ['mptk-grid-view', 'mptk-grid-view--css', `mptk-grid-view--${type}`, className].filter(Boolean).join(' ')
  const resolvedPadding = paddingCss(padding ?? DEFAULT_PADDING, safeBottom)
  if (type === 'masonry') {
    const groups = splitMasonryColumns(items, columns, mainGap, estimateItemHeight)
    return (
      <View
        className={rootClass}
        style={{
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'flex-start',
          padding: resolvedPadding,
          width: '100%',
          ...style,
        }}
      >
        {groups.map((group, columnIndex) => (
          <View
            key={String(columnIndex)}
            className="mptk-grid-view__column"
            style={{
              display: 'flex',
              flexDirection: 'column',
              flex: '1 1 0',
              minWidth: 0,
              // 不用 flex columnGap/rowGap：iOS WKWebView < 14.5 会静默归零，用 margin 兼容老 WebView。
              marginLeft: columnIndex === 0 || crossGap === 0 ? undefined : cssLength(crossGap),
            }}
          >
            {group.map(({ item, index }, entryIndex) => (
              <View
                key={keyExtractor(item, index)}
                className="mptk-grid-view__item"
                style={entryIndex === 0 || mainGap === 0 ? undefined : { marginTop: cssLength(mainGap) }}
              >
                {renderItem(item, index)}
              </View>
            ))}
          </View>
        ))}
      </View>
    )
  }

  // aligned 按行 flex 等分：每行 flex-direction: row + 每项 flex: 1 1 0，尾行补空占位对齐列宽；
  // 零 calc、零 0.01px 亚像素微调，Skyline 与各版本 WebView 均无末列折行风险。
  const rows: T[][] = []
  for (let start = 0; start < items.length; start += columns) {
    rows.push(items.slice(start, start + columns))
  }
  return (
    <View
      className={rootClass}
      style={{
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        padding: resolvedPadding,
        width: '100%',
        ...style,
      }}
    >
      {rows.map((rowItems, rowIndex) => {
        const baseIndex = rowIndex * columns
        const fillerCount = columns - rowItems.length
        return (
          <View
            key={`row-${String(rowIndex)}`}
            className="mptk-grid-view__row"
            style={{
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'stretch',
              width: '100%',
              marginTop: rowIndex === 0 ? '0px' : cssLength(mainGap),
            }}
          >
            {rowItems.map((item, colIndex) => (
              <View
                key={keyExtractor(item, baseIndex + colIndex)}
                className="mptk-grid-view__item"
                style={{
                  boxSizing: 'border-box',
                  flexGrow: 1,
                  flexShrink: 1,
                  flexBasis: 0,
                  minWidth: 0,
                  marginLeft: colIndex === 0 ? '0px' : cssLength(crossGap),
                }}
              >
                {renderItem(item, baseIndex + colIndex)}
              </View>
            ))}
            {fillerCount > 0
              ? Array.from({ length: fillerCount }, (_, fillerIndex) => (
                <View
                  key={`filler-${String(fillerIndex)}`}
                  className="mptk-grid-view__item mptk-grid-view__item--filler"
                  style={{
                    boxSizing: 'border-box',
                    flexGrow: 1,
                    flexShrink: 1,
                    flexBasis: 0,
                    minWidth: 0,
                    marginLeft: cssLength(crossGap),
                  }}
                />
              ))
              : null}
          </View>
        )
      })}
    </View>
  )
}
