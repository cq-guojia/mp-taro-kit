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
test('mp-taro-kit/app 出口存在，主出口仍不 import Taro', () => {
  assert.equal(existsSync(join(root, 'dist/app/index.js')), true, 'dist/app/index.js 不存在')
  assert.match(read('src/app/index.ts'), /createKitApp/)
  assert.match(read('src/app/index.ts'), /KitPage/)
  assert.match(read('src/app/index.ts'), /setLoginDialog/)
  assert.doesNotMatch(read('src/index.ts'), /@tarojs\/taro/, '主出口不许 import Taro')
  assert.match(read('src/app/create-kit-app.tsx'), /from '@tarojs\/taro'/, 'app 出口必须自己 import Taro')
  assert.match(read('package.json'), /"\.\/app"/, 'package.json 缺 ./app 出口')
})

/** 浮动列样式随 KitPage 精确出口自带，只引 createKitApp 的 app 出口不带你不需要的样式。 */
test('浮动列样式随 KitPage 自带，app 装配出口不再顶层带样式', () => {
  const src = read('src/app/KitPage.tsx')
  assert.match(src, /import ['"]\.\.\/ui\/layout\/floating-action\/style\/index\.css['"]/, 'KitPage 没自带浮动列样式')
  const indexSrc = read('src/app/index.ts')
  assert.doesNotMatch(indexSrc, /floating-action\/style\/index\.css/, 'app 出口不该顶层带浮动列样式')
  assert.equal(existsSync(join(root, 'dist/ui/layout/floating-action/style/index.css')), true, 'dist 缺浮动列 css')
  assert.equal(existsSync(join(root, 'dist/app/kit-page.js')), true, 'dist 缺 app/kit-page 精确出口')
  assert.doesNotMatch(read('dist/app/index.d.ts'), /\.css/, '声明文件不该残留 css import')
  // demo 是消费方：显式 import KitPage 后，全局 wxss 必须有规则。
  const globalCss = read('demo/dist/common.wxss')
  assert.match(globalCss, /\.mptk-fab-group--bottom-right/, '全局样式缺浮动列定位规则')
})

/** 命令宿主按能力拆开：遮罩只进 DialogHost；Loading 不再有界面宿主。 */
test('toast / dialog 宿主独立，Loading 界面已移除，对话框遮罩由 ContentPopup 底座提供', () => {
  for (const name of ['ToastHost', 'DialogHost']) {
    assert.equal(existsSync(join(root, `src/ui/infra/${name}.tsx`)), true, `缺 ${name}.tsx`)
    assert.match(read(`src/ui/infra/index.ts`), new RegExp(`export \\{ ${name}`), `${name} 没导出`)
  }
  assert.equal(existsSync(join(root, 'src/ui/infra/LoadingHost.tsx')), false, 'Loading 界面宿主应从库里移除')
  assert.doesNotMatch(read('src/ui/infra/index.ts'), /LoadingHost/, 'infra 出口还在导出 LoadingHost')
  assert.doesNotMatch(read('src/app/index.ts'), /LoadingHost/, 'app 出口还在导出 LoadingHost')
  const dialogHost = read('src/ui/infra/DialogHost.tsx')
  assert.match(dialogHost, /<ContentPopup\b/, 'DialogHost 没走 ContentPopup 底座')
  assert.match(dialogHost, /closable=\{payload\.maskClosable\}/, '对话框遮罩开关没接载荷')
  assert.doesNotMatch(read('src/ui/infra/ToastHost.tsx'), /<Overlay\b/, 'Toast 带了遮罩')
  assert.doesNotMatch(read('src/ui/infra/OverlayHost.tsx'), /<Overlay\b/, '兼容层不该重复实现遮罩')
  assert.match(read('src/ui/infra/OverlayHost.tsx'), /<ToastHost/, '兼容层没组合 ToastHost')
  assert.match(read('src/ui/infra/OverlayHost.tsx'), /<DialogHost/, '兼容层没组合 DialogHost')
  assert.doesNotMatch(read('src/ui/infra/OverlayHost.tsx'), /LoadingHost/, '兼容层不该再组合 LoadingHost')
})

/** 命令宿主都有全屏定位，否则命令式弹层只在 App 根节点里生成、不进页面视口。 */
test('命令宿主都有全屏定位，空宿主不吃页面点击', () => {
  const css = read('dist/ui/infra/style/index.css')
  const group = css.match(/\.mptk-overlay-host,[\s\S]*?\.mptk-dialog-host\s*\{([\s\S]*?)\}/)
  assert.ok(group, '命令宿主没进同一条全屏定位选择器')
  assert.match(group[1], /position:\s*fixed/, '宿主缺全屏定位，命令式弹层不会显示')
  for (const host of ['overlay', 'toast', 'dialog']) {
    assert.match(group[0], new RegExp(`\\.mptk-${host}-host`), `${host} 宿主没进公共定位选择器`)
  }
  const hit = css.match(/\.mptk-overlay-host\s*>\s*\.mptk-toast-host[\s\S]*?\.mptk-dialog-host\s*>\s*\.mptk-popup\s*\{([\s\S]*?)\}/)
  assert.ok(hit, '弹出子树没恢复命中的选择器')
  assert.match(hit[1], /pointer-events:\s*auto/, '弹出子树没恢复命中')
  assert.doesNotMatch(css, /mptk-loading/, '库里不该再有 Loading 界面样式')
  assert.doesNotMatch(css, /mptk-(?:toast|dialog|overlay)-host\s*>\s*\*/, 'WXSS 会丢弃通配符选择器，不能靠它恢复命中')
})

/** Toast 跨页保留：页面卸载不销毁条目；卡片样式必须从全局命令入口进，不能只跟发起页。 */
test('Toast 跨页保留：卸载宿主不清条目，全局样式含卡片依赖', () => {
  const host = read('src/ui/infra/ToastHost.tsx')
  assert.match(host, /retargetToasts\(scope\)/, '宿主没把显示权交给当前页')
  assert.match(host, /isToastExpanded\(scope\)/, '展开态没按当前页 scope 判定')
  assert.match(host, /useDidHide/, '页面隐藏时没收起本页的展开视图')
  assert.match(host, /releaseToastExpansion\(scope\)/, '页面隐藏时没收起本页的展开视图')
  assert.doesNotMatch(
    host,
    /lifecycle\.scopeOf\(entry\.id\)\s*===\s*scope\)\s*closeToast/,
    '宿主卸载仍在清理本页 toast，返回页面会丢',
  )
  assert.match(read('src/ui/commands.ts'), /expandedScope/, '展开态缺 owner scope')
  assert.match(read('src/ui/commands.ts'), /syncToastTimers/, '计时缺统一同步器')

  const css = read('dist/ui/infra/style/index.css')
  assert.match(css, /\.mptk-toast__body\s*\{/, '全局命令样式缺 Toast 卡片规则')
  assert.match(css, /\.mptk-btn\s*\{/, '全局命令样式缺 Toast action 的 Button 规则')
  assert.match(
    read('src/ui/feedback/toast/style/index.scss'),
    /@use ['"][^'"]*actions\/style\/index['"]/,
    'Toast 样式没带 Button 依赖',
  )
  assert.doesNotMatch(
    read('demo/src/pages/toast/index.tsx'),
    /ui\/feedback\/toast\/style/,
    '演示页仍在按页引 Toast 样式，跨页验证会被掩盖',
  )
})

/** loading 槽是请求内核的依赖：必须保持零依赖，否则 zustand / immer 会被拖进 core/http。 */
test('loading 槽保持零依赖，不挂 store', () => {
  const src = read('src/runtime/loading-slot.ts')
  assert.doesNotMatch(src, /from '\.\.\/store\//, 'loading 槽不能 import store')
  assert.doesNotMatch(src, /zustand|immer/, 'loading 槽不能引入第三方状态库')
})

/** 按能力判定挂载：没挂 DialogHost 就调 alert 必须当场抛；loading 不依赖界面。 */
test('命令式 API 按能力校验宿主，loading 不参与', async () => {
  resetKitForTests()
  const ui = { ...await import(join(root, 'dist/ui/index.js')) }
  const { markHostMounted, markHostUnmounted, isHostMounted } = ui

  markHostUnmounted('dialog')
  assert.equal(isHostMounted('dialog'), false, 'dialog 初始不该挂载')

  let error = ''
  try { ui.alert('x') } catch (caught) { error = String(caught.message) }
  assert.match(error, /DialogHost/, 'dialog 错误信息没点名 DialogHost')

  // 库不再有 Loading 界面：没挂任何宿主时调用也不该抛，否则少配 UI 会打断业务。
  const handle = ui.beginLoading()
  assert.equal(ui.uiState().loading.getSnapshot().count, 1, 'loading 不该依赖宿主校验')
  assert.equal(handle.close(), true)

  markHostMounted('dialog')
  assert.equal(isHostMounted('dialog'), true)
  resetKitForTests()
})

/** createKitApp 配置指纹 guard：相同配置不重放，配置变了整体重配（兼容 HMR / 多实例）。 */
test('createKitApp 配置指纹 guard 与按需宿主', () => {
  const src = read('src/app/create-kit-app.tsx')
  assert.match(src, /fingerprint/, '缺配置指纹 guard')
  assert.match(src, /state\.fingerprint !== fingerprint/, 'configure 不在 guard 内')
  assert.match(src, /configure\(createTaroFaces/, '没把 Taro faces 注入 core')
  assert.match(src, /configureSafeArea\(/, '没注入安全区真值')
  assert.match(src, /bottomInset/, '没注入底部横条真值')
  assert.match(src, /screenHeight - safeArea\.bottom/, '底部横条没按屏幕高减安全区底边算')
  assert.match(src, /safeArea && typeof windowInfo\.screenHeight/, 'safeArea / screenHeight 缺失时没兜底')
  assert.match(src, /setThemeMode\(/, '没注入主题')
  assert.match(src, /options\.hosts \?\? \[\]/, '默认宿主不是空，违背按需配置')
  assert.match(src, /setKitHosts\(options\.hosts \?\? \[\]\)/, '宿主没登记到页面壳')
  assert.doesNotMatch(src, /hosts\.map\(/, '宿主不该留在 App 根节点，Taro 不投影到页面')
  const page = read('src/app/KitPage.tsx')
  assert.match(page, /kitHosts\(\)/, 'KitPage 没读取宿主注册表')
  assert.match(page, /<Host key=\{`mptk-command-host-/, 'KitPage 没在页面树里渲染宿主')
  assert.match(page, /uiState\(\)\.loading\.clear\(scope\)/, 'KitPage 没在卸载时回收本页等待句柄')
  assert.match(page, /scope !== ''/, '空 scope 是共用桶，卸载时不许清')
})

/** 窗口色：createKitApp 登记，KitPage 每页 onShow 按当前主题重刷，未配 themeConfig 则不越权。 */
test('窗口背景色按页重刷，覆盖自设主题与系统相反的转场首帧', () => {
  const src = read('src/app/create-kit-app.tsx')
  assert.match(src, /setWindowBackgroundSync\(/, 'createKitApp 没登记窗口色同步')
  assert.match(
    src,
    /setWindowBackgroundSync\(themeConfig === undefined \? null : \(dark\) => applyWindowBackground\(dark, themeConfig\)\)/,
    '未配 themeConfig 时必须登记 null，不越权改窗口色',
  )

  const page = read('src/app/KitPage.tsx')
  assert.match(page, /useDidShow\(/, 'KitPage 没挂页面显示生命周期')
  assert.match(page, /syncWindowBackground\(getThemeSnapshot\(\)\.dark\)/, '页面显示时没按当前主题重刷窗口色')

  const registry = read('src/app/kit-window-background.ts')
  assert.match(registry, /createSingleton/, '窗口色注册表没走跨副本单例')
  assert.match(registry, /slot\(\)\.sync\?\.\(dark\)/, '未登记时同步必须静默无效')

  assert.equal(existsSync(join(root, 'dist/app/kit-window-background.js')), true, 'dist 缺窗口色注册表')
  assert.match(read('dist/app/KitPage.js'), /syncWindowBackground/, '产物丢了按页重刷')
})

/** KitPage：每页包一层的页面壳，默认回顶可关、业务项可加，不碰受控 scrollTop。 */
test('KitPage 默认回顶可关可加，滚动回执只读不回写', () => {
  const src = read('src/app/KitPage.tsx')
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
  const kit = read('src/app/KitPage.tsx')
  const inject = read('src/app/scroll-inject.ts')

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
  assert.doesNotMatch(kit, /ScrollKeeper|lastTopRef|getScrollTop|useScrollLocked|scrollY/, '页面壳仍用已废弃的滚动方案')

  // 产物齐全：纯函数必须真进 dist，否则 app 出口运行时报错。
  assert.equal(existsSync(join(root, 'dist/app/scroll-inject.js')), true, 'dist 缺 scroll-inject.js')
  assert.match(read('dist/app/scroll-inject.js'), /cloneElement/, 'dist 注入逻辑丢了 cloneElement')
})

/** 登录窗真行为：未注册 reject、注册后 resolve、替换组件兑现旧 pending、无 Taro/React 依赖。 */
test('登录窗协议真行为', async () => {
  const src = read('src/app/login-dialog.ts')
  assert.doesNotMatch(src, /@tarojs\/taro/, '登录窗协议不许依赖 Taro')
  assert.doesNotMatch(src, /from 'react'/, '登录窗协议不许依赖 React')

  const login = await import(join(root, 'dist/app/login-dialog.js'))

  // 未注册即 reject。
  await assert.rejects(() => login.requireLogin(), /未注册登录窗/)

  // 注册后 resolve(true) 兑现，重复 resolve 无副作用。
  login.setLoginDialog(() => null)
  const first = login.requireLogin()
  login.resolveLogin(true)
  assert.equal(await first, true)
  login.resolveLogin(false) // 无 pending，不该影响后续

  // 替换组件先把旧 pending 兑现成 false，不永久挂起。
  login.setLoginDialog(() => null)
  const pending = login.requireLogin()
  login.setLoginDialog(() => null)
  assert.equal(await pending, false)

  // 注销后再次调用又走 reject。
  login.setLoginDialog(null)
  await assert.rejects(() => login.requireLogin(), /未注册登录窗/)
})

/** 登录窗渲染宿主：注册的 UI 必须被真正渲染，resolve 接库协议。 */
test('登录窗有渲染宿主，注册 UI 不再无处挂', () => {
  assert.equal(existsSync(join(root, 'dist/app/LoginDialogHost.js')), true, '缺 LoginDialogHost 产物')
  const host = read('src/app/LoginDialogHost.tsx')
  assert.match(host, /useSyncExternalStore/, '宿主没订阅注册变化')
  assert.match(host, /resolve/, '宿主没把 resolve 接给业务 UI')
  assert.match(read('src/app/index.ts'), /LoginDialogHost/, 'app 出口没导出登录宿主')
})

/** demo 入口一条接入，且所有 demo 页都经 KitPage 得到右侧列。 */
test('demo 一条接入 + 页面壳统一走 KitPage', () => {
  const app = read('demo/src/app.tsx')
  assert.match(app, /createKitApp\(/, 'demo 入口没用 createKitApp')
  assert.doesNotMatch(app, /configureSafeArea\(/, 'demo 不该再手写安全区')
  assert.doesNotMatch(app, /configure\(faces\)/, 'demo 不该再手写 faces')
  const shell = read('demo/src/components/DemoShell.tsx')
  assert.match(shell, /<KitPage/, 'DemoShell 没用 KitPage')
  assert.doesNotMatch(shell, /useKitPageScroll/, 'DemoShell 主路径不该手写滚动回执（KitPage 自动注入）')
  // ScrollView 是 KitPage 直接子节点才能被认领；主路径不写死 id / enhanced。
  assert.match(shell, /<KitPage[^>]*>[\s\S]*?<DemoNav[\s\S]*?<ScrollView/, 'ScrollView 不是 KitPage 直接子节点')
  assert.match(shell, /nav \?\? <DemoNav/, '外壳缺页面级 nav 覆盖，NavBar 展示页只能把第二条导航条塞进卡片')
  assert.match(shell, /enhanced=\{scrollViewId !== undefined\}/, '主路径还自己写了 enhanced')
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

test('页面宿主身份只在首帧取一次，拿不到走有限次重试', () => {
  const source = read('src/app/KitPage.tsx')
  assert.doesNotMatch(source, /mptk-debug/, '诊断日志不许留在源码')
  assert.doesNotMatch(source, /const pageKey = pageKeyOf\(Taro\.getCurrentInstance\(\)\.page\)/, '不能每次渲染重取宿主身份')
  assert.match(
    source,
    /useState\(\(\) => Taro\.getCurrentInstance\(\)\.page\)/,
    '页面实例应由 useState 惰性捕获，只在首帧取一次',
  )
  assert.match(
    source,
    /useState<string \| null>\(\(\) => pageKeyOf\(pageInstance\) \?\? null\)/,
    '宿主身份应由首帧捕获的实例推出',
  )
  assert.doesNotMatch(
    source,
    /pageKeyOf\(Taro\.getCurrentInstance\(\)\.page\)/,
    '重试不许重读执行上下文，否则身份会漂到活跃页',
  )
  assert.match(source, /resolveAttempt >= 3/, '首帧拿不到身份要有重试，且必须有上限')
  assert.match(
    source,
    /setResolveAttempt\(/,
    '重试计数必须前进：把同一个 null 写回 state 会被 React 跳过，重试只会发生一次',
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
