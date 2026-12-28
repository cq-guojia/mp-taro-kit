import { useContext } from 'react'
import { Text as TaroText, type TextProps as TaroTextProps } from '@tarojs/components'
import { InlineTextContext } from './inline-context.js'

/** 字号/行高成对档位，与 `kit.config.mjs` 的 `foundation.typography` 一一对应；不传则继承所在文字。 */
export type TextSize = '4xs' | '3xs' | '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'nav'

export interface TextProps extends TaroTextProps {
  size?: TextSize
}

/**
 * 文本容器：渲染原生 `text` 承载多段直接文本与嵌套 `Text`，长文自然换行与内联点击。
 * 根 `Text` 补 `display: block`（Skyline 合法、WebView 原生 `text` 是 inline），使 `text-align` /
 * `margin` / `height` 等块级样式两端一致；嵌套 `Text` 与 `Span` 内的 `Text` 经 context 保持内联。
 * `size` 走内联成对变量（同 `Icon` 的 `size` 口径），不依赖组件级 CSS 文件，避免打包链漏提样式。
 */
export function Text({ size, className, style, children, ...rest }: TextProps) {
  const inline = useContext(InlineTextContext)
  const fontSize = size === undefined ? undefined : `var(--mptk-font-${size})`
  const lineHeight = size === undefined ? undefined : `var(--mptk-line-${size})`
  const base = `${inline ? '' : 'display: block; '}${fontSize === undefined ? '' : `font-size: ${fontSize}; line-height: ${lineHeight}; `}`
  const mergedStyle = base === ''
    ? style
    : typeof style === 'string'
      ? `${base}${style}`
      : {
          ...(inline ? {} : { display: 'block' }),
          ...(fontSize === undefined ? {} : { fontSize, lineHeight }),
          ...style,
        }
  return (
    <TaroText {...rest} className={className} style={mergedStyle}>
      <InlineTextContext.Provider value={true}>{children}</InlineTextContext.Provider>
    </TaroText>
  )
}
