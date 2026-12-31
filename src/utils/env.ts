/** 平台环境判定（内部工具，不对外导出）：webapp / 基础库版本真源。 */

interface WeappGlobal {
  wx?: {
    getAppBaseInfo?: () => { SDKVersion?: unknown } | undefined
    getSystemInfoSync?: () => { SDKVersion?: unknown } | undefined
  }
}

/**
 * 是否微信小程序运行环境。
 * - Taro 多端构建会静态替换 `process.env.TARO_ENV`（H5 为 `'h5'`）；
 * - 未经 Taro 处理的测试 / 直跑环境回落到全局 `wx` 存在性判定，默认按非 weapp（HTML 兜底）。
 */
declare const process: { env?: { TARO_ENV?: string } } | undefined

export function isWeappEnv(): boolean {
  let env: unknown
  try {
    env = typeof process !== 'undefined' ? process.env?.TARO_ENV : undefined
  } catch {
    env = undefined
  }
  if (typeof env === 'string' && env !== '') return env === 'weapp'
  return typeof (globalThis as WeappGlobal).wx !== 'undefined'
}

/** 读取微信基础库版本号（如 `3.4.0`）；读不到返回空串。 */
export function readBaseLibVersion(): string {
  const wxObj = (globalThis as WeappGlobal).wx
  try {
    const info = wxObj?.getAppBaseInfo?.()
    if (info && typeof info.SDKVersion === 'string' && info.SDKVersion.trim() !== '') return info.SDKVersion.trim()
  } catch {
    // 低版本基础库缺该接口，继续回退
  }
  try {
    const info = wxObj?.getSystemInfoSync?.()
    if (info && typeof info.SDKVersion === 'string' && info.SDKVersion.trim() !== '') return info.SDKVersion.trim()
  } catch {
    // ignore
  }
  return ''
}

function parseVersion(version: string): number[] | null {
  if (!/^\d+(?:\.\d+)*$/.test(version)) return null
  return version.split('.').map(Number)
}

/** 当前基础库版本是否 >= target（按数字段比较，缺位补 0）；版本缺失或非法按不满足处理。 */
export function baseLibAtLeast(target: string): boolean {
  const current = parseVersion(readBaseLibVersion())
  const want = parseVersion(target)
  if (current === null || want === null) return false
  const length = Math.max(current.length, want.length)
  for (let i = 0; i < length; i += 1) {
    const a = current[i] ?? 0
    const b = want[i] ?? 0
    if (a !== b) return a > b
  }
  return true
}
