// 图标 CSS 归一化的纯函数：内置与宿主自定义库共用，不联网、不落盘。

// 平台产物给基础类写死 font-size: 16px，会盖住宿主设置的图标尺寸。
// 图标是字体，应继承所在文字的字号；需要放大时由宿主/组件用 --mptk-font-* 档位显式决定。
function stripBaseFontSize(css) {
  return css.replace(/(\.[\w-]+\s*\{)([^}]*)(\})/g, (rule, open, declarations, close) => {
    if (!declarations.includes('font-family')) return rule
    return open + declarations.replace(/\s*font-size:\s*[^;]+(?:;|$)/g, '') + close
  })
}

// 平台产物给基础类写了 font-smoothing，Skyline 不支持这两个属性，原样搬过来就是控制台噪声。
function stripFontSmoothing(css) {
  return css.replace(/\s*(?:-webkit-font-smoothing|-moz-osx-font-smoothing)\s*:\s*[^;]+(?:;|$)/g, '')
}

// 平台产物用单冒号 :before/:after，Skyline 会提示应写双冒号。解析仍按平台原文，
// 只在写出的 CSS 上规范化，避免 ::before 被二次替换成 :::before。
function normalizePseudoSelectors(css) {
  return css.replace(/(?<!:):(before|after)\b/g, '::$1')
}

/** 平台/宿主 CSS → 可直接写出的样式；基础类固定字号剥不掉就拒绝，不静默覆盖宿主尺寸。 */
export function normalizeIconCss(pack, text) {
  const body = normalizePseudoSelectors(stripFontSmoothing(stripBaseFontSize(
    text.replace(/url\('\/\//g, "url('https://").replace(/url\("\/\//g, 'url("https://'),
  )))
  if (/\.[\w-]+\s*\{[^}]*font-family[^}]*font-size/.test(body)) {
    throw new Error(`[icons] ${pack.id} 基础类仍带 font-size，拒绝写出：它会覆盖宿主的图标字号`)
  }
  return body
}
