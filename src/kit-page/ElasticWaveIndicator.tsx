import { type CSSProperties, type ReactNode } from 'react'
import { View } from '@tarojs/components'
import type { PullDownRefreshIndicatorState } from './pull-down-refresh.js'
import {
  resolvePullDownRingColor,
  type PullDownRefreshBackground,
  type PullDownRefreshRingOptions,
  type PullDownRefreshWaveGradient,
  type PullDownRefreshWaveState,
} from './pull-down-policy.js'
import { resolveTwoLevelStage, type RefresherNativeStatus } from './second-floor.js'

// 零 Canvas + 单张静态 SVG 贝塞尔 mask-image 波浪方案（Skyline 与 WebView 完全同构）：
// - 形状 1:1 还原 DGElasticPullToRefresh 七控制点三段曲线（两侧平肩 + 内凹转折 + 正中波腹），
//   高度 59px（匹配 threshold=84 时原 84/3*2.1=58.8px），波腹贴底、圆环居中（底距留足 28px）；
// - 下拉与未达阈值取消回弹随 ScrollView 原生 UI 线程平滑滑入/滑出，零 Canvas 丢上下文、零 rAF 滞后；
// - 刷新中用 CSS 关键帧把两侧波肩压平到底边（同时 bleed 同步下移铺满底色）+ 双半圆纯色圆环旋转；
// - 刷新结束回缩期间锁定平底并保留圆环，使圆环随平底色块与页面内容一体上滑收回；
// - 二楼阶段到达阈值直切为紧凑向下箭头（common.base:jiantou-xia），进入/关闭二楼期间隐藏波浪头。
const DEFAULT_RING_SIZE = 28
const DEFAULT_RING_THICKNESS = 2.6

const NAV_BG_LIGHT = '#ffffff'
const NAV_BG_DARK = '#1f2329'
const NO_NAV_BG_LIGHT = '#e9ecf1'
const NO_NAV_BG_DARK = '#2d333b'
export const PAGE_BASE_BG_LIGHT = '#f2f3f5'
export const PAGE_BASE_BG_DARK = '#15181c'
const TRIANGLE_MUTED_LIGHT = '#8c96a6'
const TRIANGLE_MUTED_DARK = '#9ba3af'

/** 二楼反转波浪实色 SVG 背景（规避 Skyline mask-image + background-color 矩形顶边 1px 渗线）。 */
function buildInvertedWaveBg(color: string): string {
  const encoded = encodeURIComponent(color)
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1000 120' preserveAspectRatio='none'%3E%3Cpath fill='${encoded}' d='M0,8 C0,8 220,8 355,72 Q500,144 645,72 C780,8 1000,8 1000,8 L1000,112 L0,112 Z'/%3E%3C/svg%3E")`
}

function isGradientBackground(bg: PullDownRefreshBackground | undefined): bg is PullDownRefreshWaveGradient {
  return typeof bg === 'object' && bg !== null && bg.type === 'linear' && Array.isArray(bg.stops) && bg.stops.length > 0
}

function defaultSolidColor(hasNavBar: boolean, dark: boolean): string {
  return hasNavBar
    ? (dark ? NAV_BG_DARK : NAV_BG_LIGHT)
    : (dark ? NO_NAV_BG_DARK : NO_NAV_BG_LIGHT)
}

/** 波浪与原生 backdrop 共用的 CSS background 值（纯色或水平渐变）。 */
export function resolveWaveBackgroundCss(
  background: PullDownRefreshBackground | undefined,
  hasNavBar: boolean,
  dark: boolean,
): string {
  if (isGradientBackground(background)) {
    if (background.direction === 'horizontal') {
      const stops = background.stops
        .map((stop) => `${stop.color} ${String(Math.round(Math.max(0, Math.min(1, stop.offset)) * 100))}%`)
        .join(', ')
      return `linear-gradient(90deg, ${stops})`
    }
    return background.stops[background.stops.length - 1]?.color ?? defaultSolidColor(hasNavBar, dark)
  }
  return background ?? defaultSolidColor(hasNavBar, dark)
}

export function resolveWaveBgStyle(
  background: PullDownRefreshBackground | undefined,
  hasNavBar: boolean,
  dark: boolean,
): CSSProperties {
  const value = resolveWaveBackgroundCss(background, hasNavBar, dark)
  return value.startsWith('linear-gradient(')
    ? { backgroundImage: value }
    : { backgroundColor: value }
}

