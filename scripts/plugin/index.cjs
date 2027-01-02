// Taro 4 构建插件（CJS 真源）：统一配置生成挂在编译链内部，消费方日常零操作。
// 入口须能被 @tarojs/service 的 require(fPath) 直接加载；dist/plugin/index.mjs 由 build 生成包装。
//
// 新模式：宿主三件套不落消费方 src——runtime 配置走虚拟模块，主题覆盖层追加进 app-origin 样式层，
// theme.json 由 generateBundle emit。app.wxss 保持 Taro 原生纯 @import 入口：Skyline 只认文件头的 @import。
// CLI --print 以 stdout 输出内存 JSON，插件同步取用（CJS 无法同步 require ESM 生成器，spawnSync 是原生同步路径）。
const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { NATIVE_DIR, SHARED_CORE, COMPONENTS, attrsOf, usedComponents, minifyNativeSource } = require('./native/manifest.cjs')

const PLUGIN_NAME = 'mptk-kit-config'
const VIRTUAL_ID = 'mp-taro-kit/config/generated'
const RESOLVED_ID = `\0${VIRTUAL_ID}`
const ICON_HOST_VIRTUAL_ID = 'mp-taro-kit/icon/host-packs'
const ICON_HOST_RESOLVED_ID = `\0${ICON_HOST_VIRTUAL_ID}`

/** 按 kit.config.mjs 的 theme 找到对应主题样式产物；优先随包发布目录。 */
function resolveThemeCss(theme) {
  const name = theme === 'light' || theme === 'dark' ? theme : 'auto'
  // 注入发生在 generateBundle，晚于 Taro 的 pxtransform，750 稿 px 不会被换算。
  // 所以取构建期就写成 rpx 的变体（dist/theme/*.rpx.css），px 主产物留给会走编译链的场景。
  const candidates = [
    path.resolve(__dirname, '..', 'theme', `${name}.rpx.css`),
    path.resolve(__dirname, '..', '..', 'dist', 'theme', `${name}.rpx.css`),
  ]
  const found = candidates.find((file) => isFile(file))
  if (!found) throw new Error(`[mp-taro-kit/plugin] 找不到主题样式产物 theme/${name}.rpx.css；请重新构建库`)
  return found
}

const PX_UNIT = /(?<![\w-])-?(?:\d*\.\d+|\d+)px\b/

/** 与 css-units.mjs 同口径：注释、引号串与 url(...) 里的 px 不是注入层长度，不能误报。 */
function findInjectPx(css) {
  let code = ''
  let hit = null
  const flush = () => {
    if (hit === null && code !== '') {
      const match = PX_UNIT.exec(code)
      if (match !== null) hit = match[0]
    }
    code = ''
  }
  let index = 0
  while (index < css.length) {
    const ch = css[index]
    if (ch === '/' && css[index + 1] === '*') {
      flush()
      const end = css.indexOf('*/', index + 2)
      index = end === -1 ? css.length : end + 2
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
      index = cursor
      continue
    }
    code += ch
    index += 1
  }
  flush()
  return hit
}

/**
 * 注入层晚于 pxtransform，长度必须已经是 rpx。这里只做守卫：还能扫到 px，
 * 说明库产物没重建或版本对不上——宁可构建失败，也不要静默上线一个整站放大一倍的站点。
 */
function assertInjectRpx(css, what) {
  const hit = findInjectPx(css)
  if (hit !== null) {
    throw new Error(
      `[mp-taro-kit/plugin] ${what} 仍含 px 长度（${hit}）：注入层必须写 rpx，请重新构建库或升级 mp-taro-kit`,
    )
  }
  return css
}

// 窗口背景由 kit 提供；导航栏不在这里，因为底座不知道宿主有没有原生导航栏。
const WINDOW_THEME_FIELDS = {
  backgroundColor: '@bgColor',
  backgroundColorTop: '@bgColor',
  backgroundColorBottom: '@bgColor',
  backgroundTextStyle: '@bgTxtStyle',
}

/**
 * 微信窗口主题的唯一开关是宿主 app.config.ts 里的 darkmode：
 * - 没写 / 写了 false：一个字段都不碰，也不生成 theme.json；
 * - 写了 true 且自带 themeLocation：主题文件归宿主，插件退回；
 * - 写了 true 且没有 themeLocation：补 themeLocation 与缺失的窗口背景字段，宿主已写的以宿主为准。
 * 返回是否需要 emit theme.json。导航栏字段永不代写。
 */
function applyWindowTheme(appJson) {
  if (appJson.darkmode !== true) return false
  if (appJson.themeLocation) return false
  appJson.themeLocation = 'theme.json'
  if (!appJson.window || typeof appJson.window !== 'object') appJson.window = {}
  for (const [key, value] of Object.entries(WINDOW_THEME_FIELDS)) {
    if (!(key in appJson.window)) appJson.window[key] = value
  }
  return true
}

/** 从 app.json 的 pages + subPackages / subpackages 解析全部页面 JSON 名，兼容子包与任意深度路径。 */
function collectPageJsonNames(appJson) {
  const names = new Set()
  const addPage = (root, page) => {
    if (typeof page !== 'string') return
    const clean = page.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.json$/, '')
    if (clean === '') return
    const prefix = typeof root === 'string' ? root.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') : ''
    names.add(`${prefix === '' ? clean : `${prefix}/${clean}`}.json`)
  }
  for (const page of Array.isArray(appJson.pages) ? appJson.pages : []) addPage('', page)
  for (const key of ['subPackages', 'subpackages']) {
    for (const pkg of Array.isArray(appJson[key]) ? appJson[key] : []) {
      if (!pkg || typeof pkg !== 'object') continue
      for (const page of Array.isArray(pkg.pages) ? pkg.pages : []) addPage(pkg.root, page)
    }
  }
  return names
}

/** Skyline 不支持页面全局滚动：全局 renderer='skyline' 时给没有显式声明的页面补 disableScroll: true。 */
function applyDisableScroll(bundle, appJson) {
  if (appJson.renderer !== 'skyline') return 0
  const pageNames = collectPageJsonNames(appJson)
  let count = 0
  for (const [name, asset] of Object.entries(bundle)) {
    if (!pageNames.has(name) || asset.type !== 'asset') continue
    const source = typeof asset.source === 'string'
      ? asset.source
      : Buffer.from(asset.source).toString('utf8')
    let pageJson
    try {
      pageJson = JSON.parse(source)
    } catch {
      continue
    }
    if (pageJson.disableScroll !== undefined) continue
    pageJson.disableScroll = true
    asset.source = JSON.stringify(pageJson, null, 2)
    count += 1
  }
  return count
}


/**
 * 汇总页面实际导航栏样式（页面自身 navigationStyle 优先，其次 app.json#window.navigationStyle）。
 * 供运行时 KitPage 判定是否自定义导航栏，进而推导顶部安全起点 leadingSafeTop。
 */
function collectNavigationStyles(bundle, appJson) {
  const windowStyle = appJson?.window?.navigationStyle === 'custom' ? 'custom' : 'default'
  const pageNames = collectPageJsonNames(appJson || {})
  const styles = {}
  for (const [name, asset] of Object.entries(bundle || {})) {
    if (!pageNames.has(name) || asset.type !== 'asset') continue
    const source = typeof asset.source === 'string'
      ? asset.source
      : Buffer.from(asset.source).toString('utf8')
    let pageJson
    try {
      pageJson = JSON.parse(source)
    } catch {
      continue
    }
    const style = pageJson.navigationStyle === 'custom' || pageJson.navigationStyle === 'default'
      ? pageJson.navigationStyle
      : windowStyle
    styles[name.replace(/\.json$/, '')] = style
  }
  return styles
}

