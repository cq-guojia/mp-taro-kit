/**
 * 从宿主提供的 Taro 对象上解析一个方法。只认自有属性：
 * 裸下标会把 `Object.prototype` 上的 `toString` / `constructor` 当成合法 API 返回。
 * 本文件不 import Taro，Node 自检可直接加载。
 */
export function resolveTaroMethod(
  target: unknown,
  name: string,
): (...args: unknown[]) => unknown {
  // 用自有属性描述符判断，而不是 hasOwnProperty.call：后者会被 biome 的 noPrototypeBuiltins 拦，
  // 而 Object.hasOwn 需要 ES2022 lib，当前 target 是 ES2020。
  const host = (typeof target === 'object' && target !== null) || typeof target === 'function'
  const own = host && Object.getOwnPropertyDescriptor(target as object, name) !== undefined
  const fn = own ? (target as Record<string, unknown>)[name] : undefined
  if (typeof fn !== 'function') {
    throw new Error(
      `[mp-taro-kit/app] Taro.${name} 不存在或当前端不支持；请确认方法名与平台能力`,
    )
  }
  return fn as (...args: unknown[]) => unknown
}
