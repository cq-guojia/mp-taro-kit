// 宿主自定义图标库：配置校验、CSS 读取与解析、注册表 / 样式渲染的纯逻辑。
// 不依赖具体构建器；fetch 与 fs 只收在这一层，测试可注入假 fetchText 离线验证。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pxToRpx } from './css-units.mjs'
import { normalizeIconCss } from './icons-css.mjs'
import { parseIcons } from './icons-parse.mjs'
import { ID_PATTERN, isColorId, validateParsed } from './icons-pack.mjs'

const PREFIX_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*-$/
// iconfont 平台复制出的在线链接可能是协议相对 //at.alicdn.com/...css，取用时补 https:。
const REMOTE_CSS_PATTERN = /^(?:https:)?\/\/[^\s]+\.css(?:[?#][^\s]*)?$/
const LOCAL_CSS_PATTERN = /^(?:\.\/|\.\.\/)?[^\s:]+\.css$/
const PACK_KEYS = ['id', 'source', 'prefix']

export function isLocalCss(source) {
  return !REMOTE_CSS_PATTERN.test(source)
}

function remoteUrlOf(source) {
  return source.startsWith('//') ? `https:${source}` : source
}

/** 宿主 icons.packs 的形状与唯一性；id 不得与内置库重名，避免静默覆盖。 */
export function validateHostPacks(packs, builtinIds) {
  if (!Array.isArray(packs)) throw new Error('[icons] icons.packs 必须是数组')
  const seen = new Set()
  for (const pack of packs) {
    if (pack === null || typeof pack !== 'object' || Array.isArray(pack)) {
      throw new Error('[icons] icons.packs 的每一项必须是对象')
    }
    const unknown = Object.keys(pack).filter((key) => !PACK_KEYS.includes(key))
    if (unknown.length > 0) throw new Error(`[icons] ${pack.id ?? '?'} 含未识别字段：${unknown.join(' / ')}`)
    if (typeof pack.id !== 'string' || !ID_PATTERN.test(pack.id)) {
      throw new Error(`[icons] 非法 id：${pack.id}，应为 命名空间.库名[.color]`)
    }
    if (seen.has(pack.id)) throw new Error(`[icons] 重复 id：${pack.id}`)
    if (builtinIds.has(pack.id)) {
      throw new Error(`[icons] ${pack.id} 与内置图标库重名，请换一个 id`)
    }
    seen.add(pack.id)
    if (typeof pack.source !== 'string'
      || !(REMOTE_CSS_PATTERN.test(pack.source) || LOCAL_CSS_PATTERN.test(pack.source))) {
      throw new Error(`[icons] ${pack.id} 的 source 非法：需为 https:// 或 // 协议相对的 CSS 链接，或相对项目根的本地 .css 路径：${pack.source}`)
    }
    if (typeof pack.prefix !== 'string' || !PREFIX_PATTERN.test(pack.prefix)) {
      throw new Error(`[icons] ${pack.id} 的 prefix 非法：需为以短横结尾的类名前缀：${pack.prefix}`)
    }
    const parts = pack.id.split('.')
    if (parts.length === 3 && parts[2] !== 'color') {
      throw new Error(`[icons] ${pack.id} 第三段只允许 color`)
    }
  }
  return packs
}

async function defaultFetchText(pack, root) {
  if (isLocalCss(pack.source)) {
    const file = path.resolve(root, pack.source)
    try {
      return readFileSync(file, 'utf8')
    } catch {
      throw new Error(`[icons] ${pack.id} 本地 CSS 读取失败：${file}`)
    }
  }
  const url = remoteUrlOf(pack.source)
  let response
  try {
    response = await fetch(url)
  } catch (error) {
    throw new Error(`[icons] ${pack.id} 拉取失败：${url}（${error instanceof Error ? error.message : String(error)}）`)
  }
  if (!response.ok) {
    throw new Error(`[icons] ${pack.id} 拉取失败：${response.status} ${url}`)
  }
  return response.text()
}

/**
 * 逐库读取 CSS、做与内置库同源的生成期校验，返回注册表与样式。
 * 宿主库的图标类前缀未必等于「基础类 + -」（旧 iconfont 项目常见），因此按 pack.prefix 校验。
 */
export async function loadHostIcons(packs, { root, builtinIds, fetchText = defaultFetchText }) {
  validateHostPacks(packs, builtinIds)
  const loaded = []
  for (const pack of packs) {
    const text = await fetchText(pack, root)
    if (!text.includes('@font-face')) {
      throw new Error(`[icons] ${pack.id} 内容里没有 @font-face，source 可能已失效：${pack.source}`)
    }
    const parsed = parseIcons(text)
    validateParsed(pack, parsed, { prefix: pack.prefix })
    const css = normalizeIconCss(pack, text)
    loaded.push({
      id: pack.id,
      baseClass: parsed.baseClass,
      prefix: parsed.prefix,
      iconNames: parsed.icons.map((icon) => icon.name),
      classNames: [...parsed.icons, ...parsed.variants].map((icon) => icon.name),
      colored: isColorId(pack.id),
      css,
      file: isLocalCss(pack.source) ? path.resolve(root, pack.source) : null,
    })
  }
  return loaded
}

/** 宿主图标注册表模块：由 mp-taro-kit/plugin 作为虚拟模块内联进宿主构建。 */
export function renderHostIconRegistry(loaded) {
  const packs = Object.fromEntries(loaded.map((pack) => [pack.id, { baseClass: pack.baseClass, prefix: pack.prefix }]))
  const names = Object.fromEntries(loaded.map((pack) => [pack.id, pack.iconNames]))
  const classes = Object.fromEntries(loaded.map((pack) => [pack.id, pack.classNames]))
  return [
    '// 宿主自定义图标库注册表，由 mp-taro-kit/plugin 构建期生成，请勿手改。',
    `export const hostIconPacks = ${JSON.stringify(packs)}`,
    `export const hostIconNamesByPack = ${JSON.stringify(names)}`,
    `export const hostIconClassNamesByPack = ${JSON.stringify(classes)}`,
    '',
  ].join('\n')
}

/** 宿主图标样式：注入 app-origin；长度已换成 rpx，与主题注入层同口径。 */
export function renderHostIconCss(loaded) {
  if (loaded.length === 0) return ''
  return [
    '/* 宿主自定义图标库样式，由 mp-taro-kit/plugin 构建期注入；@font-face 按需加载。 */',
    ...loaded.map((pack) => `/* ${pack.id} */\n${pxToRpx(pack.css)}`),
  ].join('\n\n')
}
