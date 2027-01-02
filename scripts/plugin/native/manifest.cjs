// 原生运动原语清单：Taro 模板注册、按需 emit 与 React 薄包装共用唯一真源。
// 只描述通用手势/运动能力，不含任何具体业务语义。
'use strict'

const NATIVE_DIR = 'mptk-native'
const SHARED_CORE = 'shared/motion-core.js'
const BASE_ATTRS = ['class', 'style']

const SCROLL_PROPS = [
  'scroll-y', 'bounces', 'show-scrollbar', 'lower-threshold',
  'overscroll-top-max', 'overscroll-bottom-max', 'soft-max', 'damping',
  'snap-points', 'active-snap', 'snap-duration', 'thresholds', 'progress-max',
  'scroll-to-top-token', 'scroll-duration', 'enable-back-to-top', 'disabled', 'backdrop-interactive', 'backdrop-background',
  'backdrop-background-size', 'backdrop-fallback-color',
  'header-offset-mode', 'header-height', 'header-collapsed', 'snap-easing',
  'header-overlay', 'header-fade-enabled', 'header-fade-start', 'header-fade-end',
  'header-fade-mode', 'header-bg-color', 'header-border-color', 'scroll-mode',
]
const SCROLL_EVENTS = ['onMove', 'onThreshold', 'onSettle', 'onScroll', 'onReachbottom', 'onViewport', 'onHeaderstatechange', 'onHeadertap']
const SCROLL_SLOTS = ['backdrop', 'leading', 'overlay', 'header', 'header-base', 'header-scrolled']

function scrollComponent(name, tag) {
  return { name, tag, props: SCROLL_PROPS, events: SCROLL_EVENTS, slots: SCROLL_SLOTS }
}

const COMPONENTS = [
  {
    name: 'motion-track',
    tag: 'mptk-motion-track',
    props: [
      'axis', 'min', 'max', 'damping', 'snap-points', 'active-snap', 'thresholds', 'disabled',
    ],
    events: ['onMove', 'onThreshold', 'onSettle'],
    slots: [],
  },
  scrollComponent('motion-scroll', 'mptk-motion-scroll'),
  // custom 模式的 worklet / 非 worklet 外壳：首帧即定结构，杜绝挂载后切分支重建含 <slot /> 的 scroll-view。
  scrollComponent('motion-scroll-custom', 'mptk-motion-scroll-custom'),
  scrollComponent('motion-scroll-custom-fallback', 'mptk-motion-scroll-custom-fallback'),
  {
    name: 'motion-scale',
    tag: 'mptk-motion-scale',
    props: ['min-scale', 'max-scale', 'double-tap-scale', 'disabled'],
    events: ['onScale', 'onSettle'],
    slots: [],
  },
  {
    name: 'motion-press',
    tag: 'mptk-motion-press',
    props: ['press-scale', 'long-press-ms', 'enable-double-tap', 'enable-force', 'disabled'],
    events: ['onPress', 'onDoublepress', 'onLongpress', 'onForcepress'],
    slots: [],
  },
]

/** 给 Taro componentConfig.thirdPartyComponents 用的属性集合：class/style + kebab 属性 + 单字驼峰事件。 */
function attrsOf(component) {
  return new Set([...BASE_ATTRS, ...component.props, ...component.events])
}

/** 由 JS chunk 源码判断引用了哪些原生标签（精确词边界匹配，防止前缀标签误命中扩展标签）。 */
function usedComponents(code) {
  if (typeof code !== 'string' || code === '') return []
  return COMPONENTS.filter((component) => {
    const escaped = component.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(code)
  })
}

/* ------------------------------------------------------------------ *
 * 原生模板发射阶段只做安全处理：JS / WXSS 剥注释，WXML 剥注释，
 * 不改空白与换行、不重排语句、不拼分号，保证 ASI / 正则 / 模板串 / 'worklet' 指令
 * 语义逐字保留；体积交给宿主构建链统一压缩。
 * ------------------------------------------------------------------ */

/** 可跟正则字面量的关键字（前一个词是它们时，'/' 是正则开头而不是除号）。 */
const REGEX_KEYWORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw',
  'case', 'do', 'else', 'yield', 'await',
])

/** 取输出尾部最近的非空白字符与紧邻标识符，用于判定 '/' 是否为正则开头。 */
function trailingContext(text) {
  let i = text.length - 1
  while (i >= 0 && /\s/.test(text[i])) i -= 1
  const ch = i >= 0 ? text[i] : ''
  let word = ''
  if (/[A-Za-z_$0-9]/.test(ch)) {
    let j = i
    while (j >= 0 && /[A-Za-z_$0-9]/.test(text[j])) j -= 1
    word = text.slice(j + 1, i + 1)
  }
  return { ch, word }
}

