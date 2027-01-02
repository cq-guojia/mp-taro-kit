import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ScrollView, Text, View } from '@tarojs/components'
import { CloseGlyph } from '../close-glyph/CloseGlyph.js'
import { resolveBackgroundStyle } from './pull-down-policy.js'
import {
  resolvePullProgress,
  resolveSecondFloorPreview,
  resolveSecondFloorStatus,
  type SecondFloorMode,
  type SecondFloorStatus,
} from './second-floor.js'
import type { SecondFloorStateSnapshot } from './second-floor-policy.js'

/** 下拉位移帧通道：dy 只广播给指示器与二楼预览局部子树，不触发 KitPage / 页面 children 重渲染。 */
export interface MotionFrameChannel {
  get(): number
  emit(dy: number): void
  subscribe(listener: (dy: number) => void): () => void
}

export type TwoLevelPhase = 'idle' | 'open' | 'closing'

export interface SecondFloorLayerState {
  status: SecondFloorStatus
  /** 当前下拉位移（px）。 */
  dy: number
  /** 触发二楼的下拉阈值（px）。 */
  threshold: number
  /** 0..1 归一化下拉进度，供二楼内容做渐显/缩放。 */
  progress: number
  /** 主动关闭二楼并返回一楼（供自定义关闭按钮调用）。 */
  close: () => void
  /** 是否配置了展开二楼时收起顶部固定区（对应 `secondFloor.hideNavBar`）。 */
  hideNavBar: boolean
  /** `hideNavBar` 为真且二楼处于展开态（顶部固定区已全部收起）时为 true。 */
  navBarCollapsed: boolean
  /** 顶部固定区（navBar + header）实测总高度（px）；均未传时为 0。 */
  topAreaHeight: number
  /** 状态栏高度（px），取自 safeArea.statusBar。 */
  statusBarHeight: number
  /** 右上胶囊几何（px），取自 safeArea.menuButton；供业务避让胶囊。 */
  menuButton: { top: number; height: number; left?: number; width?: number }
}

export interface SecondFloorLayerProps {
  channel: MotionFrameChannel
  phase: TwoLevelPhase
  settling: boolean
  settlingTargetHeight: number
  suppressed: boolean
  mode: SecondFloorMode
  resolvedHeight?: string
  threshold: number
  revealHeight: number
  previewStart: number
  hintEnd: number
  closeThreshold: number
  scrollEnabled: boolean
  closeButton: {
    enabled: boolean
    render?: (close: () => void) => ReactNode
    iconSize: number
    bottom?: string
    text: string
  }
  panelCornersVisible: boolean
  panelRadius: string
  panelCornerColor: string
  panelBackgroundCss: string
  previewCurve: { minOpacity: number; hintOpacity: number; maxOpacity: number; minScale: number; maxScale: number }
  guideOpacity: number
  transitionDurationMs: number
  transitionEasing: string
  onStateChange?: (state: SecondFloorStateSnapshot) => void
  hideNavBar: boolean
  navBarCollapsed: boolean
  topAreaHeight: number
  statusBarHeight: number
  menuButton: { top: number; height: number; left?: number; width?: number }
  content?: ReactNode | ((state: SecondFloorLayerState) => ReactNode)
  onClose: () => void
  guidePeekActive?: boolean
  guidePeekHeight?: number
}

function touchClientY(event: unknown, field: 'touches' | 'changedTouches'): number | null {
  const touch = (event as Record<string, readonly { clientY?: unknown }[] | undefined> | undefined)?.[field]?.[0]
  return typeof touch?.clientY === 'number' && Number.isFinite(touch.clientY) ? touch.clientY : null
}

function stopTouchPropagation(event: unknown): void {
  const stop = (event as { stopPropagation?: () => void } | undefined)?.stopPropagation
  if (typeof stop === 'function') stop.call(event)
}

