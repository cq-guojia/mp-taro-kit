// 本文件由 scripts/icons.mjs 生成，请勿手改。
// 全量图标入口：`库名:图标名` → className。新增图标库自动多一项；宿主自定义库由虚拟模块并入。
import { hostIconPacks, hostIconNamesByPack, hostIconClassNamesByPack } from 'mp-taro-kit/icon/host-packs'
import { iconNames as names0, iconMap as maps0 } from './fonts/common-base/names.js'
import { iconNames as names1, iconMap as maps1 } from './fonts/common-base-color/names.js'
import { iconNames as names2, iconMap as maps2 } from './fonts/common-logo/names.js'
import { iconNames as names3, iconMap as maps3 } from './fonts/common-logo-color/names.js'
import { iconNames as names4, iconMap as maps4 } from './fonts/mp-taro-kit-base/names.js'
import { iconNames as names5, iconMap as maps5 } from './fonts/mp-taro-kit-base-color/names.js'

const builtinPacks: Readonly<Record<string, { baseClass: string; prefix: string }>> = {
  "common.base": { baseClass: 'koc-i-common-base', prefix: 'koc-i-common-base-' },
  "common.base.color": { baseClass: 'koc-i-common-base-c', prefix: 'koc-i-common-base-c-' },
  "common.logo": { baseClass: 'koc-i-common-logo', prefix: 'koc-i-common-logo-' },
  "common.logo.color": { baseClass: 'koc-i-common-logo-c', prefix: 'koc-i-common-logo-c-' },
  "mp-taro-kit.base": { baseClass: 'mptk-i-base', prefix: 'mptk-i-base-' },
  "mp-taro-kit.base.color": { baseClass: 'mptk-i-base-c', prefix: 'mptk-i-base-c-' },
}

const builtinNamesByPack: Readonly<Record<string, readonly string[]>> = {
  "common.base": names0,
  "common.base.color": names1,
  "common.logo": names2,
  "common.logo.color": names3,
  "mp-taro-kit.base": names4,
  "mp-taro-kit.base.color": names5,
}

const builtinClassNamesByPack: Readonly<Record<string, readonly string[]>> = {
  "common.base": Object.keys(maps0),
  "common.base.color": Object.keys(maps1),
  "common.logo": Object.keys(maps2),
  "common.logo.color": Object.keys(maps3),
  "mp-taro-kit.base": Object.keys(maps4),
  "mp-taro-kit.base.color": Object.keys(maps5),
}

/** 已注册的图标库：内置对外库 + 宿主构建期注入的自定义库。 */
export const iconPacks: Readonly<Record<string, { baseClass: string; prefix: string }>> = {
  ...builtinPacks,
  ...hostIconPacks,
}

/** 各库当前图标名清单，供选择器与自检；-dark 变体不在其中。 */
export const iconNamesByPack: Readonly<Record<string, readonly string[]>> = {
  ...builtinNamesByPack,
  ...hostIconNamesByPack,
}

/** iconClass 的已注册名：主轴名 + -dark 变体，二者都从各包 iconMap 来。 */
export const iconClassNamesByPack: Readonly<Record<string, readonly string[]>> = {
  ...builtinClassNamesByPack,
  ...hostIconClassNamesByPack,
}

const warned = new Set<string>()

function warnOnce(key: string, ...parts: string[]): void {
  if (warned.has(key)) return
  warned.add(key)
  console.warn('[mp-taro-kit:icon]', ...parts)
}

/**
 * `库名:图标名` → className，如 `iconClass('common.base:home')`。
 * 库名不可省；未注册或格式不对时返回空串并告警一次，不跨库回落。
 */
export function iconClass(packAndName: string): string {
  const cut = packAndName.indexOf(':')
  if (cut <= 0 || cut === packAndName.length - 1) {
    warnOnce(packAndName, '图标名要写成 库名:图标名：', packAndName)
    return ''
  }
  const id = packAndName.slice(0, cut)
  const pack = iconPacks[id]
  if (pack === undefined) {
    warnOnce(packAndName, '未注册的图标库 ', id, '：', packAndName)
    return ''
  }
  const name = packAndName.slice(cut + 1)
  if (!(iconClassNamesByPack[id] ?? []).includes(name)) {
    warnOnce(packAndName, '未注册的图标名 ', name, '（库 ', id, '）：', packAndName)
    return ''
  }
  return [pack.baseClass, pack.prefix + name].join(' ')
}
