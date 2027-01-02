import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveControlColor, resolveControlInk, CONTROL_COLORS } from '../dist/utils/control-color.js'
import { resolveButtonColor, resolveButtonTypeOverride } from '../dist/button/button-color.js'
import {
  assertColorValue,
  buttonColorPolicyFromKitConfig,
  onSolidInk as runtimeOnSolidInk,
} from '../dist/utils/color-roles.js'
import { onSolidInk as buildOnSolidInk } from '../scripts/lib/derive-color.mjs'
import { DEFAULT_KIT_CONFIG } from '../dist/config/kit-config.generated.js'
import {
  deriveButtonRoles,
  channelsOf,
  contrastRatio,
  DEFAULT_BUTTON_COLOR_POLICY,
} from '../dist/utils/color-roles.js'
import { resolveCssVars, tokensOf } from './helpers/kit-config.mjs'

function read(relative) {
  return readFileSync(new URL(relative, import.meta.url), 'utf8')
}

function exists(relative) {
  return existsSync(new URL(relative, import.meta.url))
}

/* 高度刻度七档（750 稿）：中三档是 WeUI 的 64 / 80 / 96，两端逐档外扩 32 / 40 / 48 / 112。
   3xs / xxs 只对展示类标签开放，可点控件从 xs 起（低于最小可点目标）。 */
const TIERS = [['3xs', 32], ['xxs', 40], ['xs', 48], ['sm', 64], ['md', 80], ['lg', 96], ['xl', 112]]
const CLICKABLE = TIERS.filter(([tier]) => tier !== '3xs' && tier !== 'xxs')

test('高度刻度只写一处，三份主题产物是 32 / 40 / 48 / 64 / 80 / 96 / 112', () => {
  for (const mode of ['light', 'dark', 'auto']) {
    const css = read(`../dist/theme/${mode}.css`)
    for (const [tier, px] of TIERS) {
      const hit = new RegExp(`--mptk-control-h-${tier}:\\s*(\\d+)px`).exec(css)
      assert.ok(hit, `${mode} 缺 --mptk-control-h-${tier}`)
      assert.equal(Number(hit[1]), px, `${mode} 的 ${tier} 档不是 ${String(px)}px`)
    }
  }
  const source = read('../src/design/_tokens.scss')
  for (const [tier] of TIERS) {
    assert.equal(
      (source.match(new RegExp(`--mptk-control-h-${tier}:`, 'g')) ?? []).length,
      1,
      `${tier} 档不得在组件样式里另写一份`,
    )
  }
})

test('Switch 与 Segmented 五档总高逐档等于 token，根规则不叠加上下内边距', () => {
  for (const [dir, base] of [['switch', 'mptk-switch'], ['segmented', 'mptk-seg']]) {
    const css = read(`../dist/${dir}/style/index.css`)
    const root = new RegExp(`\\.${base}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(root, `${dir} 缺根规则`)
    assert.match(root[1], /height:\s*var\(--mptk-control-h-sm\)/, `${dir} 默认档必须是 sm（64）`)
    assert.doesNotMatch(css, /padding-(top|bottom):/, `${dir} 总高不许由上下内边距叠加`)
    for (const [tier] of CLICKABLE) {
      const rule = new RegExp(`\\.${base}--${tier}\\s*\\{([^}]*)\\}`).exec(css)
      assert.ok(rule, `${dir} 缺 ${tier} 档规则`)
      assert.match(rule[1], new RegExp(`height:\\s*var\\(--mptk-control-h-${tier}\\)`), `${dir} ${tier} 档没吃对应 token`)
    }
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${dir} 不许硬编码颜色`)
    assert.doesNotMatch(css, /--mp-/, `${dir} 变量前缀必须是 --mptk-`)
  }
})

test('控件圆角统一走语义变量，容器统一降一号', () => {
  /* 期望值由真源递归解析成最终像素，改默认档时测试自己跟随，不写死档位名。 */
  const expected = resolveCssVars('--mptk-control-radius: var(--mptk-control-radius)')
  for (const mode of ['light', 'dark', 'auto']) {
    assert.ok(
      resolveCssVars(read(`../dist/theme/${mode}.css`)).includes(expected),
      `${mode} 的控件圆角没跟随配置真源`,
    )
  }
  const btn = read('../dist/button/style/index.css')
  const btnRoot = /\.mptk-btn\s*\{([^}]*)\}/.exec(btn)
  assert.ok(btnRoot, '缺 .mptk-btn 根规则')
  assert.match(btnRoot[1], /border-radius:\s*var\(--mptk-control-radius\)/, 'Button 圆角必须引用语义变量')
  assert.doesNotMatch(btnRoot[1], /border-radius:\s*var\(--mptk-radius-(xs|sm|md|lg|xl)\)/, 'Button 不许自己写档位')
  const seg = read('../dist/segmented/style/index.css')
  const segRoot = /\.mptk-seg\s*\{([^}]*)\}/.exec(seg)
  assert.ok(segRoot, '缺 .mptk-seg 根规则')
  assert.match(segRoot[1], /border-radius:\s*var\(--mptk-control-radius\)/, 'Segmented 容器圆角必须引用语义变量')
  assert.match(seg, /\.mptk-seg__thumb\s*\{[^}]*border-radius:\s*var\(--mptk-radius-xs\)/, '滑块比容器小一号')
  /* fit 不用 scroll-view（底片宽 = 各段之和，没有可滚溢出量）：Skyline 下 scroll-view 必须显式
     宽高，Cell 值位那种不定宽父级会把它算成 0、整块消失。普通 View 按内容宽无此约束。
     ratio / equal 轨道是 100%、确有横滚需求，保留 basis 0 由确定宽的根节点撑。 */
  const segFitRoot = /\.mptk-seg--fit\s*\{([^}]*)\}/.exec(seg)
  assert.ok(segFitRoot, '缺 fit 模式根节点规则')
  assert.match(segFitRoot[1], /width:\s*auto/, 'fit 根节点必须按内容宽，不能吃不定宽父级的 width:100%')
  const segFitScroll = /\.mptk-seg--fit \.mptk-seg__scroll\s*\{([^}]*)\}/.exec(seg)
  assert.ok(segFitScroll, '缺 fit 模式的容器覆盖')
  assert.match(segFitScroll[1], /flex-basis:\s*auto/, 'fit 容器要按内容取宽，不许留在 basis 0')
  assert.match(segFitScroll[1], /flex-direction:\s*row/, 'Skyline 下普通 View 默认纵向，fit 必须显式横向才能按内容宽')
  const segRatioScroll = /(?:\.mptk-seg--ratio|\.mptk-seg--equal) \.mptk-seg__scroll\s*\{/.test(seg)
  assert.equal(segRatioScroll, false, 'ratio / equal 不许跟着 fit 改 basis，它们要靠根节点撑满')
  const segSrc = read('../src/segmented/Segmented.tsx')
  assert.match(segSrc, /width === 'fit' \? \(/, 'fit 与其它档必须走不同的容器分支')
  assert.match(segSrc, /<View className="mptk-seg__scroll">\{track\}<\/View>/, 'fit 必须用普通 View 承载 track，不用 scroll-view')
  assert.match(segSrc, /<ScrollView\s+className=\{showScrollbar \? 'mptk-seg__scroll' : 'mptk-seg__scroll mptk-seg__scroll--hide-bar'\}/, 'ratio / equal / scroll 确有横滚需求，仍用 ScrollView 且默认隐藏滚动条')
  assert.match(segSrc, /showScrollbar = false/, 'Segmented 默认隐藏滚动条')
  assert.match(segSrc, /enhanced\s+showScrollbar=\{showScrollbar\}/, 'Segmented 横向 ScrollView 需传 enhanced 与 showScrollbar')
  assert.match(seg, /\.mptk-seg__scroll--hide-bar::-webkit-scrollbar\s*\{[^}]*display:\s*none/, 'Segmented 隐藏态需补 ::-webkit-scrollbar 兜底')
  const cell = read('../dist/cell/style/index.css')
  assert.doesNotMatch(cell, /mptk-cell-group__body--inset/, 'CellGroup 不再自带圆角卡片形态')
  assert.doesNotMatch(cell, /border-(top|bottom)-(left|right)-radius:\s*var\(--mptk-radius-md\)/, 'Cell 不许留在 md')
  const cellMain = /\.mptk-cell__main\s*\{([^}]*)\}/.exec(cell)
  assert.ok(cellMain, '缺 .mptk-cell__main 规则')
  assert.match(cellMain[1], /flex-basis:\s*auto/, '标题列基准宽必须取内容宽，否则长 value 会把它挤成竖排')
  assert.doesNotMatch(cellMain[1], /flex-basis:\s*0/, '标题列不许退回 basis 0')
  assert.match(cellMain[1], /flex-grow:\s*1/, '保留 grow，有剩余空间时才把 value 推到右侧')
  assert.match(cellMain[1], /flex-shrink:\s*0/, '标题列不参与收缩，否则长 JSON 会把它挤竖')
  assert.match(resolveCssVars(cellMain[1]), /flex-shrink:\s*0\b/, '收缩因子必须解析成 0')
  assert.doesNotMatch(cellMain[1], /flex-shrink:\s*1/, '不许退回 shrink:1')
})

