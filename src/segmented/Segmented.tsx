import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import type { CSSProperties, ReactNode } from 'react'
import { CONTROL_SIZE_DEFAULT } from '../design/kit-config.generated.js'
import { getKitConfig } from '../config/kit-config.js'
import { resolveControlColor, resolveControlInk, type ControlColor } from '../utils/control-color.js'
import { buttonColorPolicyFromKitConfig } from '../utils/color-roles.js'
import { cssLength } from '../utils/css-length.js'
import { useAsyncChange } from '../hooks/use-async-change.js'
import { useGate } from '../hooks/use-layer-lock.js'
import { nextGlobalSeq } from '../utils/singleton.js'
import type { TextSize } from '../text/Text.js'

/* 量不到段宽时的重试预算：动态容器首拍布局未稳，按帧重试到稳；上限防死循环。 */
const MAX_MEASURE_ATTEMPTS = 30
const MEASURE_RETRY_MS = 32
const INTERNAL_COLOR_VARS = ['--mptk-control-on-light', '--mptk-control-on-dark'] as const
const DEFAULT_LINE_HEIGHT_RATIO = 1.4

/** 控件高度档，取值来自 --mptk-control-h-*。 */
export type SegmentedSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

/** 文字字号档：复用底座 TextSize（成对带出字号与行高），或 750 稿数值。 */
export type SegmentedFontSize = TextSize | number

/** 指示器简写字符串：thumb = 滑动块；line = 频道切换式下划线。 */
export type SegmentedIndicator = 'thumb' | 'line'

/**
 * 下划线宽度策略（仅 `indicator.type === 'line'`）：
 * - `'inset'`（默认）：段宽减去两侧 `inset`（默认 24）；
 * - `'item'`：整段宽；
 * - `'text'`：贴合文字盒（`.mptk-seg__text`）宽；
 * - `number`：750 稿固定线宽，在选中段水平居中。
 */
export type SegmentedLineWidth = 'inset' | 'text' | 'item' | number

/**
 * 下划线垂直锚点（仅 `indicator.type === 'line'`）：
 * - `'track'`（默认）：锚在轨道底部，配合 `gap` 控制距轨道底偏移；
 * - `'text'`：锚在文字盒（`.mptk-seg__text`）下沿，配合 `gap` 控制文字到线的间距。
 */
export type SegmentedLineAnchor = 'track' | 'text'

/** 下划线圆角：`'pill'` 为半圆胶囊头，或 750 稿数值。 */
export type SegmentedLineRadius = 'pill' | number

/** 滑块形态专属配置（预留扩展位，避免参数堆到根级）。 */
export interface SegmentedThumbIndicator {
  type: 'thumb'
}

/** 下划线形态专属配置（仅 `type: 'line'` 可用）。 */
export interface SegmentedLineIndicator {
  type: 'line'
  width?: SegmentedLineWidth
  /** `width` 为 `'inset'` 时两侧内缩，750 稿数字，默认 24（`--mptk-space-3`）。 */
  inset?: number
  /** 线厚度/高度，750 稿数字，默认 4（`--mptk-c-segmented-line-h`）。 */
  height?: number
  anchor?: SegmentedLineAnchor
  /** 距锚点的间距（`track` = 距轨道底，`text` = 距文字下沿），750 稿数字，默认 0。 */
  gap?: number
  radius?: SegmentedLineRadius
}

/** 判别联合对象形态：各指示器专属参数只属于自己的 `type`。 */
export type SegmentedIndicatorConfig = SegmentedThumbIndicator | SegmentedLineIndicator

/** 指示器入参：兼容简写字符串，也支持按 `type` 判别的对象配置。 */
export type SegmentedIndicatorProp = SegmentedIndicator | SegmentedIndicatorConfig

/**
 * 段宽策略：
 * - `fit`（默认）：段宽 = 内容 + 左右内边距，整块宽 = 各段之和，普通 View 按内容铺开（不横滚，安全用于不定宽父级）；
 * - `ratio`：撑满父级，段先按内容占宽、剩余空间均摊（两个字窄、四个字宽），超出横滚；
 * - `equal`：撑满父级，严格 `100 / N` 等分（默认零测量；启用下划线 `text` 宽或锚定时按需测量），超出横滚；
 * - `scroll`：撑满确定宽父级，段不伸展（紧凑），未溢出时按 `align` 对齐，溢出时可完整横滚。
 */
