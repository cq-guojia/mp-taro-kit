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
          export function useContext(context) { return context.defaultValue }
          export function useEffect() {}
          export function useRef(value) { return { current: value } }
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
const {
  registerPageShare,
  registerComponentShare,
  releaseShare,
  setGlobalShare,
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

test('总配置只是默认值：没登记分享的页面不启用分享', () => {
  reset()
  setGlobalShare({ defaults: { title: '全局', imageUrl: '/global.png', path: '/pages/global/index' } })
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined)
  assert.equal(dispatchShare(PAGE_KEY, button('invite')), undefined, '按钮触发也不能靠总配置打开分享')
})

test('总配置函数形态：点击时求值一次，只补页面没写的字段，不打开分享', () => {
  reset()
  let calls = 0
  let title = '全局甲'
  setGlobalShare({
    defaults: () => {
      calls += 1
      return { title, imageUrl: '/global.png' }
    },
  })

  // 页面没打开分享：默认值函数不该被调用，也不产出结果
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined)
  assert.equal(calls, 0, '默认值不能替页面打开分享')

  registerPageShare(PAGE_KEY, () => ({ title: '页面标题' }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { title: '页面标题', imageUrl: '/global.png', path: CURRENT_URL })
  assert.equal(calls, 1, '每次点击只求值一次')

  // 页面只打开了分享、没写标题：默认值函数现算，第二次点击读到最新值
  registerPageShare(PAGE_KEY, () => ({}))
  title = '全局乙'
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { title: '全局乙', imageUrl: '/global.png', path: CURRENT_URL })
  assert.equal(calls, 2, '页面打开时也只在点击那一刻调一次')
})

test('总配置函数返回 null 或抛错：当没有默认值，页面自身字段照常', () => {
  reset()
  const errors = []
  const originalError = console.error
  console.error = (...args) => errors.push(args)
  try {
    setGlobalShare({ defaults: () => null })
    registerPageShare(PAGE_KEY, () => ({ imageUrl: '/page.png' }))
    assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { imageUrl: '/page.png', path: CURRENT_URL })

    setGlobalShare({
      defaults: () => {
        throw new Error('默认值炸了')
      },
    })
    assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { imageUrl: '/page.png', path: CURRENT_URL })
    assert.equal(errors.length, 1, '默认值函数抛错要落日志')
  } finally {
    console.error = originalError
  }
})

test('停止或卸载后分享不再产出内容', () => {
  reset()
  const stopped = registerPageShare(PAGE_KEY, () => ({ title: 'stop' }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { title: 'stop', path: CURRENT_URL })
  releaseShare(stopped)
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined, '停止后不能再分享')

  const unmounted = registerPageShare(PAGE_KEY, () => ({ title: 'unmount' }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { title: 'unmount', path: CURRENT_URL })
  releaseShare(unmounted)
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined, '卸载后不能再分享')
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
  registerPageShare(PAGE_KEY, () => true)
  const result = dispatchShare(PAGE_KEY, { from: 'menu' })
  assert.deepEqual(result, { path: CURRENT_URL })
  assert.equal('title' in result, false, '默认标题不显式传，交给微信')
  assert.equal('imageUrl' in result, false, '默认图片不显式传，截图兜底')
})

test('字段逐级继承与 false 回平台默认；path/params 正确拼接编码', () => {
  reset()
  setGlobalShare({
    defaults: {
      title: '全局标题',
      imageUrl: '/global.png',
      path: '/pages/global/index',
      params: { from: 'global', page: '1' },
    },
  })
  registerPageShare(PAGE_KEY, () => ({
    title: '页面标题',
    imageUrl: false,
    path: false,
    params: false,
  }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    title: '页面标题',
    path: CURRENT_URL,
  }, 'imageUrl/path/params 写 false 跳过总配置回平台默认')

  registerPageShare(PAGE_KEY, () => ({ path: 'pages/custom/index', params: { id: 7, name: 'a b' } }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    title: '全局标题',
    imageUrl: '/global.png',
    path: '/pages/custom/index?id=7&name=a%20b&from=global&page=1',
  }, '未配置字段继承总配置，上层 params 合并在下层之上，path 补前导斜杠并追加 params')

  registerPageShare(PAGE_KEY, () => true)
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' })?.path, '/pages/global/index?from=global&page=1')
})

