import test from 'node:test'
import assert from 'node:assert/strict'
import { tokensOf } from './helpers/kit-config.mjs'
import { resolveConfig, renderHostThemeWxss } from '../scripts/lib/kit-config.mjs'
import { toCanonicalIR } from '../scripts/lib/kit-config-shape.mjs'
import { existsSync, readFileSync } from 'node:fs'

function read(relative) {
  return readFileSync(new URL(relative, import.meta.url), 'utf8')
}

function exists(relative) {
  return existsSync(new URL(relative, import.meta.url))
}

const HUES = ['blue', 'green', 'orange', 'red', 'purple', 'cyan', 'pink', 'teal']
const TIERS = ['', '-hover', '-active', '-soft']
const MODES = ['light', 'dark', 'auto']
const config = resolveConfig((await import(new URL('../kit.config.mjs', import.meta.url))).default)
const demoOverrides = (await import(new URL('../demo/kit.config.mjs', import.meta.url))).default

function cssValue(css, key) {
  return new RegExp(`--mptk-${key}:\\s*([^;]+);`).exec(css)?.[1]?.trim()
}

/** #fff 与 #ffffff 视为同色。 */
function hex(value) {
  const raw = value.trim().toLowerCase()
  return /^#[0-9a-f]{3}$/.test(raw)
    ? `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`
    : raw
}

