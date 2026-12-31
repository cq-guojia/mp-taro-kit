// 原生运动原语清单：Taro 模板注册、按需 emit 与 React 薄包装共用唯一真源。
// 只描述通用手势/运动能力，不含任何具体业务语义。
'use strict'

const NATIVE_DIR = 'mptk-native'
const SHARED_CORE = 'shared/motion-core.js'
const BASE_ATTRS = ['class', 'style']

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
  {
    name: 'motion-scroll',
    tag: 'mptk-motion-scroll',
    props: [
      'scroll-y', 'bounces', 'show-scrollbar', 'lower-threshold',
      'overscroll-top-max', 'overscroll-bottom-max', 'soft-max', 'damping',
      'snap-points', 'active-snap', 'snap-duration', 'thresholds', 'progress-max',
      'scroll-to-top-token', 'scroll-duration', 'disabled', 'backdrop-interactive', 'backdrop-background',
      'backdrop-background-size', 'backdrop-fallback-color',
      'header-offset-mode', 'header-height', 'header-collapsed', 'snap-easing',
      'header-overlay', 'header-fade-enabled', 'header-fade-start', 'header-fade-end',
      'header-fade-mode', 'header-bg-color', 'header-border-color', 'scroll-mode',
    ],
    events: ['onMove', 'onThreshold', 'onSettle', 'onScroll', 'onReachbottom', 'onViewport', 'onHeaderstatechange'],
    slots: ['backdrop', 'leading', 'overlay', 'header', 'header-base', 'header-scrolled'],
  },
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

/** 由 JS chunk 源码判断引用了哪些原生标签（精确匹配，不误命中注释外的子串）。 */
function usedComponents(code) {
  if (typeof code !== 'string' || code === '') return []
  return COMPONENTS.filter((component) => code.includes(component.tag))
}

module.exports = {
  NATIVE_DIR,
  SHARED_CORE,
  BASE_ATTRS,
  COMPONENTS,
  attrsOf,
  usedComponents,
}
