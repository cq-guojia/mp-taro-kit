import { useCallback, useEffect, useRef, useState } from 'react'
import { Button as TaroButton, Image, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { nextGlobalSeq } from '../utils/singleton.js'
import type { CSSProperties, ReactNode } from 'react'
// 见 image-popup：入口的样式导入在 Taro + Vite 的 weapp 构建里会被裁，组件模块内再引一次兜住。
import './style/index.css'
import { Button } from '../button/Button.js'
import { Icon, type IconSize } from '../icon/Icon.js'
import {
  Popup,
  type PopupClosePosition,
  type PopupCloseShape,
  type PopupContentPadding,
  type PopupRoundSize,
  type PopupSurface,
} from '../popup/Popup.js'
import {
  cssLength,
  designLengthValue,
} from '../utils/css-length.js'
import {
  needsImageInset,
  pxLength,
  resolveImageHeaderHeight,
  resolveImageShift,
  type EdgeOffset,
} from '../utils/edge-offset.js'
import {
  resolveImageSize,
  resolveRatio,
  type ImageNaturalSize,
  type ImageSizeInput,
} from '../utils/image-size.js'
import type { ImagePopupAction } from '../popup/action-types.js'

/** 头部形态：文字头 / 图片头 / 外伸徽标头。 */
export type ContentPopupVariant = 'title' | 'image' | 'badge'

/** 只做上浮 / 中部 / 底部；左右抽屉不属于内容弹窗，由基础 Popup 裸壳自行定义。 */
export type ContentPopupPosition = 'top' | 'center' | 'bottom'

/**
 * 头部字色/线色方案，表达「头部底色是什么明暗」，库据此反色：
 * - normal：头部无自定义底色（跟随面板），字色跟随主题；
 * - on-light：浅色头背景，字色与线色固定深色，不随主题翻亮；
 * - on-dark：深色头背景，字色与线色固定浅色。
 */
export type ContentPopupHeaderTone = 'normal' | 'on-light' | 'on-dark'

export type ContentPopupBackgroundDirection =
  | 'to-bottom' | 'to-right' | 'to-bottom-right' | 'to-bottom-left'
  | number

/**
 * 纯色字符串（可写 var(--mptk-*)）或渐变。
 * `to` 缺省即从 from 淡出到面板底色；此时可给两个色标位置（0-100）：
 * - `fadeFrom`：起始色保持到百分之几才开始过渡（不给则从 0% 就过渡）；
 * - `fadeTo`：淡出到 to 色在百分之几**结束**（不给则到 100% 才结束）。
 * 两者配合可让颜色只在顶部一段、到分割线之前就完全回到底色。双色渐变忽略这两个参数。
 */
export type ContentPopupBackground =
  | string
  | {
      from: string
      to?: string
      direction?: ContentPopupBackgroundDirection
      fadeFrom?: number
      fadeTo?: number
    }

export type ContentPopupActionsLayout = 'row' | 'column'
export type ContentPopupActionsAlign = 'center' | 'left' | 'right'

/** footer 排布：stack 每项拉通一行（一项即单按钮拉通、多项即竖排）；row 横排、缺省等分或按 ratios 分。 */
export type ContentPopupFooterLayout = 'stack' | 'row'
/** footer 分隔：spaced 用间距、默认无 border；joined 去间距、用 border 分隔，默认带上边线。 */
export type ContentPopupFooterSeparation = 'spaced' | 'joined'

/**
 * footer 配置，优先级高于 actionsLayout / actionsAlign 简写。
 * - divider：footer 与 body 之间的上边线；joined 默认开、spaced 默认关，显式值优先。
 * - dividerColor：覆盖上边线与中间分隔线的颜色，缺省走 --mptk-border。
 * - ratios：仅 row 档生效，与 actions 一一对应的 flex 权重；给了就按权重分配，不给则 spaced 档按内容宽对齐、joined 档等分。
 */
export interface ContentPopupFooterConfig {
  layout?: ContentPopupFooterLayout
  separation?: ContentPopupFooterSeparation
  divider?: boolean
  dividerColor?: string
  ratios?: number[]
}

export type ContentPopupBadgeAlign = 'center' | 'left' | 'right'
export type ContentPopupBadgeRadius = 'none' | 'sm' | 'md' | 'lg' | 'circle' | number | string
/** 外伸徽标预设色：整条渐变随明/暗主题反色（明档深、暗档浅），显式 background 优先。 */
export type ContentPopupBadgeTone = 'blue' | 'green' | 'red' | 'orange'

/**
 * 头部图标四形态（判别联合，消除 string 歧义），title 档与 badge 档共用一份渲染：
 * - icon：库内置图标，name 必须是 `库名:图标名`；size 缺省由所在槽位的 CSS 字号决定；
 * - iconClass：第三方/字体图标，className 可含多个类名，样式由接入方图标库自带；
 * - image：图片，数字宽高按 px、字符串按 CSS 长度；外伸档由容器 aspectFill 裁圆；
 *   chooseAvatar 时用原生 Button openType='chooseAvatar' 包图片，通过 onChooseAvatar 回传 avatarUrl；
 * - glyph：自绘节点（SVG-mask 组件等），尺寸由调用方在节点里自定。
 * color 仅对单色字体图标生效（COLR/CPAL 彩色字形吃不到 color）。
 */
export type ContentPopupHeaderIcon =
  | { kind: 'icon'; name: string; size?: IconSize | number; color?: string }
  | { kind: 'iconClass'; className: string; size?: number | string; color?: string }
  | {
      kind: 'image'
      src: string
      width?: number | string
      height?: number | string
      onClick?: () => void
      /** 微信头像选择能力：内部用原生 Button openType='chooseAvatar' 包图片 */
      chooseAvatar?: boolean
      /** chooseAvatar 成功时回传 avatarUrl */
      onChooseAvatar?: (avatarUrl: string) => void
    }
  | { kind: 'glyph'; node: ReactNode }

/** 头部图片背景：正交于纯色/渐变，走 CSS background-image，不裁切外伸图标。 */
export interface ContentPopupHeaderImage {
  src: string
  mode?: 'cover' | 'contain'
  position?: string
  repeat?: boolean
}

/** 外伸徽标叠位四角：图标中心对准所选角的徽标边界点。 */
export type ContentPopupBadgeOverlayPlacement = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** 叠位分轴偏移：x / y 各自生效，未给的轴按 0 处理。 */
export interface ContentPopupBadgeOverlayOffset {
  x?: number | string
  y?: number | string
}

/** 外伸徽标叠位插槽：节点与外观由宿主控制，底座只负责定位，放在徽标外层不被圆角裁切。 */
export interface ContentPopupBadgeOverlay {
  /** 叠位图标节点：大小 / 颜色 / 样式由宿主自定 */
  node: ReactNode
  /** 四角叠位，默认 bottom-right */
  placement?: ContentPopupBadgeOverlayPlacement
  /** 图标中心相对角点的偏移：正=向内收、负=向外挂；数字 px，字符串按 CSS 长度，可分轴给 {x,y}；默认 0（中心落在角点、半挂出） */
  offset?: number | string | ContentPopupBadgeOverlayOffset
  /** 叠位是否可点：默认 false（只作提示、不拦截头像点击），显式 true 才恢复命中 */
  interactive?: boolean
}

/** 外伸徽标：图标容器（仅 raised 档用）+ 定位，几何与内容正交；外伸形态只带一个标题，不带副标题。 */
export interface ContentPopupBadge {
  content: ContentPopupHeaderIcon
  /** 预设色：默认 blue，明档深渐变 / 暗档浅渐变随主题反色；显式 background 盖过它。 */
  tone?: ContentPopupBadgeTone
  /** 容器尺寸，数字按 px、字符串按 CSS 长度；缺省走 token。 */
  size?: number | string
  radius?: ContentPopupBadgeRadius
  background?: ContentPopupBackground
  /** 徽标外圈的描边：缺省开、宽/色走 token；false 关闭。与 header 的横向分割线是两回事。 */
  border?: false | { width?: number | string; color?: string }
  /** 向上浮出量，默认 50%，参照容器自身高度；走 transform，不接负值。 */
  overlap?: number | string
  /** 有符号微调：x 参照面板宽、y 用 top 承载；center 档 x 也生效。 */
  offset?: { x?: number | string; y?: number | string; anchor?: ContentPopupBadgeAlign }
  /** 四角叠位插槽：放在徽标外层，不受圆角 overflow:hidden 裁切 */
  overlay?: ContentPopupBadgeOverlay
}

/** 图片头：尺寸解析与 ImagePopup 共用一套，几何控制（对齐/偏移）收在图片对象自身。 */
export interface ContentPopupImage extends ImageSizeInput {
  src: string
  onClick?: () => void
  /** 自定义宽度时的水平对齐，默认 center；宽度超出头部时仍按此对齐居中溢出，不被裁。 */
  align?: ContentPopupBadgeAlign
  /** 四向有符号偏移：正=向内收、负=向外伸；数字 px，字符串按 CSS 长度。 */
  offset?: EdgeOffset
}

/** 按钮直接复用 ImagePopup 的文字按钮 / 图片按钮，不另立一套。 */
export type ContentPopupAction = ImagePopupAction

export interface ContentPopupProps {
  open: boolean
  /** 首帧的展开状态；默认 false = 先挂载关闭态、下一帧再展开，见 Popup */
  initialOpen?: boolean
  /** 命令弹窗专用旧别名，等价于 initialOpen=false；新调用方用 initialOpen */
  animateOnMount?: boolean
  /** 退场动画完成后触发一次，见 Popup */
  onExited?: () => void
  position?: ContentPopupPosition
  onClose?: () => void
  variant?: ContentPopupVariant

  // 底座透传
  overlay?: boolean
  overlayTone?: 'dark' | 'light'
  overlayOpacity?: 'thin' | 'default' | 'thick'
  closable?: boolean
  lockScroll?: boolean
  duration?: number
  className?: string
  surface?: PopupSurface
  round?: boolean
  roundSize?: PopupRoundSize
  contentPadding?: PopupContentPadding
  /** 面板宽度：数字按 px、字符串按 CSS 长度；panelStyle.width 显式给时以后者为准。 */
  width?: number | string
  panelStyle?: CSSProperties
  closeable?: boolean
  closeShape?: PopupCloseShape
  closeBorder?: boolean
  closeBackground?: boolean
  closePosition?: PopupClosePosition
  /** 关闭按钮四向微调，叠加在 closePosition 档位之上；正=向内收、负=向外伸。 */
  closeOffset?: EdgeOffset

  // 头部通用
  header?: ReactNode
  /** 头部纯色/渐变；与 headerImage 同给时图片盖在色/渐变之上。 */
  headerBackground?: ContentPopupBackground
  /** 头部图片背景，走 CSS background-image；外伸图标不受裁切。 */
  headerImage?: ContentPopupHeaderImage
  /** 头部底色的明暗：浅底传 on-light 配深字、深底传 on-dark 配浅字；normal 跟随主题。 */
  headerTone?: ContentPopupHeaderTone
  headerDivider?: boolean
  /** 分割线颜色，默认随 headerTone（normal 走 --mptk-border，on-light 走深线，on-dark 走浅线）。 */
  headerDividerColor?: string
  panelBackground?: ContentPopupBackground

  // 头部图标与文案：title 档与 badge 档共用同一套渲染
  /** 四形态图标，优先级高于 glyph / icon；不给时由 glyph、icon 依次回填。 */
  headerIcon?: ContentPopupHeaderIcon
  /** 图标颜色，仅单色字体图标生效；显式传入优先于 headerTone 的字色 token。 */
  iconColor?: string
  /** 固定类型图标专用：给 inline 图标套一个同色细圆环并缩一档字号；不传时 iconColor 只上色、不加框。 */
  iconFramed?: boolean
  /** 旧字段：库内置图标名（库名:图标名），等价于 headerIcon={ kind:'icon', name }。 */
  icon?: string
  /** 旧字段：自绘图标节点，等价于 headerIcon={ kind:'glyph', node }。 */
  glyph?: ReactNode
  /** 主标题（font-lg）；title 档排在图标右侧，image / badge 档排在图形下方的独立标题行。 */
  title?: string
  /** 副标题（font-xs），只用于 title 档；image / badge 档不显示副标题。 */
  subtitle?: string

  // image 档
  image?: ContentPopupImage

  // badge 档：外伸容器 + 四形态内容 + 可选标题，全部收进一个 badge 对象
  badge?: ContentPopupBadge

  // 内容与底部
  children?: ReactNode
  /** 完全自定义底栏，优先于 footerConfig / actions 配置。 */
  footer?: ReactNode
  actions?: ContentPopupAction[]
  /** 旧简写：row | column，等价于 footerConfig.layout 的 row | stack；footerConfig 优先。 */
  actionsLayout?: ContentPopupActionsLayout
  /** 旧简写：仅 spaced + row 档生效。 */
  actionsAlign?: ContentPopupActionsAlign
  /** 底栏排布、分隔与上边线配置，优先于 actionsLayout / actionsAlign。 */
  footerConfig?: ContentPopupFooterConfig

  // 底座交互锁：普通文字弹窗也能用，命令式对话框用它罩住转圈期间
  busy?: boolean
  locked?: boolean
  lockExceptions?: readonly string[]
}

const DEFAULT_CONTAINER_WIDTH = 640

/** 图片头量真实宽的有限重试：与 Segmented 同一套常数，首帧量不到就下一拍，耗尽则退回自然高。 */
const MEASURE_ATTEMPTS = 30
const MEASURE_RETRY_MS = 32

const DEFAULT_GRADIENT_ANGLE = 165

const DIRECTION: Record<Exclude<ContentPopupBackgroundDirection, number>, string> = {
  'to-bottom': '180deg',
  'to-right': '90deg',
  'to-bottom-right': '135deg',
  'to-bottom-left': '225deg',
}

const RADIUS: Record<string, string> = {
  none: 'var(--mptk-radius-none)',
  sm: 'var(--mptk-radius-sm)',
  md: 'var(--mptk-radius-md)',
  lg: 'var(--mptk-radius-lg)',
  circle: '50%',
}

const JUSTIFY: Record<ContentPopupActionsAlign, string> = {
  center: 'center',
  left: 'flex-start',
  right: 'flex-end',
}

/** 图片头水平对齐：header 是 column flex，交叉轴用 align-self；超宽时 flex 居中天然两边溢出。 */
const IMAGE_ALIGN: Record<ContentPopupBadgeAlign, string> = {
  center: 'center',
  left: 'flex-start',
  right: 'flex-end',
}

function backgroundStyle(value: ContentPopupBackground | undefined): CSSProperties | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') return { backgroundColor: value }
  const direction = value.direction
  const angle = typeof direction === 'number'
    ? `${String(direction)}deg`
    : direction === undefined
      ? `${String(DEFAULT_GRADIENT_ANGLE)}deg`
      : DIRECTION[direction]
  // to 缺省即淡出到面板底色（明/暗各一支），真正融进环境；显式传 'transparent' 才淡出到透明。
  const to = value.to ?? 'var(--mptk-surface-elevated)'
  // fadeFrom / fadeTo 只作用于单色渐隐（无显式 to），都是 0-100 的位置：
  //   fadeFrom：起始色保持到 N% 才开始过渡（缺省 0，即立刻过渡）；
  //   fadeTo：到 M% 就淡出到 to 色（缺省 100，即到末端才淡出）。
  // M% 之后 CSS 渐变自动保持 to 色到 100%，于是「到分割线之前已经是底色」。
  // 双色渐变忽略这两个参数。
  if (value.to !== undefined || (value.fadeFrom === undefined && value.fadeTo === undefined)) {
    return { backgroundImage: `linear-gradient(${angle}, ${value.from}, ${to})` }
  }
  const fromEnd = value.fadeFrom ?? 0
  const toStart = value.fadeTo ?? 100
  return {
    backgroundImage: `linear-gradient(${angle}, ${value.from} 0%, ${value.from} ${String(fromEnd)}%, ${to} ${String(toStart)}%)`,
  }
}

