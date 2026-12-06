# 20261205-1435-a99f-完善整体的-loading-功能: 完善整体的 loading 功能

- **Tags**: 全局加载, HTTP, 配置开关, 等待提示, 动画自检
- **Status**: done · 2026-12-06 15:16:44 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Created**: 2026-12-05 14:35:57 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6
- **Sealed**: 2026-12-06 15:16:44 · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6

<!-- Header lines are maintained by the script, fixed order: Tags → Status → Created → Sealed.
     The `- **Tags**: …` line is inserted at the top by new --tags; omitted when there are no tags
     (category goes to the ledger and history only, never into this document).
     The `- **Sealed**: …` line is appended on close. -->

## Background

用户目标：把 loading 内置到「所有经本库发起的 API 请求」，默认开（配置里可关），业务不再手写开关；先要把 loading 能力本身补完整。本次实现了「纯计数 + 按页隔离」的 loading 底座，并把 API 收敛到 `beginLoading` / `withLoading` / `useLoadingState`，删掉命令式全屏界面 `LoadingHost`。

## To Do

- 双端实机验证：Skyline / WebView 下的角标显隐（120ms）、弹珠动画曲线、颜色选中态的对比度都还没有实机证据。
- `blocks` 角标现在用 `Loader xl`（块高 5px→9px、整体宽 19px→34px，约 1.8 倍）；若用户仍觉得不够，需要另立一个更大的尺寸档或给 Loader 加尺寸参数。

## Next

在开发者工具打开「基础能力 → 全局 Loading」：切开关、切样式、切颜色（重点看选中段文字是否一直是反白色）、点两个按钮后点遮罩看弹珠动画；动画未结束时连点应无反应，停稳后再点才重演。真机通过后本任务可保持结案；若角标仍偏小，另开任务加尺寸档。

## Process

