// 全量图标入口与 Icon 组件出口的自检：冒号协议、样式随出口、声明文件干净。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { iconClass, iconClassNamesByPack, iconNamesByPack, iconPacks } from '../dist/icon/registry-all.js'

const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8')

test('聚合入口覆盖全部对外库，不含演示站自有库', () => {
  assert.deepEqual(Object.keys(iconPacks).sort(), [
    'common.base',
    'common.base.color',
    'common.logo',
    'common.logo.color',
    'mp-taro-kit.base',
    'mp-taro-kit.base.color',
  ])
  assert.deepEqual(Object.keys(iconNamesByPack).sort(), Object.keys(iconPacks).sort())
})

// 不锁具体图标数：平台随时增删，锁数字只会在每次重跑后要求改测试，抓不到真问题。
// 该守的是「清单里的每个名字都能拼出本库的类名」——名字与类名脱节才是真故障。
test('每个库的清单与类名拼装互相对齐', () => {
  for (const [id, names] of Object.entries(iconNamesByPack)) {
    assert.ok(names.length > 0, `${id} 的图标清单不能为空`)
    for (const name of names) {
      assert.ok(
        iconClass(`${id}:${name}`).startsWith(`${iconPacks[id].baseClass} `),
        `${id}:${name} 没拼出类名`,
      )
    }
  }
})

test('iconClass 的已注册名含 -dark 变体：集合等于各包 iconMap 的全集', async () => {
  for (const [id, registered] of Object.entries(iconClassNamesByPack)) {
    const names = await import(`../dist/icon/fonts/${id.split('.').join('-')}/names.js`)
    const variants = names.iconPaired.map((name) => `${name}-dark`)
    assert.deepEqual(
      [...registered].sort(),
      [...iconNamesByPack[id], ...variants].sort(),
      `${id} 的 iconClass 注册名漏了变体或混入未注册名`,
    )
  }
  // 当前包没有变体时，用平台解析结果证明「变体存在但不进 iconNames」这条契约仍成立。
  const { parseIcons } = await import('../scripts/lib/icons-parse.mjs')
  const css = '@font-face{font-family:"f";src:url(x)}.mptk-i-logo{font-family:"f"}.mptk-i-logo:before{content:"\\e900"}.mptk-i-logo-dark:before{content:"\\e901"}'
  const parsed = parseIcons(css)
  assert.deepEqual(parsed.icons.map((icon) => icon.name), ['logo'])
  assert.deepEqual(parsed.variants.map((icon) => icon.name), ['logo-dark'])
  assert.ok(!iconNamesByPack['common.logo'].includes('logo-dark'), 'iconNames 不该混进变体')
})

test('库名:图标名 → className；库名不可省，未知库返回空串', () => {
  assert.equal(iconClass('common.base:home'), 'koc-i-common-base koc-i-common-base-home')
  assert.equal(iconClass('common.logo:github'), 'koc-i-common-logo koc-i-common-logo-github')
  assert.equal(iconClass('home'), '')
  assert.equal(iconClass('nope:home'), '')
  assert.equal(iconClass('common.base:'), '')
})

