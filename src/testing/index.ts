/**
 * 测试辅助唯一出口：只暴露整包复位，不导出各域 reset 碎片。
 * 碎片化导出会让人拼出"半套复位"，留下跨用例脏状态；业务代码禁止引用本入口。
 */
export { resetKitForTests } from './reset.js'
