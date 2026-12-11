import { getFaces } from '../platform/configure.js'
import type { PageStackEntry } from '../platform/faces.js'

export function normalizePath(value: string): string {
  const head = value.split(/[?#]/, 1)[0] ?? ''
  return head.replace(/^\/+/, '').replace(/\/+$/, '')
}

export function pagePath(entry: PageStackEntry): string {
  return normalizePath(entry.route ?? entry.path ?? '')
}

export function currentStack(): readonly PageStackEntry[] {
  return getFaces().getPageStack() ?? []
}

export function stackDepth(): number {
  return currentStack().length
}

export function stackPaths(): readonly string[] {
  return currentStack().map(pagePath)
}

export function findInStack(stack: readonly PageStackEntry[], path: string): number {
  return stack.findIndex((entry) => pagePath(entry) === path)
}