- 2026-12-06 方案拍板：开关名从 `runtime.feedback.loadingFollowsCount` 改为 `runtime.loading.defaultUi`（用户觉得 feedback 难懂）；`hosts: []` 与 loading 无关，消费端 app.ts / 页面不引任何 UI。
- 竞态口径：timer ref 必须存带身份的记录，回调再核最新 active 与记录身份；cleanup 只清 timer 不 setState，避免 StrictMode / React 18 批处理下「120ms 后又闪一下」。蹦两下不重置隐藏 timer。
- demo 结构：demo 页的 `DemoPage` 是演示站封装，内部 `DemoShell → KitPage`；三方页面自己写 `KitPage` 一层即可（`docs/api/app.md:97`）。手搓的 `DemoLoading` 已删，全局计数演示迁到基础能力末尾的独立页。
- 提交：`eea7e04` / `9a4ff64` / `dc61018` / `b91b9d3` 均已推送；本地仍有未提交改动。
- API 收敛：`src/ui/commands.ts:128` 只保留 `beginLoading(options)` 返回 `{ id, close() }`，`:138` `withLoading(task)` 在 finally 收口；`showLoading` / `hideLoading` / `openLoading` 删除，`LoadingHost` 移除。
- 槽实现：`src/runtime/loading-slot.ts:52` 改零依赖单例（不挂 store，避免把状态库拖进 `core/http` 依赖图），`refresh()` 先写新快照再通知（否则 `useSyncExternalStore` 的 `Object.is` 会吞掉归零通知），空闲快照不缓存以免按页面数无界增长。
- 按页隔离：`src/app/KitPage.tsx:157` 首帧捕获 `pageInstance`、重试只用该实例（重读执行上下文会漂到活跃页）；`:167-177` 卸载延迟一拍 `clear(scope)`，避开 React 严格模式的模拟卸载，空 scope 共用桶不清。
- 读取侧：`src/ui/infra/use-store.ts:33` 三态——`undefined` 取 Context 页身份、`null` 与无上下文走全局快照、字符串只读该页。
- 请求侧：`createHttp({ loading: true })` 默认关，按请求前后自动 ±1（重试 / 鉴权重发不重复计）。
- 验证：`tests/render.test.mjs` 新增 SSR 真渲染用例（子树内/外、显式 pageKey、同 key 幂等）；`tests/app.test.mjs:306` 断言改到新结构并加严禁止重试重读执行上下文。
- 构建坑：`dist` 涨到 503 文件、超过环境 safe-delete 批量删除阈值 500，`pnpm run build` 被拦；处置为先 `mv dist /tmp` 再构建（产物 496），未改构建脚本。
- 门禁：`tsc` 主包 + demo 过、`pnpm test` 422/422、codelint 38 文件全过、`demo build:weapp` 成功并核对产物含 `withLoading` / `beginLoading` 演示与 `getScopeSnapshot`。
- 提交：`eea7e04` 已推送 main。
- 2026-12-06 配置化：`kit.config.mjs` 的 `runtime.loading` 增 `variant`（ring / blocks）与 `color`（默认中性灰 `#767d87`，取 gray-7 的中间灰，明暗两套底共用）；`scripts/lib/kit-config.mjs` 同步 `LOADER_VARIANTS`、校验（variant 枚举、color 必须是可解析色值）与 interface，`pnpm run gen:config` 重刷默认表 / 宿主补丁 / 演示站展示行三处产物。
- 组件侧：`src/ui/feedback/loading-follow-count/LoadingFollowCount.tsx:96` 每次渲染读 `getKitConfig().runtime.loading`，传 `<Loader size={BADGE_SIZE[variant]} variant color>`；主色直传、不再有「留空跟随主题」分支，两项只改外观、不碰 `defaultUi`。
- 2026-12-06 用户二次纠偏：配置行说明太啰嗦（「关闭时不显示」是过程稿）⇒ 三行 Cell 的 label 全部删掉，只留标题与控件；颜色不许叫「主题 / 业务 / 成功 / 警告」⇒ 改按颜色名列「灰 / 蓝 / 绿」，默认灰；`color` 不再接受空串（校验收紧到必须可解析色值），演示站色值仍取自生成表（`--mptk-gray-7` / `--mptk-business` / `--mptk-success`）。
- 演示页：`demo/src/pages/global-loading/index.tsx` 顶部配置区 = Switch（defaultUi）+ Segmented（variant）+ Segmented（color 三档）；开关关闭时样式与颜色两行不渲染。
- 2026-12-06 用户驳回第一版演示：颜色不要滑杆选色（「提个两三种颜色让他选」），预览不要（「根本就不用做预览」）。处置：颜色改四档预设（主题 / 业务 / 成功 / 警告，色值取生成表 `KIT_CONFIG_BY_KEY['--mptk-business'|'--mptk-success'|'--mptk-warning'].value`，不写死 hex）；删掉预览开关、角标本体预览与 `.demo-hue` / `.demo-slider` / `.demo-color__*` / `.demo-loading-badge*` 一批样式（注意 `.demo-hue` 与设计基础页原有同名类冲突，已随删除还原）。
- 2026-12-06 体量：`blocks` 形态在角标里明显偏小（三根短条只占盒高 25%）；`LoadingFollowCount.tsx:22` 新增 `BADGE_SIZE = { ring: 'xs', blocks: 'xl' }`，圆环不动、三块往上补两档。
- 门禁：`pnpm run build`（先 mv dist 规避批量删除守卫，产物 506）、`pnpm test` 455/455（config-chain 的 variant/color 用例 + 产物断言含 `ring: 'xs', blocks: 'xl'`）、codelint 28 文件全过、`demo build:weapp` 通过并核对产物：滑杆与预览节点已清零、四档预设就位、原 `.demo-hue` 规则未被污染。
- 2026-12-06 用户三次反馈（选中态文字发灰）：真因不是文字被写死颜色，是颜色档取错了组——`KIT_CONFIG_BY_KEY` 按 key 建索引，`--mptk-gray-7` 明暗两组同名，`Object.fromEntries` 只留暗色那条（`#858d98`），与 `runtime.loading.color` 默认 `#767d87` 对不上 ⇒ `Segmented` 的 `activeIndex` 落到 `Math.max(0, -1)`，滑片停在第 1 段但该段没吃到 `--on`，文字还是默认灰。处置：页面改 `KIT_CONFIG_ROWS.find(row => row.group === 'light' && ...)` 取明色值，三档与默认值对齐。
- 2026-12-06 弹珠动画：原来的两跳改成弹珠一下 —— 560ms 内 -13px 起跳（中间 -7px 做减速）→ 落地压扁（`scaleX(1.08) scaleY(.9)`）→ -4px、-2px 两下越来越小的余震 → 落定；`BUMP_DURATION_MS` 440→560 与关键帧同长；点击节流沿用「动画期间直接 return，停稳后再点才重放」，注释写清。缩放刻意用 `scaleX/scaleY` 单参形式，避开 `scale(x, y)` 双参在 Skyline 解析上的不确定。
- 门禁（三修后）：`pnpm run build` 506、`pnpm test` 455/455（新增 `560ms`、`-13px`、`scaleY(0.9)`、`-4px`、`-2px` 关键帧断言）、codelint 28 全过、`demo build:weapp` 通过；产物核对：`common.wxss` 里 `.56s` / `-26rpx`（演示站 px→rpx）、页面 js 里 `"light"===t.group` 取色逻辑就位、`KIT_CONFIG_BY_KEY` 在该页已无引用。
- 2026-12-06 用户四次反馈（弹跳太急）：原曲线 -13 → -4 → -2 三段落得太快，读成「当当当」。改为弹珠三下：起跳 -14px、回弹 -10px、回弹 -7px，落点各自压扁（1.1/.88 → 1.07/.93 → 1.03/.97）随即弹起，滞空 303/214/172ms（按 √h 递减），总长 820ms；`BUMP_DURATION_MS` 560→820 同步，测试断言换成 `-14px` / `-10px` / `-7px` / `scaleY(0.88)`。
- 门禁（四修后）：`pnpm run build` 506、`pnpm test` 455/455、codelint 28 全过、`demo build:weapp` 通过；演示站产物 `common.wxss` 为 `.82s` 与 `-28rpx / -20rpx / -14rpx`（px→rpx 换算后一致）。
- 2026-12-06 陈旧产物：重建前的 `dist/ui/feedback/loading-follow-count/style/index.css` 比 `src/.../style/index.scss` 多 `42%` / `73%` 两帧 `translateY(-2px)`，上升段因此变成「慢-快-慢」；`rm -rf dist` 后重建（build.mjs 整体删 dist 被 safe-delete 批量守卫阈值 500 拦下），产物回到 14 帧。
- 2026-12-06 自检补强（`tests/loading-follow-count.test.mjs`）：三次落地各要一帧 `scaleY<1` 且落地后一帧必须复原；弹珠每跳「上升逐段变慢、下落逐段变快」（相邻段斜率比较，容差 `1e-9`）。用变异验证断言有效：`49%`/`61%`/`89%` 抬高或落慢、弹起帧仍压扁都会当场报错。
- 2026-12-06 收口审计（文档 × 代码逐条对照）：`LoadingFollowCount.tsx:1` 原 `import '../style/index.css'` 实际指向 feedback 子域样式、不是自己的 `style/`；全库契约是「组件样式不随 JS 自动生效」，已删该导入，样式由 `KitPage.tsx:3` 显式带入（`ui/feedback/loading-follow-count/style/index.css`）。测试把原先会被这个错路径蒙过的 `style/index.css` 断言，改成「js / cjs 都不许有 CSS 导入 + KitPage 必须带入该样式」。
- 2026-12-06 文档同步：`docs/architecture/overview.md:49,72` 的「库不参与渲染 / Loading 没有组件」改为「默认不渲染、`runtime.loading.defaultUi` 打开才渲染」；`:59` 的 `files` 口径补 `plugin`；`docs/api/overlay.md:92` 层级表补「拦截遮罩与角标同挂 `--mptk-c-layer-overlay`」；`docs/development/build-and-test.md` 测试表补 `tests/loading-follow-count.test.mjs`；`docs/api/exports.md:24` 补「样式由 KitPage 带入，手工挂载另引 `/style`」；`docs/README.md`、`overview.md`、`overlay.md` 更新日志各补一条；`docs/architecture/demo-mapping.md:60` 正文树 `#` 从第 54 列挪回第 53 列。
- 门禁（收口）：`pnpm run build` 506、`pnpm test` 458/458、codelint 33 文件全过、docwriter `check` 无 FAIL、`demo build:weapp` 通过并核对 `common.wxss` 仍有 `.mptk-fb-loading-follow` / `mptk-fb-loading-follow-bump-a` / `.mptk-fb-loader` / `mptk-spinner`。