/** 把导航栏样式映射注入 app.js（全局只读元数据），运行时不依赖任何额外文件或三方 API。 */
function applyNavigationStyleMeta(bundle, appJson) {
  const styles = collectNavigationStyles(bundle, appJson)
  const appKey = Object.keys(bundle || {}).find((name) => name === 'app.js' && bundle[name] && bundle[name].type === 'chunk')
    || Object.keys(bundle || {}).find((name) => /(?:^|\/)app\.js$/.test(name) && bundle[name] && bundle[name].type === 'chunk')
  if (!appKey) return styles
  const chunk = bundle[appKey]
  const code = typeof chunk.code === 'string' ? chunk.code : ''
  if (!code.includes('__MPTK_PAGE_NAVIGATION_STYLES__')) {
    chunk.code = `globalThis.__MPTK_PAGE_NAVIGATION_STYLES__=${JSON.stringify(styles)};\n${code}`
  }
  return styles
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

const REGEX_PREFIX_KEYWORDS = new Set([
  'return', 'case', 'throw', 'else', 'do', 'typeof', 'void', 'delete',
  'in', 'of', 'instanceof', 'new', 'yield', 'await',
])
const CONTROL_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with', 'switch', 'catch'])
const BLOCK_PREFIX_KEYWORDS = new Set(['else', 'do', 'try', 'finally'])
const MULTI_CHAR_PUNCT = [
  '>>>=', '===', '!==', '**=', '<<=', '>>=', '&&=', '||=', '??=',
  '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>',
].sort((a, b) => b.length - a.length)

function isIdentStart(ch) {
  return ch !== undefined && /[\p{ID_Start}$_]/u.test(ch)
}

function isIdentPart(ch) {
  return ch !== undefined && /[\p{ID_Continue}$\u200c\u200d]/u.test(ch)
}

/**
 * 轻量 JS 词法扫描：只产出识别分享声明需要的 token（标识符 / 字符串 / 标点），
 * 跳过注释，按括号上下文区分正则字面量与除号，并把模板字面量按 `${}` 拆开扫描表达式。
 * 字符串与模板的字面片段成为 str token，里面的 `useShare(` / `onShareAppMessage` 不会被当标识符。
 */
function tokenizeJs(source, jsx = false) {
  const tokens = []
  const parenStack = []
  const braceStack = []
  const length = source.length
  const prevToken = () => tokens[tokens.length - 1]
  const push = (token) => {
    tokens.push(token)
    return token
  }
  const canStartRegex = () => {
    const prev = prevToken()
    if (prev === undefined) return true
    if (prev.type === 'id') {
      if (!REGEX_PREFIX_KEYWORDS.has(prev.value)) return false
      const before = tokens[tokens.length - 2]
      if (before !== undefined && before.type === 'punct' && (before.value === '.' || before.value === '?.')) return false
      return true
    }
    if (prev.type === 'punct') {
      if (prev.value === ')') return prev.group === 'control'
      if (prev.value === '}') return prev.group === 'block'
      if (prev.value === ']' || prev.value === '++' || prev.value === '--') return false
      // JSX 闭合标签的 `</` 不是正则起点。
      if (prev.value === '<') return false
      return true
    }
    return false
  }
  const canStartJsx = () => {
    const prev = prevToken()
    if (prev === undefined) return true
    if (prev.type === 'id') {
      return prev.value === 'return' || prev.value === 'case' || prev.value === 'throw'
        || prev.value === 'yield' || prev.value === 'await' || prev.value === 'else'
    }
    if (prev.type !== 'punct') return false
    return ['(', '[', '{', ',', '=', '=>', ':', '?', ';', '&&', '||', '??', '!'].includes(prev.value)
  }
  const readQuoted = (quote, start) => {
    let cursor = start + 1
    let value = ''
    while (cursor < length) {
      const ch = source[cursor]
      if (ch === '\\') {
        value += source.slice(cursor, cursor + 2)
        cursor += 2
        continue
      }
      if (ch === quote) {
        cursor += 1
        break
      }
      value += ch
      cursor += 1
    }
    return { value, next: cursor }
  }
  const readRegex = (start) => {
    let cursor = start + 1
    let inClass = false
    while (cursor < length) {
      const ch = source[cursor]
      if (ch === '\\') {
        cursor += 2
        continue
      }
      if (ch === '\n' || ch === '\r') break
      if (ch === '[') inClass = true
      else if (ch === ']') inClass = false
      else if (ch === '/' && !inClass) {
        cursor += 1
        break
      }
      cursor += 1
    }
    while (cursor < length && isIdentPart(source[cursor])) cursor += 1
    return cursor
  }

  function scanTemplate(start) {
    let cursor = start + 1
    let value = ''
    while (cursor < length) {
      const ch = source[cursor]
      if (ch === '\\') {
        value += source.slice(cursor, cursor + 2)
        cursor += 2
        continue
      }
      if (ch === '`') {
        cursor += 1
        break
      }
      if (ch === '$' && source[cursor + 1] === '{') {
        push({ type: 'str', value, start, end: cursor })
        value = ''
        push({ type: 'punct', value: '{', start: cursor, end: cursor + 2, group: 'block', template: true })
        cursor = scan(cursor + 2, true)
        push({ type: 'punct', value: '}', start: cursor - 1, end: cursor, group: 'block' })
        continue
      }
      value += ch
      cursor += 1
    }
    push({ type: 'str', value, start, end: cursor })
    return cursor
  }

  /**
   * 判断 `<` 是否开启 JSX 元素/片段：只接受标签名后跟 `>`、`/>`、属性或 `{` 的形态，
   * 用来把 TS 泛型参数 `<T, U>`、`<T extends X>`、`<T = X>` 与 `<T>() =>` 排除掉。
   * 标签名里可能是 `const`/`in`/`out` 这类泛型修饰词，不能当 JSX。
   */
  function peekJsxTag(start) {
    let cursor = start + 1
    while (cursor < length && /\s/.test(source[cursor])) cursor += 1
    if (cursor >= length) return null
    if (source[cursor] === '>') return { name: '', next: cursor + 1 }
    if (source[cursor] === '/') return null
    if (!isIdentStart(source[cursor])) return null
    let end = cursor + 1
    while (end < length && (isIdentPart(source[end]) || source[end] === '-' || source[end] === '.' || source[end] === ':')) end += 1
    const name = source.slice(cursor, end)
    if (name === 'const' || name === 'in' || name === 'out') return null
    let look = end
    while (look < length && /\s/.test(source[look])) look += 1
    if (look >= length) return null
    const ch = source[look]
    if (ch === '>' || (ch === '/' && source[look + 1] === '>')) return { name, next: end }
    if (ch === '{') return { name, next: end }
    if (isIdentStart(ch)) {
      let attrEnd = look + 1
      while (attrEnd < length && (isIdentPart(source[attrEnd]) || source[attrEnd] === '-' || source[attrEnd] === ':')) attrEnd += 1
      const attr = source.slice(look, attrEnd)
      if (attr === 'extends') return null
      return { name, next: end }
    }
    return null
  }

  /** 跳过 JSX 开/闭标签本身；属性里的 `{...}` 表达式仍交给 JS 扫描，保留真实 hook 调用。 */
  function scanJsxTag(start) {
    let cursor = start + 1
    while (cursor < length && /\s/.test(source[cursor])) cursor += 1
    if (source[cursor] === '>') return { cursor: cursor + 1, selfClosing: false, closing: false, fragment: true }
    if (source[cursor] === '/') {
      const end = source.indexOf('>', cursor + 1)
      return { cursor: end === -1 ? length : end + 1, selfClosing: true, closing: true, fragment: false }
    }
    cursor += 1
    while (cursor < length && (isIdentPart(source[cursor]) || source[cursor] === '-' || source[cursor] === '.' || source[cursor] === ':')) cursor += 1
    let selfClosing = false
    while (cursor < length) {
      const ch = source[cursor]
      if (ch === '>') {
        cursor += 1
        break
      }
      if (ch === '/' && source[cursor + 1] === '>') {
        selfClosing = true
        cursor += 2
        break
      }
      if (ch === '{') {
        push({ type: 'punct', value: '{', start: cursor, end: cursor + 1, group: 'block', template: true })
        cursor = scan(cursor + 1, true)
        push({ type: 'punct', value: '}', start: cursor - 1, end: cursor, group: 'block' })
        continue
      }
      if (ch === '"' || ch === "'") {
        const { value, next: after } = readQuoted(ch, cursor)
        push({ type: 'str', value, start: cursor, end: after })
        cursor = after
        continue
      }
      cursor += 1
    }
    return { cursor, selfClosing, closing: false, fragment: false }
  }

  /**
   * 跳过 JSX 元素：标签与文本不产出 JS token（文本里的引号、`//`、`</Tag>` 不会被误解成
   * 字符串/注释/正则），子内容里的 `{...}` 表达式与嵌套 JSX 递归处理。
   */
  function scanJsxElement(start) {
    const tag = scanJsxTag(start)
    if (tag.closing || tag.selfClosing) return tag.cursor
    let cursor = tag.cursor
    while (cursor < length) {
      const ch = source[cursor]
      if (ch === '<') {
        let look = cursor + 1
        while (look < length && /\s/.test(source[look])) look += 1
        if (source[look] === '/') {
          return scanJsxTag(cursor).cursor
        }
        if (peekJsxTag(cursor) !== null) {
          cursor = scanJsxElement(cursor)
          continue
        }
        cursor += 1
        continue
      }
      if (ch === '{') {
        push({ type: 'punct', value: '{', start: cursor, end: cursor + 1, group: 'block', template: true })
        cursor = scan(cursor + 1, true)
        push({ type: 'punct', value: '}', start: cursor - 1, end: cursor, group: 'block' })
        continue
      }
      cursor += 1
    }
    return cursor
  }

  function scan(start, untilBrace) {
    let cursor = start
    let braceDepth = 0
    while (cursor < length) {
      const ch = source[cursor]
      const next = source[cursor + 1]
      if (/\s/.test(ch)) {
        cursor += 1
        continue
      }
      if (ch === '/' && next === '/') {
        while (cursor < length && source[cursor] !== '\n') cursor += 1
        continue
      }
      if (ch === '/' && next === '*') {
        const end = source.indexOf('*/', cursor + 2)
        cursor = end === -1 ? length : end + 2
        continue
      }
      if (ch === '`') {
        cursor = scanTemplate(cursor)
        continue
      }
      if (ch === '"' || ch === "'") {
        const { value, next: after } = readQuoted(ch, cursor)
        push({ type: 'str', value, start: cursor, end: after })
        cursor = after
        continue
      }
      if (ch === '<' && jsx && canStartJsx()) {
        const tag = peekJsxTag(cursor)
        if (tag !== null) {
          cursor = scanJsxElement(cursor)
          continue
        }
      }
      if (ch === '/' && canStartRegex()) {
        const end = readRegex(cursor)
        push({ type: 'regex', value: '', start: cursor, end })
        cursor = end
        continue
      }
      if (isIdentStart(ch)) {
        let end = cursor + 1
        while (end < length && isIdentPart(source[end])) end += 1
        push({ type: 'id', value: source.slice(cursor, end), start: cursor, end })
        cursor = end
        continue
      }
      if (/[0-9]/.test(ch)) {
        let end = cursor + 1
        while (end < length && /[0-9a-zA-Z_.]/.test(source[end])) end += 1
        push({ type: 'num', value: source.slice(cursor, end), start: cursor, end })
        cursor = end
        continue
      }
      if (ch === '(') {
        const prev = prevToken()
        const before = tokens[tokens.length - 2]
        const isMemberCall = before !== undefined && before.type === 'punct' && (before.value === '.' || before.value === '?.')
        const group = !isMemberCall && prev !== undefined && prev.type === 'id' && CONTROL_PAREN_KEYWORDS.has(prev.value)
          ? 'control'
          : 'expr'
        push({ type: 'punct', value: '(', start: cursor, end: cursor + 1, group })
        parenStack.push(group)
        cursor += 1
        continue
      }
      if (ch === ')') {
        const group = parenStack.pop() ?? 'expr'
        push({ type: 'punct', value: ')', start: cursor, end: cursor + 1, group })
        cursor += 1
        continue
      }
      if (ch === '{') {
        const prev = prevToken()
        let group = 'object'
        if (prev === undefined) group = 'block'
        else if (prev.type === 'punct' && (prev.value === ';' || prev.value === '}' || prev.value === '{' || prev.value === ')')) group = 'block'
        else if (prev.type === 'punct' && prev.value === '=>') group = 'block'
        else if (prev.type === 'id' && BLOCK_PREFIX_KEYWORDS.has(prev.value)) group = 'block'
        push({ type: 'punct', value: '{', start: cursor, end: cursor + 1, group })
        braceStack.push(group)
        if (untilBrace) braceDepth += 1
        cursor += 1
        continue
      }
      if (ch === '}') {
        if (untilBrace && braceDepth === 0) return cursor + 1
        const group = braceStack.pop() ?? 'block'
        if (untilBrace) braceDepth -= 1
        push({ type: 'punct', value: '}', start: cursor, end: cursor + 1, group })
        cursor += 1
        continue
      }
      const punct = MULTI_CHAR_PUNCT.find((item) => source.startsWith(item, cursor))
      if (punct !== undefined) {
        push({ type: 'punct', value: punct, start: cursor, end: cursor + punct.length })
        cursor += punct.length
        continue
      }
      push({ type: 'punct', value: ch, start: cursor, end: cursor + 1 })
      cursor += 1
    }
    return cursor
  }

  scan(0, false)
  annotateBraces(tokens)
  return tokens
}

/**
 * 后处理花括号形态：词法扫描只能做局部猜测，TS 类型字面量（interface 泛型 / extends、
 * type 别名、参数与返回值注解、泛型实参）与解构模式（const { ... } = / 参数 { ... }）
 * 需要完整 token 流配平后统一判定。结果写回 `{` / `}` 的 group 供分享生命周期判定使用。
 */
function annotateBraces(tokens) {
  const parenMatch = new Map()
  const braceMatch = new Map()
  const bracketMatch = new Map()
  const parenOpens = []
  const braceOpens = []
  const bracketOpens = []
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token.type !== 'punct') continue
    if (token.value === '(') {
      parenOpens.push(i)
    } else if (token.value === ')' && parenOpens.length > 0) {
      const open = parenOpens.pop()
      parenMatch.set(open, i)
      parenMatch.set(i, open)
    } else if (token.value === '{') {
      braceOpens.push(i)
    } else if (token.value === '}' && braceOpens.length > 0) {
      const open = braceOpens.pop()
      braceMatch.set(open, i)
      braceMatch.set(i, open)
    } else if (token.value === '[') {
      bracketOpens.push(i)
    } else if (token.value === ']' && bracketOpens.length > 0) {
      const open = bracketOpens.pop()
      bracketMatch.set(open, i)
      bracketMatch.set(i, open)
    }
  }
  const paramLists = new Set()
  for (const [open, close] of parenMatch) {
    if (tokens[open].value === '(' && isParamListParen(tokens, open, close, braceMatch)) paramLists.add(open)
  }
  const stack = []
  const topBraceKind = () => {
    for (let j = stack.length - 1; j >= 0; j -= 1) {
      if (stack[j].type === 'brace') return stack[j].kind
    }
    return undefined
  }
  const nearest = (type) => {
    for (let j = stack.length - 1; j >= 0; j -= 1) {
      if (stack[j].type === type) return stack[j].index
    }
    return undefined
  }
  const context = {
    topBraceKind,
    braceMatch,
    parenMatch,
    bracketMatch,
    nearestBracket: () => nearest('bracket'),
    inParamList: () => {
      const open = nearest('paren')
      return open !== undefined && paramLists.has(open)
    },
  }
  // 判定后续阶段（分享生命周期分析）要复用同一份配对表与“是否位于参数列表内”的上下文。
  tokens.braceMatch = braceMatch
  tokens.parenMatch = parenMatch
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    token.inParamList = context.inParamList()
    if (token.type !== 'punct') continue
    if (token.value === '(') {
      stack.push({ type: 'paren', index: i })
    } else if (token.value === '[') {
      stack.push({ type: 'bracket', index: i })
    } else if (token.value === ')' || token.value === ']') {
      stack.pop()
    } else if (token.value === '{') {
      const kind = token.template === true ? 'block' : classifyBrace(tokens, i, context)
      token.group = kind
      stack.push({ type: 'brace', index: i, kind })
    } else if (token.value === '}') {
      const top = stack.pop()
      if (top !== undefined && top.type === 'brace') token.group = top.kind
    }
  }
}