test('Button 五档总高逐档等于 token，靠 height 不靠上下内边距', () => {
  const css = read('../dist/button/style/index.css')
  const root = /\.mptk-btn\s*\{([^}]*)\}/.exec(css)
  assert.ok(root, '缺 .mptk-btn 根规则')
  assert.match(root[1], /box-sizing:\s*border-box/, '固定高度必须盒模型含边框')
  assert.match(root[1], /height:\s*var\(--mptk-control-h-sm\)/, '默认档必须是 sm（32）')
  assert.doesNotMatch(root[1], /padding-(top|bottom)/, '总高不许由上下内边距叠加')
  for (const [tier] of CLICKABLE) {
    const rule = new RegExp(`\\.mptk-btn--${tier}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(rule, `缺 .mptk-btn--${tier}`)
    assert.match(rule[1], new RegExp(`height:\\s*var\\(--mptk-control-h-${tier}\\)`), `${tier} 档没吃对应 token`)
  }
  /* 字号到 md 封顶 14：md/lg/xl 都不覆盖字号与行高，继承根规则的 font-sm / line-sm。 */
  for (const tier of ['md', 'lg', 'xl']) {
    const rule = new RegExp(`\\.mptk-btn--${tier}\\s*\\{([^}]*)\\}`).exec(css)[1]
    assert.doesNotMatch(rule, /--mptk-btn-(font|line)/, `${tier} 档不许放大字号，字号封顶在 md 的 14px`)
  }
  assert.match(root[1], /--mptk-btn-font:\s*var\(--mptk-font-sm\)/, '封顶字号落在根规则的 14px')
})

test('半圆形态用 pill token，不许写 50%', () => {
  const btn = read('../dist/button/style/index.css')
  assert.match(
    btn,
    /\.mptk-btn--radius-pill\s*\{[^}]*border-radius:\s*var\(--mptk-radius-pill\)/,
    'Button 缺 pill 圆角',
  )
  const seg = read('../dist/segmented/style/index.css')
  assert.match(
    seg,
    /\.mptk-seg--radius-pill\s*\{[^}]*border-radius:\s*var\(--mptk-radius-pill\)/,
    'Segmented 缺 pill 圆角',
  )
  for (const file of ['../dist/button/style/index.css', '../dist/segmented/style/index.css']) {
    assert.doesNotMatch(read(file), /border-radius:\s*50%/, '长方形上 50% 会变椭圆，必须用 pill token')
  }
  assert.match(read('../dist/button/Button.js'), /mptk-btn--radius-/, 'Button 要把 radius 翻成类名')
  assert.match(read('../dist/segmented/Segmented.js'), /mptk-seg--radius-/, 'Segmented 要把 radius 翻成类名')
  assert.match(read('../dist/button/Button.d.ts'), /ButtonRadius/, 'd.ts 缺 ButtonRadius')
  assert.match(read('../dist/segmented/Segmented.d.ts'), /SegmentedRadius/, 'd.ts 缺 SegmentedRadius')
})

test('加载中按不可用态呈现：降透明度且压住按压反馈', () => {
  const btn = read('../dist/button/style/index.css')
  assert.match(
    btn,
    /\.mptk-btn--loading\s*\{[^}]*opacity:\s*var\(--mptk-c-locked-opacity\)/,
    '加载中要显出「现在不能点」，不能一边转圈一边像能按',
  )
  assert.match(
    btn,
    /\.mptk-btn--loading\.mptk-btn--pressed\s*\{[^}]*opacity:\s*var\(--mptk-c-locked-opacity\)/,
    '加载中按压不许有观感变化（点不动就不该有反应）',
  )
})

test('测量用 id 跨副本唯一：Segmented / ContentPopup 不用模块级计数器', () => {
  for (const [file, key] of [
    ['src/segmented/Segmented.tsx', 'segmented'],
    ['src/content-popup/ContentPopup.tsx', 'content-popup-image'],
  ]) {
    const source = read(`../${file}`)
    assert.match(source, new RegExp(`nextGlobalSeq\\('${key}'\\)`), `${file} 的 id 没有走跨副本序号`)
    assert.doesNotMatch(source, /let\s+\w*[Uu]idSeed\s*=\s*0/, `${file} 还留着模块级计数器`)
  }
})

test('控件主色与业务色解耦：默认蓝、色板齐全；明色滑轨与滑块不是一片白', () => {
  for (const mode of ['light', 'dark', 'auto']) {
    const css = read(`../dist/theme/${mode}.css`)
    assert.match(css, /--mptk-control-active:/, `${mode} 缺控件主色`)
    assert.match(css, /--mptk-control-track:/, `${mode} 缺滑轨色`)
    assert.match(css, /--mptk-control-thumb:/, `${mode} 缺滑块色`)
    for (const name of CONTROL_COLORS) {
      assert.match(css, new RegExp(`--mptk-control-${name}:`), `${mode} 缺内置色 ${name}`)
    }
  }
  const light = read('../dist/theme/light.css')
  assert.match(light, /--mptk-control-blue:\s*#3b5bdb/, '默认主色必须是蓝，不是绿')
  assert.match(light, /--mptk-control-active:\s*var\(--mptk-control-blue\)/)
  const track = /--mptk-control-track:\s*([^;]+);/.exec(light)?.[1]?.trim()
  assert.ok(track && track.toLowerCase() !== '#fff', '明色滑轨不能是纯白，否则与页面底色无对比')

  for (const [dir, prefix] of [['switch', 'mptk-switch'], ['segmented', 'mptk-seg']]) {
    const css = read(`../dist/${dir}/style/index.css`)
    assert.doesNotMatch(css, /var\(--mptk-business\)/, `${dir} 不许蹭宿主会定制的业务色`)
    for (const name of CONTROL_COLORS) {
      assert.match(
        css,
        new RegExp(`\\.${prefix}--${name}\\s*\\{[^}]*--mptk-control-${name}`),
        `${dir} 缺内置色 ${name} 的类名`,
      )
    }
  }
})

test('Segmented 单一入口决定指示器呈现，thumb / line 两形态各走 sliding / static 双轨', () => {
  const src = read('../src/segmented/Segmented.tsx')

  /* 分流只有一个入口：mode 由 resolveIndicatorMode 产出，其余渲染只读它，不各自判空。
     equal 零测量与量到走 sliding，浮层等量不到的场景降级 static。 */
  assert.match(src, /type IndicatorMode = 'sliding' \| 'static'/, '指示器要有 sliding / static 两种模式')
  assert.match(
    src,
    /function resolveIndicatorMode\(needsMeasure: boolean, cells: CellBox\[\] \| null\): IndicatorMode/,
    '必须有一个唯一的模式判定入口',
  )
  assert.match(
    src,
    /return !needsMeasure \|\| cells !== null \? 'sliding' : 'static'/,
    'equal 与量到都要走 sliding，量不到才降级 static',
  )
  assert.equal(
    (src.match(/resolveIndicatorMode\(/g) ?? []).length,
    2,
    '入口只许定义一次、调用一次；多处分流会重演各判各的',
  )
  assert.match(src, /const sliding = mode === 'sliding'/, '渲染只读入口结果，不再各自判断 cells')

  /* thumb / line 对称：同一判别、同一几何函数，只靠 indicator 后缀换类名与内缩 token。 */
  assert.match(src, /const slideClassName = `mptk-seg__\$\{indicator\}`/, 'sliding 类名由 indicator 派生')
  assert.match(src, /const selfClassName = `mptk-seg__self-\$\{indicator\}`/, 'static 类名由 indicator 派生')
  assert.match(
    src,
    /const indicatorStyle = indicator === 'thumb' \? thumbStyle : lineStyle/,
    '两形态共用一套几何，只换 inset token',
  )
  assert.match(
    src,
    /\{sliding \? <View className=\{slideClassName\} style=\{indicatorStyle\} \/> : null\}/,
    'sliding 轨只渲染一个 track 级指示器，thumb / line 通用',
  )
  assert.match(
    src,
    /const selfIndicatorNode = !sliding \? \(/,
    'static 轨每段都常驻一个指示器，不再只挂选中段',
  )
  assert.match(
    src,
    /<View className=\{`mptk-seg__self \$\{selfClassName\}`\} style=\{selfColorStyle\} \/>/,
    'static 指示器带共用基类与形态类，thumb / line 通用',
  )

  /* 测量：独立 id 逐段查，任一段 null 就不采用；重试耗尽保持 null 交给 static 轨。 */
  assert.doesNotMatch(src, /select\([^)]*#\$\{uid\}[^)]*\.mptk-seg/, '不许用组合选择器批量取段位')
  assert.doesNotMatch(src, /selectAll\([^)]*\.mptk-seg__item/, '段位几何按独立 id 查，不用 class 批量取')
  assert.match(src, /id=\{`\$\{uid\}-track`\}/, 'track 挂独立 id 供测量')
  assert.match(src, /query\.select\(`#\$\{uid\}-track`\)/, 'track 按独立 id 单选')
  assert.match(src, /query\.select\(`#\$\{uid\}-i\$\{String\(index\)\}`\)/, '每段按独立 id 逐个查')
  assert.match(src, /list\.some\(\(item\) => item === null\)/, '任一段量不到就整体不采用实测几何')
  assert.match(src, /attempt < MAX_MEASURE_ATTEMPTS/, '量不到要按帧重试')
  assert.match(src, /setTimeout\(\(\) => measure\(attempt \+ 1\), MEASURE_RETRY_MS\)/, '重试排下一拍且带递增次数')
  assert.match(src, /clearTimeout\(retryTimer\.current\)/, '卸载要清重试定时器')
  assert.doesNotMatch(src, /console\.(log|warn|error)/, '诊断 log 不许留在源码里')

  /* 样式契约：sliding 两形态都有位移动画；static 没有位移动画，但用 opacity 过渡做交叉淡入淡出。 */
  const css = read('../dist/segmented/style/index.css')
  const cssClean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  /* 锚到规则边界，避免命中 .mptk-seg--radius-pill .mptk-seg__self-thumb 这类复合选择器。 */
  const rule = (selector) => {
    const hit = new RegExp(`(?:^|[;{}])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(cssClean)
    assert.ok(hit, `缺规则 ${selector}`)
    return hit[1]
  }
  for (const shape of ['thumb', 'line']) {
    assert.match(rule(`.mptk-seg__${shape}`), /transition-property:\s*left,\s*width/, `${shape} sliding 轨要能滑`)
    assert.doesNotMatch(
      rule(`.mptk-seg__self-${shape}`),
      /transition-property:\s*[^;]*\b(?:left|width|top|bottom|right)\b/,
      `${shape} static 轨不许有位移动画`,
    )
    assert.match(
      rule(`.mptk-seg__self-${shape}`),
      /z-index:\s*0/,
      `${shape} 兜底底色必须压在文字下层`,
    )
  }
  const selfRule = rule('.mptk-seg__self')
  assert.match(selfRule, /opacity:\s*0/, 'static 指示器默认透明')
  assert.match(selfRule, /transition-property:\s*opacity/, 'static 交叉淡化只过渡透明度')
  assert.match(rule('.mptk-seg__item--on .mptk-seg__self'), /opacity:\s*1/, '选中段指示器不透明')
  assert.match(
    css,
    /\.mptk-seg--busy \.mptk-seg__item--on \.mptk-seg__self\s*\{/,
    '呼吸只作用选中段的 static 指示器，其余常驻节点不跟着闪',
  )
  assert.match(rule('.mptk-seg__text'), /z-index:\s*1/, '文字抬到兜底背景之上')
  assert.match(rule('.mptk-seg__icon'), /z-index:\s*1/, '图标抬到兜底背景之上')

  const dist = read('../dist/segmented/Segmented.js')
  assert.match(dist, /resolveIndicatorMode/, '产物里保留统一入口')
  assert.doesNotMatch(dist, /\[SEG\]|dbgMeta/, '诊断代码不许进产物')
  assert.doesNotMatch(dist, /\.mptk-seg__track['"`]\s*\)/, '产物里不许残留组合选择器查询')
})

