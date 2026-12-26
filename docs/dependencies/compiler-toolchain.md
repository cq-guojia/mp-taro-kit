# 编译期工具链

TypeScript 7 CLI、TypeScript 6 官方 API 兼容包与 Sass 负责把 `src/` 编成 `dist/`；`@types/react` 与 `@tarojs/components` 给 TS 与 JSX 提供真类型。这些依赖只在本机与 CI 的编译期可见，不进入运行时与发布包。

- 用途：TypeScript 7 CLI 做类型检查，`@typescript/typescript6` 提供两遍 emit 所需编译器 API 并生成组件 `.d.ts`；CSS 旁空模块声明由 `scripts/build.mjs` 直接写出，Sass 只做 SCSS 编译。
- 适用版本：`typescript` 7.1.x、`@typescript/typescript6` 6.0.x、`sass` 2.x（库构建）、`@types/react` 18.x、`@tarojs/components` 4.3.x；运行时 peer 为 `react >=18.0.0 <19.0.0`、`@tarojs/taro >=4.3.0 <5.0.0`、`@tarojs/components >=4.3.0 <5.0.0`。
- 版本真源：`package.json` 的 `devDependencies` 与 `peerDependencies`、`pnpm-lock.yaml`、`.github/workflows/publish.yml` 的 `pnpm/action-setup`。
- 复核日期：2026-12-18

## 已核实行为

- `scripts/build.mjs` 从 `@typescript/typescript6` 取编译器 API，两轮调用 `ts.createProgram().emit()`：第一轮 `ESNext` 加 `declaration` 产出 ESM `.js` 与 `.d.ts`，第二轮 `CommonJS` 加 `Bundler` 解析产出 `.cjs` 并把相对 `require` 目标从 `.js` 重写为 `.cjs`。可用 `pnpm run build` 后比对同一子路径的 `dist/button/index.js` 与 `dist/button/index.cjs` 复核。
- Sass `compile()` 把每个 `.scss` 编成同名 `.css`；`_` 开头的 partial 不走通用映射，`src/theme/*.scss` 由 `scripts/build.mjs` 按文件名自动发现并单独编译到 `dist/theme/*.css`（编译期三选一 + 运行时热切换），一份主题真源只留这一处产物。可用 `pnpm run build` 后检查 `dist/<组件>/style/index.css` 复核。
- `pnpm-workspace.yaml` 的 `autoInstallPeers: false` 使宿主 peer 不进锁文件与 `node_modules`；`allowBuilds` 关掉 `@parcel/watcher` 的原生构建脚本。可用 `pnpm install --frozen-lockfile` 与 `pnpm pack --dry-run` 复核发布包内无 `node_modules` 文件。
- 组件 `.d.ts` 返回 `import("react").JSX.Element`；`tests/ui.test.mjs` 从 `@typescript/typescript6` 取编译器 API，在真类型环境写 `<DialogHost />` 并要求零诊断。可用 `pnpm test` 复核。

## 限制 / 坑

