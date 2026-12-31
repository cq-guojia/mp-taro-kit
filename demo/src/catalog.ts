import { KIT_CONFIG_BY_KEY, KIT_SIZE_TIERS } from './kit-config.generated'

/**
 * 说明文案里的尺寸取值同样来自生成表，改配置时不会与展示漂移。
 * 只用于没有明暗重复的 token（尺寸/字号/间距）；取颜色这类明暗各一条的 token 要按 `group === 'light'` 查，别走这里。
 */
const configValue = (key: string) => KIT_CONFIG_BY_KEY[key]?.value ?? ''
/** 高度刻度从生成表派生：`3xs` / `xxs` 只有展示类标签填，可点控件从 `xs` 起。 */
const HEIGHT_TIERS = KIT_SIZE_TIERS
const CLICKABLE_TIERS = HEIGHT_TIERS.filter((tier) => tier !== '3xs' && tier !== 'xxs')
const heightsOf = (prefix: string) =>
  CLICKABLE_TIERS.map((tier) => `${configValue(`--mptk-${prefix}-w-${tier}`)}×${configValue(`--mptk-${prefix}-h-${tier}`)}`).join(' / ')
const CONTROL_HEIGHTS = HEIGHT_TIERS.map((tier) => configValue(`--mptk-control-h-${tier}`)).join(' / ')
/** 可点控件只有五档（xs → xl）：Button / Switch / Segmented 的说明不许把 3xs / xxs 算进去。 */
const CLICKABLE_HEIGHTS = CLICKABLE_TIERS.map((tier) => configValue(`--mptk-control-h-${tier}`)).join(' / ')
/** 默认档取自生成表的运行时项，改 kit.config 时文案跟着走。 */
const DEFAULT_TIER = KIT_CONFIG_BY_KEY['runtime.controlSizeDefault']?.value ?? 'sm'
const DEFAULT_HEIGHT = configValue(`--mptk-control-h-${DEFAULT_TIER}`)
const SWITCH_TRACKS = heightsOf('c-switch')

export type CatalogExample = {
  id: string
  title: string
  hint: string
  usage: string
  imports: string[]
  renderNotes: string
  /** 页内分组标题；不给则该示例不参与分组，页壳行为与原来一致。 */
  section?: string
}

export type CatalogPage = {
  id: string
  title: string
  path: string
  summary: string
  /** 整页示例不套演示卡片，直接铺在页面底色上（通栏类组件用）。 */
  bare?: boolean
  examples: CatalogExample[]
}

/** ready 可点并跳 pageId；planned 只占位、灰显、不绑跳转。 */
export type EntryStatus = 'ready' | 'planned'

export type MenuEntry = {
  id: string
  /** 菜单一行显示的文字，形如「Button 按钮」。 */
  label: string
  status: EntryStatus
  /** ready 必填，必须是 pages 里存在的页 id。 */
  pageId?: string
}

export type MenuGroup = {
  id: string
  title: string
  entries: MenuEntry[]
}