test('两端不贴边：Segmented 滑动块左右各让一个内缩 token，Switch 方形滑块四边同一个留边', () => {
  const segJs = read('../dist/segmented/Segmented.js')
  assert.match(
    segJs,
    /calc\(\$\{span\.width\} - var\(--mptk-seg-inset\) - var\(--mptk-seg-inset\)\)/,
    '滑动块宽度要按两次相减扣掉左右内缩，不能写死 6px',
  )
  assert.match(segJs, /calc\(\$\{span\.left\} \+ var\(--mptk-seg-inset\)\)/, '滑动块起点要让出左边距，不能写死 3px')
  const switchCss = read('../dist/switch/style/index.css')
  const block = /\.mptk-switch--block \.mptk-switch__thumb\s*\{([^}]*)\}/.exec(switchCss)
  assert.ok(block, '缺方形滑块规则')
  for (const edge of ['top', 'bottom', 'left']) {
    assert.match(
      block[1],
      new RegExp(`${edge}:\\s*var\\(--mptk-switch-cell-inset\\)`),
      `${edge} 必须与其余边取同一个留边`,
    )
  }
  assert.match(
    block[1],
    /width:\s*calc\(50% - var\(--mptk-switch-cell-inset\) - var\(--mptk-switch-cell-inset\)\)/,
    '宽度要减掉左右两个留边，两端才对称',
  )
  const onRule = /\.mptk-switch--block\.mptk-switch--on \.mptk-switch__thumb\s*\{([^}]*)\}/.exec(switchCss)
  assert.ok(onRule, '缺方形滑块开启态规则')
  assert.match(
    onRule[1],
    /translateX\(calc\(100% \+ var\(--mptk-switch-cell-inset\) \+ var\(--mptk-switch-cell-inset\)\)\)/,
    '位移要补回右半区的留边，且与左边同一个值',
  )
})

test('方形开关每侧是正方形：四边同一个内边距，边长 = 1em + 2 × 内边距', () => {
  const css = read('../dist/switch/style/index.css')
  const side = /\.mptk-switch__side\s*\{([^}]*)\}/.exec(css)
  assert.ok(side, '缺 side 规则')
  assert.match(side[1], /box-sizing:\s*border-box/, '最小宽要含内边距，否则撑不到正方形')
  assert.match(side[1], /padding:\s*var\(--mptk-switch-cell-pad\)/, '上下左右必须是同一个内边距')
  assert.doesNotMatch(side[1], /padding-(top|bottom|left|right)/, '不许拆成四边分别写，拆了必有一边掉队')
  assert.match(side[1], /min-width:\s*var\(--mptk-switch-cell\)/, '窄内容（数字 / 半角符号）要用格子边长兜成正方形')
  assert.match(side[1], /font-size:\s*var\(--mptk-switch-cell-content\)/, '字符字号必须独立于格子，sm 档才能只缩图标')
  assert.match(resolveCssVars(side[1]), /line-height:\s*1/, '内容盒要压成字符字号，否则单个字是竖长方形')
  assert.doesNotMatch(side[1], /min-width:\s*\d+px/, '不许再写死固定宽')

  const block = /\.mptk-switch--block\s*\{([^}]*)\}/.exec(css)
  assert.ok(block, '缺方形态变量块')
  const cell = /--mptk-switch-cell:\s*([^;}]+)[;}]?/.exec(block[1])
  assert.ok(cell, '缺格子边长变量')
  assert.match(cell[1], /var\(--mptk-switch-cell-box\)/, '边长基准必须是内容盒 token，不是使用处的字号')
  assert.equal(
    (cell[1].match(/var\(--mptk-switch-cell-pad\)/g) ?? []).length,
    2,
    '边长要把左右两个内边距都加上',
  )
  assert.doesNotMatch(cell[1], /\d+px/, '边长不许出现固定像素')
  assert.doesNotMatch(cell[1], /\*/, '小程序 WebView 不保证支持 calc 乘法，只许相加')
  const track = /\.mptk-switch--block \.mptk-switch__track\s*\{([^}]*)\}/.exec(css)
  assert.ok(track, '缺方形轨道规则')
  assert.match(track[1], /min-height:\s*var\(--mptk-switch-cell\)/, '轨道高度要跟着格子走，内容变大不会被裁')
  assert.doesNotMatch(track[1], /--mptk-switch-track-h/, '方形态不许再吃圆形开关的 52:32 定高')
})

