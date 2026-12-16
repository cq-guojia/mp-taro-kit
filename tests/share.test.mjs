/**
 * 分享配置回归：点击求值、字段继承与 false 回平台默认、总配置不启用、
 * 组件配置按 key 归属、按页隔离与 token 回收、当前页 URL 平台默认、插件按页面声明注入。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks, createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react') return { url: 'mptk-test:react', shortCircuit: true }
    if (specifier === '@tarojs/taro') return { url: 'mptk-test:taro', shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk-test:react') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export class Component {
            constructor(props, context) { this.props = props; this.context = context }
          }
          export function createContext(defaultValue) {
            return { Provider: null, defaultValue }
          }
        `,
      }
    }
    if (url === 'mptk-test:taro') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export default {
            getCurrentInstance: () => globalThis.__mptkTaroInstance,
            getCurrentPages: () => globalThis.__mptkTaroPages ?? [],
          }
        `,
      }
    }
    return next(url, context)
  },
})

const { resetKitForTests } = await import('../dist/testing/index.js')
const { KitPageBase } = await import('../dist/kit-page/KitPageBase.js')
const { KitComponentBase } = await import('../dist/kit-page/KitComponentBase.js')
const {
  registerPageShare,
  registerComponentShare,
  releaseShare,
  setGlobalShareDefaults,
  dispatchShare,
} = await import('../dist/share/registry.js')
const { setShareCurrentPagePathProvider } = await import('../dist/share/platform.js')
const { setPageKeyProvider } = await import('../dist/utils/page-route.js')
const { currentPageUrlFromTaro } = await import('../dist/app/current-page-url.js')

const CURRENT_URL = '/pages/demo/index?id=1'
const PAGE_KEY = 'pages/demo'

function reset({ key = PAGE_KEY, url = CURRENT_URL } = {}) {
  resetKitForTests()
  setPageKeyProvider(() => key)
  setShareCurrentPagePathProvider(() => url)
}

function button(trigger, dataset = {}) {
  return { from: 'button', target: { dataset: { shareKey: trigger, ...dataset } } }
}

test('总配置只是默认值：不写 share 的页面不启用分享', () => {
  reset()
  setGlobalShareDefaults({ title: '全局', imageUrl: '/global.png', path: '/pages/global/index' })
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined)
  class Plain extends KitPageBase {}
  const page = new Plain({})
  assert.equal(page.onShareAppMessage({ from: 'menu' }), undefined)
  assert.equal(page.onShareAppMessage(button('invite')), undefined)
})

test('停止或卸载后分享不再产出内容', () => {
  reset()
  class Page extends KitPageBase {
    share = { title: 'stop' }
  }
  const stopped = new Page({})
  assert.deepEqual(stopped.onShareAppMessage({ from: 'menu' }), { title: 'stop', path: CURRENT_URL })
  stopped.stopLifecycle()
  assert.equal(stopped.onShareAppMessage({ from: 'menu' }), undefined, '停止后不能再分享')

  const unmounted = new Page({})
  unmounted.componentWillUnmount()
  assert.equal(unmounted.onShareAppMessage({ from: 'menu' }), undefined, '卸载后不能再分享')
})

test('同一分享事件只求值一次；同一对象跨页复用会重算', () => {
  reset()
  let calls = 0
  registerPageShare(PAGE_KEY, () => {
    calls += 1
    return { title: `t${calls}` }
  })
  const event = { from: 'menu' }
  const first = dispatchShare(PAGE_KEY, event)
  const second = dispatchShare(PAGE_KEY, event)
  assert.equal(calls, 1, '同一事件对象 + 同一页路径只求值一次')
  assert.deepEqual(first, second)

  // 宿主复用同一个事件对象但页面已经变了：不能把上一页的标题 / path 串过去
  let otherCalls = 0
  registerPageShare('pages/other', () => {
    otherCalls += 1
    return { title: 'other' }
  })
  setShareCurrentPagePathProvider(() => '/pages/other/index')
  const third = dispatchShare('pages/other', event)
  assert.equal(otherCalls, 1, '跨页复用同一事件对象不能被上一页的缓存命中')
  assert.equal(third?.title, 'other')
})

test('平台默认：标题/图片不传走微信兜底，path 用当前页完整 URL，params 不追加', () => {
  reset()
  class Page extends KitPageBase {
    share = true
  }
  const page = new Page({})
  assert.deepEqual(page.onShareAppMessage({ from: 'menu' }), { path: CURRENT_URL })
  assert.equal('title' in page.onShareAppMessage({ from: 'menu' }), false, '默认标题不显式传，交给微信')
  assert.equal('imageUrl' in page.onShareAppMessage({ from: 'menu' }), false, '默认图片不显式传，截图兜底')
})

test('字段逐级继承与 false 回平台默认；path/params 正确拼接编码', () => {
  reset()
  setGlobalShareDefaults({
    title: '全局标题',
    imageUrl: '/global.png',
    path: '/pages/global/index',
    params: { from: 'global', page: '1' },
  })
  class Page extends KitPageBase {
    share = {
      title: '页面标题',
      imageUrl: false,
      path: false,
      params: false,
    }
  }
  const page = new Page({})
  assert.deepEqual(page.onShareAppMessage({ from: 'menu' }), {
    title: '页面标题',
    path: CURRENT_URL,
  }, 'imageUrl/path/params 写 false 跳过总配置回平台默认')

  class Params extends KitPageBase {
    share = { path: 'pages/custom/index', params: { id: 7, name: 'a b' } }
  }
  const paramsPage = new Params({})
  assert.deepEqual(paramsPage.onShareAppMessage({ from: 'menu' }), {
    title: '全局标题',
    imageUrl: '/global.png',
    path: '/pages/custom/index?id=7&name=a%20b',
  }, '未配置字段继承总配置，path 补前导斜杠并追加 params')

  class GlobalParams extends KitPageBase {
    share = true
  }
  const globalPage = new GlobalParams({})
  assert.equal(globalPage.onShareAppMessage({ from: 'menu' })?.path, '/pages/global/index?from=global&page=1')
})

test('triggers 按钮覆盖、函数点击时求值并收到上下文；菜单走页面顶层', () => {
  reset()
  let poster = 'poster-v1'
  const seen = []
  class Page extends KitPageBase {
    share = {
      title: '默认标题',
      path: '/pages/goods/index',
      triggers: {
        invite: { title: '邀你拼团' },
        poster: (context) => {
          seen.push(context)
          return { title: `海报 ${poster}`, imageUrl: poster }
        },
      },
    }
  }
  const page = new Page({})
  assert.deepEqual(page.onShareAppMessage({ from: 'menu' }), {
    title: '默认标题',
    path: '/pages/goods/index',
  })
  assert.deepEqual(page.onShareAppMessage(button('invite', { source: 'card' })), {
    title: '邀你拼团',
    path: '/pages/goods/index',
  })
  assert.deepEqual(page.onShareAppMessage({ from: 'button', target: { dataset: { 'share-key': 'invite' } } }), {
    title: '邀你拼团',
    path: '/pages/goods/index',
  }, 'dataset 兼容 data-share-key 原始键名')
  assert.deepEqual(page.onShareAppMessage(button('poster')), {
    title: '海报 poster-v1',
    imageUrl: 'poster-v1',
    path: '/pages/goods/index',
  })
  poster = 'poster-v2'
  assert.deepEqual(page.onShareAppMessage(button('poster')), {
    title: '海报 poster-v2',
    imageUrl: 'poster-v2',
    path: '/pages/goods/index',
  }, '函数在点击时求值，能读到操作后的最新值')
  assert.equal(seen.length, 2)
  assert.equal(seen[0].from, 'button')
  assert.equal(seen[0].trigger, 'poster')
  assert.equal(seen[0].dataset.shareKey, 'poster')
})

test('函数形态的页面配置也在点击时求值，不要求异步 resolver', () => {
  reset()
  class Page extends KitPageBase {
    state = { count: 1 }
    share = () => ({ title: `计数 ${this.state.count}` })
  }
  const page = new Page({})
  page.state.count = 2
  assert.deepEqual(page.onShareAppMessage({ from: 'menu' }), {
    title: '计数 2',
    path: CURRENT_URL,
  })
})

test('Promise / 非普通对象不被当作分享配置，不启用页面分享', () => {
  reset()
  class AsyncPage extends KitPageBase {
    share = () => Promise.resolve({ title: '异步' })
  }
  const asyncPage = new AsyncPage({})
  assert.equal(asyncPage.onShareAppMessage({ from: 'menu' }), undefined, '返回 Promise 的 resolver 应被忽略')
  class OddPage extends KitPageBase {
    share = new Date()
  }
  const oddPage = new OddPage({})
  assert.equal(oddPage.onShareAppMessage({ from: 'menu' }), undefined, '非普通对象不当作配置')
})

test('组件配置只按 trigger key 服务组件按钮：继承 trigger→组件顶层→页面顶层→总配置→平台默认', () => {
  reset()
  setGlobalShareDefaults({ title: '全局', imageUrl: '/global.png', path: '/pages/global/index' })
  class Page extends KitPageBase {
    share = {
      title: '页面',
      path: '/pages/page/index',
      triggers: { pageBtn: { title: '页面按钮' } },
    }
  }
  class Card extends KitComponentBase {
    share = {
      title: '组件默认',
      triggers: {
        invite: { imageUrl: '/card.png' },
        poster: () => ({ title: '组件动态' }),
      },
    }
  }
  const page = new Page({})
  const card = new Card({})
  card.componentDidMount()

  assert.deepEqual(page.onShareAppMessage({ from: 'menu' }), {
    title: '页面',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '组件配置不污染页面菜单默认')
  assert.deepEqual(page.onShareAppMessage(button('pageBtn')), {
    title: '页面按钮',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  })
  assert.deepEqual(page.onShareAppMessage(button('invite')), {
    title: '组件默认',
    imageUrl: '/card.png',
    path: '/pages/page/index',
  }, '组件 trigger 覆盖图片、组件顶层补标题，path 继承页面')
  assert.deepEqual(page.onShareAppMessage(button('poster')), {
    title: '组件动态',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '未覆盖的图片继续继承总配置')
  assert.deepEqual(page.onShareAppMessage(button('unknown')), {
    title: '页面',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '组件没匹配的 key 不把组件默认套到页面按钮上')

  card.componentWillUnmount()
  assert.deepEqual(page.onShareAppMessage(button('invite')), {
    title: '页面',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '组件卸载后它的配置不再生效')
})

test('组件不要求页面声明 share；组件动态 state 在点击时读取', () => {
  reset()
  class Page extends KitPageBase {}
  class PosterButton extends KitComponentBase {
    state = { poster: 'p1' }
    share = {
      title: '组件默认',
      triggers: {
        poster: () => ({ imageUrl: this.state.poster }),
      },
    }
  }
  const page = new Page({})
  const card = new PosterButton({})
  card.componentDidMount()
  assert.equal(page.onShareAppMessage({ from: 'menu' }), undefined, '页面自身仍不分享')
  assert.deepEqual(page.onShareAppMessage(button('poster')), {
    title: '组件默认',
    imageUrl: 'p1',
    path: CURRENT_URL,
  })
  card.state.poster = 'p2'
  assert.deepEqual(page.onShareAppMessage(button('poster')), {
    title: '组件默认',
    imageUrl: 'p2',
    path: CURRENT_URL,
  })
  card.componentWillUnmount()
})

test('页面间隔离；同 key 重建按 token 只删自己那份；卸载回收', () => {
  reset()
  setPageKeyProvider(() => 'pages/a')
  class A extends KitPageBase {
    share = { title: 'A' }
  }
  class B extends KitPageBase {
    share = { title: 'B' }
  }
  const oldA = new A({})
  const freshA = new A({})
  oldA.componentWillUnmount()
  assert.deepEqual(freshA.onShareAppMessage({ from: 'menu' }), { title: 'A', path: CURRENT_URL }, '旧实例卸载不能删新实例的登记')
  setPageKeyProvider(() => 'pages/b')
  const b = new B({})
  assert.deepEqual(b.onShareAppMessage({ from: 'menu' }), { title: 'B', path: CURRENT_URL })
  assert.deepEqual(freshA.onShareAppMessage({ from: 'menu' }), { title: 'A', path: CURRENT_URL }, '两页各自保留自己的配置')
  freshA.componentWillUnmount()
  assert.equal(dispatchShare('pages/a', { from: 'menu' }), undefined, '页面卸载后回收本页分享')
  b.componentWillUnmount()
  assert.equal(dispatchShare('pages/b', { from: 'menu' }), undefined)
})

test('组件双挂载/卸载按 token 回收，不误删同 key 的新组件', () => {
  reset()
  class Card extends KitComponentBase {
    share = { triggers: { invite: { title: '邀请' } } }
  }
  const first = new Card({})
  first.componentDidMount()
  const second = new Card({})
  second.componentDidMount()
  first.componentWillUnmount()
  assert.deepEqual(dispatchShare(PAGE_KEY, button('invite')), {
    title: '邀请',
    path: CURRENT_URL,
  }, '旧组件卸载不影响新组件')
  second.componentWillUnmount()
  assert.equal(dispatchShare(PAGE_KEY, button('invite')), undefined)
})

test('KitPageBase 不在原型定义 onShareAppMessage（默认关闭不被 Taro 误判），实例方法由自己挂载', () => {
  reset()
  assert.equal(KitPageBase.prototype.onShareAppMessage, undefined, '原型方法会让所有继承页被识别为可分享')
  class Plain extends KitPageBase {}
  const page = new Plain({})
  assert.equal(typeof page.onShareAppMessage, 'function')
  assert.equal(page.onShareAppMessage({ from: 'menu' }), undefined)
  page.componentWillUnmount()
})

test('内部登记接口按 key + token 回收（释放旧 token 不影响新登记）', () => {
  reset()
  const old = registerPageShare(PAGE_KEY, () => ({ title: '旧' }))
  const fresh = registerPageShare(PAGE_KEY, () => ({ title: '新' }))
  releaseShare(old)
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { title: '新', path: CURRENT_URL })
  releaseShare(fresh)
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined)

  const componentOld = registerComponentShare(PAGE_KEY, () => ({ triggers: { a: { title: '旧' } } }))
  const componentNew = registerComponentShare(PAGE_KEY, () => ({ triggers: { a: { title: '新' } } }))
  releaseShare(componentOld)
  assert.deepEqual(dispatchShare(PAGE_KEY, button('a')), { title: '新', path: CURRENT_URL })
  releaseShare(componentNew)
  assert.equal(dispatchShare(PAGE_KEY, button('a')), undefined)
})

test('当前页 URL 平台默认值读 router/页面栈，只剔除 $taro* 系统参数', () => {
  try {
    globalThis.__mptkTaroInstance = {
      router: { path: 'pages/detail/index', params: { id: '1', name: 'a b', $taroTimestamp: 123 } },
    }
    assert.equal(currentPageUrlFromTaro(), '/pages/detail/index?id=1&name=a%20b')
    globalThis.__mptkTaroInstance = undefined
    globalThis.__mptkTaroPages = [{ route: 'pages/fallback/index', options: { x: '2', $taroTimestamp: 1 } }]
    assert.equal(currentPageUrlFromTaro(), '/pages/fallback/index?x=2')
  } finally {
    delete globalThis.__mptkTaroInstance
    delete globalThis.__mptkTaroPages
  }
})

test('公开出口与唯一 hook owner：share 细出口、useShare、KitPage 单桥接、createKitApp 总配置', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.exports['./share'], '缺 ./share 细出口')
  assert.match(read('src/share/index.ts'), /export \{ useShare \}/, 'share 出口没导出 useShare')
  assert.match(read('src/share/use-share.ts'), /registerPageShare|registerComponentShare/, 'useShare 没接到注册表')
  assert.match(read('src/share/use-share.ts'), /usePageKey\(\)/, 'useShare 没区分页面树内外作用域')
  assert.doesNotMatch(read('src/share/index.ts'), /@tarojs\/taro/, 'share 出口必须零 Taro')
  assert.doesNotMatch(read('src/share/use-share.ts'), /@tarojs\/taro/, 'share 域必须零 Taro')
  assert.equal((read('src/kit-page/KitPage.tsx').match(/useShareAppMessage\(/g) ?? []).length, 1, 'KitPage 应是唯一 hook owner')
  for (const gone of ['registerShareSlot', 'useKitShare', 'byKey', 'overrides', 'variants']) {
    assert.doesNotMatch(read('src/share/index.ts'), new RegExp(`\\b${gone}\\b`), `旧 API 残留：${gone}`)
  }
  const app = read('src/app/create-kit-app.tsx')
  assert.match(app, /kitPage\?: KitPageDefaults/, 'CreateKitAppOptions 缺 kitPage 容器')
  assert.match(app, /share\?: KitShareDefaults/, 'KitPageDefaults 缺 share')
  assert.match(app, /setGlobalShareDefaults\(options\.kitPage\?\.share\)/, 'createKitApp 没写入总配置默认值')
  assert.match(app, /setShareCurrentPagePathProvider\(currentPageUrlFromTaro\)/, 'createKitApp 没注入当前页 URL 读取')
  assert.match(read('src/testing/reset.ts'), /resetShareForTests\(\)/, '测试复位没清分享注册表')
  assert.match(read('src/testing/reset.ts'), /deleteSingleton\('share'\)/, '测试复位没删分享单例')
})

test('插件只对声明分享且没手写 Taro 分享生命周期的本地页面注入 enableShareAppMessage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-share-plugin-'))
  try {
    mkdirSync(join(dir, 'pages'), { recursive: true })
    mkdirSync(join(dir, 'components'), { recursive: true })
    writeFileSync(join(dir, 'pages/declared.tsx'), `
      import { KitPageBase } from 'mp-taro-kit/kit-page'
      export default class Home extends KitPageBase { share = { title: 'x' } }
    `)
    writeFileSync(join(dir, 'pages/plain.tsx'), `export default function Plain() { return null }`)
    writeFileSync(join(dir, 'pages/local-var.tsx'), `
      import { KitPageBase } from 'mp-taro-kit/kit-page'
      const share = 1
      export default class Local extends KitPageBase {}
    `)
    writeFileSync(join(dir, 'pages/modifier.tsx'), `
      import { KitPageBase } from 'mp-taro-kit/kit-page'
      export default class Modifier extends KitPageBase {
        public share: undefined = undefined
      }
    `)
    writeFileSync(join(dir, 'pages/comment.tsx'), `
      // share = { title: '注释不算' }
      import { KitPageBase } from 'mp-taro-kit/kit-page'
      export default class Comment extends KitPageBase {}
    `)
    writeFileSync(join(dir, 'pages/custom-hook.tsx'), `
      import { KitPageBase } from 'mp-taro-kit/kit-page'
      export default class Custom extends KitPageBase {
        share = { title: 'x' }
        onShareAppMessage() { return { title: 'own' } }
      }
    `)
    writeFileSync(join(dir, 'components/card.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      export default function Card() { useShare({ title: 'card' }); return null }
    `)
    writeFileSync(join(dir, 'pages/uses-dep.tsx'), `
      import Card from '../components/card'
      export default function UsesDep() { return <Card /> }
    `)
    writeFileSync(join(dir, 'pages/jsx-attr.tsx'), `
      import { KitPageBase } from 'mp-taro-kit/kit-page'
      export default class JsxAttr extends KitPageBase {
        render() { return <Card\n          share={this.props.share}\n        /> }
      }
    `)
    writeFileSync(join(dir, 'pages/destructure.tsx'), `
      import { KitPageBase } from 'mp-taro-kit/kit-page'
      export default class Destructure extends KitPageBase {
        build(props) { const { share = {} } = props; return share }
      }
    `)
    writeFileSync(join(dir, 'pages/alias-hook.tsx'), `
      import { useShare as useKitShare } from 'mp-taro-kit/share'
      export default function Alias() { useKitShare({ title: 'alias' }); return null }
    `)
    writeFileSync(join(dir, 'pages/local-hook.tsx'), `
      import { useShare } from './my-own-hook'
      export default function Local() { useShare({ title: 'local' }); return null }
    `)
    const plugin = createRequire(import.meta.url)(join(root, 'dist/plugin/index.cjs'))
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/declared.tsx')).declares, true)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/plain.tsx')).declares, false)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/local-var.tsx')).declares, false)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/modifier.tsx')).declares, true)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/comment.tsx')).declares, false)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/custom-hook.tsx')).customHook, true)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/uses-dep.tsx')).declares, false,
      '页面没自己声明分享时不能被依赖图带成「已声明」')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/jsx-attr.tsx')).declares, false, 'JSX 属性 share= 不算页面声明')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/destructure.tsx')).declares, false, '解构默认值 share = {} 不算页面声明')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/alias-hook.tsx')).declares, true, 'useShare 别名导入要认')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/local-hook.tsx')).declares, false, '别的模块的同名 useShare 不认')
    // 白名单：页面自身没写 share / useShare 时，用它显式打开
    const normalized = plugin.normalizeSharePages(['pages/uses-dep', 'pages/plain.tsx'])
    assert.equal(plugin.matchesSharePages(join(dir, 'pages/uses-dep.tsx'), dir, normalized), true)
    assert.equal(plugin.matchesSharePages(join(dir, 'pages/plain.tsx'), dir, normalized), true)
    assert.equal(plugin.matchesSharePages(join(dir, 'pages/declared.tsx'), dir, normalized), false)
    // 两种写法都要认：相对项目根的路径（可省扩展名）与 sourceRoot 之后的路由
    for (const entry of ['src/pages/home/index.tsx', 'pages/home/index']) {
      assert.equal(
        plugin.matchesSharePages('/proj/src/pages/home/index.tsx', '/proj', plugin.normalizeSharePages([entry])),
        true,
        entry,
      )
    }
    const loader = [
      'import { createPageConfig } from "@tarojs/runtime"',
      'import component from "/abs/page.tsx"',
      "var config = {}",
      "var inst = Page(createPageConfig(component, 'pages/declared', {root:{cn:[]}}, config || {}))",
    ].join('\n')
    const injected = plugin.applyEnableShareAppMessage(loader)
    assert.match(injected, /component\.enableShareAppMessage = true\nvar inst = Page\(createPageConfig/)
    assert.equal(plugin.applyEnableShareAppMessage(injected), injected, '重复注入必须幂等')
    // 找不到注入点时不许硬拼到文件头（模板一变就是指向不存在标识符的语句）
    const unknownShape = 'const app = createApp()\n'
    assert.equal(plugin.applyEnableShareAppMessage(unknownShape, '/abs/page.tsx'), unknownShape)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