/**
 * JS 安全处理：只剥注释，代码、空白、换行、字符串、模板串、正则原文一字不动。
 * 逐字符判别 code / tpl 态，模板串 ${} 插值切回 code 态并在配对 } 弹回；注释替换为空格或换行占位，
 * 保证前后 token 不被拼接、原有换行边界不变。
 */
function minifyNativeJs(code) {
  let out = ''
  let i = 0
  const n = code.length
  const modes = ['code']
  const braces = [0]
  while (i < n) {
    const mode = modes[modes.length - 1]
    const ch = code[i]
    const nx = i + 1 < n ? code[i + 1] : ''
    if (mode === 'tpl') {
      if (ch === '\\') {
        out += ch + (i + 1 < n ? code[i + 1] : '')
        i += 2
        continue
      }
      if (ch === '`') {
        modes.pop()
        out += ch
        i += 1
        continue
      }
      if (ch === '$' && nx === '{') {
        modes.push('code')
        braces.push(0)
        out += '${'
        i += 2
        continue
      }
      out += ch
      i += 1
      continue
    }
    if (ch === '/' && nx === '/') {
      while (i < n && code[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && nx === '*') {
      i += 2
      const bodyStart = i
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i += 1
      out += code.slice(bodyStart, i).includes('\n') ? '\n' : ' '
      i += 2
      continue
    }
    if (ch === '"' || ch === "'") {
      out += ch
      i += 1
      while (i < n) {
        const c = code[i]
        out += c
        i += 1
        if (c === '\\') {
          out += i < n ? code[i] : ''
          i += 1
          continue
        }
        if (c === ch) break
      }
      continue
    }
    if (ch === '`') {
      out += ch
      modes.push('tpl')
      i += 1
      continue
    }
    if (ch === '{') {
      braces[braces.length - 1] += 1
      out += ch
      i += 1
      continue
    }
    if (ch === '}') {
      if (braces[braces.length - 1] === 0 && modes.length > 1) {
        modes.pop()
        braces.pop()
      } else {
        braces[braces.length - 1] -= 1
      }
      out += ch
      i += 1
      continue
    }
    if (ch === '/' && nx !== '/' && nx !== '*') {
      const { ch: prev, word } = trailingContext(out)
      const isRegex = prev === '' || '([,=:[!&|?{};+*%~^<>-'.includes(prev) || REGEX_KEYWORDS.has(word)
      if (isRegex) {
        out += '/'
        i += 1
        let inClass = false
        while (i < n) {
          const c = code[i]
          out += c
          i += 1
          if (c === '\\') {
            out += i < n ? code[i] : ''
            i += 1
            continue
          }
          if (c === '[') inClass = true
          else if (c === ']') inClass = false
          else if (c === '/' && !inClass) break
          else if (c === '\n') break
        }
        while (i < n && /[a-z]/i.test(code[i])) {
          out += code[i]
          i += 1
        }
        continue
      }
    }
    out += ch
    i += 1
  }
  return out.trim()
}

/** WXSS 安全处理：只剥注释、折叠引号串外的空白为单空格，不动标点与结构。 */
function minifyNativeCss(code) {
  let out = ''
  let i = 0
  const n = code.length
  while (i < n) {
    const ch = code[i]
    const nx = i + 1 < n ? code[i + 1] : ''
    if (ch === '/' && nx === '*') {
      i += 2
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i += 1
      i += 2
      if (!out.endsWith(' ')) out += ' '
      continue
    }
    if (ch === '"' || ch === "'") {
      out += ch
      i += 1
      while (i < n) {
        const c = code[i]
        out += c
        i += 1
        if (c === '\\') {
          out += i < n ? code[i] : ''
          i += 1
          continue
        }
        if (c === ch) break
      }
      continue
    }
    if (/\s/.test(ch)) {
      while (i < n && /\s/.test(code[i])) i += 1
      if (!out.endsWith(' ')) out += ' '
      continue
    }
    out += ch
    i += 1
  }
  return out.trim()
}

/** WXML 安全处理：只剥注释，其余字符与空白保持原样。 */
function minifyNativeWxml(code) {
  return code.replace(/<!--[\s\S]*?-->/g, '')
}

/** 按扩展名分派的压缩入口：ext 取 'index.js' / 'index.wxss' / 'index.wxml' / 'index.json' / '.js' / '.wxss' 等。 */
function minifyNativeSource(source, ext) {
  if (typeof source !== 'string') return source
  const name = String(ext)
  if (name.endsWith('.js')) return minifyNativeJs(source)
  if (name.endsWith('.wxss')) return minifyNativeCss(source)
  if (name.endsWith('.wxml')) return minifyNativeWxml(source)
  if (name.endsWith('.json')) return `${JSON.stringify(JSON.parse(source))}\n`
  return source
}

module.exports = {
  NATIVE_DIR,
  SHARED_CORE,
  BASE_ATTRS,
  COMPONENTS,
  attrsOf,
  usedComponents,
  minifyNativeJs,
  minifyNativeCss,
  minifyNativeWxml,
  minifyNativeSource,
}