test('方形态五档只换内边距与字号两个 token，格子按档递增且不超档位根高', () => {
  const css = read('../dist/switch/style/index.css')
  const pick = (selector) => {
    const hit = new RegExp(`${selector.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(hit, `缺 ${selector}`)
    return hit[1]
  }
  const tiers = [
    ['xs', '.mptk-switch--block.mptk-switch--xs', 'space-0', 'font-xs', 48],
    ['sm', '.mptk-switch--block.mptk-switch--sm', 'space-1', 'font-xs', 64],
    ['md', '.mptk-switch--block.mptk-switch--md', 'space-2', 'font-sm', 80],
    ['lg', '.mptk-switch--block', 'space-3', 'font-md', 96],
    ['xl', '.mptk-switch--block.mptk-switch--xl', 'space-4', 'font-md', 112],
  ]
  const tokens = read('../dist/theme/light.css')
  const px = (name) => {
    const hit = new RegExp(`--mptk-${name}:\\s*(\\d+)px`).exec(tokens)
    assert.ok(hit, `缺 token --mptk-${name}`)
    return Number(hit[1])
  }
  const cells = []
  for (const [tier, selector, pad, font, root] of tiers) {
    const rule = pick(selector)
    assert.match(rule, new RegExp(`--mptk-switch-cell-pad:\\s*var\\(--mptk-${pad}\\)`), `${tier} 档内边距没吃 ${pad}`)
    assert.match(rule, new RegExp(`--mptk-switch-cell-box:\\s*var\\(--mptk-${font}\\)`), `${tier} 档内容盒没吃 ${font}`)
    const cell = px(font) + px(pad) * 2
    assert.ok(cell < root, `${tier} 档格子 ${String(cell)}px 超出根高 ${String(root)}px`)
    cells.push(cell)
  }
  assert.deepEqual(cells, [...cells].sort((a, b) => a - b), '格子必须随档递增')
  assert.equal(new Set(cells).size, cells.length, '五档格子不许一样大，否则档位没区分')
})

test('最小两档的图标比内容盒小一号，格子不跟着缩', () => {
  const css = read('../dist/switch/style/index.css')
  for (const tier of ['xs', 'sm']) {
    const rule = new RegExp(`\\.mptk-switch--block\\.mptk-switch--${tier}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(rule, `缺 ${tier} 档覆盖`)
    assert.match(rule[1], /--mptk-switch-cell-box:\s*var\(--mptk-font-xs\)/, `${tier} 内容盒取 font-xs`)
    assert.match(
      rule[1],
      /--mptk-switch-cell-content:\s*calc\(var\(--mptk-switch-cell-box\) - 4px\)/,
      `${tier} 字符字号要比内容盒小 4px（750 稿），且写成差值（宿主改 token 时跟着走）`,
    )
  }
  const tokens = read('../dist/theme/light.css')
  const px = (name) => Number(new RegExp(`--mptk-${name}:\\s*(\\d+)px`).exec(tokens)[1])
  const box = px('font-xs')
  const pad = px('space-1')
  const content = box - 4
  assert.ok(content < box, '缩号后字符必须真的更小')
  assert.ok(box + pad * 2 > content + pad * 2, '格子由内容盒撑住：缩字号只缩内容，格子高度不变')
  for (const tier of ['md', 'xl']) {
    const rule = new RegExp(`\\.mptk-switch--block\\.mptk-switch--${tier}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(rule, `缺 ${tier} 档规则`)
    assert.doesNotMatch(rule[1], /--mptk-switch-cell-content:/, `${tier} 档不许单独缩字符，字符字号默认跟随内容盒`)
  }
  const lg = /\.mptk-switch--block\s*\{([^}]*)\}/.exec(css)
  assert.ok(lg, '缺 lg 档规则')
  assert.match(
    lg[1],
    /--mptk-switch-cell-content:\s*var\(--mptk-switch-cell-box\)/,
    '默认档字符字号必须等于内容盒，别处不许再发明字号',
  )
})

test('方形开关圆角落到最小档，轨道、遮罩、滑块三处一致', () => {
  const css = read('../dist/switch/style/index.css')
  const track = /\.mptk-switch--block \.mptk-switch__track\s*\{([^}]*)\}/.exec(css)
  assert.ok(track, '缺方形轨道规则')
  assert.match(track[1], /border-radius:\s*var\(--mptk-radius-xs\)/, '方形轨道取最小档 xs')
  assert.doesNotMatch(track[1], /--mptk-radius-(sm|md|lg|xl)/, '方形轨道不许回到更大档')
  const veil = /\.mptk-switch--block \.mptk-switch__veil\s*\{([^}]*)\}/.exec(css)
  assert.ok(veil, '缺方形遮罩规则')
  assert.match(veil[1], /border-radius:\s*var\(--mptk-radius-xs\)/, '遮罩圆角必须跟轨道一致')
  const thumb = /\.mptk-switch--block \.mptk-switch__thumb\s*\{([^}]*)\}/.exec(css)
  assert.ok(thumb, '缺方形滑块规则')
  assert.match(thumb[1], /border-radius:\s*var\(--mptk-radius-xs\)/, '滑块内角同取 xs')
})

test('圆形开关的图标进滑块，字号按轨道高走', () => {
  const js = read('../dist/switch/Switch.js')
  assert.match(js, /mptk-switch__icon/, '圆形形态要有滑块内图标容器')
  assert.match(js, /shape === 'round'/, '图标只进圆形形态，方形走两侧')
  const css = read('../dist/switch/style/index.css')
  const icon = /\.mptk-switch__icon\s*\{([^}]*)\}/.exec(css)
  assert.ok(icon, '缺滑块内图标样式')
  assert.match(icon[1], /font-size:\s*calc\(var\(--mptk-switch-track-h\)/, '图标字号按轨道高比例走')
})

test('压在白滑块上的内容恒取深色，轨道侧按底色取对比色', () => {
  const css = read('../dist/switch/style/index.css')
  const cssClean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const rule = (selector) => {
    const hit = new RegExp(`(?:^|[;{}])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(cssClean)
    assert.ok(hit, `缺规则 ${selector}`)
    return hit[1]
  }
  assert.match(rule('.mptk-switch__side--off'), /color:\s*var\(--mptk-control-thumb-fg\)/, '关态左半压在滑块上，取深色')
  assert.match(rule('.mptk-switch.mptk-switch--on .mptk-switch__side--on'), /color:\s*var\(--mptk-control-thumb-fg\)/, '开态右半压在滑块上，取深色')
  assert.match(rule('.mptk-switch__side--on'), /color:\s*var\(--mptk-fg\)/, '关态右半在 track 灰上，取前景色')
  assert.match(rule('.mptk-switch.mptk-switch--on .mptk-switch__side--off'), /color:\s*var\(--mptk-control-on\)/, '开态左半在主色上，取反白')
  assert.match(rule('.mptk-switch--keep-color .mptk-switch__side--on'), /color:\s*var\(--mptk-control-on\)/, '不变色关态右半也在主色上')
  assert.match(rule('.mptk-switch__icon'), /color:\s*var\(--mptk-control-thumb-fg\)/, '滑块内图标取深色')
  assert.doesNotMatch(css, /var\(--mptk-fg-3\)/, '滑块 / 轨道上的内容不许再用 fg-3 这种低对比前景')
  assert.doesNotMatch(
    css,
    /(?:^|[;{}])\.mptk-switch--on \.mptk-switch__side--on\s*\{/,
    '开态必须用 3 类选择器：2 类会和 keepColor 同特异性，靠顺序决定谁赢（曾经把白滑块上的图标刷成白色）',
  )
})

test('滑块明暗同取白，滑块上的内容明暗同取深色', () => {
  for (const mode of ['light', 'dark', 'auto']) {
    const css = read(`../dist/theme/${mode}.css`)
    assert.match(css, /--mptk-control-thumb:\s*#fff/, `${mode} 的滑块必须是白`)
    assert.match(css, /--mptk-control-thumb-fg:\s*#1f2328/, `${mode} 缺滑块前景深色`)
  }
})

test('不变色模式：底色恒为主色、内衬不收缩，只有滑块移动', () => {
  const css = read('../dist/switch/style/index.css')
  const track = /\.mptk-switch\.mptk-switch--keep-color \.mptk-switch__track\s*\{([^}]*)\}/.exec(css)
  assert.ok(track, '缺 keep-color 轨道规则')
  assert.match(track[1], /background-color:\s*var\(--mptk-control-active\)/, '不变色时底色恒为主色')
  const veil = /\.mptk-switch\.mptk-switch--keep-color \.mptk-switch__veil\s*\{([^}]*)\}/.exec(css)
  assert.ok(veil, '缺 keep-color 内衬规则')
  assert.match(resolveCssVars(veil[1]), /transform:\s*scale\(0\)/, '不变色时内衬始终收起')
  assert.match(
    css,
    /\.mptk-switch\.mptk-switch--keep-color \.mptk-switch__track/,
    'keep-color 轨道规则必须用 3 类特异性，不许靠声明顺序压过基础规则',
  )
  assert.match(
    css,
    /\.mptk-switch\.mptk-switch--keep-color \.mptk-switch__veil/,
    'keep-color 内衬规则必须用 3 类特异性',
  )
  const js = read('../dist/switch/Switch.js')
  assert.match(js, /mptk-switch--keep-color/, '组件必须挂 keep-color 类名')
  assert.match(js, /on \|\| keepColor/, '不变色模式下自定义色值要一直挂着')
  assert.match(read('../dist/switch/Switch.d.ts'), /keepColor/, 'd.ts 缺 keepColor')
})

test('异步示例不许先改值再返回 Promise，否则就是"点过去再 loading"', () => {
  for (const file of ['../demo/src/pages/form/index.tsx', '../demo/src/pages/segmented/index.tsx']) {
    const page = read(file)
    assert.doesNotMatch(page, /return wait\(/, `${file} 在 onChange 里先改值再返回 Promise`)
    assert.match(page, /wait\((true|false)\)\.then\(/, `${file} 必须等成功后再由 then 改值`)
  }
})

test('切换是内衬往回收，轨道底色自己随状态变，不靠遮罩盖错的底色', () => {
  const css = read('../dist/switch/style/index.css')

  for (const shape of ['round', 'block']) {
    const off = new RegExp(`\\.mptk-switch--${shape} \\.mptk-switch__track\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(off, `缺 ${shape} 轨道规则`)
    assert.match(off[1], /background-color:\s*var\(--mptk-control-track\)/, `${shape} 关态轨道必须是 track 灰`)
    const on = new RegExp(`\\.mptk-switch--${shape}\\.mptk-switch--on \\.mptk-switch__track\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(on, `缺 ${shape} 轨道选中态规则`)
    assert.match(on[1], /background-color:\s*var\(--mptk-control-active\)/, `${shape} 选中态轨道才是主色`)
    assert.doesNotMatch(on[1], /transition/, '底色不做过场：切换瞬间被内衬盖着，露不出突变')
  }

  const veil = /\.mptk-switch__veil\s*\{([^}]*)\}/.exec(css)
  assert.ok(veil, '缺关态内衬规则')
  const settledVeil = resolveCssVars(veil[1])
  assert.match(settledVeil, /top:\s*4px/, '内衬要比轨道内缩 4px（750 稿），圆角处露出的是轨道自己的颜色')
  assert.match(settledVeil, /left:\s*4px/)
  // 宽高 = 轨道满幅减去左右（上下）两道内缩；小程序不保证 calc 乘法，只能连续相减。
  const inset = tokensOf()['--mptk-c-switch-inset']
  const inner = `calc(100% - ${inset} - ${inset})`
  const innerEsc = inner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  assert.match(settledVeil, new RegExp(`width:\\s*${innerEsc}`), `内衬宽度必须是 ${inner}，实得 ${settledVeil}`)
  assert.match(settledVeil, new RegExp(`height:\\s*${innerEsc}`), `内衬高度必须是 ${inner}`)
  assert.match(veil[1], /background-color:\s*var\(--mptk-surface-base\)/, '内衬取页面底色，不取轨道色')
  assert.match(settledVeil, /transform:\s*scale\(1\)/)
  assert.match(veil[1], /transition-property:\s*transform/, '内衬的过渡只做缩放')
  assert.doesNotMatch(
    veil[1],
    /(right|bottom):/,
    '别用四条边定位：构建会把它们合并成 inset，Skyline 不认，内衬塌成 0×0 就没动画了',
  )
  assert.match(resolveCssVars(css), /\.mptk-switch--on \.mptk-switch__veil\s*\{[^}]*transform:\s*scale\(0\)/, '选中时内衬收缩到 0')
  assert.match(read('../dist/switch/Switch.js'), /mptk-switch__veil/, '组件必须渲染内衬节点')
})

test('内置色 / 已知色变量走类名、具体色值走内联，未知变量显式拒绝', () => {
  assert.deepEqual(resolveControlColor('mptk-switch'), { className: '', inlineColor: undefined })
  for (const name of CONTROL_COLORS) {
    assert.deepEqual(
      resolveControlColor('mptk-seg', name),
      { className: `mptk-seg--${name}`, inlineColor: undefined },
      `内置色 ${name} 必须走类名`,
    )
  }
  for (const variable of ['--mptk-control-orange', '--mptk-business', '--mptk-blue']) {
    const name = variable === '--mptk-control-orange' ? 'orange' : variable === '--mptk-business' ? 'blue' : 'blue'
    assert.deepEqual(
      resolveControlColor('mptk-switch', `var(${variable})`),
      { className: `mptk-switch--${name}`, inlineColor: undefined },
      `已知变量 ${variable} 必须映射内置色并拿到配对字色`,
    )
  }
  assert.deepEqual(resolveControlColor('mptk-switch', '#8b5cf6'), {
    className: '', inlineColor: '#8b5cf6',
  })
  assert.deepEqual(resolveControlColor('mptk-seg', 'rgb(1, 2, 3)'), {
    className: '', inlineColor: 'rgb(1, 2, 3)',
  })
  assert.throws(() => resolveControlColor('mptk-switch', 'var(--brand)'), /未登记的 CSS 变量色/)
  assert.throws(() => resolveControlColor('mptk-seg', 'tomato'), /具体色值/)
  for (const [dir, file] of [['switch', 'Switch.js'], ['segmented', 'Segmented.js']]) {
    const js = read(`../dist/${dir}/${file}`)
    assert.match(js, /inlineColor/, `${dir} 必须消费解析后的色值`)
    assert.match(js, /backgroundColor/, `${dir} 必须把自定义色值显式写到元素上`)
  }
})

test('Button 已知色变量映射语义色档，未知变量在 props 边界拒绝', () => {
  for (const [variable, type] of [
    ['--mptk-business', 'primary'],
    ['--mptk-success', 'success'],
    ['--mptk-warning', 'warning'],
    ['--mptk-danger', 'danger'],
    ['--mptk-control-orange', 'warning'],
    ['--mptk-red', 'danger'],
  ]) {
    assert.equal(resolveButtonTypeOverride(`var(${variable})`), type, `${variable} 必须映射 ${type}`)
    assert.equal(resolveButtonColor('solid', `var(${variable})`), undefined, '已知变量不吃行内派生值')
  }
  assert.equal(resolveButtonTypeOverride('#3b5bdb'), undefined, '具体色值不映射语义色档')
  assert.throws(() => resolveButtonColor('solid', 'var(--brand)'), /未登记的 CSS 变量色/)
})

test('两个组件各自独立：出口、样式齐全，互不引用也不内联对方样式', () => {
  for (const dir of ['switch', 'segmented']) {
    for (const name of ['index.js', 'index.cjs', 'index.d.ts']) {
      assert.ok(exists(`../dist/${dir}/${name}`), `${dir} 组件级出口缺 ${name}`)
    }
    assert.ok(exists(`../dist/${dir}/style/index.css`), `${dir} 组件级样式出口缺失`)
  }
  const switchJs = read('../dist/switch/Switch.js')
  const segmentedJs = read('../dist/segmented/Segmented.js')
  assert.doesNotMatch(switchJs, /Segmented|mptk-seg/, 'Switch 不得引用 Segmented')
  assert.doesNotMatch(segmentedJs, /Switch|mptk-switch/, 'Segmented 不得引用 Switch')
  assert.doesNotMatch(read('../src/switch/style/index.scss'), /@use.*segmented/)
  assert.doesNotMatch(read('../src/segmented/style/index.scss'), /@use.*switch/)
  const switchCss = read('../dist/switch/style/index.css')
  const segmentedCss = read('../dist/segmented/style/index.css')
  assert.match(switchCss, /mptk-switch/, 'Switch 出口要连同自己的样式')
  assert.match(segmentedCss, /mptk-seg/, 'Segmented 出口要连同自己的样式')
})

test('异步切换：点了先转圈、位置不动，成功后由宿主把新值传回来', () => {
  const hook = read('../dist/hooks/use-async-change.js')
  assert.match(hook, /setBusy\(true\)/, '发起时立刻进等待态')
  assert.doesNotMatch(hook, /pending/, '不再预拨到新值')
  for (const file of ['../dist/switch/Switch.js', '../dist/segmented/Segmented.js']) {
    const js = read(file)
    assert.doesNotMatch(js, /pending|displayValue|settleChange/, `${file} 还在用临时的显示值`)
    assert.match(js, /busy/, `${file} 没接等待态`)
  }
  assert.equal(exists('../dist/hooks/change-state.js'), false, 'change-state 状态机应已删除')
})

test('组件契约类型在宿主真类型环境下可作为 JSX 使用', () => {
  const switchDecl = read('../dist/switch/Switch.d.ts')
  for (const name of ['SwitchProps', 'SwitchSize', 'SwitchShape', 'onFailed', 'onChange', 'color', 'ControlColor']) {
    assert.ok(switchDecl.includes(name), `Switch.d.ts 缺 ${name}`)
  }
  const segmentedDecl = read('../dist/segmented/Segmented.d.ts')
  for (const name of [
    'SegmentedProps',
    'SegmentedItem',
    'SegmentedIndicator',
    'SegmentedIndicatorConfig',
    'SegmentedIndicatorProp',
    'SegmentedThumbIndicator',
    'SegmentedLineIndicator',
    'SegmentedLineWidth',
    'SegmentedLineAnchor',
    'SegmentedLineRadius',
    'SegmentedFontSize',
    'SegmentedAlign',
    'SegmentedAutoScroll',
    'SegmentedAutoScrollConfig',
    'SegmentedAutoScrollProp',
    'SegmentedScrollMargin',
    'SegmentedScrollMarginValue',
    'count',
    'description',
    'color',
    'ControlColor',
    'itemPadding',
    'itemMinWidth',
    'style',
  ]) {
    assert.ok(segmentedDecl.includes(name), `Segmented.d.ts 缺 ${name}`)
  }
})

test('Segmented 判别联合 indicator 与通用文字/间距/滚动对齐能力：样式契约与 Skyline 安全边界', () => {
  const css = read('../dist/segmented/style/index.css')
  const segRoot = /\.mptk-seg\s*\{([^}]*)\}/.exec(css)
  assert.ok(segRoot, '缺 .mptk-seg 根规则')
  for (const token of [
    '--mptk-seg-line-inset:',
    '--mptk-seg-line-h:',
    '--mptk-seg-line-gap: 0px',
    '--mptk-seg-line-radius:',
    '--mptk-seg-font-size:',
    '--mptk-seg-line-height:',
    '--mptk-seg-item-pad:',
    '--mptk-seg-item-min:',
  ]) {
    assert.ok(segRoot[1].includes(token), `Segmented 根规则缺槽位 ${token}`)
  }
  assert.doesNotMatch(css, /var\(--mptk-[^,)]+,/, 'Segmented 样式禁止带 fallback 的 var()（Skyline 会整条丢弃）')
  assert.match(
    /\.mptk-seg--xs\s*\{([^}]*)\}/.exec(css)?.[1] ?? '',
    /--mptk-seg-font-size:\s*var\(--mptk-font-xs\)/,
    'xs 档应通过局部槽位收紧字号，避免后代选择器死锁消费端配置',
  )
  assert.doesNotMatch(css, /\.mptk-seg--xs \.mptk-seg__item\s*\{/, 'xs 档不应再用高优先级后代规则写死字号')
  assert.match(
    /\.mptk-seg--line\s*\{([^}]*)\}/.exec(css)?.[1] ?? '',
    /overflow:\s*visible/,
    'line 形态根容器应允许纵向不裁切，避免 text 锚点 + gap 裁线',
  )
  assert.match(
    /\.mptk-seg--scroll \.mptk-seg__track\s*\{([^}]*)\}/.exec(css)?.[1] ?? '',
    /min-width:\s*100%/,
    'scroll 档轨道至少撑满可视区，未溢出时才能按 align 对齐',
  )
  assert.match(
    css,
    /\.mptk-seg--scroll\.mptk-seg--align-end \.mptk-seg__item--first[\s\S]{0,120}margin-left:\s*auto/,
    'align-end 须用首段 margin-left: auto，溢出时不裁掉左侧段',
  )
  assert.match(
    css,
    /\.mptk-seg--scroll\.mptk-seg--align-center \.mptk-seg__item--last[\s\S]{0,120}margin-right:\s*auto/,
    'align-center 须用首尾段 auto 外边距，溢出时两端都可滑到',
  )
  assert.match(
    /\.mptk-seg__line\s*\{([^}]*)\}/.exec(css)?.[1] ?? '',
    /height:\s*var\(--mptk-seg-line-h\)/,
    'sliding 下划线高度须读 --mptk-seg-line-h',
  )
  assert.match(
    /\.mptk-seg__self-line\s*\{([^}]*)\}/.exec(css)?.[1] ?? '',
    /border-radius:\s*var\(--mptk-seg-line-radius\)/,
    'static 兜底下划线圆角须读 --mptk-seg-line-radius',
  )
  const src = read('../src/segmented/Segmented.tsx')
  assert.match(src, /query\.select\(`#\$\{uid\}-t\$\{String\(index\)\}`\)/, '贴合/锚定文字时须按独立 id 测量文字盒')
  assert.match(src, /INTERNAL_COLOR_VARS/, '透传 style 须保护内部明暗配色变量')
})