function isParamListParen(tokens, open, close, braceMatch) {
  const prev = tokens[open - 1]
  if (prev !== undefined && prev.type === 'id' && (prev.value === 'function' || prev.value === 'catch')) return true
  const after = tokens[close + 1]
  if (after === undefined || after.type !== 'punct') return false
  if (after.value === '=>') return true
  if (after.value === '{') {
    if (prev !== undefined && prev.type === 'id' && CONTROL_PAREN_KEYWORDS.has(prev.value)) return false
    return true
  }
  // 方法 / 函数带返回类型：`m({ a }): T`；三元分支里的调用排除。
  if (after.value === ':') {
    if (prev !== undefined && prev.type === 'id' && !CONTROL_PAREN_KEYWORDS.has(prev.value) && !followsQuestionMark(tokens, open)) return true
    // 带返回类型的箭头函数：`(a): T => ...`
    let cursor = close + 1
    let depth = 0
    while (cursor < tokens.length) {
      const token = tokens[cursor]
      if (token.type === 'punct') {
        if (token.value === '(' || token.value === '[') {
          depth += 1
        } else if (token.value === ')' || token.value === ']') {
          if (depth > 0) depth -= 1
        } else if (token.value === '{') {
          const end = braceMatch?.get(cursor)
          if (end === undefined) return false
          cursor = end
        } else if (depth === 0 && token.value === '=>') {
          return true
        } else if (depth === 0 && (token.value === ';' || token.value === '}' || token.value === '=' || token.value === ',')) {
          return false
        }
      }
      cursor += 1
    }
    return false
  }
  return false
}

function followsQuestionMark(tokens, openIndex) {
  let depth = 0
  for (let i = openIndex - 1; i >= 0; i -= 1) {
    const token = tokens[i]
    if (token.type !== 'punct') continue
    if (token.value === ')') {
      depth += 1
      continue
    }
    if (token.value === '(') {
      if (depth > 0) {
        depth -= 1
        continue
      }
      return false
    }
    if (depth > 0) continue
    if (token.value === '?') return true
    if (token.value === ';' || token.value === '{' || token.value === '}' || token.value === ',' || token.value === '=' || token.value === ':' || token.value === '=>') {
      return false
    }
  }
  return false
}

function isPatternBrace(tokens, index, context) {
  const prev = tokens[index - 1]
  const close = context.braceMatch.get(index)
  if (close !== undefined) {
    const after = tokens[close + 1]
    if (after !== undefined) {
      if (after.type === 'punct' && after.value === '=') return true
      if (after.type === 'id' && (after.value === 'of' || after.value === 'in')) return true
    }
  }
  if (prev !== undefined && prev.type === 'id' && (prev.value === 'const' || prev.value === 'let' || prev.value === 'var')) return true
  if (prev !== undefined && prev.type === 'punct' && (prev.value === '(' || prev.value === ',') && context.inParamList()) return true
  // 数组解构：`const [{ ... }] = list` / `function f([{ ... }]) {}`
  if (prev !== undefined && prev.type === 'punct' && (prev.value === '[' || prev.value === ',')) {
    const bracket = context.nearestBracket()
    if (bracket !== undefined) {
      const bracketClose = context.bracketMatch.get(bracket)
      const after = bracketClose !== undefined ? tokens[bracketClose + 1] : undefined
      if (after !== undefined && ((after.type === 'punct' && after.value === '=') || (after.type === 'id' && (after.value === 'of' || after.value === 'in')))) {
        return true
      }
      const beforeBracket = tokens[bracket - 1]
      if (beforeBracket !== undefined && beforeBracket.type === 'id' && (beforeBracket.value === 'const' || beforeBracket.value === 'let' || beforeBracket.value === 'var')) {
        return true
      }
      if (context.inParamList() && beforeBracket !== undefined && beforeBracket.type === 'punct' && (beforeBracket.value === '(' || beforeBracket.value === ',')) {
        return true
      }
    }
  }
  return false
}

/**
 * 从声明体 `{` 向前回扫 TS 声明头（interface / enum / class）：
 * 跳过前置的 `{...}` / `(...)` / `[...]` 整组与嵌套泛型 `>>`，允许泛型参数里的 `=`
 * 默认值与 `extends` 约束对象，直到识别出目标关键字或碰到语句边界。
 */
