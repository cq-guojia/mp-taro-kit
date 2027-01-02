// 原生运动原语清单：Taro 模板注册、按需 emit 与 React 薄包装共用唯一真源。
// 只描述通用手势/运动能力，不含任何具体业务语义。
'use strict'

const NATIVE_DIR = 'mptk-native'
const SHARED_CORE = 'shared/motion-core.js'
const BASE_ATTRS = ['class', 'style']

const SCROLL_PROPS = [
  'scroll-y', 'bounces', 'show-scrollbar', 'lower-threshold',
  'overscroll-top-max', 'overscroll-bottom-max', 'soft-max', 'damping',
  'snap-points', 'active-snap', 'snap-duration', 'thresholds', 'progress-max',
  'scroll-to-top-token', 'scroll-duration', 'enable-back-to-top', 'disabled', 'backdrop-interactive', 'backdrop-background',
  'backdrop-background-size', 'backdrop-fallback-color',
  'header-offset-mode', 'header-height', 'header-collapsed', 'snap-easing',
  'header-overlay', 'header-fade-enabled', 'header-fade-start', 'header-fade-end',
  'header-fade-mode', 'header-bg-color', 'header-border-color', 'scroll-mode',
]
const SCROLL_EVENTS = ['onMove', 'onThreshold', 'onSettle', 'onScroll', 'onReachbottom', 'onViewport', 'onHeaderstatechange', 'onHeadertap']
const SCROLL_SLOTS = ['backdrop', 'leading', 'overlay', 'header', 'header-base', 'header-scrolled']

function scrollComponent(name, tag) {
  return { name, tag, props: SCROLL_PROPS, events: SCROLL_EVENTS, slots: SCROLL_SLOTS }
}

const COMPONENTS = [
  {
    name: 'motion-track',
    tag: 'mptk-motion-track',
    props: [
      'axis', 'min', 'max', 'damping', 'snap-points', 'active-snap', 'thresholds', 'disabled',
    ],
    events: ['onMove', 'onThreshold', 'onSettle'],
    slots: [],
  },
  scrollComponent('motion-scroll', 'mptk-motion-scroll'),
  // custom 模式的 worklet / 非 worklet 外壳：首帧即定结构，杜绝挂载后切分支重建含 <slot /> 的 scroll-view。
  scrollComponent('motion-scroll-custom', 'mptk-motion-scroll-custom'),
  scrollComponent('motion-scroll-custom-fallback', 'mptk-motion-scroll-custom-fallback'),
  {
    name: 'motion-scale',
    tag: 'mptk-motion-scale',
    props: ['min-scale', 'max-scale', 'double-tap-scale', 'disabled'],
    events: ['onScale', 'onSettle'],
    slots: [],
  },
  {
    name: 'motion-press',
    tag: 'mptk-motion-press',
    props: ['press-scale', 'long-press-ms', 'enable-double-tap', 'enable-force', 'disabled'],
    events: ['onPress', 'onDoublepress', 'onLongpress', 'onForcepress'],
    slots: [],
  },
]

/** 给 Taro componentConfig.thirdPartyComponents 用的属性集合：class/style + kebab 属性 + 单字驼峰事件。 */
function attrsOf(component) {
  return new Set([...BASE_ATTRS, ...component.props, ...component.events])
}

/** 由 JS chunk 源码判断引用了哪些原生标签（精确词边界匹配，防止前缀标签误命中扩展标签）。 */
function usedComponents(code) {
  if (typeof code !== 'string' || code === '') return []
  return COMPONENTS.filter((component) => {
    const escaped = component.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(code)
  })
}

module.exports = {
  NATIVE_DIR,
  SHARED_CORE,
  BASE_ATTRS,
  COMPONENTS,
  attrsOf,
  usedComponents,
}
