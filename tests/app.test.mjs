import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from '@typescript/typescript6'
import { resetKitForTests } from '../dist/testing/index.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')

/** app 出口是 Taro-aware 的唯一装配点；主出口不许静态 import Taro。 */
test('mp-taro-kit/app 出口存在，且仍是唯一 Taro-aware 装配入口', () => {
  assert.equal(existsSync(join(root, 'dist/app/index.js')), true, 'dist/app/index.js 不存在')
  assert.match(read('src/app/index.ts'), /createKitApp/)
  assert.doesNotMatch(
    read('src/app/index.ts'),
    /\bKitPage\b|LoginDialogHost/,
    '页面壳与登录宿主不该再经 app 出口',
  )
  assert.match(read('src/app/create-kit-app.tsx'), /from '@tarojs\/taro'/, 'app 出口必须自己 import Taro')
  assert.match(read('package.json'), /"\.\/app"/, 'package.json 缺 ./app 出口')
  const pkg = JSON.parse(read('package.json'))
  for (const field of ['main', 'module', 'types']) {
    assert.equal(pkg[field], undefined, `package.json 不该再有顶层 ${field} 字段`)
  }
})

/** 浮动列样式随 KitPage 精确出口自带，只引 createKitApp 的 app 出口不带你不需要的样式。 */
test('浮动列样式随 KitPage 自带，app 装配出口不再顶层带样式', () => {
  const src = read('src/kit-page/KitPage.tsx')
  assert.match(src, /from '\.\.\/floating-action\/index\.js'/, 'KitPage 没引浮动列组件')
  assert.match(read('src/floating-action/index.ts'), /import '\.\/style\/index\.css'/, '浮动列出口没自带样式')
  const indexSrc = read('src/app/index.ts')
  assert.doesNotMatch(indexSrc, /style\/index\.css/, 'app 出口不该顶层带样式')
  assert.equal(existsSync(join(root, 'dist/floating-action/style/index.css')), true, 'dist 缺浮动列 css')
  assert.doesNotMatch(read('dist/app/index.d.ts'), /\.css/, '声明文件不该残留 css import')
  // demo 是消费方：显式 import KitPage 后，全局 wxss 必须有规则。
  const globalCss = read('demo/dist/common.wxss')
  assert.match(globalCss, /\.mptk-fab-group--bottom-right/, '全局样式缺浮动列定位规则')
})

/** 命令宿主按能力拆开：遮罩只进 DialogHost；Loading 不再有界面宿主。 */
test('toast / dialog 宿主独立，Loading 界面已移除，对话框遮罩由 ContentPopup 底座提供', () => {
  for (const [file, name] of [['src/toast/ToastHost.tsx', 'ToastHost'], ['src/dialog/DialogHost.tsx', 'DialogHost']]) {
    assert.equal(existsSync(join(root, file)), true, `缺 ${file}`)
    assert.match(read(file.replace(/\/[^/]+$/, '/index.ts')), new RegExp(`export \\{ ${name}`), `${name} 没从自己的出口导出`)
  }
  assert.equal(existsSync(join(root, 'src/dialog/OverlayHost.tsx')), false, '兼容宿主层应已删除')
  assert.doesNotMatch(read('src/app/index.ts'), /LoadingHost|OverlayHost/, 'app 出口还挂着已删的宿主')
  const dialogHost = read('src/dialog/DialogHost.tsx')
  assert.match(dialogHost, /<ContentPopup\b/, 'DialogHost 没走 ContentPopup 底座')
  assert.match(dialogHost, /closable=\{payload\.maskClosable\}/, '对话框遮罩开关没接载荷')
  assert.doesNotMatch(read('src/toast/ToastHost.tsx'), /<Overlay\b/, 'Toast 带了遮罩')
})

