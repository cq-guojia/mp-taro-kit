import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STORAGE_KEY, resolveSettings } from '../demo/src/settings-core.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')

test('设置缓存解析：缺失、脏值都回落到合法默认', () => {
  const defaults = { themeMode: 'auto', menuScope: 'developed' }
  for (const raw of [undefined, null, 0, '', 'not json', { themeMode: 'vivid', menuScope: 'everything' }]) {
    assert.deepEqual(resolveSettings(raw), defaults, `脏缓存 ${String(raw)} 不该带进 UI`)
  }
  assert.deepEqual(resolveSettings({ themeMode: 'dark' }), { themeMode: 'dark', menuScope: 'developed' })
  assert.deepEqual(resolveSettings({ menuScope: 'all' }), { themeMode: 'auto', menuScope: 'all' })
  assert.equal(STORAGE_KEY, 'settings')
})

test('设置接线：入口读缓存、两处主题开关走同一写入口、首页按范围过滤', () => {
  const entry = read('demo/src/app.tsx')
  assert.match(entry, /initialThemeMode\(\)/, '入口没读持久化主题')
  assert.doesNotMatch(entry, /mode:\s*'auto'/, '入口还在硬编码 auto')

  const settings = read('demo/src/settings.ts')
  assert.match(settings, /createStorage\(\{\s*namespace: 'demo-settings'/, '读写入口没接新 storage 域')
  // storage 层不再自己读配置：宿主自建实例必须显式注入前缀，否则和库内实例不在同一个域。
  assert.match(settings, /prefix:\s*config\.getKitConfig\(\)\.runtime\.storage\.prefix/, '自建实例没带上统一配置的前缀')
  assert.match(settings, /getSync<DemoSettings>\(STORAGE_KEY, isDemoSettings\)/, '读路径没走类型 guard')
  assert.match(settings, /setSync\(STORAGE_KEY, next\)/, '写路径没接新 storage 域')
  assert.doesNotMatch(settings, /from 'mp-taro-kit\/app'/, 'settings 不该依赖 app 装配')
  assert.match(settings, /theme\.setThemeMode\(mode\)/, '主题写入口没调库 API')

  const home = read('demo/src/pages/index/index.tsx')
  assert.match(home, /useMenuScope\(\)/, '首页没读菜单显示范围')
  assert.match(home, /menuScope === 'all'/, '首页没按显示全部放行 planned')
  assert.match(home, /filter\(\(entry\) => entry\.status === 'ready'\)/, '首页没过滤未开发菜单')
  assert.match(home, /setDemoThemeMode\(next\)/, '首页主题开关没走持久化写入口')

  const panel = read('demo/src/components/DemoSettings.tsx')
  assert.match(panel, /title="菜单显示"/, '设置面板缺菜单显示开关')
  assert.match(panel, /setDemoThemeMode\(next\)/, '设置面板主题开关没走持久化写入口')
  assert.match(panel, /setMenuScope\(next\)/, '设置面板菜单开关没走持久化写入口')
})
