/** 频控核心引擎：规则合并、上下文拼装、并发串行锁与钩子调度。 */
import { getKitConfig } from '../config/kit-config.js'
import { DEFAULT_STORAGE_PREFIX } from '../storage/prefix.js'
import { assertNamespace } from '../storage/namespace.js'
import { createSingleton } from '../utils/singleton.js'
import {
  emptyRecord,
  evaluateRule,
  normalizeRecord,
  recordCompleted,
  recordDismissed,
  recordShown,
  type ResolvedRule,
} from './rules.js'
import {
  createAlwaysStore,
  createLocalStore,
  createSessionStore,
  wrapStore,
  warnFrequency,
  type FrequencyStoreAdapter,
} from './store.js'
import type {
  FrequencyCallOptions,
  FrequencyClient,
  FrequencyConfig,
  FrequencyContext,
  FrequencyDecision,
  FrequencyHandle,
  FrequencyHooks,
  FrequencyRecord,
  FrequencyRule,
  FrequencyScope,
  FrequencyStore,
} from './types.js'

interface ResolvedHooks {
  shouldShow?: FrequencyHooks['shouldShow']
  onShown?: FrequencyHooks['onShown']
  onComplete?: FrequencyHooks['onComplete']
  onSkip?: FrequencyHooks['onSkip']
}

interface Invocation {
  key: string
  rule: ResolvedRule
  hooks: ResolvedHooks
  storageKey: string
  lockKey: string
  ctx: FrequencyContext
  store: FrequencyStoreAdapter
}

interface LockEntry {
  promise: Promise<void>
  release: () => void
  /** 拿锁方已读到的记录快照，供 busy 分支直接返回，不再额外打一次 store.get。 */
  record?: FrequencyRecord
}

interface CustomStoreIdSlot {
  ids: WeakMap<FrequencyStore, number>
  next: number
}

function customStoreIdSlot(): CustomStoreIdSlot {
  return createSingleton<CustomStoreIdSlot>('frequency-custom-store-ids', () => ({
    ids: new WeakMap<FrequencyStore, number>(),
    next: 1,
  }))
}

function storeLockId(store: FrequencyStore): number {
  const slot = customStoreIdSlot()
  let id = slot.ids.get(store)
  if (id === undefined) {
    id = slot.next
    slot.next += 1
    slot.ids.set(store, id)
  }
  return id
}

/**
 * 同 key 的界面引导防止连点 / 重入：同 key 在飞时第二个 tryAcquire 直接返回 busy，不排队重复弹窗；
 * markShown / markCompleted / markDismissed 等写操作则排队串行，保证计数原子递增。
 */
function lockMap(): Map<string, LockEntry> {
  return createSingleton('frequency-locks', () => new Map<string, LockEntry>())
}

function tryLock(lockKey: string): { release: () => void; entry: LockEntry } | null {
  const locks = lockMap()
  if (locks.has(lockKey)) return null
  let resolveEntry: (() => void) | undefined
  const promise = new Promise<void>((resolve) => {
    resolveEntry = resolve
  })
  const entry: LockEntry = {
    promise,
    release: () => {
      resolveEntry?.()
    },
  }
  locks.set(lockKey, entry)
  return {
    entry,
    release: () => {
      if (locks.get(lockKey) === entry) locks.delete(lockKey)
      entry.release()
    },
  }
}

async function waitLock(lockKey: string): Promise<() => void> {
  for (;;) {
    const entry = lockMap().get(lockKey)
    if (entry === undefined) {
      const locked = tryLock(lockKey)
      if (locked !== null) return locked.release
      continue
    }
    await entry.promise
  }
}

function validateKey(key: string): void {
  if (typeof key !== 'string' || key.length === 0) throw new Error('frequency key 必须是非空字符串')
}

// 内层 encodeURIComponent 用于消除 userKey 与 key 之间 `u:` 分隔符的歧义；
// 外层 storage/namespace.ts 的 prefixedKey 会再编码一次（平台键中会出现 `%25`），属预期行为，请勿擅删。
function encodeStorageKey(key: string, userKey?: string): string {
  const encodedKey = encodeURIComponent(key)
  if (typeof userKey === 'string' && userKey.length > 0) {
    return `u:${encodeURIComponent(userKey)}:${encodedKey}`
  }
  return encodedKey
}

