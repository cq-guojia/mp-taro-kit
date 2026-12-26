import { cssLength, designLengthValue, pxString, resolveLengthPx } from './css-length.js'

export { cssLength }

/**
 * 四向有符号偏移：数字按 750 设计稿口径（小程序输出 rpx、多端按 Taro pxTransform），
 * 字符串按 CSS 长度原样透传；同一轴同时给两边时取先者（top 胜 bottom、left 胜 right）。
 *
 * 图片头与关闭按钮共用这个类型，但各有一套位移写法：
 * - 图片头用 position:relative + 定位属性承载位移，不碰 transform（关闭叉外置档要用它）；
 * - 关闭按钮的档位基线、偏移换算与 transform 全在 CSS；本文件只把调用方给的四向值
 *   经 cssLength 转换后写成行内 CSS 变量 --mptk-popup-close-shift-*，零默认值由公共档位类提供。
 */

export interface EdgeOffset {
  top?: number | string
  right?: number | string
  bottom?: number | string
  left?: number | string
}

/** 取 750 设计稿数值（number、'Nrpx'、'Npx' 均折算）；%、vh、var() 等无法在 JS 折算，返回 null。 */
export function pxLength(value: number | string | undefined): number | null {
  return designLengthValue(value)
}

/**
 * 图片头的相对位移。纵向只写 top（bottom 永远不写），因为 relative 同时写 top/bottom 时 CSS 只认 top，
 * 而 bottom 的「外伸」要靠 header 收窄来体现（见 resolveImageHeaderHeight），写进 CSS 会双重计算。
 * top 未给时纵向不位移（不再回落到 bottom）；横向同一轴取左为先（CSS 规则）。
 */
export function resolveImageShift(offset: EdgeOffset | undefined): EdgeOffset {
  if (offset === undefined) return {}
  const top = cssLength(offset.top)
  const right = cssLength(offset.right)
  const left = cssLength(offset.left)
  return {
    ...(top !== undefined ? { top } : null),
    ...(left !== undefined ? { left } : right !== undefined ? { right } : null),
  }
}

/** 垂直外伸是否启用：top / bottom 至少一个是可静态折算的数值（750 稿 number、'Nrpx'、'Npx'）。 */
export function needsImageInset(offset: EdgeOffset | undefined): boolean {
  if (offset === undefined) return false
  return designLengthValue(offset.top) !== null || designLengthValue(offset.bottom) !== null
}

export interface ResolveImageHeaderHeightOptions {
  /**
   * 传入宽度 `realWidth` 的单位：
   * - `'design'`（默认）：750 设计稿宽度（如 seededWidth = 640），全按设计稿口径计算，输出走 `cssLength`（rpx）；
   * - `'px'`：运行时测量宽度（如 boundingClientRect 返回值），全部统一折算到逻辑 px 计算并输出 `'Npx'`。
   */
  widthUnit?: 'design' | 'px'
}

/**
 * 图片头需要收窄到的显式高度 = 图片真实显示高 + top + bottom（向下 clamp 到 0）。
 * 只有字符串偏移（%、vh、var）时返回 undefined（退回图片自然撑高）；width / ratio 任一缺失也算不出。
 * 注意 bottom 在这里参与运算，但不写进 CSS 位移——这正是"上下同时外伸"的关键分工。
 */
export function resolveImageHeaderHeight(
  offset: EdgeOffset | undefined,
  realWidth: number | null,
  ratio: number | null,
  options?: ResolveImageHeaderHeightOptions,
): string | undefined {
  if (!needsImageInset(offset) || realWidth === null || ratio === null || ratio <= 0) return undefined
  const widthUnit = options?.widthUnit ?? 'design'
  const imageHeight = realWidth / ratio
  if (widthUnit === 'px') {
    const topPx = resolveLengthPx(offset?.top) ?? 0
    const bottomPx = resolveLengthPx(offset?.bottom) ?? 0
    return pxString(Math.max(imageHeight + topPx + bottomPx, 0))
  }
  const topDesign = designLengthValue(offset?.top) ?? 0
  const bottomDesign = designLengthValue(offset?.bottom) ?? 0
  return cssLength(Math.max(imageHeight + topDesign + bottomDesign, 0))
}
