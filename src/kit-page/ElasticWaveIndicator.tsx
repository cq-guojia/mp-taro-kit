import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import Taro from '@tarojs/taro'
import { Canvas, View } from '@tarojs/components'
import type { PullDownRefreshIndicatorState } from './pull-down-refresh.js'
import {
  resolvePullDownRingColor,
  type PullDownRefreshBackground,
  type PullDownRefreshRingOptions,
  type PullDownRefreshWaveGradient,
  type PullDownRefreshWaveState,
} from './pull-down-policy.js'

interface CanvasNode2D {
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D | null
  requestAnimationFrame?: (cb: () => void) => number
  cancelAnimationFrame?: (id: number) => void
}

interface Pt {
  x: number
  y: number
}

interface WavePoints {
  c: Pt
  l1: Pt
  l2: Pt
  l3: Pt
  r1: Pt
  r2: Pt
  r3: Pt
}

// 严格按 DGElasticPullToRefreshView.swift 的 7 控制点三段三次贝塞尔与阻尼弹簧。
// Canvas 仅覆盖底部 120px 的波浪腹部；上方纯色/横向渐变区域由零重绘成本的纯 CSS bleed 层承接。
const WAVE_MAX_HEIGHT = 70
const WAVE_CANVAS_HEIGHT = 120
const TOP_BLEED_HEIGHT = 800
const TOP_BLEED_OVERLAP = 2
const SPRING_DURATION = 0.65
const DEFAULT_RING_SIZE = 28
const DEFAULT_RING_THICKNESS = 2.6

const NAV_BG_LIGHT = '#ffffff'
const NAV_BG_DARK = '#1f2329'
const NO_NAV_BG_LIGHT = '#e9ecf1'
const NO_NAV_BG_DARK = '#2d333b'

// 与 src/design/_tokens.scss 语义 token 同源，供 Canvas 2D strokeStyle 解析品牌色/内置色名。
const TOKEN_HEX_LIGHT: Readonly<Record<string, string>> = {
  'var(--mptk-business)': '#3b5bdb',
  'var(--mptk-success)': '#22c55e',
  'var(--mptk-warning)': '#f59e0b',
  'var(--mptk-danger)': '#ec1313',
  'var(--mptk-control-blue)': '#3b5bdb',
  'var(--mptk-control-green)': '#22c55e',
  'var(--mptk-control-orange)': '#f59e0b',
  'var(--mptk-control-red)': '#ec1313',
}
const TOKEN_HEX_DARK: Readonly<Record<string, string>> = {
  'var(--mptk-business)': '#6b8afd',
  'var(--mptk-success)': '#34d399',
  'var(--mptk-warning)': '#fbbf24',
  'var(--mptk-danger)': '#ff5c5c',
  'var(--mptk-control-blue)': '#6b8afd',
  'var(--mptk-control-green)': '#34d399',
  'var(--mptk-control-orange)': '#fbbf24',
  'var(--mptk-control-red)': '#ff5c5c',
}

function resolveCanvasStrokeColor(color: string | undefined, dark: boolean): string {
  const token = resolvePullDownRingColor(color)
  const map = dark ? TOKEN_HEX_DARK : TOKEN_HEX_LIGHT
  return map[token] ?? token
}

function computeWavePoints(width: number, waveHeight: number): WavePoints {
  const cx = width / 2.0
  // 弹簧过冲向上（waveHeight < 0）时两侧贴死内容顶边，仅中间波腹向上微拱。
  const baseY = waveHeight >= 0 ? WAVE_CANVAS_HEIGHT - waveHeight : WAVE_CANVAS_HEIGHT
  return {
    c: { x: cx, y: baseY + waveHeight * 1.36 },
    l1: { x: cx * 0.71, y: baseY + waveHeight * 0.64 },
    l2: { x: cx * 0.44, y: baseY },
    l3: { x: 0, y: baseY },
    r1: { x: width - cx * 0.71, y: baseY + waveHeight * 0.64 },
    r2: { x: width - cx * 0.44, y: baseY },
    r3: { x: width, y: baseY },
  }
}

function springEase(elapsedSec: number): number {
  if (elapsedSec >= SPRING_DURATION) return 1
  const t = elapsedSec / SPRING_DURATION
  const zeta = 0.45
  const omega = 13.0
  const damped = omega * Math.sqrt(1 - zeta * zeta)
  return 1 - Math.exp(-zeta * omega * t) * (
    Math.cos(damped * t) + ((zeta * omega) / damped) * Math.sin(damped * t)
  )
}