test('params 跨层合并：同名覆盖、undefined/null 单键删除、false 截断与 paramsReplace 整体替换', () => {
  reset()
  setGlobalShare({
    defaults: { path: '/pages/global/index', params: { invite: 'u-1', channel: 'global', keep: 'yes' } },
  })
  registerPageShare(PAGE_KEY, () => ({
    params: { invite: null, from: 'page', channel: undefined },
    triggers: {
      button: { params: { invite: 'u-2', extra: 1 } },
      replace: { paramsReplace: true, params: { only: 'button' } },
      cut: { params: false },
      replaceEmpty: { paramsReplace: true },
    },
  }))

  // trigger → 页面：同名键上层覆盖，null/undefined 占领并让最终拼接跳过
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    path: '/pages/global/index?from=page&keep=yes',
  }, '页面 params 合并到默认值之上，null/undefined 删除下层同名键')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('button')), {
    path: '/pages/global/index?invite=u-2&extra=1&from=page&keep=yes',
  }, 'trigger 层与页面 / 默认值按层合并，上层同名键覆盖')

  // paramsReplace 只截断它下面的层，不能推翻更高层 trigger 的参数
  assert.deepEqual(dispatchShare(PAGE_KEY, button('replace')), {
    path: '/pages/global/index?only=button',
  }, 'paramsReplace 丢弃更低层 params，只用本层对象')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('cut')), {
    path: '/pages/global/index',
  }, 'trigger 的 params:false 截断页面与默认值，不追加任何参数')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('replaceEmpty')), {
    path: '/pages/global/index?from=page&keep=yes',
  }, '没有同层 params 对象时 paramsReplace 忽略，继续按普通合并')

  // 页面写 paramsReplace：丢弃 defaults，但页面自己的 params 生效
  registerPageShare(PAGE_KEY, () => ({ paramsReplace: true, params: { fresh: 1 } }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    path: '/pages/global/index?fresh=1',
  })

  // 页面 params:false：不追加任何参数
  registerPageShare(PAGE_KEY, () => ({ params: false }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), { path: '/pages/global/index' })
})

test('share transform：求值结果后置改写、自定义字段可见、异常与空返回降级', () => {
  reset()
  const errors = []
  const originalError = console.error
  console.error = (...args) => errors.push(args)
  try {
    let mode = 'wrap'
    setGlobalShare({
      defaults: { title: '全局' },
      transform: ({ result, fields, context }) => {
        if (mode === 'throw') throw new Error('transform 炸了')
        if (mode === 'empty') return
        return {
          ...result,
          title: `${fields.fromPage === 'yes' ? '页面' : '默认'}-${result.title}`,
          path: `/pages/main/init?_to=${encodeURIComponent(`${result.path ?? ''}|${context.from}`)}`,
        }
      },
    })
    registerPageShare(PAGE_KEY, () => ({ title: '详情', path: '/pages/detail/index', viaInit: true, fromPage: 'yes' }))

    assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
      title: '页面-详情',
      path: `/pages/main/init?_to=${encodeURIComponent(`/pages/detail/index|menu`)}`,
    }, 'transform 能读到合并后的自定义字段并改写结果')

    mode = 'throw'
    assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
      title: '详情',
      path: '/pages/detail/index',
    }, 'transform 抛错降级为原结果')
    assert.equal(errors.length, 1, 'transform 抛错落日志')

    mode = 'empty'
    assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
      title: '详情',
      path: '/pages/detail/index',
    }, 'transform 不返回结果时保留原结果')

    mode = 'wrap'
    const registration = registerComponentShare(PAGE_KEY, () => ({
      triggers: { panel: { title: '组件', path: 'pages/panel/index', viaInit: true } },
    }))
    assert.deepEqual(dispatchShare(PAGE_KEY, button('panel')), {
      title: '页面-组件',
      path: `/pages/main/init?_to=${encodeURIComponent(`/pages/panel/index|button`)}`,
    }, '组件 trigger 分享同样走后置钩子')
    releaseShare(registration)
  } finally {
    console.error = originalError
  }

  // 页面未打开分享时 transform 不调用：默认值与 transform 都不能替页面打开分享
  reset()
  let called = 0
  setGlobalShare({
    defaults: { title: '全局' },
    transform: ({ result }) => {
      called += 1
      return result
    },
  })
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined)
  assert.equal(called, 0)
})

