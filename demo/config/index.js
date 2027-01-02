// Taro 4 工程配置。sourceRoot 固定为 src：app.tsx / app.config.ts / pages 都相对它解析。
// 入口配置的真源在根目录 app.config.ts，由 src/app.config.ts 转发给编译器。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const libPkg = JSON.parse(readFileSync(path.resolve(here, '../../package.json'), 'utf8'))

// config/index.js 由 Node 原生 ESM 加载，import ../app.config.ts 会因它无扩展名 import catalog 而解析失败；
// 改读配置文本取 renderer，保持 app.config.ts 为渲染引擎唯一真源；取值失败时首页显示 unknown 而非误报。
const appConfigSource = readFileSync(path.resolve(here, '../app.config.ts'), 'utf8')
const renderer = /\brenderer:\s*['"]([^'"]+)['"]/.exec(appConfigSource)?.[1] ?? 'unknown'
const rendererLabel = renderer === 'skyline' ? 'Skyline' : renderer === 'webview' ? 'WebView' : renderer

// 编译号格式对齐参考项目：YYMMDD-HHMMSS-mmm（如 261109-203707-630）。
// shortcut: 编译号在构建进程启动时生成，watch 热更新不刷号，重启 dev 才换；要每次保存都换需改成 vite 插件逐次注入。
const pad = (value, size = 2) => String(value).padStart(size, '0')
const now = new Date()
const buildId = [
  `${String(now.getFullYear()).slice(2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}`,
  `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
  pad(now.getMilliseconds(), 3),
].join('-')

export default {
  projectName: 'mp-taro-kit-demo',
  // 一次性接入：统一配置生成器挂在编译链里，之后只改项目根 kit.config.mjs。
  plugins: ['mp-taro-kit/plugin'],
  // 库侧尺寸按 750 设计宽书写；默认 Taro 宿主无需自定义 designWidth。
  designWidth: 750,
  deviceRatio: {
    640: 2.34 / 2,
    750: 1,
    375: 2,
    828: 1.81 / 2,
  },
  sourceRoot: 'src',
  outputRoot: 'dist',
  framework: 'react',
  compiler: {
    type: 'vite',
    // Lightning CSS 是 Rust 实现的 CSS parser/transformer/minifier，也是 Vite 新版本与 Tailwind v4
    // 采用的构建链方向：体积更小、速度更快。它按 CSS 规范把 ::before 等价压成 :before，
    // Skyline 会提示建议双冒号；当前运行时仍按 CSS2 兼容写法渲染，用户已确认接受该 warning。
    // Taro 默认把 es6 作为 CSS target 传给 Vite，lightningcss 不接受该值，所以显式给 CSS 目标。
    vitePlugins: [
      {
        name: 'mptk-minify-css-with-lightningcss',
        config(viteConfig) {
          viteConfig.build = {
            ...(viteConfig.build ?? {}),
            cssMinify: 'lightningcss',
            // chrome61：保持 rgba() 与 top/right/bottom/left 长写，不压出 Skyline 不支持的
            // #0000 / #rgba / #rrggbbaa、inset 与 gap 简写。
            cssTarget: 'chrome61',
          }
        },
      },
    ],
  },
  defineConstants: {
    __MTPK_VERSION__: JSON.stringify(libPkg.version),
    __MTPK_BUILD_ID__: JSON.stringify(buildId),
    __MTPK_RENDERER__: JSON.stringify(rendererLabel),
  },
  mini: {
    // Sass 官方 charset 选项：发布 CSS 会被拼进 WXSS，不生成 @charset（Skyline 不支持该 at-rule）。
    sassLoaderOption: {
      charset: false,
    },
    postcss: {
      // Skyline 只认标准属性名，autoprefixer 的默认目标含旧 Firefox / iOS / WebKit，
      // 会补出 -moz-column-gap 与 -webkit-mask-* 并被逐条警告。按当前微信 WebView 内核
      // 对齐最低支持版本：iOS WKWebView 15.4+、Android XWeb 120+、工具链 Chromium 120+。
      autoprefixer: {
        enable: true,
        config: {
          overrideBrowserslist: ['ios_saf >= 15.4', 'and_chr >= 120', 'chrome >= 120'],
        },
      },
      pxtransform: {
        enable: true,
        config: {},
      },
      cssModules: {
        enable: false,
        config: {
          namingPattern: 'module',
          generateScopedName: '[name]__[local]___[hash:base64:5]',
        },
      },
    },
  },
}
