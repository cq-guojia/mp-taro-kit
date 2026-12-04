import { KIT_CONFIG_BY_KEY, KIT_SIZE_TIERS } from './kit-config.generated'

/** 说明文案里的尺寸取值同样来自生成表，改配置时不会与展示漂移。 */
const configValue = (key: string) => KIT_CONFIG_BY_KEY[key]?.value ?? ''
/** 高度刻度从生成表派生：`3xs` / `xxs` 只有展示类标签填，可点控件从 `xs` 起。 */
const HEIGHT_TIERS = KIT_SIZE_TIERS
const CLICKABLE_TIERS = HEIGHT_TIERS.filter((tier) => tier !== '3xs' && tier !== 'xxs')
const heightsOf = (prefix: string) =>
  CLICKABLE_TIERS.map((tier) => `${configValue(`--mptk-${prefix}-w-${tier}`)}×${configValue(`--mptk-${prefix}-h-${tier}`)}`).join(' / ')
const CONTROL_HEIGHTS = HEIGHT_TIERS.map((tier) => configValue(`--mptk-control-h-${tier}`)).join(' / ')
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
    title: '主题配置',
    path: 'pages/theme-config/index',
    summary: '总配置的默认值、站点怎么覆盖，以及控件不传尺寸时的默认档',
    bare: true,
    examples: [
      {
        id: 'settings',
        title: '',
        hint: '',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime', 'mp-taro-kit/ui/card', 'mp-taro-kit/ui/display/cell', 'mp-taro-kit/design'],
        renderNotes: '三张卡片各自用 CardHead 写标题（View 挂 mptk-card__title），列表是不带标题的 CellGroup，标题下的线由标题自己画；色值写在色条上，由自检与 tokens 对齐；双端实机未验证',
      },
      {
        id: 'config-file',
        title: '',
        hint: '',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '标题与说明都写在卡片自己的 title / subtitle 槽位上，示例块外层不再重复一遍；站点要改就覆盖同名变量：明色落 page、暗色落 .mptk-dark；演示站自带 demo/src/app-theme.scss，默认全部注释、沿用库默认值',
      },
      {
        id: 'theme-flow',
        title: '',
        hint: '',
        usage: '',
        imports: [
          'mp-taro-kit/styles/theme-light', 'mp-taro-kit/styles/theme-dark',
          'mp-taro-kit/styles/theme-auto', 'mp-taro-kit/styles/theme-runtime',
        ],
        renderNotes: '四种样式出口选一个引入；运行时切换走 setThemeMode 三态，主题开关在右侧设置面板；双端实机未验证',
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
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '八阶按 25% 宽 + padding-bottom 25% 排 2×4 正方形，整块下沿圆角与卡片一致；不写中文用途，名单从生成表读',
      },
      {
        id: 'hues',
        title: '色相四态',
        hint: '8 支色相 × 4 档：本色 / 悬停 / 按下 / 浅底；四档连成一条，档名只标第一排',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '一行一支色、四档连成一条用竖线分隔，只在整条两端留圆角；高度 12.5%；档名写第一排并绝对居中；不分组、不标基础色/语义色',
      },
      {
        id: 'ink',
        title: '文字色',
        hint: '四档文字色配真实场景文案：正文标题 / 说明副标题 / 辅助信息 / 占位禁用',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '四行真实文案直接展示 fg/fg-2/fg-3/fg-4 四档字色，右侧标用途与 token 来源（kit.config.mjs:130-133）；不再是四个看不出差别的方块',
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
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '七档真实控件对照；3xs/xxs 用 Tag 表示仅展示类，可点档用 Button，默认档标出；档位从 KIT_SIZE_TIERS 派生',
      },
      {
        id: 'font-line',
        title: '字号 / 行高',
        hint: '同一句话逐档样张，字号与行高成对取值；一排一个 Cell',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '档位从 KIT_FONT_TIERS 派生、不写死数值；display（96px 空态标题）不与正文档混排，已排除',
      },
      {
        id: 'space',
        title: '间距',
        hint: 'space-0..4 用可见色块间隔展示 4/8 倍数节奏',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '档位从 KIT_SPACE_TIERS 派生，色块高度吃 --mptk-space-*',
      },
      {
        id: 'radius',
        title: '圆角',
        hint: '同尺寸方块展示 none / xs..xl / pill',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: '档位从 KIT_RADIUS_TIERS 派生，方块自身 borderRadius 吃 --mptk-radius-*',
      },
      {
        id: 'motion',
        title: '动效节奏',
        hint: '四条全局时长：dur / dur-fast / dur-run / dur-breathe，一排一个 Cell',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-runtime'],
        renderNotes: 'CellGroup + Cell 一排一个；只读四条 base 组时长，不展开 ease 与浮层专属时长；层级/结构常量不在本页',
      },
    ],
  },
  {
    id: 'infra',
    title: '基础设施',
    path: 'pages/infra/index',
    summary: '安全区与跨副本状态',
    examples: [
      {
        id: 'safe-area',
        title: '安全区',
        hint: 'SafeArea',
        usage: '',
        imports: ['mp-taro-kit/ui/infra', 'mp-taro-kit/ui/infra/style'],
        renderNotes: '',
      },
      {
        id: 'use-store',
        title: '状态订阅',
        hint: 'useOverlayEntries / useNotices / useLoadingState：订阅全局单例',
        usage: '',
        imports: ['mp-taro-kit/ui/infra'],
        renderNotes: '',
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
        imports: ['mp-taro-kit/ui/display/icon', 'mp-taro-kit/ui/icon/all'],
        renderNotes: '',
      },
      {
        id: 'icon-size',
        title: '尺寸档',
        hint: 'size 取字号档 xs / sm / md / lg / xl / nav，取值就是 --mptk-font-*；不传则继承所在文字',
        usage: '<Icon name="common.base:home" size="lg" />',
        imports: ['mp-taro-kit/ui/display/icon', 'mp-taro-kit/ui/icon/all'],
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
        hint: `五档高度（${CONTROL_HEIGHTS}，默认 ${DEFAULT_HEIGHT}），总高逐像素等于刻度 token`,
        usage: '<Button size="xs|sm|md|lg|xl">按钮</Button>',
        imports: ['mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style'],
        renderNotes: '高度靠 height 定，不靠上下内边距；同档与 Tag / Switch / Segmented 等高',
      },
      {
        id: 'button-radius',
        title: '圆角',
        hint: '六档圆角：不传吃控件默认圆角，pill 是两端半圆',
        usage: '<Button radius="xs|sm|md|lg|xl|pill">按钮</Button>',
        imports: ['mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style'],
        renderNotes: 'pill 用 --mptk-radius-pill（999px），不是 50% —— 长方形上 50% 会变椭圆',
      },
      {
        id: 'button-variant',
        title: '底色形态',
        hint: '四档语义色 × 四种形态：solid 只有背景，soft 中间浅、边与字同色，outline 白底描边，ghost 无底无边',
        usage: '<Button type="primary|success|warning|danger" variant="solid|soft|outline|ghost">按钮</Button>',
        imports: ['mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style'],
        renderNotes: 'soft 的中间色取语义色自带的浅色阶（明 8% / 暗 12%），不在组件里算透明度',
      },
      {
        id: 'button-color',
        title: '品牌色',
        hint: 'color 传任意品牌色：四形态各自派生，浅色上自动压深字，深色上压白字',
        usage: '<Button color="#7c3aed" variant="soft">按钮</Button>',
        imports: ['mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style'],
        renderNotes: 'hex / rgb() 能完整派生 soft 的浅底；var() 与色名只覆盖边与字，浅底退回灰面',
      },
      {
        id: 'button-icon',
        title: '图标与纯图标',
        hint: '前置 / 后置图标，以及只给图标不给文字时的正方形按钮',
        usage: '<Button icon="common.base:xihuan">按钮</Button> <Button icon="common.base:xihuan" />',
        imports: ['mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style'],
        renderNotes: '没 children 只给 icon 就是纯图标钮，宽高同档锁成正方形，不另立组件',
      },
      {
        id: 'button-loading',
        title: '加载',
        hint: '有图标时圈顶替图标位；没图标时文字隐形、整枚转圈（定宽也一样，宽度不动）；显式 inline 才在文字前插圈',
        usage: '<Button onClick={async () => {...}}>按钮</Button> <Button loadingMode="inline" width={200}>按钮</Button>',
        imports: ['mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style'],
        renderNotes: 'onClick 返回 Promise 即自动 loading 并防连点；circle 模式文字隐形占位，按钮宽度一点不动',
      },
      {
        id: 'button-state',
        title: '状态与宽度',
        hint: '禁用、异步失败回调、整行撑满与固定宽',
        usage: '<Button disabled>禁用</Button> <Button block>整行</Button> <Button width={200}>定宽</Button>',
        imports: ['mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style'],
        renderNotes: '禁用只降透明度，不把品牌色涂灰；block 撑满父宽，width 给数字按 px',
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
        imports: ['mp-taro-kit/ui/form/switch', 'mp-taro-kit/ui/form/switch/style'],
        renderNotes: `根框总高恒等于 --mptk-control-h-*（${CONTROL_HEIGHTS}）；圆形轨道按微信原生 52:32 缩放，方形格子边长 = 内容盒 + 2 × 内边距、不吃圆形比例；双端实机未验证`,
      },
      {
        id: 'switch-basic',
        title: '开关',
        hint: '圆形 / 圆角方两种形状，两侧可放文字或图标',
        usage: '<Switch checked={on} onChange={(next) => setOn(next)} />',
        imports: ['mp-taro-kit/ui/form/switch', 'mp-taro-kit/ui/form/switch/style'],
        renderNotes: '圆形看滑块位移，方形看底色与滑块位置；两侧文字跟随所在区域的对比色；双端实机未验证',
      },
      {
        id: 'switch-icon',
        title: '图标',
        hint: 'offContent / onContent 放图标：方形一边一个、圆形塞进滑块里；后两个 keepColor，底色不随状态变',
        usage: '<Switch shape="block" keepColor offContent={<Icon name="common.base:qiansemoshi" />} onContent={<Icon name="common.base:shensemoshi" />} />',
        imports: ['mp-taro-kit/ui/form/switch', 'mp-taro-kit/ui/form/switch/style', 'mp-taro-kit/ui/display/icon'],
        renderNotes: '圆形形态的图标在滑块里，字号按轨道高比例走；keepColor 时轨道恒为主色、内衬不收缩，只有滑块位移表示状态；双端实机未验证',
      },
      {
        id: 'switch-state',
        title: '开关状态',
        hint: '禁用 / 光板开关转圈 / 带文字开关呼吸 / 失败不动',
        usage: '<Switch checked={on} onChange={(next) => save(next).then(() => setOn(next))} onFailed={rollback} />',
        imports: ['mp-taro-kit/ui/form/switch', 'mp-taro-kit/ui/form/switch/style'],
        renderNotes: '等待态看有没有内容位：光板圆开关滑块里转圈，带文字 / 图标的白滑块在灰白之间呼吸，轨道与文字不跟着闪',
      },
      {
        id: 'switch-colors',
        title: '颜色',
        hint: '默认绿；内置蓝 / 绿 / 橙 / 红；也可直接传色值',
        usage: '<Switch checked color="green" /> 或 <Switch checked color="#8b5cf6" />',
        imports: ['mp-taro-kit/ui/form/switch', 'mp-taro-kit/ui/form/switch/style'],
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
        imports: ['mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style'],
        renderNotes: '总高恒等于 --mptk-control-h-*，容器不叠加上下内边距；滑块上下各让 3px，段最小宽度取同档控件高度；双端实机未验证',
      },
      {
        id: 'segmented-basic',
        title: '段宽与形态',
        hint: 'width：fit 按内容、ratio 内容 + 剩余均摊、equal 严格等分；radius="pill" 是半圆',
        usage: '<Segmented items={items} value={value} width="equal" radius="pill" />',
        imports: ['mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style'],
        renderNotes: '底片宽度随 width 变：fit 按内容、ratio / equal 撑满；fit / ratio 用 createSelectorQuery 量段宽，equal 零测量；超出父宽时横滑',
      },
      {
        id: 'segmented-line',
        title: '频道切换',
        hint: 'indicator="line"：下划线指示器',
        usage: '<Segmented items={channels} value={channel} indicator="line" onChange={setChannel} />',
        imports: ['mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style'],
        renderNotes: '与滑动块共用同一档高度；下划线左右各缩一个间距档，双端实机未验证',
      },
      {
        id: 'segmented-state',
        title: '选择状态',
        hint: '等待后台时指示器底色呼吸，位置与文字不动，成功才切过去',
        usage: '<Segmented items={items} value={value} onChange={(next) => save(next).then(() => setValue(next))} />',
        imports: ['mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style'],
        renderNotes: '与 Switch 共用同一套异步切换状态机',
      },
      {
        id: 'segmented-colors',
        title: '颜色',
        hint: '默认绿；内置蓝 / 绿 / 橙 / 红；也可直接传色值',
        usage: '<Segmented items={items} value={value} color="green" /> 或 color="#8b5cf6"',
        imports: ['mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style'],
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
        usage: 'setToastConfig({ enableStacking }); showToast({ position })',
        imports: [
          'mp-taro-kit/ui/commands/toast',
          'mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style',
          'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style',
          'mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style',
        ],
        renderNotes: '与 Dialog 页同一套顶部配置写法；堆叠需连点几条才看得出折叠',
      },
      {
        id: 'toast-basic',
        title: '普通',
        hint: 'showToast：四个 tone 各弹一条',
        usage: 'void showToast({ title, description, tone })',
        imports: ['mp-taro-kit/ui/commands/toast', 'mp-taro-kit/ui/feedback/toast/style'],
        renderNotes: '各自计时、各自消失；位置与折叠形态由顶部配置统一控制',
      },
      {
        id: 'toast-other',
        title: '其他',
        hint: '关闭叉 / 操作按钮 / 双按钮',
        usage: 'void showToast({ closeButton: true, actions: [{ key, text, type, variant, icon, color }], actionSize: "xs", onAction })',
        imports: ['mp-taro-kit/ui/commands/toast'],
        renderNotes: 'onAction 按 key 分发；双按钮各自配外观与事件，横排、不含关闭叉',
      },
    ],
  },
  {
    id: 'feedback',
    title: '反馈',
    path: 'pages/feedback/index',
    summary: '反馈类声明式组件',
    examples: [
      {
        id: 'loading',
        title: '加载中',
        hint: 'Loading',
        usage: '',
        imports: ['mp-taro-kit/ui/feedback', 'mp-taro-kit/ui/feedback/style'],
        renderNotes: '',
      },
      {
        id: 'loader',
        title: '加载图标',
        hint: 'Loader 的 ring 圆环（默认）与 blocks 三块脉动、Spinner 的 chase 六点追逐，五档尺寸 xs~xl；切首页主题看明暗两套',
        usage: '<Loader variant="blocks" size="xl" />',
        imports: ['mp-taro-kit/ui/feedback', 'mp-taro-kit/ui/feedback/style'],
        renderNotes: '',
      },
    ],
  },
  {
    id: 'display',
    title: 'Cell 单元格',
    path: 'pages/display/index',
    summary: '单元格：容器形态、组级设置、单格内容与交互状态',
    bare: true,
    examples: [
      {
        id: 'cell-basic',
        section: '一 · 容器形态',
        title: '基础用法（通栏）',
        hint: 'CellGroup 默认左右通到底；组内最后一格自动不画分隔线',
        usage: '<CellGroup><Cell title="单元格" value="内容" /><Cell title="单元格" value="内容" label="描述信息" /></CellGroup>',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '独立列表就是通栏：上下线与标题线由 CellGroup 画，行间线由 Group 按顶层顺序插入；Skyline / WebView 双端实机未验证',
      },
      {
        id: 'cell-standalone',
        section: '一 · 容器形态',
        title: '独立列表',
        hint: '单独用 CellGroup 就是通栏；要卡片外观就把组作为 Card 的顶层块',
        usage: '<CellGroup><Cell title="单元格" value="内容" /><Cell title="单元格" value="内容" label="描述信息" /></CellGroup>',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: 'CellGroup 没有 inset / frame / border；卡片形态只由 Card 提供；双端实机未验证',
      },
      {
        id: 'cell-group-title',
        section: '一 · 容器形态',
        title: '分组标题',
        hint: 'CellGroup title 可给任意内容，多个分组叠放',
        usage: '<CellGroup title="分组 1"><Cell title="单元格" value="内容" /></CellGroup>',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '',
      },
      {
        id: 'cell-divider-tone',
        section: '二 · 组级外观设置',
        title: '分隔线颜色',
        hint: 'dividerTone 默认 soft 比外框浅一档；match 回到与外框同色',
        usage: '<CellGroup dividerTone="match">…</CellGroup>',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '枚举 prop 由 Group 派生修饰类，组件内部切变量，宿主不用写样式；双端实机未验证',
      },
      {
        id: 'cell-divider-inset',
        section: '二 · 组级外观设置',
        title: '行线内缩',
        hint: 'dividerInset 默认 true 与行文字对齐；false 让行间线通到底',
        usage: '<CellGroup dividerInset={false}>…</CellGroup>',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '行间线端点跟随 --mptk-block-inset，卡片内自动切到 card-spacing；双端实机未验证',
      },
      {
        id: 'cell-card-compare',
        section: '二 · 组级外观设置',
        title: '独立列表 / 卡片内列表',
        hint: '同样的 CellGroup：独立用是通栏，放进 Card 后行内缩切 12px、组级外框归零',
        usage: '<Card><CellGroup><Cell title="单元格" value="内容" /></CellGroup></Card>',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: 'card↔cell 零 React 耦合，组合只靠继承的通用块变量；双端实机未验证',
      },
      {
        id: 'cell-size',
        section: '三 · 单格内容与排布',
        title: '单元格大小',
        hint: 'size="large" 加大上下留白；默认 normal',
        usage: '<Cell title="单元格" value="内容" size="large" label="描述信息" />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '',
      },
      {
        id: 'cell-value-size',
        section: '三 · 单格内容与排布',
        title: '右侧值字号',
        hint: '默认 xs，与 label 同档；valueSize="sm" 回到与标题同档',
        usage: '<Cell title="单元格" value="内容" /><Cell title="单元格" value="内容" valueSize="sm" />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '右侧值是说明性文字，默认比标题小一档；字号只取 --mptk-font-xs / --mptk-font-sm 档位',
      },
      {
        id: 'cell-icon',
        section: '三 · 单格内容与排布',
        title: '展示图标',
        hint: 'icon 是内容位（ReactNode），图标类名由宿主给',
        usage: '<Cell title="单元格" icon={<Icon name="common.base:home" />} />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style', 'mp-taro-kit/ui/display/icon'],
        renderNotes: '图标样式由 Icon 组件出口带入，Cell 样式不含字体声明',
      },
      {
        id: 'cell-slot',
        section: '三 · 单格内容与排布',
        title: '使用插槽',
        hint: 'title / value(children) / icon / rightIcon / extra 全是 ReactNode',
        usage: '<Cell value="内容" title={<View>…<Badge count="标签" /></View>} isLink />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style', 'mp-taro-kit/ui/display'],
        renderNotes: 'value 给定时优先于 children；rightIcon 给定时不再渲染 isLink 箭头',
      },
      {
        id: 'cell-center',
        section: '三 · 单格内容与排布',
        title: '垂直对齐',
        hint: '默认垂直居中；center={false} 才切到顶部对齐，适合多行 label 时右侧贴首行',
        usage: '<Cell center={false} title="单元格" value="内容" label="描述信息" />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '对齐由 Cell 根的 align-items 统一驱动，图标位与箭头一起跟随；默认居中，只给居中 / 顶部两态',
      },
      {
        id: 'cell-link',
        section: '三 · 单格内容与排布',
        title: '展示箭头',
        hint: 'isLink 纯视觉；arrowDirection 支持 right / left / up / down',
        usage: '<Cell title="单元格" isLink arrowDirection="down" />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '箭头由两条边框 + transform: rotate 画出，不依赖图标包；Skyline 下 rotate 待实机验证',
      },
      {
        id: 'cell-navigate',
        section: '四 · 交互与状态',
        title: '点击跳转',
        hint: '替代 Vant 的 url / link-type：路由能力经 onClick 由宿主注入',
        usage: '<Cell title="单元格" isLink onClick={() => Taro.navigateTo({ url: "/pages/actions/index" })} />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '本库不 import Taro；跳转、返回等行为全部由宿主回调决定',
      },
      {
        id: 'cell-state',
        section: '四 · 交互与状态',
        title: '点击态与禁用',
        hint: 'onClick 派生按压反馈（不暴露 clickable）；disabled 短路回调',
        usage: '<Cell title="单元格" isLink onClick={handleClick} /><Cell title="禁用" disabled onClick={handleClick} />',
        imports: ['mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '按压反馈用 Taro View 的 hoverClass，两端都有；双端实机未验证',
      },
      {
        id: 'cell-with-card',
        section: '五 · 与 Card 组合',
        title: '装进 Card',
        hint: '把 CellGroup 作为 Card 的顶层块，零形态参数；块间线由 Card 画，组级外框继承变量归零',
        usage: '<Card><CellGroup><Cell title="单元格" value="内容" /></CellGroup></Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style', 'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style'],
        renderNotes: '组合归引用方（Cell 页）展示；Card 页不列举 Cell。卡片内行内缩取 --mptk-block-inset，组级外框取 --mptk-block-edge-w，消费方不传参；双端实机未验证',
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
        title: '徽标',
        hint: 'Badge',
        usage: '',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: '',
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
        title: '标签',
        hint: 'Tag',
        usage: '',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: '',
      },
      {
        id: 'tag-matrix',
        title: '全部型号',
        hint: '五行五色 × 四列四档（xxs 16 / xs 24 / sm 32 / md 40），一屏看全',
        usage: '',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: '尺寸与颜色交叉铺开；同名档与控件等高，xxs 只对标签开放',
      },
      {
        id: 'tag-type',
        title: '类型',
        hint: 'type 走语义色：default / primary / success / warning / danger',
        usage: '',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: '',
      },
      {
        id: 'tag-variant',
        title: '底色形态',
        hint: 'solid 实心 / soft 浅底加同色描边（边深底浅）/ outline 白底加描边',
        usage: '<Tag variant="soft">浅底</Tag> <Tag variant="outline">描边</Tag>',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: 'soft 的底取语义色自带的浅色档（明 8% / 暗 12%），边与字仍是语义色本身',
      },
      {
        id: 'tag-radius',
        title: '圆角',
        hint: 'xs（默认）/ sm / md / lg / xl / pill；mark 为单侧半圆',
        usage: '<Tag radius="pill">胶囊</Tag> <Tag mark>标记</Tag>',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: '圆角档与全库同名同值；mark 接管四角，左直角右半圆',
      },
      {
        id: 'tag-icon',
        title: '图标',
        hint: 'icon 前置 / iconAfter 后置 / 只给图标即纯图标标签，宽高锁成同档高度、必然正方形',
        usage: '<Tag icon="common.base:xihuan">喜欢</Tag> <Tag icon="common.base:xihuan" />',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style', 'mp-taro-kit/ui/icon/style'],
        renderNotes: '纯图标不给宽度：宽度锁成档位高度，flex: none 挡住父容器拉伸',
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
        title: '分割线',
        hint: 'Divider',
        usage: '',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: '',
      },
      {
        id: 'divider-content',
        title: '带文字',
        hint: 'contentPosition 控制文字位置：left / center / right',
        usage: '',
        imports: ['mp-taro-kit/ui/display', 'mp-taro-kit/ui/display/style'],
        renderNotes: '',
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
        hint: 'NavBar：状态栏高度与胶囊几何由调用方注入',
        usage: '',
        imports: ['mp-taro-kit/ui/navigation', 'mp-taro-kit/ui/navigation/style'],
        renderNotes: '',
      },
      {
        id: 'drawer',
        title: '抽屉',
        hint: 'Drawer',
        usage: '',
        imports: ['mp-taro-kit/ui/navigation', 'mp-taro-kit/ui/navigation/style'],
        renderNotes: '',
      },
      {
        id: 'dropdown',
        title: '下拉菜单',
        hint: 'Dropdown',
        usage: '',
        imports: ['mp-taro-kit/ui/navigation', 'mp-taro-kit/ui/navigation/style'],
        renderNotes: '',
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
          'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style',
          'mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style',
          'mp-taro-kit/ui/layout/floating-action', 'mp-taro-kit/ui/layout/floating-action/style',
          'mp-taro-kit/ui/icon/style',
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
        imports: ['mp-taro-kit/ui/layout', 'mp-taro-kit/ui/layout/style'],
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
          'mp-taro-kit/ui/layout', 'mp-taro-kit/ui/layout/style',
          'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style',
          'mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style',
        ],
        renderNotes: '圆角档切 --mptk-c-popup-radius；遮罩走 Overlay 的 tone + opacity',
      },
      {
        id: 'positions',
        title: '位置档',
        hint: '垂直两行按钮切 position，圆角与遮罩跟随顶部配置',
        usage: '<Popup position="left">…</Popup>',
        imports: [
          'mp-taro-kit/ui/layout', 'mp-taro-kit/ui/layout/style',
          'mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style',
        ],
        renderNotes: '按钮放 value 位、走 xs 档；上下通栏、左右全高',
      },
      {
        id: 'close-position',
        title: '关闭按钮位置',
        hint: '点列表项带出各面板的关闭按钮位置',
        usage: '<Popup closeable closePosition="top-left">…</Popup>',
        imports: [
          'mp-taro-kit/ui/layout', 'mp-taro-kit/ui/layout/style',
          'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style',
        ],
        renderNotes: '底部四档、中部五档；左右 / 上档忽略此设置',
      },
      {
        id: 'image-popup',
        title: '图片弹窗',
        hint: '传图片和按钮即成的弹窗：单图直出、多图翻页，图片按自身比例自适应',
        usage: '<ImagePopup open slides={[{ src, width: 320, actions: [{ text, onClick }, { src, height: 36 }] }]} closeable closePosition="below-center" onClose={close} />',
        imports: [
          'mp-taro-kit/ui/layout', 'mp-taro-kit/ui/layout/style',
          'mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style',
          'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style',
        ],
        renderNotes: '多图走 Swiper；按钮用现成 Button，遮罩跟随顶部配置',
      },
      {
        id: 'content-popup',
        title: '内容弹窗',
        hint: '文字头与外伸徽标各档点按钮体验，详细契约见 API 文档',
        usage: '<ContentPopup headerBackground={{ from, to? }} headerIcon={{ kind: "icon", name }} headerImage={{ src }} badge={{ content, tone, border, offset }} actions={[…]} />',
        imports: [
          'mp-taro-kit/ui/layout/content-popup', 'mp-taro-kit/ui/layout/content-popup/style',
          'mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style',
          'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style',
        ],
        renderNotes: '外伸徽标走绝对定位 + transform，渐变随主题反色',
      },
    ],
  },
  {
    id: 'dialog',
    title: '对话框',
    path: 'pages/dialog/index',
    summary: 'alert / confirm 共用一套 ContentPopup 视觉，顶部配置统一控制下方演示',
    examples: [
      {
        id: 'config',
        title: '配置',
        hint: '宽度（750 口径）与头部四档统一控制下方各形态演示',
        usage: 'confirm("说明", { width: "640rpx", badge, headerImage })',
        imports: [
          'mp-taro-kit/ui/commands/dialog',
          'mp-taro-kit/ui/actions', 'mp-taro-kit/ui/actions/style',
          'mp-taro-kit/ui/display/cell', 'mp-taro-kit/ui/display/cell/style',
          'mp-taro-kit/ui/form/segmented', 'mp-taro-kit/ui/form/segmented/style',
        ],
        renderNotes: '标题与说明默认进 body；顶部配置与 Popup 页同写法，只驱动本页弹窗',
      },
      {
        id: 'alert',
        title: '提示 alert',
        hint: 'alert：解析即关，不返回用户选择',
        usage: 'void alert("说明", { title, confirmText })',
        imports: ['mp-taro-kit/ui/commands/dialog', 'mp-taro-kit/ui/actions'],
        renderNotes: '默认无关闭叉、点遮罩不关；关闭开关不进演示配置，见文档',
      },
      {
        id: 'confirm',
        title: '确认 confirm',
        hint: 'confirm：确定 resolve true，取消或点遮罩 resolve false',
        usage: 'void confirm("说明", { title }).then((ok) => …)',
        imports: ['mp-taro-kit/ui/commands/dialog', 'mp-taro-kit/ui/actions'],
        renderNotes: '默认放行取消按钮，其它控件在忙碌期屏蔽',
      },
      {
        id: 'custom-actions',
        title: '自定义按钮',
        hint: '按钮文字、颜色与 key 可配，lockExceptions 按 key 放行',
        usage: 'confirm("说明", { actions: [{ key, text, color }], onAction })',
        imports: ['mp-taro-kit/ui/commands/dialog', 'mp-taro-kit/ui/actions'],
        renderNotes: '稍后按钮直接关闭，立即执行返回 true 出栈',
      },
      {
        id: 'busy',
        title: '异步闸门',
        hint: '异步 / 异步屏蔽 / 异步例外：转圈期默认放行取消，可清空例外全锁，或只留一个按钮可点',
        usage: 'confirm("说明", { onConfirm, lockExceptions: [], actions, onAction })',
        imports: ['mp-taro-kit/ui/commands/dialog', 'mp-taro-kit/ui/actions'],
        renderNotes: '异步：失败保持打开可重试；屏蔽：开叉与遮罩也点不动；例外：只放行「仍可点」；未真机验证',
      },
    ],
  },
  {
    id: 'runtime',
    title: '运行时底座',
    path: 'pages/runtime/index',
    summary: '运行时底座：平台底座、本地存储、状态底座、全局 Loading、主题设置',
    examples: [
      {
        id: 'platform-base',
        title: '平台底座',
        hint: '',
        usage: '',
        imports: [],
        renderNotes: 'CellGroup 键值行：开发框架',
      },
      {
        id: 'storage',
        title: '本地存储',
        hint: '定义与使用',
        usage: "createStorage({ namespace: 'order' }) / set / get / getSync",
        imports: ['mp-taro-kit/storage'],
        renderNotes: '与状态底座同款：CellGroup 键值行，讲初始化、写入、读取、结果四态、命名空间',
      },
      {
        id: 'state-base',
        title: '状态底座',
        hint: '定义与使用',
        usage: "defineKitStore(initializer, { id: '业务id' }) / useKitStore(store, selector?)",
        imports: ['mp-taro-kit/store/react'],
        renderNotes: '一张卡里接两段标题：包介绍与定义/使用，CellGroup 键值行',
      },
      {
        id: 'cap-loading',
        title: '全局 Loading',
        hint: '多处同时显示时计数累加，各关各的不会互相清掉',
        usage: 'showLoading() / hideLoading(句柄)',
        imports: ['mp-taro-kit/ui/commands'],
        renderNotes: 'CellGroup 键值行讲计数机制与显示/关闭用法',
      },
      {
        id: 'cap-theme',
        title: '主题设置',
        hint: '',
        usage: "setThemeMode('light' | 'dark' | 'auto')",
        imports: ['mp-taro-kit/runtime'],
        renderNotes: 'CellGroup 键值行：设置与默认值',
      },
    ],
  },
  {
    id: 'foundation',
    title: '基础能力',
    path: 'pages/foundation/index',
    summary: '三域合并：换肤、工具与平台注入',
    examples: [
      {
        id: 'tokens',
        title: '样式变量换肤',
        hint: 'styles/theme-* 三选一：固定明 / 固定暗 / 跟随系统',
        usage: '',
        imports: ['mp-taro-kit/styles/theme-auto', 'mp-taro-kit/design'],
        renderNotes: '',
      },
      {
        id: 'core-configure',
        title: '平台能力注入',
        hint: 'core.configure(faces)',
        usage: '',
        imports: ['mp-taro-kit/core'],
        renderNotes: '',
      },
      {
        id: 'utils',
        title: '通用工具',
        hint: 'date / string / number / path / i18n',
        usage: '',
        imports: ['mp-taro-kit/utils'],
        renderNotes: '',
      },
    ],
  },
  {
    id: 'request',
    title: '网络请求',
    path: 'pages/request/index',
    summary: '一站点一实例：token 自动注入、失效重取重发、有序 hook、业务短路',
    examples: [
      {
        id: 'http-global',
        title: '全局配置',
        hint: 'configure(faces, { timeout, debug, headers })',
        usage: '',
        imports: ['mp-taro-kit/core'],
        renderNotes: '说明对外出口、底层与全局可配参数',
      },
      {
        id: 'http-basic',
        title: '请求使用',
        hint: 'createHttp({ baseURL }) → get/post；params 序列化、header 大小写归一',
        usage: '',
        imports: ['mp-taro-kit/core/http'],
        renderNotes: '说明 createHttp 的参数与结果字段',
      },
      {
        id: 'http-auth',
        title: 'token 失效自动重发',
        hint: 'ensureAuth 返回 header map；isExpired 判定；single-flight + 重发一次',
        usage: '',
        imports: ['mp-taro-kit/core/http'],
        renderNotes: '说明 token 配置与失效自动重发',
      },
      {
        id: 'http-hooks',
        title: '有序 hook 与短路',
        hint: 'hook 返回 true 继续、false 短路；ctx.data 可改；onComplete 收尾',
        usage: '',
        imports: ['mp-taro-kit/core/http'],
        renderNotes: '说明 hook 的执行顺序与短路写法',
      },
    ],
  },
  {
    id: 'weapp',
    title: '微信能力',
    path: 'pages/weapp/index',
    summary: '一个入口转发微信 API：只判断调用有没有抛错，业务结果一律看 data',
    examples: [
      {
        id: 'weapp-call',
        title: 'weapp.call 异步方法',
        hint: 'weapp.call<T>(name, ...args) → { success, data } | { success: false, error }',
        usage: 'const r = await weapp.call<{ code: string }>(\'login\')',
        imports: ['mp-taro-kit/core/weapp'],
        renderNotes: '说明两个入口的返回形状与 success 语义',
      },
      {
        id: 'weapp-sync',
        title: 'weapp.callSync 同步方法',
        hint: '只用于 *Sync 方法；命中 Promise 按开发者错误抛出',
        usage: 'const r = weapp.callSync<string>(\'getStorageSync\', \'token\')',
        imports: ['mp-taro-kit/core/weapp'],
        renderNotes: '说明同步入口的边界与误用后果',
      },
      {
        id: 'weapp-resolve-fail',
        title: 'resolve 但业务失败',
        hint: 'showModal 取消、订阅拒绝、getSetting 未授权都正常 resolve',
        usage: 'if (r.success && !r.data.confirm) 用户点了取消',
        imports: ['mp-taro-kit/core/weapp'],
        renderNotes: '说明 success 只代表调用层，业务结果看 data',
      },
      {
        id: 'weapp-scope',
        title: '与 core/request 的分工',
        hint: 'HTTP 走 request 看 success / statusCode，不走 weapp',
        usage: 'const res = await post(\'/api\', { data })',
        imports: ['mp-taro-kit/core'],
        renderNotes: '说明两套结果对象的边界',
      },
    ],
  },
  {
    id: 'router',
    title: '路由操作',
    path: 'pages/router/index',
    summary: '查重回栈、参数信道、守卫与业务方法扩展',
    examples: [
      {
        id: 'router-core',
        title: '跳转与返回',
        hint: 'to / replace / reLaunch / switchTab / back，返回 Promise<boolean>',
        usage: 'await router.to("/pages/order/detail", { id: "42" })',
        imports: ['mp-taro-kit/core/router'],
        renderNotes: '说明五法语义、force 只跳过查重、skipBefore 只跳过守卫',
      },
      {
        id: 'router-stack',
        title: '页面栈治理',
        hint: '查重回栈、参数信道、栈深与快照',
        usage: 'router.consumeParams() / router.depth() / router.stack()',
        imports: ['mp-taro-kit/core/router'],
        renderNotes: '说明回栈更参在 onShow 消费，参数不会串到同路径新实例',
      },
      {
        id: 'router-before',
        title: '前后置守卫',
        hint: '前置守卫串行，可取消或改跳；后置守卫不可回滚',
        usage: 'router.beforeEach(async ({ to }) => loggedIn() || "pages/login/index")',
        imports: ['mp-taro-kit/core/router'],
        renderNotes: '说明守卫期间持锁、系统返回与侧滑不覆盖',
      },
      {
        id: 'router-extend',
        title: '业务方法扩展',
        hint: 'declare module 扩展业务方法，调用方仍用 router.xxx',
        usage: 'router.extend({ toOrderDetail: (id) => router.to("/pages/order/detail", { id }) })',
        imports: ['mp-taro-kit/core/router'],
        renderNotes: '说明扩展名不得覆盖核心方法，注册与初始化放同一处',
      },
    ],
  },
  {
    id: 'commands',
    title: '命令式 API',
    path: 'pages/commands/index',
    summary: '无需 JSX 的调用，返回 Promise',
    examples: [
      {
        id: 'loading-command',
        title: '加载句柄',
        hint: 'showLoading / hideLoading',
        usage: '',
        imports: ['mp-taro-kit/ui/commands/loading'],
        renderNotes: '',
      },
    ],
  },
  {
    id: 'card',
    title: 'Card 卡片',
    path: 'pages/card/index',
    summary: '卡片：容器形态、外观设置、开放槽位与交互状态',
    examples: [
      {
        id: 'card-basic',
        section: '一 · 容器形态',
        title: '基础用法（纯壳）',
        hint: '什么都不传就是一块圆角卡片；圆角取 --mptk-card-radius 容器级默认档',
        usage: '<Card>卡片内容</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: '槽位不给就不产生节点；双端实机未验证',
      },
      {
        id: 'card-variant',
        section: '一 · 容器形态',
        title: '形态：面与边的四种组合',
        hint: 'variant 一轴切四种形态：surface 面 + 边（默认）/ filled 只有面 / outline 只有边 / plain 都没有',
        usage: '<Card variant="filled">…</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: 'filled 只把四边 border-width 归零、底色与圆角仍在；outline 底透给页面、边仍画；plain 仅留分区间距；双端实机未验证',
      },
      {
        id: 'card-radius',
        section: '一 · 容器形态',
        title: '圆角枚举',
        hint: 'radius 取 none / xs / sm / md / lg / xl，不给走默认档；宿主不查变量名单',
        usage: '<Card radius="xl">…</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: '六档只换 --mptk-card-radius 指向的档位，值仍只在配置层写一次；none 给通栏 / 直角场景；双端实机未验证',
      },
      {
        id: 'card-size',
        section: '一 · 容器形态',
        title: '内容密度',
        hint: 'size 取 sm / md / lg，只换分区间距，不动字号与圆角',
        usage: '<Card size="lg">…</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: '三档映射到 --mptk-space-2 / -3 / -4；双端实机未验证',
      },
      {
        id: 'card-color',
        section: '二 · 外观设置',
        title: '卡片颜色',
        hint: 'color 可传内置色名，也可传任意 CSS 色值；有面时染底，只有边时染线',
        usage: '<Card color="blue">…</Card> / <Card variant="outline" color="purple">…</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: '内置色走类名切 --mptk-<name>-soft / 实色，自定义色值走内联 backgroundColor 或 borderColor；plain 没有面无边，色值不参与；双端实机未验证',
      },
      {
        id: 'card-divider',
        section: '二 · 外观设置',
        title: '分区分隔线',
        hint: 'footerDivider 跟随有没有 footer：有就默认画，传 false 关掉；线只画在块边框上，不改变间距',
        usage: '<Card footer={…} footerDivider={false}><CardHead>…</CardHead>主体</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: '标题与底部的线都只切各自节点的 border，不产生间距；留白由各块自己的四向内边距给；双端实机未验证',
      },
      {
        id: 'card-slots',
        section: '三 · 槽位与状态',
        title: '开放槽位',
        hint: 'cover / footer 走 Card 槽位；标题走 CardHead，标题内容由宿主写 View 挂类名',
        usage: '<Card cover={…} footer={…}><CardHead><View className="mptk-card__title">标题</View></CardHead>主体</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: '封面与底部由 Card 提供；标题不设 props，宿主写 View 挂 mptk-card__title / __subtitle 取字号档；footer 默认带分隔线；双端实机未验证',
      },
      {
        id: 'card-head',
        section: '三 · 槽位与状态',
        title: '卡片内多段标题',
        hint: 'Card 是唯一外框，CardHead 起一段；标题写 View 挂 mptk-card__title / __subtitle，图标随便塞',
        usage:
          '<Card><CardHead><View className="mptk-card__title">标题</View></CardHead>内容<CardHead>…</CardHead>内容</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes:
          '标题四向留白自持，与有没有线无关；相邻标题的接缝由上方标题的下线画，恰好一条；标题 View 的字号/颜色取 --mptk-font-lg / --mptk-font-xs；双端实机未验证',
      },
      {
        id: 'card-state',
        section: '三 · 槽位与状态',
        title: '交互与等待态',
        hint: 'onClick 派生按压态；disabled 短路；loading 可配 loadingContent',
        usage: '<Card onClick={…} disabled={…} loading loadingContent={…}>…</Card>',
        imports: ['mp-taro-kit/ui/card', 'mp-taro-kit/ui/card/style'],
        renderNotes: '本库不自带骨架屏，等待态内容由宿主注入；跳转能力不进库；双端实机未验证',
      },
    ],
  },
]

