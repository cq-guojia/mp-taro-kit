import Taro from '@tarojs/taro'
import { resolveTaroMethod } from './taro-method.js'
import { linkAbort } from './abort-link.js'
import type {
  NavigateOptions,
  PageStackEntry,
  PlatformFaces,
  PlatformRequestOptions,
  PlatformResponse,
} from '../platform/faces.js'

function urlOf(options: NavigateOptions): string {
  if (options.params === undefined) return options.url
  const query = Object.keys(options.params)
    .filter((key) => options.params?.[key] !== undefined)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(options.params?.[key]))}`)
    .join('&')
  if (query === '') return options.url
  return `${options.url}${options.url.includes('?') ? '&' : '?'}${query}`
}

/**
 * 用 Taro 原生 API 生成平台 faces。业务差异（request 的 baseURL / 鉴权等）
 * 用 overrides 覆盖；未被覆盖的一律走 Taro 默认实现。任意外部微信方法走
 * `invoke`，仍由本文件统一解析，库内不出现第二个 Taro 入口。
 * 本文件是 Taro → faces 的唯一翻译点；app 层其它文件也直接 import Taro，app/index.ts 不引用。
 */
export function createTaroFaces(overrides: Partial<PlatformFaces> = {}): PlatformFaces {
  const defaults: PlatformFaces = {
    request: <T>(options: PlatformRequestOptions): Promise<PlatformResponse<T>> => {
      const task = Taro.request({
        url: options.url,
        method: options.method,
        data: options.data,
        header: options.header,
        timeout: options.timeout,
        dataType: options.dataType,
        responseType: options.responseType,
        enableCache: options.enableCache,
      } as unknown as Parameters<typeof Taro.request>[0])
      const promise = task.then((res) => ({
        statusCode: res.statusCode,
        data: res.data as T,
        header: res.header as Record<string, string> | undefined,
      }))
      linkAbort(options.signal, () => task.abort(), promise)
      return promise as unknown as Promise<PlatformResponse<T>>
    },
    upload: (options) => {
      const task = Taro.uploadFile({
        url: options.url,
        filePath: options.filePath,
        name: options.name,
        header: options.header,
        formData: options.formData,
        timeout: options.timeout,
      } as unknown as Parameters<typeof Taro.uploadFile>[0])
      const response = task.then((res) => ({
        statusCode: res.statusCode,
        data: res.data,
        header: res.header as Record<string, string> | undefined,
      }))
      linkAbort(options.signal, () => task.abort(), response)
      return {
        task: {
          abort: () => task.abort(),
          onProgressUpdate: (listener) => task.onProgressUpdate((event) => {
            listener({
              progress: event.progress,
              totalBytesSent: event.totalBytesSent,
              totalBytesExpectedToSend: event.totalBytesExpectedToSend,
            })
          }),
        },
        response,
      }
    },
    navigateTo: (options) => Taro.navigateTo({ url: urlOf(options) }),
    redirectTo: (options) => Taro.redirectTo({ url: urlOf(options) }),
    switchTab: (options) => Taro.switchTab({ url: urlOf(options) }),
    reLaunch: (options) => Taro.reLaunch({ url: urlOf(options) }),
    navigateBack: (delta) => Taro.navigateBack({ delta }),
    getPageStack: () => Taro.getCurrentPages() as unknown as readonly PageStackEntry[],
    invoke: (name, ...args) => resolveTaroMethod(Taro, name).apply(Taro, args),
  }
  return { ...defaults, ...overrides }
}
