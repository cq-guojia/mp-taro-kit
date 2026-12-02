/**
 * 库内置的 key 前缀默认值。零依赖叶子：storage 层的任何模块都可以读它，
 * 不会为了一个前缀去反向 import 上层 runtime 配置。
 * 与 kit.config.mjs 的 runtime.core.storagePrefix 默认值必须一致，由 scripts/check.mjs 核对。
 */
export const DEFAULT_STORAGE_PREFIX = 'mptk:'
