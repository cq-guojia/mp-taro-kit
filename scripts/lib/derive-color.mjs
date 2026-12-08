/**
 * 构建期颜色派生：只做「算一次、写死成字面量」的事。
 *
 * CSS 里算不了对比度（WXSS 没有 color-contrast()，运行时 color-mix 也不支持），
 * 所以凡是依赖对比度的字色都必须在生成阶段算好，产物里是 #rrggbb 字面量。
 * 这里的公式与 src/ui/actions/color-roles.ts 同源（WCAG 2.x 相对亮度），
 * 只是不依赖运行时配置对象——生成器要能独立跑。
 */

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const RGB_RE = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i

/** 解析 #rgb / #rrggbb / rgb() / rgba()；其他写法（var()、渐变色、色名）返回 undefined。 */
export function channelsOf(color) {
  if (typeof color !== 'string') return undefined
  const text = color.trim()
  const hex = HEX.exec(text)
  if (hex !== null) {
    const body = text.slice(1)
    const full = body.length === 3 ? body.split('').map((char) => char + char).join('') : body
    return [
      Number.parseInt(full.slice(0, 2), 16),
      Number.parseInt(full.slice(2, 4), 16),
      Number.parseInt(full.slice(4, 6), 16),
    ]
  }
  const rgb = RGB_RE.exec(text)
  if (rgb === null) return undefined
  const channels = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  // 带 alpha 的实底按「叠在页面上」算不准，直接拒绝，让作者改写成不透明色。
  if (rgb[4] !== undefined) return undefined
  if (channels.some((value) => value > 255)) return undefined
  return channels
}

/** WCAG 相对亮度。 */
export function relativeLuminance([r, g, b]) {
  const linear = (value) => {
    const unit = value / 255
    return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG 对比度（较亮 / 较暗）。 */
export function contrastRatio(a, b) {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** 打印 alpha：既有产物写 `.08` 不写 `0.08`，这里保持同一格式，避免无意义的全文 diff。 */
function alphaText(alpha) {
  return String(alpha).replace(/^0\./, '.')
}

/** 断言 0 < alpha ≤ 1 的数值参数。 */
function unitOf(value, what) {
  if (typeof value !== 'number' || !(value > 0) || value > 1) {
    throw new Error(`${what} 必须是 0–1 之间的数值，收到 ${String(value)}`)
  }
  return value
}

/**
 * 浅色档：主色 + 固定透明度。明档 8%、暗档 12% 是既有设计取值，
 * 由调用方在配置里写明，代码不藏默认值。
 */
export function softOver(solid, alpha) {
  const rgb = channelsOf(solid)
  if (rgb === undefined) throw new Error(`派生浅色档失败：底色 ${solid} 不是可解析的不透明色`)
  return `rgba(${rgb.join(', ')}, ${alphaText(unitOf(alpha, '浅色档透明度'))})`
}

/**
 * 悬停 / 按下档：在 sRGB 里朝黑或朝白插值一档，色相与彩度关系保持不变。
 * 明档压暗、暗档提亮，两档比例由配置给出——WXSS 没有 color-mix，只能在构建期算死。
 */
export function mixColor(solid, toward, amount) {
  const rgb = channelsOf(solid)
  if (rgb === undefined) throw new Error(`派生混合色失败：底色 ${solid} 不是可解析的不透明色`)
  const target = channelsOf(toward)
  if (target === undefined) throw new Error(`派生混合色失败：目标色 ${toward} 不是可解析的不透明色`)
  const ratio = unitOf(amount, '混合比例')
  const hex = rgb
    .map((value, index) => Math.round(value + (target[index] - value) * ratio).toString(16).padStart(2, '0'))
    .join('')
  return `#${hex}`
}

/** 长度按倍数缩放：px 取整（尺寸必须是整数像素），其余保留两位小数。 */
export function scaleLength(source, times) {
  if (typeof times !== 'number' || !(times > 0)) {
    throw new Error(`派生尺寸失败：倍数必须是正数，收到 ${String(times)}`)
  }
  const hit = /^(-?\d+(?:\.\d+)?)(px)?$/.exec(String(source).trim())
  if (hit === null) throw new Error(`派生尺寸失败：${source} 不是可缩放的数值长度`)
  const value = Number(hit[1]) * times
  if (hit[2] === 'px') return `${Math.round(value)}px`
  return String(Math.round(value * 100) / 100)
}

/**
 * 实心底上的字色：按品牌意图依次试固定深墨、纯白、纯黑，取第一个达到阈值的候选。
 * 中间调品牌色只有纯黑能达 AA，不能因为前两候选不足就构建失败或运行时回退到别的色相 token。
 */
export function onSolidInk(solid, { ink, paper = '#ffffff', minContrast }) {
  const bg = channelsOf(solid)
  if (bg === undefined) throw new Error(`派生字色失败：底色 ${solid} 不是可解析的不透明色`)
  const deep = channelsOf(ink)
  if (deep === undefined) throw new Error(`派生字色失败：深字色 ${ink} 不是可解析的色值`)
  const light = channelsOf(paper)
  // 阈值容差 0.01：对比度报告保留两位小数，4.497 对外就是 4.50，按严格小于拦下只会逼人改品牌色。
  const candidates = [
    { value: ink, rgb: deep, ratio: contrastRatio(bg, deep) },
    { value: paper, rgb: light, ratio: contrastRatio(bg, light) },
    { value: '#000000', rgb: [0, 0, 0], ratio: contrastRatio(bg, [0, 0, 0]) },
  ]
  const passing = candidates.find((candidate) => candidate.ratio >= minContrast - 0.01)
  if (passing === undefined) {
    throw new Error(`派生字色失败：${solid} 上所有中性候选都低于 ${minContrast}:1`)
  }
  return passing.value
}
