/**
 * 作者面 → 内部 IR 的唯一映射。
 *
 * 作者树按「源 → 颜色决策 → 其它刻度 → 组件 → 运行 / 平台」组织（七个顶层键），
 * 而生成器与运行时吃的是十组扁平 IR（primitives / base / page / surface / light / dark /
 * component / structure / runtime / window）。两层之间只在这里换一次形状：
 * 生成器、渲染函数、测试断言都不认识作者树，改作者面不需要动它们。
 *
 * 库默认表（根 kit.config.mjs）与宿主差异文件（消费方 kit.config.mjs）都是作者树，
 * 进 generate() 时各归一化一次，再按 IR 深合并 —— 两侧形状永远一致。
 *
 * 铁律：
 * - 叶子键就是最终公共名，这里只搬不改名；
 * - 一个叶子只能出现在一个位置，重复即视为配置写错（下面有显式报错）；
 * - `foundation.internals` 是内部量，按原名发射，不承诺对外稳定。
 */

/** 迁移到 base mixin 的子块，顺序即发射顺序：页面基线在前，刻度在后。 */
const FOUNDATION_GROUPS = ['typography', 'spacing', 'radius', 'size', 'motion', 'opacity', 'elevation', 'layer', 'border']

/** 作者树的合法顶层键；拼错或残留旧组名一律报错，不静默丢配置。 */
const AUTHOR_KEYS = ['schemaVersion', 'theme', 'primitives', 'semantic', 'foundation', 'component', 'runtime', 'platform', 'icons']

/** 各层允许的子块。顶层之外再错一层同样静默丢配置，所以每层都要白名单。 */
const AUTHOR_SHAPE = {
  icons: ['packs'],
  iconsPack: ['id', 'source', 'prefix'],
  primitives: ['light', 'dark'],
  semantic: ['light', 'dark'],
  semanticMode: ['palette', 'role'],
  foundation: [...FOUNDATION_GROUPS, 'internals'],
  component: ['color', 'geometry', 'motion', 'raw'],
  componentColor: ['light', 'dark'],
  runtime: ['controlSizeDefault', 'toast', 'buttonColor', 'dialog', 'request', 'router', 'storage', 'http', 'loading', 'kitPage'],
  runtimeKitPage: ['scroll', 'lowerThreshold', 'showScrollbar', 'safeAreaBottom', 'bounces', 'pullDownRefresh', 'secondFloor'],
  runtimeKitPagePullDownRefresh: [
    'style', 'threshold', 'maxDistance', 'maxOverscroll', 'backgroundHeight', 'safeTop', 'damping', 'offsetY', 'haptic',
    'backdropBackground', 'background', 'waveColor', 'wave', 'ring', 'transition',
  ],
  runtimeKitPagePullDownWave: ['visible', 'height'],
  runtimeKitPagePullDownRing: ['size', 'thickness', 'color', 'startOffset', 'spinDuration'],
  runtimeKitPagePullDownTransition: ['settleMs', 'retractMs'],
  runtimeKitPageSecondFloor: [
    'threshold', 'closeThreshold', 'scrollEnabled', 'pinned', 'hideNavBar', 'haptic', 'damping',
    'panelRadius', 'panelCornerBackground', 'background', 'backdropBackground', 'waveColor',
    'indicatorOffsetY', 'indicatorColor', 'indicatorActiveColor', 'indicatorStartOffset',
    'indicatorFadeRange', 'switchRange', 'closeButton', 'preview', 'transition', 'guide',
    'closeText', 'showCloseButton',
  ],
  runtimeKitPageSecondFloorCloseButton: ['iconSize', 'bottom', 'text'],
  runtimeKitPageSecondFloorPreview: [
    'start', 'hintEnd', 'minOpacity', 'hintOpacity', 'maxOpacity', 'minScale', 'maxScale', 'guideOpacity',
  ],
  runtimeKitPageSecondFloorTransition: ['durationMs', 'easing', 'waveFlattenMs'],
  runtimeKitPageSecondFloorGuide: ['delayMs', 'offset', 'duration', 'stopOnOpen'],
  runtimeButtonColor: ['strategy', 'minTextContrast', 'minNonTextContrast', 'inkOnBrightAccent', 'light', 'dark'],
  runtimeButtonColorMode: ['softContainerTone', 'onSoftContainerTone', 'borderTone'],
  runtimeDialog: ['confirmText', 'cancelText', 'confirm', 'cancel'],
  runtimeDialogButton: ['type', 'variant'],
  runtimeRequest: ['timeout', 'headers'],
  runtimeRouter: ['warn'],
  runtimeStorage: ['prefix'],
  runtimeHttp: ['loading', 'dedupe'],
  runtimeLoading: ['defaultUi', 'variant', 'color', 'showDelay', 'hideDelay', 'bottomOffset'],
  runtimeToast: ['duration', 'enableStacking', 'visibleToasts', 'exitDuration', 'stackGap', 'edgeInset', 'bottomOffset', 'estimatedHeight'],
  platform: ['boxSizing', 'page', 'surface', 'weapp'],
  platformBoxSizing: ['value', 'nodes'],
  platformWeapp: ['window'],
  platformWeappWindowMode: ['bgColor', 'bgTxtStyle', 'navBgColor', 'navTxtStyle'],
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** 已知块只允许白名单里的键；`where` 用于把错误定位到作者树路径。 */
function assertShape(value, allowed, where) {
  if (!isPlainObject(value)) throw new TypeError(`${where} 必须是对象`)
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    throw new Error(`配置有未识别的键：${where}.${unknown.join(` / ${where}.`)}；允许 ${allowed.join(' / ')}`)
  }
}