/**
 * 纯 CSS 双半圆裁切进度环（四边 border-color 统一，避免 Skyline 圆角单边色失效）：
 * - progress ∈ [0, 1] 从底部 6 点钟方向顺时针画满 360°；
 * - spinning = true 时锁定 300° 缺口弧并交给 CSS @keyframes 匀速旋转。
 */
function PureCssRing({
  size,
  thickness,
  color,
  progress,
  spinning,
  opacity,
  scale,
}: {
  size: number
  thickness: number
  color: string
  progress: number
  spinning: boolean
  opacity: number
  scale: number
}) {
  const half = size / 2
  const clamped = spinning ? 1 : Math.max(0, Math.min(progress, 1))
  const leftProgress = Math.min(clamped * 2, 1)
  const rightProgress = Math.max(0, Math.min((clamped - 0.5) * 2, 1))
  const leftDeg = spinning ? 0 : (1 - leftProgress) * 180
  const rightDeg = spinning ? 60 : (1 - rightProgress) * 180

  const circleStyle: CSSProperties = {
    borderColor: color,
    borderRadius: '50%',
    borderStyle: 'solid',
    borderWidth: `${String(thickness)}px`,
    boxSizing: 'border-box',
    height: `${String(size)}px`,
    width: `${String(size)}px`,
  }

  return (
    <View
      className="mptk-wave__ring-scale"
      style={{
        height: `${String(size)}px`,
        opacity: spinning ? 1 : opacity,
        transform: `scale(${String(scale)})`,
        width: `${String(size)}px`,
      }}
    >
      <View
        className={['mptk-wave__ring', spinning ? 'mptk-wave__ring--spin' : ''].filter(Boolean).join(' ')}
        style={{
          height: `${String(size)}px`,
          width: `${String(size)}px`,
        }}
      >
        <View
          className="mptk-wave__ring-half mptk-wave__ring-half--left"
          style={{ height: `${String(size)}px`, width: `${String(half)}px` }}
        >
          <View
            className="mptk-wave__ring-clip mptk-wave__ring-clip--left"
            style={{
              height: `${String(size)}px`,
              transform: `rotate(${String(leftDeg)}deg)`,
              width: `${String(half)}px`,
            }}
          >
            <View className="mptk-wave__ring-circle" style={{ ...circleStyle, left: '0px' }} />
          </View>
        </View>
        <View
          className="mptk-wave__ring-half mptk-wave__ring-half--right"
          style={{ height: `${String(size)}px`, width: `${String(half)}px` }}
        >
          <View
            className="mptk-wave__ring-clip mptk-wave__ring-clip--right"
            style={{
              height: `${String(size)}px`,
              transform: `rotate(${String(rightDeg)}deg)`,
              width: `${String(half)}px`,
            }}
          >
            <View className="mptk-wave__ring-circle" style={{ ...circleStyle, right: '0px' }} />
          </View>
        </View>
      </View>
    </View>
  )
}

/** 极简细双下尖角（引导与手动二楼共用同一图形，大小与粗细固定，色值与透明度由外层控制）。 */
function DoubleChevronDown({
  color,
  className,
  style,
}: {
  color?: string
  className?: string
  style?: CSSProperties
}) {
  const chevronStyle: CSSProperties | undefined = color === undefined
    ? undefined
    : { borderBottomColor: color, borderRightColor: color }
  return (
    <View
      className={['mptk-kit-second-floor__guide-indicator', className ?? ''].filter(Boolean).join(' ')}
      style={style}
    >
      <View className="mptk-kit-second-floor__guide-chevron" style={chevronStyle} />
      <View className="mptk-kit-second-floor__guide-chevron" style={chevronStyle} />
    </View>
  )
}

