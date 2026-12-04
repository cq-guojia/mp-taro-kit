import { getFaces } from './configure.js'
import { isThenable } from '../runtime/thenable.js'

/** 微信能力的统一调用结果：success 只表示调用层没抛错，业务结果看 data。 */
export type WeappResult<T> =
  | { success: true; data: T }
  | { success: false; error: unknown }

/**
 * 方法的类型映射，默认空：库内不枚举任何微信 API。
 * 宿主在自己的 `.d.ts` 里补：
 * ```ts
 * declare module 'mp-taro-kit/core/weapp' {
 *   interface WeappMethods { login: { code: string } }
 * }
 * ```
 * 补过之后 `weapp.call('login')` 不用再手写泛型就能拿到 `data` 类型；
 * 没补的方法仍然可调，`data` 为 `unknown`。
 */
// biome-ignore lint/suspicious/noEmptyInterface: 宿主用 declare module 往里补签名，库内必须保持空
export interface WeappMethods {}

/**
 * 取泛型平台方法入口。未 configure 或宿主没注入 invoke 都属开发者契约违例，
 * 必须抛在 try 外，不能被下面的 catch 吞成 success:false。
 */
function invokeFace(): (name: string, ...args: unknown[]) => unknown {
  const faces = getFaces()
  const invoke = faces.invoke
  if (typeof invoke !== 'function') {
    throw new Error(
      '[mp-taro-kit/core] faces 缺少 invoke()；请使用 createKitApp() 或注入 invoke 平台方法',
    )
  }
  // 方法语法声明的 invoke 允许用 this 读 faces 上其它能力，脱绑定会把 this 丢掉
  return (name, ...args) => invoke.call(faces, name, ...args)
}

/**
 * 异步方法统一入口：只做 try/catch，成功值/错误值原样返回。
 * 不解析 errMsg、不分类、不枚举 API；取消和真失败都由调用方看 error 决定。
 * 参数按位置透传：`weapp.call('setStorageSync', key, data)` 就是 `Taro.setStorageSync(key, data)`。
 */
export function call<K extends keyof WeappMethods>(
  name: K,
  ...args: unknown[]
): Promise<WeappResult<WeappMethods[K]>>
export function call<T = unknown>(name: string, ...args: unknown[]): Promise<WeappResult<T>>
export async function call<T = unknown>(
  name: string,
  ...args: unknown[]
): Promise<WeappResult<T>> {
  const invoke = invokeFace()
  try {
    const out = invoke(name, ...args)
    const data = isThenable(out) ? await out : out
    return { success: true, data: data as T }
  } catch (error) {
    return { success: false, error }
  }
}

/**
 * 同步方法统一入口：立刻返回。只用于 `*Sync` 方法。
 * 命中 thenable 按开发者契约违例抛错，避免把 Promise 当 data 静默返回。
 */
export function callSync<K extends keyof WeappMethods>(
  name: K,
  ...args: unknown[]
): WeappResult<WeappMethods[K]>
export function callSync<T = unknown>(name: string, ...args: unknown[]): WeappResult<T>
export function callSync<T = unknown>(
  name: string,
  ...args: unknown[]
): WeappResult<T> {
  const invoke = invokeFace()
  let out: unknown
  try {
    out = invoke(name, ...args)
  } catch (error) {
    return { success: false, error }
  }
  if (isThenable(out)) {
    // 已经确定要抛开发者错误，先消化这个 Promise 的 reject：
    // 否则异步方法失败时留下未处理的拒绝，宿主只看得到 unhandledRejection。
    void Promise.resolve(out).catch(() => {})
    throw new Error(
      '[mp-taro-kit/core] callSync() 只接受同步方法；异步方法请用 call()',
    )
  }
  return { success: true, data: out as T }
}

export const weapp = { call, callSync }
