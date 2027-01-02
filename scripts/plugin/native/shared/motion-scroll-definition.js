// 滚动联动原语：内部闭环 scroll-view + VerticalDrag 手势协商 + worklet:onscrollupdate。
const core = require('./motion-core.js')

const DEFAULT_SNAP_EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)'
const DEFAULT_SNAP_BEZIER = [0.22, 0.61, 0.36, 1]

// JS 线程把 CSS 缓动字符串解析成数值数组，Sync 到 SharedValue 供 Worklet 直接读。
function parseSnapBezier(easing) {
  if (typeof easing === 'string') {
    const match = /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/.exec(easing.trim())
    if (match) {
      const values = match.slice(1).map(Number)
      if (values.every(Number.isFinite)) return values
    }
  }
  return DEFAULT_SNAP_BEZIER
}

const SCROLL_EVENTS = {
  onMove: 'move',
  onThreshold: 'threshold',
  onSettle: 'settle',
  onScroll: 'scroll',
  onReachbottom: 'reachbottom',
  onViewport: 'viewport',
  onHeaderstatechange: 'headerstatechange',
  onHeadertap: 'headertap',
}

module.exports = function createMotionScrollDefinition({ scrollMode = 'flow', worklet = null } = {}) {
  return {
  options: { multipleSlots: true, styleIsolation: 'apply-shared' },
  properties: {
    scrollY: { type: Boolean, value: true },
    bounces: { type: Boolean, value: true },
    showScrollbar: { type: Boolean, value: false },
    lowerThreshold: { type: null, value: 50 },
    overscrollTopMax: { type: null, value: 0 },
    overscrollBottomMax: { type: null, value: 0 },
    softMax: { type: null, value: null },
    damping: { type: null, value: 1 },
    snapPoints: { type: null, value: [] },
    activeSnap: { type: null, value: null },
    snapDuration: { type: null, value: 240 },
    thresholds: { type: null, value: [] },
    progressMax: { type: null, value: 0 },
    scrollToTopToken: { type: null, value: null },
    scrollDuration: { type: null, value: 300 },
    enableBackToTop: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    backdropInteractive: { type: Boolean, value: false },
    backdropBackground: { type: String, value: '' },
    backdropBackgroundSize: { type: String, value: '' },
    backdropFallbackColor: { type: String, value: '' },
    headerOffsetMode: { type: String, value: 'none' },
    headerHeight: { type: null, value: 0 },
    headerCollapsed: { type: Boolean, value: false },
    snapEasing: { type: String, value: DEFAULT_SNAP_EASING },
    headerOverlay: { type: Boolean, value: false },
    headerFadeEnabled: { type: Boolean, value: false },
    headerFadeStart: { type: null, value: 0 },
    headerFadeEnd: { type: null, value: 0 },
    headerFadeMode: { type: String, value: 'overlay' },
    headerBgColor: { type: String, value: '' },
    headerBorderColor: { type: String, value: '' },
    scrollMode: { type: String, value: 'flow' },
  },
  data: {
    _scrollMode: scrollMode,
    _worklet: worklet === true,
    _backdropStyle: '',
    _surfaceStyle: '',
    _trackStyle: '',
    _leadingStyle: '',
    _contentStyle: '',
    _headerStyle: '',
    _headerBgStyle: '',
    _headerBaseStyle: '',
    _headerScrolledStyle: '',
    _headerBaseHit: true,
    _headerScrolledHit: false,
    _scrollTop: 0,
    _scrollAnimating: false,
    _fallbackFrozen: false,
  },
  // 微信 observers 只匹配 properties 里的 camelCase 属性名，写 kebab 会静默失效。
  observers: {
    'overscrollTopMax, overscrollBottomMax, softMax, damping, snapPoints, activeSnap, snapDuration, snapEasing, thresholds, progressMax, disabled, headerOffsetMode, headerHeight, headerCollapsed, headerOverlay, headerFadeEnabled, headerFadeStart, headerFadeEnd, headerFadeMode, headerBgColor, headerBorderColor': function () {
      this._syncConfig()
    },
    'backdropBackground, backdropBackgroundSize, backdropFallbackColor': function () {
      this._syncBackdropStyle()
    },
    scrollToTopToken: function (token) {
      if (token !== null && token !== undefined && token !== '') this._scrollToTop()
    },
    scrollMode: function (next) {
      const mode = next === 'custom' ? 'custom' : 'flow'
      if (this._scrollMode && mode !== this._scrollMode) {
        console.warn('[mptk-motion-scroll] scrollMode 挂载期不可变，忽略运行期切换：', next)
      }
    },
  },
  lifetimes: {
    attached() {
      this._worklet = worklet === null
        ? core.detectWorklet(typeof wx !== 'undefined' ? wx : undefined, this.renderer)
        : worklet
      this._scrollMode = scrollMode
      this._mounted = true
      this._offset = 0
      this._scrollTopValue = 0
      this._scrollHeight = 0
      this._viewportHeight = 0
      this._touchPrev = null
      // Worklet 内不能调 Function.prototype.bind，JS 线程先绑定好回调引用。
      this._jsEmitMove = this._emitMove.bind(this)
      this._jsEmitThresholdHits = this._emitThresholdHits.bind(this)
      this._jsEmitSettle = this._emitSettle.bind(this)
      this._jsEmitHeaderStateChange = this._emitHeaderStateChange.bind(this)
      this._jsEmitHeaderPointer = this._syncHeaderPointer.bind(this)
      this._headerFadeValue = -1
      this._headerScrolledValue = 0
      this._cfg = this._readConfig()
      this._activeSnapApplied = this._cfg.activeSnap
      if (this._worklet) {
        this._sharedOffset = wx.worklet.shared(0)
        this._sharedScrollTop = wx.worklet.shared(0)
        this._sharedDragLast = wx.worklet.shared(core.UNREPORTED_VALUE)
        this._sharedScrollLast = wx.worklet.shared(core.UNREPORTED_VALUE)
        this._sharedCfg = wx.worklet.shared(this._cfg)
        this._sharedHeaderCollapsedOffset = wx.worklet.shared(0)
        this._sharedHeaderFade = wx.worklet.shared(0)
        this._sharedHeaderScrolled = wx.worklet.shared(0)
        this._sharedHeaderPointer = wx.worklet.shared(0)
      }
      this._applyConfig(false)
      this._syncBackdropStyle()
      this._syncHeaderFade(0, true)
      if (this._cfg.activeSnap !== null) this._snapTo(this._cfg.activeSnap, false)
      const bindAnimatedStyle = () => {
        if (!this._worklet || !this._sharedOffset) return
        // worklet 真正编译后回调内没有组件实例的 this，共享值必须在绑定时取成局部变量再被闭包捕获。
        const sharedOffset = this._sharedOffset
        const sharedHeaderCollapsedOffset = this._sharedHeaderCollapsedOffset
        const sharedCfg = this._sharedCfg
        const sharedHeaderFade = this._sharedHeaderFade
        // custom 模式的位移目标外移为包裹 leading + scroll-view 的 track。
        const surfaceSelector = this._scrollMode === 'custom' ? '#mptk-surface-track' : '#mptk-surface'
        this.applyAnimatedStyle(surfaceSelector, () => {
          'worklet'
          return { transform: `translate3d(0px, ${sharedOffset.value}px, 0px)` }
        })
        this.applyAnimatedStyle('#mptk-header', () => {
          'worklet'
          return { transform: `translate3d(0px, ${sharedHeaderCollapsedOffset.value}px, 0px)` }
        })
        this.applyAnimatedStyle('#mptk-header-bg', () => {
          'worklet'
          const cfg = sharedCfg.value
          return { opacity: cfg.headerFadeEnabled ? sharedHeaderFade.value : 0 }
        })
        this.applyAnimatedStyle('#mptk-header-base', () => {
          'worklet'
          const cfg = sharedCfg.value
          const fade = cfg.headerFadeEnabled ? sharedHeaderFade.value : 0
          const crossfade = cfg.headerFadeMode === 'crossfade'
          return {
            opacity: crossfade ? 1 - fade : 1,
            pointerEvents: crossfade && fade >= 0.5 ? 'none' : 'auto',
          }
        })
        this.applyAnimatedStyle('#mptk-header-scrolled', () => {
          'worklet'
          const cfg = sharedCfg.value
          const fade = cfg.headerFadeEnabled ? sharedHeaderFade.value : 0
          return {
            opacity: fade,
            pointerEvents: fade <= 0.5 ? 'none' : 'auto',
          }
        })
      }
      // flow 外壳保留既有 wx:else → wx:if(_worklet) 切换后绑定；custom 外壳首帧结构已定，直接绑定。
      if (worklet === null) {
        if (this._worklet) {
          this.setData({ _worklet: true }, bindAnimatedStyle)
        } else {
          this.setData({ _worklet: false })
        }
      } else {
        bindAnimatedStyle()
      }
    },
    ready() {
      this._reportViewport()
    },
  },
  methods: {
    _readConfig() {
      const data = this.data
      return {
        min: -core.finiteNumber(data.overscrollBottomMax, 0),
        max: core.finiteNumber(data.overscrollTopMax, 0),
        softMax: data.softMax === null || data.softMax === undefined ? null : core.finiteNumber(data.softMax, 0),
        damping: core.normalizeDamping(data.damping),
        snapPoints: core.parseNumberList(data.snapPoints),
        thresholds: core.parseNumberList(data.thresholds),
        activeSnap: data.activeSnap === null || data.activeSnap === undefined ? null : core.finiteNumber(data.activeSnap, 0),
        snapDuration: Math.max(0, core.finiteNumber(data.snapDuration, 240)),
        snapEasing: typeof data.snapEasing === 'string' && data.snapEasing !== '' ? data.snapEasing : DEFAULT_SNAP_EASING,
        snapBezier: parseSnapBezier(data.snapEasing),
        progressMax: core.finiteNumber(data.progressMax, 0),
        disabled: Boolean(data.disabled),
        headerOffsetMode: data.headerOffsetMode === 'collapse' ? 'collapse' : 'none',
        headerHeight: Math.max(0, core.finiteNumber(data.headerHeight, 0)),
        headerCollapsed: Boolean(data.headerCollapsed),
        headerOverlay: Boolean(data.headerOverlay),
        headerFadeEnabled: Boolean(data.headerFadeEnabled),
        headerFadeStart: core.finiteNumber(data.headerFadeStart, 0),
        headerFadeEnd: core.finiteNumber(data.headerFadeEnd, 0),
        headerFadeMode: data.headerFadeMode === 'crossfade' ? 'crossfade' : 'overlay',
        headerBgColor: typeof data.headerBgColor === 'string' ? data.headerBgColor : '',
        headerBorderColor: typeof data.headerBorderColor === 'string' ? data.headerBorderColor : '',
      }
    },
    _timingOptions(duration) {
      const options = { duration }
      if (
        typeof wx !== 'undefined'
        && wx.worklet
        && wx.worklet.Easing
        && typeof wx.worklet.Easing.bezier === 'function'
      ) {
        const bezier = this._cfg && Array.isArray(this._cfg.snapBezier) ? this._cfg.snapBezier : DEFAULT_SNAP_BEZIER
        options.easing = wx.worklet.Easing.bezier(bezier[0], bezier[1], bezier[2], bezier[3])
      }
      return options
    },
    _applyHeaderStyle(y, animate) {
      if (this._worklet) return
      const cfg = this._cfg || {}
      const duration = cfg.snapDuration ?? 240
      const easing = cfg.snapEasing || DEFAULT_SNAP_EASING
      this.setData({
        _headerStyle: `transform: translate3d(0px, ${y}px, 0px); transition: ${animate ? `transform ${duration}ms ${easing}` : 'none'};`,
      })
    },
    _syncHeaderCollapse(animate) {
      const cfg = this._cfg
      const collapsed = cfg.headerOffsetMode === 'collapse' && cfg.headerCollapsed
      const collapsedChanged = this._headerCollapsedApplied !== collapsed
      const modeChanged = this._headerModeApplied !== cfg.headerOffsetMode
      const heightChanged = this._headerHeightApplied !== cfg.headerHeight
      this._headerCollapsedApplied = collapsed
      this._headerModeApplied = cfg.headerOffsetMode
      this._headerHeightApplied = cfg.headerHeight
      const target = collapsed ? -cfg.headerHeight : 0
      const shouldMove = cfg.headerOffsetMode === 'collapse' && (collapsedChanged || (collapsed && heightChanged))
      if (this._worklet && this._sharedHeaderCollapsedOffset) {
        if (shouldMove) {
          this._sharedHeaderCollapsedOffset.value = animate
            ? wx.worklet.timing(target, this._timingOptions(cfg.snapDuration))
            : target
        } else if (modeChanged) {
          this._sharedHeaderCollapsedOffset.value = 0
        }
        return
      }
      if (shouldMove) {
        this._applyHeaderStyle(target, animate)
        return
      }
      if (modeChanged) this._applyHeaderStyle(0, false)
    },
    _headerFadeStyles(fade) {
      const cfg = this._cfg || {}
      const value = Math.min(1, Math.max(0, typeof fade === 'number' && Number.isFinite(fade) ? fade : 0))
      if (!cfg.headerFadeEnabled) {
        return {
          _headerBgStyle: 'opacity: 0;',
          _headerBaseStyle: 'opacity: 1;',
          _headerScrolledStyle: 'opacity: 0;',
          _headerBaseHit: true,
          _headerScrolledHit: false,
        }
      }
      let bg = `opacity: ${value};`
      if (cfg.headerBgColor) bg += ` background-color: ${cfg.headerBgColor};`
      if (cfg.headerBorderColor) {
        bg += ` border-bottom-width: 1px; border-bottom-style: solid; border-bottom-color: ${cfg.headerBorderColor};`
      }
      const crossfade = cfg.headerFadeMode === 'crossfade'
      // pointer-events 统一以 _headerBaseHit / _headerScrolledHit 切换的 .mptk-motion-scroll__passive 为唯一真源；
      // 严禁再写行内 pointer-events，否则 Skyline 下行内样式会压过 class 兜底导致 scrolled 层永久不可点。
      return {
        _headerBgStyle: bg,
        _headerBaseStyle: `opacity: ${crossfade ? 1 - value : 1};`,
        _headerScrolledStyle: `opacity: ${value};`,
        _headerBaseHit: !(crossfade && value >= 0.5),
        _headerScrolledHit: value > 0.5,
      }
    },
    _fadeProgress(scrollTop) {
      const cfg = this._cfg || {}
      const span = cfg.headerFadeEnd > cfg.headerFadeStart ? cfg.headerFadeEnd - cfg.headerFadeStart : 1
      return Math.min(1, Math.max(0, (scrollTop - cfg.headerFadeStart) / span))
    },
    _pointerMask(value) {
      const cfg = this._cfg || {}
      if (!cfg.headerFadeEnabled) return 0
      return (cfg.headerFadeMode === 'crossfade' && value >= 0.5 ? 1 : 0) | (value > 0.5 ? 2 : 0)
    },
    _syncHeaderPointer(mask) {
      this.setData({
        _headerBaseHit: (mask & 1) === 0,
        _headerScrolledHit: (mask & 2) !== 0,
      })
    },
    _syncHeaderFade(scrollTop, force) {
      const cfg = this._cfg || {}
      const value = cfg.headerFadeEnabled ? this._fadeProgress(scrollTop) : 0
      if (this._worklet) {
        if (!this._sharedHeaderFade) return
        this._sharedHeaderFade.value = value
        const mask = this._pointerMask(value)
        if (this._sharedHeaderPointer && this._sharedHeaderPointer.value !== mask) {
          this._sharedHeaderPointer.value = mask
          this._syncHeaderPointer(mask)
        }
        const nextScrolled = cfg.headerFadeEnabled && value >= 1 ? 1 : 0
        if (this._sharedHeaderScrolled && this._sharedHeaderScrolled.value !== nextScrolled) {
          this._sharedHeaderScrolled.value = nextScrolled
          if (this._mounted) this._emitHeaderStateChange(nextScrolled === 1)
        }
        return
      }
      if (!cfg.headerFadeEnabled) {
        this._headerFadeValue = 0
        const nextScrolled = 0
        if (this._mounted && nextScrolled !== this._headerScrolledValue) {
          this._headerScrolledValue = nextScrolled
          this._emitHeaderStateChange(false)
        }
        return
      }
      const previous = this._headerFadeValue >= 0 ? this._headerFadeValue : 0
      const boundary = (value === 0 || value === 1) && value !== previous
      if (!force && !boundary && Math.abs(value - previous) < 0.02) return
      this._headerFadeValue = value
      this.setData(this._headerFadeStyles(value))
      const nextScrolled = cfg.headerFadeEnabled && value >= 1 ? 1 : 0
      if (this._mounted && nextScrolled !== this._headerScrolledValue) {
        this._headerScrolledValue = nextScrolled
        this._emitHeaderStateChange(nextScrolled === 1)
      }
    },
    _syncBackdropStyle() {
      const bg = typeof this.data.backdropBackground === 'string' ? this.data.backdropBackground.trim() : ''
      const size = typeof this.data.backdropBackgroundSize === 'string' ? this.data.backdropBackgroundSize.trim() : ''
      const fallback = typeof this.data.backdropFallbackColor === 'string' ? this.data.backdropFallbackColor.trim() : ''
      let style = ''
      if (bg !== '') {
        if (bg.includes('gradient(')) {
          style += `background-image: ${bg}; background-repeat: no-repeat; background-position: center top;`
          if (size !== '') style += ` background-size: ${size};`
        } else {
          style += `background-color: ${bg};`
        }
      }
      if (fallback !== '' && (bg === '' || bg.includes('gradient('))) {
        style += ` background-color: ${fallback};`
      }
      this.setData({ _backdropStyle: style })
    },
    _applyConfig(animate) {
      // UI 线程只认 SharedValue，普通 this._cfg 的后续修改不会跨线程（_syncConfig 同步过来）。
      if (this._sharedCfg) this._sharedCfg.value = this._cfg
      const headerHeight = this._cfg.headerHeight
      const headerOverlay = this._cfg.headerOverlay
      const customMode = this._scrollMode === 'custom'
      const layoutKey = `${customMode ? 'c' : 'f'}:${headerOverlay ? 1 : 0}:${headerHeight}`
      if (this._appliedHeaderLayout !== layoutKey) {
        this._appliedHeaderLayout = layoutKey
        const leadingTop = customMode || headerOverlay ? 0 : headerHeight
        // custom 模式把顶部留白放到 track 外层 padding-top，真正缩减滚动视口而非只挪内容；
        // 同时 leadingTop 归 0，避免与原 flow 分支叠加成 2 × headerHeight。
        const trackPadding = customMode && !headerOverlay && headerHeight > 0 ? `padding-top: ${headerHeight}px;` : ''
        this.setData({
          _leadingStyle: leadingTop <= 0 ? 'top: 0px;' : `top: ${leadingTop}px;`,
          _contentStyle: customMode || headerOverlay || headerHeight <= 0 ? '' : `padding-top: ${headerHeight}px;`,
          _trackStyle: trackPadding,
        })
      }
      const fadeKey = [
        this._cfg.headerFadeEnabled ? 1 : 0,
        this._cfg.headerFadeMode,
        this._cfg.headerBgColor,
        this._cfg.headerBorderColor,
      ].join('|')
      if (this._appliedFadeKey !== fadeKey) {
        this._appliedFadeKey = fadeKey
        this.setData(this._headerFadeStyles(this._headerFadeValue >= 0 ? this._headerFadeValue : 0))
      }
      this._syncHeaderCollapse(Boolean(animate))
    },
    _syncConfig() {
      const previousProgressMax = this._cfg ? this._cfg.progressMax : null
      this._cfg = this._readConfig()
      if (previousProgressMax !== this._cfg.progressMax && this._sharedScrollLast) {
        this._sharedScrollLast.value = core.UNREPORTED_VALUE
      }
      this._applyConfig(true)
      this._syncHeaderFade(
        this._worklet
          ? (this._sharedScrollTop ? this._sharedScrollTop.value : 0)
          : this._scrollTopValue,
        true,
      )
      // activeSnap 动态更新：仅目标值变化时驱动轨道停驻/归零（展开、刷新停驻、收起共用一条通路）。
      if (
        this._mounted
        && this._cfg.activeSnap !== null
        && this._cfg.activeSnap !== this._activeSnapApplied
      ) {
        this._snapTo(this._cfg.activeSnap, true)
      }
      this._activeSnapApplied = this._cfg.activeSnap
    },
    _snapTo(value, animate) {
      const target = core.finiteNumber(value, 0)
      this._offset = target
      if (this._worklet && this._sharedOffset) {
        this._sharedOffset.value = animate
          ? wx.worklet.timing(target, this._timingOptions(this._cfg.snapDuration))
          : target
        this._sharedDragLast.value = core.UNREPORTED_VALUE
      } else {
        this._applyFallback(target, Boolean(animate))
      }
    },
    _emit(name, detail) {
      this.triggerEvent(SCROLL_EVENTS[name] || name, detail)
    },
    _reportViewport() {
      if (typeof this.createSelectorQuery !== 'function') return
      this.createSelectorQuery()
        .select('#mptk-scroll-view')
        .boundingClientRect()
        .select('.mptk-motion-scroll')
        .boundingClientRect()
        .exec((res) => {
          const rect = Array.isArray(res) ? res[0] : null
          if (!rect || typeof rect.width !== 'number' || typeof rect.height !== 'number') return
          const stage = Array.isArray(res) ? res[1] : null
          // 根节点高度是整舞台高（含 custom 模式被 padding-top 扣掉的顶部留白），滚区高度另算；
          // KitPage 的二楼高度 / 渐显阈值按舞台高计算，必须两者分离上报。
          const stageHeight = stage && typeof stage.height === 'number' ? stage.height : rect.height
          this._viewportHeight = rect.height
          this._emit('onViewport', { width: rect.width, height: rect.height, stageHeight })
        })
    },
    _nextTick(fn) {
      if (typeof wx !== 'undefined' && wx && typeof wx.nextTick === 'function') wx.nextTick(fn)
      else setTimeout(fn, 0)
    },
    _resetPullOffset() {
      this._offset = 0
      if (this._worklet) {
        this._sharedOffset.value = 0
        this._sharedDragLast.value = core.UNREPORTED_VALUE
      } else {
        this._applyFallback(0, true)
      }
    },
    _scrollToTop() {
      const duration = core.finiteNumber(this.data.scrollDuration, 300)
      const animate = duration > 0
      this._resetPullOffset()
      let queried = false
      if (typeof this.createSelectorQuery === 'function') {
        try {
          const query = this.createSelectorQuery()
          query.select('#mptk-scroll-view').node()
          query.exec((res) => {
            const node = Array.isArray(res) ? res[0]?.node ?? null : null
            if (node && typeof node.scrollTo === 'function') {
              if (animate) {
                // 动画由视图层播，滚动事件会持续回传 scrollTop 驱动渐显，这里不抢先归零避免头部闪跳。
                node.scrollTo({ top: 0, animated: true, duration })
                return
              }
              node.scrollTo({ top: 0, animated: false })
            } else {
              this._scrollToTopByAttr(animate)
            }
            this._resetScrollState()
          })
          queried = true
        } catch {
          queried = false
        }
      }
      if (!queried) {
        this._scrollToTopByAttr(animate)
        this._resetScrollState()
      }
    },
    _resetScrollState() {
      this._scrollTopValue = 0
      if (this._worklet) this._sharedScrollTop.value = 0
      this._syncHeaderFade(0, true)
    },
    _scrollToTopByAttr(animate) {
      // 节点 scrollTo 拿不到时的降级：拆两个 tick 写 0.001 → 0，避免同 tick 合并与相同值不触发。
      this.setData({ _scrollTop: 0.001, _scrollAnimating: Boolean(animate) })
      this._nextTick(() => {
        this.setData({ _scrollTop: 0, _scrollAnimating: Boolean(animate) })
      })
    },
    _applyFallback(value, animate) {
      const cfg = this._cfg || {}
      const duration = cfg.snapDuration ?? 240
      const easing = cfg.snapEasing || DEFAULT_SNAP_EASING
      this.setData({
        _surfaceStyle: `transform: translate3d(0px, ${value}px, 0px); transition: ${animate ? `transform ${duration}ms ${easing}` : 'none'};`,
        // WebView 拉下与回推全程冻结原生 scroll-y，避免自有滚动与位移叠加成 2 倍速。
        _fallbackFrozen: value !== 0,
      })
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
    _emitHeaderStateChange(scrolled) {
      this._emit('onHeaderstatechange', { scrolled: Boolean(scrolled) })
    },
    // Skyline 下透明背景的 <NavBar managedBg> 空白区域会把点击穿透到原生槽容器本身，
    // 仅当 target.id === currentTarget.id（确实落在原生壳而非槽内子节点）时转发给 KitPage 与 NavBar 共享双击计时。
    onHeaderLayerTap(evt) {
      if (!this._cfg?.headerFadeEnabled) return
      const targetId = evt?.target?.id
      const currentId = evt?.currentTarget?.id
      if (targetId !== 'mptk-header-base' && targetId !== 'mptk-header-scrolled') return
      if (currentId && targetId !== currentId) return
      this._emit('onHeadertap', { layer: targetId === 'mptk-header-scrolled' ? 'scrolled' : 'base' })
    },
    onScroll(evt) {
      const detail = evt.detail || {}
      this._scrollTopValue = core.finiteNumber(detail.scrollTop, this._scrollTopValue)
      this._scrollHeight = core.finiteNumber(detail.scrollHeight, this._scrollHeight)
      this._emit('onScroll', {
        scrollTop: this._scrollTopValue,
        scrollLeft: core.finiteNumber(detail.scrollLeft, 0),
        scrollHeight: this._scrollHeight,
        scrollWidth: core.finiteNumber(detail.scrollWidth, 0),
      })
      this._syncHeaderFade(this._scrollTopValue, false)
    },
    onReachbottom(evt) {
      this._emit('onReachbottom', { direction: evt.detail?.direction || 'bottom' })
    },
    onTouchStart(evt) {
      if (this._cfg.disabled) return
      const touch = evt.touches?.[0] || evt.changedTouches?.[0]
      if (!touch) return
      this._touchPrev = { clientY: touch.clientY }
    },
    onTouchMove(evt) {
      if (this._cfg.disabled || !this._touchPrev) return
      const touch = evt.touches?.[0] || evt.changedTouches?.[0]
      if (!touch) return
      const delta = touch.clientY - this._touchPrev.clientY
      this._touchPrev = { clientY: touch.clientY }
      const cfg = this._cfg
      // 底部越界拖拽只在已触底时放行：无条件放行会把页面上滑手势在整个滚动区间里吞成负向 _offset。
      const atBottom = this._scrollHeight > 0 && this._viewportHeight > 0
        && this._scrollTopValue + this._viewportHeight >= this._scrollHeight - 1
      const canDrag = (this._scrollTopValue <= 0 && delta > 0 && cfg.max > 0)
        || (this._offset > 0 && delta < 0)
        || (this._offset < 0 && delta > 0)
        || (cfg.min < 0 && delta < 0 && atBottom)
      if (!canDrag) return
      const previous = this._offset
      const stepped = core.stepTrack(previous, delta, cfg)
      const value = this._scrollTopValue <= 0 && previous >= 0 && delta < 0
        ? Math.max(0, stepped.value)
        : stepped.value
      this._offset = value
      this._applyFallback(value, false)
      this._emitMove(value, core.progressOf(value, cfg.min, cfg.max), delta)
      this._emitThreshold(previous, value)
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
      // 与 Skyline onDragWorklet 对齐：既无越界位移也无显式停驻目标时，点击/普通滚动不触发 setData 与 onSettle。
      if (this._offset === 0 && cfg.activeSnap === null) return
      // activeSnap 是显式停驻目标（可超出拖动区间，如展开大面板）；未指定时按 snapPoints 就近吸附。
      const target = cfg.activeSnap !== null
        ? cfg.activeSnap
        : core.settleValue(this._offset, cfg).value
      this._offset = target
      this._applyFallback(target, true)
      this._emitSettle(target, core.progressOf(target, cfg.min, cfg.max), cancelled)
    },
    shouldPanAcceptWorklet() {
      'worklet'
      return !this._sharedCfg.value.disabled
    },
    shouldScrollAcceptWorklet() {
      'worklet'
      return !this._sharedCfg.value.disabled
    },
    shouldScrollResponseWorklet(pointerEvent) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled) return false
      // 双 handler 协商的核心：只要自定义越界位移还在，就冻结 scroll-view，
      // 彻底消除“_sharedOffset 退 -1x + scroll-view 滚 -1x”的回拉 2 倍速。
      if (this._sharedOffset.value > 0) return false
      if (this._sharedScrollTop.value <= 0 && cfg.max > 0 && pointerEvent && pointerEvent.deltaY > 0) return false
      return true
    },
    onScrollUpdateWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      const detail = evt?.detail ?? {}
      const scrollTop = detail.scrollTop || 0
      this._sharedScrollTop.value = scrollTop
      if (cfg.headerFadeEnabled) {
        const span = cfg.headerFadeEnd > cfg.headerFadeStart ? cfg.headerFadeEnd - cfg.headerFadeStart : 1
        const p = Math.min(1, Math.max(0, (scrollTop - cfg.headerFadeStart) / span))
        this._sharedHeaderFade.value = p
        const nextScrolled = p >= 1 ? 1 : 0
        if (nextScrolled !== this._sharedHeaderScrolled.value) {
          this._sharedHeaderScrolled.value = nextScrolled
          wx.worklet.runOnJS(this._jsEmitHeaderStateChange)(nextScrolled === 1)
        }
        // Skyline 部分版本 applyAnimatedStyle 忽略 pointerEvents，贴边沿用预绑定 runOnJS 补一层 class 兜底。
        const mask = (cfg.headerFadeMode === 'crossfade' && p >= 0.5 ? 1 : 0) | (p > 0.5 ? 2 : 0)
        if (mask !== this._sharedHeaderPointer.value) {
          this._sharedHeaderPointer.value = mask
          wx.worklet.runOnJS(this._jsEmitHeaderPointer)(mask)
        }
      }
      if (cfg.progressMax > 0) {
        // 按 1px 量化上报：连续进度细腻且正放反放完全对称。
        const reported = Math.round(scrollTop)
        if (reported !== this._sharedScrollLast.value) {
          this._sharedScrollLast.value = reported
          wx.worklet.runOnJS(this._jsEmitMove)(scrollTop, scrollTop / cfg.progressMax, detail.deltaY || 0)
        }
      }
    },
    onDragWorklet(evt) {
      'worklet'
      const cfg = this._sharedCfg.value
      if (cfg.disabled) return
      const state = evt.state
      if (state === 1) {
        // BEGIN：复位上报哨兵（-Number.MAX_SAFE_INTEGER），避免二次手势首帧被吞。
        this._sharedDragLast.value = -9007199254740991
      } else if (state === 2) {
        const delta = evt.deltaY
        const previous = this._sharedOffset.value
        const canStartTop = cfg.max > 0 && this._sharedScrollTop.value <= 0 && delta > 0
        const canStartBottom = cfg.min < 0 && delta < 0
        if (previous === 0 && !canStartTop && !canStartBottom) return
        // 与 motion-core.stepTrack 同源：先把已压缩位移反解回原始行程，加增量后只做一次压缩。
        const knee = cfg.softMax === null || cfg.softMax === undefined ? cfg.max : cfg.softMax
        const hasSoft = knee > cfg.min && knee < cfg.max
        let base = previous
        if (hasSoft && previous > knee) {
          const ceiling = cfg.max - knee
          const above = Math.min(previous - knee, ceiling - 1e-6)
          base = knee + (ceiling * above) / (ceiling - above)
        }
        const raw = base + delta / cfg.damping
        // 顶部回拉归零后继续上滑（deltaY < 0）时夹到 0，确保精确交还 scroll-view。
        const lower = previous > 0 && delta < 0 ? 0 : cfg.min
        let next
        if (hasSoft && raw > knee) {
          const ceiling = cfg.max - knee
          const excess = raw - knee
          next = knee + (ceiling * excess) / (ceiling + excess)
        } else {
          next = raw > cfg.max ? cfg.max : raw
        }
        if (next < lower) next = lower
        this._sharedOffset.value = next
        if (next === previous) return
        // 按 1px 量化上报：1px 步进对小位移画圆弧足够细腻，Math.round 保证正反完全对称。
        const reported = Math.round(next)
        if (reported !== this._sharedDragLast.value) {
          this._sharedDragLast.value = reported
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
        if (current === 0 && cfg.activeSnap === null) return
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
          target = target < cfg.min ? cfg.min : target > cfg.max ? cfg.max : target
        }
        const timingOptions = { duration: cfg.snapDuration }
        const bezier = cfg.snapBezier
        const easing = wx.worklet.Easing
        if (bezier && bezier.length === 4 && easing && typeof easing.bezier === 'function') {
          timingOptions.easing = easing.bezier(bezier[0], bezier[1], bezier[2], bezier[3])
        }
        this._sharedOffset.value = wx.worklet.timing(target, timingOptions)
        const progress = cfg.max === cfg.min ? 0 : (target - cfg.min) / (cfg.max - cfg.min)
        wx.worklet.runOnJS(this._jsEmitSettle)(target, progress, cancelled)
      }
    },
  },
  }
}
