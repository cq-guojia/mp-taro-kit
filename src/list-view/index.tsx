import './style/index.css'
import { ListView as TaroListView, View } from '@tarojs/components'
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { resolveListEngine } from '../utils/layout-engine.js'
import { paddingCss, paddingPx, type CollectionPadding } from '../utils/collection-padding.js'
import { safeAreaState } from '../utils/safe-area.js'

export type ListViewPadding = CollectionPadding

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
  // 安全区是跨副本单例外部状态：订阅后注入值变化会触发重渲染，不把首帧 0 钉死。
  const safeStore = safeAreaState()
  const safeSnapshot = useSyncExternalStore(safeStore.subscribe, safeStore.getSnapshot, safeStore.getSnapshot)
  if (items.length === 0) return null

  const safeBottom = safeAreaBottom ? safeSnapshot.bottom : 0
  if (resolveListEngine() === 'native') {
    return (
      <TaroListView
        padding={paddingPx(padding ?? DEFAULT_PADDING, safeBottom)}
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
        padding: paddingCss(padding ?? DEFAULT_PADDING, safeBottom),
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
