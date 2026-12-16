// Taro 4 构建插件（CJS 真源）：统一配置生成挂在编译链内部，消费方日常零操作。
// 入口须能被 @tarojs/service 的 require(fPath) 直接加载；dist/plugin/index.mjs 由 build 生成包装。
//
// 新模式：宿主三件套不落消费方 src——runtime 配置走虚拟模块，主题覆盖层追加进 app-origin 样式层，
// theme.json 由 generateBundle emit。app.wxss 保持 Taro 原生纯 @import 入口：Skyline 只认文件头的 @import。
// CLI --print 以 stdout 输出内存 JSON，插件同步取用（CJS 无法同步 require ESM 生成器，spawnSync 是原生同步路径）。
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const PLUGIN_NAME = 'mptk-kit-config'
const VIRTUAL_ID = 'mp-taro-kit/config/generated'
const RESOLVED_ID = `\0${VIRTUAL_ID}`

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

const PX_UNIT = /-?(?:\d*\.\d+|\d+)px\b/

/**
 * 注入层晚于 pxtransform，长度必须已经是 rpx。这里只做守卫：还能扫到 px，
 * 说明库产物没重建或版本对不上——宁可构建失败，也不要静默上线一个整站放大一倍的站点。
 */
function assertInjectRpx(css, what) {
  const hit = PX_UNIT.exec(css)
  if (hit !== null) {
    throw new Error(
      `[mp-taro-kit/plugin] ${what} 仍含 px 长度（${hit[0]}）：注入层必须写 rpx，请重新构建库或升级 mp-taro-kit`,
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


function isFile(file) {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

/** 去掉注释但保留字符串，避免注释里的示例被当成页面声明。 */
function stripComments(source) {
  let out = ''
  let i = 0
  let quote = ''
  while (i < source.length) {
    const ch = source[i]
    const next = source[i + 1]
    if (quote !== '') {
      out += ch
      if (ch === '\\') {
        out += next ?? ''
        i += 2
        continue
      }
      if (ch === quote) quote = ''
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      out += ch
      i += 1
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1
      i += 2
      continue
    }
    out += ch
    i += 1
  }
  return out
}

/** 判断某个位置是否位于 class 体内：向前找最近的未闭合 `{`，看它前面是不是 class 头。 */
function isInsideClassBody(code, index) {
  let depth = 0
  for (let i = index - 1; i >= 0; i -= 1) {
    const char = code[i]
    if (char === '}') depth += 1
    else if (char === '{') {
      if (depth === 0) return /\bclass\b[^{};]*$/.test(code.slice(Math.max(0, i - 240), i))
      depth -= 1
    }
  }
  return false
}

/** 类字段 / `this.share =` / getter 三种写法都算声明；JSX 属性与解构默认值不算。 */
function declaresShareField(code) {
  if (/\bthis\.share\s*=(?!=)/.test(code)) return true
  if (/\bget\s+share\s*\(\s*\)/.test(code)) return true
  const field = /(?:(?:public|private|protected|static|readonly|override)\s+)*share\s*[?!]?\s*(?::[^=;\n]+)?=(?!=)/g
  for (const match of code.matchAll(field)) {
    if (isInsideClassBody(code, match.index)) return true
  }
  return false
}

function fileDeclaresShare(code) {
  const usesBase = /\b(?:KitPageBase|KitComponentBase)\b/.test(code)
  if (usesBase && declaresShareField(code)) return true
  // useShare 可能是别名导入：先取出从 mp-taro-kit/share 导入的本地名，再按本地名找调用
  const localNames = new Set()
  const importRegex = /(?:import|export)\s*\{([^}]*)\}\s*from\s*['"]mp-taro-kit\/share['"]/g
  for (const match of code.matchAll(importRegex)) {
    for (const part of match[1].split(',')) {
      const [imported, alias] = part.trim().split(/\s+as\s+/)
      if (imported === 'useShare') localNames.add(alias || imported)
    }
  }
  for (const name of localNames) {
    if (new RegExp(`\\b${name}\\s*\\(`).test(code)) return true
  }
  return false
}

/**
 * 只看页面自身源码：是否声明了分享、是否自己写了 Taro 分享生命周期。
 * 不扫本地依赖图——依赖图是代理判定，页面没声明分享、只要某个可复用依赖（页面基类 hook、
 * 分享按钮组件）里调过 useShare，就会被当成整页声明而误开分享菜单；反过来经中间基类间接
 * 继承 KitPageBase 的页面又判不出来。依赖里的分享归组件自己，页面级的开关只认页面自己。
 * 页面若走「本地页面基类统一声明分享」的写法，用插件选项 sharePages 显式列出。
 */
function analyzePageShare(pageFile) {
  let source
  try {
    source = fs.readFileSync(pageFile, 'utf8')
  } catch {
    return { declares: false, customHook: false }
  }
  const code = stripComments(source)
  return {
    declares: fileDeclaresShare(code),
    customHook: /\b(?:onShareAppMessage|useShareAppMessage)\b/.test(code),
  }
}

/**
 * 给 Taro 生成的页面加载模块注入 enableShareAppMessage，使页面拥有分享回调入口。
 * 注入点必须落在 `inst = Page(...)` / `inst = Component(...)` 之前；找不到调用点就跳过并告警，
 * 不再把语句硬拼到文件头——模板一变就会出现指向不存在标识符的语句。
 */
function applyEnableShareAppMessage(code, pageFile) {
  // 幂等：任何形式的既有赋值都算已注入（旧版本可能写成 enableShareAppMessage=true）
  if (/enableShareAppMessage\s*=/.test(code)) return code
  const lines = code.split('\n')
  // 行首锚定，避免把语句插进带 `var inst = Page(` 字样的字符串 / 模板字面量里
  const index = lines.findIndex((line) => /^\s*(?:var\s+|let\s+|const\s+)?inst\s*=\s*(?:Page|Component)\s*\(/.test(line))
  if (index >= 0) {
    const indent = (lines[index].match(/^\s*/) ?? [''])[0]
    lines.splice(index, 0, `${indent}component.enableShareAppMessage = true`)
    return lines.join('\n')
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

  function generate(reason) {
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
    return parsed
  }

  function assets() {
    if (cached === null) generate('首次取值')
    return cached
  }

  // 首次构建与 CI 一次性构建都在这里预热内存产物；早于 Sass / TS 读取虚拟模块。
  ctx.onBuildStart(() => generate('onBuildStart'))

  ctx.modifyViteConfig(({ viteConfig }) => {
    viteConfig.plugins = viteConfig.plugins || []
    // resolveId 必须 pre：包子路径有物理 stub（dist/config/generated.js），
    // normal 顺序会被真实解析抢先，虚拟模块失效。
    viteConfig.plugins.push({
      name: `${PLUGIN_NAME}:virtual`,
      enforce: 'pre',
      resolveId(id) {
        if (id === VIRTUAL_ID) return RESOLVED_ID
        if (id === RESOLVED_ID) return id
        return null
      },
      load(id) {
        if (id !== RESOLVED_ID) return null
        return assets().runtimeJs
      },
    })
    // 分享开关只按页面自身声明注入：仅微信端，页面自己写了 share / useShare（或列在 sharePages 白名单），
    // 且没有自己写 Taro 分享生命周期字面量时才补 enableShareAppMessage；其他页面保持原生默认。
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
        }
        generate('Vite buildStart')
      },

      watchChange(id) {
        const changed = path.resolve(String(id).split('?')[0])
        if (changed === configFile) {
          cached = null
          generate('kit.config.mjs 变更')
        }
      },

      generateBundle(_options, bundle) {
        const { theme, themeCss, themeJson } = assets()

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
          appOrigin.source = `${themeBase}\n${before}\n${assertInjectRpx(themeCss, '宿主主题覆盖层')}`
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
        if (!applyWindowTheme(json)) return
        this.emitFile({ type: 'asset', fileName: 'theme.json', source: themeJson })
        appJson.source = JSON.stringify(json, null, 2)
      },
    })
  })
}

// 纯函数单独暴露给回归测试；插件默认导出不变。
module.exports.applyWindowTheme = applyWindowTheme
module.exports.analyzePageShare = analyzePageShare
module.exports.applyEnableShareAppMessage = applyEnableShareAppMessage
module.exports.normalizeSharePages = normalizeSharePages
module.exports.matchesSharePages = matchesSharePages
module.exports.assertInjectRpx = assertInjectRpx
