import { Children, Fragment, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'

export interface ScrollViewInjection {
  /** 自动生成的内部 id；仅当 ScrollView 自己没写 id 时用。 */
  id: string
  /** 回顶显隐的只读回执。 */
  onScroll: (top: number) => void
  /** 原生导航栏页面开启 scroll-view 的 enable-back-to-top（双击标题栏 / 点状态栏回顶）。 */
  enableBackToTop?: boolean
  /** 默认滚动条显隐（来自 runtime.kitPage.showScrollbar）；仅在 ScrollView 自身未显式传时注入。 */
  showScrollbar?: boolean
}

export interface ScrollViewLookup {
  children: ReactNode
  /** 实际用于 selector query 的 id；null = 没找到，回顶静默无效。 */
  id: string | null
}

/**
 * 在 KitPage 的直接 children 里找第一个 ScrollView，把回顶需要的几样东西注入进去：
 * id（节点查询）、enhanced（ScrollViewContext 仅在增强模式生效）、onScroll（显隐回执）、
 * enableBackToTop（原生导航栏双击回顶，仅注入显式开启时）。
 *
 * - 只认直接子节点，不钻进自定义组件内部——那是调用方的边界，钻进去会误伤。
 * - ScrollView 自己写了 id 就尊重它，只补 enhanced / onScroll。
 * - 找不到就原样返回、id 为 null；调用方点回顶什么也不做，不报错、不隐藏按钮。
 *
 * scrollViewType 由 KitPage 传入 '@tarojs/components' 的 ScrollView：小程序端它就是字符串
 * 'scroll-view'，H5 端是组件 class，两处比较都覆盖，且本模块零平台依赖、可在 Node 真跑。
 */
export function injectFirstScrollView(
  children: ReactNode,
  scrollViewType: unknown,
  injection: ScrollViewInjection,
): ScrollViewLookup {
  let id: string | null = null
  const next = Children.map(children, (child) => {
    if (id !== null || !isValidElement(child)) return child
    if (child.type !== scrollViewType && child.type !== 'scroll-view') return child

    const props = child.props as {
      id?: string
      enableBackToTop?: boolean
      showScrollbar?: boolean
      onScroll?: (event: { detail: { scrollTop: number } }) => void
    }
    id = props.id ?? injection.id
    return cloneElement(child as ReactElement<Record<string, unknown>>, {
      id,
      enhanced: true,
      ...(injection.showScrollbar !== undefined ? { showScrollbar: props.showScrollbar ?? injection.showScrollbar } : {}),
      ...(injection.enableBackToTop === true ? { enableBackToTop: props.enableBackToTop ?? true } : {}),
      onScroll: (event: { detail: { scrollTop: number } }) => {
        injection.onScroll(event.detail.scrollTop)
        props.onScroll?.(event)
      },
    })
  })
  return { children: next, id }
}

/** 内置滚动壳开启时，检测直接子节点里是否还有手写 ScrollView，避免嵌套滚动（穿透 React.Fragment）。 */
export function hasDirectScrollView(children: ReactNode, scrollViewType: unknown): boolean {
  return Children.toArray(children).some((child) => {
    if (!isValidElement(child)) return false
    if (child.type === scrollViewType || child.type === 'scroll-view') return true
    if (child.type === Fragment) {
      return hasDirectScrollView((child.props as { children?: ReactNode }).children, scrollViewType)
    }
    return false
  })
}
