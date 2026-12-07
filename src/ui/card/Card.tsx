import { View } from '@tarojs/components'
import { Children, Fragment, isValidElement } from 'react'
import type { ReactNode } from 'react'
import { PRESS_STAY_TIME } from '../infra/press.js'
import {
  resolveCardState,
  type CardColor,
  type CardRadius,
  type CardSize,
  type CardVariant,
} from './state.js'

export interface CardProps {
  /** 顶部封面 / 媒体区；不给就不渲染这一块。 */
  cover?: ReactNode
  /** 底部操作区。 */
  footer?: ReactNode
  /** 主体内容；槽位全部可选，什么都不给就是一块纯壳。 */
  children?: ReactNode
  /** 形态：surface 面 + 边（默认）/ filled 只有面 / outline 只有边 / plain 都没有。 */
  variant?: CardVariant
  /** 圆角枚举；不给走 --mptk-c-card-radius（容器级默认档）。 */
  radius?: CardRadius
  /** 内容密度枚举，只换分区间距；默认 md。 */
  size?: CardSize
  /** 主体与底部之间的分隔线；不给则跟随底部：有 footer 默认画，传 false 关掉。 */
  footerDivider?: boolean
  /** 内置色名或任意 CSS 色值；有面时染底，只有边时染线，纯排版形态不参与。 */
  color?: CardColor
  /** 给了才派生按压态，disabled 短路；跳转由宿主注入，本库不接路由。 */
  onClick?: () => void
  disabled?: boolean
  /** 等待态：给了 loadingContent 就替换主体，否则保留内容只降一档存在感。 */
  loading?: boolean
  loadingContent?: ReactNode
  className?: string
}

function filled(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false
}

/** 卡片族第一种样式：带圆角的通用内容壳。分区按需渲染，不给的槽位不产生节点。
    形态由 variant 一轴决定（面 / 边的四种组合），色值由 color 落到该形态真正可见的通道。
    body 只按顶层块顺序插分隔线；与 CellGroup 的组合只靠继承的通用 CSS 变量。 */
export function Card({
  cover,
  footer,
  children,
  variant,
  radius,
  size,
  footerDivider,
  color,
  onClick,
  disabled,
  loading,
  loadingContent,
  className,
}: CardProps) {
  const hasCover = filled(cover)
  const hasFooter = filled(footer)
  const body = loading === true && filled(loadingContent) ? loadingContent : children
  const state = resolveCardState({
    variant, radius, size, footerDivider, color,
    hasFooter, onClick, disabled, loading, className,
  })

  /* 数组与 Fragment 摊平成块序列；不下钻组件内部，一个顶层节点就是一块。 */
  const flatten = (nodes: ReactNode[]): ReactNode[] => {
    const out: ReactNode[] = []
    Children.toArray(nodes).forEach((node) => {
      if (isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment) {
        out.push(...flatten([node.props.children]))
      } else {
        out.push(node)
      }
    })
    return out
  }
  const bodyNodes: ReactNode[] = []
  flatten([body]).forEach((node, index) => {
    if (index > 0) bodyNodes.push(<View key={`divider-${index}`} className="mptk-card__divider" />)
    if (typeof node === 'string' || typeof node === 'number') {
      bodyNodes.push(<View key={`content-${index}`} className="mptk-card__content">{node}</View>)
    } else {
      bodyNodes.push(node)
    }
  })

  return (
    <View
      className={state.className}
      hoverClass={state.hoverClassName}
      hoverStayTime={PRESS_STAY_TIME}
      style={state.inlineStyle}
      onClick={state.clickable ? onClick : undefined}
    >
      {hasCover ? <View className="mptk-card__cover">{cover}</View> : null}
      <View className="mptk-card__body">{bodyNodes}</View>
      {hasFooter ? <View className="mptk-card__footer">{footer}</View> : null}
    </View>
  )
}
