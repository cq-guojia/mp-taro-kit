import assert from 'node:assert/strict'
import test from 'node:test'

import { resetKitForTests } from '../dist/testing/index.js'
import { uiState } from '../dist/ui/index.js'
import { createKitStore } from '../dist/store/index.js'
import { setKitConfig, getKitConfig, DEFAULT_KIT_CONFIG } from '../dist/runtime/kit-config.js'
import { setPageKeyProvider, currentPageKey } from '../dist/runtime/page-route.js'
import { setKitHosts, kitHosts } from '../dist/app/kit-hosts.js'
import { setWindowBackgroundSync } from '../dist/app/kit-window-background.js'
import { setLoginDialog, requireLogin, subscribeLoginDialog } from '../dist/app/login-dialog.js'

test('resetKitForTests：清掉持有旧 store 的单例，消除 split-brain', () => {
  resetKitForTests()
  const before = uiState()
  const expansionBefore = before.toastExpansion

  resetKitForTests()

  const after = uiState()
  assert.notEqual(after, before, 'uiState 单例必须被换掉，否则仍持有旧 store')
  assert.notEqual(after.toastExpansion, expansionBefore, 'toastExpansion 不能是旧 store 对象')

  const fresh = createKitStore(() => ({ n: 0 }), { id: 'toast.expansion' })
  assert.equal(fresh.getState, after.toastExpansion.getState, '新建的 store 必须与新单例指向同一实例')
})

test('resetKitForTests 复位配置槽与页面身份 provider，跨用例不串', () => {
  setKitConfig({ runtime: { dialog: { confirmText: '改过的' } } })
  setPageKeyProvider(() => 'pages/leaked')
  assert.equal(getKitConfig().runtime.dialog.confirmText, '改过的')
  assert.equal(currentPageKey(), 'pages/leaked')

  resetKitForTests()

  assert.equal(getKitConfig().runtime.dialog.confirmText, DEFAULT_KIT_CONFIG.runtime.dialog.confirmText, '配置槽必须回到默认')
  assert.equal(currentPageKey(), '', '页面身份 provider 必须回到空串')
})

test('setKitConfig 字典按已定义键覆盖：显式 undefined 不删默认字段', () => {
  const navBefore = getKitConfig().window.light.navBgColor
  setKitConfig({ window: { light: { bgColor: '#123456', navBgColor: undefined } } })
  assert.equal(getKitConfig().window.light.bgColor, '#123456')
  assert.equal(getKitConfig().window.light.navBgColor, navBefore, '没给的字段必须保留默认值')
  resetKitForTests()
})

test('resetKitForTests 清掉 app 层单例：宿主数组与窗口同步回调不跨用例残留', () => {
  const fakeHost = () => null
  setKitHosts([fakeHost])
  let synced = false
  setWindowBackgroundSync(() => { synced = true })
  assert.equal(kitHosts().length, 1)

  resetKitForTests()

  assert.equal(kitHosts().length, 0, '宿主数组必须清空')
  assert.equal(synced, false, '同步回调不应在复位后被旧持有者调用')
})

test('resetKitForTests 兑现挂起的登录 Promise，并退订旧监听', async () => {
  setLoginDialog(() => null)
  let notified = 0
  const unsubscribe = subscribeLoginDialog(() => { notified += 1 })
  const pending = requireLogin()

  resetKitForTests()

  assert.equal(await pending, false, '复位必须把挂起登录当取消兑现，不能让 await 永久挂起')
  setLoginDialog(() => null)
  assert.equal(notified, 0, '旧订阅者必须已经退订')
  unsubscribe()
})

test('复位后新建的 loading 槽是干净的，且与旧实例互不影响', async () => {
  const runtime = await import('../dist/runtime/index.js')
  const slotA = runtime.createLoadingSlot()
  slotA.show()
  resetKitForTests()
  const slotB = runtime.createLoadingSlot()
  assert.equal(slotB.getSnapshot().active, false, '新槽不能继承旧槽的句柄')
  slotB.show()
  assert.equal(slotB.getSnapshot().count, 1)
  assert.equal(slotA.getSnapshot().count, 1, '旧实例不该被新实例的句柄影响')
})

test('testing 出口只暴露整包复位，storage 出口不带任何复位钩子', async () => {
  const testing = await import('../dist/testing/index.js')
  assert.deepEqual(Object.keys(testing).sort(), ['resetKitForTests'], '测试出口不该再拆出各域碎片')
  const storage = await import('../dist/storage/index.js')
  for (const name of ['clearDefaultStorageDriver', 'setDriverForTesting', 'resetKitForTests']) {
    assert.equal(name in storage, false, `storage 公开出口不该出现 ${name}`)
  }
  const instance = storage.createStorage({ namespace: 'shape-probe' })
  assert.equal('setDriverForTesting' in instance, false, '实例上不该有测试方法')

  // 各能力域 barrel 也不许转发复位钩子：否则消费端能从公开入口重置共享默认槽，绕过单一复位出口。
  for (const specifier of ['../dist/core/http/index.js', '../dist/core/index.js']) {
    const mod = await import(specifier)
    assert.equal('resetHttpForTests' in mod, false, `${specifier} 不该暴露 resetHttpForTests`)
  }
})
