import { View } from '@tarojs/components'
import type { CSSProperties } from 'react'
import { cssLength } from '../utils/css-length.js'

export interface CloseGlyphProps {
  /**
   * 边长，默认 `1em` —— 与所在文字（或按钮图标位）同尺寸，换字号档自动跟上。
   * 数字按 750 设计稿口径转换（小程序 rpx，多端按 Taro pxTransform）；字符串原样使用。
   */
  size?: number | string
  /** 追加 class，只允许补布局，不许覆盖外观。 */
  className?: string
}

/**
 * 自绘关闭叉：字体图标的叉字形墨迹相对行盒偏上，且各端基线算法不同而无法用固定位移根治。
 * 这里用两条绝对居中的纯 CSS 细条旋转 ±45° 绘制 —— 避开 Skyline 对 SVG mask-image 的
 * 1px 方框渗边缺陷，几何中心就是盒中心，跨端绝对居中且颜色严格继承 currentColor。
 */
export function CloseGlyph({ size, className }: CloseGlyphProps) {
  const side = size ?? '1em'
  const length = cssLength(side)
  const box: CSSProperties = { width: length, height: length }
  const names = ['mptk-close-glyph', className].filter(Boolean).join(' ')
  return (
    <View className={names} style={box}>
      <View className="mptk-close-glyph__bar mptk-close-glyph__bar--a" />
      <View className="mptk-close-glyph__bar mptk-close-glyph__bar--b" />
    </View>
  )
}
