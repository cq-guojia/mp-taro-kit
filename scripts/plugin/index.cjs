// Taro 4 构建插件（CJS 真源）：统一配置生成挂在编译链内部，消费方日常零操作。
// 入口须能被 @tarojs/service 的 require(fPath) 直接加载；dist/plugin/index.mjs 由 build 生成包装。
//
// 新模式：宿主三件套不落消费方 src——runtime 配置走虚拟模块，主题覆盖层前置进 app.css，
// theme.json 由 generateBundle emit。CLI --print 以 stdout 输出内存 JSON，插件同步取用
// （CJS 无法同步 require ESM 生成器，spawnSync 是原生同步路径）。
const { spawnSync } = require('node:child_process')
const path = require('node:path')

const PLUGIN_NAME = 'mptk-kit-config'
const VIRTUAL_ID = 'mp-taro-kit/config/generated'
const RESOLVED_ID = `\0${VIRTUAL_ID}`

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

        // 覆盖层前置进 app.css：generateBundle 阶段 bundle 键是 app.css，
        // Taro 后续把它落成 app.wxss，改 source 直接反映到产物首行，不走 writeBundle 改磁盘。
        const appCss = bundle['app.css']
        if (appCss && appCss.type === 'asset') {
          const before = typeof appCss.source === 'string'
            ? appCss.source
            : Buffer.from(appCss.source).toString('utf8')
          appCss.source = `${themeCss}\n${before}`
        }

        // theme.json：appConfig 不能带 themeLocation，否则 Taro 内置通道从 src 读文件再 emit，
        // 与这里 emit 的同名资产冲突并被覆盖。改在生成期补 app.json 字段。
        this.emitFile({ type: 'asset', fileName: 'theme.json', source: themeJson })
        const appJson = bundle['app.json']
        if (appJson && appJson.type === 'asset') {
          const before = typeof appJson.source === 'string'
            ? appJson.source
            : Buffer.from(appJson.source).toString('utf8')
          try {
            const json = JSON.parse(before)
            json.darkmode = true
            json.themeLocation = 'theme.json'
            // theme.json 的 @ 变量必须由 app.json 的 window 字段引用，窗口底色才会随系统主题生效。
            if (!json.window) json.window = {}
            const window = json.window
            window.backgroundColor = '@bgColor'
            window.backgroundColorTop = '@bgColor'
            window.backgroundColorBottom = '@bgColor'
            window.backgroundTextStyle = '@bgTxtStyle'
            window.navigationBarBackgroundColor = '@navBgColor'
            window.navigationBarTextStyle = '@navTxtStyle'
            appJson.source = JSON.stringify(json, null, 2)
          } catch (error) {
            throw new Error(`[mp-taro-kit/plugin] app.json 解析失败：${error.message}`)
          }
        }
      },
    })
  })
}
