/**
 * 出口形态门禁：18 个运行时出口只留默认项对象（default object），运行时具名导出仅限
 * React hooks、组件 / Host、Taro 适配器与四个 withXxx builder。
 * 直接 import dist 产物枚举真实导出键，源码写了什么不算数。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { preResolve } from './helpers/resolve.mjs'
import { makeComponentsStub } from './helpers/components-stub.mjs'
import { TARO_COMMON_API } from './helpers/taro-stub.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime'])
const componentsStub = makeComponentsStub(PRE_RESOLVED.get('react'))

const taroStub = `
const noop = () => {}
export const useDidShow = (fn) => { (globalThis.__mptkShowHooks ??= []).push(fn) }
export const useDidHide = noop
export const useLoad = (fn) => { (globalThis.__mptkLoadHooks ??= []).push(fn) }
export const useReady = (fn) => { (globalThis.__mptkReadyHooks ??= []).push(fn) }
export const useUnload = (fn) => { (globalThis.__mptkUnloadHooks ??= []).push(fn) }
export const useShareAppMessage = (cb) => { (globalThis.__mptkShareHooks ??= []).push(cb) }
export default {
  createSelectorQuery: () => ({ select: () => ({ boundingClientRect: () => {} }), exec: (cb) => cb([null]) }),
  getCurrentInstance: () => ({ page: { route: 'pages/test/index' } }),
  getApp: () => globalThis.__mptkTestApp,
${TARO_COMMON_API}}
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/components') return { url: 'mptk-test:components', shortCircuit: true }
    if (specifier === '@tarojs/taro') return { url: 'mptk-test:taro', shortCircuit: true }
    if (PRE_RESOLVED.has(specifier)) return { url: PRE_RESOLVED.get(specifier), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk-test:components') return { format: 'module', shortCircuit: true, source: componentsStub }
    if (url === 'mptk-test:taro') return { format: 'module', shortCircuit: true, source: taroStub }
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export {}' }
    return next(url, context)
  },
})

const STORAGE_MEMBERS = [
  'createStorage', 'setDefaultStorageDriver', 'hasDefaultStorageDriver',
  'get', 'set', 'remove', 'has', 'getSync', 'setSync',
  'toStateStorage', 'jsonCodec',
  'prefixedKey', 'inNamespace', 'unprefixedKey', 'storagePrefix', 'assertNamespace',
  'DEFAULT_STORAGE_PREFIX',
  'expiresAtOf', 'isExpired', 'wrapEnvelope', 'isEnvelope',
  'success', 'missing', 'expired', 'fail', 'errorOf', 'valueOrNull',
]

const CASES = [
  {
    key: './app',
    file: 'dist/app/index.js',
    defaultKeys: ['createKitApp'],
    namedKeys: ['createTaroFaces', 'createTaroStorageDriver', 'withHttp', 'withNavBar', 'withShare', 'withBehaviors', 'withPullDownRefresh', 'withSecondFloor'],
  },
  {
    key: './js-utils/result',
    file: 'dist/js-utils/result.js',
    defaultKeys: ['createResult', 'toResult'],
    namedKeys: ['createResult', 'toResult'],
  },
  {
    key: './config',
    file: 'dist/config/index.js',
    defaultKeys: ['defineKitConfig', 'setKitConfig', 'getKitConfig', 'DEFAULT_KIT_CONFIG'],
    namedKeys: ['defineKitConfig', 'setKitConfig', 'getKitConfig', 'DEFAULT_KIT_CONFIG'],
  },
  {
    key: './http',
    file: 'dist/http/index.js',
    defaultKeys: [
      'createHttp', 'configureHttp', 'getHttp', 'bearerAuth',
      'HttpError', 'normalizeError', 'isCancelled', 'RETRYABLE_METHODS',
    ],
    namedKeys: ['createHttp', 'configureHttp', 'getHttp', 'bearerAuth', 'HttpError', 'normalizeError', 'isCancelled', 'RETRYABLE_METHODS'],
  },
  {
    key: './platform',
    file: 'dist/platform/index.js',
    defaultKeys: ['configure', 'getFaces', 'configureSafeArea', 'getSafeAreaSnapshot'],
    namedKeys: ['configure', 'getFaces', 'configureSafeArea', 'getSafeAreaSnapshot'],
  },
  {
    key: './native',
    file: 'dist/native.js',
    defaultKeys: ['call', 'callSync', 'callOn', 'callOnSync'],
    namedKeys: ['call', 'callSync', 'callOn', 'callOnSync'],
  },
  {
    key: './store',
    file: 'dist/store/index.js',
    defaultKeys: ['createKitStore', 'setDefaultPersistStorage'],
    namedKeys: ['createKitStore', 'setDefaultPersistStorage'],
  },
  {
    key: './store/with-middleware',
    file: 'dist/store/with-middleware.js',
    defaultKeys: ['createKitStore', 'setDefaultPersistStorage'],
    namedKeys: ['createKitStore', 'setDefaultPersistStorage'],
  },
  {
    key: './router',
    file: 'dist/router/index.js',
    defaultKeys: [
      'to', 'replace', 'reLaunch', 'switchTab', 'back', 'navigate',
      'consumeParams', 'depth', 'stack', 'beforeEach', 'afterEach', 'extend',
    ],
    namedKeys: ['router'],
  },
  {
    key: './theme',
    file: 'dist/theme/index.js',
    defaultKeys: ['setThemeMode', 'setSystemDark', 'getThemeSnapshot', 'themeState'],
    namedKeys: ['setThemeMode', 'setSystemDark', 'getThemeSnapshot', 'themeState', 'useThemeSnapshot', 'useThemeDark'],
  },
  {
    key: './storage',
    file: 'dist/storage/index.js',
    defaultKeys: STORAGE_MEMBERS,
    namedKeys: STORAGE_MEMBERS,
  },
  {
    key: './share',
    file: 'dist/share/index.js',
    defaultKeys: ['dispatchShare', 'hasPageShare', 'createShareHandler'],
    namedKeys: ['useShare'],
  },
  {
    key: './countdown',
    file: 'dist/countdown/index.js',
    defaultKeys: ['splitCountdown', 'resolveCountdownTarget'],
    namedKeys: ['useCountdown'],
  },
  {
    key: './frequency',
    file: 'dist/frequency/index.js',
    defaultKeys: [
      'check', 'tryAcquire', 'markShown', 'markCompleted', 'markDismissed',
      'getRecord', 'reset', 'createFrequency',
    ],
    namedKeys: ['check', 'tryAcquire', 'markShown', 'markCompleted', 'markDismissed', 'getRecord', 'reset', 'createFrequency'],
  },
  {
    key: './toast',
    file: 'dist/toast/index.js',
    defaultKeys: [
      'showToast', 'hideToast', 'closeToast', 'clearToasts',
      'setToastExpansion', 'releaseToastExpansion', 'getToastExpansion', 'subscribeToastExpansion',
      'setToastConfig', 'getToastConfig',
    ],
    namedKeys: ['ToastHost'],
  },
  {
    key: './dialog',
    file: 'dist/dialog/index.js',
    defaultKeys: ['alert', 'confirm'],
    namedKeys: ['Dialog', 'DialogHost'],
  },
  {
    key: './loading',
    file: 'dist/loading/index.js',
    defaultKeys: ['beginLoading', 'withLoading'],
    namedKeys: ['Loading', 'Loader', 'Spinner', 'useLoadingState'],
  },
  {
    key: './image-popup',
    file: 'dist/image-popup/index.js',
    defaultKeys: ['showImagePopup', 'hideImagePopup'],
    namedKeys: ['ImagePopup', 'ImagePopupHost'],
  },
]

const sorted = (list) => [...list].sort()

for (const item of CASES) {
  test(`出口 ${item.key}：默认对象成员精确且具名只留允许例外`, async () => {
    const mod = await import(pathToFileURL(join(root, item.file)).href)
    assert.ok(mod.default !== null && typeof mod.default === 'object', `${item.key} 缺默认运行时对象`)
    assert.deepEqual(
      sorted(Object.keys(mod.default)),
      sorted(item.defaultKeys),
      `${item.key} 默认对象成员不符`,
    )
    assert.deepEqual(
      sorted(Object.keys(mod).filter((key) => key !== 'default')),
      sorted(item.namedKeys),
      `${item.key} 运行时具名导出不符（仅允许 hook / 组件 / Host / 适配器 / withXxx）`,
    )
  })
}

test('18 个出口的键都在 package.json 中且互不重复；storage 默认对象平铺 27 值', () => {
  const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(CASES.length, 18, '表驱动门禁必须覆盖 18 个出口')
  assert.equal(new Set(CASES.map((item) => item.key)).size, 18, '出口键重复')
  assert.equal(STORAGE_MEMBERS.length, 27, 'storage 默认对象必须平铺 27 个运行时值')
  for (const item of CASES) {
    const target = packageJson.exports[item.key]
    assert.ok(target, `package.json 缺出口 ${item.key}`)
    assert.equal(target.types, `./${item.file.replace(/\.js$/, '.d.ts')}`, `${item.key} types 目标不符`)
    assert.equal(target.import, `./${item.file}`, `${item.key} import 目标不符`)
    assert.equal(target.require, `./${item.file.replace(/\.js$/, '.cjs')}`, `${item.key} require 目标不符`)
  }
})

test('18 个出口的 CJS 产物与 ESM 默认对象成员、具名例外完全一致', () => {
  const script = `
const Module = require('node:module')
const noop = () => {}
const react = {
  createElement: () => null,
  useState: () => [undefined, noop],
  useEffect: noop,
  useMemo: (fn) => fn(),
  useRef: () => ({ current: null }),
  useContext: () => undefined,
  createContext: () => ({ Provider: () => null }),
  forwardRef: (fn) => fn,
  memo: (fn) => fn,
  useCallback: (fn) => fn,
}
const jsx = { jsx: () => ({}), jsxs: () => ({}), Fragment: Symbol('fragment') }
const taro = {
  getApp: () => undefined,
  getCurrentPages: () => [],
  getCurrentInstance: () => ({ page: { route: 'pages/test/index' } }),
  createSelectorQuery: () => ({ select: () => ({ boundingClientRect: noop }), exec: noop }),
}
const components = new Proxy({}, { get: () => () => null })
const originalLoad = Module._load
Module._load = function (request, parent, isMain) {
  if (request === 'react') return react
  if (request === 'react/jsx-runtime' || request === 'react/jsx-dev-runtime') return jsx
  if (request === '@tarojs/taro') return { __esModule: true, default: taro, ...taro }
  if (request === '@tarojs/components') return components
  if (request.endsWith('.css') || request.endsWith('.scss')) return {}
  return originalLoad.apply(this, arguments)
}
const files = JSON.parse(process.argv[1])
const result = {}
for (const file of files) {
  const mod = require(file)
  result[file] = {
    defaultKeys: mod.default !== null && typeof mod.default === 'object' ? Object.keys(mod.default) : null,
    namedKeys: Object.keys(mod).filter((key) => key !== 'default' && key !== '__esModule'),
  }
}
process.stdout.write(JSON.stringify(result))
`
  const files = CASES.map((item) => join(root, item.file.replace(/\.js$/, '.cjs')))
  const output = execFileSync(process.execPath, ['-e', script, JSON.stringify(files)], { cwd: root, encoding: 'utf8' })
  const loaded = JSON.parse(output)
  for (const item of CASES) {
    const file = join(root, item.file.replace(/\.js$/, '.cjs'))
    const actual = loaded[file]
    assert.ok(actual, `CJS 出口缺产物 ${item.file}`)
    assert.deepEqual(actual.defaultKeys === null ? null : sorted(actual.defaultKeys), sorted(item.defaultKeys), `${item.key} CJS 默认对象成员不符`)
    assert.deepEqual(sorted(actual.namedKeys), sorted(item.namedKeys), `${item.key} CJS 运行时具名导出不符`)
  }
})
