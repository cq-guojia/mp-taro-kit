// 本文件由 scripts/icons.mjs 生成，请勿手改。
// 全量图标入口：向默认共享 registry 并入其余对外图标包，按需引入即可让 <Icon> 解析全部内置库。
import { iconPacks, iconNamesByPack, iconClassNamesByPack, iconClass, registerIconPacks } from './registry.js'
import { iconNames as names0, iconMap as maps0 } from './fonts/common-base-color/names.js'
import { iconNames as names1, iconMap as maps1 } from './fonts/common-logo/names.js'
import { iconNames as names2, iconMap as maps2 } from './fonts/common-logo-color/names.js'
import { iconNames as names3, iconMap as maps3 } from './fonts/mp-taro-kit-base/names.js'
import { iconNames as names4, iconMap as maps4 } from './fonts/mp-taro-kit-base-color/names.js'

registerIconPacks(
  {
    "common.base.color": { baseClass: 'koc-i-common-base-c', prefix: 'koc-i-common-base-c-' },
    "common.logo": { baseClass: 'koc-i-common-logo', prefix: 'koc-i-common-logo-' },
    "common.logo.color": { baseClass: 'koc-i-common-logo-c', prefix: 'koc-i-common-logo-c-' },
    "mp-taro-kit.base": { baseClass: 'mptk-i-base', prefix: 'mptk-i-base-' },
    "mp-taro-kit.base.color": { baseClass: 'mptk-i-base-c', prefix: 'mptk-i-base-c-' },
  },
  {
    "common.base.color": names0,
    "common.logo": names1,
    "common.logo.color": names2,
    "mp-taro-kit.base": names3,
    "mp-taro-kit.base.color": names4,
  },
  {
    "common.base.color": Object.keys(maps0),
    "common.logo": Object.keys(maps1),
    "common.logo.color": Object.keys(maps2),
    "mp-taro-kit.base": Object.keys(maps3),
    "mp-taro-kit.base.color": Object.keys(maps4),
  },
)

export { iconPacks, iconNamesByPack, iconClassNamesByPack, iconClass }
