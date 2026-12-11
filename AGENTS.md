# mp-taro-kit 项目约定

## 阶段性工作必须编译演示站

完成一个阶段性工作（改完一批代码、准备交付或提交）时，主动编译 `demo/`，不等用户提醒：能看到的只有小程序产物，库侧 build / test 全绿不等于演示站能看。

- 顺序固定：先 `pnpm run build` 刷新 `dist/`，再 `pnpm --filter mp-taro-kit-demo build:weapp`；演示站消费同一个 `dist/`，顺序反了会看到旧样式。
- 编译完核对 `demo/dist/` 里改动的实际值，不要只报「已编译」。
- 只改文档或规则、产物不可能变化时可以不编译；其余一律编译。
- 完整命令链与门禁顺序以 [`docs/development/build-and-test.md`](docs/development/build-and-test.md) 为准。

## 演示站显示页不得擅自改动

未经用户明确同意，不得改 `demo/src/pages/` 下的显示页，也不得改 `demo/src/catalog.ts` 的示例、顺序和文案。
按既定流程编译 `demo/dist/` 只刷新产物，不算授权改展示内容。

## 新能力必须可按单元引用

新增组件、命令式 API 或样式时，必须提供直接命中的细粒度出口（用哪个引哪个），不得只挂在子域或顶层聚合出口里；库只提供按用途命名的子路径，不设包根或 `ui/` / `core/` / `runtime/` 之类前缀层。
对外出口登记见 `docs/api/exports.md`，自检由 `scripts/check.mjs` 与 `tests/tree-shaking.test.mjs` 负责。
只改聚合出口、不给细路径视为未完成。
