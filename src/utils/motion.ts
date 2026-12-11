/**
 * 进出场时长默认值（毫秒），与 kit.config.mjs 的 --mptk-c-motion-duration 同数值。
 * 配置是带单位的 CSS 时长（300ms），这里是 setTimeout 用的数字；两处要同步改，tests/layout.test.mjs 断言数值一致。
 */
export const MOTION_DURATION = 300