function addToPercent(base: string, value: number | string): string {
  if (typeof value === 'number') {
    const abs = cssLength(Math.abs(value))
    return abs === undefined ? base : `calc(${base} ${value < 0 ? '-' : '+'} ${abs})`
  }
  const raw = value.trim()
  const negative = raw.startsWith('-')
  return `calc(${base} ${negative ? '-' : '+'} ${negative ? raw.slice(1) : raw})`
}

/** 单轴偏移：正=向内收（朝徽标中心）、负=向外挂；未给即中心落在角点。 */
function overlayAxisShift(sign: number, offset?: number | string): string {
  const base = `${sign > 0 ? '50%' : '-50%'}`
  if (offset === undefined) return base
  const trimmed = typeof offset === 'number' ? '' : offset.trim()
  const raw = typeof offset === 'number'
    ? cssLength(Math.abs(offset)) ?? ''
    : trimmed.replace(/^[+-]/, '')
  if (raw === '') return base
  const inward = typeof offset === 'number' ? offset >= 0 : !trimmed.startsWith('-')
  const delta = inward ? (sign > 0 ? '-' : '+') : (sign > 0 ? '+' : '-')
  return `calc(${base} ${delta} ${raw})`
}

/**
 * 叠位图标中心锚定所选角的徽标边界点；offset 正=向内收、负=向外挂，支持单值或 {x,y} 分轴。
 * 默认 0 即 translate(±50%, ±50%)，图标中心恰好落在角点上，大小变化中心不变。
 */
