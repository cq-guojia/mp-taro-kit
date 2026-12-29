import type { ComponentProps } from 'react'
import { Span as TaroSpan, View } from '@tarojs/components'
import { InlineTextContext } from './inline-context.js'
import { resolveRenderer } from '../utils/renderer.js'

/**
 * 双端共用的内联混排属性：Taro `Span` 与 `View` 的触摸事件类型不同，
 * 契约取两者共同支持的属性集（容器、样式、显隐与点击）。
 */
export type SpanProps = Pick<
  ComponentProps<typeof TaroSpan>,
  'id' | 'className' | 'style' | 'children' | 'hidden' | 'onClick'
>

/**
 * 内联混排容器：承载 `text` 与 `image` / `navigator` 混排。
 * Skyline 有原生 `span`；WebView 没有，改用 `display: inline` 的 `view`，两端同一 API 与结构语义。
 * 渲染后端统一走 `resolveRenderer()`，与 `KitPage` 等处共享同一判定真源，非 weapp 环境回落 WebView。
 * WebView 的 `display: inline` 内联下发，不向 Skyline 输出它不支持的 `inline` 声明。
 */
export function Span({ className, style, children, ...rest }: SpanProps) {
  const skyline = resolveRenderer() === 'skyline'
  const webviewStyle = typeof style === 'string' ? `display: inline; ${style}` : { display: 'inline', ...style }
  const content = <InlineTextContext.Provider value={true}>{children}</InlineTextContext.Provider>
  return skyline
    ? <TaroSpan {...rest} className={className} style={style}>{content}</TaroSpan>
    : <View {...rest} className={className} style={webviewStyle}>{content}</View>
}