// 展示页真源：一页对应一个库侧子域（或一组能力域）；基础规范组下设计基础与尺寸各成一页。
// 路由由 pages 派生；usage 与 renderNotes 由演示站维护方填写，此处只搭结构。
// 预留 id：skeleton（骨架屏归属 feedback / display 未定，不生成页面）。
export const pages: CatalogPage[] = [
  {
    id: 'theme-config',
    title: '主题配置与设计令牌',
    path: 'pages/theme-config/index',
    summary: '统一配置的默认值、站点覆盖写法、控件默认档，以及构建期主题三档',
    bare: true,
    examples: [
      {
        id: 'settings',
        title: '',
        hint: '',
        usage: '',
        imports: ['mp-taro-kit/card', 'mp-taro-kit/cell', 'mp-taro-kit/design'],
        renderNotes: '四张卡片各自用 CardHead 写标题（View 挂 mptk-card__title），列表是不带标题的 CellGroup，标题下的线由标题自己画；色值写在色条上，由自检与 tokens 对齐；双端实机未验证',
      },
      {
        id: 'config-file',
        title: '',
        hint: '',
        usage: '',
        imports: [],
        renderNotes: '标题与说明都写在卡片自己的 title / subtitle 槽位上，示例块外层不再重复一遍；站点要改就写 demo/kit.config.mjs 差异（如 platform.weapp.window 与颜色令牌），插件构建期生成覆盖层，app.scss 不落 app-theme.scss',
      },
      {
        id: 'theme-flow',
        title: '',
        hint: '',
        usage: '',
        imports: [],
        renderNotes: '构建期三选一由 kit.config.mjs 的 theme 决定打包出口，样式由插件注入 app-origin、消费方不写 import；auto 支持 theme.setThemeMode 三态，主题开关在右侧设置面板；双端实机未验证',
      },
    ],
  },
  {
    id: 'design-foundation',
    title: '设计基础',
    path: 'pages/design-foundation/index',
    summary: '基础色板：八阶灰、八支色相四态、文字配色',
    examples: [
      {
        id: 'neutral-grays',
        title: '八阶灰',
        hint: 'gray-1 → gray-8，2 行 ×4 个正方形；只标英文阶号，不写中文用途',
        usage: '',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '八阶按 25% 宽 + padding-bottom 25% 排 2×4 正方形，整块下沿圆角与卡片一致；不写中文用途，名单从生成表读',
      },
      {
        id: 'hues',
        title: '色相四态',
        hint: '8 支色相 × 4 档：本色 / 悬停 / 按下 / 浅底；四档连成一条，档名只标第一排',
        usage: '',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '一行一支色、四档连成一条用竖线分隔，只在整条两端留圆角；高度 12.5%；档名写第一排并绝对居中；不分组、不标基础色/语义色',
      },
      {
        id: 'ink',
        title: '文字色',
        hint: '四档文字色配真实场景文案：正文标题 / 说明副标题 / 辅助信息 / 占位禁用',
        usage: '',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '四行真实文案直接展示 fg/fg-2/fg-3/fg-4 四档字色，右侧标用途与 token 来源（semantic.light.role）；不再是四个看不出差别的方块',
      },
    ],
  },
  {
    id: 'sizing',
    title: '尺寸',
    path: 'pages/sizing/index',
    summary: '控件高度、字号行高、间距、圆角与动效的档位体系',
    examples: [
      {
        id: 'control-height',
        title: '控件高度',
        hint: `${CONTROL_HEIGHTS} 七档，中三档对齐 WeUI 按钮高度，默认 ${DEFAULT_HEIGHT}`,
        usage: '',
        imports: ['mp-taro-kit/button', 'mp-taro-kit/cell'],
        renderNotes: '七档真实控件对照；3xs/xxs 用 Tag 表示仅展示类，可点档用 Button，默认档标出；档位从 KIT_SIZE_TIERS 派生',
      },
      {
        id: 'font-line',
        title: '字号 / 行高',
        hint: '同一句话逐档样张，字号与行高成对取值；一排一个 Cell',
        usage: '',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '档位从 KIT_FONT_TIERS 派生、不写死数值；display（96px 空态标题）不与正文档混排，已排除',
      },
      {
        id: 'space',
        title: '间距',
        hint: 'space-0..4 用可见色块间隔展示 4/8 倍数节奏',
        usage: '',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '档位从 KIT_SPACE_TIERS 派生，色块高度吃 --mptk-space-*',
      },
      {
        id: 'radius',
        title: '圆角',
        hint: '同尺寸方块展示 none / xs..xl / pill',
        usage: '',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '档位从 KIT_RADIUS_TIERS 派生，方块自身 borderRadius 吃 --mptk-radius-*',
      },
      {
        id: 'motion',
        title: '动效节奏',
        hint: '四条全局时长：dur / dur-fast / dur-run / dur-breathe，一排一个 Cell',
        usage: '',
        imports: ['mp-taro-kit/cell'],
        renderNotes: 'CellGroup + Cell 一排一个；只读四条 base 组时长，不展开 ease 与浮层专属时长；层级/结构常量不在本页',
      },
    ],
  },
  {
    id: 'infra',
    title: '基础设施',
    path: 'pages/infra/index',
    summary: '安全区：顶部与底部的避让与用法',
    examples: [
      {
        id: 'safe-area',
        title: '安全区',
        hint: '顶部让状态栏，底部让 home indicator；胶囊交给 Popup',
        usage: '<SafeArea position="top"> / <SafeArea position="bottom">',
        imports: ['mp-taro-kit/kit-page', 'mp-taro-kit/popup'],
        renderNotes: 'CellGroup 三行：标题是让位方向，label 是写法，value 是让什么；胶囊另起一行',
      },
    ],
  },
  {
    id: 'icon',
    title: '图标',
    path: 'pages/icon/index',
    summary: '字体图标：按名取类名，单色可随 color 改色',
    examples: [
      {
        id: 'icon-grid',
        title: '图标清单',
        hint: '按命名空间分组，清单由 iconNamesByPack 驱动',
        usage: '<Icon name="common.base:home" />',
        imports: ['mp-taro-kit/icon'],
        renderNotes: '',
      },
      {
        id: 'icon-size',
        title: '尺寸档',
        hint: 'size 取字号档 xs / sm / md / lg / xl / nav，取值就是 --mptk-font-*；不传则继承所在文字',
        usage: '<Icon name="common.base:home" size="lg" />',
        imports: ['mp-taro-kit/icon'],
        renderNotes: '图标没有独立像素表：档位名与字号档同名，值取同一支 token；比文字大一级就选高一级',
      },
    ],
  },
  {
    id: 'actions',
    title: '动作',
    path: 'pages/actions/index',
    summary: '触发动作的控件',
    examples: [
      {
        id: 'button-size',
        title: '尺寸',
        hint: `五档高度（${CLICKABLE_HEIGHTS}，默认 ${DEFAULT_HEIGHT}），总高逐像素等于刻度 token`,
        usage: '<Button size="xs|sm|md|lg|xl">按钮</Button>',
        imports: ['mp-taro-kit/button'],
        renderNotes: '一排四颗、两排；高度靠 height 定，不靠上下内边距；同档与 Tag / Switch / Segmented 等高',
      },
      {
        id: 'button-type',
        title: '语义色',
        hint: 'type 五档：不传就是主色；另有默认 / 成功 / 警告 / 危险',
        usage: '<Button type="primary|success|warning|danger">按钮</Button>',
        imports: ['mp-taro-kit/button'],
        renderNotes: '五种语义色同排、全部走默认档，只看颜色差异；色值取自 --mptk-<语义>-* 一组 token',
      },
      {
        id: 'button-variant',
        title: '填充方式',
        hint: 'variant 四档：实心只有底色，浅底是浅底加同色描边，描边是白底加边，无底没有底色与边框',
        usage: '<Button variant="solid|soft|outline|ghost">按钮</Button>',
        imports: ['mp-taro-kit/button'],
        renderNotes: '同一主色只换形态，四颗横向对比；soft 的浅底取语义色自带的浅色阶（明 8% / 暗 12%），组件里不算透明度',
      },
      {
        id: 'button-radius',
        title: '圆角',
        hint: 'radius 六档；不传跟随控件默认圆角（与输入框、开关同档），pill 是两端半圆',
        usage: '<Button radius="xs|sm|md|lg|xl|pill">按钮</Button>',
        imports: ['mp-taro-kit/button'],
        renderNotes: '一排七颗：默认 + 六档，都是默认档尺寸；pill 用 --mptk-radius-pill（999px），不是 50% —— 长方形上 50% 会变椭圆',
      },
      {
        id: 'button-color',
        title: '自定义颜色',
        hint: 'color 传十六进制色值就覆盖语义色，四种填充各自派生；切右侧浮动列的明暗模式，同一颗按钮自动换配色',
        usage: '<Button color="#7c3aed" variant="soft">按钮</Button>',
        imports: ['mp-taro-kit/button'],
        renderNotes: '两种自定义色各一行四种填充，页内只摆明档，暗档交给主题开关验证；hex / rgb() 能完整派生 soft 浅底，var() 与色名只覆盖边与字',
      },
      {
        id: 'button-icon',
        title: '图标',
        hint: 'icon 放在文字前，iconAfter 放在文字后；只给图标不给文字就是正方形按钮',
        usage: '<Button icon="common.base:xihuan">收藏</Button> <Button icon="common.base:xihuan" />',
        imports: ['mp-taro-kit/button'],
        renderNotes: '前置 / 后置 / 纯图标三种；间距 --mptk-space-1，字形与按钮字号 1:1，纯图标宽高锁成同档高度',
      },
      {
        id: 'button-loading',
        title: '加载',
        hint: 'onClick 返回 Promise 即自动进入加载态并屏蔽重复点击',
        usage: '<Button onClick={...}>提交</Button> <Button loading>加载中</Button>',
        imports: ['mp-taro-kit/button', 'mp-taro-kit/cell'],
        renderNotes: '三个 Cell 各演一种落点，指示器规则的完整说明只在块尾一行小字里，不再与标题说明重复',
      },
      {
        id: 'button-state',
        title: '状态',
        hint: '禁用只降透明度，不把颜色涂灰；onClick 返回 false 或 Promise<false> 触发 onFailed',
        usage: '<Button disabled>禁用</Button> <Button onFailed={...}>按钮</Button>',
        imports: ['mp-taro-kit/button'],
        renderNotes: '禁用实心 / 禁用描边 / 失败回调三颗；失败那颗等 0.9 秒才回调，与真实请求同节奏',
      },
    ],
  },
  {
    id: 'form',
    title: '开关',
    path: 'pages/form/index',
    summary: '开关：两种形状、五档尺寸、内置色板与异步等待',
    examples: [
      {
        id: 'switch-size',
        title: '尺寸',
        hint: `圆形五档（轨道 ${SWITCH_TRACKS}）与方形五档（格子由内容盒加内边距推导），从左到右 xs → xl`,
        usage: '<Switch size="xs|sm|md|lg|xl" /> 或 <Switch shape="block" size="xs|sm|md|lg|xl" />',
        imports: ['mp-taro-kit/switch'],
        renderNotes: `根框总高恒等于 --mptk-control-h-*（${CONTROL_HEIGHTS}）；圆形轨道按微信原生 52:32 缩放，方形格子边长 = 内容盒 + 2 × 内边距、不吃圆形比例；双端实机未验证`,
      },
      {
        id: 'switch-basic',
        title: '开关',
        hint: '圆形 / 圆角方两种形状，两侧可放文字或图标',
        usage: '<Switch checked={on} onChange={(next) => setOn(next)} />',
        imports: ['mp-taro-kit/switch'],
        renderNotes: '圆形看滑块位移，方形看底色与滑块位置；两侧文字跟随所在区域的对比色；双端实机未验证',
      },
      {
        id: 'switch-icon',
        title: '图标',
        hint: 'offContent / onContent 放图标：方形一边一个、圆形塞进滑块里；后两个 keepColor，底色不随状态变',
        usage: '<Switch shape="block" keepColor offContent={<Icon name="common.base:qiansemoshi" />} onContent={<Icon name="common.base:shensemoshi" />} />',
        imports: ['mp-taro-kit/switch', 'mp-taro-kit/icon'],
        renderNotes: '圆形形态的图标在滑块里，字号按轨道高比例走；keepColor 时轨道恒为主色、内衬不收缩，只有滑块位移表示状态；双端实机未验证',
      },
      {
        id: 'switch-state',
        title: '开关状态',
        hint: '禁用 / 光板开关转圈 / 带文字开关呼吸 / 失败不动',
        usage: '<Switch checked={on} onChange={(next) => save(next).then(() => setOn(next))} onFailed={rollback} />',
        imports: ['mp-taro-kit/switch'],
        renderNotes: '等待态看有没有内容位：光板圆开关滑块里转圈，带文字 / 图标的白滑块在灰白之间呼吸，轨道与文字不跟着闪',
      },
      {
        id: 'switch-colors',
        title: '颜色',
        hint: '默认绿；内置蓝 / 绿 / 橙 / 红；也可直接传色值',
        usage: '<Switch checked color="green" /> 或 <Switch checked color="#8b5cf6" />',
        imports: ['mp-taro-kit/switch'],
        renderNotes: '主色取自控件主色轴，不跟宿主业务色走；自定义色值用显式内联上色，双端实机未验证',
      },
    ],
  },
  {
    id: 'segmented',
    title: '分段选择',
    path: 'pages/segmented/index',
    summary: '分段选择：滑动块 / 下划线两种指示器，可带图标、计数、副文本与段级禁用',
    examples: [
      {
        id: 'segmented-size',
        title: '尺寸',
        hint: '五档总高 xs 24 / sm 32 / md 40 / lg 48 / xl 56，从上到下逐档放大；段宽默认 fit，按内容撑开',
        usage: '<Segmented size="xs|sm|md|lg|xl" items={items} value={value} onChange={setValue} />',
        imports: ['mp-taro-kit/segmented'],
        renderNotes: '总高恒等于 --mptk-control-h-*，容器不叠加上下内边距；滑块上下各让 3px，段最小宽度取同档控件高度；双端实机未验证',
      },
      {
        id: 'segmented-basic',
        title: '段宽与形态',
        hint: 'width：fit 按内容、ratio 内容 + 剩余均摊、equal 严格等分；radius="pill" 是半圆',
        usage: '<Segmented items={items} value={value} width="equal" radius="pill" />',
        imports: ['mp-taro-kit/segmented'],
        renderNotes: '底片宽度随 width 变：fit 按内容、ratio / equal 撑满；fit / ratio 用 createSelectorQuery 量段宽，equal 零测量；超出父宽时横滑',
      },
      {
        id: 'segmented-line',
        title: '频道切换',
        hint: 'indicator="line"：下划线指示器',
        usage: '<Segmented items={channels} value={channel} indicator="line" onChange={setChannel} />',
        imports: ['mp-taro-kit/segmented'],
        renderNotes: '与滑动块共用同一档高度；下划线左右各缩一个间距档，双端实机未验证',
      },
      {
        id: 'segmented-state',
        title: '选择状态',
        hint: '等待后台时指示器底色呼吸，位置与文字不动，成功才切过去',
        usage: '<Segmented items={items} value={value} onChange={(next) => save(next).then(() => setValue(next))} />',
        imports: ['mp-taro-kit/segmented'],
        renderNotes: '与 Switch 共用同一套异步切换状态机',
      },
      {
        id: 'segmented-colors',
        title: '颜色',
        hint: '默认绿；内置蓝 / 绿 / 橙 / 红；也可直接传色值',
        usage: '<Segmented items={items} value={value} color="green" /> 或 color="#8b5cf6"',
        imports: ['mp-taro-kit/segmented'],
        renderNotes: '滑动块与下划线同一套主色轴；自定义色值走显式内联，双端实机未验证',
      },
    ],
  },
  {
    id: 'toast',
    title: 'Toast 轻提示',
    path: 'pages/toast/index',
    summary: '命令式轻提示：配置区统一控制堆叠与位置，普通 / 其他两组示例',
    examples: [
      {
        id: 'config',
        title: '配置',
        hint: '堆叠 / 平铺、下方 / 上方统一控制下方所有示例',
        usage: 'toast.setToastConfig({ enableStacking }); toast.showToast({ position })',
        imports: [
          'mp-taro-kit/toast',
          'mp-taro-kit/button',
          'mp-taro-kit/cell',
          'mp-taro-kit/segmented',
        ],
        renderNotes: '与 Dialog 页同一套顶部配置写法；堆叠需连点几条才看得出折叠',
      },
      {
        id: 'toast-basic',
        title: '普通',
        hint: 'toast.showToast：四个 tone 各弹一条',
        usage: 'void toast.showToast({ title, description, tone })',
        imports: ['mp-taro-kit/toast'],
        renderNotes: '各自计时、各自消失；位置与折叠形态由顶部配置统一控制',
      },
      {
        id: 'toast-other',
        title: '其他',
        hint: '关闭叉 / 操作按钮 / 双按钮',
        usage: 'void toast.showToast({ closeButton: true, actions: [{ key, text, type, variant, icon, color }], actionSize: "xs", onAction })',
        imports: ['mp-taro-kit/toast'],
        renderNotes: 'onAction 按 key 分发；双按钮各自配外观与事件，横排、不含关闭叉',
      },
    ],
  },
  {
    id: 'loading',
    title: 'Loading 加载',
    path: 'pages/loading/index',
    summary: '加载反馈：先看加载图标，再看 Loading 怎么用',
    examples: [
      {
        id: 'loader-icon',
        title: '',
        hint: '',
        usage: '<Loader size="lg" variant="blocks" color="#00a870" />',
        imports: ['mp-taro-kit/loading', 'mp-taro-kit/card'],
        renderNotes: '不设外层大标题，页面直接以尺寸 / 形态 / 颜色三段 CardHead 开头；五档尺寸写在尺寸 header 的副标题',
      },
      {
        id: 'loading-basic',
        title: 'loading',
        hint: 'Loading 默认“加载中”；text 可改文案，text="" 只留图标，visible={false} 不渲染；内部固定 Loader ring md',
        usage: '<Loading text="正在加载" /> / <Loading text="" />',
        imports: ['mp-taro-kit/loading', 'mp-taro-kit/card', 'mp-taro-kit/cell'],
        renderNotes: '带文案与仅图标左右对照展示，各自下方用 title="" 的 Cell 放使用代码，走 Cell 默认字号',
      },
    ],
  },
  {
    id: 'display',
    title: 'Cell 单元格',
    path: 'pages/display/index',
    summary: '单元格：一行能放什么、常见行型、尺寸与状态、组与线',
    bare: true,
    examples: [
      {
        id: 'cell-anatomy',
        title: '一行的内容位',
        hint: '从只有标题逐项加到全内容位：icon / title+label / value / extra / 箭头；rightIcon 顶替箭头',
        usage: '<Cell icon={…} title="标题" label="描述" value="值" extra={…} isLink />',
        imports: ['mp-taro-kit/cell'],
        renderNotes: 'value 给定时优先于 children；rightIcon 与箭头互斥，给了右图标就不画箭头',
      },
      {
        id: 'cell-types',
        title: '设置行 / 导航行 / 多行描述',
        hint: '值行、isLink + onClick 的跳转行、值位塞 Switch 的设置行；多行描述默认居中，center={false} 顶对齐',
        usage: '<Cell title="接收通知" label="新消息推送到微信" value={<Switch checked={on} onChange={setOn} />} />',
        imports: ['mp-taro-kit/cell', 'mp-taro-kit/switch'],
        renderNotes: '路由不由库接管：跳转写在 onClick 里；多行描述默认居中，center={false} 才让值与箭头贴首行',
      },
      {
        id: 'cell-arrow',
        title: '箭头四向',
        hint: 'isLink 只画箭头，点击态只认 onClick；arrowDirection 支持 right / left / up / down',
        usage: '<Cell title="单元格" value="值" isLink arrowDirection="down" />',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '箭头由两条边框 + transform: rotate 画出，不依赖图标包；isLink 不派生点击态',
      },
      {
        id: 'cell-size-state',
        title: '尺寸、点击与禁用',
        hint: 'large 只加行高；onClick 派生按压反馈，disabled 短路回调并置灰',
        usage: '<Cell title="大尺寸" label="同内容，只变行高" value="值" size="large" />',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '尺寸对照两行内容与描述完全一致，唯一变量是 size；点击次数写在行内 value，反馈不离开控件',
      },
      {
        id: 'cell-divider',
        title: '行线两档设置',
        hint: '默认行线比组级线浅一档且内缩；dividerTone="match" 同色，dividerInset={false} 通到容器边',
        usage: '<CellGroup dividerTone="match">…</CellGroup><CellGroup dividerInset={false}>…</CellGroup>',
        imports: ['mp-taro-kit/cell'],
        renderNotes: '每组三行才能看出首行不出线、行间一条线、末行不出线；行线端点跟随 --mptk-block-inset',
      },
      {
        id: 'cell-in-card',
        title: '装进 Card',
        hint: '一张卡里放多组：行线内缩切 12px、组级外框归零、组与组之间的线由 Card 画',
        usage: '<Card><CellGroup><Cell title="第 1 行" value="组内首行" /></CellGroup></Card>',
        imports: ['mp-taro-kit/card', 'mp-taro-kit/cell'],
        renderNotes: '组合归引用方（Cell 页）展示，Card 页不列举 Cell；卡片内行内缩与组级外框都靠继承的通用块变量，消费方不传参',
      },
    ],
  },
  {
    id: 'badge',
    title: 'Badge 徽标',
    path: 'pages/badge/index',
    summary: '徽标：数字与红点',
    examples: [
      {
        id: 'badge',
        title: '基础用法',
        hint: '数字 / 文字 / 红点，角标压在被标记物右上角',
        usage: '<Badge count={5}>…</Badge> / <Badge count="新">…</Badge> / <Badge dot>…</Badge>',
        imports: ['mp-taro-kit/badge'],
        renderNotes: '浅灰方块只作被标记物；角标挂在右上角并外探半个身位',
      },
      {
        id: 'badge-max',
        title: '最大值',
        hint: '数字超出 max 显示 max+，文字不受封顶影响',
        usage: '<Badge count={120} max={99}>…</Badge>',
        imports: ['mp-taro-kit/badge'],
        renderNotes: '灰块数量依次 9 / 20 / 120，展示前两档与封顶档',
      },
      {
        id: 'badge-color',
        title: '自定义颜色',
        hint: 'color 收色值或 CSS 变量，不传走 danger',
        usage: '<Badge count={5} color="var(--mptk-business)">…</Badge>',
        imports: ['mp-taro-kit/badge'],
        renderNotes: '业务蓝 / 成功绿 / 警告黄各一档，红点同样可换色',
      },
      {
        id: 'badge-standalone',
        title: '独立展示',
        hint: '不给 children 时角标自身成胶囊或圆点',
        usage: '<Badge count={20} /> / <Badge count="99+" /> / <Badge dot />',
        imports: ['mp-taro-kit/badge'],
        renderNotes: '无被标记物时不再留空壳，角标直接落在文档流里',
      },
      {
        id: 'badge-dot-size',
        title: '红点尺寸',
        hint: 'dotSize 收 xs/sm/md/lg 档位或 750 稿数字，压角与独立展示都生效',
        usage: '<Badge dot dotSize="sm">…</Badge> / <Badge dot dotSize={14}>…</Badge>',
        imports: ['mp-taro-kit/badge'],
        renderNotes: '四档 12 / 14 / 16 / 18 与数字 14 对照，默认 md 为 16px',
      },
    ],
  },
  {
    id: 'tag',
    title: 'Tag 标签',
    path: 'pages/tag/index',
    summary: '标签：关键词与短文标记',
    examples: [
      {
        id: 'tag',
        title: '尺寸',
        hint: '高度吃全库刻度 16 / 20 / 24 / 32 / 40；xs 是默认档，同名档与控件等高',
        usage: '<Tag size="sm">标签</Tag>',
        imports: ['mp-taro-kit/tag'],
        renderNotes: '五档横排，档名就是标签内容；3xs / xxs 低于最小可点目标，只对标签开放；双端实机未验证',
      },
      {
        id: 'tag-inline',
        title: '跟在文字后面',
        hint: '3xs 是最小档（16 高 / 10px 字）；跟正文排一行时按基线对齐，不另占一行',
        usage: '<Tag size="3xs" type="primary">新客</Tag>',
        imports: ['mp-taro-kit/tag'],
        renderNotes:
          '小程序里 view 进不了 text 的行内流，行内组合用 flex + align-items: baseline，vertical-align 在 flex 项上无效；再小没有档——全库最小字号就是 10px；双端实机未验证',
      },
      {
        id: 'tag-type',
        title: '语义色',
        hint: 'type 取既有语义色，不新增色值；不传就是 default 灰',
        usage: '<Tag type="success">已签收</Tag>',
        imports: ['mp-taro-kit/tag'],
        renderNotes: '五色横排，一色一个；颜色只换语义键，宿主改配置即可整站跟随；双端实机未验证',
      },
      {
        id: 'tag-variant',
        title: '底色形态',
        hint: 'solid 实心（默认）/ soft 浅底 + 同色描边 / outline 浅面 + 同色描边',
        usage: '<Tag variant="soft">浅底</Tag> <Tag variant="outline">描边</Tag>',
        imports: ['mp-taro-kit/tag'],
        renderNotes: '三形态同色（primary）横排，块内不再写注释；soft 的底取语义浅色档（明 8% / 暗 12%），边与字仍是语义色本身；双端实机未验证',
      },
      {
        id: 'tag-radius',
        title: '圆角与标记',
        hint: 'radius 走全库圆角档，pill 两端半圆；mark 接管四角，左直角右半圆',
        usage: '<Tag radius="pill">胶囊</Tag> <Tag mark>标记</Tag>',
        imports: ['mp-taro-kit/tag'],
        renderNotes: '默认 / lg / 胶囊 / 标记四个横排，看的是档位与半圆的差别；六档全名在 API 文档；双端实机未验证',
      },
      {
        id: 'tag-icon',
        title: '图标',
        hint: 'icon 前置、iconAfter 后置；只给图标就是纯图标标签，宽度锁成档位高度、必然正方形',
        usage: '<Tag icon="common.base:xihuan">喜欢</Tag> <Tag icon="common.base:xihuan" />',
        imports: ['mp-taro-kit/tag'],
        renderNotes: '上行带字（前置 / 后置 / 浅底），下行纯图标四档；纯图标不给宽度，flex: none 挡住父容器拉伸；双端实机未验证',
      },
    ],
  },
  {
    id: 'divider',
    title: 'Divider 分割线',
    path: 'pages/divider/index',
    summary: '分割线：内容之间的分隔',
    examples: [
      {
        id: 'divider',
        title: '基础用法',
        hint: '两段内容之间一条线，首尾不画线；线的上下间距由相邻内容自己的留白给',
        usage: '',
        imports: ['mp-taro-kit/divider'],
        renderNotes: '三段真实内容 + 两条线，看的是「内容之间」而不是「线本身」；纯线只有 1px 高、没有外边距；双端实机未验证',
      },
      {
        id: 'divider-content',
        title: '带文字',
        hint: 'contentPosition 控制文字位置：left / center / right',
        usage: '',
        imports: ['mp-taro-kit/divider'],
        renderNotes: '',
      },
    ],
  },
  {
    id: 'kit-page',
    title: '页面壳',
    path: 'pages/kit-page/index',
    summary: '页面壳配置入口：导航栏与右侧悬浮栏',
    examples: [
      {
        id: 'overview',
        title: 'KitPage（集成插件）',
        hint: '在 app 入口配置 Kit 能力，页面包一层 KitPage 即获得导航栏、滚动区与右侧浮动列',
        usage: '',
        imports: ['mp-taro-kit/kit-page'],
        renderNotes: '总览块按安全区页的写法用 CellGroup 列应用入口、页面根、导航与悬浮栏；代码与参数归 docs/api/app.md，卡片标题与说明由目录项提供',
      },
      {
        id: 'pull-settings',
        title: '下拉设置',
        hint: '配置顶部下拉边界、刷新、二楼模式与入口引导提示',
        usage: '',
        imports: ['mp-taro-kit/kit-page', 'mp-taro-kit/cell', 'mp-taro-kit/segmented'],
        renderNotes: '独立卡片演示下拉边界、刷新、二楼模式切换；单一「引导提示」滑块（关闭/开启，默认开启）控制二楼引导，每次进入本页触发，走默认 300ms 延迟、1/3 屏高露出（60% 透明度、沿用反转波浪底边与细双下尖角）与 2000ms 停留',
      },
      {
        id: 'nav-settings',
        title: '导航栏设置',
        hint: '已集成 NavBar 的左键判定、回首页策略与标题图标配置',
        usage: '',
        imports: ['mp-taro-kit/button'],
        renderNotes: '块内只放跳转按钮，标题与说明由目录项提供',
      },
      {
        id: 'floating-settings',
        title: '悬浮栏设置',
        hint: '已集成右侧浮动列的位置、显隐、业务入口与回顶阈值配置',
        usage: '',
        imports: ['mp-taro-kit/button'],
        renderNotes: '块内只放跳转按钮，标题与说明由目录项提供',
      },
    ],
  },
  {
    id: 'navigation',
    title: '导航',
    path: 'pages/navigation/index',
    summary: '导航类容器',
    examples: [
      {
        id: 'navbar',
        title: '导航栏',
        hint: '顶部导航走 KitPage.navBar；切标题 / logo / 返回键 / 返回图标，返回键会真实返回并弹 toast',
        usage: '<KitPage navBar={{ title, titleIcon, showBack, backIcon, onBack }} />',
        imports: ['mp-taro-kit/kit-page', 'mp-taro-kit/nav-bar'],
        renderNotes: '不再单独渲染 NavBar：几何由 KitPage 注入，参数清单只在 api/nav-bar.md 写一次',
      },
    ],
  },
  {
    id: 'layout',
    title: '布局',
    path: 'pages/layout/index',
    summary: '常驻浮动入口：四档位置、显隐、图标配置与阈值回顶',
    examples: [
      {
        id: 'floating-action',
        title: '常驻浮动按钮',
        hint: 'CellGroup 配置位置 / 显隐 / 回顶阈值与时长；入口列含设置、修改与一个真实 BackToTop',
        usage: '<FloatingActionGroup><BackToTop visible={visible} onClick={() => scrollViewToTop(node, 450)} /><FloatingAction icon="common.base:shezhi" /></FloatingActionGroup>',
        imports: [
          'mp-taro-kit/cell',
          'mp-taro-kit/segmented',
          'mp-taro-kit/floating-action',
          'mp-taro-kit/icon',
        ],
        renderNotes: 'Skyline 下 fixed 列挂 scroll-view 外才常驻；半透明底在明暗两套主题各有一份 token；回顶按钮按 scrollTop 阈值淡入，点一次发一次节点命令、视图层原生回顶，不逐帧、不碰 scrollTop',
      },
    ],
  },
  {
    id: 'overlay',
    title: '遮罩',
    path: 'pages/overlay/index',
    summary: '一份遮罩：底色、浓度与点击策略',
    examples: [
      {
        id: 'overlay',
        title: '遮罩',
        hint: 'Overlay：压暗页面 + 吞掉点击，底色与浓度两轴',
        usage: '',
        imports: ['mp-taro-kit/overlay'],
        renderNotes: '',
      },
    ],
  },
  {
    id: 'popup',
    title: '弹出层',
    path: 'pages/popup/index',
    summary: '顶部配置统一控制下方演示',
    examples: [
      {
        id: 'config',
        title: '配置',
        hint: '统一控制下方演示的关闭样式、圆角与遮罩',
        usage: '<Popup round overlayTone="dark" overlayOpacity="default" roundSize="md" closable closeShape="circle" closeBorder closeBackground insetTop="nav-bar">…</Popup>',
        imports: [
          'mp-taro-kit/popup',
          'mp-taro-kit/cell',
          'mp-taro-kit/segmented',
        ],
        renderNotes: '圆角档切 --mptk-c-popup-radius；遮罩走 Overlay 的 tone + opacity',
      },
      {
        id: 'positions',
        title: '位置档',
        hint: '垂直两行按钮切 position，圆角与遮罩跟随顶部配置',
        usage: '<Popup position="left">…</Popup>',
        imports: [
          'mp-taro-kit/popup',
          'mp-taro-kit/button',
        ],
        renderNotes: '按钮放 value 位、走 xs 档；上下通栏、左右全高',
      },
      {
        id: 'close-position',
        title: '关闭按钮位置',
        hint: '点列表项带出各面板的关闭按钮位置',
        usage: '<Popup closeable closePosition="top-left">…</Popup>',
        imports: [
          'mp-taro-kit/image-popup',
          'mp-taro-kit/cell',
        ],
        renderNotes: '底部四档、中部五档；左右 / 上档忽略此设置',
      },
      {
        id: 'image-popup',
        title: '图片弹窗',
        hint: '传图片和按钮即成的弹窗：单图直出、多图翻页，图片按自身比例自适应',
        usage: '<ImagePopup open slides={[{ src, width: 640, actions: [{ text, onClick }, { src, height: 72 }] }]} closeable closePosition="below-center" onClose={close} />',
        imports: [
          'mp-taro-kit/image-popup',
          'mp-taro-kit/button',
          'mp-taro-kit/cell',
        ],
        renderNotes: '多图走 Swiper；按钮用现成 Button，遮罩跟随顶部配置',
      },
      {
        id: 'content-popup',
        title: '内容弹窗',
        hint: '文字头与外伸徽标各档点按钮体验，详细契约见 API 文档',
        usage: '<ContentPopup headerBackground={{ from, to? }} headerIcon={{ kind: "icon", name }} headerImage={{ src }} badge={{ content, tone, border, offset }} actions={[…]} />',
        imports: [
          'mp-taro-kit/content-popup',
          'mp-taro-kit/button',
          'mp-taro-kit/cell',
        ],
        renderNotes: '外伸徽标走绝对定位 + transform，渐变随主题反色',
      },
    ],
  },
  {
    id: 'dialog',
    title: '对话框',
    path: 'pages/dialog/index',
    summary: 'dialog.alert / dialog.confirm 共用一套 ContentPopup 视觉，顶部配置统一控制下方演示',
    examples: [
      {
        id: 'config',
        title: '配置',
        hint: '宽度（750 口径）与头部四档统一控制下方各形态演示',
        usage: 'dialog.confirm("说明", { width: "640rpx", badge, headerImage })',
        imports: [
          'mp-taro-kit/dialog',
          'mp-taro-kit/button',
          'mp-taro-kit/cell',
          'mp-taro-kit/segmented',
        ],
        renderNotes: '标题与说明默认进 body；顶部配置与 Popup 页同写法，只驱动本页弹窗',
      },
      {
        id: 'alert',
        title: '提示 alert',
        hint: 'dialog.alert：解析即关，不返回用户选择',
        usage: 'void dialog.alert("说明", { title, confirmText })',
        imports: ['mp-taro-kit/dialog', 'mp-taro-kit/button'],
        renderNotes: '默认无关闭叉、点遮罩不关；关闭开关不进演示配置，见文档',
      },
      {
        id: 'confirm',
        title: '确认 confirm',
        hint: 'dialog.confirm：确定 resolve true，取消或点遮罩 resolve false',
        usage: 'void dialog.confirm("说明", { title }).then((ok) => …)',
        imports: ['mp-taro-kit/dialog', 'mp-taro-kit/button'],
        renderNotes: '默认放行取消按钮，其它控件在忙碌期屏蔽',
      },
      {
        id: 'custom-actions',
        title: '自定义按钮',
        hint: '按钮文字、颜色与 key 可配，lockExceptions 按 key 放行',
        usage: 'dialog.confirm("说明", { actions: [{ key, text, color }], onAction })',
        imports: ['mp-taro-kit/dialog', 'mp-taro-kit/button'],
        renderNotes: '稍后按钮直接关闭，立即执行返回 true 出栈',
      },
      {
        id: 'busy',
        title: '异步闸门',
        hint: '异步 / 异步屏蔽 / 异步例外：转圈期默认放行取消，可清空例外全锁，或只留一个按钮可点',
        usage: 'dialog.confirm("说明", { onConfirm, lockExceptions: [], actions, onAction })',
        imports: ['mp-taro-kit/dialog', 'mp-taro-kit/button'],
        renderNotes: '异步：失败保持打开可重试；屏蔽：开叉与遮罩也点不动；例外：只放行「仍可点」；未真机验证',
      },
    ],
  },
  {
    id: 'runtime',
    title: '运行时底座',
    path: 'pages/runtime/index',
    summary: '运行时底座：本地存储、状态底座与主题模式 API',
    examples: [
      {
        id: 'storage',
        title: '本地存储',
        hint: '定义与使用',
        usage: "storage.createStorage({ namespace: 'order' }) / storage.set / storage.get / storage.getSync",
        imports: ['mp-taro-kit/storage'],
        renderNotes: '与状态底座同款：CellGroup 键值行，讲初始化、写入、读取、结果四态、命名空间',
      },
      {
        id: 'state-base',
        title: '状态底座',
        hint: '定义与使用',
        usage: "defineKitStore(initializer, { id: '业务id' }) / useKitStore(store, selector?) / useOverlayEntries() / useLoadingState(pageKey?)",
        imports: ['mp-taro-kit/store/react', 'mp-taro-kit/overlay'],
        renderNotes: '一张卡里接三段标题：包介绍、定义/使用与库内状态订阅，CellGroup 键值行',
      },
      {
        id: 'cap-theme',
        title: '主题模式 API',
        hint: '运行时切换与订阅',
        usage: "theme.setThemeMode('light' | 'dark' | 'auto') / useThemeSnapshot() / useThemeDark()",
        imports: ['mp-taro-kit/theme'],
        renderNotes: 'CellGroup 键值行：切换/订阅/默认值；运行时 API，编译期出口与配色规范归主题配置页',
      },
    ],
  },
  {
    id: 'global-loading',
    title: '全局 Loading',
    path: 'pages/global-loading/index',
    summary: '全局等待计数 + 库内置等待 UI；开关与外观由 runtime.loading 三项配置决定',
    examples: [
      {
        id: 'global-loading-config',
        title: '内置等待 UI 配置',
        hint: '三项直接写运行时配置',
        usage: 'config.getKitConfig().runtime.loading 读初值 / config.setKitConfig({ runtime: { loading: { … } } }) 写生效值',
        imports: [
          'mp-taro-kit/config',
          'mp-taro-kit/loading',
          'mp-taro-kit/switch',
          'mp-taro-kit/segmented',
          'mp-taro-kit/cell',
        ],
        renderNotes: '最多三行：开关（defaultUi）/ 样式（variant：圆环 · 三块）/ 颜色（灰 · 蓝 · 绿，取自生成表明色组）；开关关闭时只剩开关那一行',
      },
      {
        id: 'global-loading',
        title: '全局计数',
        hint: '两个按钮实演计数；角标按上面的开关与样式显示。计数是全局口径，角标只跟本页等待',
        usage: 'loading.withLoading(task) / loading.beginLoading({ key }) → handle.close() / useLoadingState(null)',
        imports: [
          'mp-taro-kit/loading',
          'mp-taro-kit/button',
        ],
        renderNotes: '两个按钮实演：loading.withLoading 连点累加计数，同 key 连点不叠加；打开内置等待 UI 后，等待期间出现左下角角标 + 全透明点击拦截',
      },
    ],
  },
  {
    id: 'startup',
    title: '应用启动',
    path: 'pages/startup/index',
    summary: 'app 入口的 init 与 background 两个阶段；页面生命周期 hook 把三相位接在 init 之后',
    examples: [
      {
        id: 'startup-order',
        title: '启动时序',
        hint: 'init 完成后放行页面生命周期；background 在 init 成功后启动，与页面后续流程并行',
        usage: '',
        imports: ['mp-taro-kit/app', 'mp-taro-kit/kit-page'],
        renderNotes: '静态说明，不在 app 入口接演示 startup；真实时序由 Node 断言覆盖，双端实机未验证',
      },
      {
        id: 'startup-failure',
        title: '失败处理',
        hint: 'init 失败时页面停在启动页；background 失败记录日志，页面流程继续',
        usage: '',
        imports: ['mp-taro-kit/app'],
        renderNotes: '错误由启动层记录一次；静态说明，双端实机未验证',
      },
    ],
  },
  {
    id: 'lifecycle-base',
    title: '页面生命周期',
    path: 'pages/lifecycle-base/index',
    summary: '页面生命周期 hook：启动门 → load → ready → show，行为随选项接入，停止可善后',
    examples: [
      {
        id: 'page-lifecycle',
        title: 'usePageLifecycle',
        hint: '一个 hook 接管三相位、启动门与行为，返回 route / stop / behaviors',
        usage: '',
        imports: ['mp-taro-kit/kit-page'],
        renderNotes: '实时演示：本页自己记录 load → ready → show 并展示当前路由；不改 app 入口',
      },
      {
        id: 'component-lifecycle',
        title: '子组件相位',
        hint: '子组件用 useComponentLifecycle：相位自动跟随页面，还能跑自己的行为与停止',
        usage: '',
        imports: ['mp-taro-kit/kit-page'],
        renderNotes: '实时演示：卡片内子组件等页面 ready 后把自己的状态标成已执行；不做异步等待的能力演示',
      },
      {
        id: 'lifecycle-stop',
        title: '生命周期停止',
        hint: '相位中调用 stop(payload) 终止后续相位，再由 onLifecycleStop 与全局兜底完成善后',
        usage: '',
        imports: ['mp-taro-kit/kit-page', 'mp-taro-kit/app'],
        renderNotes: '静态说明：调用入口、停止范围与两个善后回调的执行顺序；不做可交互演示',
      },
    ],
  },
  {
    id: 'foundation',
    title: '初始化配置',
    path: 'pages/foundation/index',
    summary: '接入四处与 createKitApp 可配项：插件、差异配置、app.config.ts、app.tsx 装配',
    examples: [
      {
        id: 'setup',
        title: '初始化配置事项',
        hint: '四处配置，改完即可跑',
        usage: '',
        imports: ['mp-taro-kit/app', 'mp-taro-kit/config', 'mp-taro-kit/plugin'],
        renderNotes: '静态说明：四处文件各一行，config/index.js、kit.config.mjs、app.config.ts、app.tsx',
      },
      {
        id: 'init-options',
        title: 'createKitApp 配置',
        hint: '根选项按基础配置 / 应用启动 / withXxx 三类铺开，共 7 行',
        usage: '',
        imports: ['mp-taro-kit/app', 'mp-taro-kit/config', 'mp-taro-kit/plugin'],
        renderNotes: '静态说明：每项一标题一说明（10-20 字），分组标题用 mptk-card__title；细节查对应文档',
      },
    ],
  },
  {
    id: 'request',
    title: '网络请求',
    path: 'pages/request/index',
    summary: '全局配置、请求实例、鉴权与 hook',
    examples: [
      {
        id: 'http-global',
        title: '全局配置',
        hint: 'kit.config.mjs 的 runtime.request 默认值',
        usage: '',
        imports: [],
        renderNotes: '出口、注入与全局项',
      },
      {
        id: 'http-basic',
        title: '请求使用',
        hint: 'http.createHttp({ baseURL }) → get / post；含缓存',
        usage: '',
        imports: ['mp-taro-kit/http'],
        renderNotes: '定义、方法、缓存与返回值',
      },
      {
        id: 'http-auth',
        title: 'token 失效自动重发',
        hint: 'http.bearerAuth / 失效重发',
        usage: '',
        imports: ['mp-taro-kit/http'],
        renderNotes: 'token 配置与重发',
      },
      {
        id: 'http-hooks',
        title: '有序 hook 与短路',
        hint: 'before / response / error / complete',
        usage: '',
        imports: ['mp-taro-kit/http'],
        renderNotes: 'hook 顺序与短路',
      },
    ],
  },
  {
    id: 'weapp',
    title: '微信能力',
    path: 'pages/weapp/index',
    summary: '展示微信 API 的调用写法与返回值',
    examples: [
      {
        id: 'weapp-call',
        title: '调用与返回值',
        hint: 'call / callSync / callOn 的写法与返回值',
        usage: "const r = await weapp.call('login')",
        imports: ['mp-taro-kit/native'],
        renderNotes: '调用写法与 success / data 返回值',
      },
    ],
  },
  {
    id: 'router',
    title: '路由操作',
    path: 'pages/router/index',
    summary: '查重回栈、参数信道、守卫、声明式跳转与业务方法扩展',
    examples: [
      {
        id: 'router-core',
        title: '跳转与返回',
        hint: 'to / replace / reLaunch / switchTab / back，navigate 用一份数据选动作',
        usage: 'await router.navigate({ action: "replace", path: "/pages/login/index" })',
        imports: ['mp-taro-kit/router'],
        renderNotes: '说明五法语义、navigate 只转调一等方法、force 只跳过查重、skipBefore 只跳过守卫',
      },
      {
        id: 'router-stack',
        title: '页面栈治理',
        hint: '查重回栈、参数信道、栈深与快照',
        usage: 'router.consumeParams() / router.depth() / router.stack()',
        imports: ['mp-taro-kit/router'],
        renderNotes: '说明回栈更参在 onShow 消费，参数不会串到同路径新实例',
      },
      {
        id: 'router-before',
        title: '前后置守卫',
        hint: '前置守卫串行，可取消或改跳；后置守卫不可回滚',
        usage: 'router.beforeEach(async ({ to }) => loggedIn() || "pages/login/index")',
        imports: ['mp-taro-kit/router'],
        renderNotes: '说明守卫期间持锁、系统返回与侧滑不覆盖',
      },
      {
        id: 'router-extend',
        title: '业务方法扩展',
        hint: 'declare module 扩展业务方法，调用方仍用 router.xxx',
        usage: 'router.extend({ toOrderDetail: (id) => router.to("/pages/order/detail", { id }) })',
        imports: ['mp-taro-kit/router'],
        renderNotes: '说明扩展名不得覆盖核心方法，注册与初始化放同一处',
      },
    ],
  },
  {
    id: 'card',
    title: 'Card 卡片',
    path: 'pages/card/index',
    summary: '卡片：怎么搭内容、封面、形态与交互状态',
    bare: true,
    examples: [
      {
        id: 'card-basic',
        title: '基础卡片',
        hint: '标题走 CardHead、正文走 CardContent、底部放 footer；相邻块之间自动一条线',
        usage:
          '<Card footer={<Text>查看详情</Text>}><CardHead><View className="mptk-card__title">标题</View></CardHead><CardContent>正文</CardContent></Card>',
        imports: ['mp-taro-kit/card'],
        renderNotes:
          '整页裸展示：卡片本身就是被演示的东西，外面不再套示例卡片；标题由宿主写 View 挂 mptk-card__title / __subtitle 取字号档；footer 默认带上线，footerDivider={false} 关掉；双端实机未验证',
      },
      {
        id: 'card-cover',
        title: '封面图',
        hint: 'cover 放一张图，贴卡片上沿、不参与块间线；底部 footer 是操作区',
        usage: '<Card cover={<Image src={…} />} footer={<Text>立即参与</Text>}>…</Card>',
        imports: ['mp-taro-kit/card'],
        renderNotes:
          '示例用仓库 assets 里的活动图，mode=widthFix 撑满卡宽、高度随图片比例；图片走远程地址，开发工具需不校验合法域名；双端实机未验证',
      },
      {
        id: 'card-style',
        title: '形态与颜色',
        hint: '默认是面 + 边；filled 只有面、outline 只有边、plain 都没有。color 有面时染底，只有边时染线',
        usage:
          '<Card variant="filled" color="purple">…</Card> / <Card variant="outline" color="teal">…</Card>',
        imports: ['mp-taro-kit/card'],
        renderNotes:
          '三张分别是 surface / filled / outline，铺在页面底色上才看得出只有边的形态把底透给页面；color 也收任意 CSS 色值；圆角由 radius 档位给，默认 md；双端实机未验证',
      },
      {
        id: 'card-state',
        title: '交互状态',
        hint: 'onClick 派生按压态，disabled 短路点击，loading 配 loadingContent 换掉整个主体',
        usage: '<Card onClick={…} disabled={…} loading loadingContent={…}>…</Card>',
        imports: ['mp-taro-kit/card'],
        renderNotes: '本库不自带骨架屏，等待内容由宿主注入；跳转能力不进库；双端实机未验证',
      },
    ],
  },
  {
    id: 'utils',
    title: '常用函数',
    path: 'pages/utils/index',
    summary: '通用基础工具：定时等待 delay 与时间处理 dayjs，按需细路径引入',
    examples: [
      {
        id: 'delay',
        title: 'delay 定时等待',
        hint: 'await delay(ms)：等待指定毫秒后继续，零运行时依赖',
        usage: "import { delay } from 'mp-taro-kit/js-utils/delay'",
        imports: ['mp-taro-kit/js-utils/delay'],
        renderNotes: '静态说明：出口、写法与返回值；不做交互演示',
      },
      {
        id: 'dayjs',
        title: 'dayjs 时间处理',
        hint: 'Day.js 核心，插件与语言包按需细路径引入',
        usage: "import dayjs from 'mp-taro-kit/js-utils/dayjs'",
        imports: ['mp-taro-kit/js-utils/dayjs'],
        renderNotes: '静态说明：核心出口、插件与语言包子路径按需引入',
      },
    ],
  },
  {
    id: 'countdown',
    title: '倒计时',
    path: 'pages/countdown/index',
    summary: '倒计时 hook：结束时刻 / 时长两种输入，每秒更新剩余时间',
    examples: [
      {
        id: 'countdown-loop',
        title: '每秒刷新',
        hint: '给结束时刻或时长，每秒刷新剩余时间；10 秒一轮，到 0 弹 Toast 并重新开始',
        usage: '',
        imports: ['mp-taro-kit/countdown'],
        renderNotes: 'hook 无界面：CellGroup 展示当前剩余秒数，10 秒一轮循环、结束弹 Toast；下方两行展示调用写法；双端实机未验证',
      },
    ],
  },
  {
    id: 'text',
    title: '内联文本',
    path: 'pages/text/index',
    summary: 'Text 内联多段文本与 4xs 字号档，Span 文本与图片混排（Skyline / WebView 双端）',
    examples: [
      {
        id: 'inline-text',
        title: '多段内联',
        hint: '多段直接文本与嵌套 Text 内联横排，4xs 18px 说明含可点链接；点标题切换天数',
        usage: '',
        imports: ['mp-taro-kit/text'],
        renderNotes: '根 Text 渲染原生 text 并补 display: block，嵌套 Text 保持内联；不拆成多个 Text 兄弟；嵌套换档仍在同一行；保持 defaultDisplayBlock: true',
      },
      {
        id: 'long-wrap',
        title: '长文换行',
        hint: '长文案自然换行，行内可点链接不独占一行、不被 nowrap 锁死',
        usage: '',
        imports: ['mp-taro-kit/text'],
        renderNotes: '同一 Text 容器包长文与可点嵌套 Text，容器满宽，不写 flex-row / nowrap 补丁',
      },
      {
        id: 'span-mix',
        title: '混排',
        hint: 'Span 承载文本、图片与可点文本混排；Skyline 用原生 span，WebView 用 display: inline 的 view',
        usage: '',
        imports: ['mp-taro-kit/text'],
        renderNotes: '按 Taro.getRenderer() 分流双端，Span props 两端一致且内部 Text 保持内联；双端实机未验证',
      },
      {
        id: 'block-style',
        title: '块级样式',
        hint: '根 Text 直接承载 text-align: center、height 与 margin-top，双端块级语义一致',
        usage: '',
        imports: ['mp-taro-kit/text'],
        renderNotes: '根 Text 显式 display: block，嵌套 Text 保持内联；块级样式两端生效，双端实机未验证',
      },
    ],
  },
]