// 菜单真源：首组是基础规范（Foundations），中间七组对齐 Vant Weapp 的公共分类 + 本库的浮层与弹出，
// 后两组收纳本库独有的非 UI 能力。顺序固定：新增组件只把 planned 翻成 ready，不插队、不重排。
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
      { id: 'button', label: 'Button 按钮', status: 'ready', pageId: 'actions' },
      { id: 'cell', label: 'Cell 单元格', status: 'ready', pageId: 'display' },
      { id: 'config-provider', label: 'ConfigProvider 全局配置', status: 'ready', pageId: 'foundation' },
      { id: 'icon', label: 'Icon 图标', status: 'ready', pageId: 'icon' },
      { id: 'image', label: 'Image 图片', status: 'planned' },
      { id: 'layout', label: 'FloatingAction 浮动按钮', status: 'ready', pageId: 'layout' },
      { id: 'overlay', label: 'Overlay 遮罩', status: 'ready', pageId: 'overlay' },
      { id: 'space', label: 'Space 间距', status: 'planned' },
      { id: 'style', label: 'Style 内置样式', status: 'ready', pageId: 'foundation' },
      { id: 'safe-area', label: '安全区与全局状态', status: 'ready', pageId: 'infra' },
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
      { id: 'loader', label: 'Loader 加载图标', status: 'ready', pageId: 'feedback' },
    ],
  },
  {
    id: 'floating',
    title: '浮层与弹出',
    entries: [
      // 一 · 通用容器：内容是消费方塞的，库只管浮起来与关闭
      { id: 'popup', label: 'Popup 弹出层', status: 'ready', pageId: 'popup' },
      // 二 · 确认对话：问用户一个二选一（命令式版本仍在「命令式 API」组）
      { id: 'dialog', label: 'Dialog 弹出框', status: 'ready', pageId: 'dialog' },
      // 三 · 操作面板：给一组候选挑一个
      { id: 'action-sheet', label: 'ActionSheet 动作面板', status: 'planned' },
      { id: 'dropdown-menu', label: 'DropdownMenu 下拉菜单', status: 'ready', pageId: 'navigation' },
      // 四 · 轻提示：只告知，不用回应（命令式版本仍在「命令式 API」组）
      { id: 'toast', label: 'Toast 轻提示', status: 'ready', pageId: 'toast' },
      { id: 'loading', label: 'Loading 加载', status: 'ready', pageId: 'feedback' },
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
    title: '导航组件',
    entries: [
      { id: 'action-bar', label: 'ActionBar 动作栏', status: 'planned' },
      { id: 'back-top', label: 'BackTop 回到顶部', status: 'planned' },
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
      { id: 'http', label: '网络请求', status: 'ready', pageId: 'request' },
      { id: 'router', label: '路由操作', status: 'ready', pageId: 'router' },
      { id: 'wechat', label: '微信能力', status: 'ready', pageId: 'weapp' },
      { id: 'utils', label: '常用函数', status: 'ready', pageId: 'foundation' },
    ],
  },
  {
    id: 'commands',
    title: '命令式 API',
    entries: [
      { id: 'command-loading', label: '加载句柄', status: 'ready', pageId: 'commands' },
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

/** 打开后的页面标题只认首页菜单文字；同一页多个入口无从判断时用 X 标出待调整。 */
export function pageTitleOf(pageId: string): string {
  const entries = menu
    .flatMap((group) => group.entries)
    .filter((item) => item.status === 'ready' && item.pageId === pageId)
  return entries.length === 1 ? entries[0]?.label ?? 'X' : 'X'
}

export const appPages: string[] = ['pages/index/index', ...pages.map((page) => page.path)]