function badgeOverlayTransform(
  placement: ContentPopupBadgeOverlayPlacement,
  offset?: number | string | ContentPopupBadgeOverlayOffset,
): string {
  const sx = placement.endsWith('right') ? 1 : -1
  const sy = placement.startsWith('bottom') ? 1 : -1
  const ox = typeof offset === 'object' ? offset.x : offset
  const oy = typeof offset === 'object' ? offset.y : offset
  return `translate(${overlayAxisShift(sx, ox)}, ${overlayAxisShift(sy, oy)})`
}

function badgeRadiusCss(value: ContentPopupBadgeRadius | undefined): string {
  if (value === undefined) return RADIUS.circle
  if (typeof value === 'number') return cssLength(value) ?? RADIUS.circle
  return RADIUS[value] ?? value
}

/**
 * 四形态图标的唯一渲染入口：title 档与 badge 档共用，只靠外层槽位（inline / raised）决定几何。
 * 类名统一为 __lead-*，不再给两档各写一套；尺寸缺省交给所在槽位的 CSS 字号。
 */
function HeaderLead({ content, color }: { content: ContentPopupHeaderIcon; color?: string }) {
  if (content.kind === 'icon') {
    const ink = content.color ?? color
    return (
      <Icon
        name={content.name}
        size={content.size}
        style={ink === undefined ? undefined : { color: ink }}
        className="mptk-content-popup__lead-icon"
      />
    )
  }
  if (content.kind === 'iconClass') {
    const ink = content.color ?? color
    return (
      <Text
        className={`mptk-content-popup__lead-iconclass ${content.className}`}
        style={{
          ...(content.size === undefined ? null : { fontSize: cssLength(content.size) }),
          ...(ink === undefined ? null : { color: ink }),
        }}
      />
    )
  }
  if (content.kind === 'image') {
    const image = (
      <Image
        className="mptk-content-popup__lead-image"
        src={content.src}
        mode="aspectFill"
        onClick={content.onClick}
        style={{
          ...(content.width === undefined ? null : { width: cssLength(content.width) }),
          ...(content.height === undefined ? null : { height: cssLength(content.height) }),
        }}
      />
    )
    return content.chooseAvatar
      ? (
        <TaroButton
          className="mptk-content-popup__lead-avatar-btn"
          openType="chooseAvatar"
          onChooseAvatar={(event: { detail?: { avatarUrl?: string } }) => {
            const url = event.detail?.avatarUrl
            if (typeof url === 'string' && url !== '') content.onChooseAvatar?.(url)
          }}
        >{image}</TaroButton>
      )
      : image
  }
  return <View className="mptk-content-popup__lead-glyph">{content.node}</View>
}

