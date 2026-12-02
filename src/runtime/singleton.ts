/**
 * 兼容转发：跨副本单例的真源在 `utils/singleton.ts`（零依赖，storage 等更底层模块也要用），
 * 这里保留原有出口路径，并把三个函数都转发出去，避免老 import 断链。
 */
export { createSingleton, deleteSingleton, nextGlobalSeq } from '../utils/singleton.js'