export interface ElasticWaveIndicatorProps {
  state: PullDownRefreshIndicatorState
  dark: boolean
  hasNavBar: boolean
  background?: PullDownRefreshBackground
  offsetY?: number
  ring?: PullDownRefreshRingOptions
  pulling?: ReactNode
  loading?: ReactNode
  content?: (state: PullDownRefreshWaveState) => ReactNode
  hasRefresh?: boolean
  twoLevelActive?: boolean
  twoLevelThreshold?: number
  twoLevelHidden?: boolean
  /** 松手进二楼时先让向下箭头快速渐隐，不跟着波浪滑到底重合关闭按钮。 */
  arrowFading?: boolean
  /** 关闭收回二楼期间全程隐藏箭头。 */
  arrowHidden?: boolean
  /** 进入二楼（full / panel 统一）时波浪执行压平收没动画，不再硬切消失。 */
  openFlatten?: boolean
  postRefreshRetract?: boolean
  nativeStatus?: RefresherNativeStatus | null
  /** 二楼预览让出上方视口：只留波浪轮廓，隐藏向上铺满的 bleed，透出底层二楼。 */
  hideBleed?: boolean
  /** 二楼入口引导预览态：沿用同一条反转波浪与底色，在波腹内渲染极小灰标。 */
  guidePeekActive?: boolean
  /** 引导波腹内小灰标：undefined 默认极简细双下尖角，false 隐藏，其余自定义节点。 */
  guideIndicator?: ReactNode | false
}

/**
 * 零 Canvas 居中波浪刷新头（1 张静态 SVG 贝塞尔 mask-image + 纯 CSS 圆环 + 字体箭头）：
 * - 完整保留 59px 高七控制点波浪曲线与 28px 圆环底距；
 * - 刷新结束回缩期间保持平底并保留转圈图标随色块一体上滑；
 * - 二楼进出期间显式隐藏波浪与箭头，关闭后显式复位 opacity / transform。
 */
