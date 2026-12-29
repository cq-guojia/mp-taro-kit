import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')

/**
 * demo 站专属设置面板：右侧列常驻入口 + 底部半屏弹窗，含明暗、菜单显示、编译模式、版本四项。
 * 这是 demo 自己的能力，不做成库的演示页。
 */
test('demo 设置面板：每页常驻入口，底部面板按内容撑高，四项齐全', () => {
  const shell = read('demo/src/components/DemoBlock.tsx')
  const panel = read('demo/src/components/DemoSettings.tsx')

  // 入口：站级固定 action，不并入页面 actions、不受 hideActions 屏蔽。
  assert.match(shell, /useState\(false\)/, '设置开合状态没在站级管理')
  assert.match(shell, /id: 'demo-settings'/, '缺固定设置入口 id')
  assert.match(shell, /\.\.\.\(actions \?\? \[\]\)/ , '设置入口没并入每页 actions')
  assert.match(shell, /<DemoSettings open=\{settingsOpen\}/, '设置面板没随每页渲染')

  // 弹窗：底部档 + 默认 panel 档（内容撑高）+ 关闭叉用核心默认外上中。
  assert.match(panel, /position="bottom"/, '不是底部弹出')
  assert.doesNotMatch(panel, /surface="none"/, '普通设置面板不该用裸壳')
  assert.doesNotMatch(panel, /panelStyle/, '不该写死高度，内容多高就多高')
  assert.match(panel, /closeable/, '缺关闭叉')
  assert.doesNotMatch(panel, /closePosition/, '关闭按钮该用核心默认值（外上中），不自己指定')
  assert.match(
    read('src/popup/close-position.ts'),
    /bottom:\s*'above-center'/,
    '核心默认必须是外上中（面板外上方居中），不是面板内右上',
  )

  // 根因：贴顶/贴底不写死 height，body 统一 View 按内容撑高。
  const sheet = read('src/popup/style/index.scss')
  for (const pos of ['top', 'bottom']) {
    const matched = new RegExp(`\\.mptk-popup__panel--${pos}\\s*\\{([^}]*)\\}`).exec(sheet)
    assert.ok(matched, `找不到 .mptk-popup__panel--${pos} 规则`)
    assert.doesNotMatch(matched[1], /height:/, `${pos} 档不该写死 height，内容多高就多高`)
  }
  const bodyRule = /\.mptk-popup__body\s*\{([^}]*)\}/.exec(sheet)
  assert.ok(bodyRule, '找不到 .mptk-popup__body 规则')
  assert.match(bodyRule[1], /flex:\s*0 0 auto/, 'body 该按内容撑高')

  // 规范修复防回归：面板不限高；关闭按钮 absolute 写在双类上（压过 .mptk-btn 的 relative），
  // 外置档用 transform 按按钮自身高度移出面板——位置正确的前提是 absolute 真生效。
  const panelRule = /\.mptk-popup__panel\s*\{([^}]*)\}/.exec(sheet)
  assert.ok(panelRule, '找不到 .mptk-popup__panel 规则')
  assert.doesNotMatch(panelRule[1], /max-height\s*:/, '面板不该写 max-height 声明（注释里提到不算）')
  const btnCloseRule = /\.mptk-btn\.mptk-popup__close\s*\{([^}]*)\}/.exec(sheet)?.[1] ?? ''
  assert.match(btnCloseRule, /position:\s*absolute/, '关闭按钮 absolute 必须写在双类上，压过 .mptk-btn{position:relative}')
  // 底部留白取最大、不累加：贴底档 CSS 只留呼吸，横条由 JS 注入真值后写行内覆盖。
  const bottomMatched = /\.mptk-popup__panel--bottom\s*\{([^}]*)\}/.exec(sheet)
  assert.ok(bottomMatched, '找不到 .mptk-popup__panel--bottom 规则')
  assert.doesNotMatch(bottomMatched[1], /padding-bottom\s*:\s*calc\(/, '贴底档不该写 calc(呼吸 + env)，两笔留白相加会白留一截')
  assert.match(
    read('src/popup/Popup.tsx'),
    /resolveBottomInset\(getSafeAreaSnapshot\(\)\)/,
    '贴底弹窗该读注入的底部真值算 max(呼吸, 横条)',
  )
  const aboveRight = /\.mptk-popup__close--above-right\s*\{([^}]*)\}/.exec(sheet)?.[1] ?? ''
  assert.match(aboveRight, /--mptk-popup-close-base-top:\s*0px/, '外右上锚在面板顶边内侧，零基线带单位')
  assert.match(aboveRight, /--mptk-popup-close-base-right:\s*var\(--mptk-space-3\)/, '外右上该保留 right 基线 12px')
  assert.match(aboveRight, /top:\s*calc\(var\(--mptk-popup-close-base-top\)[^}]*--mptk-popup-close-shift-top/, '垂直定位由 CSS 用基线加偏移算出')
  assert.match(aboveRight, /right:\s*calc\(var\(--mptk-popup-close-base-right\)[^}]*--mptk-popup-close-shift-right/, '水平定位由 CSS 用基线加偏移算出')
  assert.match(aboveRight, /transform:\s*translateY\(calc\(var\(--mptk-s-full-neg\) - var\(--mptk-space-3\)\)\)/, '外右上按按钮自身高度上移')

  // 单组 CellGroup、无标题、无副标题、去上下外框线、分隔线不内缩。
  assert.equal((panel.match(/<CellGroup/g) ?? []).length, 1, '应该只有一组 CellGroup')
  assert.doesNotMatch(panel, /<CellGroup[^>]*\btitle=/, 'CellGroup 不该带标题')
  assert.doesNotMatch(panel, /\blabel=/, '不该写副标题')
  assert.doesNotMatch(panel, /<CellGroup[^>]*(?:inset|frame)=/, 'inset / frame 不在 CellGroup 契约里')
  assert.match(panel, /<CellGroup[^>]*border="none"/, 'CellGroup 用 border="none" 关掉组级上下外框线')
  assert.match(panel, /dividerInset=\{false\}/, 'Cell 分隔线不要内缩那种 border')

  // 三处分段控件走库默认档（CONTROL_SIZE_DEFAULT = sm），不写死 xs：滑块比原来大一档。
  assert.equal((panel.match(/<Segmented\b/g) ?? []).length, 3, '明暗 / 菜单显示 / 编译三处分段控件')
  assert.doesNotMatch(panel, /<Segmented[\s\S]{0,120}?size="xs"/, '分段控件不该写死 xs，按默认档摆')

  // 四项：明暗与菜单显示走持久化写入口，编译模式，版本用编译期常量。
  assert.match(panel, /setDemoThemeMode\(next\)/, '明暗模式没接持久化写入口')
  assert.match(panel, /useThemeSnapshot\(\)/, '明暗模式没读当前主题')
  assert.match(panel, /title="菜单显示"/, '缺菜单显示项')
  assert.match(panel, /title="编译模式"/, '缺编译模式项')
  assert.match(panel, /title="当前版本"/, '缺版本项')
  assert.match(panel, /__MTPK_VERSION__/, '版本没用编译期常量')
  assert.match(panel, /__MTPK_BUILD_ID__/, '版本没带编译号')
  assert.equal((panel.match(/<Cell\b/g) ?? []).length, 4, '应该正好四项：明暗 / 菜单显示 / 编译 / 版本')

  // 每页都挂同一个壳：所有展示页经 DemoPage → KitPage，入口不落在某个页面里。
  assert.match(shell, /<KitPage/, 'DemoPage 没走 KitPage')
})

