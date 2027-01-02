// 配置真源（v3 作者面）。七个顶层键按「打包 → 源 → 颜色决策 → 其它刻度 → 组件 → 运行 / 平台」组织：
//   theme       构建期主题样式打包模式；primitives 原始色板；semantic 随主题的全局颜色；
//   foundation  不随主题的刻度与内部常量；component 每个组件一个命名空间；
//   runtime     JS 运行时默认；platform    微信窗口与页面壳。
// 叶子键就是最终公共名，分组只做导航、不参与改名；新增键必须落在已注册的组件命名空间里。
// 本文件只放数据，export default 直接导出作者树；归一化成生成器吃的十组 IR 在 scripts/lib/kit-config-shape.mjs，
// 由 scripts/lib/kit-config.mjs 的 generate() 统一完成 —— 库默认表与宿主差异文件因此是同一个形状。
// 长度值按 Taro 默认 designWidth: 750 书写（1px→1rpx，旧 375 稿 1pt 对应这里 2px）；0px 零基线不翻倍。
export default {
  schemaVersion: 4,

  // 构建期主题样式打包模式：'auto' 明暗两套都打并支持切换（默认）；'light' / 'dark' 只打对应一套，不可切换。
  theme: 'auto',

  "primitives": {  // 基础色板：明暗各一套，语义色用 @name 引用，值只写一次
    "light": {  // 明色色板：浅底深字场景使用的 20 个基色
      "blue": "#3b5bdb",   // 基础蓝：品牌主色，业务色与控件激活色同源
      "green": "#22c55e",  // 基础绿：成功态语义色
      "orange": "#f59e0b", // 基础橙：警告态语义色
      "red": "#ec1313",    // 基础红：危险态语义色
      "purple": "#9333ea", // 基础紫：扩展语义色
      "cyan": "#0e7490",   // 基础青：扩展语义色
      "pink": "#db2777",   // 基础粉：扩展语义色
      "teal": "#0f766e",   // 基础蓝绿：扩展语义色
      "gray-1": "#f7f8fa", // 中性灰 1 级：最浅一级背景
      "gray-2": "#f2f3f5", // 中性灰 2 级：页面底色 / 次级背景
      "gray-3": "#e9ecf1", // 中性灰 3 级：分隔面 / 轨道底
      "gray-4": "#dcdee0", // 中性灰 4 级：较深底色
      "gray-5": "#c8c9cc", // 中性灰 5 级：禁用态 / 弱元素
      "gray-6": "#969799", // 中性灰 6 级：次级图标
      "gray-7": "#767d87", // 中性灰 7 级：三级文字
      "gray-solid": "#6f7682", // 实心中性底：Tag / Button 默认实心共用，白字 4.58:1
      "gray-8": "#3b434d", // 中性灰 8 级：深色面 / 强调文字
      "white": "#fff",     // 纯白：卡片与控件底色
      "ink-1": "#323233",  // 墨色 1 级：主文字，取 Vant 4 --van-text-color，避开纯黑观感
      "ink-2": "#5c6370",  // 墨色 2 级：次级文字
      "ink-3": "#9aa1ab",  // 墨色 3 级：占位符与弱文字
    },
    "dark": {  // 暗色色板：深底浅字场景使用的 20 个基色
      "blue": "#6b8afd",   // 基础蓝：品牌主色，业务色与控件激活色同源
      "green": "#34d399",  // 基础绿：成功态语义色
      "orange": "#fbbf24", // 基础橙：警告态语义色
      "red": "#ff5c5c",    // 基础红：危险态语义色
      "purple": "#c084fc", // 基础紫：扩展语义色
      "cyan": "#22d3ee",   // 基础青：扩展语义色
      "pink": "#f472b6",   // 基础粉：扩展语义色
      "teal": "#2dd4bf",   // 基础蓝绿：扩展语义色
      "gray-1": "#15181c", // 中性灰 1 级：最浅一级背景
      "gray-2": "#1f2329", // 中性灰 2 级：页面底色 / 次级背景
      "gray-3": "#262b32", // 中性灰 3 级：分隔面 / 轨道底
      "gray-4": "#2d333b", // 中性灰 4 级：较深底色
      "gray-5": "#3b434d", // 中性灰 5 级：禁用态 / 弱元素
      "gray-6": "#626a75", // 中性灰 6 级：次级图标
      "gray-7": "#858d98", // 中性灰 7 级：三级文字
      "gray-solid": "#626a75", // 实心中性底：暗档沿用 gray-6，白字 5.47:1
      "gray-8": "#a9b0ba", // 中性灰 8 级：深色面 / 强调文字
      "white": "#fff",     // 纯白：卡片与控件底色
      "ink-1": "#e6e8eb",  // 墨色 1 级：主文字
      "ink-2": "#a9b0ba",  // 墨色 2 级：次级文字
      "ink-3": "#858d98",  // 墨色 3 级：占位符与弱文字
    },
  },

  "semantic": {
    "light": {
      "palette": {
        "--mptk-gray-1": "@gray-1",                      // 语义灰 1 级：组件可直接引用的中性色
        "--mptk-gray-2": "@gray-2",                      // 语义灰 2 级：组件可直接引用的中性色
        "--mptk-gray-3": "@gray-3",                      // 语义灰 3 级：组件可直接引用的中性色
        "--mptk-gray-4": "@gray-4",                      // 语义灰 4 级：组件可直接引用的中性色
        "--mptk-gray-5": "@gray-5",                      // 语义灰 5 级：组件可直接引用的中性色
        "--mptk-gray-6": "@gray-6",                      // 语义灰 6 级：组件可直接引用的中性色
        "--mptk-gray-7": "@gray-7",                      // 语义灰 7 级：组件可直接引用的中性色
        "--mptk-gray-8": "@gray-8",                      // 语义灰 8 级：组件可直接引用的中性色
        // 色相档：主色只在 primitives 写一次，悬停 / 按下 / 浅底都由它算。
        // 明档向黑压暗（悬停 15% / 按下 30%），浅底取主色 8% 透明度。
        "--mptk-blue": "@blue",                        // 蓝·主色：色板派生出的语义色档
        "--mptk-blue-hover": { derive: 'mix', from: '--mptk-blue', toward: '#000', amount: 0.15 },  // 蓝·悬停态：主色向黑混 15%
        "--mptk-blue-active": { derive: 'mix', from: '--mptk-blue', toward: '#000', amount: 0.3 },  // 蓝·按下态：主色向黑混 30%
        "--mptk-blue-soft": { derive: 'soft', from: '--mptk-blue', alpha: 0.08 },                   // 蓝·浅色底：主色 8% 透明
        "--mptk-green": "@green",                      // 绿·主色：色板派生出的语义色档
        "--mptk-green-hover": { derive: 'mix', from: '--mptk-green', toward: '#000', amount: 0.15 },
        "--mptk-green-active": { derive: 'mix', from: '--mptk-green', toward: '#000', amount: 0.3 },
        "--mptk-green-soft": { derive: 'soft', from: '--mptk-green', alpha: 0.08 },
        "--mptk-orange": "@orange",                    // 橙·主色：色板派生出的语义色档
        "--mptk-orange-hover": { derive: 'mix', from: '--mptk-orange', toward: '#000', amount: 0.15 },
        "--mptk-orange-active": { derive: 'mix', from: '--mptk-orange', toward: '#000', amount: 0.3 },
        "--mptk-orange-soft": { derive: 'soft', from: '--mptk-orange', alpha: 0.08 },
        "--mptk-red": "@red",                          // 红·主色：色板派生出的语义色档
        "--mptk-red-hover": { derive: 'mix', from: '--mptk-red', toward: '#000', amount: 0.15 },
        "--mptk-red-active": { derive: 'mix', from: '--mptk-red', toward: '#000', amount: 0.3 },
        "--mptk-red-soft": { derive: 'soft', from: '--mptk-red', alpha: 0.08 },
        "--mptk-purple": "@purple",                    // 紫·主色：色板派生出的语义色档
        "--mptk-purple-hover": { derive: 'mix', from: '--mptk-purple', toward: '#000', amount: 0.15 },
        "--mptk-purple-active": { derive: 'mix', from: '--mptk-purple', toward: '#000', amount: 0.3 },
        "--mptk-purple-soft": { derive: 'soft', from: '--mptk-purple', alpha: 0.08 },
        "--mptk-cyan": "@cyan",                        // 青·主色：色板派生出的语义色档
        "--mptk-cyan-hover": { derive: 'mix', from: '--mptk-cyan', toward: '#000', amount: 0.15 },
        "--mptk-cyan-active": { derive: 'mix', from: '--mptk-cyan', toward: '#000', amount: 0.3 },
        "--mptk-cyan-soft": { derive: 'soft', from: '--mptk-cyan', alpha: 0.08 },
        "--mptk-pink": "@pink",                        // 粉·主色：色板派生出的语义色档
        "--mptk-pink-hover": { derive: 'mix', from: '--mptk-pink', toward: '#000', amount: 0.15 },
        "--mptk-pink-active": { derive: 'mix', from: '--mptk-pink', toward: '#000', amount: 0.3 },
        "--mptk-pink-soft": { derive: 'soft', from: '--mptk-pink', alpha: 0.08 },
        "--mptk-teal": "@teal",                        // 蓝绿·主色：色板派生出的语义色档
        "--mptk-teal-hover": { derive: 'mix', from: '--mptk-teal', toward: '#000', amount: 0.15 },
        "--mptk-teal-active": { derive: 'mix', from: '--mptk-teal', toward: '#000', amount: 0.3 },
        "--mptk-teal-soft": { derive: 'soft', from: '--mptk-teal', alpha: 0.08 },
      },
      "role": {
        "--mptk-fg": "@ink-1",                               // 一级文字色：正文与标题
        "--mptk-fg-2": "@ink-2",                             // 二级文字色：说明与副标题
        "--mptk-fg-3": "@gray-7",                            // 三级文字色：辅助信息
        "--mptk-fg-4": "@ink-3",                             // 四级文字色：占位符与禁用文案
        "--mptk-surface-1": "@white",                        // 一级面：卡片底色
        "--mptk-surface-elevated": "@white",                 // 抬升面：弹窗 / 浮层容器底色，明档与一级面同色
        "--mptk-surface-2": "@gray-1",                       // 二级面：分组背景
        "--mptk-surface-3": "@gray-3",                       // 三级面：内嵌区块
        "--mptk-surface-base": "@gray-2",                    // 页面底色：与 window.bgColor 同源，避免首帧白闪
        "--mptk-border-faint": "rgba(0, 0, 0, .04)",         // 极浅描边：几乎不可见的分界
        "--mptk-border": "rgba(0, 0, 0, .10)",               // 常规描边：卡片外框 / 输入边框
        "--mptk-border-strong": "rgba(0, 0, 0, .12)",        // 强调描边：悬停 / 聚焦
        "--mptk-business": "@blue",                          // 业务主色：跟随基础蓝
        "--mptk-success": "@green",                          // 成功语义色
        "--mptk-warning": "@orange",                         // 警告语义色
        "--mptk-danger": "@red",                             // 危险语义色
        // 语义浅底：与语义色一一对应（宿主换品牌色时同步换这两条，别让底和字打架）
        "--mptk-business-soft": "var(--mptk-blue-soft)",     // 业务浅底：跟随业务主色
        "--mptk-success-soft": "var(--mptk-green-soft)",     // 成功浅底：跟随成功色
        "--mptk-warning-soft": "var(--mptk-orange-soft)",    // 警告浅底：跟随警告色
        "--mptk-danger-soft": "var(--mptk-red-soft)",        // 危险浅底：跟随危险色
        "--mptk-default-soft": "var(--mptk-gray-1)",         // 中性浅底：明色取最浅灰
        "--mptk-neutral-solid": "@gray-solid", // 中性实心底：Tag / Button 默认实心共用，明档深到能撑白字
        "--mptk-fg-on-business": { derive: 'onSolid', from: '--mptk-business' }, // 业务实心底上的字：按底色算对比度，构建期发射字面量
        "--mptk-fg-on-neutral-solid": { derive: 'onSolid', from: '--mptk-neutral-solid' }, // 中性实心底上的字：按底色派生，明档白字 4.58:1
        "--mptk-fg-on-success": { derive: 'onSolid', from: '--mptk-success' },   // 成功实心底上的字：同上
        "--mptk-fg-on-warning": { derive: 'onSolid', from: '--mptk-warning' },   // 警告实心底上的字：同上
        "--mptk-fg-on-danger": { derive: 'onSolid', from: '--mptk-danger' },     // 危险实心底上的字：同上
        "--mptk-border-opaque": "@gray-5",                   // 不透明描边：画在不确定底色上（开关轨道 / 分段器），不能用半透明 border
        "--mptk-icon-fg": "@gray-8",                         // 纯色图标色：不带底色的 inline 图标，明档取深墨
        "--mptk-control-blue": "@blue",                      // 控件色·蓝：color 属性可选值
        "--mptk-control-green": "@green",                    // 控件色·绿：color 属性可选值
        "--mptk-control-orange": "@orange",                  // 控件色·橙：color 属性可选值
        "--mptk-control-red": "@red",                        // 控件色·红：color 属性可选值
        "--mptk-control-on-blue": { derive: 'onSolid', from: '--mptk-blue' },     // 蓝实心底上的字
        "--mptk-control-on-green": { derive: 'onSolid', from: '--mptk-green' },   // 绿实心底上的字
        "--mptk-control-on-orange": { derive: 'onSolid', from: '--mptk-orange' }, // 橙实心底上的字
        "--mptk-control-on-red": { derive: 'onSolid', from: '--mptk-red' },       // 红实心底上的字
        "--mptk-control-active": "var(--mptk-control-blue)", // 控件激活色：默认跟随 control-blue
        "--mptk-control-track": "@gray-3",                   // Switch / Segmented 轨道底色
        "--mptk-control-thumb": "#fff",                      // Switch 滑块底色
        "--mptk-control-thumb-dim": "@gray-5",               // Switch 滑块禁用态底色
        "--mptk-control-on": "var(--mptk-control-on-blue)",  // 控件默认蓝色主色上的字：跟随派生结果，深色档会自动转深墨
        "--mptk-control-thumb-fg": "#1f2328",                // 滑块内图标 / 勾选色
      },
    },
    "dark": {
      "palette": {
        "--mptk-gray-1": "@gray-1",                       // 语义灰 1 级：组件可直接引用的中性色
        "--mptk-gray-2": "@gray-2",                       // 语义灰 2 级：组件可直接引用的中性色
        "--mptk-gray-3": "@gray-3",                       // 语义灰 3 级：组件可直接引用的中性色
        "--mptk-gray-4": "@gray-4",                       // 语义灰 4 级：组件可直接引用的中性色
        "--mptk-gray-5": "@gray-5",                       // 语义灰 5 级：组件可直接引用的中性色
        "--mptk-gray-6": "@gray-6",                       // 语义灰 6 级：组件可直接引用的中性色
        "--mptk-gray-7": "@gray-7",                       // 语义灰 7 级：组件可直接引用的中性色
        "--mptk-gray-8": "@gray-8",                       // 语义灰 8 级：组件可直接引用的中性色
        // 色相档：主色只在 primitives 写一次，悬停 / 按下 / 浅底都由它算。
        // 暗档向白提亮（悬停 23% / 按下 44%），浅底取主色 12% 透明度。
        "--mptk-blue": "@blue",                      // 蓝·主色：色板派生出的语义色档
        "--mptk-blue-hover": { derive: 'mix', from: '--mptk-blue', toward: '#fff', amount: 0.23 },  // 蓝·悬停态：主色向白混 23%
        "--mptk-blue-active": { derive: 'mix', from: '--mptk-blue', toward: '#fff', amount: 0.44 },  // 蓝·按下态：主色向白混 44%
        "--mptk-blue-soft": { derive: 'soft', from: '--mptk-blue', alpha: 0.12 },                    // 蓝·浅色底：主色 12% 透明
        "--mptk-green": "@green",                    // 绿·主色：色板派生出的语义色档
        "--mptk-green-hover": { derive: 'mix', from: '--mptk-green', toward: '#fff', amount: 0.23 },
        "--mptk-green-active": { derive: 'mix', from: '--mptk-green', toward: '#fff', amount: 0.44 },
        "--mptk-green-soft": { derive: 'soft', from: '--mptk-green', alpha: 0.12 },
        "--mptk-orange": "@orange",                  // 橙·主色：色板派生出的语义色档
        "--mptk-orange-hover": { derive: 'mix', from: '--mptk-orange', toward: '#fff', amount: 0.23 },
        "--mptk-orange-active": { derive: 'mix', from: '--mptk-orange', toward: '#fff', amount: 0.44 },
        "--mptk-orange-soft": { derive: 'soft', from: '--mptk-orange', alpha: 0.12 },
        "--mptk-red": "@red",                        // 红·主色：色板派生出的语义色档
        "--mptk-red-hover": { derive: 'mix', from: '--mptk-red', toward: '#fff', amount: 0.23 },
        "--mptk-red-active": { derive: 'mix', from: '--mptk-red', toward: '#fff', amount: 0.44 },
        "--mptk-red-soft": { derive: 'soft', from: '--mptk-red', alpha: 0.12 },
        "--mptk-purple": "@purple",                  // 紫·主色：色板派生出的语义色档
        "--mptk-purple-hover": { derive: 'mix', from: '--mptk-purple', toward: '#fff', amount: 0.23 },
        "--mptk-purple-active": { derive: 'mix', from: '--mptk-purple', toward: '#fff', amount: 0.44 },
        "--mptk-purple-soft": { derive: 'soft', from: '--mptk-purple', alpha: 0.12 },
        "--mptk-cyan": "@cyan",                      // 青·主色：色板派生出的语义色档
        "--mptk-cyan-hover": { derive: 'mix', from: '--mptk-cyan', toward: '#fff', amount: 0.23 },
        "--mptk-cyan-active": { derive: 'mix', from: '--mptk-cyan', toward: '#fff', amount: 0.44 },
        "--mptk-cyan-soft": { derive: 'soft', from: '--mptk-cyan', alpha: 0.12 },
        "--mptk-pink": "@pink",                      // 粉·主色：色板派生出的语义色档
        "--mptk-pink-hover": { derive: 'mix', from: '--mptk-pink', toward: '#fff', amount: 0.23 },
        "--mptk-pink-active": { derive: 'mix', from: '--mptk-pink', toward: '#fff', amount: 0.44 },
        "--mptk-pink-soft": { derive: 'soft', from: '--mptk-pink', alpha: 0.12 },
        "--mptk-teal": "@teal",                      // 蓝绿·主色：色板派生出的语义色档
        "--mptk-teal-hover": { derive: 'mix', from: '--mptk-teal', toward: '#fff', amount: 0.23 },
        "--mptk-teal-active": { derive: 'mix', from: '--mptk-teal', toward: '#fff', amount: 0.44 },
        "--mptk-teal-soft": { derive: 'soft', from: '--mptk-teal', alpha: 0.12 },
      },
      "role": {
        "--mptk-fg": "@ink-1",                               // 一级文字色：正文与标题
        "--mptk-fg-2": "@ink-2",                             // 二级文字色：说明与副标题
        "--mptk-fg-3": "@gray-7",                            // 三级文字色：辅助信息
        "--mptk-fg-4": "@ink-3",                             // 四级文字色：占位符与禁用文案
        "--mptk-surface-1": "@gray-2",                       // 一级面：卡片底色
        "--mptk-surface-elevated": "@gray-3",                // 抬升面：弹窗 / 浮层容器底色，暗档比页面底与一级面更亮，按 iOS base/elevated 分层
        "--mptk-surface-2": "@gray-3",                       // 二级面：分组背景
        "--mptk-surface-3": "@gray-4",                       // 三级面：内嵌区块
        "--mptk-surface-base": "@gray-1",                    // 页面底色：与 window.bgColor 同源，避免首帧白闪
        "--mptk-border-faint": "rgba(255, 255, 255, .04)",   // 极浅描边：几乎不可见的分界
        "--mptk-border": "rgba(255, 255, 255, .10)",         // 常规描边：卡片外框 / 输入边框
        "--mptk-border-strong": "rgba(255, 255, 255, .14)",  // 强调描边：悬停 / 聚焦
        "--mptk-business": "@blue",                          // 业务主色：跟随基础蓝
        "--mptk-success": "@green",                          // 成功语义色
        "--mptk-warning": "@orange",                         // 警告语义色
        "--mptk-danger": "@red",                             // 危险语义色
        "--mptk-business-soft": "var(--mptk-blue-soft)",     // 业务浅底：跟随业务主色
        "--mptk-success-soft": "var(--mptk-green-soft)",     // 成功浅底：跟随成功色
        "--mptk-warning-soft": "var(--mptk-orange-soft)",    // 警告浅底：跟随警告色
        "--mptk-danger-soft": "var(--mptk-red-soft)",        // 危险浅底：跟随危险色
        "--mptk-default-soft": "var(--mptk-gray-3)",         // 中性浅底：暗色取 3 级灰才看得见
        "--mptk-neutral-solid": "@gray-solid", // 中性实心底：Tag / Button 默认实心共用，暗档取灰 6
        "--mptk-fg-on-business": { derive: 'onSolid', from: '--mptk-business' }, // 业务实心底上的字：暗档底色不同，独立派生
        "--mptk-fg-on-neutral-solid": { derive: 'onSolid', from: '--mptk-neutral-solid' }, // 中性实心底上的字：暗档白字 5.47:1
        "--mptk-fg-on-success": { derive: 'onSolid', from: '--mptk-success' },   // 成功实心底上的字：同上
        "--mptk-fg-on-warning": { derive: 'onSolid', from: '--mptk-warning' },   // 警告实心底上的字：同上
        "--mptk-fg-on-danger": { derive: 'onSolid', from: '--mptk-danger' },     // 危险实心底上的字：同上
        "--mptk-border-opaque": "@gray-5",                   // 不透明描边：暗档取深灰，与明档对称
        "--mptk-icon-fg": "var(--mptk-fg)",                  // 纯色图标色：深底上直接取主文字亮档
        "--mptk-control-blue": "@blue",                      // 控件色·蓝：color 属性可选值
        "--mptk-control-green": "@green",                    // 控件色·绿：color 属性可选值
        "--mptk-control-orange": "@orange",                  // 控件色·橙：color 属性可选值
        "--mptk-control-red": "@red",                        // 控件色·红：color 属性可选值
        "--mptk-control-on-blue": { derive: 'onSolid', from: '--mptk-blue' },     // 蓝实心底上的字
        "--mptk-control-on-green": { derive: 'onSolid', from: '--mptk-green' },   // 绿实心底上的字
        "--mptk-control-on-orange": { derive: 'onSolid', from: '--mptk-orange' }, // 橙实心底上的字
        "--mptk-control-on-red": { derive: 'onSolid', from: '--mptk-red' },       // 红实心底上的字
        "--mptk-control-active": "var(--mptk-control-blue)", // 控件激活色：默认跟随 control-blue
        "--mptk-control-track": "@gray-4",                   // Switch / Segmented 轨道底色
        "--mptk-control-thumb": "#fff",                      // Switch 滑块底色
        "--mptk-control-thumb-dim": "@gray-8",               // Switch 滑块禁用态底色
        "--mptk-control-on": "var(--mptk-control-on-blue)",  // 控件默认蓝色主色上的字：跟随派生结果，深色档会自动转深墨
        "--mptk-control-thumb-fg": "#1f2328",                // 滑块内图标 / 勾选色
      },
    },
  },

  "foundation": {
    "typography": {
      "--mptk-font-4xs": "18px",     // 字号极小档：与 line-4xs 成对，视觉 9pt，仍高于原定 8pt 可读下限
      "--mptk-font-3xs": "20px",     // 字号超小档：与 line-3xs 成对，只用于 16px 高的迷你标签
      "--mptk-font-2xs": "22px",     // 字号 2XS 档：与 line-2xs 成对，补 20 / 24 之间的纯文字档（视觉 11pt）
      "--mptk-font-xs": "24px",      // 字号 XS 档：与 line-xs 成对
      "--mptk-font-sm": "28px",      // 字号小档：与 line-sm 成对
      "--mptk-font-md": "30px",      // 字号中档：与 line-md 成对
      "--mptk-font-lg": "34px",      // 字号大档：与 line-lg 成对
      "--mptk-font-xl": "44px",      // 字号特大档：与 line-xl 成对
      "--mptk-font-nav": "30px",     // 字号导航档：与 line-nav 成对，对齐微信原生标题
      "--mptk-line-4xs": "26px",     // 行高极小档：与 font-4xs 成对
      "--mptk-line-3xs": "28px",     // 行高超小档：与 font-3xs 成对
      "--mptk-line-2xs": "30px",     // 行高 2XS 档：与 font-2xs 成对，沿用小字端 +8px 行高差
      "--mptk-line-xs": "34px",      // 行高 XS 档：与 font-xs 成对
      "--mptk-line-sm": "40px",      // 行高小档：与 font-sm 成对
      "--mptk-line-md": "44px",      // 行高中档：与 font-md 成对
      "--mptk-line-lg": "48px",      // 行高大档：与 font-lg 成对
      "--mptk-line-xl": "60px",      // 行高特大档：与 font-xl 成对
      "--mptk-line-nav": "48px",     // 行高导航档：与 font-nav 成对
      "--mptk-font-display": "192px", // 展示字号：大数字 / 空态主标题
      "--mptk-line-display": "1",    // 展示行高：无单位倍数，随字号等比
      "--mptk-line-tight": "1",      // 紧凑行高：无单位倍数，单行标题使用
    },
    "spacing": {
      "--mptk-block-inset": "var(--mptk-space-4)", // 块内水平留白：Card 内改指 card-spacing
      "--mptk-space-0": "4px",                     // 间距 0 档：由小到大的统一留白节奏
      "--mptk-space-1": "8px",                     // 间距 1 档：由小到大的统一留白节奏
      "--mptk-space-2": "16px",                     // 间距 2 档：由小到大的统一留白节奏
      "--mptk-space-3": "24px",                    // 间距 3 档：由小到大的统一留白节奏
      "--mptk-space-4": "32px",                    // 间距 4 档：由小到大的统一留白节奏
    },
    "radius": {
      "--mptk-radius-xs": "8px",                        // 圆角最小档：按档位递增，控件与卡片统一引用
      "--mptk-radius-sm": "16px",                        // 圆角小档：按档位递增，控件与卡片统一引用
      "--mptk-radius-md": "24px",                       // 圆角中档：按档位递增，控件与卡片统一引用
      "--mptk-radius-lg": "32px",                       // 圆角大档：按档位递增，控件与卡片统一引用
      "--mptk-radius-xl": "40px",                       // 圆角特大档：按档位递增，控件与卡片统一引用
      "--mptk-radius-pill": "1998px",                    // 圆角胶囊档：Switch / Badge 两端全圆
      "--mptk-radius-none": "0",                        // 圆角零档：直角，用于通栏与分隔元素
      "--mptk-control-radius": "var(--mptk-radius-xs)", // 控件默认圆角：引用 radius-xs，改 xs 即全局跟随
    },
    "size": {
      "--mptk-control-h-3xs": "32px", // 高度刻度最小档：只给展示类标签填，可点控件不开放
      "--mptk-control-h-xxs": "40px", // 高度刻度次小档：只给展示类标签填，可点控件不开放
      "--mptk-control-h-xs": "48px",  // 控件高度最小档：迷你按钮 / 行内收尾操作
      "--mptk-control-h-sm": "64px",  // 控件高度小档：与 WeUI 按钮三档一致
      "--mptk-control-h-md": "80px",  // 控件高度中档：与 WeUI 按钮三档一致
      "--mptk-control-h-lg": "96px",  // 控件高度大档：与 WeUI 按钮三档一致
      "--mptk-control-h-xl": "112px",  // 控件高度特大档：主行动 / 落地页按钮
    },
    "motion": {
      "--mptk-dur": ".2s",                         // 默认过渡时长：颜色 / 位移等常规动画
      "--mptk-dur-fast": ".12s",                   // 快速过渡时长：按压反馈等即时反馈
      "--mptk-dur-run": "500ms",                   // 运行动画时长：进度 / 加载类循环的一个周期
      "--mptk-dur-breathe": "1120ms",              // 呼吸动效周期：等待态有内容位时替代转圈
      "--mptk-ease": "cubic-bezier(.4, 0, .2, 1)", // 默认缓动曲线：与微信官方 motion 对齐
      "--mptk-c-motion-duration": "300ms",         // 浮层进出场时长，带单位；0s 表示不做动画（JS 侧 MOTION_DURATION 仍是数值 300）
    },
    "opacity": {
      "--mptk-opacity-busy": ".6",           // 等待态不透明度：转圈时压低内容
      "--mptk-c-locked-opacity": ".5",       // 锁定态（disabled / busy）不透明度
      "--mptk-c-btn-pressed-opacity": ".86", // 按钮按压态不透明度：小程序没有 :hover，靠 hoverClass 降一点
    },
    "elevation": {
      "--mptk-c-thumb-shadow": "0 4px 8px rgba(0, 0, 0, .2)", // Switch / Segmented 滑块投影
    },
    "layer": {
      "--mptk-c-layer-navbar": "10",   // 层级：导航栏
      "--mptk-c-layer-overlay": "900", // 层级：遮罩
      "--mptk-c-layer-panel": "910",   // 层级：面板 / Dialog 面板
      "--mptk-c-layer-popover": "920", // 层级：锚定浮窗 / 下拉面板
      "--mptk-c-layer-host": "1000",   // 层级：业务命令宿主挂载点（统一宿主层）
      "--mptk-c-layer-dialog": "1100", // 层级：系统 alert / confirm 对话框，压在业务命令弹窗之上
      "--mptk-c-layer-toast": "1200",  // 层级：轻提示，总在最上
    },
    "border": {
      "--mptk-block-edge-w": "var(--mptk-c-border-w)", // 组级外框宽度：Card 内归零，块间线由 Card 画
      "--mptk-c-border-w": "2px",                      // 通用描边宽度
    },
    "internals": {
      "--mptk-s-zero": "0",                                   // 零值：清零 / 无偏移
      "--mptk-s-full": "100%",                                // 满幅：宽高铺满容器
      "--mptk-s-full-neg": "-100%",                           // 负满幅：向回位移自身全幅（外置关闭按钮移出面板用）
      "--mptk-s-half": "50%",                                 // 半幅：50% 尺寸或位移
      "--mptk-s-half-neg": "-50%",                            // 负半幅：向回位移自身一半（外挂关闭按钮跨边用）
      "--mptk-s-quarter": "25%",                              // 四分之一：25% 尺寸或位移
      "--mptk-s-center": "50%",                               // 居中定位：top / left 各 50%
      "--mptk-s-scale-full": "scale(1)",                      // 缩放原尺寸：transform 终态
      "--mptk-s-radius-full": "100%",                         // 正圆圆角：圆形头像 / 圆点
      "--mptk-s-line-flat": "1",                              // 无单位行高 1：单行文本不额外占位
      "--mptk-s-z-base": "0",                                 // 层级 0：普通内容
      "--mptk-s-z-raised": "1",                               // 层级 1：抬升元素
      "--mptk-s-z-top": "2",                                  // 层级 2：栈顶元素
      "--mptk-s-flex-grow": "1",                              // 弹性放大系数：占满剩余空间
      "--mptk-s-flex-none": "0",                              // 弹性不放大：保持内容宽度
      "--mptk-s-mask-repeat": "no-repeat",                    // 遮罩不平铺
      "--mptk-s-mask-size": "100% 100%",                      // 遮罩尺寸铺满
      "--mptk-s-ease-in-out": "ease-in-out",                  // 缓动关键字：两端减速
      "--mptk-s-infinite": "infinite",                        // 动画循环次数：无限循环
      "--mptk-s-both": "both",                                // 动画填充模式：首尾帧都保留
      "--mptk-s-flex-shrink": "1",                            // 弹性收缩系数：允许被压缩
      "--mptk-s-scale-zero": "scale(0)",                      // 缩放隐藏：transform 起始态
      "--mptk-s-transform-center": "center",                  // 变换原点：元素中心
      "--mptk-s-content-blank": "' '",                        // 伪元素占位内容：一个空格
      "--mptk-s-margin-auto": "auto",                         // 外边距自动：水平居中
      "--mptk-s-current-color": "currentColor",               // 继承当前文字颜色
      "--mptk-s-white-space-nowrap": "nowrap",                // 不换行：单行文本
      "--mptk-s-transparent": "transparent",                  // 全透明：无底色
      "--mptk-s-third": "33.333%",                            // 三分之一：三列均分
      "--mptk-s-rotate-45": "rotate(45deg)",                  // 顺时针 45°：Cell 箭头
      "--mptk-s-rotate-135": "rotate(135deg)",                // 顺时针 135°：箭头变体
      "--mptk-s-rotate-neg-45": "rotate(-45deg)",             // 逆时针 45°：箭头变体
      "--mptk-s-rotate-neg-135": "rotate(-135deg)",           // 逆时针 135°：箭头变体
      "--mptk-s-kf-0": "0%",                                  // 关键帧起点百分比
      "--mptk-s-kf-40": "40%",                                // 关键帧 40% 停靠点
      "--mptk-s-kf-50": "50%",                                // 关键帧中点百分比
      "--mptk-s-kf-80": "80%",                                // 关键帧 80% 停靠点
      "--mptk-s-kf-full": "100%",                             // 关键帧终点百分比
    },
  },

  "component": {  // 组件视觉取值：组件样式只读 var()，不在此处以外写死
    "badge": {
      "geometry": {
        // 红点直径独立派生档：750 稿 2px 一档（视觉 6 / 7 / 8 / 9pt），不复用控件高度刻度
        "--mptk-c-badge-dot-xs": "12px",                // 红点最小档直径：视觉 6pt
        "--mptk-c-badge-dot-sm": "14px",                // 红点小档直径：视觉 7pt，对齐宿主老样式
        "--mptk-c-badge-dot-md": "var(--mptk-space-2)", // 红点默认档直径：16px，与既有红点完全一致
        "--mptk-c-badge-dot-lg": "18px",                // 红点大档直径：视觉 9pt
      },
    },
    "card": {
      "geometry": {
        "--mptk-c-card-radius": "var(--mptk-radius-md)", // 卡片默认圆角：引用 radius-md
        "--mptk-c-card-spacing": "var(--mptk-space-3)",  // 卡片内边距：引用 space-3
      },
      "color": {
        "light": {
          "--mptk-c-card-bg": "var(--mptk-surface-1)",  // 卡片底色：引用 surface-1
          "--mptk-c-card-border": "var(--mptk-border)", // 卡片描边：引用 border
          "--mptk-c-card-press": "rgba(0, 0, 0, .06)",  // 卡片按压层：叠在自有底色之上，自定义色值也能看到反馈
        },
        "dark": {
          "--mptk-c-card-bg": "var(--mptk-surface-1)",       // 卡片底色：引用 surface-1
          "--mptk-c-card-border": "var(--mptk-border)",      // 卡片描边：引用 border
          "--mptk-c-card-press": "rgba(255, 255, 255, .08)", // 卡片按压层：暗色下改为提亮，明暗同一支键
        },
      },
    },
    "cell": {
      "color": {
        "light": {
          "--mptk-c-cell-divider": "rgba(0, 0, 0, .06)",          // Cell 分隔线：默认比外框浅，宿主可覆盖成同色
          "--mptk-c-cell-press": "rgba(0, 0, 0, .06)",            // Cell 按压层：叠在环境透出的底色之上，Cell 自己不画面
          "--mptk-c-cell-group-bg": "var(--mptk-surface-1)",      // Cell 组底色：独立列表铺一级面，卡片 / 弹窗内由环境覆盖为透明
          "--mptk-c-cell-right-icon-color": "@gray-5",            // Cell 右侧图标 / 默认箭头色：浅灰不抢标题与值
        },
        "dark": {
          "--mptk-c-cell-divider": "rgba(255, 255, 255, .06)",    // Cell 分隔线：默认比外框浅，宿主可覆盖成同色
          "--mptk-c-cell-press": "rgba(255, 255, 255, .08)",      // Cell 按压层：暗色下改为提亮，明暗同一支键
          "--mptk-c-cell-group-bg": "var(--mptk-surface-1)",      // Cell 组底色：独立列表铺一级面，卡片 / 弹窗内由环境覆盖为透明
          "--mptk-c-cell-right-icon-color": "@ink-3",             // Cell 右侧图标 / 默认箭头色：暗档用四级文字灰
        },
      },
      "geometry": {
        "--mptk-c-cell-arrow-size": "12px", // Cell 箭头方块边长（历史兼容保留，默认箭头已改用内置 Icon）
        "--mptk-c-cell-min-h": "88px",      // Cell 默认最小高（750 稿 88rpx，含上下 padding）
      },
    },
    "contentPopup": {
      "color": {
        "light": {
          // 内容弹窗头部字色：跟随正文，必须在 light / dark 各声明一次；放 component 会在 page 上按明档 var() 解析后固定，.mptk-dark 改 --mptk-fg 不再生效。
          "--mptk-c-content-popup-head-ink": "var(--mptk-fg)",                                   // 头部主字色：深渐变头由 headerTone=on-dark 局部覆盖
          "--mptk-c-content-popup-head-ink-2": "var(--mptk-fg-3)",                               // 头部副字色：跟随三级文字，深渐变头一并覆盖
          /* 外伸徽标四档预设色：整条渐变作一个 token，明档深、暗档浅（主题反色）；显式 badge.background 覆盖。 */
          "--mptk-c-content-popup-badge-bg-blue": "linear-gradient(165deg, #3b82f6, #2563c7)",
          "--mptk-c-content-popup-badge-bg-green": "linear-gradient(165deg, #22c55e, #1ea84f)",
          "--mptk-c-content-popup-badge-bg-red": "linear-gradient(165deg, #ef4444, #cf2727)",
          "--mptk-c-content-popup-badge-bg-orange": "linear-gradient(165deg, #f59e0b, #d98805)",
          "--mptk-c-content-popup-badge-ink-blue": "#fff",                                       // 徽标图标色：明档深底配白
          "--mptk-c-content-popup-badge-ink-green": "#fff",
          "--mptk-c-content-popup-badge-ink-red": "#fff",
          "--mptk-c-content-popup-badge-ink-orange": "#fff",
        },
        "dark": {
          // 内容弹窗头部字色：与明档同名同数，在 .mptk-dark 上重新解析到暗色 --mptk-fg / --mptk-fg-3。
          "--mptk-c-content-popup-head-ink": "var(--mptk-fg)",                                   // 头部主字色：深渐变头由 headerTone=on-dark 局部覆盖
          "--mptk-c-content-popup-head-ink-2": "var(--mptk-fg-3)",                               // 头部副字色：跟随三级文字，深渐变头一并覆盖
          /* 徽标四档预设色：与明档同名，暗档浅底深字，随着 .mptk-dark 切换。 */
          "--mptk-c-content-popup-badge-bg-blue": "linear-gradient(165deg, #8aa4fe, #5b7cdb)",
          "--mptk-c-content-popup-badge-bg-green": "linear-gradient(165deg, #4ade80, #34d399)",
          "--mptk-c-content-popup-badge-bg-red": "linear-gradient(165deg, #ff8787, #ff5c5c)",
          "--mptk-c-content-popup-badge-bg-orange": "linear-gradient(165deg, #fcd34d, #fbbf24)",
          "--mptk-c-content-popup-badge-ink-blue": "#1f2328",                                    // 徽标图标色：暗档浅底配深字
          "--mptk-c-content-popup-badge-ink-green": "#1f2328",
          "--mptk-c-content-popup-badge-ink-red": "#1f2328",
          "--mptk-c-content-popup-badge-ink-orange": "#1f2328",
        },
      },
      "geometry": {
        /* 内容弹窗：徽标外伸的几何与按钮间距，主题无关；徽标默认底色/描边色取既有主题 token。 */
        "--mptk-c-content-popup-badge-size": "144px",                     // 外伸徽标默认尺寸（圆直径 / 方边长）
        "--mptk-c-content-popup-badge-reserve": "72px",                  // 徽标留在面板内的默认高度，给标题/正文让位
        "--mptk-c-content-popup-badge-border-w": "6px",                  // 外伸徽标默认描边宽度，border:false 关闭
        "--mptk-c-content-popup-action-gap": "var(--mptk-space-2)",      // 内容弹窗按钮之间的默认间距（spaced 档）
        "--mptk-c-content-popup-title-icon-size": "56px",                // 文字头图标尺寸，比副标题大一个量级，便于一眼定位
        "--mptk-c-content-popup-badge-icon-size": "64px",                // 外伸徽标图标尺寸：比文字头大、比旧 36px 收敛一档，与消费端彩色图标同档
        /* 随主题的两条头部字色在 light / dark 组：本组的 var() 会在 page 按明档解析后固定。
        下面三条是「浅底头」专用反色：配置别名解析成明档字面量、不随主题翻亮，
        浅背景在暗档主题下仍是浅底，字色必须固定深色才看得清。 */
        "--mptk-c-content-popup-head-ink-on-light": "@light:ink-1",      // 浅底头主字：固定明档深色
        "--mptk-c-content-popup-head-ink-on-light-2": "@light:ink-2",    // 浅底头副字：固定明档次深色
        "--mptk-c-content-popup-head-divider-on-light": "@light:gray-4", // 浅底头分割线：明档较深灰，浅底上看得清
        /* 深底头（深渐变）专用：底色与主题无关，字色必须固定浅色。
        不能用按实心底反色推导的字色变量：暗档会取深墨，压在深蓝渐变上不可读。 */
        "--mptk-c-content-popup-head-ink-on-dark": "@light:white",       // 深底头主字：固定白
        "--mptk-c-content-popup-head-ink-on-dark-2": "@light:white",     // 深底头副字：固定白
        "--mptk-c-content-popup-head-divider-on-dark": "@light:white",   // 深底头分割线：固定白，深底上才看得见
      },
    },
    "dialog": {
      "color": {
        "light": {
          /* 固定类型的 inline 图标色：纯色图标本身上色，不带底色；取徽标渐变的起点色保持一致。 */
          "--mptk-c-dialog-type-fg-success": "#22c55e",
          "--mptk-c-dialog-type-fg-error": "#ef4444",
          "--mptk-c-dialog-type-fg-warning": "#f59e0b",
          "--mptk-c-dialog-type-fg-info": "#3b82f6",
        },
        "dark": {
          /* 固定类型的 inline 图标色：暗档取徽标渐变起点色，深底上仍够亮。 */
          "--mptk-c-dialog-type-fg-success": "#4ade80",
          "--mptk-c-dialog-type-fg-error": "#ff8787",
          "--mptk-c-dialog-type-fg-warning": "#fcd34d",
          "--mptk-c-dialog-type-fg-info": "#8aa4fe",
        },
      },
      "geometry": {
        "--mptk-c-dialog-type-icon-size": "36px",      // 固定类型 inline 图标：在 22px 基础上再减 4px，圈保持原尺寸
        "--mptk-c-dialog-type-icon-ring-size": "64px", // 圆环尺寸保持原样；只把内部图标缩到 22px 并居中
        "--mptk-c-dialog-type-icon-ring-w": "4px",     // 圆环描边：细到不抢标题，仍看得出是个圈
      },
    },
    "divider": {
      "geometry": {
        "--mptk-c-divider-content-gap": "var(--mptk-space-3)", // 分隔线文字左右间距：引用 space-3
        "--mptk-c-divider-stub": "10%",                      // 分隔线短边：带文字时靠边一侧线长
      },
    },
    "drawer": {
      "geometry": {
        "--mptk-c-drawer-w": "480px", // 抽屉宽度：滑入滑出按自身宽度算；240px 在 375 屏约 64%，比 280px 窄一档
      },
    },
    "fab": {
      "color": {
        "light": {
          "--mptk-c-fab-bg": "var(--mptk-default-soft)", // 常驻浮动按钮底：跟随 Button 默认灰的浅底，明暗自适应，不抢眼
        },
        "dark": {
          "--mptk-c-fab-bg": "var(--mptk-default-soft)", // 常驻浮动按钮底：暗档跟随 default-soft（gray-3），与明档同源键
        },
      },
    },
    "imagePopup": {
      "geometry": {
        "--mptk-c-image-popup-action-gap": "var(--mptk-space-2)", // 图片弹窗动作组里文字按钮 / 图片按钮之间的默认间距，站点可覆盖
      },
    },
    "loader": {
      "geometry": {
        "--mptk-c-loader-blink-dur": "1.2s",  // Loader 闪烁周期
        "--mptk-c-loader-dim": ".25",         // Loader 暗态不透明度
        "--mptk-c-loader-scale": "scale(.8)", // Loader 缩放幅度
      },
    },
    "navbar": {
      "geometry": {
        /* 浮层层级：一条链从下往上，组件只读不传；同档多实例按挂载顺序依次 +1。 */
        "--mptk-c-navbar-h": "88px",     // 导航栏内容区高度：对齐微信默认导航栏 44px（状态栏另取 env(safe-area-inset-top)）
        "--mptk-c-navbar-weight": "400", // 导航栏标题字重：对齐微信原生常规字重
      },
    },
    "overlay": {
      "color": {
        "light": {
          "--mptk-c-overlay-opacity-thin": ".5",   // 明色遮罩薄档：同一张黑遮罩压在浅底上要更深一档
          "--mptk-c-overlay-opacity": ".75",       // 明色遮罩默认档：黑 .75 压浅底，观感与暗色档对齐
          "--mptk-c-overlay-opacity-thick": ".85", // 明色遮罩厚档
        },
        "dark": {
          "--mptk-c-overlay-opacity-thin": ".35",  // 暗色遮罩薄档：深浅底同档黑遮罩在深底上本就显深，保留成熟库基线
          "--mptk-c-overlay-opacity": ".55",       // 暗色遮罩默认档：对齐 Vant / antd 的 .55~.6
          "--mptk-c-overlay-opacity-thick": ".75", // 暗色遮罩厚档
        },
      },
      "geometry": {
        /* 遮罩层：颜色放组件组（主题无关），三档浓度放 light / dark（同一张黑遮罩压在浅底上更显淡，明档需更深）。
        底色不取 --mptk-fg——那是字色，暗色下会变成浅灰蒙版。 */
        "--mptk-c-overlay-color": "#000",         // 遮罩底色：深色档（纯黑，不跟随主题）
        "--mptk-c-overlay-color-light": "@white", // 遮罩底色：浅色档
      },
    },
    "popup": {
      "color": {
        "light": {
          "--mptk-c-popup-close-bg-translucent": "transparent", // 关闭按钮非实底档：遮罩加深后不需要底色，明暗都直接透明
          "--mptk-c-popup-close-fg": "var(--mptk-icon-fg)",      // 面板内部档叉与描边：留在白面板上按主题取色
        },
        "dark": {
          "--mptk-c-popup-close-bg-translucent": "transparent", // 关闭按钮非实底档：遮罩已够暗，不再用底色补偿
          "--mptk-c-popup-close-fg": "var(--mptk-icon-fg)",          // 面板内部档与跨半档叉/描边：深底上取主文字亮档，与明色白面板上的深叉对称
        },
      },
      "geometry": {
        /* 关闭按钮完全落在遮罩上的档位：遮罩是黑的（明暗同色），叉与描边统一取「白而不纯白」；
        有背景档的底色也必须跟着容器走深色——否则明色主题的近白实底会把亮灰叉吃掉（实测 1.29:1）。
        两项均与页面主题无关，故留在组件组；面板内的档位另走 light / dark 的 --mptk-c-popup-close-fg。 */
        "--mptk-c-popup-close-fg-on-overlay": "rgba(255, 255, 255, .82)", // 遮罩上的关闭叉与描边：白 82% 叠黑遮罩 ≈ #d5d5d5，亮但不刺眼,
        "--mptk-c-popup-close-bg-solid-on-overlay": "#262b32",                                                      // 有背景档落在遮罩上时的实底：深灰，明暗主题同值，配亮灰叉约 10:1
        "--mptk-c-popup-max-h": "80vh",                                                                             // 弹出层面板上限高：超出后由调用方在 children 里包 scroll-view 滚动，不顶出屏幕
        "--mptk-c-popup-center-w": "640px",                                                                         // 居中档默认宽：对齐 Vant Dialog 320px（antd-mobile RN 286px），375 屏两边各留 27.5px，最大不超屏
        "--mptk-c-popup-min-h": "0",                                                                                // 面板最小高度 0：高度完全由 children 撑开，不写死、内容少也不留空
        "--mptk-c-popup-center-rise": "96px",                                                                       // 居中弹窗进场起始偏移：从目标位置下方 48px 往上浮，配合渐显
        "--mptk-c-popup-radius": "var(--mptk-radius-md)",                                                           // 圆角尺寸：居中档默认带、贴边档 round 开启才带；改这一处换尺寸
        "--mptk-c-popup-close-size": "52px",                                                                        // 关闭按钮外框：叉尺寸单独给（12.8px），外框与叉两轴分开
      },
    },
    "segmented": {
      "geometry": {
        "--mptk-c-segmented-inset": "6px",  // Segmented 选中块内缩
        "--mptk-c-segmented-line-h": "4px", // Segmented 下划线高度
      },
    },
    "spinner": {
      "color": {
        "light": {
          "--mptk-c-spinner-active": "@blue", // Spinner 活动段颜色
        },
        "dark": {
          "--mptk-c-spinner-active": "@blue", // Spinner 活动段颜色
        },
      },
      "geometry": {
        "--mptk-c-spinner-rotate-dur": ".8s",  // Spinner 整圈旋转周期
        "--mptk-c-spinner-chase-dur": "2.5s",  // Spinner 追逐动画周期
        "--mptk-c-spinner-dot-dur": "2s",      // Spinner 圆点动画周期
        "--mptk-c-spinner-delay-1": "-1.1s",   // Spinner 第 1 个圆点的动画负延迟
        "--mptk-c-spinner-delay-2": "-1s",     // Spinner 第 2 个圆点的动画负延迟
        "--mptk-c-spinner-delay-3": "-.9s",    // Spinner 第 3 个圆点的动画负延迟
        "--mptk-c-spinner-delay-4": "-.8s",    // Spinner 第 4 个圆点的动画负延迟
        "--mptk-c-spinner-delay-5": "-.7s",    // Spinner 第 5 个圆点的动画负延迟
        "--mptk-c-spinner-delay-6": "-.6s",    // Spinner 第 6 个圆点的动画负延迟
        "--mptk-c-spinner-scale": "scale(.4)", // Spinner 缩放幅度
      },
    },
    "switch": {
      "geometry": {
        // 五档只写高度：宽度按微信官方的 52:32（1.625）算出来取整，改高度宽度自动跟随，
        // 不会出现某一档轨道比例跑偏、滑块位移算不准的情况。
        "--mptk-c-switch-inset": "4px",      // Switch 滑块距轨道的内缩
        "--mptk-c-switch-sm-offset": "4px",  // Switch sm 档滑块位移补偿
        "--mptk-c-switch-icon-ratio": ".44", // Switch 图标字号 / 轨道高比例
        "--mptk-c-switch-h-xs": "32px",      // Switch 最小档高度：五档几何尺寸，比例 52:32
        "--mptk-c-switch-w-xs": { derive: 'ratio', from: '--mptk-c-switch-h-xs', times: 1.625 }, // Switch 最小档宽度：高度 × 1.625
        "--mptk-c-switch-h-sm": "40px",      // Switch 小档高度：五档几何尺寸
        "--mptk-c-switch-w-sm": { derive: 'ratio', from: '--mptk-c-switch-h-sm', times: 1.625 }, // Switch 小档宽度：高度 × 1.625
        "--mptk-c-switch-h-md": "52px",      // Switch 中档高度：五档几何尺寸
        "--mptk-c-switch-w-md": { derive: 'ratio', from: '--mptk-c-switch-h-md', times: 1.625 }, // Switch 中档宽度：高度 × 1.625
        "--mptk-c-switch-h-lg": "64px",      // Switch 大档高度：五档几何尺寸
        "--mptk-c-switch-w-lg": { derive: 'ratio', from: '--mptk-c-switch-h-lg', times: 1.625 }, // Switch 大档宽度：高度 × 1.625
        "--mptk-c-switch-h-xl": "76px",      // Switch 特大档高度：五档几何尺寸
        "--mptk-c-switch-w-xl": { derive: 'ratio', from: '--mptk-c-switch-h-xl', times: 1.625 }, // Switch 特大档宽度：高度 × 1.625
      },
    },
    "tag": {
      "geometry": {
        "--mptk-c-tag-radius": "var(--mptk-radius-xs)", // 标签默认圆角：展示类语义变量，引用 radius-xs
        "--mptk-c-tag-px": "var(--mptk-space-2)",       // 标签默认档（xs）左右内边距：引用 space-2
        "--mptk-c-tag-font": "var(--mptk-font-xs)",     // 标签默认档（xs）字号：引用 font-xs
      },
      "color": {
        "light": {
          "--mptk-c-tag-bg": "@gray-solid",              // 默认标签实心底：与其他实心档共用深中性底，白字 4.58:1
          "--mptk-c-tag-fg": { derive: 'onSolid', from: '--mptk-c-tag-bg' }, // 默认标签实心字：按标签底色算，明暗各一套
        },
        "dark": {
          "--mptk-c-tag-bg": "@gray-solid",              // 默认标签实心底：与其他实心档共用中性底，白字 5.47:1
          "--mptk-c-tag-fg": { derive: 'onSolid', from: '--mptk-c-tag-bg' }, // 默认标签实心字：暗档底色更深，取反白
        },
      },
    },
    "toast": {
      "geometry": {
        // Toast：sonner-native 像素刻度（进场/堆叠用 easeOutQuart，退场用 easeInOutCubic）
        "--mptk-c-toast-enter-dur": "300ms",                          // 进场时长：sonner-native ENTERING_ANIMATION_DURATION=300
        "--mptk-c-toast-stack-dur": "600ms",                          // 堆叠展开/收起位移时长：sonner-native STACKING_ANIMATION_DURATION=600
        "--mptk-c-toast-ease-out": "cubic-bezier(.25, 1, .5, 1)",     // 进场/堆叠缓动：easeOutQuart
        "--mptk-c-toast-ease-in-out": "cubic-bezier(.65, 0, .35, 1)", // 退场缓动：easeInOutCubic
      },
      "color": {
        "light": {
          /* Toast（sonner-native 明档精确值）：卡片底 #fff、主字 #232020、描述 #4f4a4a、action 边 #e6e3e3 / 底 #f7f7f7。 */
          "--mptk-c-toast-bg": "#fff",
          "--mptk-c-toast-fg": "#232020",
          "--mptk-c-toast-fg-2": "#4f4a4a",
          "--mptk-c-toast-action-border": "#e6e3e3",
          "--mptk-c-toast-action-bg": "#f7f7f7",
          "--mptk-c-toast-icon-success": "#3c8643",
          "--mptk-c-toast-icon-danger": "#ff3a41",
          "--mptk-c-toast-icon-warning": "#e37a00",
          "--mptk-c-toast-icon-info": "#286efa",
          /* Toast tone 卡面：固定不透明浅底 + 同色描边 + tone 图标色，四档同名同数（暗档见下）。
          底必须是实色：折叠时下层卡片会从上层透出来，rgba soft 会渗色。 */
          "--mptk-c-toast-tone-success-bg": "#edfaf2",
          "--mptk-c-toast-tone-success-border": "#86c98d",
          "--mptk-c-toast-tone-danger-bg": "#fdecec",
          "--mptk-c-toast-tone-danger-border": "#f3a1a4",
          "--mptk-c-toast-tone-warning-bg": "#fef7ec",
          "--mptk-c-toast-tone-warning-border": "#f0bd7d",
          "--mptk-c-toast-tone-info-bg": "#eff2fc",
          "--mptk-c-toast-tone-info-border": "#9db6f6",
          /* 卡面斜纹：45deg 细条，叠在 tone 实底上消解生硬感。整条渐变作为 token 下发，
          因为 WXSS 里 var() 嵌进 gradient 会被整条丢弃；小程序没有 color-mix，故用固定 rgba。 */
          "--mptk-c-toast-stripe": "repeating-linear-gradient(45deg, rgba(0, 0, 0, .02) 0 4px, transparent 4px 8px)",
        },
        "dark": {
          /* Toast（sonner-native 暗档精确值）：卡片底 #181313、主字 #fff、描述 #C0BEBE、action 边 #302B2B / 底 #232020。 */
          "--mptk-c-toast-bg": "#181313",
          "--mptk-c-toast-fg": "#fff",
          "--mptk-c-toast-fg-2": "#C0BEBE",
          "--mptk-c-toast-action-border": "#302B2B",
          "--mptk-c-toast-action-bg": "#232020",
          "--mptk-c-toast-icon-success": "#9ED397",
          "--mptk-c-toast-icon-danger": "#FF999D",
          "--mptk-c-toast-icon-warning": "#ffd089",
          "--mptk-c-toast-icon-info": "#B3CDFF",
          /* Toast tone 卡面暗档：同样是固定不透明实色（暗档 soft 的 .12 rgba 压在 #181313 上的结果），
          描边压暗一档；折叠不渗色，与明档同名同数。 */
          "--mptk-c-toast-tone-success-bg": "#1b2a23",
          "--mptk-c-toast-tone-success-border": "#3f7a46",
          "--mptk-c-toast-tone-danger-bg": "#341c1c",
          "--mptk-c-toast-tone-danger-border": "#9c474b",
          "--mptk-c-toast-tone-warning-bg": "#332815",
          "--mptk-c-toast-tone-warning-border": "#a87933",
          "--mptk-c-toast-tone-info-bg": "#22212f",
          "--mptk-c-toast-tone-info-border": "#5569a8",
          /* 暗档斜纹：白 .02 压在深色实底上，与明档同名同数；暗纹 2px / 明底 2px。 */
          "--mptk-c-toast-stripe": "repeating-linear-gradient(45deg, rgba(255, 255, 255, .02) 0 4px, transparent 4px 8px)",
        },
      },
    },
  },

  "runtime": {  // 运行时行为默认值：默认档位 / toast / dialog / http / loading / kitPage
    "controlSizeDefault": "sm", // 未传 size 时 Button / Switch / Segmented 的默认档：32 / 14，与 WeUI mini 对齐
    "toast": {                  // Toast 的全局默认：单条可在调用时覆盖，这里只给基线
      "duration": 4000,         // 默认停留毫秒数：0 = 常驻，由调用方显式关闭
      "enableStacking": false,  // 是否默认折叠堆叠：关时平铺
      "visibleToasts": 3,       // 每摞堆叠态最多显示几条：top / center / bottom 各自裁剪，不是全屏总数
      "exitDuration": 300,      // 退场移除计时：必须与 --mptk-c-toast-enter-dur 同值，生成器会校验
      "stackGap": 8,            // 折叠堆叠相邻两层露出的边，与 stackScaleX 共用
      "edgeInset": 16,          // top / bottom 摞相对安全区再让出的距离
      "bottomOffset": 0,        // 仅 bottom 位置：在安全区 / edgeInset 基线上再上移的距离（750 稿 rpx，0 = 不偏移），用于躲开自定义 tabBar
      "estimatedHeight": 70,    // 首帧量不到真实高度时的兜底，量到后立刻重排
    },
    "kitPage": {  // KitPage 内置滚动壳、下拉刷新与下拉二楼的全局默认；6.x 默认关闭内置滚动以兼容旧页面
      "scroll": false,          // 是否默认启用内置滚动壳；宿主在 kit.config.mjs 打开后全页生效，单页用 scroll={false} 关闭
      "lowerThreshold": 50,     // 触底阈值（px，沿用 scroll-view lower-threshold）
      "showScrollbar": false,   // 滚动条显隐（默认隐藏；Skyline 不显示，WebView 生效）
      "safeAreaBottom": true,   // 底部安全区是否作为滚动内容尾距，不截短可视区
      "bounces": false,         // 到顶/到底弹性回弹；默认 false（未配置刷新/二楼时不拉出底色），显式 true 恢复
      "pullDownRefresh": {      // 下拉刷新默认样式、阈值与外观；实际开启由页面传 pullDownRefresh={{ onRefresh }}
        "style": "base",        // base = 底座统一指示器；native-black / native-white = 兼容键，统一走底座指示器
        "threshold": 76,        // 触发刷新的下拉距离（px，28px 圆环上下各 24px 留白）
        "maxDistance": 152,     // 自定义指示器最大下拉位移（px，保持 2 × threshold），只约束自定义指示器绘制
        "maxOverscroll": null,  // 整页越界物理上限（px）；null = 自动推导（手势触发点 + max(45% 视口高, 320)）
        "backgroundHeight": null, // 纵向渐变可见高度 / 露出画布高度（px）；null = 对齐触发点与停驻点的较大值
        "safeTop": "auto",      // 无导航栏自定义页顶部避让：auto（只避状态栏，停驻高度不变）/ status-bar（同 auto）/ none / 显式 px
        "damping": 1,           // 跟手阻尼系数，透传 <MotionScroll damping>
        "offsetY": 0,           // 指示器垂直微调（px，正数下移、负数上移）
        "haptic": true,         // 跨过刷新阈值画满圆时是否轻震一次
        "backdropBackground": null, // 兼容字段：仅二楼底层容器的显式覆盖；null = 回落 background / 主题默认底色
        "background": null,     // 露出区底板背景（纯色 / 明暗双色 / 线性渐变）；null = 有导航栏 surface-1、无导航栏 surface-base
        "waveColor": null,      // 波浪唇边（及 panel 二楼下两角）填充色；null = surface-base
        "wave": {               // 波浪外观（750 稿 rpx）
          "visible": true,      // 是否显示波浪与出血底色
          "height": 118,        // 波浪高度；出血区自动跟随 height - 4
        },
        "ring": {               // 默认圆环
          "size": 28,           // 外径（px）
          "thickness": 2.6,     // 描边粗细（px）
          "color": "var(--mptk-business)", // 圆环颜色（支持内置语义名）
          "startOffset": null,  // 开始绘制的下拉距离（px）；null = restHeight / 2 - size / 2
          "spinDuration": 750,  // 刷新中旋转周期（ms）
        },
        "transition": {         // 下拉刷新时序（ms）
          "settleMs": 240,      // 未达阈值 / 预刷新收回时长
          "retractMs": 380,     // 刷新结束回缩窗口时长
        },
      },
      "secondFloor": {          // 下拉二楼默认阈值、外观与时序；实际开启由页面传 secondFloor={{ content }}
        "threshold": null,      // 触发二楼的下拉距离（px）；null = 按视口 27% 动态推导（panel 更矮取面板高）
        "closeThreshold": 80,   // 二楼内上推关闭的阈值（px，微信默认 80）
        "scrollEnabled": true,  // 处于二楼状态时是否允许继续滚动
        "pinned": true,         // 兼容键（<MotionScroll> 统一停驻展开）
        "hideNavBar": false,    // 展开二楼时是否收起顶部固定区
        "haptic": false,        // 跨过二楼阈值时是否轻震一次
        "damping": 1,           // 与刷新同时开启时的跟手阻尼默认值
        "panelRadius": "var(--mptk-radius-lg)", // panel 模式底部局部圆角（number 走 750 稿 rpx，0 为直角）
        "panelCornerBackground": null, // panel 补底遮挡条底色；null = var(--mptk-surface-base)
        "background": null,     // 二楼展开 / 收起态底色；null = var(--mptk-surface-3)
        "backdropBackground": null, // 拉开下方露出的底层背景；null = 回落刷新背景或主题默认底色
        "waveColor": null,      // 二楼反转波浪填充色；null = 跟随页面底色
        "indicatorOffsetY": 26, // 波腹图标下移量（750 稿 rpx）
        "indicatorColor": null, // 未就绪态图标色；null = 明 #8c96a6 / 暗 #9ba3af
        "indicatorActiveColor": null, // 就绪态图标色；null = 跟随圆环颜色
        "indicatorStartOffset": null, // 纯二楼模式箭头开始出现距离（px）；null = 同圆环起点
        "indicatorFadeRange": 40, // 纯二楼模式箭头渐显行程（px）
        "switchRange": 0,       // 刷新圆环 → 二楼图标过渡段宽度（px）；0 = 临界点直切
        "closeButton": {        // 关闭按钮外观（boolean 形态仍可在页面级传 false 关闭）
          "iconSize": 28,       // 默认关闭小叉尺寸（px）
          "bottom": null,       // 把手底部位置（number 按 750 稿 rpx）；null = 样式默认
          "text": null,         // 关闭提示文案；null = '点击或上滑返回'
        },
        "preview": {            // 预览时机、宽度与透明度曲线
          "start": "4%",        // 预览起点（number 按 px；string 支持 rpx / px / 视口 %）
          "hintEnd": "22%",     // 缓慢暗示段结束点
          "minOpacity": 0,      // 最小透明度
          "hintOpacity": 0.09,  // 暗示段透明度
          "maxOpacity": 1,      // 最大透明度
          "minScale": 1,        // 起始宽度比例（默认 1 即拉开即满宽；传 0.01~1 可做放大进入）
          "maxScale": 1,        // 最大缩放
          "guideOpacity": 0.6,  // 引导态透明度
        },
        "transition": {         // 开合与收起时序
          "durationMs": 320,    // 二楼开合与引导收回时长（ms）
          "easing": "cubic-bezier(0.22, 0.61, 0.36, 1)", // 开合缓动
          "waveFlattenMs": 340, // 展开时波浪压平收没动画时长（ms）
        },
        "guide": {              // 引导通用默认（页面级仍需传 id 或 handle）
          "delayMs": 300,       // 进页后延迟触发（ms）
          "offset": "33%",      // 引导露出高度（number 按 px；string 支持 rpx / px / %）
          "duration": 2000,     // 持续时长（ms）
          "stopOnOpen": true,   // 真正拉进二楼时是否标记完成
        },
      },
    },
    "buttonColor": {  // 任意品牌色（ButtonProps.color）派生明暗角色的策略；存策略不存结果
      "strategy": "tonal",            // 派生策略：tonal = 按色阶角色派生（当前唯一实现）
      "minTextContrast": 4.5,         // 文字/底色最低对比度：WCAG AA 正文 4.5:1
      "minNonTextContrast": 3,        // 边框/块面最低对比度：WCAG 1.4.11 非文本 3:1
      "inkOnBrightAccent": "#1f2328", // 亮色实心底上的固定深字：主题无关，不随 --mptk-fg 翻色
      "light": {  // 明色角色：tone 为 HCT 明度档（0 暗 ~ 100 亮）
        "softContainerTone": 94,   // soft 底：接近白的浅档，压住品牌色相
        "onSoftContainerTone": 10, // soft 底上的字：深档，保证对比度
        "borderTone": 55,          // 描边：中深档
      },
      "dark": {  // 暗色角色：深底上要另起一套，不能叠原色
        "softContainerTone": 30,   // soft 底：中深档容器，比页面底亮一截
        "onSoftContainerTone": 90, // soft 底上的字：浅档亮色
        "borderTone": 70,          // 描边：亮档
      },
    },
    "dialog": {  // 命令式对话框默认按钮：改这一个文件即可统一换文案与外观
      "confirmText": "确定", // alert 与 confirm 的确定按钮默认文案
      "cancelText": "取消",  // confirm 的取消按钮默认文案
      "confirm": {  // 确定按钮（alert / confirm 共用）复用 Button 样式轴
        "type": "primary",
        "variant": "solid",
      },
      "cancel": {  // 取消按钮：走 Button 现成的 soft 浅底档，与「稍后」这类次要操作同一档
        "type": "default",
        "variant": "soft",
      },
    },
    "request": {  // 请求默认值：HTTP 请求超时与默认请求头
      "timeout": 10000, // 请求超时毫秒数
      "headers": {},    // 默认请求头：整表覆盖，不是逐键合并
    },
    "router": {  // 路由行为默认值
      "warn": false, // 路由开发期告警开关
    },
    "storage": {  // 存储默认值
      "prefix": "mptk:", // 本地存储键前缀：避免多项目串键
    },
    "http": {  // 网络请求层：createHttp() 的默认行为
      "loading": false, // 请求自动计入全局等待计数；只计数、不画界面（默认关）
      "dedupe": true,   // 并发去重默认开：同 方法+URL+参数+请求头 的 GET/HEAD 同时在飞时只发一次，settle 即拆（不是缓存）
    },
    "loading": {  // 等待提示：跟随计数槽的库内置默认 UI
      "defaultUi": false, // 是否跟随 loading 计数显示内置角标 + 全透明点击拦截（默认关）
      "variant": "ring",  // 角标里 Loader 的形态：ring 圆环旋转 / blocks 三块脉动
      "color": "#767d87", // 角标底衬色：写死字面量（刻意不跟 gray-7 漂移），明暗两套底共用；图标固定反白；只认 #rgb / #rrggbb / rgb() / rgba()
      "showDelay": 120, // 出现延迟毫秒数：计数从 0 变正后等这么久才亮角标，期间结束的请求不亮
      "hideDelay": 120, // 消失延迟毫秒数：计数归零后再等这么久才隐藏；间隙里来的新请求会把它续上、不闪
      "bottomOffset": 0, // 角标底部额外上移量，750 设计稿口径（数值 120 = 120rpx，与自定义 tabBar 同单位）；叠加在安全区/默认间距之上，0 = 不偏移；单页可用 KitPage 的 loadingBottomOffset 覆盖
    },
  },

  "platform": {
    "boxSizing": {
      "value": "border-box", // 全局盒模型：宽高含内边距与描边，所有常用节点默认吃到
      "nodes": ["page", "view", "scroll-view", "image", "input", "text", "span", "button", "i"],
    },
    "page": {
      "box-sizing": "border-box",           // 页面盒模型：统一 border-box，宽度含内边距与描边
      "height": "100%",                     // 页面根高度：铺满视口，供后代百分比高度继承
      "color": "var(--mptk-fg)",            // 页面默认正文色：把语义字色真正落到 page，未自带 color 的节点不再吃系统纯黑
      "font-size": "var(--mptk-font-sm)",   // 页面默认正文字号 14px：所有未自带字号的节点都走这档，宿主可覆盖
      "line-height": "var(--mptk-line-sm)", // 页面默认行高 20px：与字号成对，避免落到系统 normal 行高
    },
    "surface": {
      "background-color": "var(--mptk-surface-base)", // 页面底色：引用 surface-base，运行时出口不 include 以便后代覆盖
    },
    "weapp": {
      "window": {
        "light": {
          "bgColor": "@light:gray-2",   // 窗口背景色：与 --mptk-surface-base 同源，避免首帧白闪
          "bgTxtStyle": "light",        // 窗口背景文字样式：微信官方枚举 light / dark
          "navBgColor": "@light:white", // 导航栏背景色
          "navTxtStyle": "black",       // 导航栏文字样式：微信官方枚举 black / white
        },
        "dark": {
          "bgColor": "@dark:gray-1",    // 窗口背景色：与 --mptk-surface-base 同源，避免首帧白闪
          "bgTxtStyle": "dark",         // 窗口背景文字样式：微信官方枚举 light / dark
          "navBgColor": "@dark:gray-1", // 导航栏背景色
          "navTxtStyle": "white",       // 导航栏文字样式：微信官方枚举 black / white
        },
      },
    },
  },
}