// 菜单真源：首组是基础规范（Foundations），中间七组对齐 Vant Weapp 的公共分类 + 本库的浮层与弹出，
// 后两组收纳本库独有的非 UI 能力。既有顺序固定：planned 原地翻 ready，本库独有的新能力追加到所在组末尾，不插队、不重排。
// planned 不是待办清单，只占住位置，避免以后加内容时整段重排。
// 浮层与弹出组内按「用户要做什么」排四档：通用容器 → 确认对话 → 操作面板 → 轻提示。
export const menu: MenuGroup[] = [
  {
    id: 'foundations',
    title: '基础规范',
    entries: [
      { id: 'theme-config', label: '主题配置与设计令牌', status: 'ready', pageId: 'theme-config' },
      { id: 'design-foundation', label: '设计基础', status: 'ready', pageId: 'design-foundation' },
      { id: 'sizing', label: '尺寸', status: 'ready', pageId: 'sizing' },
      { id: 'icons-spec', label: '图标规范', status: 'planned' },
      { id: 'elevation', label: '层级', status: 'planned' },
      { id: 'motion', label: '动效', status: 'planned' },
    ],
  },
  {
    id: 'base',
    title: '基础组件',
    entries: [
      { id: 'icon', label: 'Icon 图标', status: 'ready', pageId: 'icon' },
      { id: 'button', label: 'Button 按钮', status: 'ready', pageId: 'actions' },
      { id: 'cell', label: 'Cell 单元格', status: 'ready', pageId: 'display' },
      { id: 'image', label: 'Image 图片', status: 'planned' },
      { id: 'layout', label: 'FloatingAction 浮动按钮', status: 'ready', pageId: 'layout' },
      { id: 'overlay', label: 'Overlay 遮罩', status: 'ready', pageId: 'overlay' },
      { id: 'space', label: 'Space 间距', status: 'planned' },
      { id: 'safe-area', label: '安全区', status: 'ready', pageId: 'infra' },
      { id: 'text', label: 'Text 内联文本', status: 'ready', pageId: 'text' },
    ],
  },
  {
    id: 'form',
    title: '表单组件',
    entries: [
      { id: 'calendar', label: 'Calendar 日历', status: 'planned' },
      { id: 'cascader', label: 'Cascader 级联选择', status: 'planned' },
      { id: 'checkbox', label: 'Checkbox 复选框', status: 'planned' },
      { id: 'date-picker', label: 'DatePicker 日期选择', status: 'planned' },
      { id: 'field', label: 'Field 输入框', status: 'planned' },
      { id: 'form', label: 'Form 表单', status: 'planned' },
      { id: 'number-keyboard', label: 'NumberKeyboard 数字键盘', status: 'planned' },
      { id: 'password-input', label: 'PasswordInput 密码输入框', status: 'planned' },
      { id: 'picker', label: 'Picker 选择器', status: 'planned' },
      { id: 'picker-group', label: 'PickerGroup 选择器组', status: 'planned' },
      { id: 'radio', label: 'Radio 单选框', status: 'planned' },
      { id: 'rate', label: 'Rate 评分', status: 'planned' },
      { id: 'search', label: 'Search 搜索', status: 'planned' },
      { id: 'slider', label: 'Slider 滑块', status: 'planned' },
      { id: 'signature', label: 'Signature 签名', status: 'planned' },
      { id: 'stepper', label: 'Stepper 步进器', status: 'planned' },
      { id: 'switch', label: 'Switch 开关', status: 'ready', pageId: 'form' },
      { id: 'time-picker', label: 'TimePicker 时间选择', status: 'planned' },
      { id: 'uploader', label: 'Uploader 文件上传', status: 'planned' },
      { id: 'segmented', label: 'Segmented 分段选择', status: 'ready', pageId: 'segmented' },
    ],
  },
  {
    id: 'feedback',
    title: '反馈组件',
    entries: [
      { id: 'barrage', label: 'Barrage 弹幕', status: 'planned' },
      { id: 'floating-panel', label: 'FloatingPanel 浮动面板', status: 'planned' },
      { id: 'floating-bubble', label: 'FloatingBubble 浮动气泡', status: 'planned' },
      { id: 'pull-refresh', label: 'PullRefresh 下拉刷新', status: 'planned' },
      { id: 'swipe-cell', label: 'SwipeCell 滑动单元格', status: 'planned' },
    ],
  },
  {
    id: 'floating',
    title: '浮层与弹出',
    entries: [
      // 一 · 通用容器：内容是消费方塞的，库只管浮起来与关闭
      { id: 'popup', label: 'Popup 弹出层', status: 'ready', pageId: 'popup' },
      // 二 · 确认对话：问用户一个二选一（命令式 dialog.alert / dialog.confirm 同在 dialog 页演示）
      { id: 'dialog', label: 'Dialog 弹出框', status: 'ready', pageId: 'dialog' },
      // 三 · 操作面板：给一组候选挑一个
      { id: 'action-sheet', label: 'ActionSheet 动作面板', status: 'planned' },
      { id: 'dropdown-menu', label: 'DropdownMenu 下拉菜单', status: 'planned' },
      // 四 · 轻提示：只告知，不用回应（命令式 toast.showToast 同在 toast 页演示）
      { id: 'toast', label: 'Toast 轻提示', status: 'ready', pageId: 'toast' },
      { id: 'loading', label: 'Loading 加载', status: 'ready', pageId: 'loading' },
    ],
  },
  {
    id: 'display',
    title: '展示组件',
    entries: [
      { id: 'badge', label: 'Badge 徽标', status: 'ready', pageId: 'badge' },
      { id: 'card', label: 'Card 卡片', status: 'ready', pageId: 'card' },
      { id: 'circle', label: 'Circle 环形进度条', status: 'planned' },
      { id: 'collapse', label: 'Collapse 折叠面板', status: 'planned' },
      { id: 'count-down', label: 'CountDown 倒计时', status: 'planned' },
      { id: 'divider', label: 'Divider 分割线', status: 'ready', pageId: 'divider' },
      { id: 'empty', label: 'Empty 空状态', status: 'planned' },
      { id: 'highlight', label: 'Highlight 高亮文本', status: 'planned' },
      { id: 'image-preview', label: 'ImagePreview 图片预览', status: 'planned' },
      { id: 'lazyload', label: 'Lazyload 懒加载', status: 'planned' },
      { id: 'list', label: 'List 列表', status: 'planned' },
      { id: 'notice-bar', label: 'NoticeBar 通知栏', status: 'planned' },
      { id: 'progress', label: 'Progress 进度条', status: 'planned' },
      { id: 'rolling-text', label: 'RollingText 翻滚文本', status: 'planned' },
      { id: 'skeleton', label: 'Skeleton 骨架屏', status: 'planned' },
      { id: 'steps', label: 'Steps 步骤条', status: 'planned' },
      { id: 'sticky', label: 'Sticky 粘性布局', status: 'planned' },
      { id: 'swipe', label: 'Swipe 轮播', status: 'planned' },
      { id: 'tag', label: 'Tag 标签', status: 'ready', pageId: 'tag' },
      { id: 'text-ellipsis', label: 'TextEllipsis 文本省略', status: 'planned' },
      { id: 'watermark', label: 'Watermark 水印', status: 'planned' },
    ],
  },
  {
    id: 'navigation',
    title: '页面壳与导航',
    entries: [
      { id: 'action-bar', label: 'ActionBar 动作栏', status: 'planned' },
      { id: 'back-top', label: 'BackTop 回到顶部', status: 'planned' },
      { id: 'kit-page', label: 'KitPage 页面壳', status: 'ready', pageId: 'kit-page' },
      { id: 'grid', label: 'Grid 宫格', status: 'planned' },
      { id: 'index-bar', label: 'IndexBar 索引栏', status: 'planned' },
      { id: 'navbar', label: 'NavBar 导航栏', status: 'ready', pageId: 'navigation' },
      { id: 'pagination', label: 'Pagination 分页', status: 'planned' },
      { id: 'sidebar', label: 'Sidebar 侧边导航', status: 'planned' },
      { id: 'tab', label: 'Tab 标签页', status: 'planned' },
      { id: 'tabbar', label: 'Tabbar 标签栏', status: 'planned' },
      { id: 'tree-select', label: 'TreeSelect 分类选择', status: 'planned' },
    ],
  },
  {
    id: 'business',
    title: '业务组件',
    entries: [
      { id: 'address-edit', label: 'AddressEdit 地址编辑', status: 'planned' },
      { id: 'address-list', label: 'AddressList 地址列表', status: 'planned' },
      { id: 'area', label: 'Area 省市区选择', status: 'planned' },
      { id: 'product-card', label: 'ProductCard 商品卡片', status: 'planned' },
      { id: 'contact-card', label: 'ContactCard 联系人卡片', status: 'planned' },
      { id: 'contact-edit', label: 'ContactEdit 联系人编辑', status: 'planned' },
      { id: 'contact-list', label: 'ContactList 联系人列表', status: 'planned' },
      { id: 'coupon', label: 'Coupon 优惠券', status: 'planned' },
      { id: 'submit-bar', label: 'SubmitBar 提交订单栏', status: 'planned' },
    ],
  },
  {
    id: 'capability',
    title: '基础能力',
    entries: [
      { id: 'platform-inject', label: '初始化配置', status: 'ready', pageId: 'foundation' },
      { id: 'runtime-base', label: '运行时底座', status: 'ready', pageId: 'runtime' },
      { id: 'startup', label: '应用启动', status: 'ready', pageId: 'startup' },
      { id: 'lifecycle-base', label: '页面生命周期', status: 'ready', pageId: 'lifecycle-base' },
      { id: 'http', label: '网络请求', status: 'ready', pageId: 'request' },
      { id: 'router', label: '路由操作', status: 'ready', pageId: 'router' },
      { id: 'wechat', label: '微信能力', status: 'ready', pageId: 'weapp' },
      { id: 'global-loading', label: '全局 Loading', status: 'ready', pageId: 'global-loading' },
      { id: 'utils', label: '常用函数', status: 'ready', pageId: 'utils' },
      { id: 'countdown', label: '倒计时', status: 'ready', pageId: 'countdown' },
    ],
  },
]

export const catalogPages: CatalogPage[] = pages

/** 菜单条目 → 展示页路径；planned 条目没有 pageId，调用方必须先判状态。 */
export function pagePathOf(pageId: string): string {
  const page = pages.find((item) => item.id === pageId)
  if (page === undefined) throw new Error(`[demo] menu 指向不存在的展示页 ${pageId}`)
  return page.path
}

/** 打开后的页面标题只认首页菜单文字；每个展示页必须恰好一个 ready 入口。 */
export function pageTitleOf(pageId: string): string {
  const entries = menu
    .flatMap((group) => group.entries)
    .filter((item) => item.status === 'ready' && item.pageId === pageId)
  if (entries.length !== 1) throw new Error(`[demo] 页面 ${pageId} 应有且仅有一个 ready 菜单入口，实际 ${entries.length} 个`)
  return entries[0].label
}

export const appPages: string[] = ['pages/index/index', ...pages.map((page) => page.path)]
