// 注入层单位链：750 稿 px → rpx 只允许在构建期算一次，插件只守卫不再换算。
// 背景：插件在 generateBundle 才拼样式，晚于 Taro 的 pxtransform；H5 的 pxtransform 还排除
// node_modules，所以「全量改 rpx」会打断 H5，只有注入层必须写 rpx。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { findPxUnits, pxToRpx } from '../scripts/lib/css-units.mjs'
import { renderHostThemeScss, renderHostThemeWxss, resolveConfig } from '../scripts/lib/kit-config.mjs'
import { toCanonicalIR } from '../scripts/lib/kit-config-shape.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (relative) => readFileSync(path.join(root, relative), 'utf8')
const require = createRequire(import.meta.url)
const defaults = (await import(pathToFileURL(path.join(root, 'kit.config.mjs')).href)).default

test('pxToRpx：1:1 换算，注释 / 引号串 / url() / 属性名 / 大写 PX 一概不动', () => {
  const css = [
    '--mptk-c-tag-px: 4px;',
    '/* 注释里的 28px 不换算 */',
    '.x {',
    '  font-size: 28px;',
    '  margin: -8px .5px 0 12PX;',
    '  background: url(data:image/svg+xml,<svg width="16px"/>);',
    '  background-image: url("a)10px.png");',
    '  content: "3px";',
    '}',
  ].join('\n')
  const out = pxToRpx(css)
  assert.match(out, /--mptk-c-tag-px: 4rpx;/, '属性名里的 -px 保留，只有值里的单位换算')
  assert.match(out, /font-size: 28rpx;/, '750 稿 28px 必须换成 28rpx')
  assert.match(out, /margin: -8rpx \.5rpx 0 12PX;/, '负值 / 小数照换，大写 PX 是不换算逃逸')
  assert.match(out, /注释里的 28px 不换算/, '注释原样保留')
  assert.match(out, /width="16px"/, 'url() 里的图内尺寸不得换算')
  assert.match(out, /url\("a\)10px\.png"\)/, 'url() 引号内的 ) 不提前结束保护段，图内尺寸原样保留')
  assert.match(out, /content: "3px";/, '引号串原样保留')
  assert.equal(pxToRpx(out), out, '换算必须幂等，重复构建不会把 rpx 再换一遍')
  assert.deepEqual(findPxUnits(out), [], '换算后不得再有小写 px 单位')
})

test('findPxUnits：只认值里的 px，不误报属性名与大写逃逸', () => {
  assert.deepEqual(findPxUnits('.a { --mptk-c-tag-px: 4; width: 12PX; }'), [])
  assert.deepEqual(findPxUnits('.a { width: 12px; padding: 8px 4px; }'), ['12px', '8px', '4px'])
})

test('pxToRpx / findPxUnits：类名与属性名里紧贴标识符的 px 不算长度', () => {
  const css = '.grid-16px { padding: 16px; } .x-2px { margin: 2px; } [data-size="8px"] { gap: 4px; }'
  const out = pxToRpx(css)
  assert.equal(out, '.grid-16px { padding: 16rpx; } .x-2px { margin: 2rpx; } [data-size="8px"] { gap: 4rpx; }')
  assert.deepEqual(findPxUnits(css), ['16px', '2px', '4px'], '类名里的 16px / 2px 不能算残留')
})

test('dist 主题注入变体：由主产物换算而来，且不残留 px', () => {
  for (const name of ['light', 'dark', 'auto']) {
    const plain = `dist/theme/${name}.css`
    const injected = `dist/theme/${name}.rpx.css`
    assert.ok(existsSync(path.join(root, injected)), `缺注入变体 ${injected}（插件拼 app-origin 用）`)
    const css = read(injected)
    assert.equal(css, pxToRpx(read(plain)), `${injected} 必须等于 ${plain} 的 rpx 换算，不能各改一份`)
    assert.deepEqual(findPxUnits(css), [], `${injected} 不得残留 px`)
  }
})

test('宿主覆盖层：落盘的 SCSS 形态仍写 750 稿 px，注入形态必须是 rpx', () => {
  // 演示站差异只改颜色与时长，不含长度；这里显式改一档圆角，才能验到换算那一步。
  const overrides = { foundation: { radius: { '--mptk-radius-md': '20px' } } }
  const config = resolveConfig(defaults, overrides)
  const injected = renderHostThemeWxss(config, toCanonicalIR(overrides), resolveConfig(defaults))
  assert.deepEqual(findPxUnits(injected), [], '注入形态（generateBundle 拼 app-origin）不得带 px')
  assert.match(injected, /--mptk-radius-md: 20rpx;/, '配置里的 750 稿 px 必须在注入形态换成 rpx')
  assert.match(injected, /^page\s*\{/m, '明色覆盖落 page')
  assert.doesNotMatch(injected, /^\.mptk-dark\s*\{/m, '无暗色差异时不得输出空 .mptk-dark 块')
  assert.doesNotMatch(injected, /^\.mptk-light\s*\{/m, '无暗色差异时不得输出空 .mptk-light 块')
  // SCSS 形态落宿主 src、会走 Taro 编译链，仍写 px。
  const scss = renderHostThemeScss(config, toCanonicalIR(overrides), resolveConfig(defaults))
  assert.match(scss, /--mptk-radius-md: 20px;/, 'SCSS 形态交给 pxtransform，保持 750 稿 px')
})

test('插件守卫：注入层出现 px 直接报错，不静默上线放大一倍的站点', () => {
  const { assertInjectRpx } = require('../dist/plugin/index.cjs')
  assert.equal(assertInjectRpx('page { --a: 28rpx; }', '主题'), 'page { --a: 28rpx; }')
  assert.doesNotThrow(() => assertInjectRpx('page { width: 12PX; }', '主题'), '大写 PX 是不换算逃逸，不算残留')
  assert.doesNotThrow(
    () => assertInjectRpx(
      '/* 28px */ .a { content: "12px"; background: url(data:image/svg+xml,<svg width="16px"/>); }',
      '主题',
    ),
    '注释、引号串与 url() 里的 px 不是注入层长度，不能误报',
  )
  assert.doesNotThrow(() => assertInjectRpx('.grid-16px { padding: 16rpx; }', '主题'), '类名里的 -16px 不是长度')
  assert.throws(() => assertInjectRpx('page { --a: 28px; }', '主题'), /必须写 rpx/)
  assert.throws(() => assertInjectRpx('.a { gap: 4px; }', '主题'), /4px/,'错误信息要指出命中的长度')
})

test('演示站产物：注入层全是 rpx，没有漏网的 px', () => {
  const origin = read('demo/dist/app-origin.wxss')
  assert.deepEqual(findPxUnits(origin), [], 'app-origin 是注入层的最终形态，不得带 px')
  assert.match(origin, /--mptk-font-sm:\s*28rpx/, '库默认值以 rpx 落盘')
})
