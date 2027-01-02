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
import {
  computeAutoScrollLeft,
  nudgeScrollLeftTarget,
  resolveAutoScrollProp,
  type SegmentedAutoScroll,
  type SegmentedAutoScrollConfig,
  type SegmentedAutoScrollProp,
  type SegmentedScrollMargin,
  type SegmentedScrollMarginValue,
} from './auto-scroll.js'

export type {
  SegmentedAutoScroll,
  SegmentedAutoScrollConfig,
  SegmentedAutoScrollProp,
  SegmentedScrollMargin,
  SegmentedScrollMarginValue,
}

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
  /**
   * 横向滚动自动定位策略（仅 `width !== 'fit'` 的 ScrollView 生效）：
   * - `'center'`（默认）：目标段超出舒适区时平滑居中；
   * - `'nearest'`：目标段超出舒适区时仅做最小位移刚好落入安全区；
   * - `'start'`：目标段超出舒适区时滚至左侧安全区边缘；
   * - `'none'`：禁用自动滚动；
   * - 对象形态可同时配置 `strategy`、`safeMargin`（对称或 `{ left?, right? }`）与 `animateInitial`。
   */
  autoScroll?: SegmentedAutoScrollProp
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
  autoScroll = 'center',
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

  const autoScrollConfig = resolveAutoScrollProp(autoScroll)
  const autoScrollStrategy = autoScrollConfig.strategy
  const autoScrollConfigRef = useRef(autoScrollConfig)
  autoScrollConfigRef.current = autoScrollConfig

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
     默认 equal 零测量。滚动容器（width !== 'fit'）在启用 autoScroll 时额外量可视宽与轨道宽。 */
  const needsMeasure = width !== 'equal' || needsTextMeasure
  // equal 档段宽均分、整条轨恰好铺满，没有横向滚动；fit 由内容撑开不滚动。
  const needsScrollMeasure = width !== 'fit' && width !== 'equal' && autoScrollStrategy !== 'none'
  const needsQuery = needsMeasure || needsScrollMeasure
  const itemsKey = items.map((item) => item.value).join('\0')
  const itemsContentKey = items.map((item) => {
    const label = typeof item.label === 'string' || typeof item.label === 'number' ? String(item.label) : ''
    const count = typeof item.count === 'string' || typeof item.count === 'number' ? String(item.count) : ''
    const desc = typeof item.description === 'string' || typeof item.description === 'number' ? String(item.description) : ''
    const icon = typeof item.icon === 'string' ? item.icon : ''
    return `${item.value}\u0001${label}\u0001${count}\u0001${desc}\u0001${icon}`
  }).join('\0')
  const [cells, setCells] = useState<CellBox[] | null>(null)
  const [scrollTarget, setScrollTarget] = useState<{ left: number; animated: boolean } | null>(null)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const measureSeqRef = useRef(0)
  const scrollLeftRef = useRef(0)
  const scrollTargetRef = useRef<{ left: number; animated: boolean } | null>(null)
  const scrollMetricsRef = useRef<{ viewWidth: number; trackWidth: number } | null>(null)
  const measuredItemsKeyRef = useRef<string | null>(null)
  const cellsRef = useRef<CellBox[] | null>(null)
  const cellsKeyRef = useRef<string | null>(null)
  const activeIndexRef = useRef(activeIndex)
  activeIndexRef.current = activeIndex
  const itemCountRef = useRef(items.length)
  itemCountRef.current = items.length
  const itemsKeyRef = useRef(itemsKey)
  itemsKeyRef.current = itemsKey
  const needsMeasureRef = useRef(needsMeasure)
  needsMeasureRef.current = needsMeasure
  const needsScrollMeasureRef = useRef(needsScrollMeasure)
  needsScrollMeasureRef.current = needsScrollMeasure
  const hasInitializedScrollRef = useRef(false)
  const lastObservedActiveRef = useRef<{ display: T; index: number } | null>(null)
  const queuedScrollRef = useRef<{ animated: boolean } | null>(null)

  const flushQueuedScroll = useCallback(() => {
    const queued = queuedScrollRef.current
    if (queued === null || !needsScrollMeasureRef.current) return
    const metrics = scrollMetricsRef.current
    const currentKey = itemsKeyRef.current
    const count = itemCountRef.current
    const idx = activeIndexRef.current
    // 量到 0 宽（隐藏页 / 隐藏 tab / 首帧未布局）时几何不可用：保持未初始化，等重试或下次显形重测。
    if (
      metrics === null || metrics.trackWidth <= 0 || metrics.viewWidth <= 0
      || measuredItemsKeyRef.current !== currentKey || count <= 0 || idx < 0 || idx >= count
    ) {
      return
    }
    let cell: { left: number; width: number } | undefined
    if (needsMeasureRef.current) {
      const latestCells = cellsRef.current
      if (latestCells === null || cellsKeyRef.current !== currentKey || latestCells.length !== count) return
      cell = latestCells[idx]
    } else {
      const equalWidth = metrics.trackWidth / count
      cell = { left: idx * equalWidth, width: equalWidth }
    }
    if (cell === undefined) return

    const cfg = autoScrollConfigRef.current
    const target = computeAutoScrollLeft({
      cell,
      scrollLeft: scrollLeftRef.current,
      viewWidth: metrics.viewWidth,
      trackWidth: metrics.trackWidth,
      strategy: cfg.strategy,
      safeMargin: cfg.safeMargin,
    })
    queuedScrollRef.current = null
    hasInitializedScrollRef.current = true
    if (target === null) return

    const maxScroll = Math.max(0, metrics.trackWidth - metrics.viewWidth)
    const nextLeft = nudgeScrollLeftTarget(target, scrollTargetRef.current?.left, maxScroll)
    const nextTarget = { left: nextLeft, animated: queued.animated }
    scrollTargetRef.current = nextTarget
    setScrollTarget(nextTarget)
  }, [])

  const handleScroll = useCallback((event: { detail?: { scrollLeft?: number } }) => {
    const next = event?.detail?.scrollLeft
    if (typeof next === 'number' && Number.isFinite(next)) {
      scrollLeftRef.current = next
    }
  }, [])

  const measure = useCallback((attempt = 0) => {
    if (!needsQuery || items.length === 0) {
      if (!needsMeasure) {
        cellsRef.current = null
        cellsKeyRef.current = null
        setCells(null)
      }
      if (!needsScrollMeasure) {
        scrollMetricsRef.current = null
        measuredItemsKeyRef.current = null
      }
      return
    }
    if (retryTimer.current !== null) {
      clearTimeout(retryTimer.current)
      retryTimer.current = null
    }
    const currentSeq = ++measureSeqRef.current
    const currentItemsKey = itemsKey
    /* 段位几何按 index 一一对应，所以 track 与每段（以及按需文字盒、滚动视口）各挂独立 id、逐个按 `#id` 查：
       组合选择器只能按渲染树顺序批量拿，缺项时无从知道缺的是第几段；
       按 id 查能把「哪一段没量到」暴露出来，任一段为 null 就整体不采用实测几何。 */
    let cursor = 0
    const query = Taro.createSelectorQuery()
    const trackIdx = cursor++
    query.select(`#${uid}-track`).boundingClientRect()
    const scrollIdx = needsScrollMeasure ? cursor++ : -1
    if (needsScrollMeasure) {
      query.select(`#${uid}-scroll`).boundingClientRect()
    }
    const itemsStart = needsMeasure ? cursor : -1
    if (needsMeasure) {
      items.forEach((_, index) => {
        query.select(`#${uid}-i${String(index)}`).boundingClientRect()
      })
      cursor += items.length
    }
    const textStart = needsMeasure && needsTextMeasure ? cursor : -1
    if (needsMeasure && needsTextMeasure) {
      items.forEach((_, index) => {
        query.select(`#${uid}-t${String(index)}`).boundingClientRect()
      })
      cursor += items.length
    }
    query.exec((res) => {
      if (currentSeq !== measureSeqRef.current) return
      const track = (res[trackIdx] ?? null) as { left: number; top: number; width?: number } | null
      const scrollRect = scrollIdx >= 0 ? ((res[scrollIdx] ?? null) as { width: number } | null) : null
      const list = needsMeasure
        ? (res.slice(itemsStart, itemsStart + items.length) as ({ left: number; width: number } | null)[])
        : null
      const textList = textStart >= 0
        ? (res.slice(textStart, textStart + items.length) as ({ left: number; width: number; bottom: number } | null)[])
        : null
      const missingItems =
        list !== null && (list.length !== items.length || list.some((item) => item === null))
      const missingText =
        textList !== null && (textList.length !== items.length || textList.some((item) => item === null))
      const missingScroll =
        needsScrollMeasure &&
        (track === null || scrollRect === null || !Number.isFinite(track.width) || !Number.isFinite(scrollRect.width)
          || !(track.width! > 0) || !(scrollRect.width > 0))

      if (needsScrollMeasure && !missingScroll && track !== null && scrollRect !== null) {
        scrollMetricsRef.current = { viewWidth: scrollRect.width, trackWidth: track.width! }
        measuredItemsKeyRef.current = currentItemsKey
      }

      if (needsMeasure && track !== null && list !== null && !missingItems && !missingText) {
        const nextCells = list.map((item, index) => {
          const base: CellBox = { left: item!.left - track.left, width: item!.width }
          if (textList !== null) {
            const textRect = textList[index]!
            base.textLeft = textRect.left - track.left
            base.textWidth = textRect.width
            base.textBottom = textRect.bottom - track.top
          }
          return base
        })
        cellsRef.current = nextCells
        cellsKeyRef.current = currentItemsKey
        setCells(nextCells)
      }

      if (track === null || missingItems || missingText || missingScroll) {
        if (attempt < MAX_MEASURE_ATTEMPTS) {
          retryTimer.current = setTimeout(() => measure(attempt + 1), MEASURE_RETRY_MS)
        }
        /* 重试耗尽仍量不到：cells 保持 null，由唯一入口切到 static 轨，选中态仍可见；
           滚动几何缺席时安全跳过自动滚动。 */
      }

      flushQueuedScroll()
    })
  }, [flushQueuedScroll, items.length, itemsKey, needsMeasure, needsQuery, needsScrollMeasure, needsTextMeasure, uid])

  /* 首帧布局没完成时量不到，放到下一拍；items 变化、尺寸、排版或间距变化都会改变几何，需要重量。
     等待态只让指示器底色呼吸，不加节点、不改段宽，所以不必重量。 */
  useEffect(() => {
    if (!needsQuery) {
      cellsRef.current = null
      cellsKeyRef.current = null
      scrollMetricsRef.current = null
      measuredItemsKeyRef.current = null
      setCells(null)
      return undefined
    }
    const timer = setTimeout(measure, 0)
    return () => {
      clearTimeout(timer)
      measureSeqRef.current += 1
      if (retryTimer.current !== null) {
        clearTimeout(retryTimer.current)
        retryTimer.current = null
      }
    }
  }, [
    measure,
    needsQuery,
    itemsContentKey,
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

  /* 自动滚动仅在首次就绪、选中值/下标变化或开关恢复时排队；
     windowResize / 无关样式重测不会把用户手动滑走的位置拽回去。 */
  useEffect(() => {
    if (!needsScrollMeasure) {
      queuedScrollRef.current = null
      hasInitializedScrollRef.current = false
      if (scrollTargetRef.current !== null) {
        scrollTargetRef.current = null
        setScrollTarget(null)
      }
      return
    }
    const prev = lastObservedActiveRef.current
    if (!hasInitializedScrollRef.current) {
      lastObservedActiveRef.current = { display, index: activeIndex }
      queuedScrollRef.current = { animated: autoScrollConfigRef.current.animateInitial }
      flushQueuedScroll()
      return
    }
    if (prev === null || prev.display !== display || prev.index !== activeIndex) {
      lastObservedActiveRef.current = { display, index: activeIndex }
      queuedScrollRef.current = { animated: true }
      flushQueuedScroll()
    }
  }, [activeIndex, display, flushQueuedScroll, needsScrollMeasure])

  useEffect(() => {
    if (!needsQuery || typeof Taro.onWindowResize !== 'function') return undefined
    const onResize = (): void => {
      measure()
    }
    Taro.onWindowResize(onResize)
    return () => {
      if (typeof Taro.offWindowResize === 'function') Taro.offWindowResize(onResize)
    }
  }, [measure, needsQuery])

  // 若动态从 thumb/inset 切到 text 测量，旧 cells 尚无 text 字段时先走 static，等测量完成后切 sliding。
  const readyCells =
    needsTextMeasure && cells?.some((cell) => cell.textWidth === undefined || cell.textBottom === undefined)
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
          id={`${uid}-scroll`}
          scrollX
          enhanced
          showScrollbar={showScrollbar}
          scrollWithAnimation={scrollTarget?.animated ?? false}
          scrollLeft={scrollTarget?.left}
          onScroll={handleScroll}
        >
          {track}
        </ScrollView>
      )}
    </View>
  )
}