export type SegmentedWidth = 'fit' | 'ratio' | 'equal' | 'scroll'

/** `width="scroll"` 未溢出时的水平对齐方式。 */
export type SegmentedAlign = 'start' | 'center' | 'end'

/** 圆角档：默认跟随 `--mptk-control-radius`；pill = 左右半圆。 */
export type SegmentedRadius = 'pill'

export interface SegmentedItem<T extends string = string> {
  /** 该段代表的值（唯一）。 */
  value: T
  label?: ReactNode
  icon?: ReactNode
  /** 段内计数，如「全部 7」。 */
  count?: ReactNode
  /** 标题下更小的副文本。 */
  description?: ReactNode
  disabled?: boolean
}

export interface SegmentedProps<T extends string = string> {
  items: readonly SegmentedItem<T>[]
  /** 宿主给的真值；组件完全受控。 */
  value: T
  /** 返回 Promise 时立刻锁点击并显示呼吸条，位置不动，成功后由宿主把新值传回来。 */
  onChange?: (next: T) => unknown
  onFailed?: () => void
  size?: SegmentedSize
  /** 独立于 `size` 的文字字号档（复用 `TextSize`）或 750 稿数值；不传跟随 `size` 档默认。 */
  fontSize?: SegmentedFontSize
  width?: SegmentedWidth
  /** 仅 `width="scroll"` 生效：未溢出时整体靠左 / 居中 / 靠右，溢出时仍可完整横滚。 */
  align?: SegmentedAlign
  /** 指示器：简写 `'thumb' | 'line'` 或按 `type` 判别的对象配置。 */
  indicator?: SegmentedIndicatorProp
  radius?: SegmentedRadius
  /** 每段左右内边距，750 稿数字；不传跟随 `size` 档默认（`xs` 为 16，其余 24）。 */
  itemPadding?: number
  /** 每段最小宽度，750 稿数字；传 `0` 可取消最小宽限制。 */
  itemMinWidth?: number
  /** 选中态主色：内置色名或任意 CSS 色值，默认蓝。 */
  color?: ControlColor
  disabled?: boolean
  /** 横向滚动条显隐（仅 `width !== 'fit'` 的 ScrollView 生效）；默认隐藏。 */
  showScrollbar?: boolean
  /** 外部驱动的等待态；等待时指示器底色呼吸，位置、尺寸与文字都不变。 */
  loading?: boolean
  /** 浮层锁里的身份；配在 Popup 的 lockExceptions 里即可在整框屏蔽时仍可操作。 */
  lockKey?: string
  className?: string
  /** 常规布局样式透传（内部配色与显式 props 派生的 CSS 变量不可覆盖）。 */
  style?: CSSProperties
}

interface CellBox {
  left: number
  width: number
  textLeft?: number
  textWidth?: number
  textBottom?: number
}

interface ResolvedLineConfig {
  width: SegmentedLineWidth
  inset?: number
  height?: number
  anchor: SegmentedLineAnchor
  gap?: number
  radius?: SegmentedLineRadius
}

/** 归一 `indicator` 简写与对象形态，输出统一内部结构。 */
function resolveIndicatorProp(prop: SegmentedIndicatorProp): {
  type: SegmentedIndicator
  line: ResolvedLineConfig
} {
  if (typeof prop === 'string') {
    return {
      type: prop,
      line: { width: 'inset', anchor: 'track' },
    }
  }
  if (prop.type === 'line') {
    const rawWidth = prop.width ?? 'inset'
    const normalizedWidth: SegmentedLineWidth =
      typeof rawWidth === 'number'
        ? Number.isFinite(rawWidth) ? Math.max(0, rawWidth) : 'inset'
        : rawWidth
    return {
      type: 'line',
      line: {
        width: normalizedWidth,
        inset: clampLength(prop.inset),
        height: clampLength(prop.height),
        anchor: prop.anchor ?? 'track',
        gap: clampLength(prop.gap),
        radius:
          typeof prop.radius === 'number' ? clampLength(prop.radius) : prop.radius,
      },
    }
  }
  return {
    type: 'thumb',
    line: { width: 'inset', anchor: 'track' },
  }
}