/** 二楼卡片：预览态（半透明微缩）与展开/收起态共用同一节点，full / panel 只差容器高度。 */
function SecondFloorPanel({
  mode,
  height,
  node,
  onClose,
  closeButton,
  scrollEnabled = true,
  closeThreshold = 80,
  closing = false,
  phaseClass = '',
  panelStyle,
  panelRadius,
  panelBackgroundStyle,
}: {
  mode: SecondFloorMode
  height?: string
  node: ReactNode
  onClose: () => void
  closeButton: SecondFloorLayerProps['closeButton']
  scrollEnabled?: boolean
  closeThreshold?: number
  closing?: boolean
  phaseClass?: string
  panelStyle?: CSSProperties
  panelRadius?: string
  panelBackgroundStyle?: CSSProperties
}): ReactNode {
  const gestureRef = useRef<{ startY: number | null; startTop: number; scrolled: boolean }>({
    startY: null,
    startTop: 0,
    scrolled: false,
  })
  const innerScrollTopRef = useRef(0)

  const handleTouchStart = (event: unknown): void => {
    gestureRef.current = { startY: touchClientY(event, 'touches'), startTop: innerScrollTopRef.current, scrolled: false }
  }
  const handleInnerScroll = (event: unknown): void => {
    const top = (event as { detail?: { scrollTop?: unknown } } | undefined)?.detail?.scrollTop
    if (typeof top !== 'number' || !Number.isFinite(top)) return
    innerScrollTopRef.current = top
    if (Math.abs(top - gestureRef.current.startTop) > 2) gestureRef.current.scrolled = true
  }
  const handleTouchEnd = (event: unknown): void => {
    const { startY, scrolled } = gestureRef.current
    gestureRef.current.startY = null
    if (startY === null || scrolled) return
    const endY = touchClientY(event, 'changedTouches')
    if (endY === null) return
    if (startY - endY >= closeThreshold) onClose()
  }
  // Skyline 下 ScrollView 内的触摸不冒泡到外层，内滚区自己接一份并阻断冒泡，避免 WebView 双触发。
  const handleScrollTouchStart = (event: unknown): void => {
    stopTouchPropagation(event)
    handleTouchStart(event)
  }
  const handleScrollTouchEnd = (event: unknown): void => {
    stopTouchPropagation(event)
    handleTouchEnd(event)
  }

  const classes = [
    'mptk-kit-second-floor',
    `mptk-kit-second-floor--${mode}`,
    phaseClass,
  ].filter(Boolean).join(' ')
  const style: CSSProperties = {
    ...(height === undefined ? {} : { height }),
    ...(mode === 'panel' && panelRadius !== undefined
      ? { borderBottomLeftRadius: panelRadius, borderBottomRightRadius: panelRadius }
      : {}),
    ...panelBackgroundStyle,
    ...panelStyle,
  }

  return (
    <View
      className={classes}
      style={style}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <ScrollView
        className="mptk-kit-second-floor__body mptk-kit-second-floor__scroll mptk-kit-second-floor__scroll--hide-bar"
        type="custom"
        scrollY={scrollEnabled}
        enhanced
        bounces={false}
        showScrollbar={false}
        onScroll={handleInnerScroll}
        onTouchStart={handleScrollTouchStart}
        onTouchEnd={handleScrollTouchEnd}
        onTouchCancel={handleScrollTouchEnd}
      >
        {node}
      </ScrollView>
      {closeButton.enabled ? (
        <View
          className={[
            'mptk-kit-second-floor__handle',
            mode === 'panel' ? 'mptk-kit-second-floor__handle--panel' : '',
            closing ? 'mptk-kit-second-floor__handle--closing' : '',
          ].filter(Boolean).join(' ')}
          style={closeButton.bottom === undefined ? undefined : { bottom: closeButton.bottom }}
          onClick={closeButton.render !== undefined || closing ? undefined : onClose}
        >
          {closeButton.render !== undefined ? closeButton.render(onClose) : (
            <>
              <View className="mptk-kit-second-floor__close-btn">
                <CloseGlyph size={closeButton.iconSize} />
              </View>
              {closeButton.text ? <Text className="mptk-kit-second-floor__close-text">{closeButton.text}</Text> : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  )
}

/**
 * 二楼浮层局部子树：订阅 dy 帧通道，独立承担预览渐显/微缩与展开/收起过渡，
 * 不随一楼滚动内容移动，也不触发整页重渲染；按需挂入 kit-page/with-features 槽位。
 */
export function SecondFloorLayer({
  channel,
  phase,
  settling,
  settlingTargetHeight,
  suppressed,
  mode,
  resolvedHeight,
  threshold,
  revealHeight,
  previewStart,
  hintEnd,
  closeThreshold,
  scrollEnabled,
  closeButton,
  panelCornersVisible,
  panelRadius,
  panelCornerColor,
  panelBackgroundCss,
  previewCurve,
  guideOpacity,
  transitionDurationMs,
  transitionEasing,
  onStateChange,
  hideNavBar,
  navBarCollapsed,
  topAreaHeight,
  statusBarHeight,
  menuButton,
  content,
  onClose,
  guidePeekActive = false,
  guidePeekHeight = 0,
}: SecondFloorLayerProps): ReactNode {
  const [rawDy, setRawDy] = useState(() => channel.get())
  useEffect(() => channel.subscribe((next) => {
    setRawDy((prev) => (prev === next ? prev : next))
  }), [channel])

  // 松手进二楼时，仅当 content 为渲染函数（或订阅了 onStateChange）才逐帧推进 progress/dy，
  // 静态 JSX 节点不启 24ms 定时器，避免展开动画期无意义地空刷重渲染。
  const needsOpenProgress = typeof content === 'function' || onStateChange !== undefined
  const progressCeiling = Math.max(revealHeight, threshold)
  const [openProgressDy, setOpenProgressDy] = useState<number | null>(null)
  useEffect(() => {
    if (phase !== 'open' || !needsOpenProgress) {
      setOpenProgressDy(null)
      return
    }
    const startDy = Math.max(channel.get(), 0)
    const targetDy = progressCeiling
    if (startDy >= targetDy) {
      setOpenProgressDy(targetDy)
      return
    }
    setOpenProgressDy(startDy)
    const startAt = Date.now()
    const timer = setInterval(() => {
      const elapsed = Date.now() - startAt
      const t = Math.min(elapsed / transitionDurationMs, 1)
      const eased = 1 - (1 - t) ** 3
      const next = startDy + (targetDy - startDy) * eased
      setOpenProgressDy(t >= 1 ? targetDy : next)
      if (t >= 1) clearInterval(timer)
    }, 24)
    return () => { clearInterval(timer) }
  }, [phase, progressCeiling, channel, transitionDurationMs, needsOpenProgress])

  // 满宽同色底板从 dy=0 到展开全程恒定；刷新转圈与回缩期间只屏蔽二楼内容，绝不漏出预览残影。
  // 引导 peek / retract 全程锁定 100% 宽度/缩放、60% 不透明度（不因微抖 rawDy>0 骤降到预览 0.08 闪烁消失）；
  // 只有用户明确继续下拉（releaseForPull 把 guidePeekActive 置 false）后才切回跟手预览插值。
  const guideVisual = phase === 'idle' && guidePeekActive && !settling
  const effectiveRawDy = rawDy > 0 ? rawDy : guidePeekActive ? Math.max(guidePeekHeight, 0) : 0
  const hidePanel = phase === 'idle' && suppressed
  const preview = guideVisual
    ? { progress: 1, opacity: guideOpacity, scale: 1 }
    : resolveSecondFloorPreview(effectiveRawDy, previewStart, progressCeiling, hintEnd, previewCurve)
  const inPreview = effectiveRawDy > previewStart || guideVisual
  const visible = (phase !== 'idle' || inPreview || settling || guidePeekActive) && !hidePanel

  let phaseClass = 'mptk-kit-second-floor--preview'
  let panelStyle: CSSProperties
  if (phase === 'open') {
    phaseClass = 'mptk-kit-second-floor--open'
    panelStyle = {
      opacity: 1,
      transform: 'scale(1)',
      pointerEvents: 'auto',
      transitionDuration: `${String(transitionDurationMs)}ms`,
      transitionTimingFunction: transitionEasing,
    }
  } else if (phase === 'closing') {
    phaseClass = 'mptk-kit-second-floor--closing'
    panelStyle = {
      opacity: 0,
      transform: `scale(${String(Number(previewCurve.minScale.toFixed(4)))})`,
      pointerEvents: 'none',
      transitionDuration: `${String(transitionDurationMs)}ms`,
      transitionTimingFunction: transitionEasing,
    }
  } else if (settling) {
    phaseClass = 'mptk-kit-second-floor--settling'
    panelStyle = {
      opacity: 0,
      transform: `scale(${String(Number(previewCurve.minScale.toFixed(4)))})`,
      pointerEvents: 'none',
      transitionDuration: `${String(transitionDurationMs)}ms`,
      transitionTimingFunction: transitionEasing,
    }
  } else if (guideVisual) {
    phaseClass = 'mptk-kit-second-floor--preview'
    panelStyle = { opacity: guideOpacity, transform: 'scale(1)', pointerEvents: 'none' }
  } else {
    panelStyle = {
      opacity: Number(preview.opacity.toFixed(4)),
      transform: `scale(${String(Number(preview.scale.toFixed(4)))})`,
      pointerEvents: 'none',
    }
  }

  const closing = phase === 'closing'
  const effectiveOpenDy = openProgressDy ?? progressCeiling
  const openSettled = phase === 'open' && effectiveOpenDy >= progressCeiling
  const state: SecondFloorLayerState = {
    status: closing
      ? 'closing'
      : phase === 'open'
        ? 'open'
        : resolveSecondFloorStatus({ dy: effectiveRawDy, threshold, nativeStatus: null, triggered: false }),
    dy: closing ? 0 : phase === 'open' ? (openSettled ? threshold : Math.round(effectiveOpenDy)) : effectiveRawDy,
    threshold,
    progress: closing
      ? 0
      : phase === 'open'
        ? (openSettled ? 1 : resolvePullProgress(effectiveOpenDy, progressCeiling))
        : resolvePullProgress(effectiveRawDy, progressCeiling),
    close: onClose,
    hideNavBar,
    navBarCollapsed,
    topAreaHeight,
    statusBarHeight,
    menuButton,
  }
  const lastReportedStatusRef = useRef(state.status)
  const onStateChangeRef = useRef(onStateChange)
  onStateChangeRef.current = onStateChange
  useEffect(() => {
    if (lastReportedStatusRef.current === state.status) return
    lastReportedStatusRef.current = state.status
    try {
      onStateChangeRef.current?.({
        status: state.status,
        dy: state.dy,
        threshold: state.threshold,
        progress: state.progress,
      })
    } catch (error) {
      console.warn('[mp-taro-kit/kit-page] secondFloor.onStateChange 抛错：', error)
    }
  }, [state.status, state.dy, state.threshold, state.progress])
  const node = typeof content === 'function' ? content(state) : content
  const height = resolvedHeight ?? (mode === 'full' ? '100%' : undefined)
  const panelBackgroundStyle = phase === 'open' || phase === 'closing'
    ? resolveBackgroundStyle(panelBackgroundCss)
    : undefined
  const panel = (
    <SecondFloorPanel
      mode={mode}
      height={height}
      node={node}
      onClose={onClose}
      closeButton={closeButton}
      scrollEnabled={scrollEnabled}
      closeThreshold={closeThreshold}
      closing={closing}
      phaseClass={phaseClass}
      panelStyle={panelStyle}
      panelRadius={panelRadius}
      panelBackgroundStyle={panelBackgroundStyle}
    />
  )
  // 单一承载台始终包住 panel：idle → open → closing 零卸载重挂，松手时 height / scale / opacity 连续过渡。
  const previewStageHeight = Math.max(Math.round(effectiveRawDy), 0)
  const stageClass = [
    'mptk-kit-second-floor__preview-stage',
    phase === 'open' ? 'mptk-kit-second-floor__preview-stage--open' : '',
    phase === 'closing' ? 'mptk-kit-second-floor__preview-stage--closing' : '',
    phase === 'idle' && settling ? 'mptk-kit-second-floor__preview-stage--settling' : '',
  ].filter(Boolean).join(' ')
  // collapse 模式展开时从顶部区下沿过渡到 y = 0，关闭时原样倒带回下沿；fixed 始终贴顶部区下沿。
  const previewStageTop = hideNavBar && phase === 'open' ? 0 : topAreaHeight
  const stageHeightStyle: CSSProperties = phase === 'open' || phase === 'closing'
    ? { height: height ?? `${String(progressCeiling)}px` }
    : settling
      ? { height: `${String(Math.max(Math.round(settlingTargetHeight), 0))}px` }
      : { height: `${String(previewStageHeight)}px` }
  const stageStyle: CSSProperties = {
    ...(previewStageTop > 0 ? { top: `${String(previewStageTop)}px` } : {}),
    ...stageHeightStyle,
    ...(phase === 'open' || phase === 'closing' || (phase === 'idle' && settling)
      ? {
          transitionDuration: `${String(transitionDurationMs)}ms`,
          transitionTimingFunction: transitionEasing,
        }
      : {}),
  }
  return (
    <View className="mptk-kit-second-floor-backdrop">
      {!visible ? null : (
        <View className={stageClass} style={stageStyle}>
          {mode === 'panel' && phase === 'open' && panelCornersVisible ? (
            <View
              className="mptk-kit-second-floor__panel-corners"
              style={{
                top: `calc(${height ?? '520rpx'} - ${panelRadius})`,
                height: panelRadius,
                backgroundColor: panelCornerColor,
              }}
            />
          ) : null}
          {panel}
        </View>
      )}
    </View>
  )
}
