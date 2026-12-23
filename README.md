# mp-taro-kit

基于 Taro + React 的小程序基础库（kit）。叫 kit 不叫 UI，是因为能力域不止界面：既有遮罩、弹出层、面板、安全区等 UI 容器能力，也会收纳跨项目通用的操作功能封装；具体业务内容通过 `children` / 插槽或宿主提供。

- Skyline 为主路径，WebView 必须可用
- 全量样式 / 运行时默认值只在项目根 `kit.config.mjs`，库侧 `src/design/_tokens.scss` 等是构建期生成物；**消费方 `src/` 不落任何生成物**：插件在构建期把 `HOST_KIT_CONFIG` 内联进 `app.js`、把主题覆盖层追加进 `app-origin` 样式层尾部（`app.wxss` 保持纯 `@import` 入口）；窗口主题**默认不接管**，只有宿主 `app.config.ts` 写 `darkmode: true` 时，插件才把 `theme.json` emit 进 `dist/` 并补 `themeLocation` 与窗口背景字段，导航栏字段始终由宿主自己声明。宿主只留根上的 `kit.config.mjs`；本地存储默认键前缀另有库侧真源 `src/storage/prefix.ts`，与 `kit.config.mjs` 的 `runtime.storage.prefix` 同值、由自检核对；宿主在 `config/index.js` 一次性加 `plugins: ['mp-taro-kit/plugin']`，`createKitApp` 自动注入插件生成的 `HOST_KIT_CONFIG`（契约见 `docs/api/config.md`）
- 对外样式值走 CSS 变量（`var(--mptk-*)`）；`kit.config.mjs` 的 `theme` 在 `auto` / `light` / `dark` 三选一决定构建期打包哪套主题，`auto` 支持运行时切换，样式由插件自动注入（契约见 `docs/api/exports.md`）
- 按需 import，靠 tree-shaking 控体积；能力域统一默认门面对象（`import app from 'mp-taro-kit/app'` → `app.createKitApp(...)`），hook / 组件 / 类型与 `withHttp` / `withNavBar` / `withShare` / `withBehaviors` 集成 builder 继续具名（契约见 `docs/api/exports.md`）。默认门面是单个导出值，成员级摇树受限（整包保留）；需要更细粒度时按子路径引具名组件 / hook，`app` 的可选域则通过是否 import 对应 `withXxx` 控制依赖图。

> 能力源码与文档已落码，发版由 `v*` tag 触发 CI 现场构建 `dist/` 并发布；`dist/` 不入库。
>
> 文档索引见 [`docs/README.md`](docs/README.md)；控件的使用方法与效果展示在 [`demo/`](demo/) 演示站。
