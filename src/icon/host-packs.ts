// 宿主自定义图标库注册表的物理 stub：`mp-taro-kit/plugin` 在宿主构建期用虚拟模块替换它。
// 未走插件（如 Node 直接 import dist）时为空，内置图标库不受影响。
export const hostIconPacks: Readonly<Record<string, { baseClass: string; prefix: string }>> = {}
export const hostIconNamesByPack: Readonly<Record<string, readonly string[]>> = {}
export const hostIconClassNamesByPack: Readonly<Record<string, readonly string[]>> = {}