test('默认 Icon 出口带全量 6 套注册表与逐包去重样式（零迁移兼容 v7.1.24）', async () => {
  assert.match(read('../dist/icon/index.js'), /fonts\/common-base\/style\/index\.css/)
  assert.match(read('../dist/icon/index.js'), /fonts\/common-logo\/style\/index\.css/)
  assert.match(read('../dist/icon/index.js'), /registry-all\.js/)
  assert.doesNotMatch(read('../dist/icon/index.js'), /import '\.\/style\/index\.css'/)
  assert.match(read('../dist/icon/style-all.js'), /fonts\/common-base\/style\/index\.css/)
  assert.match(read('../dist/icon/style-all.js'), /fonts\/common-logo\/style\/index\.css/)
  assert.doesNotMatch(read('../dist/icon/style-all.js'), /import '\.\/style\/index\.css'/)
  assert.doesNotMatch(read('../dist/icon/index.d.ts'), /\.css/)
  assert.ok(read('../dist/icon/style/index.css').includes('@font-face'))
  assert.ok(read('../dist/icon/fonts/common-base/style/index.css').includes('@font-face'))
  assert.match(read('../dist/icon/Icon.js'), /iconClass/)

  // 独立子进程验证只加载 registry-all（默认 Icon 出口直接 re-export）即可解析全部 6 套包。
  const registryAllUrl = new URL('../dist/icon/registry-all.js', import.meta.url).href
  const probe = execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { iconPacks, iconClass } from ${JSON.stringify(registryAllUrl)}; console.log(JSON.stringify({ packs: Object.keys(iconPacks).sort(), base: iconClass('common.base:home'), logo: iconClass('common.logo:github') }))`,
  ], { encoding: 'utf8' })
  const isolated = JSON.parse(probe.trim())
  assert.deepEqual(isolated.packs, [
    'common.base',
    'common.base.color',
    'common.logo',
    'common.logo.color',
    'mp-taro-kit.base',
    'mp-taro-kit.base.color',
  ], '默认 Icon 出口必须直接包含全部 6 套对外图标包')
  assert.equal(isolated.base, 'koc-i-common-base koc-i-common-base-home')
  assert.equal(isolated.logo, 'koc-i-common-logo koc-i-common-logo-github')

  // 本进程顶层已加载 registry-all：默认 registry（即 <Icon> 读取的同一表）必须已能解析全部 6 套包。
  const shared = await import('../dist/icon/registry.js')
  assert.equal(shared.iconClass('common.logo:github'), 'koc-i-common-logo koc-i-common-logo-github')
  assert.ok(Object.keys(shared.iconPacks).includes('mp-taro-kit.base'))
})

test('演示站自有图标只由消费端引用，基础包不得依赖', () => {
  // demo 是消费端：自己引图标包、把类名传给徽标的 iconClass 通道；库本体对它零引用。
  const demoPage = read('../demo/src/pages/popup/index.tsx')
  assert.match(demoPage, /icons\/mp-taro-kit\/demo\/color\/names/, 'demo 没从自己的图标包取类名')
  assert.match(demoPage, /demoColorIcons\['tool-kit'\]/, '第三方图标示例没用新加的 tool-kit')
  assert.match(read('../demo/src/app.tsx'), /icons\/mp-taro-kit\/demo\/color\/style\/index\.scss/, 'demo 没引入自有图标样式')
  const demoColor = read('../demo/src/icons/mp-taro-kit/demo/color/names.ts')
  assert.match(demoColor, /"tool-kit":\s*'mptk-i-demo-c mptk-i-demo-c-tool-kit'/, '新图标没生成到 demo 包')
  assert.match(demoColor, /font_5252364_al5dryxbret/, 'demo 图标包源没更新到用户新链接')

  // 库本体（源码与产物）不许出现 demo 图标的类名、源链接或 tool-kit 名字。
  for (const file of [
    '../src/content-popup/ContentPopup.tsx',
    '../dist/content-popup/ContentPopup.js',
    '../dist/icon/registry.js',
    '../dist/icon/style/index.css',
    '../kit.config.mjs',
  ]) {
    const text = read(file)
    assert.doesNotMatch(text, /mptk-i-demo|font_5252364|tool-kit/, `${file} 不该引用演示站自有图标`)
  }
})

test('演示站不再手写图标样式或包级 iconClass', () => {
  for (const file of [
    '../demo/src/app.tsx',
    '../demo/src/catalog.ts',
    '../demo/src/pages/icon/index.tsx',
    '../demo/src/pages/display/index.tsx',
    '../demo/src/pages/form/index.tsx',
    '../demo/src/pages/kit-page/index.tsx',
  ]) {
    const text = read(file)
    assert.doesNotMatch(text, /ui\/icon\/common\/base/, `${file} 仍引旧图标路径`)
    assert.doesNotMatch(text, /\biconClass\(/, `${file} 仍用包级 iconClass`)
  }
})

// 图标尺寸只有一张表：档名 = 字号档名，取值 = 对应的 --mptk-font-*。
// 这条守住两件事：不许再冒出图标专用的像素数字，档位指向的变量必须真的在主题产物里。
test('图标尺寸档就是字号档：档名与 token 一一对应，不留独立像素表', () => {
  const TIERS = ['xs', 'sm', 'md', 'lg', 'xl', 'nav']
  const js = read('../dist/icon/Icon.js')

  for (const tier of TIERS) {
    assert.match(
      js,
      new RegExp(`\\b${tier}:\\s*['"]var\\(--mptk-font-${tier}\\)['"]`),
      `Icon 的 ${tier} 档没有指向 var(--mptk-font-${tier})`,
    )
  }
  assert.doesNotMatch(js, /\d+px/, '图标档位不许写固定像素，取值只能来自字号 token')

  const tokens = read('../dist/theme/light.css')
  for (const tier of TIERS) {
    assert.match(tokens, new RegExp(`--mptk-font-${tier}:\\s*\\d+px`), `tokens 缺 --mptk-font-${tier}`)
  }
  assert.match(read('../dist/icon/Icon.d.ts'), /IconSize/, 'Icon 的 d.ts 缺 IconSize')
})
