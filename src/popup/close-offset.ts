import { cssLength } from '../utils/css-length.js'
import type { EdgeOffset } from '../utils/edge-offset.js'

/**
 * 关闭按钮偏移：数字按 750 设计稿口径转换（小程序输出 rpx、多端按 Taro pxTransform），
 * 字符串原样透传，零默认值写在公共档位类里。
 * 档位自己用 calc(基线 + 正向 - 反向) 算最终定位，JS 不判断哪条边生效、不拼 calc、不碰 transform。
 */
export function closeOffsetVars(offset: EdgeOffset | undefined): Record<string, string> {
  return {
    '--mptk-popup-close-shift-top': cssLength(offset?.top) ?? '0px',
    '--mptk-popup-close-shift-right': cssLength(offset?.right) ?? '0px',
    '--mptk-popup-close-shift-bottom': cssLength(offset?.bottom) ?? '0px',
    '--mptk-popup-close-shift-left': cssLength(offset?.left) ?? '0px',
  }
}
