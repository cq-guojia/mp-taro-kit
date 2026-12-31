// 通用轴向拖动原语：Skyline Worklet 120fps 直驱，WebView / 未开 compileWorklet 走 touch 降级。
const core = require('../../shared/motion-core.js')

const AXIS_EVENTS = {
  onMove: 'move',
  onThreshold: 'threshold',
  onSettle: 'settle',
}

function axisValue(axis, value) {
  return {
    x: axis === 'x' || axis === 'xy' ? value : 0,
    y: axis === 'y' || axis === 'xy' ? value : 0,
  }
}

Component({
  options: { multipleSlots: true, styleIsolation: 'apply-shared' },
  properties: {
    axis: { type: String, value: 'y' },
    min: { type: null, value: 0 },
    max: { type: null, value: 0 },
    damping: { type: null, value: 1 },
    snapPoints: { type: null, value: [] },
    activeSnap: { type: null, value: null },
    thresholds: { type: null, value: [] },
    disabled: { type: Boolean, value: false },
  },
  data: { _worklet: false, _surfaceStyle: '' },
  observers: {
    'axis, min, max, damping, snapPoints, activeSnap, thresholds, disabled': function () {
      this._syncConfig()
    },
  },
  lifetimes: {
    attached() {
      this._worklet = core.detectWorklet(typeof wx !== 'undefined' ? wx : undefined, this.renderer)
      this._mounted = true
      this._offset = 0
      this._touchPrev = null
      // Worklet 内不能调 Function.prototype.bind，JS 线程先绑定好回调引用。
      this._jsEmitMove = this._emitMove.bind(this)
      this._jsEmitThresholdHits = this._emitThresholdHits.bind(this)
      this._jsEmitSettle = this._emitSettle.bind(this)
      this._cfg = this._readConfig()
      if (this._worklet) {
        this._sharedOffset = wx.worklet.shared(0)
        this._sharedLastReported = wx.worklet.shared(core.UNREPORTED_VALUE)
        this._sharedCfg = wx.worklet.shared(this._cfg)
        const sharedOffset = this._sharedOffset
        const sharedCfg = this._sharedCfg
        this.applyAnimatedStyle('#mptk-surface', () => {
          'worklet'
          const cfg = sharedCfg.value
          const value = sharedOffset.value
          const x = cfg.axis === 'x' || cfg.axis === 'xy' ? value : 0
          const y = cfg.axis === 'y' || cfg.axis === 'xy' ? value : 0
          return { transform: `translate3d(${x}px, ${y}px, 0px)` }
        })
      }
      this._applyConfig()
      this.setData({ _worklet: this._worklet })
    },
  },
  methods: {
    _readConfig() {
      const data = this.data
      return {
        axis: data.axis === 'x' ? 'x' : data.axis === 'xy' ? 'xy' : 'y',
        min: core.finiteNumber(data.min, 0),
        max: core.finiteNumber(data.max, 0),
        damping: core.normalizeDamping(data.damping),
        snapPoints: core.parseNumberList(data.snapPoints),
        thresholds: core.parseNumberList(data.thresholds),
        activeSnap: data.activeSnap === null || data.activeSnap === undefined ? null : core.finiteNumber(data.activeSnap, 0),
        disabled: Boolean(data.disabled),
      }
    },
    _applyConfig() {
      // UI 线程只认 SharedValue，普通 this._cfg 的后续修改不会跨线程（_syncConfig 同步过来）。
      if (this._sharedCfg) this._sharedCfg.value = this._cfg
      if (this._mounted && this._cfg.activeSnap !== null) {
        const target = core.clamp(this._cfg.activeSnap, this._cfg.min, this._cfg.max)
        if (this._worklet && this._sharedOffset) {
          this._sharedOffset.value = wx.worklet.timing(target, { duration: 240 })
        } else {
          this._offset = target
          this._applyFallback(target, true)
        }
      }
    },
    _syncConfig() {
      this._cfg = this._readConfig()
      this._applyConfig()
    },
    _applyFallback(value, animate) {
      const { x, y } = axisValue(this._cfg.axis, value)
      this.setData({
        _surfaceStyle: `transform: translate3d(${x}px, ${y}px, 0px); transition: ${animate ? 'transform 240ms ease-out' : 'none'};`,
      })
    },
    _emit(name, detail) {
      this.triggerEvent(AXIS_EVENTS[name] || name, detail)
    },
    _emitMove(value, progress, delta) {
      this._emit('onMove', { value, progress, delta })
    },
    _emitThreshold(previous, current) {
      this._emitThresholdHits(core.crossedThresholds(previous, current, this._cfg.thresholds), current)
    },
    _emitThresholdHits(hits, current) {
      for (const hit of hits) {
        this._emit('onThreshold', { ...hit, value: current })
      }
    },
    _emitSettle(value, progress, cancelled) {
      this._emit('onSettle', { value, progress, cancelled: Boolean(cancelled) })
    },
    _deltaFromTouch(touch, prev) {
      const axis = this._cfg.axis
      if (axis === 'x') return touch.clientX - prev.clientX
      if (axis === 'xy') {
        const dx = touch.clientX - prev.clientX
        const dy = touch.clientY - prev.clientY
        return Math.abs(dx) >= Math.abs(dy) ? dx : dy
      }
      return touch.clientY - prev.clientY
    },
    onTouchStart(evt) {
      if (this._cfg.disabled) return
      const touch = evt.changedTouches?.[0]
      if (!touch) return
      this._touchPrev = { clientX: touch.clientX, clientY: touch.clientY }
    },
    onTouchMove(evt) {
      if (this._cfg.disabled || !this._touchPrev) return
      const touch = evt.changedTouches?.[0]
      if (!touch) return
      const delta = this._deltaFromTouch(touch, this._touchPrev)
      this._touchPrev = { clientX: touch.clientX, clientY: touch.clientY }
      const previous = this._offset
      const stepped = core.stepTrack(previous, delta, this._cfg)
      this._offset = stepped.value
      this._applyFallback(stepped.value, false)
      this._emitMove(stepped.value, stepped.progress, delta)
      this._emitThreshold(previous, stepped.value)
    },
    onTouchEnd() {
      this._settleFallback(false)
    },
    onTouchCancel() {
      this._settleFallback(true)
    },
    _settleFallback(cancelled) {
      if (!this._touchPrev) return
      this._touchPrev = null
      const cfg = this._cfg
      const target = cfg.activeSnap !== null
        ? core.clamp(cfg.activeSnap, cfg.min, cfg.max)
        : core.settleValue(this._offset, cfg).value
      this._offset = target
      this._applyFallback(target, true)
      this._emitSettle(target, core.progressOf(target, cfg.min, cfg.max), cancelled)
    },
    shouldAcceptWorklet() {
      'worklet'
      return !this._sharedCfg.value.disabled
    },
    shouldResponseWorklet() {
      'worklet'
      return !this._sharedCfg.value.disabled
    },
    onDragWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled) return
      const state = evt.state
      if (state === 1) {
        // BEGIN：复位上报哨兵（-Number.MAX_SAFE_INTEGER），避免第二次手势首帧被吞。
        this._sharedLastReported.value = -9007199254740991
      } else if (state === 2) {
        const delta = cfg.axis === 'x' ? evt.deltaX
          : cfg.axis === 'xy' ? (Math.abs(evt.deltaX) >= Math.abs(evt.deltaY) ? evt.deltaX : evt.deltaY)
            : evt.deltaY
        const previous = this._sharedOffset.value
        const raw = previous + delta / cfg.damping
        const next = raw < cfg.min ? cfg.min : raw > cfg.max ? cfg.max : raw
        this._sharedOffset.value = next
        if (next === previous) return
        // 按 1px 量化上报：正推与反退都用同一个 Math.round，数学对称且小位移不失真。
        const reported = Math.round(next)
        if (reported !== this._sharedLastReported.value) {
          this._sharedLastReported.value = reported
          const progress = cfg.max === cfg.min ? 0 : (next - cfg.min) / (cfg.max - cfg.min)
          wx.worklet.runOnJS(this._jsEmitMove)(next, progress, delta)
        }
        // 阈值边沿在 UI 线程判定，只有真正穿越才跨线程，细小步进也不会漏触发。
        const thresholds = cfg.thresholds
        if (thresholds && thresholds.length > 0) {
          const hits = []
          for (let i = 0; i < thresholds.length; i += 1) {
            const threshold = thresholds[i]
            if (previous < threshold && next >= threshold) hits.push({ threshold, direction: 'up' })
            else if (previous > threshold && next <= threshold) hits.push({ threshold, direction: 'down' })
          }
          if (hits.length > 0) wx.worklet.runOnJS(this._jsEmitThresholdHits)(hits, next)
        }
      } else if (state === 3 || state === 4) {
        const cancelled = state === 4
        const current = this._sharedOffset.value
        const points = cfg.snapPoints
        let target = cfg.activeSnap !== null ? cfg.activeSnap : current
        if (cfg.activeSnap === null && points.length > 0) {
          target = points[0]
          let best = Math.abs(current - target)
          for (let i = 1; i < points.length; i += 1) {
            const distance = Math.abs(current - points[i])
            if (distance < best) {
              best = distance
              target = points[i]
            }
          }
        }
        target = target < cfg.min ? cfg.min : target > cfg.max ? cfg.max : target
        this._sharedOffset.value = wx.worklet.timing(target, { duration: 240 })
        const progress = cfg.max === cfg.min ? 0 : (target - cfg.min) / (cfg.max - cfg.min)
        wx.worklet.runOnJS(this._jsEmitSettle)(target, progress, cancelled)
      }
    },
  },
})