function scanHeadBackwards(tokens, index, context, keywords) {
  let cursor = index - 1
  let angleDepth = 0
  while (cursor >= 0) {
    const token = tokens[cursor]
    if (token.type === 'punct') {
      const value = token.value
      if (value === '}' || value === ')' || value === ']') {
        const open = value === '}' ? context.braceMatch.get(cursor)
          : value === ')' ? context.parenMatch.get(cursor) : context.bracketMatch.get(cursor)
        if (open === undefined) return null
        cursor = open - 1
        continue
      }
      if (value === '>') {
        angleDepth += 1
      } else if (value === '>>') {
        angleDepth += 2
      } else if (value === '>>>') {
        angleDepth += 3
      } else if (value === '<') {
        if (angleDepth > 0) angleDepth -= 1
      } else if (value === ';' || value === '{' || value === '(') {
        return null
      } else if (value === '=>' && angleDepth === 0) {
        return null
      }
      cursor -= 1
      continue
    }
    if (token.type === 'id') {
      const before = tokens[cursor - 1]
      const isMember = before !== undefined && before.type === 'punct' && (before.value === '.' || before.value === '?.')
      if (!isMember && keywords.has(token.value)) {
        if ((token.value === 'interface' || token.value === 'enum') && tokens[cursor + 1]?.type !== 'id') return null
        return token.value
      }
      if (!isMember && ['const', 'let', 'var', 'function', 'return', 'throw', 'if', 'else', 'while', 'for', 'switch', 'case', 'default', 'do', 'try', 'catch', 'new', 'import', 'yield', 'await'].includes(token.value)) {
        return null
      }
      cursor -= 1
      continue
    }
    if (token.type === 'str' || token.type === 'regex' || token.type === 'num') {
      cursor -= 1
      continue
    }
    return null
  }
  return null
}

function isClassBrace(tokens, index, context) {
  return scanHeadBackwards(tokens, index, context, new Set(['class'])) === 'class'
}

function isInterfaceOrEnumBrace(tokens, index, context) {
  const head = scanHeadBackwards(tokens, index, context, new Set(['interface', 'enum', 'class', 'type']))
  return head === 'interface' || head === 'enum'
}

/** 冒号是否在类型注解位置：排除三元分支、switch case、label 与对象字面量属性。 */
function isTypeAnnotationColon(tokens, colonIndex, context) {
  const optional = tokens[colonIndex - 1]?.type === 'punct' && tokens[colonIndex - 1].value === '?'
  const head = optional ? colonIndex - 2 : colonIndex - 1
  if (head < 0) return false
  const before = tokens[head]
  if (before.type === 'id' && (before.value === 'case' || before.value === 'default')) return false
  const isValueEnd = before.type === 'id'
    || (before.type === 'punct' && (before.value === ')' || before.value === ']' || before.value === '>' || before.value === '}'))
  if (!isValueEnd) return false
  if (before.type === 'id') {
    const beforeBefore = tokens[head - 1]
    if (beforeBefore === undefined || (beforeBefore.type === 'punct' && (beforeBefore.value === '{' || beforeBefore.value === ';' || beforeBefore.value === '}'))) {
      return false
    }
  }
  let cursor = head
  while (cursor >= 0) {
    const token = tokens[cursor]
    if (token.type === 'punct') {
      const value = token.value
      // 跳过前置的配对组：三元 `cond ? { a: 1 } : { ... }` 的 `?` 在组之前。
      if (value === '}' || value === ')' || value === ']') {
        const open = value === '}' ? context.braceMatch.get(cursor)
          : value === ')' ? context.parenMatch.get(cursor) : context.bracketMatch.get(cursor)
        if (open !== undefined) {
          cursor = open - 1
          continue
        }
        break
      }
      if (value === '?') return false
      if (value === ':' || value === ';' || value === ',' || value === '=' || value === '{' || value === '=>') break
      cursor -= 1
      continue
    }
    if (token.type === 'id') {
      if (['case', 'default', 'return', 'const', 'let', 'var', 'function', 'throw', 'break', 'continue'].includes(token.value)) break
    }
    cursor -= 1
  }
  return true
}

function leftIsTypeAlias(tokens, equalsIndex) {
  let cursor = equalsIndex - 1
  const first = tokens[cursor]
  if (first?.type === 'punct' && (first.value === '>' || first.value === '>>' || first.value === '>>>')) {
    let depth = 0
    while (cursor >= 0) {
      const token = tokens[cursor]
      if (token.type === 'punct' && token.value === '>') {
        depth += 1
      } else if (token.type === 'punct' && token.value === '>>') {
        depth += 2
      } else if (token.type === 'punct' && token.value === '>>>') {
        depth += 3
      } else if (token.type === 'punct' && token.value === '<') {
        depth -= 1
        if (depth <= 0) {
          cursor -= 1
          break
        }
      } else if (token.type === 'punct' && (token.value === ';' || token.value === '{' || token.value === '}')) {
        return false
      }
      cursor -= 1
    }
  }
  const name = tokens[cursor]
  if (name === undefined || name.type !== 'id') return false
  const keyword = tokens[cursor - 1]
  return keyword !== undefined && keyword.type === 'id' && keyword.value === 'type'
}

function isTypeExpressionPosition(tokens, index, context) {
  let cursor = index - 1
  let angleDepth = 0
  let sawArrow = false
  while (cursor >= 0) {
    const token = tokens[cursor]
    if (token.type === 'punct') {
      const value = token.value
      // 跳过前置的完整组（前一个类型字面量 / 括号包起来的交叉类型 / 元组）。
      if (value === '}' || value === ')' || value === ']') {
        const open = value === '}' ? context.braceMatch.get(cursor)
          : value === ')' ? context.parenMatch.get(cursor) : context.bracketMatch.get(cursor)
        if (open === undefined) return false
        cursor = open - 1
        continue
      }
      // 未闭合的 `(` / `[` 说明当前 `{` 位于分组或元组内部，继续向前找引导符。
      if (value === '(' || value === '[') {
        cursor -= 1
        continue
      }
      if (value === '>') {
        angleDepth += 1
      } else if (value === '>>') {
        angleDepth += 2
      } else if (value === '>>>') {
        angleDepth += 3
      } else if (value === '<') {
        if (angleDepth > 0) angleDepth -= 1
      } else if (value === '=>') {
        sawArrow = true
      } else if (value === '=') {
        return leftIsTypeAlias(tokens, cursor)
      } else if (value === ':') {
        if (sawArrow && angleDepth === 0) {
          const before = tokens[cursor - 1]
          if (before !== undefined && before.type === 'punct' && before.value === ')') return false
        }
        if (context.topBraceKind() === 'object' && !context.inParamList()) return false
        return isTypeAnnotationColon(tokens, cursor, context)
      } else if (value === ';' || value === '{') {
        return false
      }
      cursor -= 1
      continue
    }
    if (token.type === 'id') {
      const before = tokens[cursor - 1]
      const isMember = before !== undefined && before.type === 'punct' && (before.value === '.' || before.value === '?.')
      if ((token.value === 'as' || token.value === 'satisfies') && !isMember) return true
      if (token.value === 'extends' && !isMember) return true
      if (token.value === 'interface' || token.value === 'enum' || token.value === 'type' || token.value === 'class') return false
      if (['const', 'let', 'var', 'function', 'return', 'throw', 'if', 'else', 'while', 'for', 'switch', 'case', 'default', 'do', 'try', 'catch', 'new', 'import', 'yield', 'await'].includes(token.value)) return false
      cursor -= 1
      continue
    }
    if (token.type === 'str' || token.type === 'regex' || token.type === 'num') {
      cursor -= 1
      continue
    }
    return false
  }
  return false
}

/** 方法 / 函数带返回类型时的函数体 `{`：回扫到参数列表后的 `:` 即确认是体，不是类型字面量。 */
function isMethodBodyBrace(tokens, index, context) {
  const prev = tokens[index - 1]
  if (prev === undefined) return false
  if (prev.type === 'punct' && (prev.value === ':' || prev.value === '=' || prev.value === '=>')) return false
  let cursor = index - 1
  let angleDepth = 0
  while (cursor >= 0) {
    const token = tokens[cursor]
    if (token.type === 'punct') {
      const value = token.value
      if (value === '}' || value === ')' || value === ']') {
        const open = value === '}' ? context.braceMatch.get(cursor)
          : value === ')' ? context.parenMatch.get(cursor) : context.bracketMatch.get(cursor)
        if (open === undefined) return false
        cursor = open - 1
        continue
      }
      if (value === '(' || value === '[') return false
      if (value === '>') {
        angleDepth += 1
      } else if (value === '>>') {
        angleDepth += 2
      } else if (value === '>>>') {
        angleDepth += 3
      } else if (value === '<') {
        if (angleDepth > 0) angleDepth -= 1
      } else if (value === ':') {
        if (angleDepth === 0) {
          const before = tokens[cursor - 1]
          if (before !== undefined && before.type === 'punct' && before.value === ')') {
            const open = context.parenMatch.get(cursor - 1)
            return open !== undefined && isParamListParen(tokens, open, cursor - 1, context.braceMatch)
          }
        }
      } else if (value === ';' || value === '{' || value === '=' || value === '=>' || value === ',') {
        return false
      }
      cursor -= 1
      continue
    }
    if (token.type === 'id' || token.type === 'str' || token.type === 'num' || token.type === 'regex') {
      cursor -= 1
      continue
    }
    return false
  }
  return false
}

function isInsideAngle(tokens, index) {
  for (let i = index - 1; i >= 0; i -= 1) {
    const token = tokens[i]
    if (token.type === 'punct') {
      const value = token.value
      if (value === '<') return true
      if (value === ';' || value === '{' || value === '}' || value === '=' || value === '(' || value === ')' || value === ':') return false
      if (value === '[' || value === ']') return false
    }
  }
  return false
}

function isTypeBrace(tokens, index, context) {
  const prev = tokens[index - 1]
  if (prev === undefined) return false
  if (isInterfaceOrEnumBrace(tokens, index, context)) return true
  // 泛型实参：`Array<{ ... }>` / `foo<{ ... }>()`
  const close = context.braceMatch.get(index)
  if (close !== undefined) {
    const after = tokens[close + 1]
    if (after !== undefined && after.type === 'punct' && (after.value === '>' || after.value === '>>' || after.value === '>>>') && isInsideAngle(tokens, index)) return true
  }
  if (prev.type === 'id' && (prev.value === 'as' || prev.value === 'satisfies')) return true
  if (prev.type === 'punct' && prev.value === ':') {
    // 对象字面量里的 `key: { ... }` 是属性值对象；但方法返回类型 `m(): { ... }` 是类型字面量。
    const beforeColon = tokens[index - 2]
    const isReturnType = beforeColon !== undefined && beforeColon.type === 'punct' && beforeColon.value === ')'
    if (context.topBraceKind() === 'object' && !context.inParamList() && !isReturnType) return false
    return isTypeAnnotationColon(tokens, index - 1, context)
  }
  return isTypeExpressionPosition(tokens, index, context)
}