/** 命令宿主都有全屏定位与各自层级，否则命令式弹层只在 App 根节点里生成、不进页面视口。 */
test('命令宿主都有全屏定位，空宿主不吃页面点击', () => {
  const css = read('dist/toast/style/index.css')
  const toastHost = /\.mptk-toast-host\s*\{([^}]*)\}/.exec(css)?.[1]
  assert.ok(toastHost, 'Toast 宿主缺全屏定位规则')
  assert.match(toastHost, /position:\s*fixed/, 'Toast 宿主缺全屏定位')
  assert.match(toastHost, /z-index:\s*var\(--mptk-c-layer-toast\)/, 'Toast 不在 toast 档')
  assert.match(css, /\.mptk-toast-layer\s*>\s*\.mptk-toast-track\s*\{[^}]*pointer-events:\s*auto/, 'Toast 子树没恢复命中')

  const dialogCss = read('dist/dialog/style/index.css')
  const dialogHost = /\.mptk-dialog-host\s*\{([^}]*)\}/.exec(dialogCss)?.[1]
  assert.ok(dialogHost, 'Dialog 宿主缺全屏定位规则')
  assert.match(dialogHost, /position:\s*fixed/, 'Dialog 宿主缺全屏定位')
  assert.match(dialogHost, /z-index:\s*var\(--mptk-c-layer-dialog\)/, 'Dialog 不在 dialog 档')
  assert.match(dialogHost, /--mptk-c-layer-overlay:\s*var\(--mptk-c-layer-dialog\)/, 'Dialog 遮罩没抬到 dialog 档')
  assert.match(dialogHost, /--mptk-c-layer-panel:\s*var\(--mptk-c-layer-dialog\)/, 'Dialog 面板没抬到 dialog 档')
  assert.match(dialogCss, /\.mptk-dialog-host\s*>\s*\.mptk-popup\s*\{[^}]*pointer-events:\s*auto/, 'Dialog 子树没恢复命中')

  const commandCss = read('dist/command-host/style/index.css')
  const commandHost = /\.mptk-command-host\s*\{([^}]*)\}/.exec(commandCss)?.[1]
  assert.ok(commandHost, '通用命令宿主缺全屏定位规则')
  assert.match(commandHost, /position:\s*fixed/, '通用命令宿主缺全屏定位')
  assert.match(commandHost, /z-index:\s*var\(--mptk-c-layer-host\)/, '通用命令宿主不在 host 档')
  assert.match(commandHost, /--mptk-c-layer-overlay:\s*var\(--mptk-c-layer-host\)/, '命令弹窗遮罩没抬到 host 档')
  assert.match(commandHost, /--mptk-c-layer-panel:\s*var\(--mptk-c-layer-host\)/, '命令弹窗面板没抬到 host 档')
  assert.match(commandCss, /\.mptk-command-host\s*>\s*\.mptk-command-host__item,\s*\.mptk-command-host\s*>\s*\.mptk-popup\s*\{[^}]*pointer-events:\s*auto/, '命令宿主子树没恢复命中')
  assert.doesNotMatch(commandCss, /mptk-command-host\s*>\s*\*/, 'WXSS 会丢弃通配符选择器，不能靠它恢复命中')
  assert.doesNotMatch(css, /mptk-loading/, '库里不该再有 Loading 界面样式')
})