function assign(target, source, where) {
  if (source === undefined) return
  if (!isPlainObject(source)) throw new TypeError(`${where} 必须是对象`)
  for (const [key, value] of Object.entries(source)) {
    if (key in target) {
      throw new Error(`配置重复：${key} 同时出现在 ${where}，一个叶子只能有一个归属`)
    }
    target[key] = value
  }
}

/**
 * 把作者树归一成十组 IR。
 * 只认作者树一种形状：旧九组形状不兼容（开发期未发布、无接入方），
 * 误把 IR 当配置传进来会因顶层键不认识而当场报错，不会静默按别的意思生效。
 */
export function toCanonicalIR(raw) {
  if (!isPlainObject(raw)) throw new TypeError('配置必须是一个对象')

  const unknown = Object.keys(raw).filter((key) => !AUTHOR_KEYS.includes(key))
  if (unknown.length > 0) {
    throw new Error(`配置有未识别的顶层键：${unknown.join(', ')}；作者树只有 ${AUTHOR_KEYS.join(' / ')}`)
  }

  if (raw.foundation !== undefined && !isPlainObject(raw.foundation)) throw new TypeError('foundation 必须是对象')
  if (raw.semantic !== undefined && !isPlainObject(raw.semantic)) throw new TypeError('semantic 必须是对象')
  if (raw.platform !== undefined && !isPlainObject(raw.platform)) throw new TypeError('platform 必须是对象')
  const foundation = raw.foundation ?? {}
  const platform = raw.platform ?? {}
  const semantic = raw.semantic ?? {}

  // 逐层白名单：作者树里拼错的子块（geometri / radus / tost）以前会被静默丢掉，
  // 构建成功但配置不生效；现在与顶层拼错一样当场失败，错误信息带完整路径。
  if (raw.primitives !== undefined) {
    assertShape(raw.primitives, AUTHOR_SHAPE.primitives, 'primitives')
    for (const mode of AUTHOR_SHAPE.primitives) {
      if (raw.primitives[mode] !== undefined && !isPlainObject(raw.primitives[mode])) {
        throw new TypeError(`primitives.${mode} 必须是对象`)
      }
    }
  }
  if (raw.foundation !== undefined) assertShape(foundation, AUTHOR_SHAPE.foundation, 'foundation')
  if (raw.semantic !== undefined) {
    assertShape(semantic, AUTHOR_SHAPE.semantic, 'semantic')
    for (const mode of AUTHOR_SHAPE.semantic) {
      if (semantic[mode] !== undefined) assertShape(semantic[mode], AUTHOR_SHAPE.semanticMode, `semantic.${mode}`)
    }
  }
  if (raw.component !== undefined) {
    if (!isPlainObject(raw.component)) throw new TypeError('component 必须是对象')
    for (const [name, namespace] of Object.entries(raw.component)) {
      assertShape(namespace, AUTHOR_SHAPE.component, `component.${name}`)
      if (namespace.color !== undefined) assertShape(namespace.color, AUTHOR_SHAPE.componentColor, `component.${name}.color`)
    }
  }
  if (raw.theme !== undefined && !['auto', 'light', 'dark'].includes(raw.theme)) {
    throw new Error(`配置 theme 只能是 'auto' / 'light' / 'dark'，收到 ${JSON.stringify(raw.theme)}`)
  }
  if (raw.runtime !== undefined && !isPlainObject(raw.runtime)) throw new TypeError('runtime 必须是对象')
  const runtimeShape = isPlainObject(raw.runtime) ? raw.runtime : {}
  assertShape(runtimeShape, AUTHOR_SHAPE.runtime, 'runtime')
  if (runtimeShape.toast !== undefined) assertShape(runtimeShape.toast, AUTHOR_SHAPE.runtimeToast, 'runtime.toast')
  if (runtimeShape.buttonColor !== undefined) {
    assertShape(runtimeShape.buttonColor, AUTHOR_SHAPE.runtimeButtonColor, 'runtime.buttonColor')
    for (const mode of AUTHOR_SHAPE.primitives) {
      if (runtimeShape.buttonColor[mode] !== undefined) {
        assertShape(runtimeShape.buttonColor[mode], AUTHOR_SHAPE.runtimeButtonColorMode, `runtime.buttonColor.${mode}`)
      }
    }
  }
  if (runtimeShape.dialog !== undefined) {
    assertShape(runtimeShape.dialog, AUTHOR_SHAPE.runtimeDialog, 'runtime.dialog')
    for (const role of ['confirm', 'cancel']) {
      if (runtimeShape.dialog[role] !== undefined) {
        assertShape(runtimeShape.dialog[role], AUTHOR_SHAPE.runtimeDialogButton, `runtime.dialog.${role}`)
      }
    }
  }
  if (runtimeShape.kitPage !== undefined) {
    assertShape(runtimeShape.kitPage, AUTHOR_SHAPE.runtimeKitPage, 'runtime.kitPage')
    if (runtimeShape.kitPage.pullDownRefresh !== undefined) {
      const pull = runtimeShape.kitPage.pullDownRefresh
      assertShape(pull, AUTHOR_SHAPE.runtimeKitPagePullDownRefresh, 'runtime.kitPage.pullDownRefresh')
      if (pull.wave !== undefined) {
        assertShape(pull.wave, AUTHOR_SHAPE.runtimeKitPagePullDownWave, 'runtime.kitPage.pullDownRefresh.wave')
      }
      if (pull.ring !== undefined) {
        assertShape(pull.ring, AUTHOR_SHAPE.runtimeKitPagePullDownRing, 'runtime.kitPage.pullDownRefresh.ring')
      }
      if (pull.transition !== undefined) {
        assertShape(pull.transition, AUTHOR_SHAPE.runtimeKitPagePullDownTransition, 'runtime.kitPage.pullDownRefresh.transition')
      }
    }
    if (runtimeShape.kitPage.secondFloor !== undefined) {
      const floor = runtimeShape.kitPage.secondFloor
      assertShape(floor, AUTHOR_SHAPE.runtimeKitPageSecondFloor, 'runtime.kitPage.secondFloor')
      if (floor.closeButton !== undefined && floor.closeButton !== null && typeof floor.closeButton !== 'boolean') {
        assertShape(floor.closeButton, AUTHOR_SHAPE.runtimeKitPageSecondFloorCloseButton, 'runtime.kitPage.secondFloor.closeButton')
      }
      if (floor.preview !== undefined) {
        assertShape(floor.preview, AUTHOR_SHAPE.runtimeKitPageSecondFloorPreview, 'runtime.kitPage.secondFloor.preview')
      }
      if (floor.transition !== undefined) {
        assertShape(floor.transition, AUTHOR_SHAPE.runtimeKitPageSecondFloorTransition, 'runtime.kitPage.secondFloor.transition')
      }
      if (floor.guide !== undefined && floor.guide !== null) {
        assertShape(floor.guide, AUTHOR_SHAPE.runtimeKitPageSecondFloorGuide, 'runtime.kitPage.secondFloor.guide')
      }
    }
  }
  if (runtimeShape.request !== undefined) assertShape(runtimeShape.request, AUTHOR_SHAPE.runtimeRequest, 'runtime.request')
  if (runtimeShape.router !== undefined) assertShape(runtimeShape.router, AUTHOR_SHAPE.runtimeRouter, 'runtime.router')
  if (runtimeShape.storage !== undefined) assertShape(runtimeShape.storage, AUTHOR_SHAPE.runtimeStorage, 'runtime.storage')
  if (runtimeShape.loading !== undefined) assertShape(runtimeShape.loading, AUTHOR_SHAPE.runtimeLoading, 'runtime.loading')
  if (runtimeShape.http !== undefined) assertShape(runtimeShape.http, AUTHOR_SHAPE.runtimeHttp, 'runtime.http')
  if (raw.platform !== undefined) {
    assertShape(platform, AUTHOR_SHAPE.platform, 'platform')
    if (platform.boxSizing !== undefined) {
      assertShape(platform.boxSizing, AUTHOR_SHAPE.platformBoxSizing, 'platform.boxSizing')
      if (!Array.isArray(platform.boxSizing.nodes) || platform.boxSizing.nodes.some((node) => typeof node !== 'string')) {
        throw new TypeError('platform.boxSizing.nodes 必须是节点名字符串数组')
      }
    }
    if (platform.page !== undefined && !isPlainObject(platform.page)) throw new TypeError('platform.page 必须是对象')
    if (platform.surface !== undefined && !isPlainObject(platform.surface)) throw new TypeError('platform.surface 必须是对象')
    if (platform.weapp !== undefined) {
      assertShape(platform.weapp, AUTHOR_SHAPE.platformWeapp, 'platform.weapp')
      if (platform.weapp.window !== undefined) {
        assertShape(platform.weapp.window, AUTHOR_SHAPE.primitives, 'platform.weapp.window')
        for (const mode of AUTHOR_SHAPE.primitives) {
          if (platform.weapp.window[mode] !== undefined) {
            assertShape(platform.weapp.window[mode], AUTHOR_SHAPE.platformWeappWindowMode, `platform.weapp.window.${mode}`)
          }
        }
      }
    }
  }
  if (foundation.internals !== undefined && !isPlainObject(foundation.internals)) {
    throw new TypeError('foundation.internals 必须是对象')
  }
  if (raw.icons !== undefined) {
    assertShape(raw.icons, AUTHOR_SHAPE.icons, 'icons')
    if (raw.icons.packs !== undefined) {
      if (!Array.isArray(raw.icons.packs)) throw new TypeError('icons.packs 必须是数组')
      for (const [index, pack] of raw.icons.packs.entries()) {
        assertShape(pack, AUTHOR_SHAPE.iconsPack, `icons.packs[${index}]`)
        for (const key of AUTHOR_SHAPE.iconsPack) {
          if (pack[key] !== undefined && typeof pack[key] !== 'string') {
            throw new TypeError(`icons.packs[${index}].${key} 必须是字符串`)
          }
        }
      }
    }
  }

  const base = {}
  for (const group of FOUNDATION_GROUPS) assign(base, foundation[group], `foundation.${group}`)

  const light = {}
  const dark = {}
  for (const [mode, target] of [['light', light], ['dark', dark]]) {
    assign(target, semantic[mode]?.palette, `semantic.${mode}.palette`)
    assign(target, semantic[mode]?.role, `semantic.${mode}.role`)
  }

  const component = {}
  for (const [name, namespace] of Object.entries(isPlainObject(raw.component) ? raw.component : {})) {
    assign(component, namespace?.geometry, `component.${name}.geometry`)
    assign(component, namespace?.motion, `component.${name}.motion`)
    assign(component, namespace?.raw, `component.${name}.raw`)
    assign(light, namespace?.color?.light, `component.${name}.color.light`)
    assign(dark, namespace?.color?.dark, `component.${name}.color.dark`)
  }

  const runtime = isPlainObject(raw.runtime) ? raw.runtime : {}
  const canonicalRuntime = {}
  if (runtime.controlSizeDefault !== undefined) canonicalRuntime.controlSizeDefault = runtime.controlSizeDefault
  if (runtime.toast !== undefined) canonicalRuntime.toast = runtime.toast
  for (const key of ['buttonColor', 'dialog', 'request', 'router', 'storage', 'http', 'loading', 'kitPage']) {
    if (runtime[key] !== undefined) canonicalRuntime[key] = runtime[key]
  }

  const structure = { ...(isPlainObject(foundation.internals) ? foundation.internals : {}) }

  // base / component / structure 最终都发进同一个 @mixin base：组内 assign 已查重，
  // 组间同名仍会写出两条 CSS 声明，后发的静默覆盖前发的。这里按发射目标收口。
  const baseOwners = new Map()
  for (const [area, group] of [['foundation', base], ['component', component], ['foundation.internals', structure]]) {
    for (const key of Object.keys(group)) {
      const owner = baseOwners.get(key)
      if (owner !== undefined) {
        throw new Error(`配置重复：${key} 同时发射到 base mixin 的 ${owner} 与 ${area}，一个叶子只能有一个归属`)
      }
      baseOwners.set(key, area)
    }
  }

  const canonical = {
    schemaVersion: raw.schemaVersion,
    icons: { packs: raw.icons?.packs ?? [] },
    primitives: isPlainObject(raw.primitives) ? raw.primitives : {},
    base,
    boxSizing: { ...(isPlainObject(platform.boxSizing) ? platform.boxSizing : {}) },
    page: { ...(isPlainObject(platform.page) ? platform.page : {}) },
    surface: { ...(isPlainObject(platform.surface) ? platform.surface : {}) },
    light,
    dark,
    component,
    structure,
    runtime: canonicalRuntime,
    window: isPlainObject(platform.weapp?.window) ? platform.weapp.window : {},
  }
  if (raw.theme !== undefined) canonical.theme = raw.theme
  return canonical
}
