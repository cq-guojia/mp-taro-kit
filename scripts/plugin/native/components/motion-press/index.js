// 按压原语：Tap / DoubleTap / LongPress / ForcePress，WebView 走 touch + 定时器 + CSS transform。
const core = require('../../shared/motion-core.js')

const PRESS_EVENTS = {
  onPress: 'press',
  onDoublepress: 'doublepress',
  onLongpress: 'longpress',
  onForcepress: 'forcepress',
}

Component({
  options: { multipleSlots: true, styleIsolation: 'apply-shared' },
  properties: {
    pressScale: { type: null, value: 0.96 },
    longPressMs: { type: null, value: 350 },
    enableDoubleTap: { type: Boolean, value: false },
    enableForce: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
  },
  data: { _worklet: false, _surfaceStyle: '' },
  // 微信 observers 只匹配 properties 里的 camelCase 属性名，写 kebab 会静默失效。
  observers: {
    'pressScale, longPressMs, enableDoubleTap, enableForce, disabled': function () {
      this._syncConfig()
    },
  },
  lifetimes: {
    attached() {
      this._worklet = core.detectWorklet(typeof wx !== 'undefined' ? wx : undefined, this.renderer)
      this._mounted = true
      this._pressing = false
      this._longFired = false
      this._forceFired = false
      this._lastTapAt = undefined
      // Worklet 内不能调 Function.prototype.bind，JS 线程先绑定好回调引用。
      this._jsEmit = this._emit.bind(this)
      this._cfg = this._readConfig()
      if (this._worklet) {
        this._sharedScale = wx.worklet.shared(1)
        this._sharedCfg = wx.worklet.shared(this._cfg)
        const sharedScale = this._sharedScale
        this.applyAnimatedStyle('#mptk-surface', () => {
          'worklet'
          return { transform: `scale(${sharedScale.value})` }
        })
      }
      this._applyConfig()
      this.setData({ _worklet: this._worklet })
    },
    detached() {
      this._clearLongPress()
    },
  },
  methods: {
    _readConfig() {
      const data = this.data
      return {
        pressScale: core.clamp(core.finiteNumber(data.pressScale, 0.96), 0.01, 1),
        longPressMs: Math.max(0, core.finiteNumber(data.longPressMs, 350)),
        enableDoubleTap: Boolean(data.enableDoubleTap),
        enableForce: Boolean(data.enableForce),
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
      this.triggerEvent(PRESS_EVENTS[name] || name, detail)
    },
    _applyFallback(scaled) {
      const factor = scaled ? this._cfg.pressScale : 1
      this.setData({
        _surfaceStyle: `transform: scale(${factor}); transition: transform 120ms ease-out;`,
      })
    },
    _clearLongPress() {
      if (this._longPressTimer !== undefined) {
        clearTimeout(this._longPressTimer)
        this._longPressTimer = undefined
      }
    },
    onTouchStart(evt) {
      if (this._cfg.disabled) return
      const touch = evt.changedTouches?.[0]
      if (!touch) return
      this._pressing = true
      this._longFired = false
      this._forceFired = false
      this._applyFallback(true)
      this._clearLongPress()
      if (this._cfg.longPressMs > 0) {
        this._longPressTimer = setTimeout(() => {
          this._longFired = true
          this._emit('onLongpress', { duration: this._cfg.longPressMs, force: core.finiteNumber(touch.force, 0) })
        }, this._cfg.longPressMs)
      }
    },
    onTouchMove(evt) {
      if (!this._pressing || !this._cfg.enableForce || this._forceFired) return
      const touch = evt.changedTouches?.[0]
      const force = touch ? core.finiteNumber(touch.force, 0) : 0
      if (force >= 0.6) {
        this._forceFired = true
        this._clearLongPress()
        this._emit('onForcepress', { force })
      }
    },
    onTouchEnd(evt) {
      if (!this._pressing) return
      this._pressing = false
      this._clearLongPress()
      this._applyFallback(false)
      if (this._forceFired) return
      const touch = evt.changedTouches?.[0]
      const detail = { force: touch ? core.finiteNumber(touch.force, 0) : 0, longPress: this._longFired }
      if (this._cfg.enableDoubleTap && !this._longFired) {
        const now = Date.now()
        if (this._lastTapAt !== undefined && now - this._lastTapAt < 300) {
          this._lastTapAt = undefined
          this._emit('onDoublepress', detail)
          return
        }
        this._lastTapAt = now
      }
      this._emit('onPress', detail)
    },
    onTouchCancel() {
      if (!this._pressing) return
      this._pressing = false
      this._clearLongPress()
      this._applyFallback(false)
    },
    shouldAcceptWorklet() {
      'worklet'
      return !this._sharedCfg.value.disabled
    },
    onTapWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled) return
      const state = evt.state
      if (state === 1) {
        this._sharedScale.value = wx.worklet.timing(cfg.pressScale, { duration: 120 })
      } else if (state === 3) {
        this._sharedScale.value = wx.worklet.timing(1, { duration: 120 })
        wx.worklet.runOnJS(this._jsEmit)('onPress', {
          force: evt.force || 0,
          longPress: false,
        })
      } else if (state === 4) {
        // 手势取消只复位缩放，绝不触发业务点击。
        this._sharedScale.value = wx.worklet.timing(1, { duration: 120 })
      }
    },
    onDoubleTapWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled || !cfg.enableDoubleTap) return
      if (evt.state === 3) {
        this._sharedScale.value = wx.worklet.timing(1, { duration: 120 })
        wx.worklet.runOnJS(this._jsEmit)('onDoublepress', { force: evt.force || 0 })
      }
    },
    onLongPressWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled) return
      if (evt.state === 2) {
        wx.worklet.runOnJS(this._jsEmit)('onLongpress', {
          duration: cfg.longPressMs,
          force: evt.force || 0,
        })
      }
    },
    onForceWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled || !cfg.enableForce) return
      if (evt.state === 2) {
        wx.worklet.runOnJS(this._jsEmit)('onForcepress', { force: evt.force || 0 })
      }
    },
  },
})