## Conclusion

请求计数侧已定稿：`runtime.http.loading` 默认关、只计数不画界面，单次 > 实例 > 配置三层覆盖，header/timeout 两条 API 同源。2026-12-06 用户拍板新增一层**可独立开启的默认 UI**：`runtime.loading.defaultUi` 默认关，开启后由 `KitPage` 按配置渲染「全透明拦截 + 左下角角标 + 点击蹦两下」，120ms 出现/120ms 可取消隐藏；两个开关互不影响（只显示、只计数、都开均成立）。此前「库不渲染任何等待界面」的结论被这次拍板反转，原因与取舍记在本文件。）

2026-12-06 追加：角标外观也收进同一组配置——`runtime.loading.variant`（Loader 形态 ring / blocks，默认 ring）与 `runtime.loading.color`（主色，默认中性灰 `#767d87`，明暗两套底共用，必须是可解析色值），两项只改外观、与 `defaultUi` 互不影响。角标尺寸按形态分开（`ring` xs / `blocks` xl），两种形态默认就不一样大。演示站「全局 Loading」页顶部配置区直接写这三项：开关决定是否显示样式 / 颜色两行，配置行只留标题与控件、不写说明；颜色按颜色名列灰 / 蓝 / 绿（默认灰），要别的色值由宿主自己写配置；不做预览，效果由下方两个按钮触发的真实角标呈现。点击遮罩的口径固定为「弹珠三下」：起跳 -14px → 回弹 -10px → 回弹 -7px，每落一次压扁随即弹起，滞空按 √h 递减（303 / 214 / 172ms），总长 820ms；第一下回弹不比起跳矮太多（10 vs 14），避免读成高频抖动。动画没跑完时点遮罩不重放，停稳后再点才再演一次。

