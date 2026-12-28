/**
 * 内联文本自检：SSR 真实节点断言 Text 的双端一致结构与 Span 按 renderer 的分流，
 * 并核对字号档内联变量、`./text` 出口与演示站示例契约。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preResolve } from './helpers/resolve.mjs'
import { makeComponentsStub } from './helpers/components-stub.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (relative) => readFileSync(join(root, relative), 'utf8')
const exists = (relative) => existsSync(join(root, relative))

const PRE_RESOLVED = preResolve(root, ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/server'])
const taroStub = `
const noop = () => {}
export default { getRenderer: () => globalThis.__mptkRenderer ?? 'webview' }
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/components') return { url: 'mptk-test:components', shortCircuit: true }
    if (specifier === '@tarojs/taro') return { url: 'mptk-test:taro', shortCircuit: true }
    if (PRE_RESOLVED.has(specifier)) return { url: PRE_RESOLVED.get(specifier), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk-test:components') {
      return { format: 'module', shortCircuit: true, source: makeComponentsStub(PRE_RESOLVED.get('react')) }
    }
    if (url === 'mptk-test:taro') return { format: 'module', shortCircuit: true, source: taroStub }
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export {}' }
    return next(url, context)
  },
})

const React = await import('react')
const server = await import('react-dom/server')
const renderToStaticMarkup = server.renderToStaticMarkup ?? server.default.renderToStaticMarkup
const h = React.createElement
const { Text, Span } = await import('../dist/text/index.js')

test('Text 渲染原生 text，根级 display:block 与嵌套 Text 内联、size 档成对内联变量双端同构', () => {
  const tree = () => h(Text, { size: '4xs', className: 'custom', style: { textAlign: 'center', marginTop: '16px', height: '96px' } },
    '签到领取',
    h(Text, { size: 'sm', onClick: () => {} }, '我的油箱'),
    h(Text, { size: '2xs' }, '几天自驾'),
    '查看')
  globalThis.__mptkRenderer = 'skyline'
  const skyline = renderToStaticMarkup(tree())
  globalThis.__mptkRenderer = 'webview'
  const webview = renderToStaticMarkup(tree())
  assert.equal(skyline, webview, 'Text 不随 renderer 变化')
  assert.match(skyline, /^<text class="custom" style="display:block;font-size:var\(--mptk-font-4xs\);line-height:var\(--mptk-line-4xs\);text-align:center;margin-top:16px;height:96px">/, '根级补块级 display，块级样式两端生效')
  assert.match(skyline, /<text style="font-size:var\(--mptk-font-sm\);line-height:var\(--mptk-line-sm\)">我的油箱<\/text>/, '嵌套 Text 保持内联')
  assert.match(skyline, /<text style="font-size:var\(--mptk-font-2xs\);line-height:var\(--mptk-line-2xs\)">几天自驾<\/text>/, '2xs 档成对指向 font-2xs / line-2xs')
  assert.equal((skyline.match(/display:/g) ?? []).length, 1, '只有根级输出 display')
  const overridden = renderToStaticMarkup(h(Text, { style: { display: 'inline', color: 'red' } }, 'x'))
  assert.match(overridden, /^<text style="display:inline;color:red">/, '宿主 style 可覆盖根级 display')
})

test('Span 按 Taro.getRenderer() 分流：Skyline 原生 span，WebView inline view，children 与 props 一致', () => {
  const children = [
    h(Text, { key: 'label', size: 'xs' }, '随单赠送'),
    h('image', { key: 'image', className: 'demo-span__image' }),
  ]
  globalThis.__mptkRenderer = 'skyline'
  const skyline = renderToStaticMarkup(h(Span, { className: 'extra', id: 'gift' }, children))
  assert.match(skyline, /^<span class="extra" id="gift">/)
  assert.doesNotMatch(skyline, /display:/, 'Skyline 分支不输出 inline')
  assert.match(skyline, /<text style="font-size:var\(--mptk-font-xs\);line-height:var\(--mptk-line-xs\)">随单赠送<\/text>/, 'Span 内 Text 保持内联')

  globalThis.__mptkRenderer = 'webview'
  const webview = renderToStaticMarkup(h(Span, { className: 'extra', id: 'gift' }, children))
  assert.match(webview, /^<view class="extra" id="gift" style="display:inline">/)
  assert.match(webview, /<text style="font-size:var\(--mptk-font-xs\);line-height:var\(--mptk-line-xs\)">随单赠送<\/text>/, 'Span 内 Text 保持内联')

  globalThis.__mptkRenderer = undefined
  const fallback = renderToStaticMarkup(h(Span, null, 'x'))
  assert.match(fallback, /^<view style="display:inline">/, '非 weapp 回落 WebView')
})

test('字号档都成对指向配置变量，./text 细路径出口齐全且无独立 CSS 文件', () => {
  const source = read('src/text/Text.tsx')
  for (const tier of ['4xs', '3xs', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', 'nav']) {
    assert.ok(source.includes(`'${tier}'`), `TextSize 缺 ${tier}`)
  }
  const pkg = JSON.parse(read('package.json'))
  const entry = pkg.exports['./text']
  assert.ok(entry, 'package.json 缺 ./text 出口')
  assert.deepEqual(Object.keys(entry).sort(), ['import', 'require', 'types'])
  for (const name of ['index.js', 'index.cjs', 'index.d.ts']) {
    assert.ok(exists(`dist/text/${name}`), `dist/text 缺 ${name}`)
  }
  assert.equal(exists('dist/text/style/index.css'), false, 'text 不依赖独立 CSS 产物')
  const dts = read('dist/text/index.d.ts')
  for (const name of ['Text', 'TextProps', 'TextSize', 'Span', 'SpanProps']) {
    assert.match(dts, new RegExp(`\\b${name}\\b`), `./text 类型缺 ${name}`)
  }
})

test('演示站示例与菜单登记内联文本四块（含块级样式），保持 defaultDisplayBlock: true', () => {
  const catalog = read('demo/src/catalog.ts')
  const page = /id: 'text',[\s\S]*?path: 'pages\/text\/index',[\s\S]*?examples:\s*\[([\s\S]*?)\n {4}\],/.exec(catalog)?.[1]
  assert.ok(page, 'catalog 缺 text 展示页')
  for (const id of ['inline-text', 'long-wrap', 'span-mix', 'block-style']) {
    assert.ok(page.includes(`id: '${id}'`), `catalog 缺示例 ${id}`)
  }
  assert.match(catalog, /\{ id: 'text', label: 'Text 内联文本', status: 'ready', pageId: 'text' \}/)
  const source = read('demo/src/pages/text/index.tsx')
  assert.match(source, /from 'mp-taro-kit\/text'/)
  assert.match(source, /size="4xs"/)
  assert.match(source, /<Span[\s>]/)
  assert.match(source, /className="demo-text__block"/)
  const scss = read('demo/src/app.scss')
  assert.match(scss, /\.demo-text__block\s*\{[^}]*text-align:\s*center;[\s\S]*?\}/)
  assert.match(read('demo/app.config.ts'), /defaultDisplayBlock:\s*true/)
})