function classifyBrace(tokens, index, context) {
  const prev = tokens[index - 1]
  const top = context.topBraceKind()
  if (top === 'type') return 'type'
  if (top === 'pattern') {
    return prev !== undefined && prev.type === 'punct' && prev.value === '=' ? 'object' : 'pattern'
  }
  if (isPatternBrace(tokens, index, context)) return 'pattern'
  if (prev === undefined) return 'block'
  if (prev.type === 'punct' && prev.value === ')') return 'block'
  if (prev.type === 'punct' && prev.value === '=>') {
    return isTypeBrace(tokens, index, context) ? 'type' : 'block'
  }
  if (prev.type === 'id' && BLOCK_PREFIX_KEYWORDS.has(prev.value)) return 'block'
  // 语句 label：`loop: { ... }`（对象字面量里的 `a: { ... }` 外层是 object，不在此列）。
  if (prev.type === 'punct' && prev.value === ':') {
    const head = tokens[index - 2]
    const beforeHead = tokens[index - 3]
    if (
      head !== undefined && head.type === 'id'
      && (beforeHead === undefined
        || (beforeHead.type === 'punct' && (beforeHead.value === '{' || beforeHead.value === ';' || beforeHead.value === '}')))
      && top !== 'object'
    ) return 'block'
  }
  if (isClassBrace(tokens, index, context)) return 'block'
  if (isMethodBodyBrace(tokens, index, context)) return 'block'
  return isTypeBrace(tokens, index, context) ? 'type' : 'object'
}

/** 读取 import { ... } from 'mp-taro-kit/share' 里 useShare 的本地名（含别名，跳过 type-only）。 */
function collectUseShareLocals(tokens) {
  const localNames = new Set()
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token.type !== 'id' || token.value !== 'import') continue
    let cursor = i + 1
    if (tokens[cursor]?.type === 'id' && tokens[cursor].value === 'type') continue
    // 跳过默认导入 `import foo, { ... }`；具名导入才是本库的导入形态。
    if (tokens[cursor]?.type === 'id') {
      cursor += 1
      if (tokens[cursor]?.type === 'punct' && tokens[cursor].value === ',') cursor += 1
    }
    if (tokens[cursor]?.type !== 'punct' || tokens[cursor].value !== '{') continue
    cursor += 1
    const specs = []
    let current = []
    while (cursor < tokens.length && !(tokens[cursor].type === 'punct' && tokens[cursor].value === '}')) {
      if (tokens[cursor].type === 'punct' && tokens[cursor].value === ',') {
        if (current.length > 0) specs.push(current)
        current = []
        cursor += 1
        continue
      }
      if (tokens[cursor].type === 'id') current.push(tokens[cursor].value)
      cursor += 1
    }
    if (current.length > 0) specs.push(current)
    cursor += 1
    if (tokens[cursor]?.type !== 'id' || tokens[cursor].value !== 'from') continue
    cursor += 1
    if (tokens[cursor]?.type !== 'str' || tokens[cursor].value !== 'mp-taro-kit/share') continue
    for (const spec of specs) {
      if (spec[0] === 'type') continue
      const names = spec
      if (names.length === 0) continue
      const imported = names[0]
      const local = names[1] === 'as' && names[2] !== undefined ? names[2] : imported
      if (imported === 'useShare') localNames.add(local)
    }
  }
  return localNames
}

function nextIsCall(tokens, index) {
  let cursor = index + 1
  while (tokens[cursor]?.type === 'punct' && (tokens[cursor].value === '?.' || tokens[cursor].value === '!')) {
    cursor += 1
  }
  return tokens[cursor]?.type === 'punct' && tokens[cursor].value === '('
}

function fileDeclaresShare(tokens) {
  // useShare 可能是别名导入：先从 import 子句取出本地名，再按标识符 + 调用找调用。
  const localNames = collectUseShareLocals(tokens)
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token.type !== 'id' || !localNames.has(token.value)) continue
    const prev = tokens[i - 1]
    if (prev !== undefined && prev.type === 'punct' && (prev.value === '.' || prev.value === '?.')) continue
    if (nextIsCall(tokens, i)) return true
  }
  return false
}

function isJsxFile(file) {
  return typeof file === 'string' && /\.(?:[jt]sx)$/i.test(file)
}

/** 闭合 `)` 之后是否真的跟着函数体：跳过返回类型注解（type 组），碰到语句边界即视为无体签名。 */
function methodHasBody(tokens, closeIndex) {
  let depth = 0
  for (let i = closeIndex + 1; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token.type !== 'punct') continue
    if (token.value === '(' || token.value === '[') {
      depth += 1
      continue
    }
    if (token.value === ')' || token.value === ']') {
      if (depth > 0) depth -= 1
      continue
    }
    if (token.value === '{') {
      if (depth === 0 && token.group !== 'type') return true
      const close = tokens.braceMatch?.get(i)
      if (close === undefined) return false
      i = close
      continue
    }
    if (depth === 0 && (token.value === ';' || token.value === '}' || token.value === '=' || token.value === ',')) return false
  }
  return false
}

function isMemberAccess(tokens, index) {
  const prev = tokens[index - 1]
  return prev !== undefined && prev.type === 'punct' && (prev.value === '.' || prev.value === '?.')
}

function hasShareLifecycle(tokens) {
  const braces = []
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token.type === 'punct') {
      if (token.value === '{') braces.push(token.group)
      else if (token.value === '}') braces.pop()
      continue
    }
    if (token.type !== 'id') continue
    const next = tokens[i + 1]
    if (next === undefined || next.type !== 'punct') continue
    const inType = braces.includes('type')
    const inPattern = braces.includes('pattern')
    if (token.value === 'useShareAppMessage') {
      if (next.value === '(' && !inType && !isMemberAccess(tokens, i)) return true
    } else if (token.value === 'onShareAppMessage') {
      if (next.value === '(') {
        // interface / type 里的方法签名、成员方法调用与无体声明都不是手写生命周期。
        if (!inType && !isMemberAccess(tokens, i)) {
          const close = tokens.parenMatch?.get(i + 1)
          if (close === undefined || methodHasBody(tokens, close)) return true
        }
      } else if (next.value === '=') {
        // 解构默认值、参数默认值与变量声明不是页面字段赋值。
        const prev = tokens[i - 1]
        const isDeclaration = prev !== undefined && prev.type === 'id'
          && (prev.value === 'const' || prev.value === 'let' || prev.value === 'var')
        if (!inType && !inPattern && !token.inParamList && !isDeclaration) return true
      } else if (next.value === ':') {
        // 冒号写法只在对象字面量属性位置算配置属性（如 Page({ onShareAppMessage: ... })）；
        // interface / type 体、函数参数与解构模式里的 `onShareAppMessage:` 都不是手写生命周期。
        const prev = tokens[i - 1]
        if (
          prev !== undefined && prev.type === 'punct' && (prev.value === '{' || prev.value === ',')
          && !inType && !inPattern && !token.inParamList
          && braces[braces.length - 1] === 'object'
        ) return true
      }
    }
  }
  return false
}

function declaresEnableShareAppMessage(code, jsx = false) {
  const tokens = tokenizeJs(code, jsx)
  for (let i = 0; i < tokens.length - 1; i += 1) {
    if (tokens[i].type === 'id' && tokens[i].value === 'enableShareAppMessage' && tokens[i + 1].type === 'punct' && tokens[i + 1].value === '=') {
      return true
    }
  }
  return false
}

/**
 * 只看页面自身源码：是否声明了分享、是否自己写了 Taro 分享生命周期。
 * 不扫本地依赖图——依赖图是代理判定，页面没声明分享、只要某个可复用依赖（分享按钮组件）
 * 里调过 useShare，就会被当成整页声明而误开分享菜单。依赖里的分享归组件自己，
 * 页面级的开关只认页面自己。
 * 页面若走「本地自定义 hook 统一声明分享」的写法，用插件选项 sharePages 显式列出。
 */
function analyzePageShare(pageFile) {
  let source
  try {
    source = fs.readFileSync(pageFile, 'utf8')
  } catch {
    return { declares: false, customHook: false }
  }
  const tokens = tokenizeJs(source, isJsxFile(pageFile))
  return {
    declares: fileDeclaresShare(tokens),
    customHook: hasShareLifecycle(tokens),
  }
}

/**
 * 给 Taro 生成的页面加载模块注入 enableShareAppMessage，使页面拥有分享回调入口。
 * 注入点必须落在 `inst = Page(...)` / `inst = Component(...)` 之前；找不到调用点就跳过并告警，
 * 不再把语句硬拼到文件头——模板一变就会出现指向不存在标识符的语句。
 */
