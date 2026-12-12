import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveCssVars } from './helpers/kit-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function read(relative) {
  return readFileSync(path.join(root, relative), 'utf8')
}

function exists(relative) {
  return existsSync(path.join(root, relative))
}

function walk(relative) {
  return readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap((entry) => {
    const next = path.join(relative, entry.name)
    return entry.isDirectory() ? walk(next) : [next]
  })
}

const SPINNER_CSS = 'dist/loading/style/index.css'

test('库源码里再没有「用图标字体转圈」的调用', () => {
  const sources = walk('src').filter(
    (file) => /\.(ts|tsx)$/.test(file) && !file.includes(`${path.sep}icon${path.sep}`),
  )
  for (const file of sources) {
    assert.doesNotMatch(
      read(file),
      /iconClass\(['"]loading['"]\)|mptk-i-loading/,
      `${file} 还在用 loading 字形`,
    )
  }
  const loader = read('src/loading/Loader.tsx')
  assert.doesNotMatch(loader, /iconClass|<Text/, 'Loader 不该再有裸字形节点')
  assert.match(loader, /<Spinner\b/, 'Loader 的 ring 必须渲染自绘 Spinner')
  assert.doesNotMatch(read('src/loading/style/index.scss'), /mptk-i-loading/)
})

test('自绘 Spinner 组件级出口与样式齐全，颜色只吃主题变量', () => {
  for (const file of [
    'dist/loading/index.js',
    'dist/loading/index.d.ts',
    'dist/loading/Spinner.js',
    'dist/loading/style/index.css',
  ]) {
    assert.ok(exists(file), `缺 ${file}`)
  }
  assert.match(read('dist/loading/index.d.ts'), /SpinnerVariant/, '形态类型要一起导出')
  const css = read(SPINNER_CSS)
  assert.match(css, /--mptk-c-spinner-active/)
  assert.match(css, /mptk-spinner-rotate/)
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, '自绘转圈不许硬编码色值')
})

test('两种形态都照抄开源实现：circular 走圆锥渐变 + 环形遮罩，chase 六点追逐', () => {
  const css = resolveCssVars(read(SPINNER_CSS))

  // circular —— TDesign t-loading theme="circular"：父级匀速转，子元素画渐变弧
  assert.match(css, /\.mptk-spinner--circular\s*\{[^}]*animation-name:\s*mptk-spinner-rotate/)
  assert.match(css, /\.mptk-spinner__ring\s*\{[^}]*conic-gradient/, '圆环用 conic-gradient 画弧')
  assert.match(css, /\.mptk-spinner__ring\s*\{[^}]*border-radius:\s*100%/, '圆环本体必须是正圆')
  assert.match(css, /mask-image:\s*url\(/, 'Skyline 的 mask 只认 url()，必须有环形遮罩')
  assert.match(css, /mask-size:\s*100% 100%/)
  assert.doesNotMatch(css, /-webkit-mask/, 'Skyline 不认 -webkit- 前缀遮罩，只留标准 mask')
  assert.match(css, /stroke-width='17'/, '环宽对齐 TDesign：farthest-corner 下环带约占直径 17%')

  // chase —— SpinKit sk-chase：六根 100% 覆盖层各自错峰，点在 ::before 上
  assert.match(css, /\.mptk-spinner--chase\s*\{[^}]*animation-name:\s*mptk-spinner-chase/)
  assert.match(
    css,
    /\.mptk-spinner__chase-dot::before\s*\{[^}]*background-color:\s*currentColor/,
    'chase 的点取 currentColor',
  )
  for (const index of [1, 2, 3, 4, 5, 6]) {
    assert.match(css, new RegExp(`nth-child\\(${String(index)}\\)`), `缺第 ${String(index)} 个点的错峰`)
  }
  for (const frame of ['mptk-spinner-chase', 'mptk-spinner-chase-dot', 'mptk-spinner-chase-dot-before']) {
    assert.match(css, new RegExp(`@keyframes ${frame}`), `缺关键帧 ${frame}`)
  }

  const source = read('src/loading/Spinner.tsx')
  assert.match(source, /variant = 'circular'/, '默认形态必须是 circular')
  assert.match(source, /const CHASE_DOTS = 6/, 'chase 是六个点')
})

test('不给单边 border 上色，避开 Skyline 让圆角失效的限制', () => {
  const css = read(SPINNER_CSS)
  assert.doesNotMatch(
    css,
    /(?<!-)\bborder\s*:|border-(top|left|right|bottom)-(color|width|style)\s*:/,
    'Skyline 下单边 border 上色会让 border-radius 失效，不许再用 border 画环',
  )
  for (const file of [
    'dist/loading/style/index.css',
    'dist/switch/style/index.css',
  ]) {
    const built = read(file)
    assert.match(built, /\.mptk-spinner__ring\s*\{/, `${file} 的圆环几何没跟上`)
    assert.doesNotMatch(built, /border-top-color/, `${file} 又用了单边边框上色`)
  }
  assert.doesNotMatch(
    read('dist/segmented/style/index.css'),
    /\.mptk-spinner/,
    'Segmented 不再盖转圈（改底色呼吸），产物里不该再带圆环几何',
  )
})

test('转圈只留在光板控件里，有内容位的一律改底色呼吸', () => {
  for (const file of [
    'dist/loading/style/index.css',
    'dist/switch/style/index.css',
  ]) {
    const css = read(file)
    assert.match(css, /\.mptk-spinner\s*\{/, `${file} 没带进自绘几何`)
    assert.match(css, /mptk-spinner-(rotate|chase)/, `${file} 没带进旋转关键帧`)
    assert.doesNotMatch(
      css,
      /mptk-fb-loader-rotate|mptk-switch-spin|mptk-seg-spin/,
      `${file} 还留着旧转圈`,
    )
  }

  /* 两份关键帧都在 src/design/_busy.scss：白滑块走灰白换色，彩色滑块走 opacity。 */
  const switchCss = read('dist/switch/style/index.css')
  assert.match(
    switchCss,
    /\.mptk-switch--breathe \.mptk-switch__thumb\s*\{[^}]*mptk-thumb-breathe/,
    'Switch 的白滑块没挂灰白呼吸',
  )
  assert.match(
    switchCss,
    /@keyframes mptk-thumb-breathe[\s\S]*?background-color:\s*var\(--mptk-control-thumb\)[\s\S]*?background-color:\s*var\(--mptk-control-thumb-dim\)/,
    '白滑块必须在白与灰之间换色，不能只调透明度',
  )
  assert.doesNotMatch(switchCss, /mptk-switch--breathe[^{]*track\s*\{/, 'Switch 不该让整条轨道一起呼吸')
  assert.match(read('dist/theme/light.css'), /--mptk-control-thumb-dim:/, '明色缺灰值')
  assert.match(read('dist/theme/dark.css'), /--mptk-control-thumb-dim:/, '暗色缺灰值')

  const segCss = resolveCssVars(read('dist/segmented/style/index.css'))
  assert.match(segCss, /\.mptk-seg--busy \.mptk-seg__thumb[\s\S]{0,240}mptk-control-breathe/, 'Segmented 的滑块没挂呼吸')
  assert.match(segCss, /@keyframes mptk-control-breathe/, 'Segmented 没带进彩色滑块关键帧')
  assert.match(segCss, /50%\s*\{\s*opacity:\s*0?\.2/, '彩色滑块的呼吸谷值不够明显')
  assert.doesNotMatch(segCss, /mptk-seg--busy[^{]*track\s*\{/, 'Segmented 不该让整条轨道一起呼吸')

  /* 组件侧：有内容位时不许再把转圈塞进滑块；Segmented 彻底不引转圈。 */
  const switchSrc = read('src/switch/Switch.tsx')
  assert.match(switchSrc, /<Spinner\b/, '光板开关仍要用共用 Spinner')
  assert.match(switchSrc, /busy && !hasContent/, '转圈只能在没有内容位时出现')
  assert.match(switchSrc, /busy && hasContent \? 'mptk-switch--breathe'/, '有内容位时要挂呼吸类')
  assert.doesNotMatch(read('src/segmented/Segmented.tsx'), /<Spinner\b/, 'Segmented 不该再有转圈')
})

test('白滑块呼吸靠灰白换色：明暗各给一支灰，都不等于滑块白', () => {
  const pick = (mode, key) =>
    new RegExp(`--mptk-${key}:\\s*([^;]+);`).exec(read(`dist/theme/${mode}.css`))?.[1]?.trim()
  for (const mode of ['light', 'dark']) {
    const white = pick(mode, 'control-thumb')
    const dim = pick(mode, 'control-thumb-dim')
    assert.ok(white && dim, `${mode} 缺滑块白 / 呼吸灰`)
    assert.notEqual(dim.toLowerCase(), white.toLowerCase(), `${mode} 的灰值不能还是滑块白`)
  }
  assert.notEqual(pick('light', 'control-thumb-dim'), pick('dark', 'control-thumb-dim'), '明暗灰值要各给一支')
  for (const mode of ['auto', 'runtime']) {
    assert.match(read(`dist/theme/${mode}.css`), /--mptk-control-thumb-dim:/, `${mode} 缺灰值`)
  }
})

test('两种形态共用一个默认主色，且都能被 color 覆盖', () => {
  assert.match(
    read('dist/loading/style/index.css'),
    /\.mptk-fb-loader\s*\{[^}]*color:\s*var\(--mptk-c-spinner-active\)/,
    'blocks 必须吃与圆环同一支默认主色，不许继承页面文字色',
  )
  assert.match(
    read(SPINNER_CSS),
    /\.mptk-spinner\s*\{[^}]*color:\s*var\(--mptk-c-spinner-active\)/,
    '圆环默认主色',
  )
  const loader = read('src/loading/Loader.tsx')
  assert.match(loader, /color\?: string/, 'Loader 要暴露 color')
  assert.match(loader, /<Spinner size=\{side\} color=\{color\}/, 'ring 要把 color 交给 Spinner')
  assert.match(loader, /if \(color !== undefined\) box\.color = color/, 'blocks 用内联 color 覆盖')
  assert.match(read('src/loading/Loading.tsx'), /color=\{color\}/, 'Loading 要透传 color')
})

test('尺寸档跟着字号走：圈径约是字号的 1.6 倍', () => {
  const body = /const SIZE_PX[^=]*=\s*\{([^}]+)\}/.exec(read('src/loading/Loader.tsx'))?.[1]
  assert.ok(body, '缺 SIZE_PX')
  const fonts = { xs: 12, sm: 14, md: 15, lg: 17, xl: 22 }
  const pairs = [...body.matchAll(/([a-z]+):\s*(\d+)/g)]
  assert.equal(pairs.length, 5, '五档要齐')
  for (const [, key, value] of pairs) {
    const ratio = Number(value) / fonts[key]
    assert.ok(
      ratio >= 1.5 && ratio <= 1.75,
      `${key} 档 ${value}px 对字号 ${String(fonts[key])}px 的比例是 ${ratio.toFixed(2)}，应落在 1.5~1.75`,
    )
  }
})

test('明暗两套给全转圈主色，取值不相同', () => {
  const pick = (mode) => {
    const css = read(`dist/theme/${mode}.css`)
    return /--mptk-c-spinner-active:\s*([^;]+);/.exec(css)?.[1]?.trim()
  }
  const light = pick('light')
  const dark = pick('dark')
  assert.ok(light, '明色缺转圈主色')
  assert.ok(dark, '暗色缺转圈主色')
  assert.notEqual(light, dark, '明暗主色必须分开给')
  for (const mode of ['auto', 'runtime']) {
    assert.match(read(`dist/theme/${mode}.css`), /--mptk-c-spinner-active:/, `${mode} 缺主色键`)
  }
})
