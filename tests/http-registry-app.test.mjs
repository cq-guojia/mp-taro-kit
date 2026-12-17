/**
 * createKitApp 顶层 http 选项的运行时自检：用最小 Taro / React 桩驱动真实装配，
 * 验证独立指纹的四种行为——同配置不重建、主题等无关配置变化不重建、
 * http 变化整体重建、不传 http 不碰注册表。桩只满足装配期调用，不渲染子树。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const taroStub = `
const noop = () => {}
export const useDidShow = noop
export const useDidHide = noop
export const useLoad = noop
export const useReady = noop
export const useUnload = noop
export const useShareAppMessage = noop
export default {
  getWindowInfo: () => ({ statusBarHeight: 20, screenHeight: 800, safeArea: { bottom: 780 } }),
  getMenuButtonBoundingClientRect: () => ({ top: 30, height: 32 }),
  getAppBaseInfo: () => ({ theme: 'light' }),
  getApp: () => undefined,
  onThemeChange: noop,
  offThemeChange: noop,
  setBackgroundColor: noop,
  createSelectorQuery: () => ({ select: () => ({ boundingClientRect: () => {} }), exec: (cb) => cb([null]) }),
  onWindowResize: noop,
  offWindowResize: noop,
}
`
const jsxStub = `
export const jsx = (t, p, ...c) => ({ t, p, c })
export const jsxs = jsx
export const Fragment = Symbol('fragment')
`
const reactStub = `
const R = {
  createElement: (t, p, ...c) => ({ t, p, c }),
  useState: () => [undefined, () => {}],
  useEffect: () => {},
  useMemo: (f) => f(),
  useRef: () => ({ current: null }),
  useContext: () => undefined,
  createContext: () => ({ Provider: () => null }),
  forwardRef: (f) => f,
  memo: (f) => f,
  useCallback: (f) => f,
}
export default R
export const { createElement, useState, useEffect, useMemo, useRef, useContext, createContext, forwardRef, memo, useCallback } = R
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/taro') return { url: 'mptk:taro', shortCircuit: true }
    if (specifier === 'react/jsx-runtime') return { url: 'mptk:jsx', shortCircuit: true }
    if (specifier === 'react') return { url: 'mptk:react', shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'mptk:taro') return { format: 'module', shortCircuit: true, source: taroStub }
    if (url === 'mptk:jsx') return { format: 'module', shortCircuit: true, source: jsxStub }
    if (url === 'mptk:react') return { format: 'module', shortCircuit: true, source: reactStub }
    return next(url, context)
  },
})

const { createKitApp } = await import('../dist/app/create-kit-app.js')
const { getHttp } = await import('../dist/http/index.js')
const { resetKitForTests } = await import('../dist/testing/index.js')

const configFor = (baseURL) => ({ http: { instances: { api: { baseURL } } } })

test('createKitApp 的 http 独立指纹：运行语义', () => {
  resetKitForTests()
  try {
    createKitApp(() => null, configFor('https://a.test'))
    const first = getHttp('api')
    assert.equal(first.baseURL, 'https://a.test')

    // 同配置不重建：保留实例引用（即缓存 / 去重 / 鉴权状态都留着）
    createKitApp(() => null, configFor('https://a.test'))
    assert.strictEqual(getHttp('api'), first, '同配置不该重建实例')

    // 主题等无关配置变化不重建
    createKitApp(() => null, { theme: { mode: 'dark' }, ...configFor('https://a.test') })
    assert.strictEqual(getHttp('api'), first, '主题变化不该重建 http 实例')

    // http 变化整体重建
    createKitApp(() => null, configFor('https://b.test'))
    const second = getHttp('api')
    assert.notStrictEqual(second, first, 'http 配置变化必须整体重建')
    assert.equal(second.baseURL, 'https://b.test')

    // 不传 http 不触碰注册表
    createKitApp(() => null)
    assert.strictEqual(getHttp('api'), second, '不传 http 不该动已有注册表')
  } finally {
    resetKitForTests()
  }
})

test('http 在 configure 之后、startStartup 之前装配：startup.init 里即可按名取用', () => {
  resetKitForTests()
  let seenInInit
  try {
    createKitApp(() => null, {
      ...configFor('https://init.test'),
      startup: { init: () => { seenInInit = getHttp('api').baseURL } },
    })
    assert.equal(seenInInit, 'https://init.test', 'startup.init 执行时注册表必须已装配好')
  } finally {
    resetKitForTests()
  }
})
