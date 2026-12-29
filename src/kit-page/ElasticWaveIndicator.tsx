import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { View } from '@tarojs/components'
import { Icon } from '../icon/Icon.js'
import type { PullDownRefreshIndicatorState } from './pull-down-refresh.js'
import {
  resolvePullDownRingColor,
  type PullDownRefreshBackground,
  type PullDownRefreshRingOptions,
  type PullDownRefreshWaveGradient,
  type PullDownRefreshWaveState,
} from './pull-down-policy.js'
import { resolveTwoLevelStage } from './second-floor.js'

// 零 Canvas + 单张静态 SVG 贝塞尔 mask-image 波浪方案（兼容 Skyline 与 WebView）：
// - 形状 1:1 还原 DGElasticPullToRefresh 七控制点三段曲线（两侧平肩 + 内凹转折 + 正中波腹），
//   高度 59px（匹配 threshold=84 时原 84/3*2.1=58.8px），波腹贴底、圆环居中（底距留足 28px）；
// - 下拉与取消回弹随 ScrollView 原生 UI 线程平滑滑入/滑出，零 Canvas 丢上下文、零 rAF 滞后；
// - 刷新中用 CSS 关键帧把两侧波肩压平到底边（同时 bleed 同步下移铺满白底）+ 双半圆纯色圆环旋转；
// - 二楼阶段用纯 CSS 边框实心倒三角，展开后整块波浪向下扫离视口并显式复位 opacity / transform。
// 波浪几何高度（118rpx ≈ 59px，750 稿口径）与 bleed 下移关键帧统一写在 page-scroll.scss，
// 走 Taro pxtransform 转 rpx，避免内联 px 与 SCSS rpx 在不同屏宽下错位。
const SWEEP_EXTRA_CLEARANCE = 80
const SWEEP_DURATION_MS = 420
const DEFAULT_RING_SIZE = 28
const DEFAULT_RING_THICKNESS = 2.6

const NAV_BG_LIGHT = '#ffffff'
const NAV_BG_DARK = '#1f2329'
const NO_NAV_BG_LIGHT = '#e9ecf1'
const NO_NAV_BG_DARK = '#2d333b'
const TRIANGLE_MUTED_LIGHT = '#8c96a6'
const TRIANGLE_MUTED_DARK = '#9ba3af'

function isGradientBackground(bg: PullDownRefreshBackground | undefined): bg is PullDownRefreshWaveGradient {
  return typeof bg === 'object' && bg !== null && bg.type === 'linear' && Array.isArray(bg.stops) && bg.stops.length > 0
}

function defaultSolidColor(hasNavBar: boolean, dark: boolean): string {
  return hasNavBar
    ? (dark ? NAV_BG_DARK : NAV_BG_LIGHT)
    : (dark ? NO_NAV_BG_DARK : NO_NAV_BG_LIGHT)
}