function applyEnableShareAppMessage(code, pageFile) {
  const jsx = isJsxFile(pageFile)
  // 幂等：任何形式的既有赋值都算已注入（旧版本可能写成 enableShareAppMessage=true）
  if (declaresEnableShareAppMessage(code, jsx)) return code
  const tokens = tokenizeJs(code, jsx)
  let instToken
  for (let i = 0; i < tokens.length - 3; i += 1) {
    if (
      tokens[i].type === 'id' && tokens[i].value === 'inst'
      && tokens[i + 1].type === 'punct' && tokens[i + 1].value === '='
      && tokens[i + 2].type === 'id' && (tokens[i + 2].value === 'Page' || tokens[i + 2].value === 'Component')
      && tokens[i + 3].type === 'punct' && tokens[i + 3].value === '('
    ) {
      instToken = tokens[i]
      break
    }
  }
  if (instToken !== undefined) {
    // 用 token 偏移定位，字符串 / 模板 / 注释里的 `Page(` 不会成为 token，也不会被误插。
    const lineStart = code.lastIndexOf('\n', instToken.start - 1) + 1
    const indent = /^[ \t]*/.exec(code.slice(lineStart))?.[0] ?? ''
    return `${code.slice(0, lineStart)}${indent}component.enableShareAppMessage = true\n${code.slice(lineStart)}`
  }
  console.warn(
    `[mp-taro-kit/plugin] ${pageFile || '页面'} 的加载模块里找不到 Page( / Component( 调用点，`
    + '已跳过分享开关注入；请检查 Taro 版本或改用页面自身声明分享',
  )
  return code
}

function normalizeSharePages(value) {
  const list = typeof value === 'string' ? [value] : Array.isArray(value) ? value : []
  return list
    .filter((item) => typeof item === 'string' && item.trim() !== '')
    .map((item) => item.trim().replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\.[^./]+$/, '').toLowerCase())
}

/** 白名单条目按「相对项目根的页面路径」或「路由」两种写法匹配（大小写不敏感）。 */
function matchesSharePages(pageFile, projectRoot, sharePages) {
  if (sharePages.length === 0) return false
  const relative = path.relative(projectRoot, pageFile).replace(/\\/g, '/').replace(/\.[^./]+$/, '').toLowerCase()
  const candidates = [relative]
  const sourceIndex = relative.indexOf('/src/')
  if (sourceIndex >= 0) candidates.push(relative.slice(sourceIndex + 5))
  if (relative.startsWith('src/')) candidates.push(relative.slice(4))
  return sharePages.some((entry) => candidates.some(
    // 带路径段的条目允许按路由后缀命中（src/pages/x 也认 pages/x）；单个名字不按后缀放宽
    (candidate) => candidate === entry || (entry.includes('/') && candidate.endsWith(`/${entry}`)),
  ))
}

