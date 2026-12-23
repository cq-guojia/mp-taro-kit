// 长度单位换算的唯一真源：库内按 750 稿书写 px（1px 对应 1rpx），谁需要 rpx 都从这里取。
//
// 为什么不能指望 Taro 的 pxtransform：
//   1. 插件在 generateBundle 阶段才把主题层拼进 app-origin，那时 PostCSS 已经跑完了，
//      750 稿 px 会按物理像素渲染，整站字号间距翻倍；
//   2. H5 的 pxtransform 直接把 node_modules 排除在外（@tarojs/vite-runner/dist/postcss/postcss.h5.js
//      的 getPostcssExclude 命中 isNodeModule），dist 里的 px 原样进浏览器——这正是 H5 能用的原因，
//      也说明「全量改 rpx」会把 H5 打断（浏览器不认 rpx）。
// 所以换算只做在构建期，且只做在「不经过 pxtransform」的产物上（插件注入的主题层）。
// 受保护片段一律不碰：注释、引号串、url(...)——data:image 里的 px 是图内尺寸，不是设计稿长度。

const PX_UNIT = /(-?(?:\d*\.\d+|\d+))px\b/g

/** 数字前紧挨标识符字符时是类名 / 属性名 / 自定义属性名的一部分，不是 CSS 长度。 */
function isPxUnitAt(code, match) {
  const before = code[match.index - 1]
  return before === undefined || !/[\w-]/.test(before)
}

/**
 * 逐段扫描 CSS：注释、引号串、url(...) 原样保留，其余文本交给 visit 处理。
 * 只有替换发生在「代码段」里，才不会把注释里的示例或资源 URL 换成 rpx。
 */
function mapOutsideLiterals(css, visit) {
  let out = ''
  let code = ''
  let index = 0
  const flush = () => {
    if (code !== '') {
      out += visit(code)
      code = ''
    }
  }
  while (index < css.length) {
    const ch = css[index]
    if (ch === '/' && css[index + 1] === '*') {
      flush()
      const end = css.indexOf('*/', index + 2)
      const stop = end === -1 ? css.length : end + 2
      out += css.slice(index, stop)
      index = stop
      continue
    }
    if (ch === '"' || ch === "'") {
      flush()
      let cursor = index + 1
      while (cursor < css.length) {
        if (css[cursor] === '\\') {
          cursor += 2
          continue
        }
        if (css[cursor] === ch) {
          cursor += 1
          break
        }
        cursor += 1
      }
      out += css.slice(index, cursor)
      index = cursor
      continue
    }
    if ((ch === 'u' || ch === 'U') && /^url\(/i.test(css.slice(index, index + 4)) && !/[\w-]/.test(css[index - 1] ?? '')) {
      flush()
      let cursor = index + 4
      let depth = 1
      let quote = ''
      while (cursor < css.length && depth > 0) {
        const inner = css[cursor]
        if (inner === '\\') {
          cursor += 2
          continue
        }
        if (quote !== '') {
          if (inner === quote) quote = ''
          cursor += 1
          continue
        }
        if (inner === '"' || inner === "'") {
          quote = inner
          cursor += 1
          continue
        }
        if (inner === '(') depth += 1
        else if (inner === ')') depth -= 1
        cursor += 1
      }
      out += css.slice(index, cursor)
      index = cursor
      continue
    }
    code += ch
    index += 1
  }
  flush()
  return out
}

/** 750 稿 px → rpx，1:1。幂等：已经是 rpx 的文本再过一遍不变。 */
export function pxToRpx(css) {
  return mapOutsideLiterals(css, (code) => code.replace(PX_UNIT, (whole, number, offset, source) => {
    const before = source[offset - 1]
    return before === undefined || !/[\w-]/.test(before) ? `${number}rpx` : whole
  }))
}

/** 残留的小写 px 单位（不含 PX / Px 这类显式不换算的逃逸写法），用于构建期守卫。 */
export function findPxUnits(css) {
  const hits = []
  mapOutsideLiterals(css, (code) => {
    for (const match of code.matchAll(PX_UNIT)) {
      if (isPxUnitAt(code, match)) hits.push(match[0])
    }
    return code
  })
  return hits
}