test('基础色板：三份主题产物都有 8 级灰阶与 8 支色相的四档', () => {
  for (const mode of MODES) {
    const css = read(`../dist/theme/${mode}.css`)
    for (let level = 1; level <= 8; level += 1) {
      assert.match(css, new RegExp(`--mptk-gray-${String(level)}:`), `${mode} 缺灰阶 ${String(level)}`)
    }
    for (const hue of HUES) {
      for (const tier of TIERS) {
        assert.match(css, new RegExp(`--mptk-${hue}${tier}:`), `${mode} 缺 ${hue}${tier}`)
      }
    }
    assert.doesNotMatch(css, /color-mix\(/, `${mode} 派生色不许依赖运行时混色`)
  }
})

test('明暗两套颜色键同名同数，新增颜色不许只给一档', () => {
  const source = read('../src/design/_tokens.scss')
  const light = /@mixin light\s*\{([\s\S]*?)\n\}/.exec(source)?.[1] ?? ''
  const dark = /@mixin dark\s*\{([\s\S]*?)\n\}/.exec(source)?.[1] ?? ''
  const keys = (body) => [...body.matchAll(/^\s*--(mptk-[a-z0-9-]+):/gm)].map((hit) => hit[1]).sort()
  assert.ok(keys(light).length > 0, '没解析到 light 颜色键')
  assert.deepEqual(keys(light), keys(dark), 'light 与 dark 的颜色键必须一一对应')
})

test('明色三级面都不纯白，页面底色与官方窗口配置一致', () => {
  const light = read('../dist/theme/light.css')
  assert.equal(cssValue(light, 'surface-base'), '#f2f3f5', '页面底色是浅灰，不是纯白')
  assert.notEqual(cssValue(light, 'surface-2'), '#fff', '次级面不能还是纯白')
  assert.notEqual(cssValue(light, 'surface-3'), '#fff', '下沉面不能还是纯白')
  assert.notEqual(cssValue(light, 'surface-2'), cssValue(light, 'surface-base'), '次级面不能与页面底色同档')
  assert.equal(cssValue(light, 'control-track'), cssValue(light, 'surface-3'), '滑轨与下沉面同档')
})

test('语义色与控件主色轴引用同一组色板值，不产生第二份真值', () => {
  const light = read('../dist/theme/light.css')
  const pairs = [
    ['business', 'blue'], ['success', 'green'], ['warning', 'orange'], ['danger', 'red'],
    ['control-blue', 'blue'], ['control-green', 'green'],
    ['control-orange', 'orange'], ['control-red', 'red'],
  ]
  for (const [alias, hue] of pairs) {
    assert.equal(cssValue(light, alias), cssValue(light, hue), `${alias} 与 ${hue} 色值漂移`)
  }
})

test('演示站色板清单由配置生成，Sass 与页面都不再各写一份', () => {
  const page = read('../demo/src/pages/design-foundation/index.tsx')
  const generated = read('../demo/src/kit-config.generated.ts')
  const swatches = read('../demo/src/kit-swatches.generated.scss')
  const app = read('../demo/src/app.scss')

  assert.match(page, /from '\.\.\/\.\.\/kit-config\.generated'/, '设计基础页必须读生成表')
  assert.doesNotMatch(page, /const (HUES|TIERS|GRAYS) = \[/, '设计基础页不许再写死色板清单')
  assert.doesNotMatch(app, /\$demo-hues|\$demo-tiers|\$demo-token-swatches/, 'app.scss 不许再写死色板清单')
  assert.match(app, /@use '\.\/kit-swatches\.generated' as sw/, 'app.scss 必须引用色板生成物')
  assert.match(app, /@include sw\.demo-swatches/, 'app.scss 必须 include 色板 mixin')

  const wantNames = Object.keys(config.light)
    .filter((key) => key.startsWith('--mptk-'))
    .map((key) => key.replace(/^--mptk-/, ''))
    .sort()
  const gotNames = [...swatches.matchAll(/\.demo-swatch--([a-z0-9-]+)\s*\{/g)]
    .map((hit) => hit[1]).sort()
  assert.deepEqual(gotNames, wantNames, '色板生成物的类名集合与配置颜色键不一致')
  for (const name of wantNames) {
    assert.match(swatches, new RegExp(`background-color:\\s*var\\(--mptk-${name}\\);`),
      `${name} 色块没读对应 token，或写了硬编码色值`)
  }

  const hueConst = /export const KIT_SWATCH_HUES[^=]*=\s*\[([\s\S]*?)\]/.exec(generated)?.[1] ?? ''
  assert.deepEqual([...hueConst.matchAll(/"([^"]+)"/g)].map((hit) => hit[1]), HUES,
    '生成表色相清单与期望不一致')
  const grayConst = /export const KIT_SWATCH_GRAYS[^=]*=\s*\[([\s\S]*?)\]/.exec(generated)?.[1] ?? ''
  assert.deepEqual([...grayConst.matchAll(/\d+/g)].map((hit) => Number(hit[0])), [1, 2, 3, 4, 5, 6, 7, 8],
    '生成表灰阶清单与期望不一致')
  for (const tier of TIERS) {
    assert.ok(generated.includes(`"suffix": ${JSON.stringify(tier)}`), `生成表缺档位 ${tier || '本色'}`)
  }
})

test('页面默认正文字号由框架统一给：三主题 page 都带 14/20，demo 不重复设', () => {
  for (const mode of MODES) {
    const page = /(?:^|\})\s*page\s*\{([^}]*)\}/.exec(read(`../dist/theme/${mode}.css`))?.[1]
    assert.ok(page, `${mode} 缺 page 规则`)
    assert.match(page, /(?:^|[;{])\s*color:\s*var\(--mptk-fg\)/, `${mode} 缺默认正文色`)
    assert.match(page, /font-size:\s*var\(--mptk-font-sm\)/, `${mode} 缺默认字号 14`)
    assert.match(page, /line-height:\s*var\(--mptk-line-sm\)/, `${mode} 缺默认行高 20`)
  }
  const demo = read('../demo/src/app.scss')
  const demoPageMatch = /page\s*\{([^}]*)\}/.exec(demo)
  assert.ok(demoPageMatch, 'demo app.scss 找不到 page 规则')
  assert.doesNotMatch(demoPageMatch[1], /color|font-size|line-height/, 'demo 不再自带色与字号行高，避免两处真源')
  assert.match(read('../kit.config.mjs'), /"font-size":\s*"var\(--mptk-font-sm\)"/, '默认字号真源在 kit.config')
})

test('字号最小档 4xs 与新增 2xs 成对落进三主题与生成表，span 纳入全局盒模型', () => {
  const tokens = tokensOf()
  for (const [tier, size, leading] of [['4xs', '18px', '26px'], ['2xs', '22px', '30px']]) {
    assert.equal(tokens[`--mptk-font-${tier}`], size)
    assert.equal(tokens[`--mptk-line-${tier}`], leading)
    for (const mode of MODES) {
      const css = read(`../dist/theme/${mode}.css`)
      assert.equal(cssValue(css, `font-${tier}`), size, `${mode} 缺 font-${tier}`)
      assert.equal(cssValue(css, `line-${tier}`), leading, `${mode} 缺 line-${tier}`)
    }
  }
  const generated = read('../demo/src/kit-config.generated.ts')
  const tiers = /export const KIT_FONT_TIERS: string\[\] = \[([\s\S]*?)\]/.exec(generated)?.[1] ?? ''
  assert.ok(tiers.includes('"4xs"'), 'KIT_FONT_TIERS 缺 4xs')
  assert.ok(tiers.includes('"2xs"'), 'KIT_FONT_TIERS 缺 2xs')
  assert.ok(tiers.indexOf('"4xs"') < tiers.indexOf('"3xs"'), '4xs 应排在 3xs 之前')
  assert.ok(tiers.indexOf('"3xs"') < tiers.indexOf('"2xs"'), '2xs 应排在 3xs 之后')
  assert.ok(tiers.indexOf('"2xs"') < tiers.indexOf('"xs"'), '2xs 应排在 xs 之前')
  assert.ok(config.boxSizing.nodes.includes('span'), 'boxSizing.nodes 缺 span')
})

test('全局盒模型由配置生成：三主题都在 page 规则外输出常用节点 border-box，Cell 默认 88px', () => {
  const { value, nodes } = config.boxSizing
  for (const mode of MODES) {
    const css = read(`../dist/theme/${mode}.css`)
    const esc = nodes.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*,\\s*')
    assert.match(
      css,
      new RegExp(`${esc}\\s*\\{\\s*box-sizing:\\s*${value}\\s*[;}]`),
      `${mode} 缺全局盒模型 reset 或节点清单与配置不一致`,
    )
  }
  const cell = read('../dist/cell/style/index.css')
  assert.equal(config.component['--mptk-c-cell-min-h'], '88px', 'Cell 88px 高度真源不在配置里')
  assert.match(cell, /\.mptk-cell\s*\{[^}]*min-height:\s*var\(--mptk-c-cell-min-h\)/, 'Cell 默认高度没走 token')
  assert.doesNotMatch(cell, /\.mptk-cell\s*\{[^}]*box-sizing:/, 'Cell 不重复写 box-sizing')
})

test('尺寸标尺逐档吃控件高度 token，档位数值与真源一致', () => {
  const page = read('../demo/src/pages/sizing/index.tsx')
  const app = read('../demo/src/app.scss')
  const light = read('../dist/theme/light.css')
  const generated = read('../demo/src/kit-config.generated.ts')
  const tokens = tokensOf()
  assert.match(page, /from '\.\.\/\.\.\/kit-config\.generated'/, '尺寸页必须读生成表，不许写死档位数值')
  for (const table of ['KIT_SIZE_TIERS', 'KIT_FONT_TIERS', 'KIT_SPACE_TIERS', 'KIT_RADIUS_TIERS']) {
    assert.match(generated, new RegExp(`export const ${table}:`), `生成表缺档位清单：${table}`)
    assert.match(page, new RegExp(table), `尺寸页未从生成表派生档位：${table}`)
  }
  assert.doesNotMatch(page, /const HEIGHT_TIERS|const FONT_TIERS|const SPACE_TIERS|const RADIUS_TIERS/, '页面不许再手写档位名单，3xs 就是这么漏掉的')
  for (const tier of ['3xs', 'xxs', 'xs', 'sm', 'md', 'lg', 'xl']) {
    const key = `--mptk-control-h-${tier}`
    const px = tokens[key]
    assert.match(
      app,
      new RegExp(`\\.demo-ruler__bar--${tier}\\s*\\{[^}]*height:\\s*var\\(${key}\\)`),
      `${tier} 标尺没吃对应 token`,
    )
    assert.match(light, new RegExp(`${key}:\\s*${px}`))
    const row = new RegExp(`"key": "${key}",[\\s\\S]*?"value": "([^"]*)"`).exec(generated)
    assert.equal(row?.[1], px, `${tier} 生成表里的展示值漂移`)
  }
})

test('设计基础与尺寸各成一页，合并页已删干净', () => {
  for (const id of ['design-foundation', 'sizing']) {
    assert.ok(exists(`../demo/src/pages/${id}/index.tsx`), `缺 ${id} 展示页`)
    assert.ok(exists(`../demo/src/pages/${id}/index.config.ts`), `缺 ${id} 页面配置`)
  }
  assert.equal(exists('../demo/src/pages/foundations/index.tsx'), false, '合并页必须删掉')
  const colors = read('../demo/src/pages/design-foundation/index.tsx')
  const sizing = read('../demo/src/pages/sizing/index.tsx')
  assert.match(colors, /pageId="design-foundation"/)
  assert.doesNotMatch(colors, /demo-ruler|HEIGHT_TIERS/, '设计基础页不许混进尺寸内容')
  for (const id of ['neutral-grays', 'hues', 'ink']) {
    assert.match(colors, new RegExp(`id === '${id}'`), `设计基础页缺块：${id}`)
  }
  assert.doesNotMatch(colors, /id === 'layers'/, '层级与动效不许塞进设计基础页')
  assert.doesNotMatch(colors, /from 'mp-taro-kit\/card'/, '页内不许自建 Card，DemoBlock 已给壳')
  assert.doesNotMatch(colors, /<CellGroup inset>/, 'CellGroup 放 Card 里，不需要 inset 自带卡')
  assert.match(colors, /KIT_SWATCH_HUES/, '色相名单必须从生成表派生，不许写死')
  assert.match(colors, /tokenValue\(/, '色值必须从生成表读，不许写死')
  const appScss = read('../demo/src/app.scss')
  assert.match(appScss, /\.demo-ramp__cell[^}]*width: 25%/, '灰阶必须 2×4 百分比正方形')
  assert.match(appScss, /\.demo-ramp__cell[^}]*padding-bottom: 25%/, '正方形用 padding-bottom 撑')
  assert.doesNotMatch(appScss, /\.demo-palette__cell/, '旧独立方块样式必须删干净')
  assert.match(sizing, /pageId="sizing"/)
  assert.doesNotMatch(sizing, /demo-swatch|const HUES/, '尺寸页不许混进色板内容')
})

