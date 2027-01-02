/**
 * 产物级按需引入自检：不是看源码里"理论上可摇"，而是把 dist 的对话框子入口真打包一次，
 * 逐字检查没有把 Loading / FloatingAction 等无关宿主与组件带进来。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const entry = join(root, 'dist/dialog/index.js')

/**
 * 禁入词匹配：
 * - 纯标识符按非标识符边界匹配（`Loader` 不命中 `loadLoader`）；
 * - 连字符名（如 `mptk-dialog`）前缀不能贴在标识符/连字符后，但允许后缀扩展，
 *   这样 BEM 子元素 `mptk-dialog__body` 也能被检出；
 * - 非标识符开头（如 `@tarojs`）按子串匹配，避免 `\b` 恒不命中。
 */
function forbiddenPattern(token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (/^[A-Za-z_$][\w$]*$/.test(token)) return new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`)
  if (/^[A-Za-z_]/.test(token)) return new RegExp(`(?<![\\w$-])${escaped}`)
  return new RegExp(escaped)
}

test('禁入词匹配自测：标识符边界与 BEM 子元素都要准确', async () => {
  assert.match('class="mptk-dialog__body"', forbiddenPattern('mptk-dialog'), '连字符名要命中 BEM 子元素')
  assert.doesNotMatch('const x = "my-mptk-dialog"', forbiddenPattern('mptk-dialog'), '前缀相邻连字符不算')
  assert.match('function Loader() {}', forbiddenPattern('Loader'))
  assert.doesNotMatch('function loadLoader() {}', forbiddenPattern('Loader'))
})

// esbuild 由 Taro 构建链传递安装；用常驻 JS API service 打包，避免每次 bundle 冷启 CLI 子进程。缺失即抛错，绝不静默 skip。
const esbuild = (() => {
  const pnpm = join(root, 'node_modules/.pnpm')
  if (!existsSync(pnpm)) throw new Error('[tree-shaking] 找不到 node_modules/.pnpm，请先 pnpm install')
  const hit = readdirSync(pnpm)
    .map((name) => [name, /^esbuild@(\d+)\.(\d+)\.(\d+)(?:_|$)/.exec(name)])
    .filter(([, match]) => match !== null)
    .sort(([, a], [, b]) => Number(a[1]) - Number(b[1]) || Number(a[2]) - Number(b[2]) || Number(a[3]) - Number(b[3]))
    .at(-1)?.[0]
  if (hit === undefined) throw new Error('[tree-shaking] 找不到 esbuild JS API，请先 pnpm install（本测试不允许跳过）')
  const pkg = join(pnpm, hit, 'node_modules/esbuild')
  if (!existsSync(join(pkg, 'lib/main.js'))) throw new Error(`[tree-shaking] esbuild JS API 缺失：${pkg}`)
  return createRequire(import.meta.url)(pkg)
})()

const SHARED_EXTERNALS = [
  'react', 'react/jsx-runtime', '@tarojs/components', '@tarojs/taro',
  'zustand', 'zustand/*', 'immer', 'js-utils-depot', 'js-utils-depot/*',
]

function buildBundle(source, outfile, external = SHARED_EXTERNALS) {
  return esbuild.build({
    entryPoints: [source], outfile, bundle: true, format: 'esm', platform: 'neutral',
    external, loader: { '.css': 'empty' }, write: false, logLevel: 'silent',
  }).then((result) => result.outputFiles[0].text)
}

async function bundle(names, dir, from = entry) {
  const source = join(dir, 'entry.mjs')
  const out = join(dir, `${names.join('-')}.js`)
  writeFileSync(source, `import { ${names.join(', ')} } from ${JSON.stringify(from)}\nglobalThis.__mptk = { ${names.join(', ')} }\n`)
  return buildBundle(source, out)
}

test('对话框子入口只带自己的宿主，不连带 Loading / FloatingAction', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['confirm'], dir)
    assert.match(output, /\bpushDialog\b/, '对话框产物缺 confirm 的实现')
    for (const gone of ['mptk-dialog-host', 'LoadingHost', 'FloatingAction', 'beginLoading', 'withLoading', 'mptk-fab', 'mptk-loading-host']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 confirm 却带进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('引 confirm + DialogHost 只带 ContentPopup，不带 Loading / FloatingAction', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['confirm'], dir, entry, ['DialogHost'])
    for (const kept of ['mptk-dialog-host', 'ContentPopup', 'pushDialog']) {
      assert.match(output, forbiddenPattern(kept), `对话框产物缺 ${kept}`)
    }
    for (const gone of ['LoadingHost', 'FloatingAction', 'beginLoading', 'withLoading', 'mptk-fab', 'mptk-loading-host']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `对话框产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Toast 子入口只带自己的宿主，不连带 Dialog / Loading / FloatingAction', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['showToast'], dir, join(root, 'dist/toast/index.js'))
    assert.match(output, /ensureMounted\(["']toast["']/, 'Toast 产物缺 showToast 的实现')
    for (const gone of ['mptk-toast-host', 'DialogHost', 'LoadingHost', 'FloatingAction', 'beginLoading', 'withLoading', 'mptk-fab', 'mptk-loading-host']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 showToast 却带进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('图片弹窗子入口只带命令，不连带 Dialog / Toast 宿主与组件', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['showImagePopup'], dir, join(root, 'dist/image-popup/index.js'))
    assert.match(output, /ensureMounted\(["']image-popup["']/, '图片弹窗产物缺 showImagePopup 的实现')
    // 报错文案里会出现 ImagePopupHost 这个名字，按宿主/组件专属 DOM 类名判断代码是否真被打进来。
    for (const gone of ['mptk-image-popup-host', 'mptk-image-popup__panel', 'mptk-dialog', 'mptk-toast']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 showImagePopup 却带进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('图片弹窗宿主带 ImagePopup，但不连带 Dialog / Toast', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['showImagePopup'], dir, join(root, 'dist/image-popup/index.js'), ['ImagePopupHost'])
    for (const kept of ['mptk-image-popup-host', 'function ImagePopup(', 'mptk-image-popup__panel']) {
      assert.match(output, new RegExp(kept.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `图片弹窗产物缺 ${kept}`)
    }
    for (const gone of ['DialogHost', 'ToastHost', 'mptk-dialog', 'mptk-toast']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `图片弹窗宿主混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('loading 默认命令对象只带计数与句柄，不连带 Loading / Loader / Spinner 界面', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['beginLoading', 'withLoading'], dir, join(root, 'dist/loading/index.js'))
    assert.match(output, /function beginLoading/, 'loading 默认对象缺 beginLoading 实现')
    for (const gone of ['mptk-fb-loading', 'mptk-fb-loader', 'mptk-spinner', 'jsx-runtime', 'Loader', 'Spinner']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 loading 命令却带进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('控件色 helper 是内部共享代码：能力经组件 props 暴露，不单独开口', async () => {
  const mod = await import(pathToFileURL(join(root, 'dist/utils/control-color.js')).href)
  for (const name of ['resolveControlColor', 'resolveControlInk', 'CONTROL_COLORS']) {
    assert.ok(name in mod, `内部 helper 缺 ${name}`)
  }
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  for (const key of Object.keys(pkg.exports)) {
    assert.doesNotMatch(key, /^\.\/hooks(?:\/|$)/, `内部 hooks 不该公开为子路径：${key}`)
    assert.notStrictEqual(key, './utils', '内部 utils 不该公开')
    assert.notStrictEqual(key, './js-utils', 'js-utils 裸聚合口不该公开，域内细路径可以')
  }
})

async function bundleWithDeps(names, dir, from, isDefault = false, named = []) {
  const source = join(dir, 'entry.mjs')
  const out = join(dir, `${isDefault ? 'default-' : ''}${[...names, ...named].join('-')}.js`)
  const importLine = isDefault
    ? `import def${named.length ? `, { ${named.join(', ')} }` : ''} from ${JSON.stringify(from)}`
    : `import { ${names.join(', ')} } from ${JSON.stringify(from)}`
  const globalLine = `globalThis.__mptk = { ${isDefault
    ? [...names.map((n) => `${n}: def.${n}`), ...named].join(', ')
    : names.join(', ')} }`
  writeFileSync(source, `${importLine}\n${globalLine}\n`)
  return buildBundle(source, out)
}

function bundleDefault(names, dir, from = entry, named = []) {
  return bundleWithDeps(names, dir, from, true, named)
}

test('js-utils 域细分出口可直接引用：delay、result 与 dayjs 各自独立、不串入组件', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const delayOut = await bundleWithDeps(['delay'], dir, join(root, 'dist/js-utils/delay.js'))
    assert.match(delayOut, /from "js-utils-depot\/delay"/, 'delay 应从 depot 的 delay 子路径转发')
    assert.doesNotMatch(delayOut, /dayjs/, 'delay 不该串入 dayjs')

    const resultOut = await bundleDefault(['createResult', 'toResult'], dir, join(root, 'dist/js-utils/result.js'))
    assert.match(resultOut, /from "js-utils-depot\/result"/, 'result 应从 depot 的 result 子路径转发')
    assert.doesNotMatch(resultOut, /depot\/dayjs|depot\/delay/, 'result 不该串入 dayjs / delay')

    const dayjsOut = await bundleWithDeps(['dayjs'], dir, join(root, 'dist/js-utils/dayjs/index.js'))
    assert.match(dayjsOut, /from "js-utils-depot\/dayjs"/, 'dayjs 应从 depot 的 dayjs 子路径转发')
    assert.doesNotMatch(dayjsOut, /depot\/delay/, 'dayjs 不该串入 delay 实现')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store 底座可单独打包：不带 React / Taro（zustand vanilla 为 external）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['createKitStore'], dir, join(root, 'dist/store/index.js'))
    assert.match(output, /\bsignatureOf\b/, 'store 产物缺 createKitStore 的实现')
    for (const gone of ['react', 'useSyncExternalStore', '@tarojs', 'zustand/middleware']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `store 产物混进了 ${gone}`)
    }
    assert.doesNotMatch(output, /window\.localStorage|require\(['"]window['"]\)/, 'store 产物不应真调用 window')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('闸门判定可单独打包：零平台依赖，不带 React / Taro / 任何控件', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const gateEntry = join(root, 'dist/utils/gate-decide.js')
    const source = join(dir, 'gate-entry.mjs')
    const out = join(dir, 'gate.js')
    writeFileSync(source, `import { decideGate } from ${JSON.stringify(gateEntry)}\nglobalThis.__gate = decideGate\n`)
    const output = await buildBundle(source, out, [])
    assert.match(output, /function decideGate\(/, '闸门判定没进产物（模板标识符不算证据）')
    for (const gone of ['react', 'useContext', '@tarojs', 'mptk-btn', 'DialogHost']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `纯判定产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store 根出口零 React 依赖；store/react 是独立 React 绑定出口', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const pure = await bundleDefault(['createKitStore'], dir, join(root, 'dist/store/index.js'))
    for (const gone of ['react', 'useSyncExternalStore', 'useKitStore', 'defineKitStore']) {
      assert.doesNotMatch(pure, forbiddenPattern(gone), `store 根出口混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const bound = readFileSync(join(root, 'dist/store/react.js'), 'utf8')
  assert.match(bound, /useSyncExternalStore/, 'store/react 出口带 React 桥接')
  assert.match(bound, /createKitStore/, 'store/react 复用根出口工厂')
})

test('品牌色角色派生可单独打包：零平台依赖，不带 React / Taro / Button', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['deriveButtonRoles', 'contrastRatio'], dir, join(root, 'dist/utils/color-roles.js'))
    for (const kept of ['function deriveButtonRoles(', 'function contrastRatio(']) {
      assert.match(output, new RegExp(kept.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `品牌色产物缺 ${kept}`)
    }
    for (const gone of ['react', 'useState', '@tarojs', 'mptk-btn--', 'resolveButtonColor', 'DEFAULT_KIT_CONFIG', 'secondFloor']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `纯派生产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('按钮色派生只连带 color-roles，不带 React / Taro / Button 组件', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['resolveButtonColor'], dir, join(root, 'dist/button/button-color.js'))
    assert.match(output, /function deriveButtonRoles\(/, '应连带纯派生函数 color-roles')
    for (const gone of ['react', 'useState', '@tarojs', 'mptk-btn--']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `按钮色产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('app 默认入口只带 core，各 withXxx 按需带入，互不串入', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const from = join(root, 'dist/app/index.js')
    const output = await bundleDefault(['createKitApp'], dir, from)
    assert.match(output, /function createTaroFaces\(/, 'createKitApp 产物缺 Taro faces 装配')
    for (const gone of [
      'KitPage', 'mptk-fab', 'floating-action', 'configureHttp', 'createHttp',
      'pickAuthorization', 'setGlobalShare', 'setBehaviorRegistry', 'setNavBarHomePolicy',
      'setNavBarPresets', 'getNavBarPresets', 'resolveNavBarProps', 'nav-bar-presets',
    ]) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 app.createKitApp 却带进了 ${gone}`)
    }

    const domains = {
      http: { kept: [/function createHttp\(/, /pickAuthorization/], gone: ['configureHttp', 'createHttp', 'pickAuthorization'] },
      share: { kept: [/setGlobalShare/], gone: ['setGlobalShare'] },
      navBar: { kept: [/setNavBarHomePolicy/, /setNavBarPresets/], gone: ['setNavBarHomePolicy'] },
      behaviors: { kept: [/setBehaviorRegistry/], gone: ['setBehaviorRegistry'] },
      pullDownRefresh: { kept: [/setPullDownRefreshPolicy/], gone: ['setPullDownRefreshPolicy'] },
      secondFloor: { kept: [/setSecondFloorPolicy/], gone: ['setSecondFloorPolicy'] },
    }
    const integrations = [
      { builder: 'withHttp', own: 'http' },
      { builder: 'withShare', own: 'share' },
      { builder: 'withNavBar', own: 'navBar' },
      { builder: 'withBehaviors', own: 'behaviors' },
      { builder: 'withPullDownRefresh', own: 'pullDownRefresh' },
      { builder: 'withSecondFloor', own: 'secondFloor' },
    ]
    for (const { builder, own } of integrations) {
      const bundled = await bundleDefault([], dir, from, [builder])
      for (const pattern of domains[own].kept) {
        assert.match(bundled, pattern, `${builder} 产物缺自己的实现 ${pattern}`)
      }
      for (const [domain, spec] of Object.entries(domains)) {
        if (domain === own) continue
        for (const token of spec.gone) {
          assert.doesNotMatch(bundled, forbiddenPattern(token), `${builder} 产物混进了 ${domain} 的 ${token}`)
        }
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('share 细出口零 Taro：只带分享配置 hook 与注册表，不串入页面壳 / 命令宿主', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault([], dir, join(root, 'dist/share/index.js'), ['useShare'])
    assert.match(output, /\bregisterPageShare\b/, 'share 产物缺页面登记实现')
    assert.match(output, /\buseEffect\b/, 'share 产物缺 useShare hook')
    for (const gone of ['@tarojs', 'getCurrentPages', 'KitPage', 'ToastHost', 'DialogHost']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `share 产物混进了 ${gone}`)
    }
    const evaluation = await bundleDefault(['dispatchShare', 'hasPageShare', 'createShareHandler'], dir, join(root, 'dist/share/index.js'))
    assert.match(evaluation, /function createShareHandler\(/, 'share 求值入口产物缺 createShareHandler')
    for (const gone of ['@tarojs', 'getCurrentPages', 'KitPage', 'ToastHost', 'DialogHost', 'useEffect', 'react']) {
      assert.doesNotMatch(evaluation, forbiddenPattern(gone), `share 求值入口产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('frequency 出口零 React / Taro / kit-page：不串入 UI 样式；其他组件产物不串入 frequency', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['createFrequency', 'check', 'tryAcquire'], dir, join(root, 'dist/frequency/index.js'))
    assert.match(output, /function createFrequency\(/, 'frequency 产物缺 createFrequency 实现')
    assert.match(output, /function normalizeRecord\(/, 'frequency 产物缺记录归一化实现')
    assert.match(output, /frequency-session/, 'frequency 产物缺 session 内存存储实现')
    for (const gone of [
      'react', 'useState', '@tarojs', 'KitPage', 'ToastHost', 'jsx-runtime',
      'mptk-kit-page', 'mptk-dialog', 'mptk-toast', 'mptk-overlay', 'mptk-button',
    ]) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `frequency 产物混进了 ${gone}`)
    }
    assert.doesNotMatch(output, /\.(?:css|scss)['"]/, 'frequency 产物不应引入样式')

    const component = await bundleDefault(['confirm'], dir, join(root, 'dist/dialog/index.js'))
    for (const gone of ['createFrequency', 'frequency-session', 'normalizeRecord', 'tryAcquire']) {
      assert.doesNotMatch(component, forbiddenPattern(gone), `对话框产物混进了 frequency 的 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('countdown 出口零 Taro：纯函数零 React，hook 只依赖 React', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const from = join(root, 'dist/countdown/index.js')
    const pure = await bundleDefault(['splitCountdown', 'resolveCountdownTarget'], dir, from)
    assert.match(pure, /function splitCountdown\(/, 'countdown 纯函数产物缺拆解实现')
    assert.match(pure, /function resolveCountdownTarget\(/, 'countdown 纯函数产物缺目标解析实现')
    for (const gone of ['useCountdown', 'useEffect', '@tarojs', 'react']) {
      assert.doesNotMatch(pure, forbiddenPattern(gone), `countdown 纯函数产物混进了 ${gone}`)
    }
    const hook = await bundleDefault([], dir, from, ['useCountdown'])
    assert.match(hook, /function useCountdown\(/, 'countdown 产物缺 useCountdown 实现')
    for (const gone of ['@tarojs', 'getCurrentPages', 'KitPage']) {
      assert.doesNotMatch(hook, forbiddenPattern(gone), `countdown 产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('behaviors 出口只有类型，运行器零 Taro / React：只复用跨副本单例', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['createBehaviorRunner'], dir, join(root, 'dist/behaviors/runner.js'))
    assert.match(output, /\bgetBehaviorRegistry\b/, '运行器缺注册表读数')
    for (const gone of ['@tarojs', 'react', 'jsx-runtime', 'KitPage', 'ToastHost']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `behaviors 产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const declaration = readFileSync(join(root, 'dist/behaviors/index.d.ts'), 'utf8')
  assert.match(declaration, /interface KitBehaviorsMap/, '公开出口应带扩展目标 KitBehaviorsMap')
  assert.match(declaration, /interface KitBehaviorMethods/, '公开出口应带扩展目标 KitBehaviorMethods')
})

test('生命周期核心只带启动门与行为注册表，不串入页面壳 / 命令宿主 / 样式', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['createPageLifecycle'], dir, join(root, 'dist/kit-page/lifecycle-core.js'))
    assert.match(output, /getStartupReady|startup/, '生命周期核心产核缺启动门依赖')
    assert.match(output, /createSingleton/, '启动门应复用跨副本单例')
    assert.match(output, /publishPageScope/, '页面作用域应由核心发布')
    assert.doesNotMatch(output, /@tarojs\/taro|getCurrentPages/, '生命周期核心不该把 Taro 拖进来')
    assert.doesNotMatch(output, /jsx-runtime|from\s*["']react["']/, '生命周期核心不该把 React 拖进来')
    for (const gone of ['ToastHost', 'DialogHost', 'beginLoading', 'mptk-page', 'mptk-fab']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `生命周期核心产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('页面作用域单元只带当前页身份与跨副本单例，不串入页面壳 / 命令宿主 / 样式', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['getPageScope'], dir, join(root, 'dist/kit-page/page-scope.js'))
    assert.match(output, /currentPageKey/, '页面作用域没按当前页身份取表')
    assert.doesNotMatch(output, /@tarojs\/taro|getCurrentPages/, '页面作用域不该把 Taro 拖进来')
    assert.match(output, /createSingleton/, '页面作用域应复用跨副本单例')
    assert.doesNotMatch(output, /PageScopeContext|page-scope-context/, '页面作用域不走 Context')
    for (const gone of ['ToastHost', 'DialogHost', 'beginLoading', 'mptk-page', 'mptk-fab']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `页面作用域产物混进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('display 组件级细路径各引各的，不串入兄弟组件', async () => {
  const cases = [
    ['Divider', 'divider', ['Badge', 'Tag', 'Cell']],
    ['Badge', 'badge', ['Divider', 'Tag', 'Cell']],
    ['Tag', 'tag', ['Divider', 'Badge', 'Cell']],
  ]
  for (const [name, unit, others] of cases) {
    const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
    try {
      const output = await bundle([name], dir, join(root, `dist/${unit}/index.js`))
      assert.match(output, new RegExp(`\\bmptk-${unit}\\b`), `${unit} 产物缺自己的实现（模板里的 ${name} 标识符不算证据）`)
      for (const other of others) {
        assert.doesNotMatch(output, new RegExp(`\\b${other}\\b`), `${unit} 产物混进了 ${other}`)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('Loading 子入口只带计数命令，不连带 Dialog / Toast / 任何界面', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['withLoading'], dir, join(root, 'dist/loading/commands.js'))
    assert.match(output, /function withLoading/, '命令实现必须一起带出（模板只写 withLoading 标识符，不能拿它当证据）')
    assert.match(output, /function beginLoading/, '开启入口必须一起带出')
    for (const gone of ['DialogHost', 'ToastHost', 'mptk-dialog', 'mptk-toast', 'mptk-fb-loading', 'jsx-runtime']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 withLoading 却带进了 ${gone}`)
    }
    // 配置表里有 dialog.confirm 这个键，裸词 confirm 会差到它；只查命令实现本身。
    assert.doesNotMatch(output, /\bfunction (?:confirm|showToast)\b/, '只引 withLoading 却带进了命令实现')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('router 公开出口具名导出 router 门面，不导出低层五函数与 buildUrl', async () => {
  const mod = await import(pathToFileURL(join(root, 'dist/router/index.js')).href)
  assert.equal(typeof mod.default?.to, 'function')
  assert.equal(mod.router, mod.default, '具名 router 与默认门面同实例')
  for (const gone of ['navigateTo', 'redirectTo', 'switchTab', 'reLaunch', 'navigateBack', 'buildUrl']) {
    assert.equal(gone in mod, false, `router 出口不该再具名导出 ${gone}`)
  }
})

test('http 公开出口同时提供默认门面与可摇树具名导出', async () => {
  const mod = await import(pathToFileURL(join(root, 'dist/http/index.js')).href)
  for (const name of [
    'createHttp', 'configureHttp', 'getHttp', 'bearerAuth',
    'HttpError', 'normalizeError', 'isCancelled', 'RETRYABLE_METHODS',
  ]) {
    const expected = name === 'RETRYABLE_METHODS' ? 'object' : 'function'
    assert.equal(typeof mod.default?.[name], expected, `http 默认对象缺 ${name}`)
    assert.equal(typeof mod[name], expected, `http 出口缺具名 ${name}`)
    assert.equal(mod[name], mod.default[name], `http 具名 ${name} 与默认门面不同源`)
  }
})

test('weapp 子入口只带自己的入口与注入读取，不连带路由 / 网络 / 存储', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundleDefault(['weapp'], dir, join(root, 'dist/native.js'))
    // 查实现特征而不是入口名：`weapp` 这个标识符 bundle 模板自己就会写，断言它恒为真
    for (const kept of ['invokeFace', 'isThenable', 'callSync()']) {
      assert.match(output, new RegExp(`\\b${kept}\\b`), `weapp 产物缺 ${kept}`)
    }
    for (const gone of ['createHttp', 'bearerAuth', 'createStorage', 'navigateTo', 'buildUrl']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 weapp 却带进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('内置等待 UI 是细粒度单元，计数命令不带它', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const ui = await bundle(['LoadingFollowCount'], dir, join(root, 'dist/kit-page/LoadingFollowCount.js'))
    assert.match(ui, /mptk-fb-loading-follow/, '细出口应能单独拿到内置 UI')
    assert.match(ui, /mptk-overlay/, '拦截层复用全库唯一 Overlay')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const cmdDir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const cmd = await bundle(['withLoading'], cmdDir, join(root, 'dist/loading/commands.js'))
    assert.doesNotMatch(cmd, /mptk-fb-loading-follow/, '只引计数命令不能带进 UI')
    assert.doesNotMatch(cmd, /mptk-overlay/, '只引计数命令不能带进遮罩')
  } finally {
    rmSync(cmdDir, { recursive: true, force: true })
  }
})

test('通用命令宿主是细粒度单元，不连带 Dialog / Toast / ImagePopup', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['createCommandHost'], dir, join(root, 'dist/command-host/index.js'))
    for (const kept of ['createCommandHost', 'commandHostState', 'useOverlayLifecycle']) {
      assert.match(output, new RegExp(`\\b${kept}\\b`), `命令宿主产物缺 ${kept}`)
    }
    for (const gone of ['mptk-dialog-host', 'mptk-toast-host', 'mptk-image-popup-host', 'createHttp', 'beginLoading']) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `只引 createCommandHost 却带进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('四个 motion-* 细出口各自只带自己的原生标签，不串入兄弟原语', async () => {
  const tags = {
    'motion-track': 'mptk-motion-track',
    'motion-scroll': 'mptk-motion-scroll',
    'motion-scale': 'mptk-motion-scale',
    'motion-press': 'mptk-motion-press',
  }
  for (const [unit, tag] of Object.entries(tags)) {
    const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
    try {
      const output = await bundle([`Motion${unit.split('-')[1].replace(/^./, (ch) => ch.toUpperCase())}`], dir, join(root, `dist/${unit}/index.js`))
      assert.match(output, new RegExp(tag), `${unit} 产物缺 ${tag}`)
      for (const [otherUnit, otherTag] of Object.entries(tags)) {
        if (otherUnit === unit) continue
        assert.doesNotMatch(output, forbiddenPattern(otherTag), `${unit} 产物混进了 ${otherTag}`)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('CSS 副作用出口有 TS 7 可用的类型声明，不用 ignoreDeprecations', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const cssExports = Object.entries(pkg.exports).filter(([, target]) => {
    const resolved = typeof target === 'string' ? target : target?.default
    return typeof resolved === 'string' && resolved.endsWith('.css')
  })
  assert.ok(cssExports.length > 0, '没有发现 CSS 副作用出口')

  for (const [name, target] of cssExports) {
    const types = typeof target === 'string' ? undefined : target.types
    assert.ok(types, `${name} 缺 types 条件`)
    const declaration = join(root, String(types))
    assert.ok(existsSync(declaration), `${name} 的声明文件不存在：${declaration}`)
    assert.equal(readFileSync(declaration, 'utf8').trim(), 'export {}', `${name} 的声明不是空模块`)
  }
})

test('跨引擎布局原语三出口互相独立：grid-view / list-view / scroll-section 不串入其它原语', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const grid = await bundle(['GridView'], dir, join(root, 'dist/grid-view/index.js'))
    assert.match(grid, /mptk-grid-view__column/, 'grid-view 产物缺 GridView 实现')
    for (const gone of ['mptk-list-view', 'mptk-scroll-section', 'ListView', 'ScrollSection']) {
      assert.doesNotMatch(grid, forbiddenPattern(gone), `只引 GridView 却带进了 ${gone}`)
    }

    const list = await bundle(['ListView'], dir, join(root, 'dist/list-view/index.js'))
    assert.match(list, /mptk-list-view__item/, 'list-view 产物缺 ListView 实现')
    for (const gone of ['mptk-grid-view', 'mptk-scroll-section', 'GridView', 'ScrollSection']) {
      assert.doesNotMatch(list, forbiddenPattern(gone), `只引 ListView 却带进了 ${gone}`)
    }

    const section = await bundle(['ScrollSection'], dir, join(root, 'dist/scroll-section/index.js'))
    assert.match(section, /mptk-scroll-section/, 'scroll-section 产物缺 ScrollSection 实现')
    for (const gone of ['mptk-grid-view', 'mptk-list-view', 'GridView', 'ListView']) {
      assert.doesNotMatch(section, forbiddenPattern(gone), `只引 ScrollSection 却带进了 ${gone}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('极简 KitPage 入口不串入按需重型能力、immer 与整份默认配置', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-shake-'))
  try {
    const output = await bundle(['KitPage'], dir, join(root, 'dist/kit-page/index.js'))
    assert.match(output, /function KitPage\(/, '极简 KitPage 缺核心壳')
    for (const gone of [
      'function ElasticWaveIndicator(', 'function useSecondFloorGuide(', 'function LoadingFollowCount(',
      'function createFrequency(', 'zustand/middleware',
    ]) {
      assert.doesNotMatch(output, forbiddenPattern(gone), `极简 KitPage 混进了 ${gone}`)
    }
    const withFeatures = await bundle(['ElasticWaveIndicator'], dir, join(root, 'dist/kit-page/with-features.js'))
    assert.match(withFeatures, /function ElasticWaveIndicator\(/, '按需入口缺指示器实现')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