/** 幂等补齐宿主 project.config.json 的 compileWorklet 与 ES5/增强编译（微信工具要求三者协同）；文件缺失或只读只告警，不中断构建。 */
function ensureCompileWorklet(projectRoot, logger = console) {
  const configFile = path.resolve(projectRoot, 'project.config.json')
  let raw
  try {
    raw = fs.readFileSync(configFile, 'utf8')
  } catch {
    logger.warn(`[mp-taro-kit/plugin] 找不到 ${configFile}，已跳过 compileWorklet 自动补齐`)
    return false
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    logger.warn(`[mp-taro-kit/plugin] ${configFile} 解析失败（${error.message}），已跳过 compileWorklet 自动补齐`)
    return false
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    logger.warn(`[mp-taro-kit/plugin] ${configFile} 不是对象，已跳过 compileWorklet 自动补齐`)
    return false
  }
  parsed.setting = parsed.setting && typeof parsed.setting === 'object' && !Array.isArray(parsed.setting)
    ? parsed.setting
    : {}
  if (
    parsed.setting.compileWorklet === true
    && parsed.setting.es6 === true
    && parsed.setting.enhance === true
  ) {
    return true
  }
  parsed.setting.compileWorklet = true
  parsed.setting.es6 = true
  parsed.setting.enhance = true
  try {
    // 只读文件位（如 0444）即使在 root 下也视为不可写，避免静默改写宿主声明为只读的配置。
    if ((fs.statSync(configFile).mode & 0o222) === 0) throw new Error('文件为只读（无写权限位）')
    fs.writeFileSync(configFile, `${JSON.stringify(parsed, null, 2)}\n`)
    return true
  } catch (error) {
    logger.warn(`[mp-taro-kit/plugin] ${configFile} 写入失败（${error.message}），请手工开启 setting.compileWorklet / es6 / enhance = true`)
    return false
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeIgnorePath(entry) {
  return String(entry).trim().replace(/\\/g, '/').replace(/^(?:\.\/|\/)+/, '')
}

function isNativeWorkletPath(entry) {
  const normalized = normalizeIgnorePath(entry)
  return normalized === NATIVE_DIR || normalized.startsWith(`${NATIVE_DIR}/`)
}

/** 收集 bundle 中所有非 mptk-native/ 的已构建 .js 文件（相对 miniprogramRoot 的 POSIX 路径）。 */
function collectBabelIgnoreEntries(bundle) {
  if (!isPlainObject(bundle)) return []
  const entries = new Set()
  for (const [name, item] of Object.entries(bundle)) {
    if (!item || (item.type !== 'chunk' && item.type !== 'asset')) continue
    const normalized = normalizeIgnorePath(name)
    if (!normalized.endsWith('.js')) continue
    if (isNativeWorkletPath(normalized)) continue
    entries.add(normalized)
  }
  return [...entries].sort()
}

function buildDistProjectConfig(parsed, env = process.env) {
  const distConfig = { ...parsed }
  if (env.TARO_APP_ID) distConfig.appid = env.TARO_APP_ID
  if (distConfig.compileType !== 'plugin') {
    distConfig.miniprogramRoot = './'
  }
  return distConfig
}

/**
 * 微信开启 ES5/增强编译（compileWorklet 依赖）时，把非 mptk-native/ 的已构建 .js 增量合并进
 * setting.babelSetting.ignore，避免二次 Babel 转译导致压缩产物变量提升冲突；文件缺失或只读只告警不中断。
 * 同时返回同步后的 distConfig 供 generateBundle 刷新 dist/project.config.json（避免落后于 setupImpl 一拍）。
 */
function syncBabelSettingIgnore(projectRoot, bundle, options = {}) {
  const logger = options.logger ?? console
  const env = options.env ?? process.env
  const infoLog = typeof logger.info === 'function'
    ? logger.info.bind(logger)
    : typeof logger.log === 'function'
      ? logger.log.bind(logger)
      : console.info.bind(console)
  const empty = { updated: false, added: [], entries: [], distConfig: null }

  const configFile = path.resolve(projectRoot, 'project.config.json')
  let raw
  try {
    raw = fs.readFileSync(configFile, 'utf8')
  } catch {
    logger.warn(`[mp-taro-kit/plugin] 找不到 ${configFile}，已跳过 babelSetting.ignore 自动同步`)
    return empty
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    logger.warn(`[mp-taro-kit/plugin] ${configFile} 解析失败（${error.message}），已跳过 babelSetting.ignore 自动同步`)
    return empty
  }
  if (!isPlainObject(parsed)) {
    logger.warn(`[mp-taro-kit/plugin] ${configFile} 不是对象，已跳过 babelSetting.ignore 自动同步`)
    return empty
  }
  const setting = isPlainObject(parsed.setting) ? parsed.setting : {}
  if (setting.es6 !== true || setting.enhance !== true) {
    return empty
  }

  const generated = collectBabelIgnoreEntries(bundle)
  const babelSetting = isPlainObject(setting.babelSetting) ? setting.babelSetting : {}
  const existing = Array.isArray(babelSetting.ignore)
    ? babelSetting.ignore.filter((item) => typeof item === 'string' && item.trim() !== '')
    : []
  const hostNativeEntries = existing.filter((item) => isNativeWorkletPath(item))
  if (hostNativeEntries.length > 0) {
    logger.warn(
      `[mp-taro-kit/plugin] ${configFile} 的 setting.babelSetting.ignore 包含 ${hostNativeEntries.join(', ')}，`
      + `可能会跳过 ${NATIVE_DIR}/ 的 worklet 编译，请移除该项`,
    )
  }

  // 只追加缺失项：构建产物在 generateBundle 阶段尚未落盘，不能靠盘上是否存在判断旧条目陈旧，
  // 否则干净构建会删掉宿主自己写的 ignore 配置；源码 project.config.json 只增不删。
  const kept = existing
  const removed = []
  const seen = new Set(kept.map((item) => normalizeIgnorePath(item)))
  const added = []
  for (const entry of generated) {
    if (seen.has(entry)) continue
    seen.add(entry)
    added.push(entry)
  }
  const entries = [...kept, ...added]
  const nextParsed = {
    ...parsed,
    setting: {
      ...setting,
      babelSetting: {
        ...babelSetting,
        ignore: entries,
      },
    },
  }
  const distConfig = buildDistProjectConfig(nextParsed, env)
  if (added.length === 0 && removed.length === 0) {
    return { updated: false, added: [], removed: [], entries, distConfig }
  }

  let updated = false
  try {
    // 只读文件位（如 0444）即使在 root 下也视为不可写，保持与普通用户一致的失败路径。
    if ((fs.statSync(configFile).mode & 0o222) === 0) throw new Error('文件为只读（无写权限位）')
    fs.writeFileSync(configFile, `${JSON.stringify(nextParsed, null, 2)}\n`)
    updated = true
    infoLog(
      `[mp-taro-kit/plugin] 已同步 ${configFile} 的 setting.babelSetting.ignore`
      + `（新增 ${added.length} 项，共 ${entries.length} 项，保留 ${NATIVE_DIR}/）`,
    )
  } catch (error) {
    logger.warn(
      `[mp-taro-kit/plugin] ${configFile} 写入失败（${error.message}），`
      + `请手工将非 ${NATIVE_DIR}/ 的 JS 产物加入 setting.babelSetting.ignore`,
    )
  }
  return { updated, added, removed, entries, distConfig }
}

/** Taro 4.3.3 不扫库内 dist/*.js：模板生成前把四原语标签与属性/事件一次性注册进 thirdPartyComponents。 */
function registerMotionComponents(componentConfig) {
  if (!componentConfig?.thirdPartyComponents) return 0
  for (const component of COMPONENTS) {
    componentConfig.thirdPartyComponents.set(component.tag, attrsOf(component))
  }
  return COMPONENTS.length
}

/**
 * 精准剥离 lightningcss 在 cssTarget: 'chrome61' 下为标准 mask-{image,repeat,size}
 * 自动补出的冗余 -webkit-mask-* 前缀（Skyline 不认 -webkit- 前缀遮罩）：
 * 1) 跳过注释与引号字符串，不误伤 SVG data URI 或字符串内容；
 * 2) 仅在同一声明块内已存在对应标准 mask-{image,repeat,size} 时剥离对应 -webkit-mask-*，
 *    消费方独立手写的 -webkit-mask-*（及其他非三件套前缀）原样保留。
 */
function stripAutoWebkitMaskPrefixes(css) {
  const TARGET_PROPS = ['image', 'repeat', 'size']
  const stripBlock = (body) => {
    const tokens = []
    let i = 0
    const n = body.length
    let start = 0
    let paren = 0
    while (i < n) {
      const ch = body[i]
      if (ch === '/' && body[i + 1] === '*') {
        i += 2
        while (i < n && !(body[i] === '*' && body[i + 1] === '/')) i += 1
        i += 2
        continue
      }
      if (ch === '"' || ch === "'") {
        i += 1
        while (i < n) {
          const c = body[i]
          i += 1
          if (c === '\\') { i += 1; continue }
          if (c === ch) break
        }
        continue
      }
      if (ch === '(') paren += 1
      else if (ch === ')' && paren > 0) paren -= 1
      else if (ch === ';' && paren === 0) {
        tokens.push({ text: body.slice(start, i), semi: ';' })
        start = i + 1
      }
      i += 1
    }
    if (start < n) tokens.push({ text: body.slice(start), semi: '' })
    const propOf = (decl) => {
      const stripped = decl.replace(/\/\*[\s\S]*?\*\//g, '').trim()
      const idx = stripped.indexOf(':')
      return idx > 0 ? stripped.slice(0, idx).trim().toLowerCase() : ''
    }
    const standardPresent = new Set()
    for (const token of tokens) {
      const prop = propOf(token.text)
      for (const suffix of TARGET_PROPS) {
        if (prop === `mask-${suffix}`) standardPresent.add(suffix)
      }
    }
    if (standardPresent.size === 0) return body
    let changed = false
    const rebuilt = tokens.filter((token) => {
      const prop = propOf(token.text)
      for (const suffix of TARGET_PROPS) {
        if (prop === `-webkit-mask-${suffix}` && standardPresent.has(suffix)) {
          changed = true
          return false
        }
      }
      return true
    }).map((token) => token.text + token.semi).join('')
    if (!changed) return body
    // 删掉末尾无分号声明前可能残留的孤立分号，避免产出 `{...;}` 脏尾或双分号。
    return rebuilt
  }

  let out = ''
  let i = 0
  const n = css.length
  const stack = []
  let blockStart = -1
  while (i < n) {
    const ch = css[i]
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      const next = end === -1 ? n : end + 2
      out += css.slice(i, next)
      i = next
      continue
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1
      while (j < n) {
        const c = css[j]
        j += 1
        if (c === '\\') { j += 1; continue }
        if (c === ch) break
      }
      out += css.slice(i, j)
      i = j
      continue
    }
    if (ch === '{') {
      stack.push(out.length)
      out += ch
      blockStart = out.length
      i += 1
      continue
    }
    if (ch === '}' && stack.length > 0) {
      stack.pop()
      // 仅处理不含嵌套子规则的叶子声明块（防止误拆 @media / @supports / @keyframes）。
      if (blockStart >= 0 && stack.length >= 0) {
        const body = out.slice(blockStart)
        if (!body.includes('{') && !body.includes('}')) {
          out = out.slice(0, blockStart) + stripBlock(body)
        }
      }
      blockStart = -1
      out += ch
      i += 1
      continue
    }
    out += ch
    i += 1
  }
  return out
}

/** 仅按 JS chunk 实际引用的标签 emit 原生四件套与共享核心；asset 不经 Terser（保留 'worklet' 指令），
 * 发射阶段以保守压缩去掉注释与冗余空白。
 * 共享 WXSS（shared/motion-scroll.wxss）在发射时内联回各滚动外壳的 index.wxss，
 * 源仓保持单真源不重复，产物无相对 @import，兼容 Skyline 自定义组件样式隔离。
 */
function emitMotionAssets(bundle, emitFile, nativeRoot) {
  const used = usedComponents(
    Object.values(bundle)
      .filter((item) => item && item.type === 'chunk')
      .map((item) => item.code)
      .join('\n'),
  )
  if (used.length === 0) return []
  const emitted = new Set()
  const emitOnce = (relative, sourceFile, raw) => {
    if (emitted.has(relative)) return
    emitted.add(relative)
    const text = typeof raw === 'string' ? raw : fs.readFileSync(sourceFile, 'utf8')
    emitFile({ type: 'asset', fileName: relative, source: minifyNativeSource(text, relative) })
  }
  const emitShared = (rel) => emitOnce(`${NATIVE_DIR}/${rel}`, path.join(nativeRoot, rel))
  emitShared(SHARED_CORE)
  let sharedScrollWxss = ''
  if (used.some((component) => component.name.startsWith('motion-scroll'))) {
    emitShared('shared/motion-scroll-definition.js')
    sharedScrollWxss = fs.readFileSync(path.join(nativeRoot, 'shared/motion-scroll.wxss'), 'utf8')
  }
  for (const component of used) {
    for (const ext of ['index.js', 'index.json', 'index.wxml', 'index.wxss']) {
      const sourceFile = path.join(nativeRoot, 'components', component.name, ext)
      // 源目录 components/<name>/ 到 shared/ 是 ../../；emit 后 mptk-native/<name>/ 到 shared/ 是 ../。
      // js 的 require 退一层；wxss 的 @import "../../shared/motion-scroll.wxss" 直接内联为自包含产物。
      let raw = fs.readFileSync(sourceFile, 'utf8')
      if (ext === 'index.js') {
        raw = raw.replace(/\.\.\/\.\.\/shared\//g, '../shared/')
      } else if (ext === 'index.wxss' && sharedScrollWxss !== '') {
        raw = raw.replace(/@import\s+["']\.\.\/\.\.\/shared\/motion-scroll\.wxss["'];?/g, sharedScrollWxss)
      }
      emitOnce(`${NATIVE_DIR}/${component.name}/${ext}`, sourceFile, raw)
    }
  }
  return used
}

/** 全局注册按需 emit 的原生组件，宿主页面无需写 usingComponents。 */
function applyMotionUsingComponents(appJson, used) {
  if (used.length === 0) return 0
  if (!appJson.usingComponents || typeof appJson.usingComponents !== 'object' || Array.isArray(appJson.usingComponents)) {
    appJson.usingComponents = {}
  }
  for (const component of used) {
    appJson.usingComponents[component.tag] = `/${NATIVE_DIR}/${component.name}/index`
  }
  return used.length
}

module.exports = function kitConfigPlugin(ctx, options) {
  const opts = options && typeof options === 'object' ? options : {}
  const projectRoot = path.resolve(opts.root || process.cwd())
  const configFile = path.resolve(projectRoot, opts.config || 'kit.config.mjs')
  // 显式分享白名单：页面自己不写 share / useShare（例如统一在本地页面基类里声明）时用它打开。
  // 支持相对项目根的路径（可省扩展名）与路由（pages/home/index），匹配到页面文件或以其结尾。
  const sharePages = normalizeSharePages(opts.sharePages)
  const cli = path.resolve(__dirname, '..', 'config', 'cli.mjs')
  const defaults = path.resolve(__dirname, '..', 'config', 'defaults.mjs')
  const args = [
    cli, '--host', '--print',
    '--root', projectRoot,
    '--config', configFile,
    '--out', 'src',
    '--defaults', defaults,
  ]

  let cached = null
  let cachedKey = null

  // onBuildStart 与 Vite buildStart 会在同一次构建里各触发一次；按配置与本地图标 CSS 的内容指纹去重，
  // 避免在线 source 被重复拉取（配置或本地 CSS 变更时 watchChange 会清空缓存）。
  function cacheKey() {
    const hash = createHash('sha256')
    for (const file of [configFile, defaults, ...(cached?.hostIcons?.files ?? [])]) {
      try {
        hash.update(`${file}:${fs.readFileSync(file)}\n`)
      } catch {
        hash.update(`${file}:<absent>\n`)
      }
    }
    return hash.digest('hex')
  }

  function generate(reason) {
    if (cached !== null && cacheKey() === cachedKey) return cached
    const result = spawnSync(process.execPath, args, { cwd: projectRoot, encoding: 'utf8' })
    if (result.status !== 0) {
      const detail = result.stderr || result.stdout || result.error?.message || '未知错误'
      throw new Error(`[mp-taro-kit/plugin] ${reason}：统一配置生成失败\n${detail}`)
    }
    let parsed
    try {
      parsed = JSON.parse(result.stdout)
    } catch (error) {
      throw new Error(`[mp-taro-kit/plugin] ${reason}：生成产物 JSON 解析失败\n${error.message}`)
    }
    cached = parsed
    cachedKey = cacheKey()
    return parsed
  }

  function assets() {
    if (cached === null) generate('首次取值')
    return cached
  }

  // 首次构建与 CI 一次性构建都在这里预热内存产物；早于 Sass / TS 读取虚拟模块。
  ctx.onBuildStart(() => {
    ensureCompileWorklet(projectRoot)
    generate('onBuildStart')
  })

  // 模板生成前注册四原语标签：Taro 的 base.wxml 才会产出 tmpl_0_mptk-motion-* 与属性/事件绑定。
  if (typeof ctx.modifyComponentConfig === 'function') {
    ctx.modifyComponentConfig(({ componentConfig }) => registerMotionComponents(componentConfig))
  }

  ctx.modifyViteConfig(({ viteConfig }) => {
    viteConfig.plugins = viteConfig.plugins || []
    // 小程序运行环境原生支持 UTF-8：必须在 Vite 插件 config 阶段（post，晚于 Taro 生成 terserOptions）
    // 默认关闭 esbuild ascii 转义与 Taro 注入的 terser ascii_only，避免汉字被转成 6 字节 \uXXXX；
    // 宿主在 config/index.js 显式配过则尊重宿主。
    const hostTerser = ctx?.initialConfig?.mini?.terser?.config || ctx?.initialConfig?.terser?.config
    const hostSetAscii = Boolean(hostTerser && (
      (hostTerser.output && hostTerser.output.ascii_only !== undefined)
      || (hostTerser.format && hostTerser.format.ascii_only !== undefined)
    ))
    viteConfig.plugins.push({
      name: `${PLUGIN_NAME}:utf8`,
      enforce: 'post',
      config(resolvedConfig) {
        if (resolvedConfig.esbuild !== false && (!resolvedConfig.esbuild || resolvedConfig.esbuild.charset === undefined)) {
          resolvedConfig.esbuild = { ...(resolvedConfig.esbuild || {}), charset: 'utf8' }
        }
        const build = resolvedConfig.build
        // 未显式配置 cssTarget 时固定 chrome61：lightningcss/esbuild 在该目标下保留 rgba() 与长写属性，
        // 不会压出 Skyline 不认的 #0000 / #rgba / #rrggbbaa、inset 与 gap 简写；宿主显式配置则尊重宿主。
        if (build && build.cssTarget === undefined) build.cssTarget = 'chrome61'
        const terserOptions = build?.terserOptions
        if (!hostSetAscii && build && build.minify === 'terser' && terserOptions) {
          // Terser 禁止同时存在 output 与 format（即便其中一个是空对象）。
          const next = { ...terserOptions }
          if (terserOptions.format) {
            next.format = { ...terserOptions.format, ascii_only: false }
            delete next.output
          } else {
            next.output = { ...(terserOptions.output || {}), ascii_only: false }
            delete next.format
          }
          build.terserOptions = next
        }
      },
    })
    // resolveId 必须 pre：包子路径有物理 stub（dist/config/generated.js），
    // normal 顺序会被真实解析抢先，虚拟模块失效。
    viteConfig.plugins.push({
      name: `${PLUGIN_NAME}:virtual`,
      enforce: 'pre',
      resolveId(id) {
        if (id === VIRTUAL_ID) return RESOLVED_ID
        if (id === RESOLVED_ID) return id
        if (id === ICON_HOST_VIRTUAL_ID) return ICON_HOST_RESOLVED_ID
        if (id === ICON_HOST_RESOLVED_ID) return id
        return null
      },
      load(id) {
        if (id === RESOLVED_ID) return assets().runtimeJs
        if (id === ICON_HOST_RESOLVED_ID) return assets().hostIcons.js
        return null
      },
    })
    // 分享开关只按页面自身声明注入：仅微信端，页面自己写了 share / useShare（或列在 sharePages 白名单），
    // 或自己写了 Taro 分享生命周期字面量时补 enableShareAppMessage；其他页面保持原生默认。
    viteConfig.plugins.push({
      name: `${PLUGIN_NAME}:share-config`,
      enforce: 'post',
      transform(code, id) {
        if (process.env.TARO_ENV !== 'weapp') return null
        const suffix = '?page-loader=true'
        if (!id.endsWith(suffix)) return null
        const raw = id.startsWith('\0') ? id.slice(1) : id
        const pageFile = raw.slice(0, -suffix.length)
        const analysis = analyzePageShare(pageFile)
        // 页面自己写了分享生命周期时也要注入开关：否则 Taro 不会注册 config.onShareAppMessage，
        // 宿主自己的回调永远不会被调用（库不接管该页的返回值）。
        if (!analysis.declares && !analysis.customHook && !matchesSharePages(pageFile, projectRoot, sharePages)) return null
        const next = applyEnableShareAppMessage(code, pageFile)
        if (next === code) return null
        return { code: next, map: null }
      },
    })
    // 输出钩子保持 normal：必须在 Taro emit 插件之后跑，否则 bundle['app.json'] 还没生成。
    viteConfig.plugins.push({
      name: `${PLUGIN_NAME}:emit`,

      buildStart() {
        if (typeof this.addWatchFile === 'function') {
          this.addWatchFile(configFile)
          this.addWatchFile(defaults)
          for (const file of assets().hostIcons.files) this.addWatchFile(file)
        }
        generate('Vite buildStart')
      },

      watchChange(id) {
        const changed = path.resolve(String(id).split('?')[0])
        if (changed === configFile || (cached?.hostIcons?.files ?? []).includes(changed)) {
          cached = null
          cachedKey = null
          generate('kit.config.mjs 或自定义图标 CSS 变更')
        }
      },

      generateBundle(_options, bundle) {
        const { theme, themeCss, themeJson, hostIcons } = assets()

        // 主题基础样式按 kit.config.mjs 的 theme 从库产物注入，消费方无需写主题 import：
        // 前插让宿主自己 app.scss 的定制可覆盖库默认，后插宿主差异层让 kit.config 差异胜出。
        const appOriginKey = Object.keys(bundle).find((name) => /^app-origin\.[^.]+$/.test(name))
        const appOrigin = appOriginKey ? bundle[appOriginKey] : undefined
        if (appOrigin && appOrigin.type === 'asset') {
          const before = typeof appOrigin.source === 'string'
            ? appOrigin.source
            : Buffer.from(appOrigin.source).toString('utf8')
          const themeBase = assertInjectRpx(
            fs.readFileSync(resolveThemeCss(theme), 'utf8'),
            `主题基础样式 ${theme}`,
          )
          const iconCss = hostIcons.css === ''
            ? ''
            : `\n${assertInjectRpx(hostIcons.css, '宿主自定义图标样式')}`
          appOrigin.source = `${themeBase}\n${before}\n${assertInjectRpx(themeCss, '宿主主题覆盖层')}${iconCss}`
        } else if (bundle['app.json']) {
          throw new Error('[mp-taro-kit/plugin] 产物缺少 app-origin 样式层，无法注入主题样式')
        }

        // app.json 只在小程序产物里出现；H5 没有 app.json，跳过小程序专属产物。
        if (!bundle['app.json']) return

        // theme.json 只在宿主开了 darkmode 时才需要：开关归宿主 app.config.ts，
        // themeLocation 不能由宿主写（Taro 内置通道会去 src 读文件），所以留在生成期补。
        const appJson = bundle['app.json']
        if (appJson.type !== 'asset') return
        const before = typeof appJson.source === 'string'
          ? appJson.source
          : Buffer.from(appJson.source).toString('utf8')
        let json
        try {
          json = JSON.parse(before)
        } catch (error) {
          throw new Error(`[mp-taro-kit/plugin] app.json 解析失败：${error.message}`)
        }
        if (opts.disableScroll !== false) applyDisableScroll(bundle, json)
        applyNavigationStyleMeta(bundle, json)
        if (applyWindowTheme(json)) {
          this.emitFile({ type: 'asset', fileName: 'theme.json', source: themeJson })
        }
        const used = emitMotionAssets(bundle, this.emitFile.bind(this), path.resolve(__dirname, 'native'))
        applyMotionUsingComponents(json, used)
        appJson.source = JSON.stringify(json, null, 2)

        const babelSync = syncBabelSettingIgnore(projectRoot, bundle)
        if (babelSync.distConfig && babelSync.added.length > 0) {
          const distConfigSource = `${JSON.stringify(babelSync.distConfig, null, 2)}\n`
          const existingDistConfig = bundle['project.config.json']
          if (existingDistConfig && existingDistConfig.type === 'asset') {
            existingDistConfig.source = distConfigSource
          } else {
            this.emitFile({ type: 'asset', fileName: 'project.config.json', source: distConfigSource })
          }
        }
        // 固定 cssTarget: chrome61 保 rgba/长写属性时，lightningcss 会为标准 mask-{image,repeat,size}
        // 自动补 -webkit-mask-* 前缀；仅在同声明块存在标准 mask-* 时精准剥离，不误伤消费方独立手写项或注释/字符串。
        for (const output of Object.values(bundle)) {
          if (output?.type !== 'asset') continue
          const fileName = output.fileName || ''
          if (!/\.(?:css|wxss)$/.test(fileName)) continue
          const source = typeof output.source === 'string'
            ? output.source
            : Buffer.from(output.source).toString('utf8')
          const next = stripAutoWebkitMaskPrefixes(source)
          if (next !== source) output.source = next
        }
      },
    })
  })
}

// 纯函数单独暴露给回归测试；插件默认导出不变。
module.exports.applyWindowTheme = applyWindowTheme
module.exports.applyDisableScroll = applyDisableScroll
module.exports.collectNavigationStyles = collectNavigationStyles
module.exports.applyNavigationStyleMeta = applyNavigationStyleMeta
module.exports.stripAutoWebkitMaskPrefixes = stripAutoWebkitMaskPrefixes
module.exports.analyzePageShare = analyzePageShare
module.exports.applyEnableShareAppMessage = applyEnableShareAppMessage
module.exports.normalizeSharePages = normalizeSharePages
module.exports.matchesSharePages = matchesSharePages
module.exports.assertInjectRpx = assertInjectRpx
module.exports.ensureCompileWorklet = ensureCompileWorklet
module.exports.collectBabelIgnoreEntries = collectBabelIgnoreEntries
module.exports.syncBabelSettingIgnore = syncBabelSettingIgnore
module.exports.registerMotionComponents = registerMotionComponents
module.exports.emitMotionAssets = emitMotionAssets
module.exports.applyMotionUsingComponents = applyMotionUsingComponents