test('meta 透传：不参与内置字段解析，按第一层命中原样进入 transform 的 fields.meta', () => {
  reset()
  let seenMeta
  let seenResult
  setGlobalShare({
    defaults: { meta: { viaInit: true, from: 'defaults' } },
    transform: ({ result, fields }) => {
      seenMeta = fields.meta
      seenResult = result
      return result
    },
  })
  registerPageShare(PAGE_KEY, () => ({
    title: '详情',
    path: false,
    meta: { viaInit: true, from: 'page' },
    triggers: {
      poster: { meta: { viaInit: false } },
    },
  }))

  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    title: '详情',
    path: CURRENT_URL,
  }, 'meta 不参与内置结果，path: false 仍回当前页 URL')
  assert.deepEqual(seenResult, { title: '详情', path: CURRENT_URL }, '内置结果不包含 meta')
  assert.deepEqual(seenMeta, { viaInit: true, from: 'page' }, '页面层 meta 覆盖默认值 meta，不跨层合并对象内部键')

  assert.deepEqual(dispatchShare(PAGE_KEY, button('poster')), {
    title: '详情',
    path: CURRENT_URL,
  })
  assert.deepEqual(seenMeta, { viaInit: false }, 'trigger 层 meta 整对象覆盖页面层')

  registerPageShare(PAGE_KEY, () => ({ title: '无透传' }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    title: '无透传',
    path: CURRENT_URL,
  })
  assert.deepEqual(seenMeta, { viaInit: true, from: 'defaults' }, '页面不写 meta 时继承默认值的 meta')
})

test('triggers 按钮覆盖、函数点击时求值并收到上下文；菜单走页面顶层', () => {
  reset()
  let poster = 'poster-v1'
  const seen = []
  registerPageShare(PAGE_KEY, () => ({
    title: '默认标题',
    path: '/pages/goods/index',
    triggers: {
      invite: { title: '邀你拼团' },
      poster: (context) => {
        seen.push(context)
        return { title: `海报 ${poster}`, imageUrl: poster }
      },
    },
  }))
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    title: '默认标题',
    path: '/pages/goods/index',
  })
  assert.deepEqual(dispatchShare(PAGE_KEY, button('invite', { source: 'card' })), {
    title: '邀你拼团',
    path: '/pages/goods/index',
  })
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'button', target: { dataset: { 'share-key': 'invite' } } }), {
    title: '邀你拼团',
    path: '/pages/goods/index',
  }, 'dataset 兼容 data-share-key 原始键名')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('poster')), {
    title: '海报 poster-v1',
    imageUrl: 'poster-v1',
    path: '/pages/goods/index',
  })
  poster = 'poster-v2'
  assert.deepEqual(dispatchShare(PAGE_KEY, button('poster')), {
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
  const state = { count: 1 }
  registerPageShare(PAGE_KEY, () => ({ title: `计数 ${state.count}` }))
  state.count = 2
  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    title: '计数 2',
    path: CURRENT_URL,
  })
})

test('Promise / 非普通对象不被当作分享配置，不启用页面分享', () => {
  reset()
  registerPageShare(PAGE_KEY, () => Promise.resolve({ title: '异步' }))
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined, '返回 Promise 的 resolver 应被忽略')
  registerPageShare(PAGE_KEY, () => new Date())
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined, '非普通对象不当作配置')
})

test('组件配置只按 trigger key 服务组件按钮：继承 trigger→组件顶层→页面顶层→总配置→平台默认', () => {
  reset()
  setGlobalShare({ defaults: { title: '全局', imageUrl: '/global.png', path: '/pages/global/index' } })
  registerPageShare(PAGE_KEY, () => ({
    title: '页面',
    path: '/pages/page/index',
    triggers: { pageBtn: { title: '页面按钮' } },
  }))
  const card = registerComponentShare(PAGE_KEY, () => ({
    title: '组件默认',
    triggers: {
      invite: { imageUrl: '/card.png' },
      poster: () => ({ title: '组件动态' }),
    },
  }))

  assert.deepEqual(dispatchShare(PAGE_KEY, { from: 'menu' }), {
    title: '页面',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '组件配置不污染页面菜单默认')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('pageBtn')), {
    title: '页面按钮',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  })
  assert.deepEqual(dispatchShare(PAGE_KEY, button('invite')), {
    title: '组件默认',
    imageUrl: '/card.png',
    path: '/pages/page/index',
  }, '组件 trigger 覆盖图片、组件顶层补标题，path 继承页面')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('poster')), {
    title: '组件动态',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '未覆盖的图片继续继承总配置')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('unknown')), {
    title: '页面',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '组件没匹配的 key 不把组件默认套到页面按钮上')

  releaseShare(card)
  assert.deepEqual(dispatchShare(PAGE_KEY, button('invite')), {
    title: '页面',
    imageUrl: '/global.png',
    path: '/pages/page/index',
  }, '组件卸载后它的配置不再生效')
})