function traceWavePath(ctx: CanvasRenderingContext2D, width: number, pts: WavePoints): void {
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, pts.l3.y)
  ctx.bezierCurveTo(pts.l3.x, pts.l3.y, pts.l2.x, pts.l2.y, pts.l1.x, pts.l1.y)
  ctx.bezierCurveTo(pts.c.x, pts.c.y, pts.r1.x, pts.r1.y, pts.r1.x, pts.r1.y)
  ctx.bezierCurveTo(pts.r1.x, pts.r1.y, pts.r2.x, pts.r2.y, pts.r3.x, pts.r3.y)
  ctx.lineTo(width, 0)
  ctx.closePath()
}

function isGradientBackground(bg: PullDownRefreshBackground | undefined): bg is PullDownRefreshWaveGradient {
  return typeof bg === 'object' && bg !== null && bg.type === 'linear' && Array.isArray(bg.stops) && bg.stops.length > 0
}

function defaultSolidColor(hasNavBar: boolean, dark: boolean): string {
  return hasNavBar
    ? (dark ? NAV_BG_DARK : NAV_BG_LIGHT)
    : (dark ? NO_NAV_BG_DARK : NO_NAV_BG_LIGHT)
}

function resolveBleedStyle(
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
    // 纵向渐变取底边色标无缝承接头部底沿。
    const last = background.stops[background.stops.length - 1]
    return { backgroundColor: last?.color ?? defaultSolidColor(hasNavBar, dark) }
  }
  return { backgroundColor: background ?? defaultSolidColor(hasNavBar, dark) }
}

function resolveCanvasFill(
  ctx: CanvasRenderingContext2D,
  width: number,
  background: PullDownRefreshBackground | undefined,
  hasNavBar: boolean,
  dark: boolean,
): string | CanvasGradient {
  if (isGradientBackground(background)) {
    if (background.direction === 'horizontal') {
      const gradient = ctx.createLinearGradient(0, 0, width, 0)
      for (const stop of background.stops) {
        gradient.addColorStop(Math.max(0, Math.min(1, stop.offset)), stop.color)
      }
      return gradient
    }
    const last = background.stops[background.stops.length - 1]
    return last?.color ?? defaultSolidColor(hasNavBar, dark)
  }
  return background ?? defaultSolidColor(hasNavBar, dark)
}

// 还原原本纯色圆端帽圆环（无渐变），仅采用加粗后的默认线宽（2.6px，可通过 ring.thickness 调整）：
// - pulling/ready：底边固定安全距，未露出不画；露出后从底端边渐显(0->1)边画完整整圆(0->360°)，画满后静止不转；
// - refreshing：保持 100% 不透明并按真实时间匀速旋转。
function drawLoadingCircle(
  ctx: CanvasRenderingContext2D,
  width: number,
  currentHeight: number,
  spinning: boolean,
  spinAngle: number,
  color: string,
  restHeight: number,
  ringSize: number,
  ringThickness: number,
  offsetY: number,
): void {
  const r = Math.max((ringSize - ringThickness) / 2.0, 2)
  const halfRest = restHeight / 2.0
  const bottomClearance = Math.max(halfRest - ringSize / 2.0, 0)
  if (!spinning && currentHeight <= bottomClearance) return

  const cy = WAVE_CANVAS_HEIGHT - halfRest + offsetY
  const cx = width / 2.0
  let alpha = 1
  let startAngle = -Math.PI / 2
  let span = Math.PI * 1.7

  if (spinning) {
    startAngle = -Math.PI / 2 + spinAngle
  } else {
    const drawRange = Math.max(restHeight - bottomClearance, 1)
    const p = Math.max(0, Math.min((currentHeight - bottomClearance) / drawRange, 1))
    alpha = p
    startAngle = Math.PI / 2
    span = p * Math.PI * 2
  }
  if (alpha <= 0.01 || span <= 0.01) return

  ctx.globalAlpha = alpha
  ctx.strokeStyle = color
  ctx.lineWidth = ringThickness
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx, cy, r, startAngle, startAngle + span, false)
  ctx.stroke()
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
}

let seq = 0