function clampLength(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined
  return Math.max(0, value)
}

/** 进入 calc() 的长度值：0 一律写 '0px'，规避 Skyline 丢弃无单位零加减表达式。 */
function calcLength(value: number): string {
  return value === 0 ? '0px' : cssLength(value)
}

/**
 * 指示器呈现模式——全组件唯一的决策点 `resolveIndicatorMode` 的输出：
 * - `sliding`：几何量到（或 equal 零测量），track 内一个绝对定位指示器，带过渡，切换时滑动；
 * - `static`：浮层等容器里量不到 item / text 几何，每段各画一个、靠 opacity 做交叉淡入淡出，
 *              几何随段自身，不做位移动画。
 * 两种形态（thumb / line）共用这一个判别，不各写一套分流。
 */
type IndicatorMode = 'sliding' | 'static'

/** 唯一入口：只有这里决定指示器走哪条轨，其它一切渲染只读它的结果。 */
function resolveIndicatorMode(needsMeasure: boolean, cells: CellBox[] | null): IndicatorMode {
  return !needsMeasure || cells !== null ? 'sliding' : 'static'
}

export function Segmented<T extends string = string>({
  items,
  value,
  onChange,
  onFailed,
  size = CONTROL_SIZE_DEFAULT,
  fontSize,
  width = 'fit',
  align = 'start',
  indicator: indicatorProp = 'thumb',
  radius,
  itemPadding,
  itemMinWidth,
  color,
  disabled = false,
  showScrollbar = false,
  loading = false,
  lockKey,
  className,
  style,
}: SegmentedProps<T>) {
  const { type: indicator, line: lineConfig } = resolveIndicatorProp(indicatorProp)
  const lineWidthMode = lineConfig.width
  const lineWidthFixed = typeof lineWidthMode === 'number' ? lineWidthMode : undefined
  const lineIsLine = indicator === 'line'
  const lineUsesTextWidth = lineIsLine && lineWidthMode === 'text'
  const lineUsesTextAnchor = lineIsLine && lineConfig.anchor === 'text'
  const needsTextMeasure = lineUsesTextWidth || lineUsesTextAnchor

  const gate = useGate(lockKey)
  const { display, busy, change } = useAsyncChange(value, onChange, disabled || gate.locked, loading, onFailed)
  const locked = disabled || gate.locked || loading || busy
  const activeIndex = Math.max(0, items.findIndex((item) => item.value === display))
  const percent = items.length > 0 ? 100 / items.length : 0
  const { className: colorClass, inlineColor } = resolveControlColor('mptk-seg', color)
  // 自定义色没有内置色的派生 token；按明暗各算一份，由容器选择器切换而非全局主题状态。
  const policy = buttonColorPolicyFromKitConfig(getKitConfig())
  const lightInk = resolveControlInk(inlineColor, policy, 'light')
  const darkInk = resolveControlInk(inlineColor, policy, 'dark')
  const custom = inlineColor !== undefined
  const inkStyle = custom && lightInk !== undefined && darkInk !== undefined
    ? ({
      '--mptk-control-on-light': lightInk,
      '--mptk-control-on-dark': darkInk,
    } as CSSProperties)
    : undefined

  // 强类型 props 映射为根级局部 CSS 变量：消费端不再手写 --mptk-seg-* 对象。
  const propVars: Record<string, string> = {}
  if (fontSize !== undefined) {
    if (typeof fontSize === 'number') {
      const safeFont = clampLength(fontSize)
      if (safeFont !== undefined) {
        propVars['--mptk-seg-font-size'] = cssLength(safeFont)
        propVars['--mptk-seg-line-height'] = cssLength(Math.round(safeFont * DEFAULT_LINE_HEIGHT_RATIO))
      }
    } else {
      propVars['--mptk-seg-font-size'] = `var(--mptk-font-${fontSize})`
      propVars['--mptk-seg-line-height'] = `var(--mptk-line-${fontSize})`
    }
  }
  const safePad = clampLength(itemPadding)
  if (safePad !== undefined) propVars['--mptk-seg-item-pad'] = calcLength(safePad)
  const safeMin = clampLength(itemMinWidth)
  if (safeMin !== undefined) propVars['--mptk-seg-item-min'] = calcLength(safeMin)
  if (lineIsLine) {
    if (lineConfig.inset !== undefined) propVars['--mptk-seg-line-inset'] = calcLength(lineConfig.inset)
    if (lineConfig.height !== undefined) propVars['--mptk-seg-line-h'] = calcLength(lineConfig.height)
    if (lineConfig.gap !== undefined) propVars['--mptk-seg-line-gap'] = calcLength(lineConfig.gap)
    if (lineConfig.radius !== undefined) {
      propVars['--mptk-seg-line-radius'] =
        lineConfig.radius === 'pill' ? 'var(--mptk-radius-pill)' : calcLength(lineConfig.radius)
    }
  }
  const safeStyle: Record<string, unknown> = { ...style }
  for (const key of INTERNAL_COLOR_VARS) delete safeStyle[key]
  const mergedRootStyle =
    style !== undefined || Object.keys(propVars).length > 0 || inkStyle !== undefined
      ? ({ ...safeStyle, ...propVars, ...inkStyle } as CSSProperties)
      : undefined

  // 选择器按 id 命中节点：序号必须跨副本唯一，分包副本不能量到主包实例的段宽。
  const [uid] = useState(() => `mptk-seg-${String(nextGlobalSeq('segmented'))}`)

  /* 段宽不等（fit / ratio / scroll）或下划线需要贴合/锚定文字时量真实尺寸；
     默认 equal 零测量。 */
  const needsMeasure = width !== 'equal' || needsTextMeasure
  const [cells, setCells] = useState<CellBox[] | null>(null)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const measure = useCallback((attempt = 0) => {
    if (!needsMeasure || items.length === 0) {
      setCells(null)
      return
    }
    /* 段位几何按 index 一一对应，所以 track 与每段（以及按需文字盒）各挂独立 id、逐个按 `#id` 查：
       组合选择器只能按渲染树顺序批量拿，缺项时无从知道缺的是第几段；
       按 id 查能把「哪一段没量到」暴露出来，任一段为 null 就整体不采用实测几何。 */
    const query = Taro.createSelectorQuery()
    query.select(`#${uid}-track`).boundingClientRect()
    items.forEach((_, index) => {
      query.select(`#${uid}-i${String(index)}`).boundingClientRect()
    })
    if (needsTextMeasure) {
      items.forEach((_, index) => {
        query.select(`#${uid}-t${String(index)}`).boundingClientRect()
      })
    }
    query.exec((res) => {
      const track = (res[0] ?? null) as { left: number; top: number } | null
      const list = res.slice(1, 1 + items.length) as ({ left: number; width: number } | null)[]
      const textList = needsTextMeasure
        ? (res.slice(1 + items.length) as ({ left: number; width: number; bottom: number } | null)[])
        : null
      const missingText =
        textList !== null && (textList.length !== items.length || textList.some((item) => item === null))
      if (track === null || list.length !== items.length || list.some((item) => item === null) || missingText) {
        if (attempt < MAX_MEASURE_ATTEMPTS) {
          retryTimer.current = setTimeout(() => measure(attempt + 1), MEASURE_RETRY_MS)
        }
        /* 重试耗尽仍量不到：cells 保持 null，由唯一入口切到 static 轨，选中态仍可见。 */
        return
      }
      setCells(
        list.map((item, index) => {
          const base: CellBox = { left: item!.left - track.left, width: item!.width }
          if (textList !== null) {
            const textRect = textList[index]!
            base.textLeft = textRect.left - track.left
            base.textWidth = textRect.width
            base.textBottom = textRect.bottom - track.top
          }
          return base
        }),
      )
    })
  }, [items.length, needsMeasure, needsTextMeasure, uid])

  /* 首帧布局没完成时量不到，放到下一拍；items 数量、尺寸、排版或间距变化都会改变几何，需要重量。
     等待态只让指示器底色呼吸，不加节点、不改段宽，所以不必重量。 */
  useEffect(() => {
    if (!needsMeasure) {
      setCells(null)
      return undefined
    }
    const timer = setTimeout(measure, 0)
    return () => {
      clearTimeout(timer)
      if (retryTimer.current !== null) {
        clearTimeout(retryTimer.current)
        retryTimer.current = null
      }
    }
  }, [
    measure,
    needsMeasure,
    size,
    fontSize,
    radius,
    width,
    align,
    itemPadding,
    itemMinWidth,
    lineWidthMode,
    lineConfig.anchor,
  ])

  useEffect(() => {
    if (!needsMeasure) return undefined
    const onResize = (): void => {
      measure()
    }
    Taro.onWindowResize(onResize)
    return () => {
      Taro.offWindowResize(onResize)
    }
  }, [measure, needsMeasure])

  // 若动态从 thumb/inset 切到 text 测量，旧 cells 尚无 text 字段时先走 static，等测量完成后切 sliding。
  const readyCells =
    needsTextMeasure && cells !== null && cells.some((cell) => cell.textWidth === undefined || cell.textBottom === undefined)
      ? null
      : cells
  const mode = resolveIndicatorMode(needsMeasure, readyCells)
  const sliding = mode === 'sliding'
  /* 形态后缀直接用 indicator：thumb / line 的渲染、类名、几何因此天然对称。 */
  const slideClassName = `mptk-seg__${indicator}`
  const selfClassName = `mptk-seg__self-${indicator}`
  const activeCell = needsMeasure ? readyCells?.[activeIndex] : undefined
  /* sliding 轨的选中段几何：量到用实测像素，等分只用于 equal 这种零测量档。 */
  const span =
    activeCell === undefined
      ? { left: `${String(activeIndex * percent)}%`, width: `${String(percent)}%` }
      : { left: `${String(activeCell.left)}px`, width: `${String(activeCell.width)}px` }

  /* 滑块左右各让一个内缩 token，下划线默认左右各缩一个间距档。两者都按两次相减写，
     calc 里不用乘法，也不写死像素。 */
  const thumbStyle: CSSProperties = {
    left: `calc(${span.left} + var(--mptk-seg-inset))`,
    width: `calc(${span.width} - var(--mptk-seg-inset) - var(--mptk-seg-inset))`,
    ...(inlineColor === undefined ? {} : { backgroundColor: inlineColor }),
  }

  let lineLeft: string
  let lineWidthCss: string
  if (lineWidthMode === 'text' && activeCell?.textLeft !== undefined && activeCell.textWidth !== undefined) {
    lineLeft = `${String(activeCell.textLeft)}px`
    lineWidthCss = `${String(activeCell.textWidth)}px`
  } else if (lineWidthMode === 'item') {
    lineLeft = span.left
    lineWidthCss = span.width
  } else if (lineWidthFixed !== undefined) {
    const halfWidthCss = calcLength(lineWidthFixed / 2)
    lineLeft =
      activeCell === undefined
        ? `calc(${String(activeIndex * percent + percent / 2)}% - ${halfWidthCss})`
        : `calc(${String(activeCell.left + activeCell.width / 2)}px - ${halfWidthCss})`
    lineWidthCss = calcLength(lineWidthFixed)
  } else {
    lineLeft = `calc(${span.left} + var(--mptk-seg-line-inset))`
    lineWidthCss = `calc(${span.width} - var(--mptk-seg-line-inset) - var(--mptk-seg-line-inset))`
  }
  const lineVerticalStyle: CSSProperties =
    lineUsesTextAnchor && activeCell?.textBottom !== undefined
      ? { top: `calc(${String(activeCell.textBottom)}px + var(--mptk-seg-line-gap))`, bottom: 'auto' }
      : {}
  const lineStyle: CSSProperties = {
    left: lineLeft,
    width: lineWidthCss,
    ...lineVerticalStyle,
    ...(inlineColor === undefined ? {} : { backgroundColor: inlineColor }),
  }
  const indicatorStyle = indicator === 'thumb' ? thumbStyle : lineStyle
  const selfFixedStyle: CSSProperties | undefined =
    lineIsLine && lineWidthFixed !== undefined
      ? { left: '50%', right: 'auto', width: calcLength(lineWidthFixed), transform: 'translateX(-50%)' }
      : undefined
  const selfColorStyle =
    inlineColor === undefined && selfFixedStyle === undefined
      ? undefined
      : { ...(inlineColor === undefined ? {} : { backgroundColor: inlineColor }), ...selfFixedStyle }

  /* static 轨：下划线需要贴合文字宽或固定宽锚在文字下沿时，把兜底线挂到 .mptk-seg__text 内；
     item / inset 仍挂在 .mptk-seg__item 内以维持段级宽度几何。 */
  const selfLineInText =
    !sliding &&
    lineIsLine &&
    (lineUsesTextWidth || (lineUsesTextAnchor && lineWidthFixed !== undefined))

  const names = [
    'mptk-seg',
    `mptk-seg--${size}`,
    `mptk-seg--${width}`,
    width === 'scroll' ? `mptk-seg--align-${align}` : '',
    `mptk-seg--${indicator}`,
    lineIsLine && lineWidthMode === 'item' ? 'mptk-seg--line-item' : '',
    lineIsLine && lineWidthMode === 'text' ? 'mptk-seg--line-text' : '',
    lineIsLine && lineWidthFixed !== undefined ? 'mptk-seg--line-fixed' : '',
    lineIsLine ? `mptk-seg--line-anchor-${lineConfig.anchor}` : '',
    radius === undefined ? '' : `mptk-seg--radius-${radius}`,
    colorClass,
    custom ? 'mptk-seg--custom' : '',
    locked ? 'mptk-seg--locked' : '',
    busy ? 'mptk-seg--busy' : '',
    gate.exempt ? 'mptk-seg--lock-exempt' : '',
    className,
  ]

  const track = (
    <View id={`${uid}-track`} className="mptk-seg__track">
      {/* sliding 轨：一个 track 级指示器，切换时靠 left / width 过渡滑过去。 */}
      {sliding ? <View className={slideClassName} style={indicatorStyle} /> : null}
      {items.map((item, index) => {
        const active = item.value === display
        const itemDisabled = item.disabled === true || locked
        const itemNames = [
          'mptk-seg__item',
          index === 0 ? 'mptk-seg__item--first' : '',
          index === items.length - 1 ? 'mptk-seg__item--last' : '',
          active ? 'mptk-seg__item--on' : '',
          itemDisabled ? 'mptk-seg__item--disabled' : '',
        ]
        const textStyle: CSSProperties | undefined =
          indicator === 'line' && active && inlineColor !== undefined ? { color: inlineColor } : undefined
        const selfIndicatorNode = !sliding ? (
          <View className={`mptk-seg__self ${selfClassName}`} style={selfColorStyle} />
        ) : null
        return (
          <View
            key={item.value}
            id={`${uid}-i${String(index)}`}
            className={itemNames.filter(Boolean).join(' ')}
            style={textStyle}
            onClick={() => {
              if (!itemDisabled && !active) change(item.value)
            }}
          >
            {/* static 轨：每段都常驻一个自绘指示器，靠段的选中态切 opacity 做交叉淡入淡出：
                旧段渐隐、新段渐显，过渡只在透明度上，位置与宽高始终跟随段自身，不做位移动画。 */}
            {selfLineInText ? null : selfIndicatorNode}
            {item.icon === undefined ? null : <View className="mptk-seg__icon">{item.icon}</View>}
            <View id={`${uid}-t${String(index)}`} className="mptk-seg__text">
              {selfLineInText ? selfIndicatorNode : null}
              <View className="mptk-seg__label">
                {item.label}
                {item.count === undefined ? null : <View className="mptk-seg__count">{item.count}</View>}
              </View>
              {item.description === undefined ? null : (
                <View className="mptk-seg__desc">{item.description}</View>
              )}
            </View>
          </View>
        )
      })}
    </View>
  )

  return (
    <View id={uid} className={names.filter(Boolean).join(' ')} style={mergedRootStyle}>
      {width === 'fit' ? (
        /* fit 的底片宽 = 各段之和，没有可滚的溢出量。用普通 View 而不是 scroll-view：
           Skyline 下 scroll-view 必须显式宽高，放在 Cell 值位那种按内容取宽的父级里会被算成 0，
           整块消失（真机宽松才看得到）；ratio / equal / scroll 轨道有确定宽且有横滚需求，用 ScrollView。 */
        <View className="mptk-seg__scroll">{track}</View>
      ) : (
        <ScrollView
          className={showScrollbar ? 'mptk-seg__scroll' : 'mptk-seg__scroll mptk-seg__scroll--hide-bar'}
          scrollX
          enhanced
          showScrollbar={showScrollbar}
          scrollWithAnimation
          scrollIntoView={`${uid}-i${String(activeIndex)}`}
        >
          {track}
        </ScrollView>
      )}
    </View>
  )
}