function readNow(config: FrequencyConfig): number {
  if (typeof config.now === 'function') {
    try {
      return config.now()
    } catch (error) {
      warnFrequency('now 注入抛错，已回退 Date.now()', error)
    }
  }
  return Date.now()
}

function resolvePrefix(config: FrequencyConfig): string {
  if (typeof config.prefix === 'string') return config.prefix
  const configured = getKitConfig().runtime.storage.prefix
  return typeof configured === 'string' ? configured : DEFAULT_STORAGE_PREFIX
}

function resolveRule(
  config: FrequencyConfig,
  key: string,
  handleOverrides: FrequencyCallOptions | undefined,
  options: FrequencyCallOptions | undefined,
): ResolvedRule {
  const layers: (FrequencyRule | undefined)[] = [config.defaults, config.policies?.[key], handleOverrides, options]
  const pick = <K extends keyof FrequencyRule>(field: K): FrequencyRule[K] | undefined => {
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const value = layers[index]?.[field]
      if (value !== undefined) return value
    }
    return undefined
  }
  const explicitUserKey = pick('userKey')
  let userKey: string | undefined
  if (explicitUserKey !== undefined) {
    userKey = explicitUserKey.length > 0 ? explicitUserKey : undefined
  } else if (typeof config.getUserKey === 'function') {
    try {
      const dynamic = config.getUserKey()
      if (typeof dynamic === 'string' && dynamic.length > 0) userKey = dynamic
    } catch (error) {
      warnFrequency('getUserKey 抛错，已忽略用户标识', error)
    }
  }
  const configuredVersion = pick('version')
  return {
    scope: pick('scope') ?? 'local',
    version: typeof configuredVersion === 'string' && configuredVersion.length > 0 ? configuredVersion : 'v1',
    userKey,
    maxCount: pick('maxCount') ?? 1,
    cooldown: pick('cooldown'),
    windowLimit: pick('windowLimit'),
    stopOnComplete: pick('stopOnComplete') ?? true,
    stopOnDismiss: pick('stopOnDismiss') ?? true,
  }
}

function resolveHooks(
  config: FrequencyConfig,
  handleOverrides: FrequencyCallOptions | undefined,
  options: FrequencyCallOptions | undefined,
): ResolvedHooks {
  const layers: (FrequencyHooks | undefined)[] = [config.hooks, handleOverrides, options]
  const pick = <K extends keyof FrequencyHooks>(field: K): FrequencyHooks[K] | undefined => {
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const value = layers[index]?.[field]
      if (value !== undefined) return value
    }
    return undefined
  }
  return {
    shouldShow: pick('shouldShow'),
    onShown: pick('onShown'),
    onComplete: pick('onComplete'),
    onSkip: pick('onSkip'),
  }
}

function resolveStorage(
  config: FrequencyConfig,
  scope: FrequencyScope,
  namespace: string,
  storageKey: string,
  handleOverrides: FrequencyCallOptions | undefined,
  options: FrequencyCallOptions | undefined,
): { store: FrequencyStoreAdapter; lockKey: string } {
  if (scope === 'always') return { store: createAlwaysStore(), lockKey: `always:${storageKey}` }
  const custom: FrequencyStore | undefined = options?.store ?? handleOverrides?.store ?? config.store
  if (custom !== undefined) {
    return { store: wrapStore(custom), lockKey: `custom:${storeLockId(custom)}:${storageKey}` }
  }
  if (scope === 'session') {
    return {
      store: createSessionStore(namespace),
      lockKey: `session:${encodeURIComponent(namespace)}:${storageKey}`,
    }
  }
  const prefix = resolvePrefix(config)
  return {
    store: createLocalStore({ namespace, resolvePrefix: () => prefix }),
    lockKey: `local:${encodeURIComponent(prefix)}:${encodeURIComponent(namespace)}:${storageKey}`,
  }
}

function handleHookResult(result: unknown, label: string): void {
  if (result === null || (typeof result !== 'object' && typeof result !== 'function')) return
  const thenable = result as { then?: unknown }
  if (typeof thenable.then === 'function') {
    void Promise.resolve(result).catch((error) => warnFrequency(`${label} 钩子抛错`, error))
  }
}