test('Tag 高度吃同一套刻度：3xs / xxs / xs / sm / md 逐档等于 token', () => {
  const css = read('../dist/tag/style/index.css')
  const root = /\.mptk-tag\s*\{([^}]*)\}/.exec(css)
  assert.ok(root, '缺 .mptk-tag 根规则')
  assert.match(root[1], /--mptk-c-tag-h:\s*var\(--mptk-control-h-xs\)/, '标签默认档必须是 xs（24）')
  assert.match(root[1], /min-height:\s*var\(--mptk-c-tag-h\)/, '高度统一从 --mptk-c-tag-h 出，别再各处直接引刻度')
  assert.match(root[1], /line-height:\s*1/, '靠 min-height 定高，行高必须压平')
  assert.doesNotMatch(root[1], /padding-(top|bottom)/, '标签高度不许由上下内边距叠加')
  /* 16px 档的字必须再降一档，否则 12px 的字在 16px 里顶满上下。 */
  assert.match(
    /\.mptk-tag--3xs\s*\{([^}]*)\}/.exec(css)?.[1] ?? '',
    /font-size:\s*var\(--mptk-font-3xs\)/,
    '3xs 档要用 font-3xs（10px）',
  )
  for (const tier of ['3xs', 'xxs', 'sm', 'md']) {
    const rule = new RegExp(`\\.mptk-tag--${tier}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(rule, `缺 .mptk-tag--${tier}`)
    assert.match(
      rule[1],
      new RegExp(`--mptk-c-tag-h:\\s*var\\(--mptk-control-h-${tier}\\)`),
      `${tier} 档没吃对应刻度 token`,
    )
    assert.match(rule[1], /min-height:\s*var\(--mptk-c-tag-h\)/, `${tier} 档高度要跟着 --mptk-c-tag-h 走`)
  }
})

test('Tag 圆角档与全库同名同值，mark 接管四角', () => {
  const css = read('../dist/tag/style/index.css')
  for (const tier of ['xs', 'sm', 'md', 'lg', 'xl', 'pill']) {
    assert.match(
      css,
      new RegExp(`\\.mptk-tag--radius-${tier}\\s*\\{[^}]*border-radius:\\s*var\\(--mptk-radius-${tier}\\)`),
      `${tier} 档没吃同名圆角 token`,
    )
  }
  const mark = /\.mptk-tag--mark\s*\{([^}]*)\}/.exec(css)
  assert.ok(mark, '缺 mark 形态')
  assert.match(mark[1], /border-top-left-radius:\s*var\(--mptk-radius-none\)/, 'mark 左上直角')
  assert.match(mark[1], /border-bottom-left-radius:\s*var\(--mptk-radius-none\)/, 'mark 左下直角')
  assert.match(mark[1], /border-top-right-radius:\s*var\(--mptk-radius-pill\)/, 'mark 右上半圆')
  assert.match(mark[1], /border-bottom-right-radius:\s*var\(--mptk-radius-pill\)/, 'mark 右下半圆')
  assert.doesNotMatch(css, /border-radius:\s*50%/, '不许用 50% 画半圆')
  assert.match(read('../dist/tag/Tag.js'), /mptk-tag--radius-/, 'Tag 要把 radius 翻成类名')
  assert.match(read('../dist/tag/Tag.d.ts'), /TagRadius/, 'd.ts 缺 TagRadius')
})

test('半圆端按半径退让左右留白：弧端取高度一半，直角侧不动，纯图标正方形不参与', () => {
  const css = read('../dist/tag/style/index.css')
  const pill = /\.mptk-tag--radius-pill:not\([^{]*\)\s*\{([^}]*)\}/.exec(css)
  assert.ok(pill, 'pill 形态缺弧端留白规则')
  assert.match(pill[1], /padding-right:\s*calc\(var\(--mptk-c-tag-h\)\s*\/\s*2\)/, 'pill 右端是半圆，要按半径退让')
  assert.match(pill[1], /padding-left:\s*calc\(var\(--mptk-c-tag-h\)\s*\/\s*2\)/, 'pill 左端是半圆，要按半径退让')
  assert.match(pill[0], /:not\(\.mptk-tag--icon-only\)/, '纯图标标签是正方形，不能被弧端留白撑宽')
  assert.match(pill[0], /:not\(\.mptk-tag--mark\)/, 'mark 只有右端是弧，左端不能按半径退让')

  const mark = /\.mptk-tag--mark:not\([^{]*\)\s*\{([^}]*)\}/.exec(css)
  assert.ok(mark, 'mark 形态缺弧端留白规则')
  assert.match(mark[1], /padding-right:\s*calc\(var\(--mptk-c-tag-h\)\s*\/\s*2\)/, 'mark 右端是半圆，要按半径退让')
  assert.doesNotMatch(mark[1], /padding-left/, 'mark 左侧是直角，留白仍归档位自己定')

  const sizes = /\{[^}]*--mptk-c-tag-h:\s*(var\(--mptk-control-h-[\w-]+\))[^}]*\}/.exec(css)
  assert.ok(sizes, '档位类要把自己的高度写进 --mptk-c-tag-h，弧端留白才能跟着档位走')
})

test('默认标签实心：深灰底 + 按底色派生的字，与页面底色分得开', () => {
  const css = read('../dist/tag/style/index.css')
  const root = /\.mptk-tag\s*\{([^}]*)\}/.exec(css)
  assert.ok(root, '缺 .mptk-tag 根规则')
  assert.match(root[1], /background-color:\s*var\(--mptk-c-tag-bg\)/, '默认底色必须走语义变量，不能硬引灰阶')
  assert.match(root[1], /color:\s*var\(--mptk-c-tag-fg\)/, '实心底上的字必须走 tag-fg，不能跟着全局 --mptk-fg 走')
  assert.doesNotMatch(root[1], /color:\s*var\(--mptk-fg\)/, '根规则的文字色不许是全局正文色，深底上会变成深底黑字')
  const light = read('../dist/theme/light.css')
  const dark = read('../dist/theme/dark.css')
  assert.match(light, /--mptk-c-tag-bg:\s*#6f7682/i, '明色实心底要深到能撑白字（4.58:1）')
  assert.match(dark, /--mptk-c-tag-bg:\s*#626a75/i, '暗色实心底取灰 6，白字 5.47:1')
  /* tag-fg 是构建期按 tag-bg 对比度派生的结果：CSS 算不了对比度，产物里必须是字面量。 */
  assert.match(light, /--mptk-c-tag-fg:\s*#ffffff/i, '明色深灰底要配白字')
  assert.match(dark, /--mptk-c-tag-fg:\s*#ffffff/i, '暗色灰底要配白字')
  for (const [mode, css] of [['明色', light], ['暗色', dark]]) {
    assert.doesNotMatch(css, /--mptk-c-tag-fg:\s*var\(/i, `${mode} tag-fg 必须已派生为字面量，不能留 var() 让运行时算`)
  }
})

test('Tag 三种底色形态：soft 的边比底深，底色取语义浅色档', () => {
  const css = read('../dist/tag/style/index.css')
  const soft = /\.mptk-tag--soft\s*\{([^}]*)\}/.exec(css)
  assert.ok(soft, '缺 soft 形态')
  assert.match(soft[1], /background-color:\s*var\(--mptk-default-soft\)/, 'soft 默认浅底')
  assert.match(soft[1], /border:\s*var\(--mptk-c-border-w\) solid var\(--mptk-border-opaque\)/, 'soft 需要有描边，且用不透明描边色')
  assert.doesNotMatch(soft[1], /color:\s*var\(--mptk-c-tag-fg\)/, 'soft 是浅底，反白字用不上，必须沿用正文色')
  for (const tone of ['primary', 'success', 'warning', 'danger']) {
    const rule = new RegExp(`\\.mptk-tag--soft\\.mptk-tag--${tone}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(rule, `缺 soft ${tone}`)
    const token = tone === 'primary' ? 'business' : tone
    assert.match(rule[1], new RegExp(`background-color:\\s*var\\(--mptk-${token}-soft\\)`), `${tone} 浅底取语义浅色档`)
    assert.match(rule[1], new RegExp(`border-color:\\s*var\\(--mptk-${token}\\)`), `${tone} 描边取语义色本身`)
    assert.match(rule[1], new RegExp(`color:\\s*var\\(--mptk-${token}\\)`), `${tone} 文字取语义色本身`)
  }
  assert.match(css, /\.mptk-tag--outline\s*\{[^}]*border:\s*var\(--mptk-c-border-w\) solid var\(--mptk-border\)/, 'outline 需要常规描边')
  assert.doesNotMatch(css, /\.mptk-tag\s*\{[^}]*border:/, 'solid 默认不占描边，否则实心块看着小一圈')
  assert.match(read('../dist/tag/Tag.d.ts'), /TagVariant/, 'd.ts 缺 TagVariant')
})