export function ElasticWaveIndicator({
  state,
  dark,
  hasNavBar,
  background,
  offsetY = 0,
  ring,
  pulling,
  loading,
  content,
  hasRefresh = true,
  twoLevelActive = false,
  twoLevelThreshold = 220,
  twoLevelHidden = false,
  arrowFading = false,
  arrowHidden = false,
  openFlatten = false,
  postRefreshRetract = false,
  nativeStatus = null,
  hideBleed = false,
  guidePeekActive = false,
  guideIndicator,
}: ElasticWaveIndicatorProps) {
  const isSpinning = state.status === 'refreshing' && !twoLevelHidden
  // 回缩平底态以宿主 postRefreshRetract 为唯一真源（无本地滞后 state），杜绝二次下拉首帧闪出 60° 缺口。
  const stayFlat = !twoLevelHidden && !isSpinning && postRefreshRetract

  const ringSize = typeof ring?.size === 'number' && Number.isFinite(ring.size) && ring.size > 0
    ? ring.size
    : DEFAULT_RING_SIZE
  const ringThickness = typeof ring?.thickness === 'number' && Number.isFinite(ring.thickness) && ring.thickness > 0
    ? ring.thickness
    : DEFAULT_RING_THICKNESS
  const strokeColor = resolvePullDownRingColor(ring?.color)
  const useCustomPull = typeof content === 'function' || pulling !== undefined
  const useCustomLoading = typeof content === 'function' || loading !== undefined

  const guideVisual = !twoLevelHidden && !isSpinning && !stayFlat && guidePeekActive
  const active = !twoLevelHidden && (state.dy > 0 || state.status === 'refreshing' || guideVisual)
  const restHeight = Math.max(state.threshold, 56)
  const bottomClearance = Math.max(restHeight / 2.0 - ringSize / 2.0, 0)
  const drawRange = Math.max(restHeight - bottomClearance, 1)
  // Skyline 在 refresherThreshold 附近会渐近停在 81~83.98；原生已确认 canRefresh / canTwoLevel 时立即画满 360°。
  const reachedRefresh = state.status === 'refreshing'
    || stayFlat
    || nativeStatus === 'canRefresh'
    || nativeStatus === 'canTwoLevel'
    || state.dy >= restHeight
  const progress = reachedRefresh
    ? 1
    : Math.max(0, Math.min((state.dy - bottomClearance) / drawRange, 1))
  const waveState: PullDownRefreshWaveState = {
    status: stayFlat ? 'refreshing' : state.status,
    dy: state.dy,
    threshold: state.threshold,
    progress,
  }
  const bgStyle = resolveWaveBgStyle(background, hasNavBar, dark)
  const showLoadingVisual = isSpinning || stayFlat

  let slotNode: ReactNode = null
  if (guideVisual) {
    if (guideIndicator !== false) {
      slotNode = guideIndicator !== undefined ? (
        <View className="mptk-kit-second-floor__guide-indicator">{guideIndicator}</View>
      ) : (
        <DoubleChevronDown />
      )
    }
  } else if (!twoLevelHidden && (active || stayFlat)) {
    if (typeof content === 'function') {
      slotNode = content(waveState)
    } else if (showLoadingVisual && loading !== undefined) {
      slotNode = loading
    } else if (!showLoadingVisual && pulling !== undefined && progress > 0.01) {
      slotNode = (
        <View className="mptk-wave__pulling" style={{ opacity: progress }}>
          {pulling}
        </View>
      )
    } else if (showLoadingVisual && !useCustomLoading) {
      slotNode = (
        <PureCssRing
          key="spin"
          size={ringSize}
          thickness={ringThickness}
          color={strokeColor}
          progress={1}
          spinning
          opacity={1}
          scale={1}
        />
      )
    } else if (!showLoadingVisual && !useCustomPull) {
      if (twoLevelActive) {
        const stage = resolveTwoLevelStage({
          dy: state.dy,
          refreshThreshold: state.threshold,
          twoLevelThreshold,
          nativeStatus,
        })
        const showRing = hasRefresh && stage.ringOpacity > 0.01 && state.dy > bottomClearance
        const showArrow = hasRefresh
          ? stage.triangleOpacity
          : (state.dy > bottomClearance ? Math.min((state.dy - bottomClearance) / 40, 1) : 0)
        const arrowColor = stage.twoLevelReady
          ? strokeColor
          : (dark ? TRIANGLE_MUTED_DARK : TRIANGLE_MUTED_LIGHT)
        slotNode = (
          <View className="mptk-wave__indicators">
            {showRing ? (
              <PureCssRing
                key="draw"
                size={ringSize}
                thickness={ringThickness}
                color={strokeColor}
                progress={progress}
                spinning={false}
                opacity={progress * stage.ringOpacity}
                scale={stage.ringScale}
              />
            ) : null}
            {!arrowHidden && showArrow > 0.01 ? (
              <DoubleChevronDown
                color={arrowColor}
                className={['mptk-wave__arrow', arrowFading ? 'mptk-wave__arrow--fade-out' : ''].filter(Boolean).join(' ')}
                style={{
                  opacity: arrowFading ? 0 : showArrow,
                }}
              />
            ) : null}
          </View>
        )
      } else if (state.dy > bottomClearance) {
        slotNode = (
          <PureCssRing
            key="draw"
            size={ringSize}
            thickness={ringThickness}
            color={strokeColor}
            progress={progress}
            spinning={false}
            opacity={progress}
            scale={1}
          />
        )
      }
    }
  }

  // 始终显式写入 opacity / transform / pointerEvents，避免 Skyline 过渡后残留隐藏态。
  const waveStyle: CSSProperties = {
    height: `${String(restHeight)}px`,
    opacity: twoLevelHidden ? 0 : 1,
    pointerEvents: 'none',
    transform: 'translateY(0px)',
  }

  const showShape = !twoLevelHidden && (active || stayFlat)

  return (
    <View className="mptk-wave" style={waveStyle}>
      {showShape ? (
        <>
          {!hideBleed ? (
            <View
              className={[
                'mptk-wave__bleed',
                isSpinning ? 'mptk-wave__bleed--spring' : stayFlat ? 'mptk-wave__bleed--flat' : '',
              ].filter(Boolean).join(' ')}
              style={bgStyle}
            />
          ) : null}
          <View
            className={[
              'mptk-wave__svg',
              twoLevelActive ? 'mptk-wave__svg--inverted' : '',
              openFlatten
                ? 'mptk-wave__svg--flatten'
                : (isSpinning ? 'mptk-wave__svg--spring' : stayFlat ? 'mptk-wave__svg--flat' : ''),
            ].filter(Boolean).join(' ')}
            style={twoLevelActive
              ? { backgroundImage: buildInvertedWaveBg(dark ? PAGE_BASE_BG_DARK : PAGE_BASE_BG_LIGHT) }
              : bgStyle}
          />
        </>
      ) : null}
      {slotNode !== null ? (
        <View
          className="mptk-wave__slot"
          style={{
            height: `${String(restHeight)}px`,
            bottom: `${String(-offsetY)}px`,
          }}
        >
          {slotNode}
        </View>
      ) : null}
    </View>
  )
}
