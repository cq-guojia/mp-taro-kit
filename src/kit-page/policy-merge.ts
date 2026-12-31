/** 策略三层合并共用的纯辅助：非数组普通对象判断与 undefined / null 跳过取值。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function pick<T>(...values: readonly (T | undefined | null)[]): T | undefined {
  for (const value of values) {
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

export function pickNumber(...values: readonly (number | undefined | null)[]): number | undefined {
  const found = pick(...values)
  return typeof found === 'number' ? found : undefined
}

export function pickBoolean(...values: readonly (boolean | undefined | null)[]): boolean | undefined {
  const found = pick(...values)
  return typeof found === 'boolean' ? found : undefined
}
