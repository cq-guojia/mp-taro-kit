/**
 * 兼容转发：跨副本单例的真源已下沉到 `utils/singleton.ts`（storage 等更底层模块也要用，
 * 放在 store 会逼它们反向依赖）。此文件保留原有路径，避免已有 import 断链。
 */
export { createSingleton, deleteSingleton, nextGlobalSeq } from '../utils/singleton.js'