/**
 * 头部内容的唯一渲染入口：图标 + 文案块。
 * raised（外伸徽标）只多一层带几何的盒子；inline（文字头）用无边框的图标槽。
 * 文案块与字号两档完全一致，raised 仅加居中与顶部间距的修饰类。
 */
function HeaderContent({
  lead, raised, tone, wrapStyle, boxStyle, overlay, title, subtitle, color, framed,
}: {
  lead?: ContentPopupHeaderIcon
  raised: boolean
  tone?: ContentPopupBadgeTone
  wrapStyle?: CSSProperties
  boxStyle?: CSSProperties
  overlay?: ContentPopupBadgeOverlay
  title?: string
  subtitle?: string
  color?: string
  framed?: boolean
}) {
  const icon = lead === undefined ? null : <HeaderLead content={lead} color={color} />
  const ringColor = framed && lead !== undefined && (lead.kind === 'icon' || lead.kind === 'iconClass')
    ? lead.color ?? color
    : undefined
  const hasText = title !== undefined || subtitle !== undefined
  return (
    <>
      {icon === null ? null : raised ? (
        <View className="mptk-content-popup__badge-wrap" style={wrapStyle}>
          <View className={`mptk-content-popup__badge mptk-content-popup__badge--tone-${tone ?? 'blue'}`} style={boxStyle}>{icon}</View>
          {overlay === undefined ? null : (
            <View
              className={[
                'mptk-content-popup__badge-overlay',
                `mptk-content-popup__badge-overlay--${overlay.placement ?? 'bottom-right'}`,
                overlay.interactive === true ? 'mptk-content-popup__badge-overlay--interactive' : '',
              ].filter(Boolean).join(' ')}
              style={{ transform: badgeOverlayTransform(overlay.placement ?? 'bottom-right', overlay.offset) }}
            >{overlay.node}</View>
          )}
        </View>
      ) : (
        <View
          className={['mptk-content-popup__lead-slot', framed ? 'mptk-content-popup__lead-slot--framed' : ''].filter(Boolean).join(' ')}
          style={ringColor === undefined ? undefined : { color: ringColor }}
        >{icon}</View>
      )}
      {hasText ? (
        <View className={[
          'mptk-content-popup__title-text',
          raised ? 'mptk-content-popup__title-text--raised' : '',
        ].filter(Boolean).join(' ')}>
          {title !== undefined ? <Text className="mptk-content-popup__title">{title}</Text> : null}
          {subtitle !== undefined ? <Text className="mptk-content-popup__subtitle">{subtitle}</Text> : null}
        </View>
      ) : null}
    </>
  )
}

/** image / badge 档的独立标题槽：不与图形共用一个文案块，有标题才渲染。 */
function Headline({ title }: { title?: string }) {
  if (title === undefined) return null
  return (
    <View className="mptk-content-popup__headline">
      <Text className="mptk-content-popup__title">{title}</Text>
    </View>
  )
}

function isTextAction(action: ContentPopupAction): action is Extract<ContentPopupAction, { text: string }> {
  return 'text' in action
}