function safeNotify<Args extends unknown[]>(
  label: string,
  hook: ((...args: Args) => unknown) | undefined,
  ...args: Args
): void {
  if (hook === undefined) return
  try {
    handleHookResult(hook(...args), label)
  } catch (error) {
    warnFrequency(`${label} 钩子抛错`, error)
  }
}

async function callShouldShow(
  hook: FrequencyHooks['shouldShow'],
  ctx: FrequencyContext,
  record: FrequencyRecord,
): Promise<boolean> {
  if (hook === undefined) return true
  try {
    const result = await hook(ctx, record)
    return result !== false
  } catch (error) {
    warnFrequency('shouldShow 钩子抛错，按允许处理', error)
    return true
  }
}

async function readDecisionRecord(invocation: Invocation): Promise<FrequencyRecord> {
  const raw = await invocation.store.get(invocation.storageKey)
  return normalizeRecord(raw, invocation.rule.version)
}

async function runCheck(invocation: Invocation): Promise<FrequencyDecision> {
  const record = await readDecisionRecord(invocation)
  if (invocation.rule.scope !== 'always') {
    const reason = evaluateRule(invocation.rule, record, invocation.ctx.now)
    if (reason !== null) {
      safeNotify('onSkip', invocation.hooks.onSkip, reason, record, invocation.ctx)
      return { allowed: false, reason, record }
    }
  }
  if (!(await callShouldShow(invocation.hooks.shouldShow, invocation.ctx, record))) {
    safeNotify('onSkip', invocation.hooks.onSkip, 'blocked-by-hook', record, invocation.ctx)
    return { allowed: false, reason: 'blocked-by-hook', record }
  }
  return { allowed: true, reason: null, record }
}

async function runTryAcquire(invocation: Invocation): Promise<FrequencyDecision> {
  if (invocation.rule.scope === 'always') {
    const decision = await runCheck(invocation)
    if (!decision.allowed) return decision
    const next = recordShown(invocation.rule, emptyRecord(invocation.rule.version), invocation.ctx.now)
    safeNotify('onShown', invocation.hooks.onShown, next, invocation.ctx)
    return { allowed: true, reason: null, record: next }
  }
  const locked = tryLock(invocation.lockKey)
  if (locked === null) {
    const record = lockMap().get(invocation.lockKey)?.record ?? emptyRecord(invocation.rule.version)
    safeNotify('onSkip', invocation.hooks.onSkip, 'busy', record, invocation.ctx)
    return { allowed: false, reason: 'busy', record }
  }
  try {
    const record = await readDecisionRecord(invocation)
    locked.entry.record = record
    const reason = evaluateRule(invocation.rule, record, invocation.ctx.now)
    if (reason !== null) {
      safeNotify('onSkip', invocation.hooks.onSkip, reason, record, invocation.ctx)
      return { allowed: false, reason, record }
    }
    if (!(await callShouldShow(invocation.hooks.shouldShow, invocation.ctx, record))) {
      safeNotify('onSkip', invocation.hooks.onSkip, 'blocked-by-hook', record, invocation.ctx)
      return { allowed: false, reason: 'blocked-by-hook', record }
    }
    const next = recordShown(invocation.rule, record, invocation.ctx.now)
    const written = await invocation.store.set(invocation.storageKey, { ...next })
    if (written) {
      locked.entry.record = next
      safeNotify('onShown', invocation.hooks.onShown, next, invocation.ctx)
    }
    return { allowed: true, reason: null, record: next }
  } finally {
    locked.release()
  }
}

async function runMarkShown(invocation: Invocation): Promise<FrequencyRecord> {
  if (invocation.rule.scope === 'always') {
    const next = recordShown(invocation.rule, emptyRecord(invocation.rule.version), invocation.ctx.now)
    safeNotify('onShown', invocation.hooks.onShown, next, invocation.ctx)
    return next
  }
  const release = await waitLock(invocation.lockKey)
  try {
    const record = await readDecisionRecord(invocation)
    const next = recordShown(invocation.rule, record, invocation.ctx.now)
    const written = await invocation.store.set(invocation.storageKey, { ...next })
    if (written) safeNotify('onShown', invocation.hooks.onShown, next, invocation.ctx)
    return next
  } finally {
    release()
  }
}