test('组件不要求页面声明 share；组件动态 state 在点击时读取', () => {
  reset()
  const state = { poster: 'p1' }
  const card = registerComponentShare(PAGE_KEY, () => ({
    title: '组件默认',
    triggers: {
      poster: () => ({ imageUrl: state.poster }),
    },
  }))
  assert.equal(dispatchShare(PAGE_KEY, { from: 'menu' }), undefined, '页面自身仍不分享')
  assert.deepEqual(dispatchShare(PAGE_KEY, button('poster')), {
    title: '组件默认',
    imageUrl: 'p1',
    path: CURRENT_URL,
  })
  state.poster = 'p2'
  assert.deepEqual(dispatchShare(PAGE_KEY, button('poster')), {
    title: '组件默认',
    imageUrl: 'p2',
    path: CURRENT_URL,
  })
  releaseShare(card)
  assert.equal(dispatchShare(PAGE_KEY, button('poster')), undefined, '组件卸载后按钮也不再产出内容')
})

test('页面间按 key 隔离；各自释放只回收自己那一份', () => {
  reset()
  const a = registerPageShare('pages/a', () => ({ title: 'A' }))
  const b = registerPageShare('pages/b', () => ({ title: 'B' }))
  assert.deepEqual(dispatchShare('pages/a', { from: 'menu' }), { title: 'A', path: CURRENT_URL })
  assert.deepEqual(dispatchShare('pages/b', { from: 'menu' }), { title: 'B', path: CURRENT_URL }, '两页各自保留自己的配置')
  releaseShare(a)
  assert.equal(dispatchShare('pages/a', { from: 'menu' }), undefined, '页面卸载后回收本页分享')
  assert.deepEqual(dispatchShare('pages/b', { from: 'menu' }), { title: 'B', path: CURRENT_URL }, '回收一页不影响另一页')
  releaseShare(b)
  assert.equal(dispatchShare('pages/b', { from: 'menu' }), undefined)
})

