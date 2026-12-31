// 缩放与平移原语：ScaleGestureHandler + PanGestureHandler，WebView 用双指触点距离降级。
const core = require('../../shared/motion-core.js')

const SCALE_EVENTS = {
  onScale: 'scale',
  onSettle: 'settle',
}

Component({
  options: { multipleSlots: true, styleIsolation: 'apply-shared' },
  properties: {
    minScale: { type: null, value: 1 },
    maxScale: { type: null, value: 3 },
    doubleTapScale: { type: null, value: 2 },
    disabled: { type: Boolean, value: false },
  },
  data: { _worklet: false, _surfaceStyle: '' },
  // 微信 observers 只匹配 properties 里的 camelCase 属性名，写 kebab 会静默失效。
  observers: {
    'minScale, maxScale, doubleTapScale, disabled': function () {
      this._syncConfig()
    },
  },
  lifetimes: {
    attached() {
      this._worklet = core.detectWorklet(typeof wx !== 'undefined' ? wx : undefined, this.renderer)
      this._mounted = true
      this._scale = 1
      this._tx = 0
      this._ty = 0
      this._scaleAtStart = 1
      this._pinchStart = 0
      this._panPrev = null
      this._lastTapAt = undefined
      // Worklet 内不能调 Function.prototype.bind，JS 线程先绑定好回调引用。
      this._jsEmit = this._emit.bind(this)
      this._jsEmitScale = this._emitScale.bind(this)
      this._cfg = this._readConfig()
      if (this._worklet) {
        this._sharedScale = wx.worklet.shared(1)
        this._sharedScaleAtStart = wx.worklet.shared(1)
        this._sharedTx = wx.worklet.shared(0)
        this._sharedTy = wx.worklet.shared(0)
        this._sharedCfg = wx.worklet.shared(this._cfg)
        const sharedScale = this._sharedScale
        const sharedTx = this._sharedTx
        const sharedTy = this._sharedTy
        this.applyAnimatedStyle('#mptk-surface', () => {
          'worklet'
          return {
            transform: `translate3d(${sharedTx.value}px, ${sharedTy.value}px, 0px) scale(${sharedScale.value})`,
          }
        })
      }
      this._applyConfig()
      this.setData({ _worklet: this._worklet })
    },
  },
  methods: {
    _readConfig() {
      const data = this.data
      const min = core.clamp(core.finiteNumber(data.minScale, 1), 0.1, 10)
      const max = core.clamp(core.finiteNumber(data.maxScale, 3), min, 10)
      return {
        min,
        max,
        doubleTapScale: core.clamp(core.finiteNumber(data.doubleTapScale, 2), min, max),
        disabled: Boolean(data.disabled),
      }
    },
    _applyConfig() {
      // UI 线程只认 SharedValue，普通 this._cfg 的后续修改不会跨线程（_syncConfig 同步过来）。
      if (this._sharedCfg) this._sharedCfg.value = this._cfg
    },
    _syncConfig() {
      this._cfg = this._readConfig()
      this._applyConfig()
    },
    _emit(name, detail) {
      this.triggerEvent(SCALE_EVENTS[name] || name, detail)
    },
    _applyFallback(animate) {
      this.setData({
        _surfaceStyle: `transform: translate3d(${this._tx}px, ${this._ty}px, 0px) scale(${this._scale}); transition: ${animate ? 'transform 240ms ease-out' : 'none'};`,
      })
    },
    _emitScale(scale, tx, ty, center) {
      this._emit('onScale', {
        scale,
        translateX: tx,
        translateY: ty,
        centerX: center ? center.x : 0,
        centerY: center ? center.y : 0,
      })
    },
    _emitFallbackSettle(cancelled) {
      this._emit('onSettle', {
        scale: this._scale,
        translateX: this._tx,
        translateY: this._ty,
        cancelled: Boolean(cancelled),
      })
    },
    onTouchStart(evt) {
      if (this._cfg.disabled) return
      const touches = evt.touches || []
      if (touches.length >= 2) {
        this._pinchStart = core.scaleDistance(touches[0].clientX, touches[0].clientY, touches[1].clientX, touches[1].clientY)
        this._scaleAtStart = this._scale
        this._panPrev = null
      } else if (touches.length === 1) {
        const touch = touches[0]
        const now = Date.now()
        if (this._lastTapAt !== undefined && now - this._lastTapAt < 300) {
          this._lastTapAt = undefined
          const target = this._scale > 1 ? 1 : this._cfg.doubleTapScale
          this._scale = core.clamp(target, this._cfg.min, this._cfg.max)
          if (this._scale === 1) {
            this._tx = 0
            this._ty = 0
          }
          this._applyFallback(true)
          this._emitScale(this._scale, this._tx, this._ty, { x: touch.clientX, y: touch.clientY })
          this._emit('onSettle', { scale: this._scale, translateX: this._tx, translateY: this._ty, cancelled: false })
          return
        }
        this._lastTapAt = now
        this._panPrev = { clientX: touch.clientX, clientY: touch.clientY }
      }
    },
    onTouchMove(evt) {
      if (this._cfg.disabled) return
      // 读 evt.touches（当前全部触点）：双指先后落屏时 changedTouches 常只有 1 个。
      const touches = evt.touches || []
      if (touches.length >= 2) {
        const distance = core.scaleDistance(touches[0].clientX, touches[0].clientY, touches[1].clientX, touches[1].clientY)
        const factor = this._pinchStart ? distance / this._pinchStart : 1
        this._scale = core.applyScale(this._scaleAtStart || 1, factor, this._cfg.min, this._cfg.max)
        this._applyFallback(false)
        this._emitScale(this._scale, this._tx, this._ty, core.scaleCenter(
          touches[0].clientX, touches[0].clientY, touches[1].clientX, touches[1].clientY,
        ))
      } else if (touches.length === 1 && this._scale > 1 && this._panPrev) {
        const touch = touches[0]
        this._tx += touch.clientX - this._panPrev.clientX
        this._ty += touch.clientY - this._panPrev.clientY
        this._panPrev = { clientX: touch.clientX, clientY: touch.clientY }
        this._applyFallback(false)
        this._emitScale(this._scale, this._tx, this._ty, { x: touch.clientX, y: touch.clientY })
      }
    },
    onTouchEnd(evt) {
      const touches = evt?.touches ?? []
      if (touches.length === 0) {
        this._pinchStart = 0
        this._panPrev = null
        if (this._scale < this._cfg.min) this._scale = this._cfg.min
        this._applyFallback(true)
        this._emitFallbackSettle(false)
      } else if (touches.length === 1) {
        this._pinchStart = 0
        this._panPrev = { clientX: touches[0].clientX, clientY: touches[0].clientY }
      }
    },
    onTouchCancel() {
      this._pinchStart = 0
      this._panPrev = null
      if (this._scale < this._cfg.min) this._scale = this._cfg.min
      this._applyFallback(true)
      this._emitFallbackSettle(true)
    },
    shouldAcceptWorklet() {
      'worklet'
      return !this._sharedCfg.value.disabled
    },
    shouldPanWorklet() {
      'worklet'
      return !this._sharedCfg.value.disabled && this._sharedScale.value > 1
    },
    onScaleWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled) return
      const state = evt.state
      if (state === 1) {
        this._sharedScaleAtStart.value = this._sharedScale.value
      } else if (state === 2) {
        const factor = evt.scale || 1
        const raw = (this._sharedScaleAtStart.value || 1) * factor
        const next = raw < cfg.min ? cfg.min : raw > cfg.max ? cfg.max : raw
        this._sharedScale.value = next
        if (next === cfg.min) {
          this._sharedTx.value = 0
          this._sharedTy.value = 0
        }
        wx.worklet.runOnJS(this._jsEmitScale)(next, this._sharedTx.value, this._sharedTy.value, {
          x: evt.absoluteX || 0,
          y: evt.absoluteY || 0,
        })
      } else if (state === 3) {
        wx.worklet.runOnJS(this._jsEmit)('onSettle', {
          scale: this._sharedScale.value,
          translateX: this._sharedTx.value,
          translateY: this._sharedTy.value,
          cancelled: false,
        })
      } else if (state === 4) {
        const restore = this._sharedScaleAtStart.value || 1
        this._sharedScale.value = wx.worklet.timing(restore, { duration: 160 })
        this._sharedTx.value = 0
        this._sharedTy.value = 0
        wx.worklet.runOnJS(this._jsEmit)('onSettle', {
          scale: restore,
          translateX: 0,
          translateY: 0,
          cancelled: true,
        })
      }
    },
    onPanWorklet(evt) {
      'worklet'
      if (this._sharedCfg.value.disabled || this._sharedScale.value <= 1) return
      if (evt.state === 2) {
        this._sharedTx.value += evt.deltaX || 0
        this._sharedTy.value += evt.deltaY || 0
        wx.worklet.runOnJS(this._jsEmitScale)(
          this._sharedScale.value,
          this._sharedTx.value,
          this._sharedTy.value,
          { x: evt.absoluteX || 0, y: evt.absoluteY || 0 },
        )
      }
    },
  },
})
