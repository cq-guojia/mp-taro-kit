# 20261229-0148-baf2-segmented开放指示器对象配置与文字间距能力: Segmented开放指示器对象配置与文字间距能力

- **Tags**: Segmented, 组件配置, 下划线, 文档, 测试
- **Status**: done · 2026-12-29 02:45:27 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-29 01:48:22 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-29 02:45:27 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

宿主在板块头部使用 `Segmented`（`indicator="line"`、`size="xs"`）做频道切换，当前下划线宽/高/锚点间距/圆角、独立字号、段内左右留白与最小宽、紧凑对齐且可横滚均无公开强类型入口，消费端只能覆盖内部类或手写 CSS 变量对象。

经与用户对齐底座设计原则：
- 不推荐消费端在页面 JSX 里手写 `--mptk-seg-*` 变量对象或覆盖 `.mptk-seg__*` 内部类；
- 通用属性平铺为强类型 Props（数字统一 750 设计稿口径，经 `cssLength` 转换）；
- 形态专属参数收进判别联合对象 `indicator={{ type: 'line', ... }}`（同时保留 `'thumb' | 'line'` 字符串简写向后兼容），避免根级属性膨胀与跨形态误传，为后续新增指示器形态留好扩展位。

## To Do

无（用户已确认验收结案；Skyline / WebView 双端实机视觉复核与 `demo/src/pages/segmented/` 展示示例按需后续另开任务处理）。

## Next

无（任务已结案）。

## Process

- `src/segmented/Segmented.tsx`：
  - 将 `indicator` 扩为 `SegmentedIndicatorProp = 'thumb' | 'line' | { type: 'thumb' } | SegmentedLineIndicator`（判别联合对象形态），`width` / `inset` / `height` / `anchor` / `gap` / `radius` 全部归入 `type: 'line'` 分支，避免根级属性膨胀与跨形态误传。
  - 新增通用强类型 Props：`fontSize?: TextSize | number`、`width` 扩 `'scroll'` + `align?: 'start' | 'center' | 'end'`、`itemPadding?: number`、`itemMinWidth?: number`、`style?: CSSProperties`（保护 `INTERNAL_COLOR_VARS` 与显式 props 派生的 CSS 变量不被覆盖）。
  - 数字尺寸经 `cssLength` 转换，`calc()` 零值走 `calcLength(0) === '0px'`，规避 Skyline 无单位零失效坑。
  - `needsMeasure = width !== 'equal' || needsTextMeasure`，按独立 id 测量 `#${uid}-t${index}`；动态切换导致旧 `cells` 缺文字几何时通过 `readyCells` 走 `static` 轨直至测量完成，保持单一 `resolveIndicatorMode` 入口不变。
  - `static` 降级轨在 `width: 'text'` 或「固定宽 + `anchor: 'text'`」时将兜底线挂进 `.mptk-seg__text` 内；`'item'`/`'inset'` + `anchor: 'text'` 在降级态回落到 `bottom: gap`。
- `src/segmented/style/index.scss`：
  - 收口 `--mptk-seg-line-h` / `--mptk-seg-line-gap`（初值 `0px`）/ `--mptk-seg-line-radius` / `--mptk-seg-font-size` / `--mptk-seg-line-height` 局部槽位，移除 `.mptk-seg--xs .mptk-seg__item` 后代覆写，改由 `.mptk-seg--xs` 切变量。
  - `.mptk-seg--line` 与其 track 改 `overflow: visible`，避免 `anchor: 'text'` + `gap` 裁线。
  - `.mptk-seg--scroll` 用首/尾段 `margin: auto` 实现 `align-end` / `align-center`，溢出时自动收起留白不裁左侧段。
- `src/segmented/index.ts`：补导新增类型（`SegmentedFontSize`、`SegmentedIndicatorConfig`、`SegmentedIndicatorProp`、`SegmentedThumbIndicator`、`SegmentedLineIndicator`、`SegmentedLineWidth`、`SegmentedLineAnchor`、`SegmentedLineRadius`、`SegmentedAlign`）。
- 文档与测试：同步 `docs/api/segmented.md`、`docs/README.md`、`tests/controls.test.mjs`、`tests/render.test.mjs`；未改动 `demo/src/pages/` 与 `demo/src/catalog.ts`。

## Conclusion

- 验证通过：
  - `pnpm run build`：`dist/` 产物 855 个，零 TS / Sass 错误。
  - `pnpm --filter mp-taro-kit-demo build:weapp`：构建通过（14.48s），已核对 `demo/dist/common.wxss` 含 `--mptk-seg-line-gap:0rpx`、`--mptk-seg-line-h`、`--mptk-seg-line-radius`、`--mptk-seg-font-size`、`--mptk-seg-line-height` 及 `mptk-seg--scroll` / `align-end` / `line-text` / `line-item` / `line-fixed` / `line-anchor-text`，`demo/dist/common.js` 含新类名映射。
  - `pnpm test && pnpm run guard`：1026/1026 通过（首跑 `tests/render.test.mjs:2093` 因正则误写 `<div` 而非 `<view` 失败 1 项，修正后全绿），demo `tsc --noEmit` 通过，`guard --release` 通过。
  - `koc-codelint`：15 个改动文件 L0-L5 通过（`biome` 与 `markdownlint-cli2` 本机未安装，已 `[SKIP]`）。
- 未覆盖项：Skyline / WebView 双端实机视觉渲染待用户核对；`demo/src/pages/segmented/index.tsx` 未新增展示示例（按项目约定待授权）。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261229-0148-baf2-segmented开放指示器对象配置与文字间距能力 --note "...". -->
- 2026-12-29 01:48:22 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created and claimed
- 2026-12-29 02:31:14 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 已交付待验收：src/segmented/Segmented.tsx 落地判别联合 indicator 与 fontSize/itemPadding/itemMinWidth/width=scroll+align/style；docs/api/segmented.md 与 docs/README.md 已同步；build(855产物)、demo build:weapp、test(1026/1026)、guard、codelint 全通过；待双端实机核对及确认是否补 demo 示例
- 2026-12-29 02:44:59 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 用户确认结案并发版 v7.1.6；已清理工作文档待办与下一步
- 2026-12-29 02:45:27 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: Segmented 落地判别联合 indicator（type:line 专属 width/inset/height/anchor/gap/radius）、fontSize/itemPadding/itemMinWidth/width=scroll+align/style；build(855产物)、demo build:weapp、test(1026/1026)、guard 与 codelint 全通过，随 v7.1.6 发布
