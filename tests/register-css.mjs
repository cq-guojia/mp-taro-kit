import { registerHooks } from 'node:module'
import { load, resolve } from './css-loader.mjs'

// 同步钩子不额外起 loader worker 线程；与其他测试文件的 registerHooks 按注册链叠加。
registerHooks({ resolve, load })