test('Tag 纯图标必然是正方形：宽高都锁成档位高度、不加左右内边距', () => {
  const css = read('../dist/tag/style/index.css')
  const base = /\.mptk-tag--icon-only\s*\{([^}]*)\}/.exec(css)
  assert.ok(base, '缺 icon-only 规则')
  assert.match(base[1], /width:\s*var\(--mptk-control-h-xs\)/, '默认档宽度等于档位高度')
  assert.match(base[1], /height:\s*var\(--mptk-control-h-xs\)/, '默认档高度等于档位高度')
  assert.match(base[1], /padding-(right|left):\s*0/, '纯图标不加左右内边距')
  assert.match(base[1], /flex:\s*none/, '挡住父容器 stretch')
  for (const tier of ['3xs', 'xxs', 'sm', 'md']) {
    const rule = new RegExp(`\\.mptk-tag--icon-only\\.mptk-tag--${tier}\\s*\\{([^}]*)\\}`).exec(css)
    assert.ok(rule, `缺 icon-only ${tier}`)
    assert.match(rule[1], new RegExp(`width:\\s*var\\(--mptk-control-h-${tier}\\)`), `${tier} 宽不等于档位高度`)
    assert.match(rule[1], new RegExp(`height:\\s*var\\(--mptk-control-h-${tier}\\)`), `${tier} 高不等于档位高度`)
  }
  const js = read('../dist/tag/Tag.js')
  assert.match(js, /mptk-tag--icon-only/, 'Tag 要按「无文字 + 有图标」自动转纯图标')
})

test('档名与物理高度一一对应：可点控件不开放 xxs，标签不开放 lg / xl', () => {
  for (const file of [
    '../dist/button/Button.d.ts',
    '../dist/switch/Switch.d.ts',
    '../dist/segmented/Segmented.d.ts',
  ]) {
    const size = /Size = ([^\n]+)/.exec(read(file))?.[1] ?? ''
    assert.doesNotMatch(size, /'(3xs|xxs)'/, `${file} 不许开放 3xs / xxs：低于最小可点目标`)
  }
  const tagSize = /TagSize = ([^\n]+)/.exec(read('../dist/tag/Tag.d.ts'))?.[1] ?? ''
  for (const tier of ['3xs', 'xxs', 'xs', 'sm', 'md']) {
    assert.match(tagSize, new RegExp(`'${tier}'`), `Tag 缺 ${tier} 档`)
  }
  for (const tier of ['lg', 'xl']) {
    assert.doesNotMatch(tagSize, new RegExp(`'${tier}'`), `Tag 不该开放 ${tier}：标签没这么大场景`)
  }
})

test('Button 四轴：形态档只填局部变量，纯图标锁成正方形，转圈跟随字色', () => {
  const css = read('../dist/button/style/index.css')
  for (const tone of ['default', 'primary', 'success', 'warning', 'danger']) {
    for (const variant of ['soft', 'outline', 'ghost']) {
      const rule = new RegExp(`\\.mptk-btn--${tone}\\.mptk-btn--${variant}\\s*\\{([^}]*)\\}`).exec(css)
      assert.ok(rule, `缺 ${tone} × ${variant} 形态档`)
      assert.match(rule[1], /--mptk-btn-(bg|fg|border):/, `${tone} × ${variant} 没落到局部变量`)
    }
  }
  assert.match(css, /\.mptk-btn--icon-only\s*\{[^}]*width:\s*var\(--mptk-btn-h\)/, '纯图标宽必须锁成同档高度')
  assert.match(css, /\.mptk-btn--spin-circle \.mptk-btn__label\s*\{[^}]*visibility:\s*hidden/, 'circle 模式靠隐形文字占位')
  assert.match(
    css,
    /\.mptk-btn__spinner\s*\{[^}]*--mptk-c-spinner-active:\s*var\(--mptk-btn-fg\)/,
    '转圈要取按钮字色，且不能停在 currentColor 关键字上（Skyline 下 conic-gradient 画不出它）',
  )
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, 'Button 不许硬编码颜色')
  const js = read('../dist/button/Button.js')
  assert.match(js, /loadingMode/, 'Button 要接 loadingMode')
  assert.match(js, /mptk-btn--icon-only/, 'Button 要按「无文字 + 有图标」自动转纯图标')
  assert.match(read('../dist/button/Button.d.ts'), /ButtonLoadingMode/, 'd.ts 缺 ButtonLoadingMode')
})

