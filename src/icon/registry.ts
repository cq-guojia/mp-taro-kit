// 本文件由 scripts/icons.mjs 生成，请勿手改。
// 默认轻量图标入口：只预置库内组件用到的 common.base + 宿主自定义库；其余包由 registry-all 按需并入同一注册表。
import { hostIconPacks, hostIconNamesByPack, hostIconClassNamesByPack } from 'mp-taro-kit/icon/host-packs'
import { createSingleton } from '../utils/singleton.js'
import { iconNames as names0, iconMap as maps0 } from './fonts/common-base/names.js'

interface IconPackMeta { baseClass: string; prefix: string }
interface IconRegistryState {
  packs: Record<string, IconPackMeta>
  namesByPack: Record<string, readonly string[]>
  classNamesByPack: Record<string, readonly string[]>
  warned: Set<string>
}

const builtinPacks: Readonly<Record<string, IconPackMeta>> = {
  "common.base": { baseClass: 'koc-i-common-base', prefix: 'koc-i-common-base-' },
}

const builtinNamesByPack: Readonly<Record<string, readonly string[]>> = {
  "common.base": names0,
}

const builtinClassNamesByPack: Readonly<Record<string, readonly string[]>> = {
  "common.base": Object.keys(maps0),
}

const state = createSingleton<IconRegistryState>('icon-registry', () => ({
  packs: { ...builtinPacks, ...hostIconPacks },
  namesByPack: { ...builtinNamesByPack, ...hostIconNamesByPack },
  classNamesByPack: { ...builtinClassNamesByPack, ...hostIconClassNamesByPack },
  warned: new Set<string>(),
}))
// 宿主注入包与默认包在首次加载本模块时补齐，避免跨副本初始化先后丢失。
Object.assign(state.packs, builtinPacks, hostIconPacks)
Object.assign(state.namesByPack, builtinNamesByPack, hostIconNamesByPack)
Object.assign(state.classNamesByPack, builtinClassNamesByPack, hostIconClassNamesByPack)

/** 已注册的图标库：内置对外库 + 宿主构建期注入的自定义库 + 按需并入的扩展库。 */
export const iconPacks: Readonly<Record<string, IconPackMeta>> = state.packs

/** 各库当前图标名清单，供选择器与自检；-dark 变体不在其中。 */
export const iconNamesByPack: Readonly<Record<string, readonly string[]>> = state.namesByPack

/** iconClass 的已注册名：主轴名 + -dark 变体，二者都从各包 iconMap 来。 */
export const iconClassNamesByPack: Readonly<Record<string, readonly string[]>> = state.classNamesByPack

/** 向共享注册表并入图标包（供 registry-all 等按需入口调用），并清理对应库的旧告警缓存。 */
export function registerIconPacks(
  packs: Readonly<Record<string, IconPackMeta>>,
  namesByPack: Readonly<Record<string, readonly string[]>>,
  classNamesByPack: Readonly<Record<string, readonly string[]>>,
): void {
  Object.assign(state.packs, packs)
  Object.assign(state.namesByPack, namesByPack)
  Object.assign(state.classNamesByPack, classNamesByPack)
  for (const id of Object.keys(packs)) {
    for (const key of state.warned) {
      if (key.startsWith(`${id}:`)) state.warned.delete(key)
    }
  }
}

function warnOnce(key: string, ...parts: string[]): void {
  if (state.warned.has(key)) return
  state.warned.add(key)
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
  const pack = state.packs[id]
  if (pack === undefined) {
    warnOnce(packAndName, '未注册的图标库 ', id, '：', packAndName)
    return ''
  }
  const name = packAndName.slice(cut + 1)
  if (!(state.classNamesByPack[id] ?? []).includes(name)) {
    warnOnce(packAndName, '未注册的图标名 ', name, '（库 ', id, '）：', packAndName)
    return ''
  }
  return [pack.baseClass, pack.prefix + name].join(' ')
}
