/**
 * @tarojs/components 的极薄直通桩源码：丢掉 hoverClass / catchMove 等交互属性，
 * 只保留结构、class、id、style 与供断言的透传属性（scroll-y / scroll-x / enhanced / show-scrollbar / overflow / max-lines / indicator-dots / mode）。
 * 标签前缀可配：SSR 用原生小写标签，DOM 用 `mptk-` 前缀让 React 当成自定义元素、不报未识别标签。
 */
export function makeComponentsStub(reactUrl, prefix = '') {
  const tag = (name) => `${prefix}${name}`
  return `
import { forwardRef, createElement } from ${JSON.stringify(reactUrl)}
const make = (tag) => forwardRef((props, ref) => {
  const { className, style, id, children, scrollY, scrollX, scrollLeft, scrollWithAnimation, enhanced, showScrollbar, overflow, maxLines, indicatorDots, mode, slot } = props
  return createElement(tag, {
    className, id, style, ref,
    ...(slot === undefined ? {} : { slot }),
    ...(scrollY === true ? { 'scroll-y': '' } : {}),
    ...(scrollX === true ? { 'scroll-x': '' } : {}),
    ...(typeof scrollLeft === 'number' ? { 'scroll-left': String(scrollLeft) } : {}),
    ...(typeof scrollWithAnimation === 'boolean' ? { 'scroll-with-animation': String(scrollWithAnimation) } : {}),
    ...(enhanced === true ? { enhanced: '' } : {}),
    ...(typeof showScrollbar === 'boolean' ? { 'show-scrollbar': String(showScrollbar) } : {}),
    ...(overflow === undefined ? {} : { overflow }),
    ...(maxLines === undefined ? {} : { 'max-lines': String(maxLines) }),
    ...(indicatorDots === true ? { 'indicator-dots': '' } : {}),
    ...(mode === undefined ? {} : { mode }),
  }, children)
})
// Taro <Slot name="x"> 编译为 <view slot="x">，桩按编译结果映射。
export const Slot = forwardRef((props, ref) => make(${JSON.stringify(tag('view'))})({
  ...props,
  slot: props.name,
  ref,
}))
export const View = make(${JSON.stringify(tag('view'))})
export const Text = make(${JSON.stringify(tag('text'))})
export const Span = make(${JSON.stringify(tag('span'))})
export const ScrollView = make(${JSON.stringify(tag('scroll-view'))})
export const Button = make(${JSON.stringify(tag('button'))})
export const Image = make(${JSON.stringify(tag('image'))})
export const Swiper = make(${JSON.stringify(tag('swiper'))})
export const SwiperItem = make(${JSON.stringify(tag('swiper-item'))})
export const Canvas = make(${JSON.stringify(tag('canvas'))})
`
}