/** 编译模式如实标注：运行时无切引擎 API，confirm 后只重启，真切换靠 Switch Render / 改配置。 */
test('编译模式：confirm 确认后重启，如实标注引擎切换路径', () => {
  const panel = read('demo/src/components/DemoSettings.tsx')

  assert.match(panel, /import dialog from 'mp-taro-kit\/dialog'/, '没用库的对话框子入口')
  assert.match(panel, /dialog\.confirm\(/, '切换前没弹 confirm')
  assert.match(panel, /\.then\(\(ok\) =>/, 'confirm 的 Promise 结果没被处理')
  assert.match(panel, /if \(!ok\) return/, '取消重启后仍继续执行')
  assert.match(panel, /restartMiniProgram/, '确认后没重启')
  // 真实性：不谎称重启就切了引擎，给出开发版强切入口与配置真源。
  assert.match(panel, /Switch Render/, '没标注开发者工具强切入口')
  assert.match(panel, /app\.config\.ts/, '没标注 renderer 配置真源')
  assert.match(panel, /编译期配置/, '没说清是编译期配置')
  assert.match(panel, /重启只重置运行环境/, '没说清重启不改变引擎')

  // 展示值取运行时统一真源 useRendererInfo()；__MTPK_RENDERER__ 仅作编译目标对照，不假装可 setState 切换引擎。
  assert.match(panel, /useRendererInfo\(\)/, '没读运行时统一渲染引擎判定')
  assert.match(panel, /__MTPK_RENDERER__/, '没保留编译目标对照')
  assert.doesNotMatch(panel, /setRenderer|switchRenderer/, '不存在运行时切 renderer 的 API，不能假装调用')
})

/** 产物核对：设置面板与四项文案真进演示站包，中文以 \uXXXX 形式存在。 */
test('演示站产物含设置面板与四项', () => {
  const bundle = read('demo/dist/common.js')
  const esc = (text) => `\\u${[...text].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('\\u')}`
  for (const label of ['设置', '明暗模式', '菜单显示', '仅已开发', '显示全部', '编译模式', '当前版本', '重启', 'Switch Render']) {
    assert.ok(bundle.includes(label) || bundle.includes(esc(label)), `产物缺设置项文案：${label}`)
  }
  assert.match(bundle, /demo-settings/, '产物缺设置入口 id')
  assert.match(bundle, /restartMiniProgram/, '产物缺重启调用')
  assert.doesNotMatch(read('demo/dist/app-origin.wxss'), /\.demo-settings\{/, 'panel 档不该再自画底色内边距')
  assert.doesNotMatch(read('demo/dist/app-origin.wxss'), /demo-settings__title/, '旧标题样式应删除')
  assert.equal(existsSync(join(root, 'demo/src/components/DemoSettings.tsx')), true, '缺设置面板源文件')
})
