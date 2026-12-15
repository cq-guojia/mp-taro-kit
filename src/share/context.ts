import type { KitShareContext } from './types.js'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readTrigger(dataset: Record<string, unknown>): string {
  const value = dataset.shareKey ?? dataset['share-key'] ?? dataset.sharekey
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  return ''
}

/** 把 Taro / 微信传入的分享事件对象规整成内部上下文；缺字段不抛错。 */
export function shareContextFromPayload(payload: unknown): KitShareContext {
  const record = isRecord(payload) ? payload : {}
  const from = record.from === 'button' ? 'button' : 'menu'
  const target = isRecord(record.target) ? record.target : undefined
  const dataset = target !== undefined && isRecord(target.dataset) ? target.dataset : {}
  return {
    from,
    trigger: from === 'button' ? readTrigger(dataset) : '',
    dataset,
  }
}