function ActionImage({
  action, className, style,
}: {
  action: Extract<ContentPopupAction, { src: string }>
  className?: string
  style?: CSSProperties
}) {
  const [natural, setNatural] = useState<ImageNaturalSize | undefined>(undefined)
  // alt 保留在对外契约里给能渲染它的端；Taro 4 的 weapp image 模板不绑定该属性，这里不假装已渲染。
  const { src, onClick, ...sizeInput } = action
  const size = resolveImageSize(
    { width: 'auto', ...sizeInput },
    { containerWidth: 400, natural },
  )
  const handleLoad = (event: { detail: { width: string | number; height: string | number } }) => {
    const width = Number(event.detail.width)
    const height = Number(event.detail.height)
    if (width <= 0 || height <= 0) return
    if (natural !== undefined && natural.width === width && natural.height === height) return
    setNatural({ width, height })
  }
  return (
    <Image
      className={['mptk-content-popup__action-image', className].filter(Boolean).join(' ')}
      src={src}
      mode={size.mode}
      style={{
        width: size.width,
        ...(size.height === null ? null : { height: cssLength(size.height) }),
        ...style,
      }}
      onLoad={handleLoad}
      onClick={onClick}
    />
  )
}

function renderActions(
  actions: ContentPopupAction[],
  layout: ContentPopupFooterLayout,
  separation: ContentPopupFooterSeparation,
  align: ContentPopupActionsAlign,
  ratios: number[] | undefined,
  dividerColor: string | undefined,
) {
  if (actions.length === 0) return null
  const joined = separation === 'joined'
  // joined 恒等分（无间距靠 border 分隔），spaced 有 ratios 才按比例；否则保留旧「按内容宽 + 对齐」行为。
  const distributed = joined || ratios !== undefined
  const containerStyle: CSSProperties | undefined =
    layout === 'row' && !distributed ? { justifyContent: JUSTIFY[align] } : undefined
  return (
    <View
      className={[
        'mptk-content-popup__actions',
        layout === 'stack'
          ? 'mptk-content-popup__actions--stack mptk-content-popup__actions--column'
          : 'mptk-content-popup__actions--row',
        joined ? 'mptk-content-popup__actions--joined' : 'mptk-content-popup__actions--spaced',
      ].filter(Boolean).join(' ')}
      style={containerStyle}
    >
      {actions.map((action, index) => {
        const divided = joined && index > 0
        const cellStyle: CSSProperties = {}
        if (layout === 'row' && distributed) {
          cellStyle.flexGrow = ratios?.[index] ?? 1
          cellStyle.flexBasis = '0%'
        }
        if (joined && divided && dividerColor !== undefined) {
          if (layout === 'row') cellStyle.borderLeftColor = dividerColor
          else cellStyle.borderTopColor = dividerColor
        }
        const cell = Object.keys(cellStyle).length > 0 ? cellStyle : undefined
        const cellClass = joined ? 'mptk-content-popup__action-cell' : ''
        const dividedClass = divided ? 'mptk-content-popup__action--divided' : ''
        if (isTextAction(action)) {
          const { text, ...buttonProps } = action
          // joined 是与面板融合的文字按钮栏：缺省走 ghost（透明底、无描边），调用方显式 variant 时尊重。
          const variant = joined && buttonProps.variant === undefined ? 'ghost' : buttonProps.variant
          return (
            <Button
              key={index}
              {...buttonProps}
              variant={variant}
              className={[cellClass, dividedClass, buttonProps.className].filter(Boolean).join(' ') || undefined}
              style={cell === undefined ? buttonProps.style : { ...buttonProps.style, ...cell }}
              block={layout === 'stack' ? true : buttonProps.block}
            >{text}</Button>
          )
        }
        return <ActionImage key={index} action={action} className={[cellClass, dividedClass].filter(Boolean).join(' ')} style={cell} />
      })}
    </View>
  )
}

/**
 * 配置式内容弹窗：站在 Popup 底座上，一个 variant 旋钮切换文字头 / 图片头 / 外伸徽标头。
 * 头部、内容、底部都是「配置优先、槽位覆盖」；完全自绘走基础 Popup 的 surface='none' 裸壳。
 */