test('Button 品牌色派生：返回明暗两组 CSS 变量，不再写死行内颜色', () => {
  const solid = resolveButtonColor('solid', '#3b5bdb')
  assert.equal(solid['--mptk-btn-custom-bg-light'], '#3b5bdb')
  assert.equal(solid['--mptk-btn-custom-bg-dark'], '#3b5bdb')
  assert.equal(solid['--mptk-btn-custom-fg-light'], solid['--mptk-btn-custom-fg-dark'], '实心底字色主题无关')
  assert.equal('backgroundColor' in solid, false, '不能再写 backgroundColor，否则 .mptk-dark 盖不掉')
  assert.equal('color' in solid, false)
  assert.equal('borderColor' in solid, false)

  const soft = resolveButtonColor('soft', 'rgb(124, 58, 237)')
  assert.notEqual(soft['--mptk-btn-custom-bg-light'], soft['--mptk-btn-custom-bg-dark'], 'soft 明暗两套底色必须不同')
  assert.match(soft['--mptk-btn-custom-bg-light'], /^#[0-9a-f]{6}$/, '输出必须是不透明 hex，绕开 WXSS 的 rgba(var())')
  assert.match(soft['--mptk-btn-custom-bg-dark'], /^#[0-9a-f]{6}$/)

  assert.throws(() => resolveButtonColor('soft', 'var(--brand)'), /未登记的 CSS 变量色/,
    '未知变量不能静默回退，更不能写 var(--mptk-btn-bg) 兜底形成自引用环')
  assert.equal(resolveButtonColor('solid', undefined), undefined, '不传色值就该交给档位类')
})

test('品牌色派生：极深蓝 / 极亮黄在明暗下文字对比度都达 WCAG AA', () => {
  const surfaceLight = channelsOf(DEFAULT_BUTTON_COLOR_POLICY.surfaceLight)
  const surfaceDark = channelsOf(DEFAULT_BUTTON_COLOR_POLICY.surfaceDark)
  for (const color of ['#0a1f5c', '#f5c518', '#3b5bdb', '#9333ea', 'rgb(10, 31, 92)']) {
    const roles = deriveButtonRoles(color, DEFAULT_BUTTON_COLOR_POLICY)
    assert.ok(roles, `${color} 应能派生`)
    for (const mode of ['light', 'dark']) {
      const soft = roles.soft[mode]
      const fg = channelsOf(soft.fg)
      const bg = channelsOf(soft.bg)
      assert.ok(fg && bg)
      const ratio = contrastRatio(fg, bg)
      assert.ok(
        ratio >= DEFAULT_BUTTON_COLOR_POLICY.minTextContrast,
        `${color} 的 soft ${mode} 字/底对比度 ${ratio.toFixed(2)}:1 低于 4.5:1`,
      )
      const surface = mode === 'light' ? surfaceLight : surfaceDark
      const border = channelsOf(soft.border)
      assert.ok(border && surface)
      assert.ok(
        contrastRatio(border, surface) >= DEFAULT_BUTTON_COLOR_POLICY.minNonTextContrast,
        `${color} 的 soft ${mode} 边框/页面底对比度不足 3:1`,
      )
      const solid = roles.solid[mode]
      const solidFg = channelsOf(solid.fg)
      const solidBg = channelsOf(solid.bg)
      assert.ok(solidFg && solidBg)
      assert.ok(
        contrastRatio(solidFg, solidBg) >= DEFAULT_BUTTON_COLOR_POLICY.minTextContrast,
        `${color} 的 solid ${mode} 字/底对比度不足 4.5:1`,
      )
    }
  }
})

test('channelsOf 接受配置校验放行的 rgb(x y z / a) 斜杠 alpha 写法', () => {
  assert.deepEqual(channelsOf('rgb(10 31 92 / 0.5)'), [10, 31, 92])
  assert.deepEqual(channelsOf('rgb(10, 31, 92, 0.5)'), [10, 31, 92])
})

test('rgba 带 alpha 先合成到页面底，再按合成色选字色，明暗分档', () => {
  const roles = deriveButtonRoles('rgba(0, 0, 0, 0.2)')
  assert.ok(roles, 'rgba 应能完整派生')
  assert.notEqual(roles.solid.light.bg, roles.solid.dark.bg, '半透明色合成后随页面底分档')
  for (const mode of ['light', 'dark']) {
    const bg = channelsOf(roles.solid[mode].bg)
    const fg = channelsOf(roles.solid[mode].fg)
    assert.ok(bg && fg)
    assert.ok(contrastRatio(bg, fg) >= DEFAULT_BUTTON_COLOR_POLICY.minTextContrast,
      `rgba 合成到 ${mode} 页面底后字/底对比度不足 4.5:1`)
  }
  const style = resolveButtonColor('solid', 'rgba(0, 0, 0, 0.2)')
  assert.equal(style['--mptk-btn-custom-bg-light'], roles.solid.light.bg)
  assert.equal(style['--mptk-btn-custom-bg-dark'], roles.solid.dark.bg)
  assert.throws(
    () => resolveButtonColor('solid', 'rgba(0, 0, 0, 120%)'),
    /具体色值/,
    'alpha 越界在 props 边界拒绝，不静默写成无效颜色',
  )
})

test('品牌色对比度用配置真源页面底，不是硬编码常量', () => {
  assert.equal(DEFAULT_BUTTON_COLOR_POLICY.surfaceLight, DEFAULT_KIT_CONFIG.window.light.bgColor)
  assert.equal(DEFAULT_BUTTON_COLOR_POLICY.surfaceDark, DEFAULT_KIT_CONFIG.window.dark.bgColor)
  const a = deriveButtonRoles('#7c3aed', DEFAULT_BUTTON_COLOR_POLICY).outline.dark
  const b = deriveButtonRoles('#7c3aed', { ...DEFAULT_BUTTON_COLOR_POLICY, surfaceDark: '#ffffff' }).outline.dark
  assert.notEqual(a.fg, b.fg, '把暗色页面底换成纯白，outline 字色必须翻转')
})

test('自定义品牌色：WXSS 层叠必须真的压过档位规则，双向嵌套都切到最内层', () => {
  const css = read('../dist/button/style/index.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = [...css.matchAll(/([^{}]*\.mptk-btn--custom[^{}]*)\{([^}]*)\}/g)]
  const selectors = rules.map((match) => match[1].replace(/\s+/g, ' ').trim())
  const classesOf = (selector) => (selector.match(/\.[A-Za-z_][\w-]*/g) ?? []).length

  // 四块规则：默认明档、暗档、dark 包 light 的明档、light 包 dark 的暗档。
  assert.ok(rules.length >= 4, '自定义色档位规则数量不足')
  for (const selector of selectors) {
    assert.match(selector, /\.mptk-btn\.mptk-btn--custom/, `自定义色选择器特异性不足：${selector}`)
    assert.ok(classesOf(selector) >= 2, `自定义色选择器至少需要两个类：${selector}`)
  }
  const darkSelector = selectors.find((selector) =>
    selector.startsWith('.mptk-dark .mptk-btn.mptk-btn--custom') && !selector.includes('.mptk-light'))
  const lightOverride = selectors.find((selector) => selector.includes('.mptk-light .mptk-btn.mptk-btn--custom'))
  const darkOverride = selectors.find((selector) => selector.includes('.mptk-light .mptk-dark .mptk-btn.mptk-btn--custom'))
  assert.ok(darkSelector, '缺暗色容器切换')
  assert.ok(lightOverride, '缺 dark 包 light 的明档覆盖')
  assert.ok(darkOverride, '缺 light 包 dark 的暗档覆盖')
  const darkToLight = lightOverride.split(',')[0].trim()
  const plainLight = lightOverride.split(',')[1].trim()
  assert.ok(classesOf(darkToLight) > classesOf(darkSelector), 'dark 包 light 的覆盖规则特异性必须更高')
  assert.ok(classesOf(darkOverride) > classesOf(plainLight), 'light 包 dark 必须比普通明档规则高一级')
  assert.match(rules.find((match) => match[1].includes(darkSelector))[2],
    /--mptk-btn-bg:\s*var\(--mptk-btn-custom-bg-dark\)/, '暗色要吃 dark 变量')
  assert.match(rules.find((match) => match[1].includes(darkOverride))[2],
    /--mptk-btn-bg:\s*var\(--mptk-btn-custom-bg-dark\)/, '明色里的暗色容器仍要吃 dark 变量')
  assert.ok(rules.some((match) => match[2].includes('--mptk-btn-bg: var(--mptk-btn-custom-bg-light)')),
    '明色要吃 light 变量')

  const variantIndex = css.indexOf('.mptk-btn--primary.mptk-btn--outline')
  const customIndex = css.indexOf('.mptk-btn.mptk-btn--custom')
  assert.ok(variantIndex >= 0 && customIndex > variantIndex, '同特异性时自定义色规则必须排在档位规则之后')

  const buttonJs = read('../dist/button/Button.js')
  assert.match(buttonJs, /mptk-btn--custom/, '传 color 时要加开关类')
  assert.doesNotMatch(buttonJs, /tintStyle\?\.color/, 'Spinner 不该再吃行内字色')
})

test('关键帧里不许出现 var()：WXSS 编译期固化成静态表，带 var() 的声明会整条丢失', () => {
  for (const file of ['../dist/loading/style/index.css', '../dist/button/style/index.css']) {
    const css = read(file)
    const blocks = []
    const heads = /@keyframes\s+[\w-]+\s*\{/g
    let hit = heads.exec(css)
    while (hit !== null) {
      let depth = 0
      let index = hit.index + hit[0].length - 1
      const start = index
      for (; index < css.length; index += 1) {
        if (css[index] === '{') depth += 1
        else if (css[index] === '}') {
          depth -= 1
          if (depth === 0) break
        }
      }
      blocks.push(css.slice(start, index + 1))
      heads.lastIndex = index
      hit = heads.exec(css)
    }
    assert.ok(blocks.length > 0, `${file} 没找到任何关键帧`)
    for (const block of blocks) {
      assert.doesNotMatch(block, /var\(/, `${file} 的关键帧里出现 var()，动画会在 Skyline 下静默失效`)
    }
  }
})

test('字色只许取字色类键：面 / 底 / 浅底 / 边框一律不得用于 color', () => {
  const roots = fileURLToPath(new URL('../dist', import.meta.url))
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.css')) files.push(full)
    }
  }
  walk(roots)
  assert.ok(files.length > 10, `扫到的样式产物太少（${String(files.length)} 个），遍历本身有问题`)

  // 「面」色的明暗语义相反（surface-1 明是白、暗是 #1f2329），当字色用必错，且只在暗色暴露。
  const forbidden = /^(?:surface-|gray-|border(?:$|-)|.*-bg$|.*-soft$|.*-track$|.*-dim$|.*-divider$)/
  const hits = []
  for (const file of files) {
    const css = readFileSync(file, 'utf8')
    for (const hit of css.matchAll(/(?<![-\w])color:\s*var\(--mptk-([a-z0-9-]+)\)/g)) {
      if (forbidden.test(hit[1])) hits.push(`${file.slice(file.indexOf('dist/'))} → --mptk-${hit[1]}`)
    }
  }
  assert.deepEqual(hits, [], `字色引用了面/底类键：${hits.join('；')}`)
})

test('实心底上的字逐色相取 fg-on-<tone>，不再统一写死白字', () => {
  // 绿 / 橙实心底上的白字只有 2.28 / 2.15:1，按色相派生后各取各的深墨或白，
  // 所以断言的是「每个 tone 都指向自己的键」，不是「都指向同一个 accent 键」。
  const display = read('../dist/tag/style/index.css')
  for (const tone of ['business', 'success', 'warning', 'danger']) {
    assert.match(
      display,
      new RegExp(`color:\\s*var\\(--mptk-fg-on-${tone}\\)`),
      `Tag 的 ${tone} 实心底没取 --mptk-fg-on-${tone}`,
    )
  }
  const actions = read('../dist/button/style/index.css')
  for (const tone of ['business', 'success', 'warning', 'danger']) {
    assert.match(
      actions,
      new RegExp(`--mptk-btn-fg:\\s*var\\(--mptk-fg-on-${tone}\\)`),
      `Button 的 ${tone} 实心底没取 --mptk-fg-on-${tone}`,
    )
  }
  // 默认实心档与彩色实心档同口径：底色够深、字色按底色派生，不再深底黑字。
  assert.match(actions, /\.mptk-btn--default\s*\{[^}]*--mptk-btn-bg:\s*var\(--mptk-neutral-solid\)/, 'Button 默认实心底色没走中性实心底')
  assert.match(actions, /\.mptk-btn--default\s*\{[^}]*--mptk-btn-fg:\s*var\(--mptk-fg-on-neutral-solid\)/, 'Button 默认实心字色没走派生结果')
  for (const mode of ['light', 'dark']) {
    const theme = read(`../dist/theme/${mode}.css`)
    assert.doesNotMatch(theme, /--mptk-fg-on-accent:/, `${mode} 主题还留着没有消费方的 fg-on-accent`)
    assert.match(theme, /--mptk-neutral-solid:\s*#[0-9a-f]{6}/i, `${mode} 缺中性实心底`)
    assert.match(theme, /--mptk-fg-on-neutral-solid:\s*#ffffff/i, `${mode} 中性实心底上的字不是派生出的白字`)
  }
})

test('控件选中态字色跟着色相走：内置色挂 token，自定义色按主题现算', () => {
  const seg = read('../src/segmented/style/index.scss')
  const sw = read('../src/switch/style/index.scss')
  for (const hue of ['blue', 'green', 'orange', 'red']) {
    assert.match(
      seg,
      new RegExp(`\\.mptk-seg--${hue}\\s*\\{[^}]*--mptk-control-on:\\s*var\\(--mptk-control-on-${hue}\\)`),
      `分段器 ${hue} 档没有把选中字色切到 ${hue} 的派生结果`,
    )
    assert.match(
      sw,
      new RegExp(`\\.mptk-switch--${hue}\\s*\\{[^}]*--mptk-control-on:\\s*var\\(--mptk-control-on-${hue}\\)`),
      `开关 ${hue} 档没有把选中字色切到 ${hue} 的派生结果`,
    )
  }
  assert.match(sw, /--mptk-control-on:\s*var\(--mptk-control-on-green\)/, '开关默认绿色主色要配绿色字色')
  const config = read('../kit.config.mjs')
  assert.match(config, /--mptk-control-on":\s*"var\(--mptk-control-on-blue\)"/, '默认控件字色必须跟默认蓝色主色')
  assert.match(read('../src/utils/control-color.ts'), /export function resolveControlInk/, '自定义色缺少按主题现算字色的入口')
  assert.match(read('../src/segmented/Segmented.tsx'), /resolveControlInk\(\s*inlineColor/, '分段器自定义色没接字色派生')
  assert.match(read('../src/switch/Switch.tsx'), /resolveControlInk\(\s*inlineColor/, '开关自定义色没接字色派生')
})

test('源码不写微信端不落地的 aria prop：真假无障碍只留能生效的', () => {
  // Taro 4.3.2 的 weapp view/image 模板只绑定 hover / animation / style / class / src 等固定属性，
  // ariaRole / ariaLabel / ariaChecked 等会停在 vdom props 里，不到 wxml。写了等于没写。
  const srcDir = fileURLToPath(new URL('../src', import.meta.url))
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : /\.tsx?$/.test(entry.name) ? [full] : []
  })
  for (const file of walk(srcDir)) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /\baria(?:Role|Label|Checked|Selected|Hidden|Roledescription|Value\w*|-[\w-]+)\s*=/,
      `${file.slice(srcDir.length + 1)} 有微信端不落地的 aria prop`,
    )
  }
})

test('自定义控件色的字色与构建期同判据：同一色值两条路径结果必须相同', () => {
  const policy = DEFAULT_BUTTON_COLOR_POLICY
  for (const color of ['#3b5bdb', '#22c55e', '#f59e0b', '#ec1313', '#ffffff', '#111827', '#8b5cf6', '#808080']) {
    const expected = buildOnSolidInk(color, {
      ink: policy.inkOnBrightAccent,
      paper: '#ffffff',
      minContrast: policy.minTextContrast,
    })
    assert.equal(runtimeOnSolidInk(color, policy), expected, `${color} 运行时与构建期字色判据不一致`)
    assert.equal(resolveControlInk(color, policy), expected, `${color} 控件自定义色没走同一判据`)
    const bg = channelsOf(color)
    const fg = channelsOf(expected)
    assert.ok(bg && fg)
    assert.ok(
      contrastRatio(bg, fg) >= policy.minTextContrast - 0.01,
      `${color} 落地的字色 ${expected} 对比度不足 ${policy.minTextContrast}:1`,
    )
  }
  // 边界已拒绝未知变量与色名；纯函数本身仍对解析不了的写法返回 undefined，不猜字色。
  assert.throws(() => assertColorValue('var(--brand)'), /未登记的 CSS 变量色/)
  assert.doesNotThrow(() => assertColorValue('var(--mptk-control-orange)'))
  assert.equal(resolveControlInk('var(--brand)', policy), undefined)
  const translucent = 'rgba(0, 0, 0, .2)'
  assert.equal(runtimeOnSolidInk(translucent, policy, 'light'), policy.inkOnBrightAccent, '明档 rgba 合成到浅底后取深墨')
  assert.equal(runtimeOnSolidInk(translucent, policy, 'dark'), '#ffffff', '暗档 rgba 合成到深底后必须取白字')
  assert.equal(resolveControlInk(translucent, policy, 'dark'), '#ffffff', '控件字色必须按当前档位解析')
  const configuredPolicy = buttonColorPolicyFromKitConfig(DEFAULT_KIT_CONFIG)
  assert.equal(configuredPolicy.surfaceLight, DEFAULT_KIT_CONFIG.window.light.bgColor)
  assert.equal(configuredPolicy.surfaceDark, DEFAULT_KIT_CONFIG.window.dark.bgColor)
  const overriddenPolicy = buttonColorPolicyFromKitConfig({
    ...DEFAULT_KIT_CONFIG,
    window: { light: { bgColor: '#111111' }, dark: DEFAULT_KIT_CONFIG.window.dark },
  })
  assert.equal(
    resolveControlInk(translucent, overriddenPolicy, 'light'),
    '#ffffff',
    '宿主把明档页面底改深后，rgba 控件字色必须跟着翻转',
  )
  for (const [relative, rootClass] of [
    ['../src/switch/Switch.tsx', 'mptk-switch'],
    ['../src/segmented/Segmented.tsx', 'mptk-seg'],
  ]) {
    const source = read(relative)
    assert.doesNotMatch(source, /useThemeDark/, `${relative} 不该用全局主题状态猜当前容器明暗`)
    assert.match(
      source,
      /buttonColorPolicyFromKitConfig\(\s*getKitConfig\(\)/,
      `${relative} 没把宿主页面底送进字色派生`,
    )
    assert.match(source, /resolveControlInk\(\s*inlineColor,\s*policy,\s*'light'\)/, `${relative} 缺明档候选字色`)
    assert.match(source, /resolveControlInk\(\s*inlineColor,\s*policy,\s*'dark'\)/, `${relative} 缺暗档候选字色`)
    const css = read(relative.replace(/\/[^/]+\.tsx$/, '/style/index.scss'))
    assert.match(css, new RegExp(`\\.${rootClass}\\.${rootClass}--custom\\s*\\{[^}]*--mptk-control-on:\\s*var\\(--mptk-control-on-light\\)`), `${rootClass} 自定义色没接明档容器选择`)
    assert.match(css, new RegExp(`\\.mptk-dark \\.${rootClass}\\.${rootClass}--custom\\s*\\{[^}]*--mptk-control-on:\\s*var\\(--mptk-control-on-dark\\)`), `${rootClass} 自定义色没接暗档容器选择`)
    assert.match(css, new RegExp(`\\.mptk-light \\.mptk-dark \\.${rootClass}\\.${rootClass}--custom\\s*\\{[^}]*--mptk-control-on:\\s*var\\(--mptk-control-on-dark\\)`), `${rootClass} 反向嵌套没有切到最内层暗档`)
    assert.match(css, new RegExp(`\\.mptk-light \\.mptk-dark \\.mptk-light \\.${rootClass}\\.${rootClass}--custom\\s*\\{[^}]*--mptk-control-on:\\s*var\\(--mptk-control-on-light\\)`), `${rootClass} 三层 light-dark-light 没有切回明档`)
    assert.match(css, new RegExp(`\\.mptk-dark \\.mptk-light \\.mptk-dark \\.${rootClass}\\.${rootClass}--custom\\s*\\{[^}]*--mptk-control-on:\\s*var\\(--mptk-control-on-dark\\)`), `${rootClass} 三层 dark-light-dark 没有切回暗档`)
  }
})

test('Segmented 自动滚动策略与安全区纯函数：舒适区不动、越界定位、边界钳制与防抖微扰', async () => {
  const {
    computeAutoScrollLeft,
    nudgeScrollLeftTarget,
    resolveAutoScrollProp,
    resolveSafeMargins,
  } = await import('../dist/segmented/auto-scroll.js')
  const { resetCssLengthForTests, configureCssLength } = await import('../dist/utils/css-length.js')

  resetCssLengthForTests()
  try {
    configureCssLength({ windowWidth: 375 })

    assert.deepEqual(resolveAutoScrollProp(undefined), { strategy: 'center', animateInitial: false })
    assert.deepEqual(resolveAutoScrollProp('nearest'), { strategy: 'nearest', animateInitial: false })
    assert.deepEqual(
      resolveAutoScrollProp({ strategy: 'start', safeMargin: 64, animateInitial: true }),
      { strategy: 'start', safeMargin: 64, animateInitial: true },
    )

    // 默认自适应：min(viewWidth * 0.15, 48)
    assert.deepEqual(resolveSafeMargins(undefined, 200), { left: 30, right: 30 })
    assert.deepEqual(resolveSafeMargins(undefined, 600), { left: 48, right: 48 })
    // 750 稿数字（375 屏宽下 64rpx = 32px）、px 字符串、百分比与左右独立对象
    assert.deepEqual(resolveSafeMargins(64, 300), { left: 32, right: 32 })
    assert.deepEqual(resolveSafeMargins('20px', 300), { left: 20, right: 20 })
    assert.deepEqual(resolveSafeMargins('10%', 300), { left: 30, right: 30 })
    assert.deepEqual(resolveSafeMargins({ left: '16px', right: 80 }, 300), { left: 16, right: 40 })
    // 左右合计超过可视宽时等比收缩，避免负舒适区
    assert.deepEqual(resolveSafeMargins({ left: '200px', right: '200px' }, 200), { left: 100, right: 100 })

    // 已在舒适区内完全不动（viewWidth=300, 默认 margin=45, 安全区 [145, 355]）
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 150, width: 80 },
        scrollLeft: 100,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'center',
      }),
      null,
    )

    // 越界居中：itemCenter=440, viewWidth/2=150 -> 290
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 400, width: 80 },
        scrollLeft: 100,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'center',
      }),
      290,
    )

    // nearest 策略：右侧贴边只做最小位移刚好落入安全区（420 - (300 - 45) = 165）
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 340, width: 80 },
        scrollLeft: 100,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'nearest',
      }),
      165,
    )
    // nearest 策略：左侧贴边只做最小位移（80 - 45 = 35）
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 80, width: 80 },
        scrollLeft: 100,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'nearest',
      }),
      35,
    )
    // nearest 策略：超宽段（大于舒适区但小于可视宽）居中
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 200, width: 240 },
        scrollLeft: 100,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'nearest',
      }),
      170,
    )
    // nearest 策略：超视口段对齐左沿
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 200, width: 360 },
        scrollLeft: 100,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'nearest',
      }),
      200,
    )

    // start 策略：越界时滚至左侧安全区边缘
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 340, width: 80 },
        scrollLeft: 100,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'start',
      }),
      295,
    )

    // none 策略：恒不动
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 700, width: 80 },
        scrollLeft: 0,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'none',
      }),
      null,
    )

    // 边界钳制与未溢出保护
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 0, width: 60 },
        scrollLeft: 0,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'center',
      }),
      null,
    )
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 740, width: 60 },
        scrollLeft: 500,
        viewWidth: 300,
        trackWidth: 800,
        strategy: 'center',
      }),
      null,
    )
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 100, width: 80 },
        scrollLeft: 0,
        viewWidth: 300,
        trackWidth: 300,
        strategy: 'center',
      }),
      null,
    )
    assert.equal(
      computeAutoScrollLeft({
        cell: { left: 100, width: 80 },
        scrollLeft: 40,
        viewWidth: 300,
        trackWidth: 300,
        strategy: 'center',
      }),
      0,
    )

    // 重复目标微扰
    assert.equal(nudgeScrollLeftTarget(120, undefined, 500), 120)
    assert.equal(nudgeScrollLeftTarget(120, 200, 500), 120)
    assert.equal(nudgeScrollLeftTarget(120, 120, 500), 120.01)
    assert.equal(nudgeScrollLeftTarget(500, 500, 500), 499.99)
  } finally {
    resetCssLengthForTests()
  }

  const segSrc = read('../src/segmented/Segmented.tsx')
  assert.doesNotMatch(segSrc, /scrollIntoView=/, 'Segmented 不应再使用无条件 scrollIntoView')
  assert.match(segSrc, /onScroll=\{handleScroll\}/, 'Segmented ScrollView 须通过 onScroll 静默记录当前偏移')
})

test('真机保留的两处 calc 写法不回退：Switch 图标倍率与 Toast 居中位移', () => {
  assert.match(
    read('../src/switch/style/index.scss'),
    /calc\(var\(--mptk-switch-track-h\)\s*\*\s*var\(--mptk-c-switch-icon-ratio\)\)/,
    'Switch 图标尺寸必须继续按轨道高乘比率，不能改成写死 px',
  )
  assert.match(
    read('../src/toast/ToastView.tsx'),
    /translateY\(calc\(-50% \+ \$\{String\(y\)\}px\)\)/,
    'Toast 居中必须继续用自身高度一半的位移，不能改成固定档高',
  )
})