- TypeScript 7.x 是 native 版编译器，缺少 `createProgram` 等编程 API；CLI 用 `typescript` 7.x 做 `tsc --noEmit`，`build.mjs` 与编译器 API 测试统一从官方 `@typescript/typescript6` 取 API。不能把构建脚本改回 `import ... from 'typescript'`，也不能用 `ignoreDeprecations` 掩盖旧配置。
- `@tarojs/components` 的版本与 `@tarojs/taro` 同版安装时，`pnpm peers check` 报「Peer dependencies are satisfied」，只留 `@tarojs/helper` / `postcss` / `@tarojs/service` 的缺声明提示，不影响编译、CI 与产物；这几项由 Taro 自带解析，不要在根 `devDependencies` 里补。
- React 18 类型下组件 `.d.ts` 的 `import("react").JSX.Element` 已由 demo 的 `tsc --noEmit` 零诊断确认可解析；这仅是类型层结论，Skyline / WebView 实机渲染仍无证据，不能据此宣称双端可用。
- React 19 不能用于 Taro 4.3.x：运行时 `taro.js` 读取 `__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentBatchConfig`（React 19 已移除），小程序启动即抛 `TypeError`；类型层同样不兼容——`@tarojs/components` 的 JSX children 按 React 18 的 `ReactNode`（无 `bigint`）声明，换成 `@types/react` 19 后 Badge / Button / Card 等直接报 TS2322。故 `@types/react` 留在 18.x，与 Taro 一起等 React 19 支持。
- Sass 2 只保留 modern API，`sass.render` / `renderSync` 已删除：库构建只用 `sass.compile()`，可以直接用 2.x；`demo/` 走 Taro 4.3.3 的 Vite 4（legacy API），`sass` 必须留在 1.x。同工作区两份 sass 由 pnpm 各自解析，`demo` 侧实测解析到自己的 1.109.0，库根为 2.1.0，互不覆盖。
- `@parcel/watcher` 是 Sass 的可选依赖，只服务 `--watch`；本库构建只用 `sass.compile()`，不需要它的原生构建产物。
- `--mptk-*` 的 `page` 挂载与 px 单位在 Skyline / WebView 双端的表现无实机证据，属未验证假设，须在 `demo/` 宿主里确认。
- 上游 Taro 类型包对 React 版本的 peer 限制可能比本库 `peerDependencies` 更窄，接入高版本 React 的宿主需自行核对类型层。
- 宿主 `designWidth` 用 Taro 默认 750 即可：本库 tokens 与组件样式按 750 设计宽写长度，`--mptk-font-md: 30px` 经 pxtransform 输出 `30rpx`，视觉仍是 15pt。改成 375 会让 `30px` 输出 `60rpx`、尺寸翻倍，只适用于仍按 375 语义覆盖的宿主。JS 对外内联数字尺寸同样按 750 稿口径经 `src/utils/css-length.ts` 转换（小程序默认输出 `rpx`，`createKitApp` 注入 `Taro.pxTransform` 与 `windowWidth` 并监听 `Taro.onWindowResize` 动态更新，字符串原样透传）；只有原生 API / 测量返回的运行时逻辑 px（安全区、导航栏、`boundingClientRect`、手势位移）与 `0px` 零基线保持 `px`。
- H5 端的 pxtransform 会把 `node_modules` 整体排除（`@tarojs/vite-runner/dist/postcss/postcss.h5.js` 的 `getPostcssExclude` → `isNodeModule`），小程序端没有这层排除（`postcss.mini.js` 只设 `designWidth` / `deviceRatio`）。因此 `dist/` 里的组件样式与主题主产物必须写 px：H5 原样保留才显示得出，改成 rpx 会被浏览器当无效单位丢弃。绕开 pxtransform 的注入层（插件拼进 `app-origin` 的主题层）反向要求 rpx，由构建期另出 `dist/theme/*.rpx.css` 提供；结论与边界见[设计基础](../architecture/design-foundation.md)。

## 更新日志

- 2026-11-07 22:38:06：新建
- 2026-11-07 22:40:05：填实编译期工具链的已核实行为与限制
- 2026-11-08 01:32:55：React 19 类型解析由未验证假设改为 tsc --noEmit 零诊断的结论，保留实机验证边界
- 2026-11-08 15:12:53：React 19 运行时崩溃结论落盘，类型与 demo 依赖口径统一改为 React 18
- 2026-11-08 18:05:01：确认宿主 designWidth 必须为 375，修正 demo 全站尺寸减半
- 2026-11-08 22:53:30：正文去掉实测日期，改由更新日志承载
- 2026-11-11 19:58:19：补 Sass partial 与主题入口的编译规则
- 2026-11-11 22:50:04：同步 font-md 档位为 15px
- 2026-11-12 11:39:43：主题产物改为按文件名自动发现编译
- 2026-12-08 12:25:07：TypeScript 7 CLI 配合官方 TS6 API 兼容包，替代旧 5.x 约束
- 2026-12-08 15:07:14：声明生成归属改为 TypeScript 6 API，Sass 只负责 SCSS 编译
- 2026-12-08 15:39:14：CSS 旁空模块声明归属改为构建脚本直接写出，非 TS6 API 生成
- 2026-12-11 23:33:59：尺寸契约同步为 Taro 默认 750 设计宽：稿面 px 翻倍，JS 逻辑 px、native pt、0px 零基线保持
- 2026-12-16 15:34:58：补已核实行为：H5 pxtransform 排除 node_modules，dist 主产物必须保持 px，注入层另出 rpx 变体
- 2026-12-16 16:11:32：更正此前日志：designWidth 以 Taro 默认 750 为准，2026-11-08 的「必须为 375」结论作废
- 2026-12-18：依赖升级复核：库侧 `sass` 升 2.x（构建只用 `sass.compile()`）、`typescript` 升 7.1.x、`@tarojs/components` 升 4.3.3、`immer` 升 11.2.15；peer 收紧为 Taro `>=4.3.0 <5.0.0`、`react >=18.0.0 <19.0.0`；补 Sass 2 legacy API 与 React 19 类型不兼容的实测结论
- 2026-12-27：JS 对外内联数字尺寸统一为 750 稿口径（`cssLength` 输出 `rpx` / 多端 `Taro.pxTransform`），原生 API / 测量逻辑 px 与 `0px` 零基线保持不变
