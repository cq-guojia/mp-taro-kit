// Taro 4 构建插件（CJS 真源）：统一配置生成挂在编译链内部，消费方日常零操作。
// 入口须能被 @tarojs/service 的 require(fPath) 直接加载；dist/plugin/index.mjs 由 build 生成包装。
//
// 新模式：宿主三件套不落消费方 src——runtime 配置走虚拟模块，主题覆盖层追加进 app-origin 样式层，
// theme.json 由 generateBundle emit。app.wxss 保持 Taro 原生纯 @import 入口：Skyline 只认文件头的 @import。
// CLI --print 以 stdout 输出内存 JSON，插件同步取用（CJS 无法同步 require ESM 生成器，spawnSync 是原生同步路径）。
const { spawnSync } = require('node:child_process')
const path = require('node:path')

const PLUGIN_NAME = 'mptk-kit-config'
const VIRTUAL_ID = 'mp-taro-kit/config/generated'
const RESOLVED_ID = `\0${VIRTUAL_ID}`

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
        // app.json 只在小程序产物里出现；H5 没有 app.json，跳过小程序专属产物。
        if (!bundle['app.json']) return
        const { themeCss, themeJson } = assets()

        // 覆盖层追加到被 import 的实际样式层（app-origin.wxss）尾部：
        // Taro 把 app.css 改写成纯 @import 入口，前置 CSS 块会把 @import 推离文件头，
        // Skyline 直接忽略整份全局样式；追加到末尾既保住入口形态，也让宿主差异覆盖库默认值。
        const appOriginKey = Object.keys(bundle).find((name) => /^app-origin\.[^.]+$/.test(name))
        const appOrigin = appOriginKey ? bundle[appOriginKey] : undefined
        if (appOrigin && appOrigin.type === 'asset') {
          const before = typeof appOrigin.source === 'string'
            ? appOrigin.source
            : Buffer.from(appOrigin.source).toString('utf8')
          appOrigin.source = `${before}\n${themeCss}`
        }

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
