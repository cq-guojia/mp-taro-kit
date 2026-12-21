/**
 * 业务行为（behaviors）：一处注册、宿主按需调度。
 *
 * 公开出口 `mp-taro-kit/behaviors` 只出类型：注册统一走 `createKitApp` 的 `kitPage.behaviors`
 * 一个选项，按对象形状区分单套（一套配置）与多套（分组字典）；多套的默认调度清单写在
 * `kitPage.behaviorsDefault`。
 *
 * 页面由 `<KitPage>` 自动驱动，页面不写任何生命周期 hook 也会执行默认行为；页面 / 组件
 * 在 `usePageLifecycle` / `useComponentLifecycle` 的 `behaviors` 选项里：
 * - 不写：走默认（单套执行单套；多套按 `behaviorsDefault`）；
 * - `null`：显式跳过全部行为；
 * - 数组：完整调度（按数组顺序执行，替换默认）；
 * - 对象：只覆盖默认调度里各组的参数（浅合并，不改组与顺序）。
 *
 * 方法随 hook 返回值交给调用方：单套平铺 `behaviors.<方法>()`，多套 `behaviors.<分组>.<方法>()`。
 * 不再注入到 `this`，行为方法与宿主实例没有隐式关联。
 *
 * 消费方用 `declare module 'mp-taro-kit/behaviors'` 扩展 `KitBehaviorsMap`（多套分组与参数）
 * 或 `KitBehaviorMethods`（单套方法），即可让 hook 返回值有类型。
 * 扩展目标必须声明在本模块里：只有本模块自己的声明能被 `declare module` 合并。
 */

/** 行为作用域：默认 `both`，页面与组件都生效。 */
export type KitBehaviorScope = 'page' | 'component' | 'both'

/** 生命周期相位；`on*` 在宿主回调前，`after*` 在宿主回调后。 */
export type KitBehaviorPhase = 'load' | 'ready' | 'show' | 'hide' | 'unload'

/** 行为钩子的页面上下文：`route` 是 `onLoad` 时固定的本页路由快照，`params` 是完整路由参数快照。 */
export interface KitBehaviorPageContext {
  readonly route: string
  readonly params: Readonly<Record<string, unknown>>
}

/**
 * 行为生命周期钩子的返回值：
 * - 不写（void）= 继续；
 * - `false` = 停止该宿主后续钩子与相位；
 * - `Partial<Record<string, unknown>>`（plain object）= 仅 load 相位生效，作为 params 补丁合并进本页最终快照。
 * 已兑现的相位门照常兑现，等门的子组件不会悬挂。
 */
// biome-ignore lint/suspicious/noConfusingVoidType: 钩子允许不写 return（void 表示继续）
export type KitBehaviorHookResult = boolean | void | Partial<Record<string, unknown>>

/**
 * 行为生命周期钩子。第一个参数是固定快照 `{ route, params }`，所有相位都拿得到；
 * 第二个参数是宿主为该分组传的选择参数，每个相位重新读取，单套 / 默认未传时为 `undefined`。
 * 钩子不绑定宿主，需要宿主数据请用参数传入。
 */
export interface KitBehaviorHooks<TParams = unknown> {
  onLoad?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  onReady?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  onShow?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  onHide?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  onUnload?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  afterLoad?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  afterReady?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  afterShow?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  afterHide?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
  afterUnload?(context: KitBehaviorPageContext, params: TParams): KitBehaviorHookResult | Promise<KitBehaviorHookResult>
}

/**
 * 方法表：随 hook 返回值交给调用方，调用时 `this` 不是宿主。
 * 参数用 `never[]` 收口，任何函数签名都能赋进来；写实现时请显式标注参数类型。
 */
export type KitBehaviorMethodTable = Record<string, (...args: never[]) => unknown>

