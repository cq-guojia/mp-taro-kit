/** 新组合契约的行为级自检：线由容器按顶层顺序画，卡片内缩进只来自继承的通用块变量。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const requireFrom = (base) => createRequire(join(root, base))
const PRE_RESOLVED = new Map()
for (const base of ['package.json', 'demo/package.json']) {
  try {
    const req = requireFrom(base)
    for (const specifier of ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/server']) {
      PRE_RESOLVED.set(specifier, pathToFileURL(req.resolve(specifier)).href)
    }
    break
  } catch {
    /* 换下一个解析基准 */
  }
}
const reactUrl = PRE_RESOLVED.get('react')
const serverUrl = PRE_RESOLVED.get('react-dom/server')
assert.ok(reactUrl && serverUrl, '测试环境解析不到 react，请先 pnpm install')

const componentsStub = `
import { forwardRef, createElement } from ${JSON.stringify(reactUrl)}
const make = (tag) => forwardRef((props, ref) => {
  const { className, style, id, children } = props
  return createElement(tag, { className, id, style, ref }, children)
})
export const View = make('view')
export const Text = make('text')
`
const taroStub = `const noop = () => {}; export default { createSelectorQuery: () => ({ select: () => ({ boundingClientRect: () => {} }), exec: (cb) => cb([null]) }), onWindowResize: noop, offWindowResize: noop }`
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
    return next(url, context)
  },
})

const React = await import(reactUrl)
const server = await import(serverUrl)
const renderToStaticMarkup = server.renderToStaticMarkup ?? server.default.renderToStaticMarkup
const h = React.createElement
const { Card, CardHead, CardContent } = await import('../dist/ui/card/index.js')
const { CellGroup, Cell } = await import('../dist/ui/display/cell/index.js')
const render = (element) => renderToStaticMarkup(element).replace(/\n/g, '')
const count = (html, cls) => html.split(cls).length - 1

test('Card 在相邻顶层块之间画且只画一条线', () => {
  const html = render(h(Card, null,
    h(CardHead, { key: 'head' }, '标题'),
    h(CardContent, { key: 'content' }, '正文'),
    h(CellGroup, { key: 'group' }, h(Cell, { title: '行' })),
  ))
  assert.equal(count(html, 'mptk-card__divider'), 2)
  assert.equal(count(html, 'mptk-card__body'), 1)
})

test('数组与 Fragment 摊平后才算块，函数组件仍是一个块', () => {
  const mapped = [1, 2, 3].map((n) => h(CardContent, { key: n }, `正文${n}`))
  assert.equal(count(render(h(Card, null, mapped)), 'mptk-card__divider'), 2)
  const fragment = h(React.Fragment, null, h(CardContent, { key: 1 }, '一'), h(CardContent, { key: 2 }, '二'))
  assert.equal(count(render(h(Card, null, fragment)), 'mptk-card__divider'), 1)
  const Rows = () => h(CellGroup, null, h(Cell, { title: '行' }))
  assert.equal(count(render(h(Card, null, h(Rows))), 'mptk-card__divider'), 0)
})

test('CellGroup 在相邻行之间画线，数组与 Fragment 都算行', () => {
  const group = h(CellGroup, null,
    h(Cell, { key: 1, title: '一' }),
    h(Cell, { key: 2, title: '二' }),
    h(Cell, { key: 3, title: '三' }),
  )
  const html = render(group)
  assert.equal(count(html, 'mptk-cell__divider'), 2)
  assert.match(html, /mptk-cell-group__border--top/)
  assert.match(html, /mptk-cell-group__border--bottom/)
  const mapped = h(CellGroup, null, [1, 2].map((n) => h(Cell, { key: n, title: `行${n}` })))
  assert.equal(count(render(mapped), 'mptk-cell__divider'), 1)
  const fragment = h(CellGroup, null, h(React.Fragment, null,
    h(Cell, { key: 1, title: '一' }), h(Cell, { key: 2, title: '二' }),
  ))
  assert.equal(count(render(fragment), 'mptk-cell__divider'), 1)
})

test('CSS 用通用块变量收敛缩进与组级外框', () => {
  const cardCss = readFileSync(join(root, 'dist/ui/card/style/index.css'), 'utf8')
  const cellCss = readFileSync(join(root, 'dist/ui/display/cell/style/index.css'), 'utf8')
  assert.match(cardCss, /--mptk-block-inset:\s*var\(--mptk-c-card-spacing\)/)
  assert.match(cardCss, /--mptk-block-edge-w:\s*var\(--mptk-s-zero\)/)
  assert.match(cellCss, /\.mptk-cell\s*\{[^}]*padding-left:\s*var\(--mptk-block-inset\)/)
  assert.match(cellCss, /\.mptk-cell-group__border\s*\{[^}]*height:\s*var\(--mptk-block-edge-w\)/)
})