/**
 * 内置居中弹性波浪刷新头：
 * - 底层 120px 小 Canvas 绘制波腹曲线，上方纯 CSS bleed 层零重绘成本遮盖任意深度下拉与回弹；
 * - 上层普通 View 槽位居中承载默认可配圆环（跟随品牌色 `--mptk-business`）或自定义 `pulling` / `loading` / `content` 槽位。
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
}: ElasticWaveIndicatorProps) {
  const idRef = useRef<string>()
  if (idRef.current === undefined) {
    seq += 1
    idRef.current = `mptk-wave-${String(seq)}`
  }
  const canvasRef = useRef<CanvasNode2D | null>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const sizeRef = useRef<{ width: number; height: number } | null>(null)
  const queryingRef = useRef(false)
  const stateRef = useRef(state)
  stateRef.current = state
  const rafRef = useRef<number | null>(null)
  const dragRafRef = useRef<number | null>(null)
  const lastWaveHeightRef = useRef(0)

  const ringSize = typeof ring?.size === 'number' && Number.isFinite(ring.size) && ring.size > 0
    ? ring.size
    : DEFAULT_RING_SIZE
  const ringThickness = typeof ring?.thickness === 'number' && Number.isFinite(ring.thickness) && ring.thickness > 0
    ? ring.thickness
    : DEFAULT_RING_THICKNESS
  const strokeColor = resolveCanvasStrokeColor(ring?.color, dark)
  const useCustomPull = typeof content === 'function' || pulling !== undefined
  const useCustomLoading = typeof content === 'function' || loading !== undefined

  const themeRef = useRef({
    background,
    hasNavBar,
    dark,
    strokeColor,
    ringSize,
    ringThickness,
    offsetY,
    useCustomPull,
    useCustomLoading,
  })
  themeRef.current = {
    background,
    hasNavBar,
    dark,
    strokeColor,
    ringSize,
    ringThickness,
    offsetY,
    useCustomPull,
    useCustomLoading,
  }

  const drawFrame = (waveHeight: number, height: number, spinning: boolean, spinAngle = 0): void => {
    const ctx = ctxRef.current
    const size = sizeRef.current
    if (ctx === null || size === null) return
    ctx.clearRect(0, 0, size.width, size.height)
    if (height <= 0 && !spinning) return
    const pts = computeWavePoints(size.width, waveHeight)
    traceWavePath(ctx, size.width, pts)
    const cfg = themeRef.current
    ctx.fillStyle = resolveCanvasFill(ctx, size.width, cfg.background, cfg.hasNavBar, cfg.dark)
    ctx.fill()
    if (spinning ? cfg.useCustomLoading : cfg.useCustomPull) return
    const restHeight = Math.max(stateRef.current.threshold, 56)
    const bottomClearance = Math.max(restHeight / 2.0 - cfg.ringSize / 2.0, 0)
    if (!spinning && height <= bottomClearance) return
    ctx.save()
    traceWavePath(ctx, size.width, pts)
    ctx.clip()
    drawLoadingCircle(
      ctx,
      size.width,
      height,
      spinning,
      spinAngle,
      cfg.strokeColor,
      restHeight,
      cfg.ringSize,
      cfg.ringThickness,
      cfg.offsetY,
    )
    ctx.restore()
  }

  const paintDrag = (): void => {
    const height = Math.max(0, stateRef.current.dy)
    if (height <= 0) {
      lastWaveHeightRef.current = 0
      drawFrame(0, 0, false)
      return
    }
    const waveHeight = Math.min((height / 3.0) * 2.1, WAVE_MAX_HEIGHT)
    lastWaveHeightRef.current = waveHeight
    drawFrame(waveHeight, height, false)
  }

  const cancelDragRaf = (): void => {
    const canvas = canvasRef.current
    if (dragRafRef.current !== null && canvas?.cancelAnimationFrame) {
      canvas.cancelAnimationFrame(dragRafRef.current)
    }
    dragRafRef.current = null
  }

  const scheduleDragPaint = (): void => {
    const canvas = canvasRef.current
    if (!canvas?.requestAnimationFrame) {
      paintDrag()
      return
    }
    if (dragRafRef.current !== null) return
    dragRafRef.current = canvas.requestAnimationFrame(() => {
      dragRafRef.current = null
      if (stateRef.current.status === 'pulling' || stateRef.current.status === 'ready') {
        paintDrag()
      }
    })
  }

  const cancelRaf = (): void => {
    const canvas = canvasRef.current
    if (rafRef.current !== null && canvas?.cancelAnimationFrame) {
      canvas.cancelAnimationFrame(rafRef.current)
    }
    rafRef.current = null
  }

  const ensureCanvas = (): void => {
    if (ctxRef.current !== null || queryingRef.current) return
    queryingRef.current = true
    Taro.createSelectorQuery()
      .select(`#${idRef.current}`)
      .fields({ node: true, size: true })
      .exec((res) => {
        queryingRef.current = false
        const hit = res?.[0] as { node?: CanvasNode2D; width?: number; height?: number } | null | undefined
        const canvas = hit?.node
        const width = hit?.width ?? 0
        const height = hit?.height ?? 0
        if (!canvas || width <= 0 || height <= 0) return
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        const info = typeof Taro.getWindowInfo === 'function' ? Taro.getWindowInfo() : null
        const dpr = info?.pixelRatio && Number.isFinite(info.pixelRatio) ? info.pixelRatio : 2
        canvas.width = Math.round(width * dpr)
        canvas.height = Math.round(height * dpr)
        ctx.scale(dpr, dpr)
        canvasRef.current = canvas
        ctxRef.current = ctx
        sizeRef.current = { width, height }
        if (stateRef.current.status === 'refreshing') {
          const restH = Math.max(stateRef.current.threshold, 56)
          drawFrame(0, restH, true, 0)
        } else {
          paintDrag()
        }
      })
  }

  useEffect(() => {
    const timer = setTimeout(ensureCanvas, 50)
    return () => {
      clearTimeout(timer)
      cancelDragRaf()
      cancelRaf()
    }
  }, [])

  // refreshing：完整跑完阻尼弹簧（含过冲回弹，不可按 t < 1 提前截断）并驱动纯色圆环匀速旋转。
  useEffect(() => {
    if (state.status !== 'idle') ensureCanvas()
    const canvas = canvasRef.current
    const size = sizeRef.current
    if (state.status === 'refreshing' && canvas && size) {
      cancelDragRaf()
      cancelRaf()
      const restH = Math.max(stateRef.current.threshold, 56)
      const fromWaveHeight = Math.max(lastWaveHeightRef.current, 24)
      lastWaveHeightRef.current = 0
      const startTime = Date.now()
      const tick = () => {
        const elapsedSec = (Date.now() - startTime) / 1000
        const t = springEase(elapsedSec)
        const waveHeight = fromWaveHeight * (1 - t)
        const spinAngle = elapsedSec * 8.0
        drawFrame(waveHeight, restH, true, spinAngle)
        if (elapsedSec < SPRING_DURATION || !themeRef.current.useCustomLoading) {
          rafRef.current = canvas.requestAnimationFrame?.(tick) ?? null
        } else {
          rafRef.current = null
        }
      }
      if (canvas.requestAnimationFrame) {
        rafRef.current = canvas.requestAnimationFrame(tick)
      } else {
        drawFrame(0, restH, true, 0)
      }
      return cancelRaf
    }
    cancelRaf()
    if (state.status === 'idle') {
      cancelDragRaf()
      lastWaveHeightRef.current = 0
      paintDrag()
    }
    return undefined
  }, [state.status, background, hasNavBar, dark, strokeColor, ringSize, ringThickness, offsetY])

  useEffect(() => {
    if (state.dy > 0) ensureCanvas()
    if (state.status === 'pulling' || state.status === 'ready') {
      scheduleDragPaint()
    }
  }, [state.status, state.dy, state.threshold, background, hasNavBar, dark, strokeColor, ringSize, ringThickness, offsetY])

  const active = state.dy > 0 || state.status === 'refreshing'
  const restHeight = Math.max(state.threshold, 56)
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

  let slotNode: ReactNode = null
  if (active) {
    if (typeof content === 'function') {
      slotNode = content(waveState)
    } else if (state.status === 'refreshing' && loading !== undefined) {
      slotNode = loading
    } else if (state.status !== 'refreshing' && pulling !== undefined && progress > 0.01) {
      slotNode = (
        <View className="mptk-wave__pulling" style={{ opacity: progress }}>
          {pulling}
        </View>
      )
    }
  }

  return (
    <View className="mptk-wave" style={{ height: `${String(WAVE_CANVAS_HEIGHT)}px` }}>
      {active ? (
        <View
          className="mptk-wave__bleed"
          style={{
            ...resolveBleedStyle(background, hasNavBar, dark),
            bottom: `${String(WAVE_CANVAS_HEIGHT - TOP_BLEED_OVERLAP)}px`,
            height: `${String(TOP_BLEED_HEIGHT)}px`,
          }}
        />
      ) : null}
      <Canvas
        id={idRef.current}
        type="2d"
        className="mptk-wave__canvas"
        style={{ height: `${String(WAVE_CANVAS_HEIGHT)}px` }}
      />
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
