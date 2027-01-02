import { createResult } from 'js-utils-depot/result'
import type { Result, ResultError } from 'js-utils-depot/result'
import { getFaces } from './platform/configure.js'
import { isThenable } from './utils/thenable.js'

/**
 * 微信能力的统一调用结果，四个入口都返回统一 `Result<T>`。`success` 的判据按入口区分：
 * - `call` / `callSync`：调用层没抛错、没 reject，业务结果看 `data`；
 * - `callOn` / `callOnSync`：平台 success 回调已触发 / 方法正常返回。
 * 失败统一归一为 `ResultError`：`kind: 'native'`，`cause` 保留原始错误，
 * `message` 依次取 `Error.message` / 对象 `errMsg` / `String(error)`。
 */

function errorOf(error: unknown): ResultError {
  let message: string
  if (error instanceof Error) {
    message = error.message
  } else if (
    error !== null &&
    typeof error === 'object' &&
    typeof (error as { errMsg?: unknown }).errMsg === 'string'
  ) {
    message = (error as { errMsg: string }).errMsg
  } else {
    message = String(error)
  }
  return { kind: 'native', message, cause: error }
}

function successOf<T>(data: T): Result<T> {
  const result = createResult<T>()
  result.data = data
  return result
}

function failureOf<T>(error: unknown): Result<T> {
  const result = createResult<T>()
  result.success = false
  result.error = errorOf(error)
  return result
}

/**
 * 方法的类型映射，默认空：库内不枚举任何微信 API。
 * 宿主在自己的 `.d.ts` 里补：
 * ```ts
 * declare module 'mp-taro-kit/native' {
 *   interface NativeMethods { login: { code: string } }
 * }
 * ```
 * 补过之后 `weapp.call('login')` 不用再手写泛型就能拿到 `data` 类型；
 * 没补的方法仍然可调，`data` 为 `unknown`。
 */
// biome-ignore lint/suspicious/noEmptyInterface: 宿主用 declare module 往里补签名，库内必须保持空
export interface NativeMethods {}

/**
 * 取泛型平台方法入口。未 configure 或宿主没注入 invoke 都属开发者契约违例，
 * 必须抛在 try 外，不能被下面的 catch 吞成 success:false。
 */
function invokeFace(): (name: string, ...args: unknown[]) => unknown {
  const faces = getFaces()
  const invoke = faces.invoke
  if (typeof invoke !== 'function') {
    throw new Error(
      '[mp-taro-kit/native] faces 缺少 invoke()；请使用 createKitApp() 或注入 invoke 平台方法',
    )
  }
  // 方法语法声明的 invoke 允许用 this 读 faces 上其它能力，脱绑定会把 this 丢掉
  return (name, ...args) => invoke.call(faces, name, ...args)
}

/**
 * 异步方法统一入口：只做 try/catch，成功值放进 `data`，失败归一成 `ResultError`。
 * 不解析 errMsg、不分类、不枚举 API；取消和真失败都由调用方看 error 决定。
 * 参数按位置透传：`weapp.call('setStorageSync', key, data)` 就是 `Taro.setStorageSync(key, data)`。
 */
function call<K extends keyof NativeMethods>(
  name: K,
  ...args: unknown[]
): Promise<Result<NativeMethods[K]>>
function call<T = unknown>(name: string, ...args: unknown[]): Promise<Result<T>>
async function call<T = unknown>(
  name: string,
  ...args: unknown[]
): Promise<Result<T>> {
  const invoke = invokeFace()
  try {
    const out = invoke(name, ...args)
    const data = isThenable(out) ? await out : out
    return successOf<T>(data as T)
  } catch (error) {
    return failureOf<T>(error)
  }
}

/**
 * 同步方法统一入口：立刻返回。只用于 `*Sync` 方法。
 * 命中 thenable 按开发者契约违例抛错，避免把 Promise 当 data 静默返回。
 */
function callSync<K extends keyof NativeMethods>(
  name: K,
  ...args: unknown[]
): Result<NativeMethods[K]>
function callSync<T = unknown>(name: string, ...args: unknown[]): Result<T>
function callSync<T = unknown>(
  name: string,
  ...args: unknown[]
): Result<T> {
  const invoke = invokeFace()
  let out: unknown
  try {
    out = invoke(name, ...args)
  } catch (error) {
    return failureOf<T>(error)
  }
  if (isThenable(out)) {
    // 已经确定要抛开发者错误，先消化这个 Promise 的 reject：
    // 否则异步方法失败时留下未处理的拒绝，宿主只看得到 unhandledRejection。
    void Promise.resolve(out).catch(() => {})
    throw new Error(
      '[mp-taro-kit/native] callSync() 只接受同步方法；异步方法请用 call()',
    )
  }
  return successOf<T>(out as T)
}

/**
 * 只在「接收对象自己的原型链」上找方法，到 `Object.prototype` 为止：
 * 微信的 manager 可能是自有属性，也可能来自宿主的类实例（方法在原型上），
 * 两者都要认；但 `toString` / `constructor` 这类 `Object.prototype` 上的名字不是 API，
 * 落上去只说明方法名写错，不能当成合法方法调用。函数接收者另有 `Function.prototype`
 * （`bind` / `call` / `apply` 都在上面），同样不是平台能力，一并挡掉。
 *
 * `constructor` 要在遍历前单独挡：类实例的 `constructor` 挂在 `Class.prototype` 上，
 * 停在 `Object.prototype` 拦不到它，`callOn(target, 'constructor')` 会把构造器当方法执行。
 * `__proto__` 同理，写法错误的调用不该读出原型对象。
 */
