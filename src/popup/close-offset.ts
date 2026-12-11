import { cssLength } from '../utils/edge-offset.js'
import type { EdgeOffset } from '../utils/edge-offset.js'

/**
 * 关闭按钮偏移：只把调用方给的四向值原样交给 CSS，零默认值写在公共档位类里。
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
