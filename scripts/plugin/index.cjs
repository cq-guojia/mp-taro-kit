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


const SHARE_SOURCE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']

function isFile(file) {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

function resolveLocalImport(fromFile, specifier) {
  if (!specifier.startsWith('.') && !path.isAbsolute(specifier)) return null
  const clean = specifier.split('?')[0].split('#')[0]
  const base = path.isAbsolute(clean) ? clean : path.resolve(path.dirname(fromFile), clean)
  const candidates = [base]
  const ext = path.extname(base)
  if (ext !== '') candidates.push(base.slice(0, -ext.length))
  for (const item of [...candidates]) {
    if (ext === '.js' || ext === '.jsx') {
      for (const targetExt of SHARE_SOURCE_EXTS) candidates.push(item + targetExt)
    }
  }
  for (const suffix of SHARE_SOURCE_EXTS) {
    for (const item of [...candidates]) {
      candidates.push(item.endsWith(suffix) ? item : item + suffix)
      candidates.push(path.join(item, `index${suffix}`))
    }
  }
  for (const candidate of candidates) {
    if (isFile(candidate)) return candidate
  }
  return null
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

function readImports(code) {
  const regex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g
  return [...code.matchAll(regex)].map((match) => match[1])
}

function fileDeclaresShare(code) {
  const usesBase = /\b(?:KitPageBase|KitComponentBase)\b/.test(code)
  const shareField = /(?:^|[{;}\n])\s*(?:(?:public|private|protected|static|readonly|override)\s+)*share\s*[?!]?\s*(?::\s*[^=;\n]+)?=(?!=)/m.test(code)
  if (usesBase && shareField) return true
  const hasUseShareCall = /\buseShare\s*\(/.test(code)
  const hasShareImport = /['"]mp-taro-kit\/share['"]/.test(code)
  const importsUseShareName =
    /(?:import|export)\s*\{[^}]*\buseShare\b[^}]*\}/.test(code) ||
    /(?:import|export)[^;\n]*\buseShare\b[^;\n]*from\s*['"]/.test(code)
  return hasUseShareCall && (hasShareImport || importsUseShareName)
}

/** 从页面出发扫局部依赖图：是否声明了分享、是否自己写了 Taro 分享生命周期。 */
function analyzePageShare(pageFile) {
  const visited = new Set()
  const result = { declares: false, customHook: false }
  function visit(file) {
    if (visited.has(file) || visited.size >= 500) return
    visited.add(file)
    let source
    try {
      source = fs.readFileSync(file, 'utf8')
    } catch {
      return
    }
    const code = stripComments(source)
    if (/\b(?:onShareAppMessage|useShareAppMessage)\b/.test(code)) result.customHook = true
    if (fileDeclaresShare(code)) result.declares = true
    for (const specifier of readImports(code)) {
      const target = resolveLocalImport(file, specifier)
      if (target !== null) visit(target)
    }
  }
  visit(pageFile)
  return result
}

/** 给 Taro 生成的页面加载模块注入 enableShareAppMessage，使页面拥有分享回调入口。 */
function applyEnableShareAppMessage(code) {
  if (code.includes('component.enableShareAppMessage = true')) return code
  const lines = code.split('\n')
  const index = lines.findIndex((line) => /(?:^|\s)(?:var\s+)?inst\s*=\s*Page\s*\(/.test(line))
  if (index >= 0) {
    lines.splice(index, 0, 'component.enableShareAppMessage = true')
    return lines.join('\n')
  }
  return `component.enableShareAppMessage = true\n${code}`
}

module.exports = function kitConfigPlugin(ctx, options) {
  const opts = options && typeof options === 'object' ? options : {}
  const projectRoot = path.resolve(opts.root || process.cwd())
  const configFile = path.resolve(projectRoot, opts.config || 'kit.config.mjs')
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
    // 分享开关只按页面声明注入：仅微信端，且页面（含本地依赖图）确实写了 share / useShare、
    // 自己又没有写 Taro 分享生命周期字面量时才补 enableShareAppMessage；其他页面保持原生默认。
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
        if (!analysis.declares || analysis.customHook) return null
        const next = applyEnableShareAppMessage(code)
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
module.exports.assertInjectRpx = assertInjectRpx
