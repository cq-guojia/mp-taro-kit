import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from '@typescript/typescript6'
import * as cardState from '../dist/ui/card/state.js'
import * as cellState from '../dist/ui/display/cell/state.js'
import { resolveCssVars, catalogModuleStub } from './helpers/kit-config.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function read(relative) {
  return readFileSync(new URL(relative, import.meta.url), 'utf8')
}

function exists(relative) {
  return existsSync(new URL(relative, import.meta.url))
}

function ruleOf(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)
  return match ? match[1] : ''
}

function declOf(rule, property) {
  const match = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`).exec(rule)
  return match ? match[1].trim() : ''
}

function catalog() {
  const source = readFileSync(new URL('../demo/src/catalog.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const mod = { exports: {} }
  new Function('exports', 'module', 'require', outputText)(mod.exports, mod, catalogModuleStub)
  return mod.exports
}

test('Card 组件级出口、样式出口与卡片族语义键齐全', () => {
  for (const name of ['index.js', 'index.cjs', 'index.d.ts']) {
    assert.ok(exists(`../dist/ui/card/${name}`), `card 组件级出口缺 ${name}`)
  }
  assert.ok(exists('../dist/ui/card/style/index.css'), 'card 组件级样式出口缺失')
  assert.ok(exists('../dist/ui/card/content/index.js'), 'CardContent 细路径出口缺失')
  const css = read('../dist/ui/card/style/index.css')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, '组件 CSS 不许硬编码颜色')
  assert.doesNotMatch(css, /--mp-/, '不许出现旧前缀')
  assert.match(css, /border-top-left-radius:\s*var\(--mptk-c-card-radius\)/, '四角圆角走语义键')

  for (const radius of ['none', 'xs', 'sm', 'md', 'lg', 'xl']) {
    assert.match(
      css,
      new RegExp(`\\.mptk-card--radius-${radius}\\s*\\{[^}]*--mptk-c-card-radius:\\s*var\\(--mptk-radius-${radius}\\)`),
      `radius=${radius} 修饰类必须只换档位指向`,
    )
  }
  for (const size of ['sm', 'md', 'lg']) {
    assert.ok(css.includes(`.mptk-card--size-${size}`), `缺 size=${size} 修饰类`)
  }

  assert.equal(resolveCssVars(declOf(ruleOf(css, '.mptk-card--filled'), 'border-top-width')), '0', 'filled 只有面')
  const outline = ruleOf(css, '.mptk-card--outline')
  assert.equal(declOf(outline, 'background-color'), 'transparent', 'outline 只有边')
  assert.equal(declOf(outline, 'border-top-color'), 'var(--mptk-c-card-accent)', 'outline 的边色取 accent')
  const plain = ruleOf(css, '.mptk-card--plain')
  assert.equal(declOf(plain, 'background-color'), 'transparent', 'plain 没有面')
  assert.equal(resolveCssVars(declOf(plain, 'border-top-width')), '0', 'plain 也没有边')
  assert.doesNotMatch(css, /mptk-card--frameless|mptk-card--flush/, '旧形态开关不留双口径')
  assert.doesNotMatch(css, /\.mptk-card--(?:edge-(?:top|bottom|content)|cover)\s*\{/, '壳无留白，贴边归零规则已删')

  const types = read('../dist/ui/card/index.d.ts')
  assert.doesNotMatch(types, /\b(title|subtitle|extra|headerDivider)\??:/, 'CardProps 不再支持老标题槽位')
  const cellTypes = read('../dist/ui/display/cell/index.d.ts')
  assert.doesNotMatch(cellTypes, /\b(inset|frame|border)\??:/, 'CellGroup / Cell 的旧形态参数已删')

  const blue = ruleOf(css, '.mptk-card--blue')
  assert.equal(declOf(blue, '--mptk-c-card-bg'), 'var(--mptk-blue-soft)', '内置色走淡色面')
  assert.equal(declOf(blue, '--mptk-c-card-accent'), 'var(--mptk-blue)', '只有边的形态拿到实色')
  assert.doesNotMatch(css, /\.mptk-card__header/, 'Card 不再提供 header 结构类名')

  const footerRule = ruleOf(css, '.mptk-card--footer-divider .mptk-card__footer')
  assert.equal(declOf(footerRule, 'border-top-color'), 'var(--mptk-border)', '底部线与块间线同档')
  assert.equal(declOf(ruleOf(css, '.mptk-card__footer'), 'padding-top'), 'var(--mptk-c-card-spacing)', 'footer 四向内边距自持')
  assert.equal(declOf(ruleOf(css, '.mptk-card__title'), 'font-size'), 'var(--mptk-font-lg)', '标题取字号档 lg')
  const subtitle = ruleOf(css, '.mptk-card__subtitle')
  assert.equal(declOf(subtitle, 'font-size'), 'var(--mptk-font-xs)', '说明比正文低一档')
  assert.equal(declOf(subtitle, 'line-height'), 'var(--mptk-line-xs)', '说明行高同档')

  const headRule = ruleOf(css, '.mptk-card-head')
  for (const prop of ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']) {
    assert.equal(declOf(headRule, prop), 'var(--mptk-c-card-spacing)', `${prop} 四向常驻`)
  }
  assert.equal(declOf(ruleOf(css, '.mptk-card__body'), 'padding-left'), 'var(--mptk-s-zero)', 'body 恒满宽')
  const contentRule = ruleOf(css, '.mptk-card__content')
  for (const prop of ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']) {
    assert.equal(declOf(contentRule, prop), 'var(--mptk-c-card-spacing)', `普通内容 ${prop} 自己给`)
  }
  assert.doesNotMatch(resolveCssVars(contentRule), /border-(?:top|right|bottom|left)-width:\s*[1-9]/, 'content 无边框')

  const pressed = ruleOf(css, '.mptk-card--pressed')
  assert.match(
    declOf(pressed, 'background-image'),
    /^linear-gradient\(var\(--mptk-c-card-press\), var\(--mptk-c-card-press\)\)$/,
    '按压反馈叠半透明层',
  )
  assert.equal(declOf(pressed, 'background-color'), '', '按压不改底色')

  const tokens = read('../src/design/_tokens.scss')
  assert.match(tokens, /--mptk-c-card-radius:\s*var\(--mptk-radius-md\)/, '默认圆角与控件同档')
  assert.match(tokens, /--mptk-c-card-spacing:\s*var\(--mptk-space-3\)/, '分区间距只写一次')
  for (const mode of ['light', 'dark', 'runtime']) {
    const theme = read(`../dist/styles/theme-${mode}.css`)
    assert.match(theme, /--mptk-c-card-bg:\s*var\(--mptk-surface-1\)/, `${mode} 缺卡片面色键`)
    assert.match(theme, /--mptk-c-card-border:\s*var\(--mptk-border\)/, `${mode} 缺卡片描边键`)
    assert.match(theme, /--mptk-block-inset:\s*var\(--mptk-space-4\)/, `${mode} 缺通用块内缩键`)
    assert.match(theme, /--mptk-block-edge-w:\s*var\(--mptk-c-border-w\)/, `${mode} 缺组级外框键`)
  }
  const darkPress = read('../dist/styles/theme-dark.css').match(/--mptk-c-card-press:\s*([^;]+);/)
  assert.ok(darkPress && /rgba\(255, 255, 255/.test(darkPress[1]), '暗色下按压层改为提亮')
})

test('Card 状态：形态派生、颜色双路、点击与等待态', () => {
  const base = cardState.resolveCardState({})
  assert.match(base.className, /mptk-card--surface/, '默认形态是面 + 边')
  assert.match(base.className, /mptk-card--size-md/, '默认 md 档')
  assert.doesNotMatch(base.className, /mptk-card--radius-/, '不给 radius 走默认语义键')
  assert.equal(base.clickable, false)
  assert.equal(base.hoverClassName, 'none')
  assert.equal(base.busy, false)
  assert.equal(base.inlineStyle, undefined)

  for (const variant of ['surface', 'filled', 'outline', 'plain']) {
    assert.match(cardState.resolveCardState({ variant }).className, new RegExp(`mptk-card--${variant}(?:\\s|$)`))
  }
  const shaped = cardState.resolveCardState({
    variant: 'filled', radius: 'none', size: 'lg', footerDivider: true,
    color: 'blue', onClick: () => {}, loading: true,
  })
  for (const name of [
    'mptk-card--filled', 'mptk-card--radius-none', 'mptk-card--size-lg',
    'mptk-card--footer-divider', 'mptk-card--blue', 'mptk-card--busy', 'mptk-card--clickable',
  ]) {
    assert.ok(shaped.className.includes(name), `派生类缺 ${name}`)
  }
  assert.equal(shaped.clickable, true)
  assert.equal(shaped.hoverClassName, 'mptk-card--pressed')
  assert.equal(shaped.busy, true)
  assert.equal(shaped.inlineStyle, undefined, '内置色名不产生内联样式')

  assert.deepEqual(cardState.resolveCardColor('teal'), { className: 'mptk-card--teal', inlineColor: undefined })
  assert.deepEqual(cardState.resolveCardColor('#f0e6ff'), { className: '', inlineColor: '#f0e6ff' })
  assert.deepEqual(cardState.resolveCardColor(undefined), { className: '', inlineColor: undefined })
  assert.deepEqual(cardState.resolveCardState({ color: '#f0e6ff' }).inlineStyle, { backgroundColor: '#f0e6ff' })
  assert.deepEqual(
    cardState.resolveCardState({ variant: 'outline', color: '#f0e6ff' }).inlineStyle,
    { borderColor: '#f0e6ff' },
  )
  assert.equal(cardState.resolveCardState({ variant: 'plain', color: '#f0e6ff' }).inlineStyle, undefined)
  assert.doesNotMatch(
    cardState.resolveCardState({ variant: 'plain', color: 'blue' }).className,
    /mptk-card--blue/,
  )
  assert.doesNotMatch(cardState.resolveCardState({}).className, /mptk-card--header-divider/)
  assert.match(cardState.resolveCardState({ hasFooter: true }).className, /mptk-card--footer-divider/)
  assert.doesNotMatch(
    cardState.resolveCardState({ hasFooter: true, footerDivider: false }).className,
    /mptk-card--footer-divider/,
  )
  const disabled = cardState.resolveCardState({ onClick: () => {}, disabled: true })
  assert.equal(disabled.clickable, false)
  assert.match(disabled.className, /mptk-card--disabled/)
  assert.deepEqual(cardState.CARD_VARIANTS, ['surface', 'filled', 'outline', 'plain'])
  assert.deepEqual(cardState.CARD_RADII, ['none', 'xs', 'sm', 'md', 'lg', 'xl'])
  assert.deepEqual(cardState.CARD_SIZES, ['sm', 'md', 'lg'])
  assert.equal(cardState.CARD_COLORS.length, 9, 'neutral + 8 支色相')
})

test('新组合契约：卡片内只靠通用 CSS 变量，不再有元素树扫描与贴边声明', () => {
  const css = read('../dist/ui/card/style/index.css')
  const cellCss = read('../dist/ui/display/cell/style/index.css')
  assert.match(css, /--mptk-block-inset:\s*var\(--mptk-c-card-spacing\)/, '卡片内切到 card-spacing')
  assert.match(css, /--mptk-block-edge-w:\s*var\(--mptk-s-zero\)/, '卡片内组级外框归零')
  assert.match(css, /\.mptk-card__divider\s*\{[^}]*background-color:\s*var\(--mptk-border\)/)
  assert.doesNotMatch(css, /mptk-card-head--divider/, 'CardHead 不再自己画线')

  assert.match(
    cellCss,
    /\.mptk-cell-group--divider-inset \.mptk-cell__divider\s*\{[^}]*margin-left:\s*var\(--mptk-block-inset\)/,
    '行间线端点跟随通用变量',
  )
  assert.equal(declOf(ruleOf(cellCss, '.mptk-cell-group__border'), 'height'), 'var(--mptk-block-edge-w)')
  assert.doesNotMatch(cellCss, /mptk-cell-group--inset|mptk-cell-group--frameless|--in-card|--edge-content/)
  assert.doesNotMatch(cellCss, /margin-(?:top|bottom):\s*(?:calc\(|-)/, '不许负 margin 反抵消父级 padding')
  for (const stale of [
    '../dist/ui/card/edge.js',
    '../dist/ui/infra/card-edge.js',
    '../dist/ui/infra/card-context.js',
  ]) {
    assert.equal(exists(stale), false, `旧机制产物未清干净：${stale}`)
  }
})

test('CellGroup 状态：容器画线，border 管组级外框，inset/frame 不在契约里', () => {
  const base = cellState.resolveCellGroupState({})
  assert.match(base.className, /mptk-cell-group--divider-inset/, '默认行间线内缩')
  assert.equal(base.outerBorder, true)
  assert.equal(base.borderTop, true)
  assert.equal(base.borderBottom, true)
  const none = cellState.resolveCellGroupState({ border: 'none' })
  assert.equal(none.outerBorder, false, 'border="none" 关掉组级外框')
  assert.equal(none.borderTop, false)
  assert.equal(none.borderBottom, false)
  // 卡片内仍由 --mptk-block-edge-w 归零，与 border 开关互不冲突。
  assert.equal(cellState.resolveCellGroupState({ border: 'both' }).borderTop, true)
  assert.match(
    cellState.resolveCellGroupState({ hasTitle: true, dividerInset: false }).className,
    /mptk-cell-group--divider-flush/,
  )
  assert.match(
    cellState.resolveCellGroupState({ dividerTone: 'match' }).className,
    /mptk-cell-group--divider-match/,
  )
  assert.match(cellState.resolveCellGroupState({ className: 'demo-item' }).className, /demo-item/)

  const cell = cellState.resolveCellState({ onClick: () => {} })
  assert.equal(cell.clickable, true)
  assert.equal(cell.hoverClassName, 'mptk-cell--clickable')
  assert.doesNotMatch(cell.className, /mptk-cell--divider/, 'Cell 不画线')
  assert.equal(cellState.resolveCellState({ isLink: true }).arrowClassName, 'mptk-cell__arrow mptk-cell__arrow--right')
})

test('Card 契约在宿主真类型环境下可作为 JSX 组件使用', () => {
  const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const probe = resolve(root, 'src/__probe-card.tsx')
  const entry = JSON.stringify(resolve(root, 'dist/ui/card/index'))
  const source = `import { Card, CardHead, CardContent } from ${entry};
import type { CardProps, CardHeadProps, CardContentProps, CardVariant, CardRadius, CardSize, CardColor, BuiltinCardColor } from ${entry};
const variant: CardVariant = 'outline';
const radius: CardRadius = 'none';
const size: CardSize = 'lg';
const builtin: BuiltinCardColor = 'teal';
const custom: CardColor = '#f0e6ff';
const props: CardProps = { variant, radius, size, color: custom, footerDivider: false, onClick: () => {} };
const headProps: CardHeadProps = { className: 'my-head' };
const bodyProps: CardContentProps = { className: 'my-body' };
export const element = (
  <Card {...props} cover="封面" footer="底部" color={builtin} loading loadingContent="加载中">正文</Card>
);
export const sections = (
  <Card>
    <CardHead {...headProps}>标题</CardHead>
    <CardContent {...bodyProps}>正文</CardContent>
    <CardHead>标题 2</CardHead>
    <CardContent>正文 2</CardContent>
  </Card>
);
`
  const options = { ...parsed.options, noEmit: true }
  const host = ts.createCompilerHost(options)
  const original = host.getSourceFile.bind(host)
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) =>
    file === probe
      ? ts.createSourceFile(file, source, languageVersion, true, ts.ScriptKind.TSX)
      : original(file, languageVersion, onError, shouldCreateNewSourceFile)
  host.fileExists = (file) => file === probe || ts.sys.fileExists(file)
  host.readFile = (file) => (file === probe ? source : ts.sys.readFile(file))
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([probe], options, host))
  assert.deepEqual(
    diagnostics.map((item) => ts.flattenDiagnosticMessageText(item.messageText, ' ')),
    [],
  )
})

test('演示站圆角与字号全走抽象档位，不手写值', () => {
  const scss = read('../demo/src/app.scss')
  assert.doesNotMatch(scss, /font-size:\s*\d+px/, '演示站不许手写 font-size')
  assert.doesNotMatch(scss, /\bline-height:\s*1\s*;/, '演示站不许手写 line-height: 1')
  for (const hit of scss.matchAll(/border-radius:\s*([^;]+);/g)) {
    assert.match(hit[1], /var\(--mptk-(radius|control-radius)/, `演示站圆角必须取档位：${hit[1]}`)
  }
  assert.match(scss, /font-size:\s*var\(--mptk-font-display\)/, '展示级字号要取档位')
  const tokens = read('../src/design/_tokens.scss')
  assert.match(tokens, /--mptk-font-display:\s*96px/, '96px 只在 design 层写一次')
  assert.match(tokens, /--mptk-radius-none:\s*0/, '零圆角档位只在 design 层写一次')
})

test('Card 菜单指向自己的展示页，业务占位让出通用容器名', () => {
  const { menu, catalogPages, appPages } = catalog()
  const entries = menu.flatMap((group) => group.entries)
  const card = entries.find((entry) => entry.id === 'card')
  assert.equal(card?.status, 'ready')
  assert.equal(card.pageId, 'card')
  const product = entries.find((entry) => entry.id === 'product-card')
  assert.equal(product?.status, 'planned', '业务向商品卡片仍占位')
  assert.ok(catalogPages.some((page) => page.id === 'card'), '缺 Card 展示页')
  assert.equal(appPages.length, catalogPages.length + 1, '路由要含新增的展示页')

  const page = catalogPages.find((item) => item.id === 'card')
  const source = read('../demo/src/pages/card/index.tsx')
  assert.deepEqual(
    page.examples.map((example) => example.id),
    ['card-basic', 'card-cover', 'card-style', 'card-state'],
    'Card 页四块平铺',
  )
  for (const example of page.examples) {
    assert.ok(source.includes(`id === '${example.id}'`), `Card 页缺 ${example.id} 的渲染分支`)
  }
  assert.equal(page.bare, true, 'Card 页裸展示：卡片本身就是要演示的东西，外面不再套示例卡片')
  assert.ok(page.examples.every((example) => example.section === undefined), 'Card 页不设 section：块标题已分界')
  assert.match(source, /variant="filled" color="purple"/, '有面的形态要能染底')
  assert.match(source, /variant="outline" color="teal"/, '只有边的形态也要能染边')
  assert.doesNotMatch(source, /ui\/display\/cell/, 'Card 页不许向下引用 Cell 子域')
  const basic = page.examples.find((example) => example.id === 'card-basic')
  assert.match(basic.usage, /<CardHead>/, '示例要展示 CardHead 组合写法')
  assert.match(basic.usage, /mptk-card__title/, '标题类名要明确给宿主')
  assert.match(source, /<CardContent/, '正文必须走 CardContent 块')
  assert.match(source, /mptk-card__subtitle/, '副标题要按类名写法给宿主')
  assert.match(source, /footer=/, '底部槽位要有演示')
  assert.match(source, /<Image[^>]*mode="widthFix"/, '封面槽位要演示真实图片，高度随图片比例')
  assert.ok(
    page.examples.every((example) => example.imports.every((path) => !path.includes('display/cell'))),
    'Card 页示例不许把 Cell 列进 imports',
  )
  assert.ok(exists('../demo/src/pages/card/index.config.ts'), 'Card 页缺 disableScroll 配置')
})

test('Cell 展示页演示与 Card 的零参数组合，旧形态参数全清', () => {
  const { catalogPages } = catalog()
  const display = catalogPages.find((page) => page.id === 'display')
  const combo = display.examples.find((example) => example.id === 'cell-in-card')
  assert.equal(display.examples[display.examples.length - 1]?.id, 'cell-in-card', '组合示例归引用方，放在 Cell 页最后')
  assert.match(combo.usage, /<Card>/, '组合示例要零参数')
  const cardPage = catalogPages.find((item) => item.id === 'card')
  assert.equal(cardPage.examples.some((example) => example.id === 'card-cell'), false, 'Card 页不列举与 Cell 的组合')
  assert.doesNotMatch(combo.usage, /inset|frame|border/, '组合示例不许带形态参数')
  const page = read('../demo/src/pages/display/index.tsx')
  assert.match(page, /<Card[\s>]/, '组合示例要真的渲染')
  assert.doesNotMatch(page, /<CellGroup[^>]*(?:\sinset|\sframe=|\sborder=)|<Cell[^>]*\sborder=/, '旧参数不能在演示站出现')
  assert.match(page, /<CellGroup>\s*<Cell/, 'CellGroup 直接装 Cell')
  assert.equal(display.examples.some((example) => example.id === 'cell-inset' || example.id === 'cell-card-frame'), false)
})