function resolveWaveBgStyle(
  background: PullDownRefreshBackground | undefined,
  hasNavBar: boolean,
  dark: boolean,
): CSSProperties {
  if (isGradientBackground(background)) {
    if (background.direction === 'horizontal') {
      const stops = background.stops
        .map((stop) => `${stop.color} ${String(Math.round(Math.max(0, Math.min(1, stop.offset)) * 100))}%`)
        .join(', ')
      return { backgroundImage: `linear-gradient(90deg, ${stops})` }
    }
    const last = background.stops[background.stops.length - 1]
    return { backgroundColor: last?.color ?? defaultSolidColor(hasNavBar, dark) }
  }
  return { backgroundColor: background ?? defaultSolidColor(hasNavBar, dark) }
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
      className={['mptk-wave__ring', spinning ? 'mptk-wave__ring--spin' : ''].filter(Boolean).join(' ')}
      style={{
        height: `${String(size)}px`,
        opacity: spinning ? 1 : opacity,
        transform: `scale(${String(scale)})`,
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
  twoLevelOpen?: boolean
  twoLevelClosing?: boolean
  postRefreshRetract?: boolean
  sweepHeight?: number | null
}

/**
 * 零 Canvas 居中波浪刷新头（1 张静态 SVG 贝塞尔 mask-image + 纯 CSS 圆环/三角/动画）：
 * - 完整保留原 59px 高七控制点波浪曲线与 28px 圆环底距；
 * - 开发者工具与 Skyline/WebView 真机表现一致，不再依赖 Canvas 节点查询或上下文；
 * - 二楼展开后整块波浪向下扫离视口，关闭时显式复位 opacity / transform。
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
  twoLevelOpen = false,
  twoLevelClosing = false,
  postRefreshRetract = false,
  sweepHeight = null,
}: ElasticWaveIndicatorProps) {
  const [sweepPhase, setSweepPhase] = useState<'idle' | 'start' | 'run' | 'done'>('idle')
  useEffect(() => {
    if (!twoLevelOpen || twoLevelClosing) {
      setSweepPhase('idle')
      return undefined
    }
    setSweepPhase('start')
    const startTimer = setTimeout(() => setSweepPhase('run'), 16)
    const doneTimer = setTimeout(() => setSweepPhase('done'), SWEEP_DURATION_MS + 40)
    return () => {
      clearTimeout(startTimer)
      clearTimeout(doneTimer)
    }
  }, [twoLevelOpen, twoLevelClosing])

  const isSpinning = state.status === 'refreshing' && !twoLevelOpen && !twoLevelClosing
  // 刷新进入转圈压平后，直到回到 idle 且 dy <= 0（且非刷新回缩阶段）或宿主结束回缩锁定前保持平底，
  // 避免松手结束时两侧波肩弹回曲线再收回；同时新一轮下拉增大 dy 时立刻解锁。
  const [flattenedAfterRefresh, setFlattenedAfterRefresh] = useState(false)
  const prevPostRefreshRetractRef = useRef(postRefreshRetract)
  useEffect(() => {
    const retractEnded = prevPostRefreshRetractRef.current && !postRefreshRetract
    prevPostRefreshRetractRef.current = postRefreshRetract
    if (isSpinning) {
      setFlattenedAfterRefresh(true)
    } else if (retractEnded || twoLevelOpen || twoLevelClosing || (!postRefreshRetract && state.status === 'idle' && state.dy <= 0)) {
      setFlattenedAfterRefresh(false)
    }
  }, [isSpinning, twoLevelOpen, twoLevelClosing, postRefreshRetract, state.status, state.dy])
  const stayFlat = !twoLevelOpen && !twoLevelClosing && !isSpinning && (postRefreshRetract || flattenedAfterRefresh)

  const ringSize = typeof ring?.size === 'number' && Number.isFinite(ring.size) && ring.size > 0
    ? ring.size
    : DEFAULT_RING_SIZE
  const ringThickness = typeof ring?.thickness === 'number' && Number.isFinite(ring.thickness) && ring.thickness > 0
    ? ring.thickness
    : DEFAULT_RING_THICKNESS
  const strokeColor = resolvePullDownRingColor(ring?.color)
  const useCustomPull = typeof content === 'function' || pulling !== undefined
  const useCustomLoading = typeof content === 'function' || loading !== undefined

  const active = !twoLevelClosing && (state.dy > 0 || state.status === 'refreshing')
  const sweeping = twoLevelOpen && !twoLevelClosing && (sweepPhase === 'start' || sweepPhase === 'run')
  const sweepHidden = twoLevelClosing || (twoLevelOpen && sweepPhase === 'done')
  const restHeight = Math.max(state.threshold, 56)
  const sweepDistance = (typeof sweepHeight === 'number' && Number.isFinite(sweepHeight) && sweepHeight > 0
    ? sweepHeight
    : 800) + SWEEP_EXTRA_CLEARANCE
  const bottomClearance = Math.max(restHeight / 2.0 - ringSize / 2.0, 0)
  const drawRange = Math.max(restHeight - bottomClearance, 1)
  const progress = state.status === 'refreshing'
    ? 1
    : Math.max(0, Math.min((state.dy - bottomClearance) / drawRange, 1))
  const waveState: PullDownRefreshWaveState = {
    status: state.status,
    dy: state.dy,
    threshold: state.threshold,
    progress,
  }
  const bgStyle = resolveWaveBgStyle(background, hasNavBar, dark)

  let slotNode: ReactNode = null
  if (active && !twoLevelOpen && !stayFlat) {
    if (typeof content === 'function') {
      slotNode = content(waveState)
    } else if (isSpinning && loading !== undefined) {
      slotNode = loading
    } else if (!isSpinning && pulling !== undefined && progress > 0.01) {
      slotNode = (
        <View className="mptk-wave__pulling" style={{ opacity: progress }}>
          {pulling}
        </View>
      )
    } else if (isSpinning && !useCustomLoading) {
      slotNode = (
        <PureCssRing
          size={ringSize}
          thickness={ringThickness}
          color={strokeColor}
          progress={1}
          spinning
          opacity={1}
          scale={1}
        />
      )
    } else if (!isSpinning && !useCustomPull) {
      if (twoLevelActive) {
        const stage = resolveTwoLevelStage({
          dy: state.dy,
          refreshThreshold: state.threshold,
          twoLevelThreshold,
        })
        const showRing = hasRefresh && stage.ringOpacity > 0.01 && state.dy > bottomClearance
        const showTriangle = hasRefresh ? stage.triangleOpacity : Math.min(state.dy / 60, 1)
        const triScale = hasRefresh ? stage.triangleScale : (0.85 + Math.min(state.dy / twoLevelThreshold, 1) * 0.3)
        const triColor = stage.twoLevelReady
          ? strokeColor
          : (dark ? TRIANGLE_MUTED_DARK : TRIANGLE_MUTED_LIGHT)
        slotNode = (
          <View className="mptk-wave__indicators">
            {showRing ? (
              <PureCssRing
                size={ringSize}
                thickness={ringThickness}
                color={strokeColor}
                progress={progress}
                spinning={false}
                opacity={progress * stage.ringOpacity}
                scale={stage.ringScale}
              />
            ) : null}
            {showTriangle > 0.01 ? (
              <Icon
                name="common.base:jiantou-xia"
                size={Math.round(ringSize * 2)}
                className="mptk-wave__arrow"
                style={{
                  color: triColor,
                  opacity: showTriangle,
                  transform: `scale(${String(triScale)})`,
                }}
              />
            ) : null}
          </View>
        )
      } else if (state.dy > bottomClearance) {
        slotNode = (
          <PureCssRing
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

  // 始终显式写入 opacity / transform / pointerEvents，避免 Skyline 过渡结束后移除内联键导致残留隐藏态。
  const waveStyle: CSSProperties = twoLevelClosing
    ? {
      height: `${String(restHeight)}px`,
      opacity: 0,
      pointerEvents: 'none',
      transform: 'translateY(0px)',
    }
    : sweepHidden
      ? {
        height: `${String(restHeight)}px`,
        opacity: 0,
        pointerEvents: 'none',
        transform: `translateY(${String(sweepDistance)}px)`,
      }
      : sweeping
        ? {
          height: `${String(restHeight)}px`,
          opacity: sweepPhase === 'run' ? 0 : 1,
          pointerEvents: 'none',
          transform: `translateY(${sweepPhase === 'run' ? String(sweepDistance) : '0'}px)`,
        }
        : {
          height: `${String(restHeight)}px`,
          opacity: 1,
          pointerEvents: 'none',
          transform: 'translateY(0px)',
        }

  const showShape = !twoLevelClosing && (active || twoLevelOpen || stayFlat)

  return (
    <View
      className={['mptk-wave', sweeping ? 'mptk-wave--sweeping' : ''].filter(Boolean).join(' ')}
      style={waveStyle}
    >
      {showShape ? (
        <>
          <View
            className={[
              'mptk-wave__bleed',
              isSpinning ? 'mptk-wave__bleed--spring' : stayFlat ? 'mptk-wave__bleed--flat' : '',
            ].filter(Boolean).join(' ')}
            style={bgStyle}
          />
          <View
            className={[
              'mptk-wave__svg',
              isSpinning ? 'mptk-wave__svg--spring' : stayFlat ? 'mptk-wave__svg--flat' : '',
            ].filter(Boolean).join(' ')}
            style={bgStyle}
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
