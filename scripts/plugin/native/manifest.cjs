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
 * 原生模板发射阶段压缩：产物不经 Terser（要保留 'worklet' 指令），
 * 这里在 emit 时做保守去注释与去空白，语义逐字保留。
 * ------------------------------------------------------------------ */

/** 可跟正则字面量的关键字（前一个词是它们时，'/' 是正则开头而不是除号）。 */
const REGEX_KEYWORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw',
  'case', 'do', 'else', 'yield', 'await',
])

const CONTROL_KEYWORDS = new Set(['if', 'while', 'for', 'switch', 'catch', 'with'])
// 裸 return / throw / break 等后换行必须补分号，否则下一行语句会被吞成返回值。
const TERMINATOR_KEYWORDS = new Set(['return', 'throw', 'yield', 'await', 'break', 'continue', 'debugger'])
const CONTINUATION_KEYWORDS = new Set([
  'case', 'else', 'do', 'typeof', 'void', 'delete', 'new', 'in', 'of', 'instanceof',
])
// 右花括号后紧跟这些关键字时绝不能插分号，否则 try{...};catch / if{...};else 直接语法错误。
const NEXT_CONTINUATION_KEYWORDS = new Set(['catch', 'finally', 'else'])

/**
 * JS 保守压缩：剥注释、折叠代码态空白/缩进/换行（ASI 安全），保留字符串、模板串与正则字面量原文。
 * 逐字符判别 code / tpl 态：模板串 ${} 插值压回 code 态，配对 } 弹回 tpl 态；
 * 换行折叠时按 ASI 规则在语句边界补分号，控制语句括号与 try/catch/finally/else 边界不补；'worklet' 指令原样保留。
 */
function minifyNativeJs(code) {
  let out = ''
  let i = 0
  const n = code.length
  // 代码态待输出的空白（含换行标记），遇到下一个有意义字符时按上下文折叠。
  let pending = ''
  // 控制语句 if/while/for/... 的右括号紧随换行时，不得按 ASI 补分号。
  let suppressSemi = false
  const parenControl = []
  const modes = ['code']
  const braces = [0]
  const lastWord = () => /([A-Za-z_$][\w$]*)$/.exec(out)?.[1] ?? ''
  const nextWordAt = (idx) => /^([A-Za-z_$][\w$]*)/.exec(code.slice(idx))?.[1] ?? ''
  const emit = (ch) => {
    if (pending) {
      const newline = pending.includes('\n')
      pending = ''
      const prev = out[out.length - 1] ?? ''
      if (prev) {
        const word = lastWord()
        const beforeContinuation = prev === '}' && NEXT_CONTINUATION_KEYWORDS.has(nextWordAt(i))
        if (
          newline && !suppressSemi && !beforeContinuation
          && (TERMINATOR_KEYWORDS.has(word)
            || (!CONTINUATION_KEYWORDS.has(word)
              && /[A-Za-z0-9_$)\]}'"`]/.test(prev) && /[A-Za-z0-9_$'"`([{!~+\-/]/.test(ch)))
        ) {
          out += ';'
        } else if (
          (/[A-Za-z0-9_$'"`]/.test(prev) && /[A-Za-z0-9_$]/.test(ch))
          || (prev === '}' && /[A-Za-z0-9_$]/.test(ch))
          || (prev === '+' && ch === '+')
          || (prev === '-' && ch === '-')
          || (prev === '/' && (ch === '/' || ch === '*'))
        ) {
          out += ' '
        }
      }
    }
    out += ch
    suppressSemi = false
  }
  while (i < n) {
    const mode = modes[modes.length - 1]
    const ch = code[i]
    const nx = i + 1 < n ? code[i + 1] : ''
    if (mode === 'tpl') {
      if (ch === '\\') {
        out += ch + nx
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
      pending += code.slice(bodyStart, i).includes('\n') ? '\n' : ' '
      i += 2
      continue
    }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      pending += ch === '\n' ? '\n' : ' '
      i += 1
      continue
    }
    if (ch === '"' || ch === "'") {
      emit(ch)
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
      emit(ch)
      modes.push('tpl')
      i += 1
      continue
    }
    if (ch === '(') {
      parenControl.push(CONTROL_KEYWORDS.has(lastWord()))
      emit(ch)
      i += 1
      continue
    }
    if (ch === ')') {
      const isControl = parenControl.pop() === true
      emit(ch)
      if (isControl) suppressSemi = true
      i += 1
      continue
    }
    if (ch === '{') {
      braces[braces.length - 1] += 1
      emit(ch)
      i += 1
      continue
    }
    if (ch === '}') {
      if (braces[braces.length - 1] === 0 && modes.length > 1) {
        modes.pop()
        braces.pop()
        emit(ch)
        i += 1
        continue
      }
      braces[braces.length - 1] -= 1
      emit(ch)
      i += 1
      continue
    }
    if (ch === '/' && nx !== '/' && nx !== '*') {
      const prevWord = /([A-Za-z_$][\w$]*)$/.exec(out)?.[1] ?? ''
      const prev = out[out.length - 1] ?? ''
      const afterKeyword = prev === '' || '([,=:[!&|?{};+*%~^<>-'.includes(prev)
        || REGEX_KEYWORDS.has(prevWord)
      if (afterKeyword) {
        // 正则字面量：整体拷贝，内部不剥注释
        emit('/')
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
    emit(ch)
    i += 1
  }
  return out.trim()
}

/** WXSS 保守压缩：去注释、折叠空白、去选择器与声明间冗余空隙。 */
function minifyNativeCss(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>])\s*/g, '$1')
    .trim()
}

/** WXML 保守压缩：去注释、逐行 trim 后以单空格拼接（跨行属性间需要分隔）。 */
function minifyNativeWxml(code) {
  return code
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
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