/** Toast 跨页保留：页面卸载不销毁条目；卡片样式必须从全局命令入口进，不能只跟发起页。 */
test('Toast 跨页保留：卸载宿主不清条目，全局样式含卡片依赖', () => {
  const host = read('src/toast/ToastHost.tsx')
  assert.match(host, /retargetToasts\(scope\)/, '宿主没把显示权交给当前页')
  assert.match(host, /isToastExpanded\(scope\)/, '展开态没按当前页 scope 判定')
  assert.match(host, /useDidHide/, '页面隐藏时没收起本页的展开视图')
  assert.match(host, /releaseToastExpansion\(scope\)/, '页面隐藏时没收起本页的展开视图')
  assert.doesNotMatch(
    host,
    /lifecycle\.scopeOf\(entry\.id\)\s*===\s*scope\)\s*closeToast/,
    '宿主卸载仍在清理本页 toast，返回页面会丢',
  )
  assert.match(read('src/toast/commands.ts'), /expandedScope/, '展开态缺 owner scope')
  assert.match(read('src/toast/commands.ts'), /syncToastTimers/, '计时缺统一同步器')

  /* V1 后 Button 规则不再 Sass 内联进 Toast 聚合，随兄弟 CSS import（button 出口）带入。 */
  const css = read('dist/toast/style/index.css') + read('dist/button/style/index.css')
  assert.match(css, /\.mptk-toast__body\s*\{/, '全局命令样式缺 Toast 卡片规则')
  assert.match(css, /\.mptk-btn\s*\{/, '全局命令样式缺 Toast action 的 Button 规则')
  assert.match(
    read('src/toast/index.ts'),
    /import ['"]\.\.\/button\/style\/index\.css['"]/,
    'Toast 出口没带 Button 依赖样式',
  )
  assert.doesNotMatch(
    read('demo/src/pages/toast/index.tsx'),
    /toast\/style/,
    '演示页仍在按页引 Toast 样式，跨页验证会被掩盖',
  )
})

/** loading 槽是请求内核的依赖：必须保持零依赖，否则 zustand / immer 会被拖进 core/http。 */
test('loading 槽保持零依赖，不挂 store', () => {
  const src = read('src/loading/state.ts')
  assert.doesNotMatch(src, /from '\.\.\/store\//, 'loading 槽不能 import store')
  assert.doesNotMatch(src, /zustand|immer/, 'loading 槽不能引入第三方状态库')
})

/** 按能力判定挂载：没挂 DialogHost 就调 alert 必须当场抛；loading 不依赖界面。 */
test('命令式 API 按能力校验宿主，loading 不参与', async () => {
  resetKitForTests()
  try {
    const dialog = await import(join(root, 'dist/dialog/commands.js'))
    const loading = await import(join(root, 'dist/loading/commands.js'))
    const { markHostMounted, markHostUnmounted, isHostMounted } = await import(join(root, 'dist/utils/host-mounts.js'))
    const { sharedLoadingSlot } = await import(join(root, 'dist/loading/state.js'))

    markHostUnmounted('dialog')
    assert.equal(isHostMounted('dialog'), false, 'dialog 初始不该挂载')

    let error = ''
    try { dialog.alert('x') } catch (caught) { error = String(caught.message) }
    assert.match(error, /DialogHost/, 'dialog 错误信息没点名 DialogHost')

    // 库不再有 Loading 界面：没挂任何宿主时调用也不该抛，否则少配 UI 会打断业务。
    const handle = loading.beginLoading()
    assert.equal(sharedLoadingSlot().getSnapshot().count, 1, 'loading 不该依赖宿主校验')
    assert.equal(handle.close(), true)

    markHostMounted('dialog')
    assert.equal(isHostMounted('dialog'), true)
  } finally {
    resetKitForTests()
  }
})

/** createKitApp 配置指纹 guard：相同配置不重放，配置变了整体重配（兼容 HMR / 多实例）。 */
test('createKitApp 配置指纹 guard 与按需宿主', () => {
  const src = read('src/app/create-kit-app.tsx')
  assert.match(src, /fingerprint/, '缺配置指纹 guard')
  assert.match(src, /state\.fingerprint !== fingerprint/, 'configure 不在 guard 内')
  assert.match(src, /const \{ buildTheme \} = injectGeneratedConfig\(\)/, '缺生成配置注入')
  const injectIndex = src.indexOf('const { buildTheme } = injectGeneratedConfig()')
  const configIndex = src.indexOf('const config = getKitConfig()')
  assert.ok(injectIndex > 0, '缺生成配置注入调用')
  assert.ok(configIndex > injectIndex, '生成配置必须先注入再读取统一配置')
  assert.match(src, /const config = getKitConfig\(\)/, '缺统一配置读取')
  assert.match(src, /configure\(createTaroFaces\(\)\)/, '没把 Taro faces 注入平台层')
  assert.match(src, /configureSafeArea\(/, '没注入安全区真值')
  assert.match(src, /bottomInset/, '没注入底部横条真值')
  assert.match(src, /screenHeight - safeArea\.bottom/, '底部横条没按屏幕高减安全区底边算')
  assert.match(src, /safeArea && typeof windowInfo\.screenHeight/, 'safeArea / screenHeight 缺失时没兜底')
  assert.match(src, /setThemeMode\(/, '没注入主题')
  assert.match(src, /appOptions\.commandHosts \?\? \[\]/, '默认宿主不是空，违背按需配置')
  assert.match(src, /setKitHosts\(appOptions\.commandHosts \?\? \[\]\)/, '宿主没登记到页面壳')
  assert.doesNotMatch(src, /hosts\.map\(/, '宿主不该留在 App 根节点，Taro 不投影到页面')
  const page = read('src/kit-page/KitPage.tsx')
  assert.match(page, /kitHosts\(\)/, 'KitPage 没读取宿主注册表')
  assert.match(page, /<Host key=\{`mptk-command-host-/, 'KitPage 没在页面树里渲染宿主')
  assert.doesNotMatch(page, /sharedLoadingSlot\(\)\.clear\(scope\)/, 'KitPage 不再用独立定时器清 loading，统一由核心卸载收口')
  assert.match(page, /unregisterPageLifecycleDriver/, 'KitPage 驱动卸载时要注销驱动')
  const slot = read('src/kit-page/page-lifecycle-slot.ts')
  assert.match(slot, /entry\.core\.unload\(\)/, '最后一个驱动卸载后要收口生命周期核心')
})

/** 窗口色：createKitApp 始终登记，KitPage 每页 onShow 按当前主题重刷，颜色来自统一配置。 */
test('窗口背景色按页重刷，覆盖自设主题与系统相反的转场首帧', () => {
  const src = read('src/app/create-kit-app.tsx')
  assert.match(src, /setWindowBackgroundSync\(/, 'createKitApp 没登记窗口色同步')
  assert.match(
    src,
    /setWindowBackgroundSync\(\(dark\) => applyWindowBackground\(dark\)\)/,
    '固定按当前主题同步窗口底色，不再有开关',
  )
  assert.doesNotMatch(src, /themeConfig|syncWindowBackground/, '旧的主题底色入参与开关必须删干净')

  const page = read('src/kit-page/KitPage.tsx')
  assert.match(page, /useDidShow\(/, 'KitPage 没挂页面显示生命周期')
  assert.match(page, /syncWindowBackground\(getThemeSnapshot\(\)\.dark\)/, '页面显示时没按当前主题重刷窗口色')

  const registry = read('src/app/kit-window-background.ts')
  assert.match(registry, /createSingleton/, '窗口色注册表没走跨副本单例')
  assert.match(registry, /slot\(\)\.sync\?\.\(dark\)/, '未登记时同步必须静默无效')

  assert.equal(existsSync(join(root, 'dist/app/kit-window-background.js')), true, 'dist 缺窗口色注册表')
  assert.match(read('dist/kit-page/KitPage.js'), /syncWindowBackground/, '产物丢了按页重刷')
})

/** KitPage：每页包一层的页面壳，默认回顶可关、业务项可加，不碰受控 scrollTop。 */
test('KitPage 默认回顶可关可加，滚动回执只读不回写', () => {
  const src = read('src/kit-page/KitPage.tsx')
  assert.match(src, /<BackToTop/, 'KitPage 没默认挂回顶')
  assert.match(src, /hideActions/, '缺屏蔽开关')
  assert.match(src, /actions\?:/, '缺业务追加项')
  assert.match(src, /createContext/, '缺滚动回执 context')
  assert.match(src, /useBackToTop/, '回顶显隐没接 hook')
  assert.doesNotMatch(src, /scrollTop=/, 'KitPage 不许回写受控 scrollTop')
  assert.doesNotMatch(src, /onScrollTopChange/, 'KitPage 不许用逐帧驱动回调')
})

/**
 * 回顶自动认领：不传 scrollViewId 时扫直接 children 的第一个 ScrollView 注入能力，
 * 找不到静默无效；传了 id 走原路径。注入逻辑是零平台依赖纯函数，产物必须存在。
 */
test('回顶自动认领第一个 ScrollView，找不到静默无效，显式 id 仍走原路径', () => {
  const kit = read('src/kit-page/KitPage.tsx')
  const inject = read('src/kit-page/scroll-inject.ts')

  // KitPage：默认 id 不再写死，两条路径分流。
  assert.doesNotMatch(kit, /scrollViewId\s*=\s*'mptk-page-scroll'/, '默认 id 写死会盖掉自动认领')
  assert.match(kit, /scrollViewId === undefined\s*\?\s*injectFirstScrollView/, '没传 id 没走自动认领')
  assert.match(kit, /scrollViewId \?\? auto\?\.id \?\? null/, '目标 id 没接住自动认领结果')
  assert.match(kit, /if \(targetId === null\) return/, '找不到滚动区时回顶没静默返回')
  assert.match(kit, /cached\.id === targetId/, '节点缓存没按 id 失效')

  // 纯函数：只认直接子节点、尊重已有 id、强制 enhanced、包装 onScroll。
  assert.match(inject, /Children\.map/, '没扫直接 children')
  assert.match(inject, /child\.type !== scrollViewType && child\.type !== 'scroll-view'/, '两端 ScrollView 没都识别')
  assert.match(inject, /props\.id \?\? injection\.id/, '没尊重消费方自己写的 id')
  assert.match(inject, /enhanced: true/, '没强制开增强模式（ScrollViewContext 才生效）')
  assert.match(inject, /injection\.onScroll\(event\.detail\.scrollTop\)/, '没把滚动位置喂给回执')
  assert.match(inject, /props\.onScroll\?\.\(event\)/, '吞掉了消费方自己的 onScroll')
  assert.doesNotMatch(kit, /ScrollKeeper|lastTopRef|getScrollTop|useScrollLocked/, '页面壳仍用已废弃的滚动方案')

  // 产物齐全：纯函数必须真进 dist，否则 app 出口运行时报错。
  assert.equal(existsSync(join(root, 'dist/kit-page/scroll-inject.js')), true, 'dist 缺 scroll-inject.js')
  assert.match(read('dist/kit-page/scroll-inject.js'), /cloneElement/, 'dist 注入逻辑丢了 cloneElement')
})

/** demo 入口一条接入，且所有 demo 页都经 KitPage 得到右侧列。 */
test('demo 一条接入 + 页面壳统一走 KitPage', () => {
  const app = read('demo/src/app.tsx')
  assert.match(app, /createKitApp\(/, 'demo 入口没用 createKitApp')
  assert.doesNotMatch(app, /configureSafeArea\(/, 'demo 不该再手写安全区')
  assert.doesNotMatch(app, /configure\(faces\)/, 'demo 不该再手写 faces')
  const shell = read('demo/src/components/DemoBlock.tsx')
  assert.match(shell, /<KitPage/, 'DemoPage 没用 KitPage')
  assert.doesNotMatch(shell, /useKitPageScroll/, 'DemoPage 主路径不该手写滚动回执（KitPage 自动注入）')
  // 导航栏走 KitPage.navBar；主路径直接吃 KitPage 内置滚动壳，只有 scroll={false} 的演示页保留手写 ScrollView。
  assert.match(shell, /<KitPage[^>]*navBar=\{shellNavBar\}/, '外壳没把导航栏交给 KitPage 装配')
  assert.match(shell, /scroll=\{false\}/, '底层轴演示页没走 scroll={false} 兼容路径')
  assert.match(shell, /<KitPage[^>]*>[\s\S]*?<ScrollView/, '兼容路径的 ScrollView 不是 KitPage 直接子节点')
  assert.doesNotMatch(shell, /DemoNav/, '页面壳仍保留独立的 DemoNav 导航条')
  assert.equal(existsSync(join(root, 'demo/src/components/DemoShell.tsx')), false, '私有 DemoShell 没删净')
})

/** 用 Taro 桩加载 current-page，避免把 Taro runtime 拉进 Node 测试。 */
function loadCurrentPageWith(taroStub) {
  const source = read('src/app/current-page.ts')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  const requireDist = createRequire(import.meta.url)
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, (id) => {
    if (id === '@tarojs/taro') return { __esModule: true, default: taroStub }
    // current-page 依赖跨副本单例：用真实产物，避免测试里另造一套 id 生成逻辑。
    if (id.endsWith('/singleton.js')) return requireDist('../dist/utils/singleton.cjs')
    throw new Error(`意外的 require: ${id}`)
  })
  return mod.exports
}

test('当前页身份只取页面栈顶，不被执行上下文实例带偏', () => {
  assert.doesNotMatch(read('src/app/current-page.ts'), /getCurrentInstance/, '命令身份不许读执行上下文实例')
  const pageA = {}
  const pageB = {}
  const api = loadCurrentPageWith({
    getCurrentPages: () => [pageA, pageB],
    getCurrentInstance: () => ({ page: pageA }),
  })
  assert.equal(api.currentPageKeyFromTaro(), api.pageKeyOf(pageB), '栈顶 B 页才是当前页')
  assert.notEqual(api.currentPageKeyFromTaro(), api.pageKeyOf(pageA), '执行上下文的 A 页不能成为身份')
})

test('页面栈为空时当前页身份为空串，不猜一个页面', () => {
  const api = loadCurrentPageWith({
    getCurrentPages: () => [],
    getCurrentInstance: () => ({ page: {} }),
  })
  assert.equal(api.currentPageKeyFromTaro(), '', '页面栈为空时不能退回执行上下文实例')
})

test('页面宿主身份只在首帧取一次，拿不到不重读执行上下文', () => {
  const source = read('src/kit-page/KitPage.tsx')
  assert.doesNotMatch(source, /mptk-debug/, '诊断日志不许留在源码')
  assert.doesNotMatch(source, /const pageKey = pageKeyOf\(Taro\.getCurrentInstance\(\)\.page\)/, '不能每次渲染重取宿主身份')
  assert.match(
    source,
    /if \(lifecycleHostRef\.current === null\) lifecycleHostRef\.current = resolvePageLifecycleHost\(parentPageKey\)/,
    '页面宿主身份应由 ref 惰性捕获，只在首帧取一次',
  )
  assert.match(
    source,
    /const pageKey = lifecycleHost\.key !== '' \? lifecycleHost\.key : null/,
    '页面 Context key 应取宿主身份，隐藏页晚挂不能被当前活跃实例带偏',
  )
  assert.doesNotMatch(
    source,
    /pageKeyOf\(Taro\.getCurrentInstance\(\)\.page\)/,
    '拿不到身份也不许重读执行上下文，否则身份会漂到活跃页',
  )
  assert.doesNotMatch(
    source,
    /resolveAttempt|setResolveAttempt/,
    '首帧拿不到实例时不再做无效重试',
  )
})

/** 取消信号接线：request / upload 共用一份实现，Node 直接测，不拉 Taro runtime。 */
function fakeSignal() {
  const listeners = new Set()
  return {
    signal: {
      aborted: false,
      addEventListener: (_event, listener) => listeners.add(listener),
      removeEventListener: (_event, listener) => listeners.delete(listener),
    },
    fire: () => { for (const listener of listeners) listener() },
    listenerCount: () => listeners.size,
  }
}

test('linkAbort：signal 中止时取消任务，任务结束后摘掉监听', async () => {
  const { linkAbort } = await import('../dist/app/abort-link.js')
  const fake = fakeSignal()
  let aborted = 0
  let resolveTask
  const settled = new Promise((resolve) => { resolveTask = resolve })
  linkAbort(fake.signal, () => { aborted += 1 }, settled)
  assert.equal(fake.listenerCount(), 1, '没结束时必须挂着监听')
  assert.equal(aborted, 0, '没中止前不能动任务')
  fake.fire()
  assert.equal(aborted, 1, '中止信号必须落到平台任务上')
  resolveTask()
  await settled
  await Promise.resolve()
  assert.equal(fake.listenerCount(), 0, '任务结束必须摘监听（否则长命 signal 上会越堆越多）')
  fake.fire()
  assert.equal(aborted, 1, '摘掉之后重复触发不能再取消')
})

test('linkAbort：已中止的 signal 立刻取消，不再挂监听；没 signal 时什么都不做', async () => {
  const { linkAbort } = await import('../dist/app/abort-link.js')
  const fake = fakeSignal()
  fake.signal.aborted = true
  let aborted = 0
  linkAbort(fake.signal, () => { aborted += 1 }, Promise.resolve())
  assert.equal(aborted, 1, '进来就已中止的 signal 必须立刻取消任务')
  assert.equal(fake.listenerCount(), 0, '已经中止的 signal 不会二次触发，不必挂监听')
  let touched = 0
  linkAbort(undefined, () => { touched += 1 }, Promise.resolve())
  assert.equal(touched, 0, '没传 signal 不能凭空取消')
})

test('taro-faces 的 request 与 upload 都走同一份取消接线', () => {
  const source = read('src/app/taro-faces.ts')
  assert.match(source, /import \{ linkAbort \} from '\.\/abort-link\.js'/, '取消接线没抽成单文件')
  assert.match(
    source,
    /linkAbort\(options\.signal, \(\) => task\.abort\(\), promise\)/,
    'request 没接取消信号',
  )
  assert.match(
    source,
    /linkAbort\(options\.signal, \(\) => task\.abort\(\), response\)/,
    'upload 没接取消信号',
  )
  assert.doesNotMatch(source, /addEventListener\('abort'/, '取消监听只许在 abort-link 里挂，避免两处实现走岔')
})

test('taro-faces 把平台缓存开关透传到 Taro.request，不在适配层吞掉', () => {
  const source = read('src/app/taro-faces.ts')
  assert.match(
    source,
    /Taro\.request\(\{[\s\S]*?enableCache: options\.enableCache,[\s\S]*?\} as unknown as Parameters<typeof Taro\.request>\[0\]\)/,
    'enableCache 必须落在 Taro.request 的实参里；漏了这一跳，上层传了也到不了平台',
  )
  assert.doesNotMatch(
    source,
    /Taro\.uploadFile\(\{[\s\S]*?\} as unknown as Parameters<typeof Taro\.uploadFile>\[0\]\)[\s\S]*?enableCache/,
    'uploadFile 没有缓存选项，不能顺手加',
  )
})