export function ContentPopup({
  open,
  initialOpen = false,
  animateOnMount = false,
  onExited,
  position = 'center',
  onClose,
  variant = 'title',
  overlay,
  overlayTone,
  overlayOpacity,
  closable,
  lockScroll,
  duration,
  className,
  surface = 'panel',
  round,
  roundSize,
  contentPadding,
  width,
  panelStyle,
  closeable,
  closeShape,
  closeBorder,
  closeBackground,
  closePosition,
  closeOffset,
  header,
  headerBackground,
  headerImage,
  headerTone = 'normal',
  headerDivider,
  headerDividerColor,
  panelBackground,
  headerIcon,
  iconColor,
  iconFramed,
  icon,
  glyph,
  title,
  subtitle,
  image,
  badge,
  children,
  footer,
  actions,
  actionsLayout = 'row',
  actionsAlign = 'center',
  footerConfig,
  busy,
  locked,
  lockExceptions,
}: ContentPopupProps) {
  const [natural, setNatural] = useState<ImageNaturalSize | undefined>(undefined)
  /* 垂直外伸要按图片真实渲染宽反推显示高——JS 拿不到 100% 档的实际像素宽，只能量节点。
     多实例各挂唯一 id；量宽状态与"放弃量"分开，量不到时退回图片自然高、绝不永久隐藏。 */
  const [imageUid] = useState(() => `mptk-cp-img-${String(nextGlobalSeq('content-popup-image'))}`)
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /* 每轮测量一个代次：重开 / 换图 / onLoad 重启后，上一轮已发出的 query 回调一律丢弃，
     否则旧重试会把失败标记盖回成功状态。 */
  const measureGen = useRef(0)

  // 三档位置按传入收敛；只排除左右抽屉，top 现在是合法档。
  const resolvedPosition: ContentPopupPosition =
    position === 'top' || position === 'bottom' ? position : 'center'
  const lead: ContentPopupHeaderIcon | undefined = headerIcon ??
    (glyph !== undefined ? { kind: 'glyph', node: glyph } : undefined) ??
    (icon !== undefined ? { kind: 'icon', name: icon } : undefined)
  const hasBadgeContent = badge !== undefined
  // 文字头的内容（图标 / 备注）才占 header 的内联文案块；纯标题走独立标题行。
  const hasInlineText = variant === 'title' && (lead !== undefined || subtitle !== undefined)
  const hasHeader =
    header !== undefined ||
    (variant === 'title' && (
      hasInlineText ||
      headerBackground !== undefined ||
      headerImage !== undefined ||
      headerDivider !== undefined ||
      headerDividerColor !== undefined ||
      headerTone !== 'normal'
    )) ||
    (variant === 'image' && image !== undefined) ||
    (variant === 'badge' && hasBadgeContent)
  // top 档贴屏幕顶，徽标向上外伸会浮出屏幕，降级为 title 档内联头部（图标 + 标题），不外伸。
  const inlineBadge = variant === 'badge' && resolvedPosition === 'top'
  const headerVariant: ContentPopupVariant = inlineBadge ? 'title' : variant
  // 横向分割线只有带图标/备注的文字头默认开；纯标题、图片头、外伸徽标头都没有，要分隔由调用方显式 headerDivider 打开。
  // 这与徽标容器外圈那道描边（badge.border）是两回事。
  const showDivider = headerDivider ?? (headerDividerColor !== undefined || (hasInlineText && headerVariant === 'title'))
  // 纯标题 / 图片头 / 外伸徽标头的标题都是独立一行：居中、同字号，且不进 header。
  const hasHeadline = title !== undefined && header === undefined && !hasInlineText
  const hasFooter = footer !== undefined || (actions !== undefined && actions.length > 0)

  // footer 最终配置：专名 > 旧简写。layout 把 column 映射到 stack；joined 默认带上边线，spaced 默认不带。
  const footerLayout: ContentPopupFooterLayout = footerConfig?.layout ?? (actionsLayout === 'column' ? 'stack' : 'row')
  const footerSeparation: ContentPopupFooterSeparation = footerConfig?.separation ?? 'spaced'
  const footerJoined = footerSeparation === 'joined'
  const footerDivider = footerConfig?.divider ?? footerJoined
  const footerDividerColor = footerConfig?.dividerColor
  const footerRatios = footerConfig?.ratios

  // 徽标外伸：浮出量走 transform（百分比参照容器自身）、有符号微调走 left/right/top，不用负 margin（Skyline 不支持）。
  const badgeAnchor = badge?.offset?.anchor ?? 'center'
  const overlap = badge?.overlap === undefined ? '50%' : cssLength(badge.overlap) ?? '50%'
  const offsetX = badge?.offset?.x === undefined ? undefined : cssLength(badge.offset.x)
  const offsetY = badge?.offset?.y === undefined ? undefined : cssLength(badge.offset.y)
  const badgeSizeCss = badge?.size === undefined ? undefined : cssLength(badge.size)
  // 显式纯色要盖掉 tone 预设渐变：背景图绘制在背景色之上，只给 backgroundColor 会被盖住。
  const badgeBg = backgroundStyle(badge?.background)
  const badgeBgStyle: CSSProperties | undefined = badgeBg === undefined
    ? undefined
    : 'backgroundImage' in badgeBg
      ? badgeBg
      : { ...badgeBg, backgroundImage: 'none' }
  // 徽标外圈描边缺省开：宽走组件 token、色走面板底色（SCSS 默认）；false 才关。
  const badgeBorder = badge?.border
  const badgeBorderStyle: CSSProperties = badgeBorder === false
    ? { borderWidth: 0 }
    : {
        borderStyle: 'solid',
        borderWidth: badgeBorder?.width === undefined ? 'var(--mptk-c-content-popup-badge-border-w)' : cssLength(badgeBorder.width),
        ...(badgeBorder?.color === undefined ? null : { borderColor: badgeBorder.color }),
      }
  // 定位挂在外层 badge-wrap：叠位插槽与徽标同级，放在徽标外层不受圆角 overflow:hidden 裁切。
  const badgeWrapStyle: CSSProperties = badge === undefined ? {} : {
    ...(badgeSizeCss === undefined ? null : { width: badgeSizeCss, height: badgeSizeCss }),
    ...(offsetY === undefined ? null : { top: offsetY }),
    ...(badgeAnchor === 'center'
      ? { left: offsetX === undefined ? '50%' : addToPercent('50%', offsetX), transform: `translateX(-50%) translateY(-${overlap})` }
      : badgeAnchor === 'left'
        ? { left: offsetX ?? '0px', transform: `translateY(-${overlap})` }
        : { right: offsetX ?? '0px', transform: `translateY(-${overlap})` }),
  }
  const badgeBoxStyle: CSSProperties = badge === undefined ? {} : {
    borderRadius: badgeRadiusCss(badge.radius),
    ...(badgeSizeCss === undefined ? null : { width: badgeSizeCss, height: badgeSizeCss }),
    ...badgeBorderStyle,
    ...badgeBgStyle,
  }

  // 给外伸留在面板内的那一段留高。尺寸/浮出都是可折算的 750 稿值（或百分比）时精确算，否则交给 CSS token 默认档。
  let badgeReserve: string | undefined
  const badgeSizeDesign = badge === undefined ? null : designLengthValue(badge.size)
  if (badge !== undefined && badgeSizeDesign !== null) {
    const rawOverlap = badge.overlap
    const overlapDesign =
      typeof rawOverlap === 'string' && rawOverlap.trim().endsWith('%')
        ? badgeSizeDesign * parseFloat(rawOverlap) / 100
        : (designLengthValue(rawOverlap) ?? badgeSizeDesign * 0.5)
    const shiftYDesign = designLengthValue(badge.offset?.y) ?? 0
    badgeReserve = cssLength(Math.max(badgeSizeDesign - overlapDesign + shiftYDesign, 0))
  }

  /* 图片头默认铺满头部内容区（'100%'，高度仍由原生按比例撑）；这一默认只在调用点给，
     不改 resolveImageSize 的全局默认——那会让 ImagePopup 主体图与图片按钮的面板贴合一起失效。
     调用方显式给 width（含超宽像素）时原样透传，走同一套 resolver，不另起分支。 */
  const sized = image === undefined
    ? undefined
    : resolveImageSize({ ...image, width: image.width ?? '100%' }, { containerWidth: DEFAULT_CONTAINER_WIDTH, natural })

  /* 首帧种子宽：图片 width:'100%' 铺满 header，面板 padding 归零、图片头无左右内距，
     所以未测量时的渲染宽就是面板宽（750 稿 640）。与 Segmented 的 static 轨同源：先用已知真值把几何画对，
     量到真实宽再无感替换，绝不先隐藏再显形。%、vh、var() 等 JS 折不出的宽退回 640 默认 token。 */
  const seededWidth = pxLength(image?.width) ?? pxLength(width) ?? DEFAULT_CONTAINER_WIDTH

  /* 垂直外伸链路：仅 px 数字偏移启用。量图片真实渲染宽（不是面板 320 假宽），配合与 resolver
     同口径的比例算出显示高，再收窄 header。两条件（宽、比例）各自可能先到，都在渲染期派生，
     不需要事件互相触发；量不到时有限重试，耗尽后放弃收窄、图片按自然高显示。 */
  const insetEnabled = variant === 'image' && header === undefined && needsImageInset(image?.offset)
  const imageRatio = image === undefined
    ? null
    : resolveRatio(image, { containerWidth: DEFAULT_CONTAINER_WIDTH, natural })
  const cancelMeasure = useCallback(() => {
    measureGen.current += 1
    if (retryTimer.current !== null) {
      clearTimeout(retryTimer.current)
      retryTimer.current = null
    }
  }, [])

  const measure = useCallback((attempt = 0) => {
    if (!insetEnabled || !open) return
    /* 捕获本轮代次：重试与 query 回调跨帧，旧轮次的结果不能再写状态。 */
    const gen = measureGen.current
    const query = Taro.createSelectorQuery()
    query.select(`#${imageUid}`).boundingClientRect()
    query.exec((res) => {
      if (gen !== measureGen.current) return
      const box = (res[0] ?? null) as { width?: number } | null
      const width = box?.width
      if (width === undefined || width === null || width <= 0) {
        if (attempt < MEASURE_ATTEMPTS) {
          retryTimer.current = setTimeout(() => measure(attempt + 1), MEASURE_RETRY_MS)
        }
        return
      }
      if (retryTimer.current !== null) {
        clearTimeout(retryTimer.current)
        retryTimer.current = null
      }
      setMeasuredWidth(width)
    })
  }, [imageUid, insetEnabled, open])

  useEffect(() => {
    cancelMeasure()
    /* 关闭只是冻结几何：退场动画期间节点仍在，复位宽会撤掉已量到的真实宽，表现为弹窗跳一下。
       复位只在真正开启新一轮测量时做。 */
    if (!insetEnabled || !open) return undefined
    setMeasuredWidth(null)
    /* 图片节点由 Popup 的 usePresence 在 open 变 true 后才挂载；open=false 时量必然扑空，
       还会白耗掉重试预算。open / src / 宽度变化都是新一轮，统一从此入口重启。 */
    const timer = setTimeout(measure, 0)
    return () => {
      clearTimeout(timer)
      cancelMeasure()
    }
  }, [image?.src, sized?.width, measure, insetEnabled, open, cancelMeasure])

  useEffect(() => {
    setNatural(undefined)
  }, [image?.src])

  useEffect(() => {
    if (!insetEnabled) return undefined
    const onResize = (): void => { measure() }
    Taro.onWindowResize(onResize)
    return () => { Taro.offWindowResize(onResize) }
  }, [measure, insetEnabled])

  // 量不到时不隐藏、也不留空白：种子宽（750 稿）让几何首帧即终态；测量（设备逻辑 px）只做无感替换。
  const effectiveWidth = measuredWidth ?? seededWidth
  const imageHeaderHeight = insetEnabled
    ? resolveImageHeaderHeight(image?.offset, effectiveWidth, imageRatio, {
        widthUnit: measuredWidth !== null ? 'px' : 'design',
      })
    : undefined
  const imageHidden = sized?.needsNatural === true && natural === undefined

  const handleLoad = (event: { detail: { width: string | number; height: string | number } }) => {
    const width = Number(event.detail.width)
    const height = Number(event.detail.height)
    if (width <= 0 || height <= 0) {
      setNatural(undefined)
      return
    }
    setNatural({ width, height })
    /* 图片晚到时量宽可能已耗尽重试；拿到真实尺寸再量一次，成功回调自己清失败标记。 */
    if (insetEnabled) {
      cancelMeasure()
      measure()
    }
  }

  // 三档内容 + 自定义槽位只是「头部内容」；承载背景与留白的壳统一在下面渲染一层。
  // title 与 badge 共用 HeaderContent（同一份图标四形态 + 同一份文案块），只有 image 是独立的整头图片。
  const headerBody = (() => {
    if (header !== undefined) return header
    if (variant === 'title' && hasInlineText) {
      return <HeaderContent lead={lead} raised={false} title={title} subtitle={subtitle} color={iconColor} framed={iconFramed} />
    }
    if (variant === 'image' && image !== undefined && sized !== undefined) {
      return (
        <Image
          id={insetEnabled ? imageUid : undefined}
          className="mptk-content-popup__image"
          src={image.src}
          mode={sized.mode}
          style={{
            width: sized.width,
            ...(image.align === undefined ? null : { alignSelf: IMAGE_ALIGN[image.align] }),
            ...(image.offset === undefined ? null : resolveImageShift(image.offset)),
            ...(sized.height === null ? null : { height: cssLength(sized.height) }),
            ...(imageHidden ? { opacity: '0' } : null),
          }}
          onLoad={handleLoad}
          onError={() => {
            cancelMeasure()
            setNatural(undefined)
            /* 加载失败即停止测量；几何维持种子宽算出的值，不隐藏图片。 */
          }}
          onClick={image.onClick}
        />
      )
    }
    if (variant === 'badge' && badge !== undefined) {
      // top 档徽标不外伸，按内联图标头渲染；标题走下面独立的 headline，不再塞进图标文案块。
      if (inlineBadge) {
        return <HeaderContent lead={badge.content} raised={false} color={iconColor} />
      }
      return (
        <HeaderContent
          lead={badge.content}
          raised
          tone={badge.tone}
          wrapStyle={badgeWrapStyle}
          boxStyle={badgeBoxStyle}
          overlay={badge.overlay}
          color={iconColor}
        />
      )
    }
    return null
  })()

  const headerClassName = [
    'mptk-content-popup__header',
    `mptk-content-popup__header--${headerVariant}`,
    headerTone === 'normal' ? '' : `mptk-content-popup__header--${headerTone}`,
    showDivider ? 'mptk-content-popup__header--divided' : '',
  ].filter(Boolean).join(' ')
  const headerImageStyle: CSSProperties | undefined = headerImage === undefined ? undefined : {
    backgroundImage: `url("${headerImage.src}")`,
    backgroundSize: headerImage.mode ?? 'cover',
    backgroundPosition: headerImage.position ?? 'center',
    backgroundRepeat: headerImage.repeat === true ? 'repeat' : 'no-repeat',
  }
  const headerStyle: CSSProperties = {
    ...backgroundStyle(headerBackground),
    ...headerImageStyle,
    ...(imageHeaderHeight === undefined ? null : { height: imageHeaderHeight }),
    ...(!inlineBadge && variant === 'badge' && badgeReserve !== undefined ? { paddingTop: badgeReserve } : null),
    ...(showDivider && headerDividerColor !== undefined ? { borderBottomColor: headerDividerColor } : null),
  }

  // 徽标外伸后，面板内 top-* 档的关闭叉会压在徽标上，回落到外置档；
  // 默认关闭位统一走中线：top / center 外下中，bottom 外上中，与底座 DEFAULT 一致。
  const resolvedClosePosition: PopupClosePosition | undefined = (() => {
    if (closePosition !== undefined) {
      if (
        variant === 'badge'
        && (closePosition.startsWith('top-') || closePosition.startsWith('edge-top-') || closePosition === 'above-center')
      ) {
        return resolvedPosition === 'bottom' ? 'above-center' : 'below-center'
      }
      return closePosition
    }
    if (variant === 'badge') return resolvedPosition === 'bottom' ? 'above-center' : 'below-center'
    if (resolvedPosition === 'top') return 'below-center'
    return undefined
  })()

  /* 底部弹出的徽标头，关闭叉落在徽标上方会跟 icon 打架；默认隐藏，显式传 closeable 可覆盖。 */
  const showClose = closeable ?? !(variant === 'badge' && resolvedPosition === 'bottom')
  /* headerBackground 显式 'transparent' 时，面板底色下沉到 content/foot，header 那段透出遮罩。
     只认这个字面量；其他值（含 undefined）保持原样，老调用方零影响。 */
  const transparentHeader = headerBackground === 'transparent'

  const mergedPanelStyle: CSSProperties | undefined =
    panelBackground === undefined && panelStyle === undefined && width === undefined
      ? undefined
      : {
          ...(width === undefined ? null : { width: cssLength(width) }),
          ...backgroundStyle(panelBackground),
          ...panelStyle,
        }

  // 面板 Padding 由本组件自己分层：分割线要通到面板两边，不能窝在底座的 16px 内边距里。
  const contentPaddingValue: PopupContentPadding = contentPadding ?? 0

  return (
    <Popup
      open={open}
      initialOpen={initialOpen}
      animateOnMount={animateOnMount}
      onExited={onExited}
      position={resolvedPosition}
      overlay={overlay}
      overlayTone={overlayTone}
      overlayOpacity={overlayOpacity}
      closable={closable}
      lockScroll={lockScroll}
      duration={duration}
      className={[
        className, 'mptk-content-popup__panel', `mptk-content-popup__panel--${variant}`,
        transparentHeader ? 'mptk-content-popup__panel--transparent-header' : '',
      ].filter(Boolean).join(' ')}
      surface={surface}
      round={round}
      roundSize={roundSize}
      contentPadding={contentPaddingValue}
      panelStyle={mergedPanelStyle}
      closeable={showClose && onClose !== undefined}
      closeShape={closeShape}
      closeBorder={closeBorder}
      closeBackground={closeBackground}
      closePosition={resolvedClosePosition}
      closeOffset={closeOffset}
      busy={busy}
      locked={locked}
      lockExceptions={lockExceptions}
      onClose={onClose}
    >
      {hasHeader ? (
        <View className={headerClassName} style={headerStyle}>
          {headerBody}
        </View>
      ) : null}
      {hasHeadline ? <Headline title={title} /> : null}
      <View className={[
        'mptk-content-popup__content',
        'mptk-content-popup__content--top-gap',
        hasFooter ? '' : 'mptk-content-popup__content--bottom-gap',
        hasFooter && footerDivider ? 'mptk-content-popup__content--divider-gap' : '',
      ].filter(Boolean).join(' ')}>
        {children}
      </View>
      {hasFooter ? (
        <View
          className={[
            'mptk-content-popup__foot',
            footerDivider ? 'mptk-content-popup__foot--divided' : '',
            footerJoined ? 'mptk-content-popup__foot--joined' : '',
          ].filter(Boolean).join(' ')}
          style={footerDivider && footerDividerColor !== undefined ? { borderTopColor: footerDividerColor } : undefined}
        >
          {footer !== undefined
            ? footer
            : renderActions(actions ?? [], footerLayout, footerSeparation, actionsAlign, footerRatios, footerDividerColor)}
        </View>
      ) : null}
    </Popup>
  )
}