/** 一套行为的配置：生命周期钩子 + 作用域 + 交给宿主的方法。 */
export interface KitBehaviorConfig<TParams = unknown> extends KitBehaviorHooks<TParams> {
  /** 只给页面用写 `'page'`，只给组件用写 `'component'`；不写即 `'both'`。 */
  scope?: KitBehaviorScope
  /** 方法表；多套挂在 `behaviors.<分组>.<方法>()`，单套挂在 `behaviors.<方法>()`。 */
  methods?: KitBehaviorMethodTable
}

/**
 * 单套方法表（扩展目标）：`createKitApp` 里 `behaviors` 写成一套配置时，
 * hook 返回的 `behaviors` 直接具备这些方法。
 */
// biome-ignore lint/suspicious/noEmptyInterface: 消费方用 declare module 往里补方法，库内必须保持空
export interface KitBehaviorMethods {}

/**
 * 多套分组表（扩展目标）：键是分组名，值是 `{ params?: 参数类型; methods?: 方法表类型 }`。
 * 宿主用数组调度分组、用对象覆盖默认调度里各组的参数，方法挂在 `behaviors.<分组>.<方法>()`。
 */
// biome-ignore lint/suspicious/noEmptyInterface: 消费方用 declare module 往里补分组，库内必须保持空
export interface KitBehaviorsMap {}

type ParamsOf<TEntry> = TEntry extends { params?: infer P } ? P : undefined

type MethodsOf<TEntry> = TEntry extends { methods?: infer M } ? M : unknown

/** `createKitApp` 的多套注册表：键受 `KitBehaviorsMap` 约束，钩子参数按对应分组的 `params` 约束。 */
export type KitBehaviorsConfig = {
  [K in keyof KitBehaviorsMap]?: KitBehaviorConfig<ParamsOf<KitBehaviorsMap[K]>>
}

/**
 * `createKitApp` 的 `behaviors` 选项：一个键、两种形状。
 * - 一套配置：含 `scope` / `methods` / 任一 `on*` / `after*` 键 → 单套，所有页面与组件默认执行，
 *   宿主不写选择字段，方法平铺成 `behaviors.<方法>()`。
 * - 分组字典：键是分组名、值是配置 → 多套，页面 / 组件用调度数组选择分组并传参，
 *   不写调度时走 `kitPage.behaviorsDefault`；方法挂成 `behaviors.<分组>.<方法>()`。
 * 判别靠键名：出现保留键就按单套，否则按分组字典。所以多套的分组名不能叫
 * `scope` / `methods` / 十个钩子名——撞了会被判成单套，运行期当场报错。
 */
export type KitBehaviorsOption = KitBehaviorConfig | KitBehaviorsConfig

/** 调度项：只写组名字符串，或 `[组名, 参数?]` 元组；顺序即执行顺序。 */
export type KitBehaviorScheduleEntry = string | readonly [group: string, params?: unknown]

/** 调度清单：`behaviorsDefault` 与页面调度数组共用同一形状，可混写字符串与元组。 */
export type KitBehaviorSchedule = readonly KitBehaviorScheduleEntry[]

/**
 * 宿主的多套选择字段：
 * - 不写：按默认（单套执行单套；多套走 `behaviorsDefault`）；
 * - `null`：显式跳过全部行为；
 * - 调度数组：按数组顺序执行，完整替换默认调度；
 * - 对象：只覆盖默认调度里各组的参数，浅合并，不改组与顺序。
 */
export type KitBehaviorSelection =
  | null
  | KitBehaviorSchedule
  | { [K in keyof KitBehaviorsMap]?: ParamsOf<KitBehaviorsMap[K]> }

/** 多套注入到返回值的命名空间类型：`behaviors.<分组>` 上就是该分组的方法表。 */
export type KitBehaviorGroups = {
  [K in keyof KitBehaviorsMap]: MethodsOf<KitBehaviorsMap[K]>
}

/**
 * hook 返回的 `behaviors`：单套是方法表本身，多套是「分组名 → 方法表」。
 * 两种形状合并声明，运行时只会出现其中一种。
 */
export type KitBehaviorHandles = KitBehaviorMethods & KitBehaviorGroups
