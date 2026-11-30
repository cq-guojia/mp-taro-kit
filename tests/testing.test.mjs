import assert from 'node:assert/strict'
import test from 'node:test'

import { resetKitForTests } from '../dist/testing/reset.js'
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

test('resetKitForTests：全局序列不归零，复位后 id 继续递增', async () => {
  const first = await import('../dist/runtime/index.js')
  const slotA = first.createLoadingSlot()
  resetKitForTests()
  const slotB = first.createLoadingSlot()
  assert.notEqual(slotA.getSnapshot(), slotB.getSnapshot(), '复位后新建实例不能撞到旧实例')
})