test('站点主题配置：构建期产内存 WXSS、落 demo/dist，src 不落生成物', () => {
  const theme = renderHostThemeWxss(config, toCanonicalIR(demoOverrides), config)
  assert.match(theme, /^page\s*\{/m, '明色覆盖落 page')
  assert.doesNotMatch(theme, /^\.mptk-dark\s*\{/m, '无暗色差异时不得输出空 .mptk-dark 块')
  assert.doesNotMatch(theme, /^\.mptk-light\s*\{/m, '无暗色差异时不得输出空 .mptk-light 块')
  assert.match(theme, /--mptk-c-spinner-rotate-dur/, 'demo 差异必须进覆盖层')
  assert.doesNotMatch(theme, /\/\//, 'WXSS 不得带 Sass 双斜线注释')
  assert.ok(!exists('../demo/src/app-theme.scss'), 'src 不应再有 app-theme.scss')
  assert.doesNotMatch(read('../demo/src/app.scss'), /@use '\.\/app-theme'/, 'app.scss 不再引入站点配置')
  // 构建链产物：app.wxss 保持纯 @import 入口，覆盖层追加到被引用的 app-origin 尾部（构建先于测试，见 build-and-test.md）
  const entry = read('../demo/dist/app.wxss')
  assert.match(entry, /^@import "app-origin\.wxss";/, 'app.wxss 首行必须是 app-origin 的 @import')
  assert.doesNotMatch(entry, /^page\s*\{/m, 'app.wxss 不得前置覆盖层，否则 Skyline 会忽略 @import')
  const origin = read('../demo/dist/app-origin.wxss')
  const durations = [...origin.matchAll(/--mptk-c-spinner-rotate-dur:\s*([\d.]+s)/g)].map((match) => match[1])
  assert.deepEqual(durations, ['.8s', '.9s'], 'demo 差异必须追加在库默认值之后')
})

test('主题配置页：色值、默认值与标准色相名都和真源一致', () => {
  const page = read('../demo/src/pages/theme-config/index.tsx')
  for (const title of ['基础配置', '颜色配置', '默认值', '可配分组', '配置文件', '主题接入与生效链路']) {
    assert.match(page, new RegExp(`<View className="mptk-card__title">${title}</View>`), `缺分类卡片：${title}`)
  }
  assert.match(page, /from 'mp-taro-kit\/card'/, '圆角块用 Card，不手搓')
  assert.match(page, /from 'mp-taro-kit\/cell'/, '列表用现成的 Cell，不手搓')
  assert.match(page, /mptk-\$\{[^}]*mode[^}]*\}/, '必须展示明暗两条色块')
  assert.match(page, /CONTROL_SIZE_DEFAULT/, '默认尺寸取常量，不硬编码')
  assert.match(page, /radiusTierOf\('--mptk-control-radius'\)/, '默认圆角档从语义键反查，改配置时页面自己跟随')
  assert.match(page, /radiusTierOf\('--mptk-c-card-radius'\)/, '卡片圆角也按公共名反查，组件键带 -c- 命名空间')
  /* 别名从生成表读，不再写死在页面里；改真源时色条标签自动跟随。 */
  assert.match(page, /KIT_CONFIG_BY_KEY/, '色条标签必须从生成表读别名，不许写死')
  assert.doesNotMatch(page, /lightName:|darkName:/, '页面不许再手写明暗别名')
  assert.match(page, /\$\{GRAY1_ALIAS\}/, '配置文件示例必须写真源别名，不许用生效字面量')
  assert.match(page, /semantic: \{[\s\S]{0,120}palette: \{/, '配置文件示例按作者树路径给，不把 IR 分组名当顶层键')
  assert.doesNotMatch(page, /\$\{SAMPLE\.group\}/, '不许再把生成表分组名直接当作配置顶层键')

  /* 页面只读生成表；生成表里的色值必须与编译产物同值，改配置时这里会先红。 */
  assert.match(page, /from '\.\.\/\.\.\/kit-config\.generated'/, '主题配置页必须读生成表，不许复制色值')
  const light = read('../dist/theme/light.css')
  const dark = read('../dist/theme/dark.css')
  const generated = read('../demo/src/kit-config.generated.ts')
  const listed = [...generated.matchAll(/"value":\s*"([^"]+)"/g)].map((hit) => hex(hit[1]))
  for (const key of ['surface-base', 'surface-1', 'surface-2', 'surface-3', 'fg', 'fg-2', 'fg-3', 'business', 'success', 'warning', 'danger']) {
    assert.ok(listed.includes(hex(cssValue(light, key))), `生成表缺 ${key} 的明色值`)
    assert.ok(listed.includes(hex(cssValue(dark, key))), `生成表缺 ${key} 的暗色值`)
  }
  assert.match(read('../dist/theme/auto.css'), /\.mptk-light\s*\{/, '局部反色能力由主题产物提供')
})

test('控件默认尺寸只有一处定义，三个控件都引用它', () => {
  const design = read('../src/design/index.ts')
  const generated = read('../src/design/kit-config.generated.ts')
  // 期望取自配置真源，不再把 'md' 写死在测试里：改默认档时测试跟着配置走。
  const tier = /["']?controlSizeDefault["']?\s*:\s*["'](xs|sm|md|lg|xl)["']/.exec(read('../kit.config.mjs'))?.[1]
  assert.ok(tier, '配置真源缺 runtime.controlSizeDefault')
  assert.match(generated, new RegExp(`CONTROL_SIZE_DEFAULT[^=]*=\\s*"${tier}"`), '生成物没写对默认档')
  assert.match(design, /export \{[^}]*CONTROL_SIZE_DEFAULT[^}]*\} from '\.\/kit-config\.generated\.js'/, 'design 层只转发生成物')
  assert.doesNotMatch(design, /export const CONTROL_SIZE_DEFAULT\s*=/, 'design 层不许再写第二份默认值')
  for (const file of ['../src/button/Button.tsx', '../src/switch/Switch.tsx', '../src/segmented/Segmented.tsx']) {
    const source = read(file)
    assert.match(source, /size = CONTROL_SIZE_DEFAULT/, `${file} 没引用默认档常量`)
    assert.doesNotMatch(source, /size = 'lg'/, `${file} 还在各写一次默认档`)
  }
})