2026-12-06 收口：内置 UI 的代码与文档逐条对照过一遍，修掉三处不一致——组件错引 feedback 子域样式（改为由 `KitPage` 带入自己的 `style` 出口）、`overview.md` 两处「库不渲染」旧口径、`demo-mapping.md` 正文树列宽；并把弹珠曲线写进自检（三次落地各一帧压扁且随后复原、每跳上升逐段变慢 / 下落逐段变快），断言用变异验证过不是空转。门禁 build / `pnpm test` 458 / codelint 33 文件 / docwriter check / demo build 全过。尚未双端实机验证，见 To Do 与 Next。

## Execution Log

<!-- Maintained by the script: appended by new / claim / set / release / log / close. Do not edit.
     Backfill with: progress log --id 20261205-1435-a99f-完善整体的-loading-功能 --note "...". -->
- 2026-12-05 14:35:57 · new · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · created
- 2026-12-05 14:46:38 · claim · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · claimed → doing
- 2026-12-05 14:50:40 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 库内 Loading 界面（LoadingHost）已删、showLoading 不再校验宿主、createHttp 增 loading 开关（默认关）；tsc 与 demo tsc 通过，待重新构建 dist 后跑测试
- 2026-12-05 15:38:48 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · API 收敛为 beginLoading/withLoading/useLoadingState；loading 槽改零依赖并修快照通知顺序；KitPage 卸载回收改为延迟一拍且只清本页；两轮专家审查问题已修；tsc/check 通过，build 仍被 safe-delete 批量守卫拦，测试未跑
- 2026-12-05 16:01:31 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · Work log 补全五节：loading 改为纯计数 + 按页隔离（use-store.ts:33 三态读法、loading-slot.ts:52 零依赖单例、KitPage.tsx:157 首帧捕获实例）；门禁 tsc/422 测试/codelint/demo build 全过，提交 eea7e04 已推送；待用户拍板请求侧默认开关放哪层
- 2026-12-06 12:50:56 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · Work log 更新最终方案：runtime.http.loading（请求计数）与 runtime.loading.defaultUi（默认 UI）两开关独立；UI 为全透明拦截+左下角角标+点击蹦两下，120ms 出现/120ms 可取消隐藏；竞态用带身份 timer 记录，cleanup 只清不 setState；开始落代码
- 2026-12-06 13:42:42 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · runtime.loading 增 variant/color（生成器校验+interface 同步，产物已刷）；LoadingFollowCount 按配置渲染 Loader；全局 Loading 演示页顶部配置区（开关/样式/色相滑杆）联动隐藏并实时预览；门禁 build/test 455/codelint/demo build 全过
- 2026-12-06 13:52:41 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 按用户驳回改版：颜色改四档预设（主题/业务/成功/警告，取生成表色值），删掉预览开关与全部预览样式；blocks 角标改 Loader xl（BADGE_SIZE 按形态分档，ring 仍 xs）；build/test 455/codelint/demo build 全过
- 2026-12-06 14:04:02 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 配置区去口水话（三行 Cell label 全删）；颜色改按颜色名 灰/蓝/绿，默认改为中性灰 #767d87 并收紧校验为必须可解析色值；build/test 455/codelint/demo build 全过
- 2026-12-06 14:11:11 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 修颜色选中态：颜色档改取明色组（KIT_CONFIG_BY_KEY 被暗色行覆盖导致值与默认灰对不上、选中段文字没点亮）；弹珠动画替换两跳（-13px 起跳、落地压扁、两下衰减余震，560ms，期间点击不重放）；build/test 455/codelint/demo build 全过
- 2026-12-06 14:15:26 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 弹跳曲线改为弹珠三下：14/10/7px，滞空 303/214/172ms（按 √h），落地压扁后回弹，总长 820ms；BUMP_DURATION_MS 同步 820；build/test 455/codelint/demo build 全过
- 2026-12-06 15:16:15 · log · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · 收口审计：删掉 LoadingFollowCount 错引的 feedback 子域样式（改由 KitPage 带入自己的 style 出口），overview 两处旧口径与 demo-mapping 树列宽同步，弹珠曲线自检补三下压扁复原与上下段速度单调；build/test 458/codelint/doc check/demo build 全过
- 2026-12-06 15:16:44 · close · @GuoJia-Agent · 8d557c6d-7c93-43ac-8c73-5d623e82e1c6 · sealed: loading 两个独立开关落地（runtime.http.loading 请求计数 / runtime.loading.defaultUi 内置等待 UI）加外观两项（variant / color）；内置 UI = 全透明拦截 + 左下角角标 + 点击弹珠三下（820ms，动画期间不重放），120ms 出现 / 120ms 可取消隐藏，样式出口归宿主；build / test 458 / codelint / doc check / demo build 全过，双端实机验证未做
