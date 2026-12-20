/**
 * 行为调度清单与参数合并：内部模块，不单独作为公开子路径。
 *
 * 调度项支持字符串组名与 `[组名, 参数?]` 元组混写；参数按浅合并覆盖默认值。
 */
export interface NormalizedBehaviorEntry {
  group: string
  params: unknown
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto = Object.getPrototypeOf(value) as object | null
  return proto === Object.prototype || proto === null
}

/** 单个调度项归一化为 `{ group, params }`；形状非法直接抛带修复指引的 Error。 */
export function normalizeScheduleEntry(entry: unknown, label: string): NormalizedBehaviorEntry {
  if (typeof entry === 'string') {
    if (entry === '') {
      throw new Error(`[mp-taro-kit/behaviors] ${label} 的组名不能为空字符串`)
    }
    return { group: entry, params: undefined }
  }
  if (!Array.isArray(entry)) {
    throw new Error(`[mp-taro-kit/behaviors] ${label} 必须是组名字符串或 [组名, 参数?] 元组`)
  }
  if (entry.length < 1 || entry.length > 2) {
    throw new Error(`[mp-taro-kit/behaviors] ${label} 元组长度只能是 1 或 2`)
  }
  const group: unknown = entry[0]
  const params: unknown = entry[1]
  if (typeof group !== 'string' || group === '') {
    throw new Error(`[mp-taro-kit/behaviors] ${label} 的组名必须是非空字符串`)
  }
  return { group, params }
}

/** 校验并归一化完整调度清单：必须是数组、每项合法、组名不重复。 */
export function normalizeSchedule(value: unknown, label: string): NormalizedBehaviorEntry[] {
  if (!Array.isArray(value)) {
    throw new Error(`[mp-taro-kit/behaviors] ${label} 必须是数组`)
  }
  const out: NormalizedBehaviorEntry[] = []
  const seen = new Set<string>()
  value.forEach((entry, index) => {
    const normalized = normalizeScheduleEntry(entry, `${label}[${String(index)}]`)
    if (seen.has(normalized.group)) {
      throw new Error(`[mp-taro-kit/behaviors] ${label} 里分组 ${normalized.group} 重复`)
    }
    seen.add(normalized.group)
    out.push(normalized)
  })
  return out
}

/** 覆盖参数：两边都是普通对象时做一层浅合并，否则整体替换；不传（undefined）沿用默认。 */
export function mergeBehaviorParams(base: unknown, override: unknown): unknown {
  if (override === undefined) return base
  if (isPlainObject(base) && isPlainObject(override)) return { ...base, ...override }
  return override
}