function resolveOn(target: unknown, method: string): ((...args: unknown[]) => unknown) | undefined {
  if (method === 'constructor' || method === '__proto__') return undefined
  const receiver = (typeof target === 'object' && target !== null) || typeof target === 'function'
  if (!receiver) return undefined
  const stop = typeof target === 'function' ? Function.prototype : Object.prototype
  let cursor: object | null = target as object
  while (cursor !== null && cursor !== stop) {
    if (Object.getOwnPropertyDescriptor(cursor, method) !== undefined) {
      const fn = (cursor as Record<string, unknown>)[method]
      return typeof fn === 'function' ? (fn as (...args: unknown[]) => unknown) : undefined
    }
    cursor = Object.getPrototypeOf(cursor) as object | null
  }
  return undefined
}

function missingMethod<T>(method: string): Result<T> {
  return failureOf<T>(
    new Error(
      `[mp-taro-kit/native] 接收对象上没有方法 ${method}；当前端不支持，或对象没取到（先用 call/callSync 拿 manager）`,
    ),
  )
}

type Settle<T> = (result: Result<T>) => void

/**
 * 观察「返回的 thenable」：只订阅不 await，成功与拒绝都汇到同一个 settle。
 * 返回值不是 thenable 时什么都不做——回调式方法由调用方自己触发 success / fail。
 */
const observeThenable = <T>(out: unknown, settle: Settle<T>): void => {
  if (!isThenable(out)) return
  void Promise.resolve(out).then(
    (res) => settle(successOf<T>(res as T)),
    (error) => settle(failureOf<T>(error)),
  )
}

/**
 * 调用 → 观察，一条单向链，只有一个失败出口。
 * `then` 是取值器时 `isThenable` 会在读取时抛错，它和 `fn.call` 的异常都必须走 settle，
 * 不能让原始错误从 callOn 的 Promise 里逃出去。
 */
const invokeOn = <T>(
  fn: (...args: unknown[]) => unknown,
  target: unknown,
  payload: Record<string, unknown>,
  settle: Settle<T>,
): void => {
  try {
    observeThenable(fn.call(target, payload), settle)
  } catch (error) {
    settle(failureOf<T>(error))
  }
}

/**
 * 对象方法的异步入口。微信有一类能力必须先拿对象再调对象上的方法
 * （`getUserCryptoManager().getLatestUserKey({ success, fail })`，
 * 同理 `getRandomValues` 也是回调式），这类方法不在 `wx` 顶层，
 * 任何「扫 wx 方法名自动转 Promise」的方案都扫不到，只能由调用方把对象交进来——
 * 所以本入口不复用 `invoke`，也不需要宿主注入任何东西。
 *
 * 回调拼装规则与 wx-promise-pro 一致：调用方传的 options 原样保留，库接管 `success` / `fail`，
 * 不修改入参对象（宿主可能复用同一份 options）；调用方自己塞的 `success` / `fail` 不会被调用，
 * 避免一次回调触发两处逻辑。`success` 在这里表示平台 success 回调已触发，
 * 与 `call()` 的「调用层没抛错」不同。
 *
 * 调用异常、以及观察返回值时 `then` 取值器抛出的异常，都收进同一个 `success:false`；
 * callOn 的 Promise 只承载 Result，不会 reject 原始错误。
 *
 * 两条限制必须知道：
 * - 方法既不回调、也不返回 thenable 时会一直等待（没有超时）。同步方法用 `callOnSync`。
 * - 返回值是 thenable 时先到先得（Taro 把 `getLatestUserKey` 声明成 Promise，
 *   微信实际只认回调），避免类型声明与真机不一致时永久挂起。
 */
async function callOn<T = unknown>(
  target: unknown,
  method: string,
  options: Record<string, unknown> = {},
): Promise<Result<T>> {
  let fn: ((...args: unknown[]) => unknown) | undefined
  try {
    fn = resolveOn(target, method)
  } catch (error) {
    // 取值器抛错也按调用失败返回，不让异常从 Result 的契约里逃出去
    return failureOf<T>(error)
  }
  if (fn === undefined) return missingMethod<T>(method)
  return await new Promise<Result<T>>((resolve) => {
    let settled = false
    const settle = (result: Result<T>): void => {
      if (settled) return
      settled = true
      resolve(result)
    }
    const payload: Record<string, unknown> = {
      ...options,
      success: (res: unknown) => settle(successOf<T>(res as T)),
      fail: (err: unknown) => settle(failureOf<T>(err)),
    }
    invokeOn(fn, target, payload, settle)
  })
}

/**
 * 对象方法的同步入口：只用于**确实同步返回结果**的方法，参数按位置原样透传。
 * 回调式方法（`getLatestUserKey` / `getRandomValues`）必须用 `callOn`——
 * 用这里会立刻拿到 `data: undefined`，回调稍后才发生，结果就丢了。
 * 命中 thenable 按开发者契约违例抛错，与 `callSync` 同一口径。
 */
function callOnSync<T = unknown>(
  target: unknown,
  method: string,
  ...args: unknown[]
): Result<T> {
  let fn: ((...args: unknown[]) => unknown) | undefined
  try {
    fn = resolveOn(target, method)
  } catch (error) {
    return failureOf<T>(error)
  }
  if (fn === undefined) return missingMethod<T>(method)
  let out: unknown
  try {
    out = fn.call(target, ...args)
  } catch (error) {
    return failureOf<T>(error)
  }
  if (isThenable(out)) {
    void Promise.resolve(out).catch(() => {})
    throw new Error('[mp-taro-kit/native] callOnSync() 只接受同步方法；异步方法请用 callOn()')
  }
  return successOf<T>(out as T)
}

export { call, callSync, callOn, callOnSync }
const weapp = { call, callSync, callOn, callOnSync }
export default weapp