test('组件双挂载/卸载按 token 回收，不误删同 key 的新组件', () => {
  reset()
  const first = registerComponentShare(PAGE_KEY, () => ({ triggers: { invite: { title: '邀请' } } }))
  const second = registerComponentShare(PAGE_KEY, () => ({ triggers: { invite: { title: '邀请' } } }))
  releaseShare(first)
  assert.deepEqual(dispatchShare(PAGE_KEY, button('invite')), {
    title: '邀请',
    path: CURRENT_URL,
  }, '旧组件卸载不影响新组件')
  releaseShare(second)
  assert.equal(dispatchShare(PAGE_KEY, button('invite')), undefined)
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

test('公开出口 ./share 导出求值与自定义接入 API', async () => {
  reset()
  const { dispatchShare: publicDispatch, hasPageShare: publicHas, createShareHandler } =
    (await import('../dist/share/index.js')).default
  const registration = registerPageShare(PAGE_KEY, () => ({
    title: '公开',
    triggers: { invite: { title: '邀请' } },
  }))
  assert.equal(publicHas(PAGE_KEY), true)
  assert.equal(publicHas('pages/other'), false)
  assert.deepEqual(publicDispatch(PAGE_KEY, { from: 'menu' }), { title: '公开', path: CURRENT_URL })

  const fixed = createShareHandler(PAGE_KEY)
  assert.deepEqual(fixed({ from: 'menu' }), { title: '公开', path: CURRENT_URL })
  assert.deepEqual(fixed(button('invite')), { title: '邀请', path: CURRENT_URL })

  const current = createShareHandler()
  assert.deepEqual(current({ from: 'menu' }), { title: '公开', path: CURRENT_URL }, '不传 pageKey 按当前页身份取')

  releaseShare(registration)
  assert.equal(fixed({ from: 'menu' }), undefined, '未登记页面分享时返回空')
  assert.equal(current({ from: 'menu' }), undefined)
})

test('公开出口与唯一 hook owner：share 细出口、useShare、KitPage 单桥接、createKitApp 总配置', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.exports['./share'], '缺 ./share 细出口')
  assert.match(read('src/share/index.ts'), /export \{ useShare \}/, 'share 出口没导出 useShare')
  assert.match(read('src/share/index.ts'), /dispatchShare.*hasPageShare.*createShareHandler/, 'share 出口没导出点击求值入口')
  assert.match(read('src/share/use-share.ts'), /registerPageShare|registerComponentShare/, 'useShare 没接到注册表')
  assert.match(read('src/share/use-share.ts'), /usePageKey\(\)/, 'useShare 没区分页面树内外作用域')
  assert.doesNotMatch(read('src/share/index.ts'), /@tarojs\/taro/, 'share 出口必须零 Taro')
  assert.doesNotMatch(read('src/share/use-share.ts'), /@tarojs\/taro/, 'share 域必须零 Taro')
  assert.equal((read('src/kit-page/use-page-share.ts').match(/useShareAppMessage\(/g) ?? []).length, 1, 'usePageShare 应是唯一 hook owner')
  assert.doesNotMatch(read('src/kit-page/KitPage.tsx'), /useShareAppMessage\(/, 'KitPage 应复用 usePageShare，不自己注册回调')
  assert.match(read('src/kit-page/index.ts'), /export \{ usePageShare \}/, 'kit-page 出口没导出 usePageShare')
  assert.match(read('src/kit-page/use-page-share.ts'), /hasPageShare\(key\)/, '桥接要按本页登记判定')
  for (const gone of ['registerShareSlot', 'useKitShare', 'byKey', 'overrides', 'variants']) {
    assert.doesNotMatch(read('src/share/index.ts'), new RegExp(`\\b${gone}\\b`), `旧 API 残留：${gone}`)
  }
  const options = read('src/app/options.ts')
  const shareIntegration = read('src/app/integrations/share.ts')
  const app = read('src/app/create-kit-app.tsx')
  assert.match(options, /share\?: KitIntegration<ShareIntegrationOptions>/, 'CreateKitAppOptions 缺 share 集成字段')
  assert.match(shareIntegration, /replay: 'fingerprint'/, 'withShare 应随总指纹重放')
  assert.match(shareIntegration, /setGlobalShare\(/, 'withShare 没写入总配置')
  assert.doesNotMatch(
    shareIntegration,
    /setShareCurrentPagePathProvider|currentPageUrlFromTaro/,
    'withShare 不该覆盖分享 platform provider，当前页 URL 走 core 注入的共享槽',
  )
  assert.match(shareIntegration, /cleanup: \(\) => setGlobalShare\(undefined\)/, 'withShare 缺席时要清空全局配置')
  assert.doesNotMatch(app, /setGlobalShare|setShareCurrentPagePathProvider/, 'core 不该静态引入分享实现')
  assert.match(read('src/share/platform.ts'), /currentPagePath: currentPageUrl/, '分享平台默认应回落共享当前页 URL 槽')
  assert.match(read('src/testing/reset.ts'), /resetShareForTests\(\)/, '测试复位没清分享注册表')
  assert.match(read('src/testing/reset.ts'), /deleteSingleton\('share'\)/, '测试复位没删分享单例')
})

test('插件只对声明分享且没手写 Taro 分享生命周期的本地页面注入 enableShareAppMessage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mptk-share-plugin-'))
  try {
    mkdirSync(join(dir, 'pages'), { recursive: true })
    mkdirSync(join(dir, 'components'), { recursive: true })
    writeFileSync(join(dir, 'pages/declared.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      export default function Home() { useShare({ title: 'x' }); return null }
    `)
    writeFileSync(join(dir, 'pages/plain.tsx'), `export default function Plain() { return null }`)
    writeFileSync(join(dir, 'pages/local-var.tsx'), `
      const share = { title: 'x' }
      export default function Local() { return share }
    `)
    writeFileSync(join(dir, 'pages/import-only.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      export default function ImportOnly(props) { return props.share }
    `)
    // 旧写法（页面基类上的 share 字段）已不再被识别：页面改走 useShare
    writeFileSync(join(dir, 'pages/class-field.tsx'), `
      export default class ClassField {
        public share: undefined = undefined
      }
    `)
    writeFileSync(join(dir, 'pages/comment.tsx'), `
      // useShare({ title: '注释不算' })
      export default function Comment() { return null }
    `)
    writeFileSync(join(dir, 'pages/custom-hook.tsx'), `
      export default function Custom() { return null }
      Custom.onShareAppMessage = () => ({ title: 'own' })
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
      import Card from '../components/card'
      export default function JsxAttr(props) { return <Card\n        share={props.share}\n      /> }
    `)
    writeFileSync(join(dir, 'pages/destructure.tsx'), `
      export default function Destructure(props) { const { share = {} } = props; return share }
    `)
    writeFileSync(join(dir, 'pages/alias-hook.tsx'), `
      import { useShare as useKitShare } from 'mp-taro-kit/share'
      export default function Alias() { useKitShare({ title: 'alias' }); return null }
    `)
    writeFileSync(join(dir, 'pages/local-hook.tsx'), `
      import { useShare } from './my-own-hook'
      export default function Local() { useShare({ title: 'local' }); return null }
    `)
    writeFileSync(join(dir, 'pages/regex-url.tsx'), `
      const url = /https?:\\/\\//; import { useShare } from 'mp-taro-kit/share'
      export default function Regex() { useShare({ title: 'regex' }); return url }
    `)
    writeFileSync(join(dir, 'pages/string-token.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      const sample = 'useShare({ title: "sample" })'
      const hookName = \`onShareAppMessage\`
      export default function StringToken() { return sample + hookName }
    `)
    writeFileSync(join(dir, 'pages/template-call.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      export default function TemplateCall() {
        const text = \`\${useShare({ title: 'tpl' }) ? 'on' : 'off'}\`
        return text
      }
    `)
    writeFileSync(join(dir, 'pages/nested-template.tsx'), `
      const text = \`\${'x'}onShareAppMessage\`
      export default function NestedTemplate() { return text }
    `)
    writeFileSync(join(dir, 'pages/if-regex.tsx'), `
      export default function IfRegex(input) {
        if (input) /{ onShareAppMessage: 1 }/.test(input)
        return null
      }
    `)
    writeFileSync(join(dir, 'pages/division-call.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      const state = { in: 4 }
      export default function Division() {
        const value = state.in/2;useShare({ title: String(value) }); return null
      }
    `)
    writeFileSync(join(dir, 'pages/type-only.tsx'), `
      import { type useShare } from 'mp-taro-kit/share'
      export default function TypeOnly() { useShare({ title: 'type-only' }); return null }
    `)
    writeFileSync(join(dir, 'pages/type-mixed.tsx'), `
      import { type useShare as ignored, useShare } from 'mp-taro-kit/share'
      export default function TypeMixed() { useShare({ title: 'mixed' }); return null }
    `)
    writeFileSync(join(dir, 'pages/wrong-alias.tsx'), `
      import { foo as useShare } from 'mp-taro-kit/share'
      export default function WrongAlias() { useShare({ title: 'wrong' }); return null }
    `)
    writeFileSync(join(dir, 'pages/optional-call.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      export default function OptionalCall() { useShare?.({ title: 'optional' }); return null }
    `)
    writeFileSync(join(dir, 'pages/non-null-call.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      export default function NonNullCall() { useShare!({ title: 'non-null' }); return null }
    `)
    writeFileSync(join(dir, 'pages/member-control.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      const state = { if: () => 2, catch: () => 2 }
      export default function MemberControl() {
        const value = state.if(1) / 2; useShare({ title: String(value) }); return null
      }
    `)
    writeFileSync(join(dir, 'pages/type-annotation.tsx'), `
      interface PageConfig { onShareAppMessage: () => void }
      export default function TypeAnnotation(onShareAppMessage: string) {
        return PageConfig ? onShareAppMessage : null
      }
    `)
    writeFileSync(join(dir, 'pages/colon-config.tsx'), `
      const config = { onShareAppMessage: () => ({ title: 'own' }) }
      export default config
    `)
    writeFileSync(join(dir, 'pages/object-method.tsx'), `
      Page({ onShareAppMessage() { return { title: 'own' } } })
    `)
    writeFileSync(join(dir, 'pages/nested-types.tsx'), `
      interface PageConfig<T extends Base> extends Other { onShareAppMessage(): void }
      type Alias = { onShareAppMessage: () => void }
      type ArrowReturn = () => { onShareAppMessage: () => void }
      function ParamType(cfg: { onShareAppMessage: () => void }) { return cfg }
      function ReturnType(): { onShareAppMessage: () => void } { return null }
      const holder = { method(): { onShareAppMessage: () => void } { return null } }
      export default { PageConfig, Alias, ArrowReturn, ParamType, ReturnType, holder }
    `)
    writeFileSync(join(dir, 'pages/destructure-share.tsx'), `
      function ParamDestructure({ onShareAppMessage: cb }) { return cb }
      function ParamDefault({ onShareAppMessage = cb }) { return onShareAppMessage }
      const { onShareAppMessage: renamed } = props
      const { onShareAppMessage = fallback } = props
      const [{ onShareAppMessage: nested }] = list
      export default { ParamDestructure, ParamDefault, renamed, nested }
    `)
    writeFileSync(join(dir, 'pages/nested-generics.tsx'), `
      type Deep<T extends Bar<Baz>> = { onShareAppMessage: () => void }
      interface Config<T = Bar> { onShareAppMessage(): void }
      interface Bounded<T extends { a?: string }> { onShareAppMessage(): void }
      interface Extended extends Bar<{ a: string }> { onShareAppMessage(): void }
      class Generic<T, U> {}
      type Intersect = { title: string } & { onShareAppMessage: () => void }
      type Union = { title: string } | { onShareAppMessage: () => void }
      type Parenthesized = (Foo & { onShareAppMessage: () => void })
      export default { Deep, Config, Bounded, Extended, Generic, Intersect, Union, Parenthesized }
    `)
    writeFileSync(join(dir, 'pages/member-calls.tsx'), `
      declare const state: any
      state.onShareAppMessage({ title: 'member' })
      state.useShareAppMessage({ title: 'member' })
    `)
    writeFileSync(join(dir, 'pages/deferred-forms.tsx'), `
      function ParamDefaultValue(onShareAppMessage = fallback) { return onShareAppMessage }
      function ParamDefaultObject(cfg = { onShareAppMessage: () => ({}) }) { return cfg }
      function ParamTyped(a, onShareAppMessage: () => void): void { return }
      const ArrowParam = (onShareAppMessage = fallback) => onShareAppMessage
      const ArrowTyped = (a, onShareAppMessage: () => void): void => {}
      const onShareAppMessage = () => ({ title: 'not-config' })
      let otherShare = null
      try { otherShare = 1 } catch (onShareAppMessage = fallback) { otherShare = 2 }
      abstract class Base { abstract onShareAppMessage(): void }
      declare class Declared { onShareAppMessage(): void }
      class SignatureOnly { onShareAppMessage(): void; }
      const holder = { method(a, onShareAppMessage: () => void) { return a } }
      export default {
        ParamDefaultValue, ParamDefaultObject, ParamTyped, ArrowParam, ArrowTyped,
        onShareAppMessage, otherShare, Base, Declared, SignatureOnly, holder,
      }
    `)
    writeFileSync(join(dir, 'pages/method-return-type.tsx'), `
      Page({ onShareAppMessage(): { title: string } { return { title: 'own' } } })
      class Handler { onShareAppMessage(): void { return } }
      export { Handler }
    `)
    writeFileSync(join(dir, 'pages/jsx-text.tsx'), `
      import { useShare } from 'mp-taro-kit/share'
      export default function JsxText({ x }: { x: string }) {
        const v = <View>{x}</View>
        const text = <Text>Don't</Text>
        useShare({ title: 'jsx' })
        return <View>{v}{text}</View>
      }
    `)
    const plugin = createRequire(import.meta.url)(join(root, 'dist/plugin/index.cjs'))
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/declared.tsx')).declares, true)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/plain.tsx')).declares, false)
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/local-var.tsx')).declares, false, '局部变量叫 share 不算声明')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/import-only.tsx')).declares, false, '只导入 useShare 不调用不算声明')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/class-field.tsx')).declares, false,
      'class 字段不再识别，页面改走 useShare')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/comment.tsx')).declares, false, '注释里的 useShare 不算声明')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/custom-hook.tsx')).customHook, true,
      '手写 onShareAppMessage 要认成自定义回调')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/uses-dep.tsx')).declares, false,
      '页面没自己声明分享时不能被依赖图带成「已声明」')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/jsx-attr.tsx')).declares, false, 'JSX 属性 share= 不算页面声明')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/destructure.tsx')).declares, false, '解构默认值 share = {} 不算页面声明')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/alias-hook.tsx')).declares, true, 'useShare 别名导入要认')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/local-hook.tsx')).declares, false, '别的模块的同名 useShare 不认')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/regex-url.tsx')).declares, true,
      '正则字面量里的 // 不能当注释吞掉后续 import / useShare')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/string-token.tsx')).declares, false,
      '字符串里的 useShare( 不算调用')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/string-token.tsx')).customHook, false,
      '字符串 / 模板里的 onShareAppMessage 不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/template-call.tsx')).declares, true,
      '模板插值表达式里的 useShare() 是真实调用')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/nested-template.tsx')).customHook, false,
      '嵌套模板字面片段里的 onShareAppMessage 不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/if-regex.tsx')).customHook, false,
      'if (...) 后的正则字面量不能当标识符')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/division-call.tsx')).declares, true,
      '属性名 .in 后的除号不能吞掉后续 useShare()')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/type-only.tsx')).declares, false,
      'import { type useShare } 是类型导入，不算运行时调用')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/type-mixed.tsx')).declares, true,
      '混写 type 与运行时导入时，运行时 useShare 仍要识别')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/wrong-alias.tsx')).declares, false,
      'import { foo as useShare } 导入的不是本库 useShare，不认同名调用')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/optional-call.tsx')).declares, true,
      '可选调用 useShare?.() 要认')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/non-null-call.tsx')).declares, true,
      '非空断言调用 useShare!() 要认')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/member-control.tsx')).declares, true,
      '成员方法 .if(...) / 2 的除号不能吞掉后续 useShare()')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/type-annotation.tsx')).customHook, false,
      'interface 与函数参数里的 onShareAppMessage: 是类型标注，不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/colon-config.tsx')).customHook, true,
      '对象字面量里的 onShareAppMessage: 仍算手写回调')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/object-method.tsx')).customHook, true,
      '对象字面量里的 onShareAppMessage() 方法仍算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/nested-types.tsx')).customHook, false,
      '泛型 / extends interface、type 别名、参数与返回值类型标注里的 onShareAppMessage 都不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/destructure-share.tsx')).customHook, false,
      '参数与变量解构（含默认值、重命名、数组解构）里的 onShareAppMessage 都不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/nested-generics.tsx')).customHook, false,
      '嵌套泛型 >>、接口泛型默认值/约束对象、extends 泛型实参与交叉/联合/括号类型字面量都不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/member-calls.tsx')).customHook, false,
      '成员方法调用 foo.onShareAppMessage() / foo.useShareAppMessage() 不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/deferred-forms.tsx')).customHook, false,
      '参数默认值/类型注解、箭头参数、变量声明、catch 参数、abstract / declare / 无函数体签名与参数方法类型都不算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/method-return-type.tsx')).customHook, true,
      '带返回类型且有函数体的方法（含对象方法返回类型字面量）仍算手写生命周期')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/jsx-text.tsx')).declares, true,
      'JSX 文本与闭标签之后的真实 useShare() 仍要识别')
    assert.equal(plugin.analyzePageShare(join(dir, 'pages/jsx-text.tsx')).customHook, false,
      'JSX 文本里的撇号不能把后续代码当字符串吞掉')
    // 白名单：页面自身没写 useShare 时，用它显式打开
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
    const stringOnly = [
      'var s = "enableShareAppMessage ="',
      "var inst = Page(createPageConfig(component, 'pages/string-only', {root:{cn:[]}}, {}))",
    ].join('\n')
    const injectedStringOnly = plugin.applyEnableShareAppMessage(stringOnly)
    assert.match(injectedStringOnly, /component\.enableShareAppMessage = true\nvar inst = Page/, '字符串里的 enableShareAppMessage = 不能阻止注入')
    const comparisonOnly = [
      'const ok = component.enableShareAppMessage === true',
      'const fn = () => (enableShareAppMessage => 1)',
      "var inst = Page(createPageConfig(component, 'pages/compare', {root:{cn:[]}}, {}))",
    ].join('\n')
    const injectedComparison = plugin.applyEnableShareAppMessage(comparisonOnly)
    assert.match(injectedComparison, /component\.enableShareAppMessage = true\nvar inst = Page/, '=== 比较与箭头参数不能当既有赋值')
    const templateOnly = [
      'const tpl = `',
      '  var inst = Page(createPageConfig(component, "pages/fake", {}, {}))',
      '`',
      'const value = tpl.length',
    ].join('\n')
    const originalWarn = console.warn
    console.warn = () => {}
    try {
      assert.equal(plugin.applyEnableShareAppMessage(templateOnly, '/abs/page.tsx'), templateOnly,
        '模板字面量里的 Page( 不能当注入点')
    } finally {
      console.warn = originalWarn
    }
    const indented = [
      '    var config = {}',
      "    var inst = Page(createPageConfig(component, 'pages/indented', {root:{cn:[]}}, config || {}))",
    ].join('\n')
    assert.match(
      plugin.applyEnableShareAppMessage(indented),
      /\n {4}component\.enableShareAppMessage = true\n {4}var inst = Page/,
      '注入语句保持原行缩进',
    )
    // 找不到注入点时不许硬拼到文件头（模板一变就是指向不存在标识符的语句）
    const unknownShape = 'const app = createApp()\n'
    assert.equal(plugin.applyEnableShareAppMessage(unknownShape, '/abs/page.tsx'), unknownShape)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