async function runMarkCompleted(invocation: Invocation): Promise<FrequencyRecord> {
  if (invocation.rule.scope === 'always') {
    const next = recordCompleted(emptyRecord(invocation.rule.version), invocation.ctx.now)
    safeNotify('onComplete', invocation.hooks.onComplete, next, invocation.ctx)
    return next
  }
  const release = await waitLock(invocation.lockKey)
  try {
    const record = await readDecisionRecord(invocation)
    const next = recordCompleted(record, invocation.ctx.now)
    const written = await invocation.store.set(invocation.storageKey, { ...next })
    if (written) safeNotify('onComplete', invocation.hooks.onComplete, next, invocation.ctx)
    return next
  } finally {
    release()
  }
}

async function runMarkDismissed(invocation: Invocation): Promise<FrequencyRecord> {
  if (invocation.rule.scope === 'always') {
    return recordDismissed(emptyRecord(invocation.rule.version), invocation.ctx.now)
  }
  const release = await waitLock(invocation.lockKey)
  try {
    const record = await readDecisionRecord(invocation)
    const next = recordDismissed(record, invocation.ctx.now)
    await invocation.store.set(invocation.storageKey, { ...next })
    return next
  } finally {
    release()
  }
}

async function runGetRecord(invocation: Invocation): Promise<FrequencyRecord | null> {
  if (invocation.rule.scope === 'always') return null
  const raw = await invocation.store.get(invocation.storageKey)
  if (raw === null) return null
  return normalizeRecord(raw, invocation.rule.version)
}

async function runReset(invocation: Invocation): Promise<void> {
  if (invocation.rule.scope === 'always') return
  const release = await waitLock(invocation.lockKey)
  try {
    if (invocation.store.remove !== undefined) {
      await invocation.store.remove(invocation.storageKey)
      return
    }
    await invocation.store.set(invocation.storageKey, emptyRecord(invocation.rule.version))
  } finally {
    release()
  }
}

export function createFrequency(config: FrequencyConfig = {}): FrequencyClient {
  const namespace = config.namespace ?? 'frequency'
  assertNamespace(namespace)

  const invocationOf = (
    key: string,
    handleOverrides: FrequencyCallOptions | undefined,
    options: FrequencyCallOptions | undefined,
  ): Invocation => {
    validateKey(key)
    const now = readNow(config)
    const rule = resolveRule(config, key, handleOverrides, options)
    const storageKey = encodeStorageKey(key, rule.userKey)
    const ctx: FrequencyContext = Object.freeze({
      key,
      storageKey,
      version: rule.version,
      scope: rule.scope,
      now,
      ...(rule.userKey !== undefined ? { userKey: rule.userKey } : {}),
    })
    const { store, lockKey } = resolveStorage(
      config,
      rule.scope,
      namespace,
      storageKey,
      handleOverrides,
      options,
    )
    return {
      key,
      rule,
      hooks: resolveHooks(config, handleOverrides, options),
      storageKey,
      lockKey,
      ctx,
      store,
    }
  }

  return {
    check: (key, options) => runCheck(invocationOf(key, undefined, options)),
    tryAcquire: (key, options) => runTryAcquire(invocationOf(key, undefined, options)),
    markShown: (key, options) => runMarkShown(invocationOf(key, undefined, options)),
    markCompleted: (key, options) => runMarkCompleted(invocationOf(key, undefined, options)),
    markDismissed: (key, options) => runMarkDismissed(invocationOf(key, undefined, options)),
    getRecord: (key, options) => runGetRecord(invocationOf(key, undefined, options)),
    reset: (key, options) => runReset(invocationOf(key, undefined, options)),
    of: (key, overrides) => {
      validateKey(key)
      const fixed = overrides === undefined ? undefined : { ...overrides }
      const handle: FrequencyHandle = {
        key,
        check: (options) => runCheck(invocationOf(key, fixed, options)),
        tryAcquire: (options) => runTryAcquire(invocationOf(key, fixed, options)),
        markShown: (options) => runMarkShown(invocationOf(key, fixed, options)),
        markCompleted: (options) => runMarkCompleted(invocationOf(key, fixed, options)),
        markDismissed: (options) => runMarkDismissed(invocationOf(key, fixed, options)),
        getRecord: (options) => runGetRecord(invocationOf(key, fixed, options)),
        reset: (options) => runReset(invocationOf(key, fixed, options)),
      }
      return handle
    },
  }
}
