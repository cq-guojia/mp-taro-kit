import { createSingleton } from '../../runtime/singleton.js'

interface RouteLock {
  value: boolean
}

function lock(): RouteLock {
  return createSingleton<RouteLock>('core/route-lock', () => ({ value: false }))
}

export function acquireRouteLock(): boolean {
  const state = lock()
  if (state.value) return false
  state.value = true
  return true
}

export function releaseRouteLock(): void {
  lock().value = false
}
